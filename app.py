#!/usr/bin/env python3
"""AlgoArchive: an offline contest archive, using only Python's standard library."""
from __future__ import annotations

import argparse
import base64
import binascii
import codecs
from collections import Counter
from contextlib import closing
import getpass
import hashlib
import html
import json
import locale
import logging
from logging.handlers import RotatingFileHandler
import mimetypes
import os
from pathlib import Path
import re
import secrets
import shutil
import sqlite3
import subprocess
import sys
import tempfile
import threading
import time
import zipfile
from datetime import datetime, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlsplit, urlunsplit, unquote, parse_qs
from urllib.request import urlopen
import uuid
import webbrowser

from archive_console import OperationHistory, Terminal
from cph_runner import (
    CPP_STANDARDS,
    CppTestRunner,
    DEFAULT_CPP_STANDARD,
    compiler_version,
    resolve_cpp_compiler,
    validate_test_cases,
)


APP_VERSION = "2.8.0"
CARD_COLORS = ("blue", "cyan", "green", "amber", "rose", "violet")
DEFAULT_SIDEBAR_ART = "library"
SIDEBAR_ART_IMAGES = (DEFAULT_SIDEBAR_ART, "debug", "thinking", "celebration")
ROOT = Path(__file__).resolve().parent
DATABASE_SCHEMA_VERSION = 16
SUPPORTED_DATABASE_VERSIONS = set(range(1, DATABASE_SCHEMA_VERSION + 1))
PROBLEM_PLATFORM_ALIASES = {
    "codeforces": "Codeforces",
    "atcoder": "AtCoder",
    "acwing": "AcWing",
    "luogu": "洛谷",
    "nowcoder": "牛客",
    "niuke": "牛客",
    "洛谷": "洛谷",
    "牛客": "牛客",
    "蓝桥杯": "蓝桥杯",
    "蓝桥": "蓝桥杯",
    "lanqiao": "蓝桥杯",
    "lanqiaobei": "蓝桥杯",
    "hdu": "HDU",
    "hduoj": "HDU",
    "杭电": "HDU",
    "杭州电子科技大学": "HDU",
    "码蹄集": "码蹄集",
    "码蹄": "码蹄集",
    "matiji": "码蹄集",
    "leetcode": "力扣",
    "leetcode.cn": "力扣",
    "leetcode.com": "力扣",
    "力扣": "力扣",
    "poj": "POJ",
    "poj.org": "POJ",
}
EXTENSIONS = {"cpp": ".cpp", "python": ".py", "java": ".java", "other": ".txt"}
SCHEMELESS_URL_PATTERN = re.compile(
    r"^(?=.{4,2048}$)"
    r"(?:[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?\.)+"
    r"(?:[A-Za-z]{2,63}|xn--[A-Za-z0-9-]+)"
    r"(?::[0-9]{1,5})?(?:[/?#][^\s]*)?$"
)
FILE_LIKE_DOMAIN_SUFFIXES = frozenset(
    {
        "c",
        "cc",
        "cfg",
        "cpp",
        "css",
        "csv",
        "dll",
        "exe",
        "h",
        "hpp",
        "htm",
        "html",
        "ico",
        "ini",
        "java",
        "jpeg",
        "jpg",
        "js",
        "json",
        "jsx",
        "log",
        "md",
        "pdf",
        "png",
        "py",
        "rar",
        "svg",
        "toml",
        "ts",
        "tsx",
        "txt",
        "webp",
        "yaml",
        "yml",
        "zip",
        "7z",
    }
)
MAX_CODE_BYTES = 2 * 1024 * 1024
MAX_AVATAR_BYTES = 512 * 1024
# Leave room for a 2 MiB source file plus a 2 MiB CPH suite after JSON escaping.
MAX_BODY_BYTES = 10 * 1024 * 1024
MAX_BACKUP_UPLOAD_BYTES = 512 * 1024 * 1024
MAX_BACKUP_MEMBERS = 100000
MAX_BACKUP_EXPANDED_BYTES = 2 * 1024 * 1024 * 1024
AVATAR_EXTENSIONS = {
    "png": (".png", "image/png"),
    "jpeg": (".jpg", "image/jpeg"),
    "webp": (".webp", "image/webp"),
}
AVATAR_PATH_PATTERN = r"avatar/avatar\.(png|jpg|webp)"
CPH_AUTHOR = "Divyanshu Agrawal"
CPH_REPOSITORY = "https://github.com/agrawal-d/cph"
CPH_LICENSE = "GPL-3.0-or-later"
CPH_REFERENCE_COMMIT = "ef8c7a70a7beff150bf5ed5e5ad8c631539a3fd6"


def decode_avatar_data_url(value):
    if not isinstance(value, str):
        raise AppError("头像必须是图片数据")
    if len(value) > 900_000:
        raise AppError("头像图片不能超过 512 KiB", 413, "too_large")
    match = re.fullmatch(
        r"data:image/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)",
        value,
    )
    if not match:
        raise AppError("头像必须是 PNG、JPEG 或 WebP 图片")
    try:
        raw = base64.b64decode(match.group(2), validate=True)
    except (ValueError, binascii.Error):
        raise AppError("头像图片数据无效") from None
    if len(raw) > MAX_AVATAR_BYTES:
        raise AppError("头像图片不能超过 512 KiB", 413, "too_large")
    image_type = match.group(1)
    valid_header = (
        (image_type == "png" and raw.startswith(b"\x89PNG\r\n\x1a\n"))
        or (image_type == "jpeg" and raw.startswith(b"\xff\xd8\xff"))
        or (
            image_type == "webp"
            and raw.startswith(b"RIFF")
            and raw[8:12] == b"WEBP"
        )
    )
    if not valid_header:
        raise AppError("头像文件内容与图片格式不匹配")
    extension, mime = AVATAR_EXTENSIONS[image_type]
    return raw, extension, mime


def default_data_dir():
    """Return the per-user data directory used outside the program folder."""
    if os.name == "nt":
        # Keep user data outside LocalAppData. Windows packaged applications can
        # redirect that location to different package-local copies.
        return Path.home() / "AlgoArchive" / "data"
    data_home = os.environ.get("XDG_DATA_HOME")
    base = Path(data_home) if data_home else Path.home() / ".local" / "share"
    return base / "algoarchive" / "data"


def default_config_path():
    """Return the per-user config path, independent from the selected data dir."""
    return Path.home() / "AlgoArchive" / "config.json"


def default_user_config():
    return {
        "format": 1,
        "data_dir": "",
        "browser": {
            "mode": "default",
            "custom_path": "",
            "window_mode": "tab",
        },
        "compiler": {
            "cpp_path": "",
            "cpp_standard": DEFAULT_CPP_STANDARD,
        },
    }


def _config_candidate_score(value):
    if not isinstance(value, dict):
        return 0
    configured = str(value.get("data_dir") or "").strip()
    if not configured:
        return 1
    try:
        path = Path(configured).expanduser()
        if not path.is_absolute():
            return 0
        return 4 if path.exists() else 2
    except (OSError, ValueError):
        return 0


def _decode_user_config(raw):
    if raw.startswith(codecs.BOM_UTF8):
        encodings = ["utf-8-sig"]
    elif raw.startswith((codecs.BOM_UTF16_LE, codecs.BOM_UTF16_BE)):
        encodings = ["utf-16"]
    else:
        encodings = ["utf-8"]
        preferred = locale.getpreferredencoding(False)
        if preferred:
            encodings.append(preferred)
        if os.name == "nt":
            encodings.extend(["mbcs", "gb18030"])

    parsed = []
    failures = []
    seen = set()
    for index, encoding in enumerate(encodings):
        normalized = encoding.casefold()
        if normalized in seen:
            continue
        seen.add(normalized)
        try:
            value = json.loads(raw.decode(encoding))
        except (LookupError, UnicodeError, ValueError) as exc:
            failures.append(f"{encoding}: {exc}")
            continue
        parsed.append((_config_candidate_score(value), -index, value))
    if not parsed:
        raise ValueError("; ".join(failures) or "无法确定配置文件编码")
    parsed.sort(key=lambda item: (item[0], item[1]), reverse=True)
    return parsed[0][2]


def _normalized_user_config(value):
    if not isinstance(value, dict):
        raise AppError("用户配置文件必须是 JSON 对象", 500, "config_invalid")
    config = default_user_config()
    config.update(value)
    browser = default_user_config()["browser"]
    if isinstance(value.get("browser"), dict):
        browser.update(value["browser"])
    config["browser"] = browser
    compiler = default_user_config()["compiler"]
    if isinstance(value.get("compiler"), dict):
        compiler.update(value["compiler"])
    config["compiler"] = compiler
    return config


def load_user_config(path=None):
    path = Path(path or default_config_path()).resolve()
    if not path.exists():
        return default_user_config()
    try:
        value = _decode_user_config(path.read_bytes())
        return _normalized_user_config(value)
    except (OSError, UnicodeError, ValueError) as exc:
        raise AppError(
            f"用户配置文件无法读取或格式不正确：{path}",
            500,
            "config_invalid",
            config_path=str(path),
        ) from exc


def save_user_config(config, path=None):
    path = Path(path or default_config_path()).resolve()
    config = _normalized_user_config(config)
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, temporary = tempfile.mkstemp(
        prefix=".algoarchive-config-",
        suffix=".tmp",
        dir=str(path.parent),
    )
    try:
        with os.fdopen(fd, "w", encoding="utf-8", newline="\n") as stream:
            json.dump(config, stream, ensure_ascii=False, indent=2)
            stream.write("\n")
            stream.flush()
            os.fsync(stream.fileno())
        os.replace(temporary, path)
    except Exception:
        try:
            os.unlink(temporary)
        except OSError:
            pass
        raise
    return path


def resolve_data_dir(cli_data_dir=None, config_path=None):
    if cli_data_dir:
        return Path(cli_data_dir).expanduser().resolve()
    config = load_user_config(config_path)
    configured = str(config.get("data_dir") or "").strip()
    if configured:
        path = Path(configured).expanduser()
        if not path.is_absolute():
            raise AppError(
                "用户配置中的数据目录必须是绝对路径",
                500,
                "config_invalid",
            )
        return path.resolve()
    return default_data_dir().resolve()


def _sqlite_readonly_connection(database):
    return sqlite3.connect(
        f"{Path(database).resolve().as_uri()}?mode=ro",
        uri=True,
        timeout=5,
    )


def inspect_data_directory(path):
    """Classify a data directory without writing to its database."""
    path = Path(path).resolve()
    if not path.exists():
        return {"state": "empty", "path": str(path)}
    if not path.is_dir():
        return {"state": "incomplete", "path": str(path)}
    entries = list(path.iterdir())
    ignored_residuals = {"runtime.lock", "runtime.lock.pending"}
    if not entries or all(entry.name in ignored_residuals for entry in entries):
        return {"state": "residual", "path": str(path)}
    database = path / "archive.sqlite3"
    if not database.is_file() or database.stat().st_size == 0:
        return {"state": "incomplete", "path": str(path)}
    try:
        with closing(_sqlite_readonly_connection(database)) as db:
            integrity = db.execute("PRAGMA quick_check").fetchone()
            if not integrity or integrity[0] != "ok":
                return {"state": "corrupt", "path": str(path)}
            settings_table = db.execute(
                "SELECT 1 FROM sqlite_master "
                "WHERE type='table' AND name='settings'"
            ).fetchone()
            if not settings_table:
                return {"state": "incomplete", "path": str(path)}
            row = db.execute(
                "SELECT value FROM settings WHERE key='schema_version'"
            ).fetchone()
            if not row:
                return {"state": "incomplete", "path": str(path)}
            try:
                schema_version = int(row[0])
            except (TypeError, ValueError):
                return {"state": "incomplete", "path": str(path)}
            if schema_version not in SUPPORTED_DATABASE_VERSIONS:
                return {
                    "state": "incompatible",
                    "path": str(path),
                    "schema_version": schema_version,
                }
            pending = set()
            if db.execute(
                "SELECT 1 FROM sqlite_master "
                "WHERE type='table' AND name='pending_files'"
            ).fetchone():
                pending = {
                    item[0]
                    for item in db.execute("SELECT path FROM pending_files")
                }
            code_paths = set()
            if db.execute(
                "SELECT 1 FROM sqlite_master "
                "WHERE type='table' AND name='problems'"
            ).fetchone():
                code_paths.update(
                    item[0] for item in db.execute("SELECT code_path FROM problems")
                )
            if db.execute(
                "SELECT 1 FROM sqlite_master "
                "WHERE type='table' AND name='algorithm_snippets'"
            ).fetchone():
                code_paths.update(
                    item[0]
                    for item in db.execute("SELECT code_path FROM algorithm_snippets")
                )
            for relative in code_paths:
                if relative in pending:
                    continue
                if not re.fullmatch(
                    r"codes/[a-f0-9]{32}\.(cpp|py|java|txt)",
                    relative,
                ) or not (path / relative).is_file():
                    return {
                        "state": "incomplete",
                        "path": str(path),
                        "missing_code": relative,
                    }
            counts = {}
            for table in ("contests", "problems", "algorithms"):
                if db.execute(
                    "SELECT 1 FROM sqlite_master WHERE type='table' AND name=?",
                    (table,),
                ).fetchone():
                    counts[table] = db.execute(
                        f"SELECT COUNT(*) FROM {table}"
                    ).fetchone()[0]
            return {
                "state": "valid",
                "path": str(path),
                "schema_version": schema_version,
                "counts": counts,
            }
    except (OSError, sqlite3.Error):
        return {"state": "corrupt", "path": str(path)}


def prepare_user_data_dir(target, legacy_candidates=()):
    """Validate target or migrate exactly one valid legacy directory."""
    target = Path(target).resolve()
    target_state = inspect_data_directory(target)
    if target_state["state"] == "valid":
        return target_state
    if target_state["state"] not in {"empty", "residual"}:
        messages = {
            "incomplete": "目标数据目录不完整，未写入或覆盖任何数据库。",
            "corrupt": "目标数据库损坏，请先恢复备份。",
            "incompatible": "目标数据库版本高于当前程序支持范围，未执行写入。",
        }
        raise AppError(
            messages.get(target_state["state"], "目标数据目录不可用。"),
            409,
            f"data_{target_state['state']}",
            path=str(target),
        )
    valid_legacy = []
    seen = set()
    for candidate in legacy_candidates:
        candidate = Path(candidate).resolve()
        if candidate == target or candidate in seen:
            continue
        seen.add(candidate)
        state = inspect_data_directory(candidate)
        if state["state"] == "valid":
            valid_legacy.append(state)
        elif state["state"] not in {"empty"}:
            print(
                f"忽略不可用于迁移的数据目录 {candidate}: {state['state']}",
                file=sys.stderr,
                flush=True,
            )
    if len(valid_legacy) > 1:
        raise AppError(
            "发现两份可用旧数据。请通过 --data-dir 明确选择要使用的数据目录。",
            409,
            "data_conflict",
            candidates=[item["path"] for item in valid_legacy],
        )
    if valid_legacy:
        migrate_legacy_data(valid_legacy[0]["path"], target)
        target_state = inspect_data_directory(target)
        if target_state["state"] == "valid":
            print(f"旧数据已迁移到: {target}", flush=True)
    return target_state


def chrome_candidates():
    """Return standard Google Chrome executable locations."""
    candidates = [
        Path(os.environ.get("PROGRAMFILES", r"C:\Program Files"))
        / "Google" / "Chrome" / "Application" / "chrome.exe",
        Path(os.environ.get("PROGRAMFILES(X86)", r"C:\Program Files (x86)"))
        / "Google" / "Chrome" / "Application" / "chrome.exe",
    ]
    local_app_data = os.environ.get("LOCALAPPDATA")
    if local_app_data:
        candidates.append(
            Path(local_app_data)
            / "Google" / "Chrome" / "Application" / "chrome.exe"
        )
    return list(dict.fromkeys(candidates))


def browser_candidates():
    program_files = Path(os.environ.get("PROGRAMFILES", r"C:\Program Files"))
    program_files_x86 = Path(
        os.environ.get("PROGRAMFILES(X86)", r"C:\Program Files (x86)")
    )
    local_app_data = Path(
        os.environ.get("LOCALAPPDATA", Path.home() / "AppData" / "Local")
    )
    return {
        "chrome": chrome_candidates(),
        "edge": list(
            dict.fromkeys(
                [
                    program_files_x86
                    / "Microsoft"
                    / "Edge"
                    / "Application"
                    / "msedge.exe",
                    program_files
                    / "Microsoft"
                    / "Edge"
                    / "Application"
                    / "msedge.exe",
                ]
            )
        ),
        "firefox": list(
            dict.fromkeys(
                [
                    program_files
                    / "Mozilla Firefox"
                    / "firefox.exe",
                    program_files_x86
                    / "Mozilla Firefox"
                    / "firefox.exe",
                    local_app_data
                    / "Mozilla Firefox"
                    / "firefox.exe",
                ]
            )
        ),
    }


def find_browser_executable(mode, custom_path=""):
    if mode == "custom":
        value = str(custom_path or "").strip()
        if not value:
            return None
        candidate = Path(value).expanduser()
        if not candidate.is_absolute() or not candidate.is_file():
            return None
        if os.name == "nt" and candidate.suffix.casefold() not in {".exe", ".com"}:
            return None
        return candidate.resolve()
    for candidate in browser_candidates().get(mode, []):
        if candidate.is_file():
            return candidate.resolve()
    return None


def _system_browser_fallback(url, reason=""):
    try:
        ok = bool(webbrowser.open(url))
    except Exception:
        ok = False
    message = (
        "已使用系统默认浏览器打开。"
        if ok
        else "无法启动浏览器，请复制本地地址后手动打开。"
    )
    if reason:
        message = f"{reason} {message}"
    return {
        "ok": ok,
        "browser": "system",
        "window_mode": "tab",
        "fallback": True,
        "message": message,
    }


def launch_browser(url, settings=None):
    """Launch a validated HTTP URL with an explicit argument array."""
    parsed = urlsplit(str(url))
    if parsed.scheme not in {"http", "https"} or not parsed.netloc:
        raise AppError("只能打开 http 或 https 地址", 400, "invalid_url")
    settings = dict(settings or {})
    mode = str(settings.get("mode") or "default").casefold()
    window_mode = str(settings.get("window_mode") or "tab").casefold()
    if mode not in {"default", "edge", "chrome", "firefox", "custom"}:
        mode = "default"
    if window_mode not in {"tab", "app"}:
        window_mode = "tab"
    if mode == "default":
        try:
            ok = bool(webbrowser.open(url))
        except Exception:
            ok = False
        return {
            "ok": ok,
            "browser": "system",
            "window_mode": "tab",
            "fallback": False,
            "message": "已请求系统默认浏览器打开。" if ok else "系统默认浏览器启动失败。",
        }
    executable = find_browser_executable(
        mode,
        settings.get("custom_path", ""),
    )
    if executable is None:
        return _system_browser_fallback(url, "所选浏览器不可用。")
    effective_window_mode = window_mode
    note = ""
    if window_mode == "app" and mode in {"chrome", "edge"}:
        command = [str(executable), f"--app={url}"]
    else:
        command = [str(executable), url]
        if window_mode == "app":
            effective_window_mode = "tab"
            note = "所选浏览器不支持应用窗口模式，已回退为普通标签页。"
    try:
        subprocess.Popen(command, close_fds=True)
    except OSError:
        return _system_browser_fallback(url, f"{note}所选浏览器启动失败。".strip())
    return {
        "ok": True,
        "browser": mode,
        "window_mode": effective_window_mode,
        "fallback": False,
        "message": note or "浏览器已打开。",
    }


def open_browser(url, settings=None):
    """Backward-compatible boolean wrapper around launch_browser."""
    return launch_browser(url, settings)["ok"]


def create_desktop_shortcut():
    """Create or repair the current user's desktop and Start Menu shortcuts."""
    if os.name != "nt":
        raise AppError(
            "创建快捷方式仅支持 Windows。",
            400,
            "unsupported_platform",
        )
    script = ROOT / "scripts" / "create-desktop-shortcut.ps1"
    launcher = ROOT / "AlgoArchive.exe"
    if not script.is_file() or not launcher.is_file():
        raise AppError(
            "发布包缺少创建快捷方式所需的文件。",
            500,
            "shortcut_support_missing",
        )
    command = [
        "powershell.exe",
        "-NoProfile",
        "-ExecutionPolicy",
        "Bypass",
        "-File",
        str(script),
        "-IncludeStartMenu",
    ]
    try:
        result = subprocess.run(
            command,
            cwd=str(ROOT),
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
            timeout=20,
            check=False,
            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
        )
    except (OSError, subprocess.TimeoutExpired) as exc:
        raise AppError(
            "创建快捷方式失败，请稍后重试。",
            503,
            "shortcut_failed",
        ) from exc
    if result.returncode != 0:
        detail = (result.stderr or result.stdout or "").strip()
        message = "创建快捷方式失败。"
        if detail:
            message += f" {detail[-500:]}"
        raise AppError(message, 503, "shortcut_failed")
    return {
        "ok": True,
        "message": "桌面和开始菜单快捷方式已创建或刷新。",
    }


def _verify_migrated_data(path):
    state = inspect_data_directory(path)
    if state["state"] != "valid":
        raise AppError(
            "旧数据校验失败，未执行迁移。",
            500,
            "migration_failed",
            reason=state["state"],
        )
    return state


def migrate_legacy_data(legacy, target):
    """Copy legacy in-program data to the user directory, then archive it."""
    legacy = Path(legacy).resolve()
    target = Path(target).resolve()
    legacy_state = inspect_data_directory(legacy)
    target_state = inspect_data_directory(target)
    if legacy_state["state"] != "valid":
        return None
    if target_state["state"] == "valid":
        return None
    if target_state["state"] not in {"empty", "residual"}:
        raise AppError(
            "目标数据目录不完整，未执行迁移。",
            409,
            "data_incomplete",
            path=str(target),
        )

    target.parent.mkdir(parents=True, exist_ok=True)
    temp_root = Path(
        tempfile.mkdtemp(prefix=".algoarchive-migrating-", dir=str(target.parent))
    )
    copied = temp_root / "data"
    legacy_lock = DataDirectoryLock(legacy)
    try:
        if not legacy_lock.acquired:
            raise AppError(
                "旧数据目录正在使用，无法安全迁移。请关闭旧程序后重试。",
                409,
                "migration_locked",
            )
        shutil.copytree(
            legacy,
            copied,
            ignore=shutil.ignore_patterns("runtime.lock", "runtime.lock.pending"),
        )
        _verify_migrated_data(copied)
        legacy_lock.close()
        if target.exists():
            for residual in ("runtime.lock", "runtime.lock.pending"):
                try:
                    (target / residual).unlink()
                except FileNotFoundError:
                    pass
            target.rmdir()
        os.replace(copied, target)
    except Exception:
        legacy_lock.close()
        shutil.rmtree(temp_root, ignore_errors=True)
        raise
    finally:
        shutil.rmtree(temp_root, ignore_errors=True)

    backup_root = target.parent / "backups"
    backup_root.mkdir(parents=True, exist_ok=True)
    stamp = datetime.now().strftime("%Y%m%d-%H%M%S-%f")
    backup = backup_root / f"legacy-data-{stamp}"
    try:
        shutil.move(str(legacy), str(backup))
    except OSError as exc:
        print(
            f"旧数据已复制到 {target}，但原目录暂时无法归档：{exc}",
            file=sys.stderr,
            flush=True,
        )
        return None
    return backup


class AppError(Exception):
    def __init__(self, message, status=400, code="invalid", **details):
        super().__init__(message)
        self.status, self.code, self.details = status, code, details

    def payload(self):
        return {"error": str(self), "code": self.code, **self.details}


def now():
    return datetime.now(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")


def text_value(value, label, limit, required=False):
    if not isinstance(value, str):
        raise AppError(f"{label}必须是文本")
    value = value.strip()
    if required and not value:
        raise AppError(f"请填写{label}")
    if len(value) > limit or any(ord(c) < 32 for c in value):
        raise AppError(f"{label}长度或格式不正确（最多 {limit} 个字符）")
    try:
        value.encode("utf-8")
    except UnicodeError:
        raise AppError(f"{label}包含无效字符") from None
    return value


def multiline_text_value(value, label, limit, required=False, *, trim=True):
    if not isinstance(value, str):
        raise AppError(f"{label}必须是文本")
    if trim:
        value = value.strip()
    if required and not value:
        raise AppError(f"请填写{label}")
    if len(value) > limit or any(ord(c) < 32 and c not in {"\n", "\t"} for c in value):
        raise AppError(f"{label}长度或格式不正确（最多 {limit} 个字符）")
    try:
        value.encode("utf-8")
    except UnicodeError:
        raise AppError(f"{label}包含无效字符") from None
    return value


def editable_platform_value(value):
    platform = text_value(value, "所属平台", 100, True)
    return PROBLEM_PLATFORM_ALIASES.get(platform.casefold(), platform)


def platform_identity(value):
    platform = str(value or "").strip().casefold()
    return PROBLEM_PLATFORM_ALIASES.get(platform, platform).casefold()


def platform_workspace_key(value):
    # Match the browser's platformKey, including its built-in Chinese aliases.
    key = str(value or "").strip().lower()
    identity = PROBLEM_PLATFORM_ALIASES.get(key, key).lower()
    return {"洛谷": "luogu", "牛客": "niuke", "蓝桥杯": "lanqiao",
            "码蹄集": "matiji", "力扣": "leetcode"}.get(identity, identity)


def expand_schemeless_url(value):
    """Add HTTPS to a domain-only link without changing notes or file names."""
    if not SCHEMELESS_URL_PATTERN.fullmatch(value):
        return value
    candidate = f"https://{value}"
    try:
        parsed = urlsplit(candidate)
        if not parsed.hostname:
            return value
        parsed.port
    except ValueError:
        return value
    suffix = parsed.hostname.rsplit(".", 1)[-1].casefold()
    if suffix in FILE_LIKE_DOMAIN_SUFFIXES:
        return value
    return candidate


def normalize_external_url(value):
    """Validate a general reference URL and return a stable identity."""
    value = text_value(value, "链接", 2048, True)
    value = expand_schemeless_url(value)
    try:
        parsed = urlsplit(value)
        scheme = parsed.scheme.lower()
        host = (parsed.hostname or "").lower()
        if scheme not in {"http", "https"} or not host or parsed.username or parsed.password:
            raise ValueError()
        port = parsed.port
    except ValueError:
        raise AppError("请填写有效的 http/https 参考链接") from None
    host_port = host
    if port not in {None, 80, 443}:
        host_port = f"{host}:{port}"
    path = unquote(parsed.path) or "/"
    normalized = urlunsplit((scheme, host_port, path, parsed.query, ""))
    return value, normalized


class DataDirectoryLock:
    """An OS-owned lock, automatically released after a crash or window close."""

    def __init__(self, data_dir):
        self.data_dir = Path(data_dir).resolve()
        self.data_dir.mkdir(parents=True, exist_ok=True)
        self.path = self.data_dir / "runtime.lock"
        self.stream = self.path.open("a+b")
        self.acquired = False
        self.stream.seek(0, os.SEEK_END)
        if self.stream.tell() == 0:
            self.stream.write(b" ")
            self.stream.flush()
        self.stream.seek(0)
        try:
            if os.name == "nt":
                import msvcrt
                msvcrt.locking(self.stream.fileno(), msvcrt.LK_NBLCK, 1)
            else:
                import fcntl
                fcntl.flock(self.stream.fileno(), fcntl.LOCK_EX | fcntl.LOCK_NB)
            self.acquired = True
        except OSError:
            self.stream.close()

    def set_port(self, port):
        if self.acquired:
            # Open in append mode initially only to safely create. Rewrite using
            # a second handle after the locked first byte (Windows byte locking).
            with self.path.open("r+b") as stream:
                stream.seek(1)
                stream.write(json.dumps({"port": port, "pid": os.getpid()}).encode("ascii"))
                stream.truncate()
                stream.flush()
                os.fsync(stream.fileno())

    def read_owner(self):
        try:
            with self.path.open("rb") as stream:
                stream.seek(1)
                owner = json.loads(stream.read(2048))
                return owner if isinstance(owner, dict) else {}
        except (OSError, ValueError):
            return {}

    def close(self):
        if self.acquired:
            self.stream.seek(0)
            if os.name == "nt":
                import msvcrt
                msvcrt.locking(self.stream.fileno(), msvcrt.LK_UNLCK, 1)
            else:
                import fcntl
                fcntl.flock(self.stream.fileno(), fcntl.LOCK_UN)
            self.acquired = False
            self.stream.close()


_PROBLEM_LANGUAGE_CHECK = "CHECK(language IN ('cpp','python','java','other'))"


def _has_problem_language_check(schema):
    # SQLite preserves the table builder's whitespace in sqlite_master.
    return _PROBLEM_LANGUAGE_CHECK.replace(' ', '') in re.sub(r'\s+', '', schema)


def database_needs_upgrade(database):
    database = Path(database)
    if not database.is_file():
        return False
    try:
        with closing(_sqlite_readonly_connection(database)) as db:
            row = db.execute(
                "SELECT value FROM settings WHERE key='schema_version'"
            ).fetchone()
            if not row or int(row[0]) < DATABASE_SCHEMA_VERSION:
                return True
            problem = db.execute(
                "SELECT sql FROM sqlite_master "
                "WHERE type='table' AND name='problems'"
            ).fetchone()
            contest = db.execute(
                "SELECT sql FROM sqlite_master "
                "WHERE type='table' AND name='contests'"
            ).fetchone()
            if problem and (not _has_problem_language_check(problem[0]) or "CHECK(platform IN" in problem[0]):
                return True
            if contest and "CHECK(platform IN" in (contest[0] or ""):
                return True
            columns = {
                item[1] for item in db.execute("PRAGMA table_info(problems)")
            }
            has_tags = db.execute(
                "SELECT 1 FROM sqlite_master WHERE type='table' AND name='problem_algorithms'"
            ).fetchone()
            return not has_tags or not {
                "algorithm_order", "global_order", "contest_order", "study_status", "mistake_note"
            } <= columns
    except (sqlite3.Error, TypeError, ValueError):
        return False


class Repository:
    """SQLite is the single metadata source. Actual code lives in codes/.

    The pending_files outbox joins metadata and file operations durably. A
    committed outbox is replayed before any read and before serving at startup.
    A crash at any point can therefore never silently lose a committed save.
    Code in this recovery journal is removed immediately after file writeback.
    """

    def __init__(self, data_dir, acquire_lock=True):
        self.data_dir = Path(data_dir).resolve()
        self.data_dir.mkdir(parents=True, exist_ok=True)
        self.process_lock = DataDirectoryLock(self.data_dir) if acquire_lock else None
        if self.process_lock is not None and not self.process_lock.acquired:
            raise AppError("此数据目录已被另一个运行中的程序使用", 409, "already_running")
        state = inspect_data_directory(self.data_dir)
        if state["state"] not in {"empty", "residual", "valid"}:
            if self.process_lock:
                self.process_lock.close()
            messages = {
                "incomplete": "数据目录不完整，已拒绝启动以避免覆盖现有文件。",
                "corrupt": "数据库完整性检查失败，已拒绝写入。请恢复备份。",
                "incompatible": "数据库版本高于当前程序支持范围，已拒绝写入。",
            }
            raise AppError(
                messages.get(state["state"], "数据目录不可用。"),
                500,
                (
                    "database_incompatible"
                    if state["state"] == "incompatible"
                    else f"data_{state['state']}"
                ),
                path=str(self.data_dir),
            )
        if state["state"] == "valid" and database_needs_upgrade(
            self.data_dir / "archive.sqlite3"
        ):
            try:
                self._backup_before_schema_upgrade()
                with closing(_sqlite_readonly_connection(self.data_dir / 'archive.sqlite3')) as check:
                    invalid = check.execute("SELECT id FROM problems WHERE language IS NULL OR language NOT IN "
                                            "('cpp','python','java','other') LIMIT 1").fetchone()
                    if invalid:
                        raise AppError(f'题目 {invalid[0]} 的代码语言无效。已备份原题库，请修正语言后重新打开。',
                                       409, 'invalid_legacy_language')
            except Exception:
                if self.process_lock:
                    self.process_lock.close()
                raise
        (self.data_dir / "codes").mkdir(exist_ok=True)
        self.avatar_dir = self.data_dir / "avatar"
        self.avatar_dir.mkdir(exist_ok=True)
        self.lock = threading.RLock()
        self.before_file_change = None
        self._import_preview_key = secrets.token_bytes(32)
        self.maintenance = False
        self._migration_owner = None
        self.db = sqlite3.connect(str(self.data_dir / "archive.sqlite3"), check_same_thread=False, timeout=30)
        self.db.row_factory = sqlite3.Row
        self.db.execute("PRAGMA foreign_keys=ON")
        self.db.execute("PRAGMA journal_mode=DELETE")
        self.db.execute("PRAGMA synchronous=FULL")
        self.db.execute("PRAGMA secure_delete=ON")
        self.db.executescript("""
            CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
            -- The base tables below are schema 10. The study migration records
            -- schema 11 only after its columns, tag rows and indexes all exist.
            INSERT OR IGNORE INTO settings VALUES ('schema_version', '10');
            INSERT OR IGNORE INTO settings VALUES ('problem_order_version', '1');
            INSERT OR IGNORE INTO settings VALUES ('contest_order_version', '1');
            INSERT OR IGNORE INTO settings VALUES ('algorithm_order_version', '1');
            CREATE TABLE IF NOT EXISTS contests (
                id TEXT PRIMARY KEY,
                platform TEXT NOT NULL,
                title TEXT NOT NULL, url TEXT NOT NULL,
                created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
                version INTEGER NOT NULL DEFAULT 1,
                sort_order INTEGER NOT NULL DEFAULT 0
            );
            CREATE TABLE IF NOT EXISTS problems (
                id TEXT PRIMARY KEY,
                platform TEXT NOT NULL,
                number TEXT NOT NULL DEFAULT '', name TEXT NOT NULL DEFAULT '',
                url TEXT NOT NULL, normalized_url TEXT NOT NULL,
                language TEXT NOT NULL CHECK(language IN ('cpp','python','java','other')),
                contest_id TEXT REFERENCES contests(id) ON DELETE SET NULL,
                algorithm_id TEXT REFERENCES algorithms(id) ON DELETE SET NULL,
                algorithm_order INTEGER NOT NULL DEFAULT 0,
                global_order INTEGER NOT NULL DEFAULT 0,
                contest_order INTEGER NOT NULL DEFAULT 0,
                code_path TEXT NOT NULL UNIQUE,
                created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
                version INTEGER NOT NULL DEFAULT 1,
                UNIQUE(platform, normalized_url)
            );
            CREATE TABLE IF NOT EXISTS pending_files (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                action TEXT NOT NULL CHECK(action IN ('write','delete')),
                path TEXT NOT NULL,
                content BLOB
            );
            CREATE TABLE IF NOT EXISTS algorithms (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                category TEXT NOT NULL DEFAULT '',
                description TEXT NOT NULL DEFAULT '',
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL,
                version INTEGER NOT NULL DEFAULT 1,
                sort_order INTEGER NOT NULL DEFAULT 0
            );
            CREATE TABLE IF NOT EXISTS algorithm_snippets (
                id TEXT PRIMARY KEY,
                algorithm_id TEXT NOT NULL REFERENCES algorithms(id) ON DELETE CASCADE,
                title TEXT NOT NULL,
                language TEXT NOT NULL CHECK(language IN ('cpp','python','java','other')),
                code_path TEXT NOT NULL UNIQUE,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL,
                version INTEGER NOT NULL DEFAULT 1
            );
            CREATE TABLE IF NOT EXISTS algorithm_links (
                id TEXT PRIMARY KEY,
                algorithm_id TEXT NOT NULL REFERENCES algorithms(id) ON DELETE CASCADE,
                title TEXT NOT NULL DEFAULT '',
                url TEXT NOT NULL,
                normalized_url TEXT NOT NULL,
                UNIQUE(algorithm_id, normalized_url)
            );
            CREATE TABLE IF NOT EXISTS problem_solutions (
                problem_id TEXT NOT NULL REFERENCES problems(id) ON DELETE CASCADE,
                ordinal INTEGER NOT NULL,
                name TEXT NOT NULL, language TEXT NOT NULL, code TEXT NOT NULL,
                PRIMARY KEY(problem_id, ordinal)
            );
            CREATE TABLE IF NOT EXISTS problem_tests (
                problem_id TEXT NOT NULL REFERENCES problems(id) ON DELETE CASCADE,
                ordinal INTEGER NOT NULL,
                input TEXT NOT NULL DEFAULT '',
                output TEXT NOT NULL DEFAULT '',
                updated_at TEXT NOT NULL,
                PRIMARY KEY(problem_id, ordinal)
            );
            CREATE INDEX IF NOT EXISTS algorithms_updated ON algorithms(updated_at DESC);
            CREATE INDEX IF NOT EXISTS algorithm_snippets_algorithm
                ON algorithm_snippets(algorithm_id);
            CREATE INDEX IF NOT EXISTS algorithm_snippets_updated
                ON algorithm_snippets(updated_at DESC);
            CREATE INDEX IF NOT EXISTS algorithm_links_algorithm
                ON algorithm_links(algorithm_id);
            CREATE INDEX IF NOT EXISTS problem_tests_problem
                ON problem_tests(problem_id, ordinal);
        """)
        problem_columns = {
            row["name"] for row in self.db.execute("PRAGMA table_info(problems)")
        }
        if "algorithm_id" not in problem_columns:
            with self.db:
                self.db.execute(
                    "ALTER TABLE problems ADD COLUMN algorithm_id TEXT "
                    "REFERENCES algorithms(id) ON DELETE SET NULL"
                )
        order_added = "algorithm_order" not in problem_columns
        if order_added:
            with self.db:
                self.db.execute(
                    "ALTER TABLE problems ADD COLUMN algorithm_order "
                    "INTEGER NOT NULL DEFAULT 0"
                )
        global_order_added = "global_order" not in problem_columns
        if global_order_added:
            with self.db:
                self.db.execute(
                    "ALTER TABLE problems ADD COLUMN global_order "
                    "INTEGER NOT NULL DEFAULT 0"
                )
        schema_version = self.db.execute(
            "SELECT value FROM settings WHERE key='schema_version'"
        ).fetchone()[0]
        if int(schema_version) not in SUPPORTED_DATABASE_VERSIONS:
            raise AppError("数据库版本不兼容，请使用较新版本程序", 500, "schema_version")
        problem_sql = self.db.execute(
            "SELECT sql FROM sqlite_master WHERE type='table' AND name='problems'"
        ).fetchone()[0]
        if "CHECK(platform IN ('codeforces','atcoder'))" in problem_sql:
            self._rebuild_problems_for_custom_platforms()
        contest_sql = self.db.execute(
            "SELECT sql FROM sqlite_master WHERE type='table' AND name='contests'"
        ).fetchone()[0]
        if "CHECK(platform IN ('codeforces','atcoder'))" in contest_sql:
            self._rebuild_contests_for_custom_platforms()
        contest_problem_order_added = "contest_order" not in {
            row["name"] for row in self.db.execute("PRAGMA table_info(problems)")
        }
        if contest_problem_order_added:
            with self.db:
                self.db.execute(
                    "ALTER TABLE problems ADD COLUMN contest_order "
                    "INTEGER NOT NULL DEFAULT 0"
                )
        contest_columns = {
            row["name"] for row in self.db.execute("PRAGMA table_info(contests)")
        }
        algorithm_columns = {
            row["name"] for row in self.db.execute("PRAGMA table_info(algorithms)")
        }
        contest_order_added = "sort_order" not in contest_columns
        algorithm_order_added = "sort_order" not in algorithm_columns
        if contest_order_added:
            with self.db:
                self.db.execute(
                    "ALTER TABLE contests ADD COLUMN sort_order "
                    "INTEGER NOT NULL DEFAULT 0"
                )
        if algorithm_order_added:
            with self.db:
                self.db.execute(
                    "ALTER TABLE algorithms ADD COLUMN sort_order "
                    "INTEGER NOT NULL DEFAULT 0"
                )
        if int(schema_version) < 7 or order_added:
            self._initialize_algorithm_problem_orders()
        if int(schema_version) < 7 or global_order_added:
            self._initialize_problem_global_orders()
        if int(schema_version) < 9 or contest_order_added:
            self._initialize_entity_orders("contests")
        if int(schema_version) < 9 or algorithm_order_added:
            self._initialize_entity_orders("algorithms")
        if int(schema_version) < 10 or contest_problem_order_added:
            self._initialize_contest_problem_orders()
        with self.db:
            self.db.execute("""CREATE TABLE IF NOT EXISTS problem_contests (
                problem_id TEXT NOT NULL REFERENCES problems(id) ON DELETE CASCADE,
                contest_id TEXT NOT NULL REFERENCES contests(id) ON DELETE CASCADE,
                joined_order INTEGER NOT NULL, contest_order INTEGER NOT NULL,
                PRIMARY KEY(problem_id,contest_id))""")
            self.db.execute("CREATE INDEX IF NOT EXISTS contest_members ON problem_contests(contest_id,contest_order)")
            if int(schema_version) < 15:
                self.db.execute("""INSERT OR IGNORE INTO problem_contests SELECT id,contest_id,0,contest_order
                    FROM problems WHERE contest_id IS NOT NULL""")
        self._upgrade_problem_constraints()
        self._initialize_problem_study(schema_version)
        self.db.executescript("""
            CREATE INDEX IF NOT EXISTS problems_contest ON problems(contest_id);
            CREATE INDEX IF NOT EXISTS problems_contest_order
                ON problems(contest_id, contest_order, updated_at DESC);
            CREATE INDEX IF NOT EXISTS problems_algorithm ON problems(algorithm_id);
            CREATE INDEX IF NOT EXISTS problems_algorithm_order
                ON problems(algorithm_id, algorithm_order, updated_at DESC);
            CREATE INDEX IF NOT EXISTS problems_global_order
                ON problems(global_order, updated_at DESC);
            CREATE INDEX IF NOT EXISTS problems_updated ON problems(updated_at DESC);
            CREATE INDEX IF NOT EXISTS contests_sort_order
                ON contests(sort_order, updated_at DESC);
            CREATE INDEX IF NOT EXISTS algorithms_sort_order
                ON algorithms(sort_order, updated_at DESC);
        """)
        self._flush_pending()
        self._migrate_profile_avatar()
        self._initialize_card_colors()
        with self.db:
            self._sync_platform_orders(initialize=True)

    def _upgrade_problem_constraints(self):
        schema = self.db.execute("SELECT sql FROM sqlite_master WHERE name='problems'").fetchone()[0]
        has_copy_number = any(col[1] == 'copy_number' for col in self.db.execute('PRAGMA table_info(problems)'))
        needs_language = not _has_problem_language_check(schema)
        schema, removed = re.subn(r',\s*UNIQUE\s*\(\s*platform\s*,\s*normalized_url\s*\)', '', schema, flags=re.I)
        if has_copy_number and not needs_language and not removed:
            return
        if not removed:
            for index in self.db.execute('PRAGMA index_list(problems)'):
                if index[2] and [c[2] for c in self.db.execute('SELECT * FROM pragma_index_info(?)', (index[1],))] == ['platform','normalized_url']:
                    raise AppError('题库链接索引结构不符合预期，迁移已停止', 500)
        start = schema.index('(')
        definition = schema[start:].rstrip()
        if needs_language:
            definition = definition[:-1] + ', ' + _PROBLEM_LANGUAGE_CHECK + ')'
        dependents = self.db.execute("SELECT sql FROM sqlite_master WHERE tbl_name='problems' "
                                     "AND type IN ('index','trigger') AND sql IS NOT NULL ORDER BY type").fetchall()
        self.db.commit()
        self.db.execute('PRAGMA foreign_keys=OFF')
        try:
            with self.db:
                self.db.execute('BEGIN')
                self.db.execute('CREATE TABLE problems_next ' + definition)
                self.db.execute('INSERT INTO problems_next SELECT * FROM problems')
                self.db.execute('DROP TABLE problems')
                self.db.execute('ALTER TABLE problems_next RENAME TO problems')
                if not has_copy_number:
                    self.db.execute('ALTER TABLE problems ADD COLUMN copy_number INTEGER NOT NULL DEFAULT 1')
                for (sql,) in dependents:
                    self.db.execute(sql)
                self.db.execute('CREATE INDEX IF NOT EXISTS problems_url ON problems(normalized_url)')
                self.db.execute('CREATE INDEX IF NOT EXISTS problems_name ON problems(name COLLATE NOCASE)')
                if self.db.execute('PRAGMA foreign_key_check').fetchone():
                    raise AppError('迁移后题目关联校验失败，已回滚', 500)
        finally:
            self.db.execute('PRAGMA foreign_keys=ON')

    def _initialize_problem_study(self, schema_version):
        columns = {r["name"] for r in self.db.execute("PRAGMA table_info(problems)")}
        has_tags = self.db.execute(
            "SELECT 1 FROM sqlite_master WHERE type='table' AND name='problem_algorithms'"
        ).fetchone()
        if int(schema_version) >= 11 and has_tags and {"study_status", "mistake_note"} <= columns:
            if int(schema_version) < DATABASE_SCHEMA_VERSION:
                with self.db:
                    self.db.execute("UPDATE settings SET value=? WHERE key='schema_version'",
                                    (str(DATABASE_SCHEMA_VERSION),))
            return
        with self.db:
            self.db.execute("BEGIN")
            if "study_status" not in columns:
                self.db.execute(
                    "ALTER TABLE problems ADD COLUMN study_status TEXT NOT NULL DEFAULT 'unseen' "
                    "CHECK(study_status IN ('unseen','todo','done'))"
                )
            if "mistake_note" not in columns:
                self.db.execute("ALTER TABLE problems ADD COLUMN mistake_note TEXT NOT NULL DEFAULT ''")
            self.db.execute("""
                CREATE TABLE IF NOT EXISTS problem_algorithms (
                    problem_id TEXT NOT NULL REFERENCES problems(id) ON DELETE CASCADE,
                    algorithm_id TEXT NOT NULL REFERENCES algorithms(id) ON DELETE CASCADE,
                    tag_order INTEGER NOT NULL, problem_order INTEGER NOT NULL,
                    PRIMARY KEY(problem_id, algorithm_id)
                )""")
            self.db.execute("CREATE INDEX IF NOT EXISTS problem_algorithms_order "
                            "ON problem_algorithms(algorithm_id, problem_order)")
            self.db.execute("""
                INSERT OR IGNORE INTO problem_algorithms(problem_id,algorithm_id,tag_order,problem_order)
                SELECT id,algorithm_id,0,algorithm_order FROM problems WHERE algorithm_id IS NOT NULL""")
            self.db.execute("UPDATE settings SET value=? WHERE key='schema_version'",
                            (str(DATABASE_SCHEMA_VERSION),))

    def _platform_orders(self):
        orders = {key: {"version": 1, "problem_ids": []} for key in
                  ("codeforces", "atcoder", "acwing", "luogu", "niuke",
                   "lanqiao", "hdu", "matiji", "leetcode", "poj")}
        for row in self.db.execute(
            "SELECT key,value FROM settings WHERE key GLOB 'platform_problem_order:*'"
        ):
            orders[row[0].split(":", 1)[1]] = json.loads(row[1])
        return orders

    def _write_platform_order(self, key, order):
        self.db.execute("INSERT OR REPLACE INTO settings(key,value) VALUES (?,?)",
                        ("platform_problem_order:" + key, json.dumps(order)))

    def _platform_order(self, key):
        row = self.db.execute("SELECT value FROM settings WHERE key=?",
                              ("platform_problem_order:" + key,)).fetchone()
        return json.loads(row[0]) if row else {"version": 1, "problem_ids": []}

    def _move_platform_member(self, identifier, previous=None, current=None):
        """Single edits only affect these two lists. Startup and bulk changes reconcile all lists."""
        if previous == current:
            return
        if previous is not None:
            order = self._platform_order(previous)
            try:
                order["problem_ids"].remove(identifier)
            except ValueError:
                # A legacy or externally edited list may be incomplete.
                self._sync_platform_orders()
                return
            order["version"] += 1
            self._write_platform_order(previous, order)
        if current is not None:
            order = self._platform_order(current)
            order["problem_ids"].append(identifier)
            order["version"] += 1
            self._write_platform_order(current, order)

    def _sync_platform_orders(self, initialize=False):
        """Reconcile membership inside the caller's transaction; retain manual order.

        A schema-10 database without these settings starts in its previous
        updated_at order. Later members append, and empty groups retain their
        versions so delete/recreate cannot silently accept an old client order.
        """
        saved = {row[0].split(":", 1)[1]: json.loads(row[1]) for row in self.db.execute(
            "SELECT key,value FROM settings WHERE key GLOB 'platform_problem_order:*'")}
        members = {}
        ordering = "updated_at DESC,id" if initialize else "global_order,id"
        for row in self.db.execute("SELECT id,platform FROM problems ORDER BY " + ordering):
            members.setdefault(platform_workspace_key(row["platform"]), []).append(row["id"])
        global_positions = None
        for key in saved.keys() | members.keys():
            current = members.get(key, [])
            old = saved.get(key)
            if old is None:
                self._write_platform_order(key, {"version": 2, "problem_ids": current})
                continue
            current_set = set(current)
            ids = [identifier for identifier in old["problem_ids"] if identifier in current_set]
            kept = set(ids)
            # The membership query already gives insertion order except during
            # startup, where new groups retain the historical recency order.
            added = [identifier for identifier in current if identifier not in kept]
            if initialize and len(added) > 1:
                if global_positions is None:
                    rows = self.db.execute("SELECT id FROM problems ORDER BY global_order,id")
                    global_positions = {row[0]: position for position, row in enumerate(rows)}
                added.sort(key=global_positions.__getitem__)
            ids.extend(added)
            if ids != old["problem_ids"]:
                self._write_platform_order(key, {"version": old["version"] + 1, "problem_ids": ids})

    def reorder_platform_problems(self, platform, payload):
        # Unicode lowercase can expand each character (for example U+0130).
        # Platform names remain limited to 100; this endpoint accepts their keys.
        key = platform_workspace_key(text_value(platform, "平台标识", 200, True))
        with self.lock:
            self._ready()
            current = self._platform_order(key)
            if type(payload.get("version")) is not int or payload["version"] != current["version"]:
                raise AppError("平台题目列表已发生变化，请刷新后重试。", 409, "version_conflict")
            ids = payload.get("problem_ids")
            if not isinstance(ids, list) or not all(isinstance(item, str) for item in ids):
                raise AppError("题目顺序格式不正确")
            if len(ids) != len(set(ids)):
                raise AppError("题目顺序中不能包含重复题目")
            if set(ids) != set(current["problem_ids"]):
                raise AppError("题目列表已发生变化，请刷新后重试。", 409, "problem_set_changed")
            version = current["version"] + 1
            with self.db:
                self._write_platform_order(key, {"version": version, "problem_ids": ids})
            return {"platform": key, "platform_order_version": version, "problem_ids": ids}

    def _initialize_card_colors(self):
        with self.db:
            for kind, table in (("algorithm", "algorithms"), ("contest", "contests")):
                rows = self.db.execute(
                    f"SELECT t.id,s.value FROM {table} t LEFT JOIN settings s ON s.key=? || t.id "
                    "ORDER BY t.sort_order,t.updated_at DESC,t.id", (f"card_color:{kind}:",)
                )
                missing = [identifier for identifier, color in rows if color not in CARD_COLORS]
                if missing:
                    self._assign_card_colors(kind, missing)

    def _card_color(self, kind, identifier):
        row = self.db.execute(
            "SELECT value FROM settings WHERE key=?",
            (f"card_color:{kind}:{identifier}",),
        ).fetchone()
        return row[0] if row and row[0] in CARD_COLORS else None

    def _assign_card_colors(self, kind, identifiers):
        counter = f"card_color_next:{kind}"
        row = self.db.execute("SELECT value FROM settings WHERE key=?", (counter,)).fetchone()
        try:
            index = int(row[0]) % len(CARD_COLORS) if row else 0
        except ValueError:
            index = 0
        self.db.executemany(
            "INSERT OR REPLACE INTO settings(key,value) VALUES (?,?)",
            ((f"card_color:{kind}:{identifier}", CARD_COLORS[(index + offset) % len(CARD_COLORS)])
             for offset, identifier in enumerate(identifiers)),
        )
        self.db.execute("INSERT OR REPLACE INTO settings(key,value) VALUES (?,?)",
                        (counter, str((index + len(identifiers)) % len(CARD_COLORS))))

    def _backup_before_schema_upgrade(self):
        backup_root = self.data_dir.parent / "backups"
        stamp = datetime.now().strftime("%Y%m%d-%H%M%S-%f")
        target = backup_root / f"before-schema-upgrade-{stamp}"
        target.mkdir(parents=True, exist_ok=False)
        for name in ("archive.sqlite3", "codes", "avatar"):
            source = self.data_dir / name
            if not source.exists():
                continue
            destination = target / name
            if source.is_dir():
                shutil.copytree(source, destination)
            else:
                shutil.copy2(source, destination)
        (target / "manifest.json").write_text(
            json.dumps(
                {
                    "format": 1,
                    "reason": "schema-upgrade",
                    "app_version": APP_VERSION,
                    "created_at": now(),
                },
                ensure_ascii=False,
                indent=2,
            )
            + "\n",
            encoding="utf-8",
        )
        return target

    def close(self):
        with self.lock:
            self.db.close()
            if self.process_lock:
                self.process_lock.close()

    def backup_directory(self):
        return self.data_dir.parent / "backups"

    def _undo_prefix(self):
        # Libraries in sibling directories may share the same backup directory.
        identity = os.path.normcase(str(self.data_dir)).encode("utf-8")
        return f"AlgoArchive-undo-{hashlib.sha256(identity).hexdigest()[:16]}-"

    def _undo_archives(self):
        prefix = self._undo_prefix()
        return [p for p in self.backup_directory().glob(prefix + "*.zip")
                if re.fullmatch(r"\d{8}-\d{6}-\d{6}\.zip", p.name[len(prefix):])
                and not p.is_symlink() and p.is_file()]

    def discard_undo_archives(self, keep=None):
        for path in self._undo_archives():
            if path.name != keep:
                try:
                    path.unlink(missing_ok=True)
                except OSError:
                    print("临时回退包正被占用，将在下次启动时重试清理。", file=sys.stderr)

    def _prune_backups(self, keep=20):
        backups = sorted(
            self.backup_directory().glob("AlgoArchive-backup-*.zip"),
            key=lambda path: path.stat().st_mtime,
            reverse=True,
        )
        for old in backups[keep:]:
            old.unlink(missing_ok=True)

    def create_backup(self, *, temporary_undo=False):
        with self.lock:
            self._ready()
            backup_dir = self.backup_directory()
            backup_dir.mkdir(parents=True, exist_ok=True)
            stamp = datetime.now().strftime("%Y%m%d-%H%M%S-%f")
            prefix = self._undo_prefix() if temporary_undo else "AlgoArchive-backup-"
            name = f"{prefix}{stamp}.zip"
            destination = backup_dir / name
            staging = Path(
                tempfile.mkdtemp(prefix=".algoarchive-backup-", dir=str(self.data_dir.parent))
            )
            try:
                staged_database = staging / "archive.sqlite3"
                with closing(sqlite3.connect(str(staged_database))) as target:
                    self.db.backup(target)
                    target.commit()
                for directory in ("codes", "avatar"):
                    source = self.data_dir / directory
                    if source.is_dir():
                        shutil.copytree(source, staging / directory)
                    else:
                        (staging / directory).mkdir()
                manifest = {
                    "format": 1,
                    "app_version": APP_VERSION,
                    "database_schema": DATABASE_SCHEMA_VERSION,
                    "created_at": now(),
                    "counts": {
                        table: self.db.execute(
                            f"SELECT COUNT(*) FROM {table}"
                        ).fetchone()[0]
                        for table in ("contests", "problems", "algorithms")
                    },
                }
                (staging / "manifest.json").write_text(
                    json.dumps(manifest, ensure_ascii=False, indent=2) + "\n",
                    encoding="utf-8",
                )
                files = sorted(path for path in staging.rglob("*") if path.is_file())
                self._validate_backup_members([
                    (path.relative_to(staging).as_posix(), path.stat().st_size)
                    for path in files
                ])
                with zipfile.ZipFile(
                    destination,
                    "w",
                    compression=zipfile.ZIP_DEFLATED,
                    compresslevel=6,
                ) as archive:
                    for path in files:
                        archive.write(path, path.relative_to(staging).as_posix())
                if destination.stat().st_size > MAX_BACKUP_UPLOAD_BYTES:
                    raise AppError("备份超过可导入的压缩大小限制", 413, "backup_too_large")
                with zipfile.ZipFile(destination) as archive:
                    self._validate_backup_members([
                        (item.filename, item.file_size) for item in archive.infolist()
                    ])
                    if archive.testzip() is not None:
                        raise AppError("备份校验失败，未保存备份", 500, "backup_invalid")
                if inspect_data_directory(staging)["state"] != "valid":
                    raise AppError("备份副本不完整，未保存备份", 500, "backup_invalid")
            except Exception:
                destination.unlink(missing_ok=True)
                raise
            finally:
                shutil.rmtree(staging, ignore_errors=True)
            if not temporary_undo:
                self._prune_backups()
            return {
                "name": name,
                "path": str(destination),
                "size": destination.stat().st_size,
                "created_at": datetime.fromtimestamp(
                    destination.stat().st_mtime,
                    tz=timezone.utc,
                ).isoformat().replace("+00:00", "Z"),
            }

    def list_backups(self):
        with self.lock:
            return self._list_backups_locked()

    def _list_backups_locked(self):
        backup_dir = self.backup_directory()
        if not backup_dir.exists():
            return []
        items = []
        for path in sorted(
            [*backup_dir.glob("AlgoArchive-backup-*.zip"), *self._undo_archives()],
            key=lambda item: item.stat().st_mtime,
            reverse=True,
        ):
            items.append(
                {
                    "name": path.name,
                    "path": str(path),
                    "size": path.stat().st_size,
                    "created_at": datetime.fromtimestamp(
                        path.stat().st_mtime,
                        tz=timezone.utc,
                    ).isoformat().replace("+00:00", "Z"),
                }
            )
        return items

    def import_backup_file(self, source_path, original_name=""):
        source_path = Path(source_path)
        staging = Path(
            tempfile.mkdtemp(
                prefix=".algoarchive-import-backup-",
                dir=str(self.data_dir.parent),
            )
        )
        try:
            with zipfile.ZipFile(source_path) as archive:
                self._safe_extract_backup(archive, staging)
            (staging / "codes").mkdir(exist_ok=True)
            (staging / "avatar").mkdir(exist_ok=True)
            manifest = staging / "manifest.json"
            if not manifest.is_file():
                raise AppError("备份缺少 manifest.json", 400, "backup_invalid")
            try:
                manifest_data = json.loads(manifest.read_text(encoding="utf-8"))
            except (OSError, UnicodeError, ValueError) as exc:
                raise AppError("备份清单格式不正确", 400, "backup_invalid") from exc
            if not isinstance(manifest_data, dict):
                raise AppError("备份清单必须是 JSON 对象", 400, "backup_invalid")
            if manifest_data.get("format") != 1:
                raise AppError("备份格式不受支持", 400, "backup_incompatible")
            if inspect_data_directory(staging)["state"] != "valid":
                raise AppError("备份中的数据库或代码文件不完整", 400, "backup_invalid")
        except (zipfile.BadZipFile, OSError) as exc:
            raise AppError("备份文件不是有效的 ZIP", 400, "backup_invalid") from exc
        finally:
            shutil.rmtree(staging, ignore_errors=True)
        backup_dir = self.backup_directory()
        backup_dir.mkdir(parents=True, exist_ok=True)
        stamp = datetime.now().strftime("%Y%m%d-%H%M%S-%f")
        safe_stem = re.sub(
            r"[^A-Za-z0-9._-]+",
            "-",
            Path(original_name or "imported").stem,
        ).strip(".-")[:60]
        destination = backup_dir / (
            f"AlgoArchive-backup-{stamp}-{safe_stem or 'imported'}.zip"
        )
        shutil.copy2(source_path, destination)
        self._prune_backups()
        return {
            "name": destination.name,
            "path": str(destination),
            "size": destination.stat().st_size,
            "created_at": datetime.fromtimestamp(
                destination.stat().st_mtime,
                tz=timezone.utc,
            ).isoformat().replace("+00:00", "Z"),
        }

    @staticmethod
    def _validate_backup_members(members):
        if len(members) > MAX_BACKUP_MEMBERS:
            raise AppError(f"备份文件数量超过 {MAX_BACKUP_MEMBERS} 个", 413, "backup_too_large")
        total_size = 0
        names = set()
        allowed = re.compile(
            r"^(?:manifest\.json|archive\.sqlite3|"
            r"codes/[a-f0-9]{32}\.(?:cpp|py|java|txt)|"
            r"avatar/avatar\.(?:png|jpg|webp))$"
        )
        for filename, size in members:
            name = filename.replace("\\", "/")
            if (
                name.startswith("/")
                or ".." in Path(name).parts
                or not allowed.fullmatch(name)
                or name in names
            ):
                raise AppError("备份文件包含不安全的路径", 400, "backup_invalid")
            names.add(name)
            total_size += size
            if total_size > MAX_BACKUP_EXPANDED_BYTES:
                raise AppError("备份解压后超过容量限制（默认 2 GiB）", 413, "backup_too_large")

    def _safe_extract_backup(self, archive, destination):
        members = archive.infolist()
        self._validate_backup_members([(item.filename, item.file_size) for item in members])
        for member in members:
            name = member.filename.replace("\\", "/")
            target = destination / name
            target.parent.mkdir(parents=True, exist_ok=True)
            with archive.open(member) as source, target.open("wb") as output:
                shutil.copyfileobj(source, output)

    def restore_backup(self, name, confirmed=False):
        with self.lock:
            return self._restore_backup_locked(name, confirmed)

    def _restore_backup_locked(self, name, confirmed=False, *, rewind=None):
        self._ready()
        if confirmed is not True:
            raise AppError("恢复备份会覆盖当前数据，请再次确认", 400, "confirmation_required")
        if not isinstance(name, str) or Path(name).name != name:
            raise AppError("备份名称无效", 400, "backup_invalid")
        archive_path = self.backup_directory() / name
        if not archive_path.is_file() or archive_path.suffix.casefold() != ".zip":
            raise AppError("备份文件不存在", 404, "backup_not_found")
        staging = Path(
            tempfile.mkdtemp(prefix=".algoarchive-restore-", dir=str(self.data_dir.parent))
        )
        rollback_database = staging / "rollback.sqlite3"
        old_codes = self.data_dir / ".codes-before-restore"
        old_avatar = self.data_dir / ".avatar-before-restore"
        try:
            with zipfile.ZipFile(archive_path) as archive:
                self._safe_extract_backup(archive, staging)
            (staging / "codes").mkdir(exist_ok=True)
            (staging / "avatar").mkdir(exist_ok=True)
            manifest_path = staging / "manifest.json"
            if not manifest_path.is_file():
                raise AppError("备份缺少 manifest.json", 400, "backup_invalid")
            try:
                manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
            except (OSError, UnicodeError, ValueError) as exc:
                raise AppError("备份清单格式不正确", 400, "backup_invalid") from exc
            if not isinstance(manifest, dict):
                raise AppError("备份清单必须是 JSON 对象", 400, "backup_invalid")
            if manifest.get("format") != 1:
                raise AppError("备份格式不受支持", 400, "backup_incompatible")
            if rewind is not None:
                # Only the local terminal supplies a patch, applied to a fresh safety copy.
                rewind(staging)
            # Migrate the restored staging copy before swapping it into the live
            # connection, so old backups become usable without a restart.
            with closing(Repository(staging, acquire_lock=False)) as upgrader:
                # Terminal undo keeps the current artwork; ZIP restores use the backup's preference.
                if rewind is not None:
                    art = self.get_sidebar_art()
                    if upgrader.get_sidebar_art() != art:
                        upgrader.update_sidebar_art(art)
            state = inspect_data_directory(staging)
            if state["state"] != "valid":
                raise AppError(
                    "备份中的数据库或代码文件不完整",
                    400,
                    "backup_invalid",
                )
            current_backup = self.create_backup() if rewind is None else {"name": name}
            with self.lock:
                previous_platform_orders = self._platform_orders()
                with closing(sqlite3.connect(str(rollback_database))) as rollback:
                    self.db.backup(rollback)
                    rollback.commit()
                self.db.commit()
                for old in (old_codes, old_avatar):
                    if old.exists():
                        shutil.rmtree(old)
                try:
                    os.replace(self.data_dir / "codes", old_codes)
                    os.replace(self.data_dir / "avatar", old_avatar)
                    os.replace(staging / "codes", self.data_dir / "codes")
                    os.replace(staging / "avatar", self.data_dir / "avatar")
                    with closing(
                        sqlite3.connect(str(staging / "archive.sqlite3"))
                    ) as source:
                        source.backup(self.db)
                    self.db.commit()
                    self._flush_pending()
                    # Restore the saved order, but invalidate all pre-restore
                    # browser versions, including deleted/custom platforms.
                    restored_platform_orders = self._platform_orders()
                    with self.db:
                        for key in previous_platform_orders.keys() | restored_platform_orders.keys():
                            previous = previous_platform_orders.get(key, {"version": 1})
                            restored = restored_platform_orders.get(key, {"version": 1, "problem_ids": []})
                            self._write_platform_order(key, {
                                "version": max(previous["version"], restored["version"]) + 1,
                                "problem_ids": restored["problem_ids"],
                            })
                except Exception:
                    with closing(sqlite3.connect(str(rollback_database))) as rollback:
                        rollback.backup(self.db)
                    self.db.commit()
                    for current, old in (
                        (self.data_dir / "codes", old_codes),
                        (self.data_dir / "avatar", old_avatar),
                    ):
                        if old.exists():
                            shutil.rmtree(current, ignore_errors=True)
                            os.replace(old, current)
                    raise
                shutil.rmtree(old_codes, ignore_errors=True)
                shutil.rmtree(old_avatar, ignore_errors=True)
            return {
                "ok": True,
                "current_backup": current_backup,
                "restored_from": name,
                "counts": state.get("counts", {}),
            }
        finally:
            shutil.rmtree(staging, ignore_errors=True)

    def relocate_to(self, target, commit=None):
        # Keep the barrier after success: queued writes must not reach the old library.
        with self.lock:
            self._ready()
            self.maintenance = True
            self._migration_owner = threading.get_ident()
            try:
                result = self._relocate_locked(target)
                if commit is not None:
                    commit(result)
                return result
            except Exception:
                self.maintenance = False
                raise
            finally:
                self._migration_owner = None

    def _relocate_locked(self, target):
        target = Path(target).expanduser().resolve()
        source = self.data_dir.resolve()
        if target == source:
            raise AppError("新数据目录与当前目录相同")
        if target.is_relative_to(source) or source.is_relative_to(target):
            raise AppError("新旧数据目录不能互相包含")
        state = inspect_data_directory(target)
        if state["state"] == "valid":
            raise AppError(
                "新数据目录已有有效数据，不能覆盖或合并",
                409,
                "data_conflict",
                path=str(target),
            )
        if state["state"] not in {"empty", "residual"}:
            raise AppError(
                "新数据目录不完整或不可用，请先检查",
                409,
                "data_incomplete",
                path=str(target),
            )
        target.parent.mkdir(parents=True, exist_ok=True)
        staging = Path(
            tempfile.mkdtemp(
                prefix=".algoarchive-relocating-",
                dir=str(target.parent),
            )
        )
        backup = None
        try:
            backup = self.create_backup()
            with zipfile.ZipFile(backup["path"]) as archive:
                self._safe_extract_backup(archive, staging)
            (staging / "codes").mkdir(exist_ok=True)
            (staging / "avatar").mkdir(exist_ok=True)
            (staging / "manifest.json").unlink(missing_ok=True)
            if inspect_data_directory(staging)["state"] != "valid":
                raise AppError("迁移副本校验失败，原数据未改变", 500, "migration_failed")
            if target.exists():
                for residual in ("runtime.lock", "runtime.lock.pending"):
                    (target / residual).unlink(missing_ok=True)
                target.rmdir()
            os.replace(staging, target)
        finally:
            shutil.rmtree(staging, ignore_errors=True)
        return {
            "ok": True,
            "old_data_dir": str(source),
            "new_data_dir": str(target),
            "backup": backup,
        }

    def _rebuild_problems_for_custom_platforms(self):
        """Remove the legacy fixed platform CHECK without losing problem rows."""
        self.db.commit()
        self.db.execute("PRAGMA foreign_keys=OFF")
        try:
            with self.db:
                self.db.execute("DROP TABLE IF EXISTS problems_schema4")
                self.db.execute("""
                    CREATE TABLE problems_schema4 (
                        id TEXT PRIMARY KEY,
                        platform TEXT NOT NULL,
                        number TEXT NOT NULL DEFAULT '', name TEXT NOT NULL DEFAULT '',
                        url TEXT NOT NULL, normalized_url TEXT NOT NULL,
                        language TEXT NOT NULL CHECK(language IN ('cpp','python','java','other')),
                        contest_id TEXT REFERENCES contests(id) ON DELETE SET NULL,
                        algorithm_id TEXT REFERENCES algorithms(id) ON DELETE SET NULL,
                        algorithm_order INTEGER NOT NULL DEFAULT 0,
                        global_order INTEGER NOT NULL DEFAULT 0,
                        code_path TEXT NOT NULL UNIQUE,
                        created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
                        version INTEGER NOT NULL DEFAULT 1,
                        UNIQUE(platform, normalized_url)
                    )
                """)
                self.db.execute("""
                    INSERT INTO problems_schema4
                        (id,platform,number,name,url,normalized_url,language,
                         contest_id,algorithm_id,algorithm_order,global_order,code_path,
                         created_at,updated_at,version)
                    SELECT id,platform,number,name,url,normalized_url,language,
                           contest_id,algorithm_id,algorithm_order,global_order,code_path,
                           created_at,updated_at,version
                    FROM problems
                """)
                self.db.execute("DROP TABLE problems")
                self.db.execute("ALTER TABLE problems_schema4 RENAME TO problems")
                if self.db.execute("PRAGMA foreign_key_check").fetchone():
                    raise AppError(
                        "数据库关联数据不完整，无法升级，请先恢复最近备份",
                        500,
                        "storage_error",
                    )
        finally:
            self.db.execute("PRAGMA foreign_keys=ON")

    def _initialize_algorithm_problem_orders(self):
        rows = self.db.execute(
            "SELECT id,algorithm_id FROM problems "
            "WHERE algorithm_id IS NOT NULL "
            "ORDER BY algorithm_id,updated_at DESC,id"
        ).fetchall()
        counters = {}
        updates = []
        for row in rows:
            order = counters.get(row["algorithm_id"], 0)
            updates.append((order, row["id"]))
            counters[row["algorithm_id"]] = order + 1
        with self.db:
            self.db.executemany(
                "UPDATE problems SET algorithm_order=? WHERE id=?",
                updates,
            )

    def _initialize_contest_problem_orders(self):
        rows = self.db.execute(
            "SELECT id,contest_id FROM problems WHERE contest_id IS NOT NULL "
            "ORDER BY contest_id,updated_at DESC,id"
        ).fetchall()
        counters = {}
        updates = []
        for row in rows:
            order = counters.get(row["contest_id"], 0)
            updates.append((order, row["id"]))
            counters[row["contest_id"]] = order + 1
        with self.db:
            self.db.executemany(
                "UPDATE problems SET contest_order=? WHERE id=?", updates
            )

    def _initialize_problem_global_orders(self):
        rows = self.db.execute(
            "SELECT id FROM problems ORDER BY updated_at DESC,id"
        ).fetchall()
        with self.db:
            self.db.executemany(
                "UPDATE problems SET global_order=? WHERE id=?",
                [(order, row["id"]) for order, row in enumerate(rows)],
            )

    def _initialize_entity_orders(self, table):
        if table not in {"contests", "algorithms"}:
            raise ValueError("unsupported ordered table")
        rows = self.db.execute(
            f"SELECT id FROM {table} ORDER BY updated_at DESC,id"
        ).fetchall()
        with self.db:
            self.db.executemany(
                f"UPDATE {table} SET sort_order=? WHERE id=?",
                [(order, row["id"]) for order, row in enumerate(rows)],
            )

    def _rebuild_contests_for_custom_platforms(self):
        """Remove the legacy fixed platform CHECK without losing contest rows."""
        self.db.commit()
        self.db.execute("PRAGMA foreign_keys=OFF")
        try:
            with self.db:
                self.db.execute("DROP TABLE IF EXISTS contests_schema5")
                self.db.execute("""
                    CREATE TABLE contests_schema5 (
                        id TEXT PRIMARY KEY,
                        platform TEXT NOT NULL,
                        title TEXT NOT NULL, url TEXT NOT NULL,
                        created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
                        version INTEGER NOT NULL DEFAULT 1
                    )
                """)
                self.db.execute("""
                    INSERT INTO contests_schema5
                        (id,platform,title,url,created_at,updated_at,version)
                    SELECT id,platform,title,url,created_at,updated_at,version
                    FROM contests
                """)
                self.db.execute("DROP TABLE contests")
                self.db.execute("ALTER TABLE contests_schema5 RENAME TO contests")
                if self.db.execute("PRAGMA foreign_key_check").fetchone():
                    raise AppError(
                        "数据库关联数据不完整，无法升级，请先恢复最近备份",
                        500,
                        "storage_error",
                    )
        finally:
            self.db.execute("PRAGMA foreign_keys=ON")

    def _path(self, relative):
        # Never use user-supplied paths, even when a database was manually edited.
        if not re.fullmatch(r"codes/[a-f0-9]{32}\.(cpp|py|java|txt)", relative):
            raise AppError("代码文件路径不合法，请恢复完整备份", 500, "storage_error")
        # The strict relative-path check above prevents traversal. Avoid resolving
        # the full path because Windows may map a logical LocalAppData path to a
        # different virtualized final path for Microsoft Store-hosted processes.
        return self.data_dir / relative

    @staticmethod
    def _sync_directory(path):
        if os.name != "nt":
            fd = os.open(str(path), os.O_RDONLY)
            try:
                os.fsync(fd)
            finally:
                os.close(fd)

    def _flush_pending(self):
        try:
            last_id = None
            for op in self.db.execute("SELECT * FROM pending_files ORDER BY id"):
                path = self._path(op["path"])
                if self.before_file_change:
                    self.before_file_change(path)
                if op["action"] == "write":
                    temp = path.with_name(path.name + ".pending")
                    with temp.open("wb") as stream:
                        stream.write(op["content"])
                        stream.flush()
                        os.fsync(stream.fileno())
                    os.replace(temp, path)
                else:
                    path.unlink(missing_ok=True)
                last_id = op["id"]
            if last_id is not None:
                # _path restricts every entry to codes/. Only acknowledge the batch
                # after all replacements and deletions are durable. A failure leaves
                # the entire ordered, idempotent batch available for replay.
                self._sync_directory(self.data_dir / "codes")
                with self.db:
                    self.db.execute("DELETE FROM pending_files WHERE id<=?", (last_id,))
        except OSError as exc:
            raise AppError("代码文件写入尚未完成，请检查磁盘空间和目录权限，重启后会自动恢复。请勿删除 data 目录。", 503, "storage_pending") from exc

    def _ready(self):
        if self.maintenance and self._migration_owner != threading.get_ident():
            raise AppError("数据正在迁移，修改未保存。请等待程序退出后重新打开。",
                           503, "storage_maintenance")
        self._flush_pending()

    def _avatar_path(self, relative):
        if not re.fullmatch(AVATAR_PATH_PATTERN, relative):
            return None
        return self.data_dir / relative

    def _write_avatar_file(self, raw, extension):
        target = self.avatar_dir / f"avatar{extension}"
        if self.before_file_change:
            self.before_file_change(target)
        temp = target.with_name(target.name + ".pending")
        try:
            with temp.open("wb") as stream:
                stream.write(raw)
                stream.flush()
                os.fsync(stream.fileno())
            os.replace(temp, target)
            self._sync_directory(target.parent)
        except OSError as exc:
            raise AppError("头像文件保存失败，请检查数据目录权限", 503, "storage_error") from exc
        return target.relative_to(self.data_dir).as_posix()

    def _remove_avatar_files(self, keep=None):
        for path in self.avatar_dir.glob("avatar.*"):
            relative = path.relative_to(self.data_dir).as_posix()
            if relative != keep:
                if self.before_file_change:
                    self.before_file_change(path)
                path.unlink(missing_ok=True)

    def _migrate_profile_avatar(self):
        rows = self.db.execute(
            "SELECT key,value FROM settings WHERE key IN ('profile_avatar','profile_avatar_path')"
        ).fetchall()
        values = {row[0]: row[1] for row in rows}
        current = self._avatar_path(values.get("profile_avatar_path", ""))
        if current is not None and current.is_file():
            return
        legacy = values.get("profile_avatar", "")
        if not legacy:
            return
        try:
            raw, extension, _ = decode_avatar_data_url(legacy)
            relative = self._write_avatar_file(raw, extension)
        except AppError:
            return
        with self.db:
            self.db.execute(
                "INSERT OR REPLACE INTO settings(key,value) VALUES ('profile_avatar_path',?)",
                (relative,),
            )
            self.db.execute("DELETE FROM settings WHERE key='profile_avatar'")
        self._remove_avatar_files(relative)

    def get_sidebar_art(self):
        with self.lock:
            values = dict(self.db.execute(
                "SELECT key,value FROM settings WHERE key IN ('sidebar_art_image','sidebar_art_hidden')"
            ).fetchall())
            image = values.get("sidebar_art_image", DEFAULT_SIDEBAR_ART)
            return {
                "image": image if image in SIDEBAR_ART_IMAGES else DEFAULT_SIDEBAR_ART,
                "hidden": values.get("sidebar_art_hidden") == "true",
            }

    def update_sidebar_art(self, payload):
        image, hidden = payload.get("image"), payload.get("hidden")
        if image not in SIDEBAR_ART_IMAGES or type(hidden) is not bool:
            raise AppError("请选择内置侧栏插画，并指定是否隐藏")
        with self.lock:
            self._ready()
            with self.db:
                self.db.executemany(
                    "INSERT OR REPLACE INTO settings(key,value) VALUES (?,?)",
                    (("sidebar_art_image", image),
                     ("sidebar_art_hidden", "true" if hidden else "false")),
                )
            return self.get_sidebar_art()

    def get_profile(self):
        rows = self.db.execute(
            "SELECT key,value FROM settings WHERE key IN ('profile_name','profile_avatar_path')"
        ).fetchall()
        values = {row[0]: row[1] for row in rows}
        avatar = ""
        avatar_path = self._avatar_path(values.get("profile_avatar_path", ""))
        if avatar_path is not None and avatar_path.is_file():
            try:
                version = avatar_path.stat().st_mtime_ns
            except OSError:
                version = 0
            avatar = f"/api/profile/avatar?v={version}"
        return {
            "name": values.get("profile_name", ""),
            "avatar": avatar,
        }

    def read_avatar(self):
        with self.lock:
            row = self.db.execute(
                "SELECT value FROM settings WHERE key='profile_avatar_path'"
            ).fetchone()
            if row is None:
                raise AppError("尚未设置头像", 404, "not_found")
            avatar_path = self._avatar_path(row[0])
            if avatar_path is None or not avatar_path.is_file():
                raise AppError("头像文件不存在，请重新设置头像", 404, "not_found")
            try:
                data = avatar_path.read_bytes()
            except OSError as exc:
                raise AppError("头像文件读取失败，请检查数据目录权限", 503, "storage_error") from exc
            if len(data) > MAX_AVATAR_BYTES:
                raise AppError("头像文件超过大小限制，请重新设置头像", 413, "too_large")
            mime = {
                ".png": "image/png",
                ".jpg": "image/jpeg",
                ".webp": "image/webp",
            }[avatar_path.suffix]
            return data, mime

    def update_profile(self, payload):
        name = text_value(payload.get("name"), "用户名", 50, True)
        avatar_supplied = "avatar" in payload
        avatar = payload.get("avatar") if avatar_supplied else None
        decoded = None
        if avatar_supplied and avatar:
            decoded = decode_avatar_data_url(avatar)
        elif avatar_supplied and not isinstance(avatar, str):
            raise AppError("头像必须是图片数据")
        with self.lock:
            self._ready()
            keep = None
            if decoded is not None:
                raw, extension, _ = decoded
                keep = self._write_avatar_file(raw, extension)
            with self.db:
                self.db.execute(
                    "INSERT OR REPLACE INTO settings(key,value) VALUES ('profile_name',?)",
                    (name,),
                )
                self.db.execute("DELETE FROM settings WHERE key='profile_avatar'")
                if avatar_supplied:
                    if keep:
                        self.db.execute(
                            "INSERT OR REPLACE INTO settings(key,value) VALUES ('profile_avatar_path',?)",
                            (keep,),
                        )
                    else:
                        self.db.execute(
                            "DELETE FROM settings WHERE key='profile_avatar_path'"
                        )
            if avatar_supplied:
                self._remove_avatar_files(keep)
        return self.get_profile()

    def _row(self, table, identifier):
        row = self.db.execute(f"SELECT * FROM {table} WHERE id=?", (identifier,)).fetchone()
        if row is None:
            raise AppError("记录不存在或已被删除", 404, "not_found")
        return dict(row)

    @staticmethod
    def _version(row, payload):
        value = payload.get("version")
        if type(value) is not int or value != row["version"]:
            raise AppError("记录已发生变化，请刷新页面后重新操作。未保存的代码请先复制保留。", 409, "version_conflict")

    def _contest(self, identifier):
        row = self._row("contests", identifier)
        row["card_color"] = self._card_color("contest", identifier)
        row["problem_count"] = self.db.execute("SELECT COUNT(*) FROM problem_contests WHERE contest_id=?", (identifier,)).fetchone()[0]
        return row

    def _problem(self, identifier, with_code=True):
        row = self._row("problems", identifier)
        row["code_locked"] = self._code_locked("problem", identifier)
        contest = self.db.execute("SELECT title FROM contests WHERE id=?", (row["contest_id"],)).fetchone()
        row["contest_title"] = contest[0] if contest else None
        algorithm = self.db.execute(
            "SELECT name FROM algorithms WHERE id=?", (row["algorithm_id"],)
        ).fetchone()
        row["algorithm_name"] = algorithm[0] if algorithm else None
        self._attach_contests([row], identifier)
        self._attach_problem_tags([row], identifier)
        if with_code:
            row["solutions"] = [dict(item) for item in self.db.execute(
                "SELECT name,language,code FROM problem_solutions WHERE problem_id=? ORDER BY ordinal",
                (identifier,))]
            try:
                row["code"] = self._path(row["code_path"]).read_bytes().decode("utf-8")
            except (OSError, UnicodeError) as exc:
                raise AppError("代码文件缺失或无法读取，请检查 data/codes 或恢复备份。原记录已保留。", 500, "code_unavailable") from exc
        row["tests"] = self._problem_tests(identifier)
        return row

    def _attach_problem_tags(self, problems, identifier=None):
        by_id = {p["id"]: p for p in problems}
        for p in problems:
            p["algorithm_ids"] = []
            p["algorithm_orders"] = {}
        sql = "SELECT problem_id,algorithm_id,problem_order FROM problem_algorithms"
        params = ()
        if identifier is not None:
            sql += " WHERE problem_id=?"
            params = (identifier,)
        for problem_id, algorithm_id, order in self.db.execute(
                sql + " ORDER BY problem_id,tag_order", params):
            p = by_id[problem_id]
            p["algorithm_ids"].append(algorithm_id)
            p["algorithm_orders"][algorithm_id] = order

    def _problem_tests(self, identifier):
        return [
            {
                "ordinal": row["ordinal"],
                "input": row["input"],
                "output": row["output"],
            }
            for row in self.db.execute(
                "SELECT ordinal,input,output FROM problem_tests "
                "WHERE problem_id=? ORDER BY ordinal",
                (identifier,),
            )
        ]

    @staticmethod
    def _validated_tests(payload):
        if not isinstance(payload, dict):
            raise AppError("测试用例请求格式不正确")
        try:
            return validate_test_cases(payload.get("tests"))
        except ValueError as exc:
            raise AppError(str(exc)) from None

    @staticmethod
    def _same_tests(tests, saved):
        return len(tests) == len(saved) and all(
            case["input"] == old["input"] and case["output"] == old["output"]
            for case, old in zip(tests, saved)
        )

    def _write_problem_tests(self, identifier, tests, timestamp):
        self.db.execute("DELETE FROM problem_tests WHERE problem_id=?", (identifier,))
        self.db.executemany(
            "INSERT INTO problem_tests (problem_id,ordinal,input,output,updated_at) VALUES (?,?,?,?,?)",
            [(identifier, ordinal, item["input"], item["output"], timestamp)
             for ordinal, item in enumerate(tests)],
        )

    def replace_problem_tests(self, identifier, payload):
        tests = self._validated_tests(payload)
        with self.lock:
            self._ready()
            old = self._row("problems", identifier)
            self._version(old, payload)
            timestamp = now()
            with self.db:
                self._write_problem_tests(identifier, tests, timestamp)
                self.db.execute(
                    "UPDATE problems SET updated_at=?,version=version+1 WHERE id=?",
                    (timestamp, identifier),
                )
                self._touch_contests([old["contest_id"]], timestamp)
                self.db.execute("UPDATE algorithms SET updated_at=? WHERE id IN "
                                "(SELECT algorithm_id FROM problem_algorithms WHERE problem_id=?)",
                                (timestamp, identifier))
            return self._problem_tests(identifier)

    def _algorithm_links(self, identifier):
        return [
            dict(row)
            for row in self.db.execute(
                "SELECT id,title,url,normalized_url FROM algorithm_links "
                "WHERE algorithm_id=? ORDER BY rowid",
                (identifier,),
            )
        ]

    def _algorithm_snippets(self, identifier):
        return [
            dict(row)
            for row in self.db.execute(
                "SELECT id,algorithm_id,title,language,code_path,created_at,updated_at,version "
                "FROM algorithm_snippets WHERE algorithm_id=? "
                "ORDER BY updated_at DESC,id",
                (identifier,),
            )
        ]

    def _algorithm(self, identifier):
        row = self._row("algorithms", identifier)
        row["card_color"] = self._card_color("algorithm", identifier)
        row["links"] = self._algorithm_links(identifier)
        row["snippets"] = self._algorithm_snippets(identifier)
        row["problem_count"] = self.db.execute(
            "SELECT COUNT(*) FROM problem_algorithms WHERE algorithm_id=?", (identifier,)
        ).fetchone()[0]
        return row

    def _snippet(self, identifier, with_code=True):
        row = self._row("algorithm_snippets", identifier)
        row["code_locked"] = self._code_locked("snippet", identifier)
        algorithm = self.db.execute(
            "SELECT name FROM algorithms WHERE id=?", (row["algorithm_id"],)
        ).fetchone()
        row["algorithm_name"] = algorithm[0] if algorithm else None
        if with_code:
            try:
                row["code"] = self._path(row["code_path"]).read_bytes().decode("utf-8")
            except (OSError, UnicodeError) as exc:
                raise AppError(
                    "代码文件缺失或无法读取，请检查 data/codes 或恢复备份。原记录已保留。",
                    500,
                    "code_unavailable",
                ) from exc
        return row

    def _code_locked(self, kind, identifier):
        return self.db.execute(
            "SELECT 1 FROM settings WHERE key=? AND value='true'",
            (f"code_lock:{kind}:{identifier}",),
        ).fetchone() is not None

    @staticmethod
    def _validated_code_lock(payload):
        locked = payload.get("code_locked", False)
        if type(locked) is not bool:
            raise AppError("代码锁定状态必须为布尔值")
        return locked

    def _write_code_lock(self, kind, identifier, locked):
        key = f"code_lock:{kind}:{identifier}"
        if locked:
            self.db.execute("INSERT OR REPLACE INTO settings(key,value) VALUES (?, 'true')", (key,))
        else:
            self.db.execute("DELETE FROM settings WHERE key=?", (key,))

    @staticmethod
    def _guard_code_lock(old, payload):
        if old["code_locked"] and any(
            key in payload and payload[key] != old[key] for key in ("code", "language")
        ):
            raise AppError("代码已锁定，请先解锁后再修改代码或语言。", 409, "code_locked")
        if "code_locked" in payload and payload["code_locked"] is not old["code_locked"]:
            raise AppError("请使用代码锁定开关更改锁定状态。", 409, "code_locked")

    def set_code_lock(self, kind, identifier, payload):
        table, read = {"problem": ("problems", self._problem),
                       "snippet": ("algorithm_snippets", self._snippet)}[kind]
        if "code_locked" not in payload:
            raise AppError("请提供代码锁定状态")
        locked = self._validated_code_lock(payload)
        with self.lock:
            self._ready()
            old = read(identifier)
            self._version(old, payload)
            if old["code_locked"] != locked:
                with self.db:
                    self._write_code_lock(kind, identifier, locked)
                    self.db.execute(f"UPDATE {table} SET version=version+1 WHERE id=?", (identifier,))
            return read(identifier)

    def _touch_contests(self, ids, timestamp):
        for identifier in set(ids) - {None}:
            self.db.execute("UPDATE contests SET updated_at=?,version=version+1 WHERE id=?", (timestamp, identifier))

    def _touch_algorithm(self, identifier, timestamp):
        self.db.execute(
            "UPDATE algorithms SET updated_at=? WHERE id=?", (timestamp, identifier)
        )

    def _next_algorithm_order(self, identifier):
        if identifier is None:
            return 0
        row = self.db.execute(
            "SELECT COALESCE(MAX(problem_order),-1)+1 "
            "FROM problem_algorithms WHERE algorithm_id=?",
            (identifier,),
        ).fetchone()
        return int(row[0])

    def _next_contest_order(self, identifier):
        if identifier is None:
            return 0
        row = self.db.execute(
            "SELECT COALESCE(MAX(contest_order),-1)+1 "
            "FROM problem_contests WHERE contest_id=?", (identifier,)
        ).fetchone()
        return int(row[0])

    def _next_problem_global_order(self):
        row = self.db.execute(
            "SELECT COALESCE(MAX(global_order),-1)+1 FROM problems"
        ).fetchone()
        return int(row[0])

    def _next_entity_order(self, table):
        if table not in {"contests", "algorithms"}:
            raise ValueError("unsupported ordered table")
        row = self.db.execute(
            f"SELECT COALESCE(MAX(sort_order),-1)+1 FROM {table}"
        ).fetchone()
        return int(row[0])

    @staticmethod
    def _problem_edit_payload(old, patch):
        merged = {**old, **patch}
        if 'contest_ids' in patch and isinstance(patch['contest_ids'], list):
            wanted = patch['contest_ids']
            if all(isinstance(c, str) for c in wanted) and len(set(wanted)) == len(wanted):
                merged['contest_ids'] = [c for c in old['contest_ids'] if c in wanted] + [c for c in wanted if c not in old['contest_ids']]
        elif 'contest_id' in patch and 'contest_ids' not in patch:
            first = patch['contest_id']
            merged['contest_ids'] = ([first] if first else []) + [c for c in old['contest_ids'][1:] if c != first]
        if "algorithm_ids" not in patch and "algorithm_id" in patch:
            # Legacy forms know only the primary tag. They may replace or clear
            # it, but must never drop the additional tags they could not see.
            primary = patch["algorithm_id"]
            extra = old["algorithm_ids"][1:]
            merged["algorithm_ids"] = ([] if primary in (None, "") else [primary]) + [
                tag for tag in extra if tag != primary
            ]
        return merged

    def _attach_contests(self, rows, identifier=None):
        by_id = {row['id']: row for row in rows}
        for row in rows:
            row['contest_ids'] = []
            row['contest_orders'] = {}
        sql = 'SELECT problem_id,contest_id,contest_order FROM problem_contests'
        params = ()
        if identifier is not None:
            sql += ' WHERE problem_id=?'
            params = (identifier,)
        for pid, cid, order in self.db.execute(sql + ' ORDER BY problem_id,joined_order', params):
            by_id[pid]['contest_ids'].append(cid)
            by_id[pid]['contest_orders'][cid] = order

    def _write_contest_members(self, identifier, ids):
        existing = dict(self.db.execute('SELECT contest_id,contest_order FROM problem_contests '
                                        'WHERE problem_id=? ORDER BY joined_order', (identifier,)))
        if list(existing) != ids:
            self.db.executemany('DELETE FROM problem_contests WHERE problem_id=? AND contest_id=?',
                                ((identifier, cid) for cid in existing.keys() - set(ids)))
            for ordinal, cid in enumerate(ids):
                if cid not in existing:
                    existing[cid] = self._next_contest_order(cid)
                self.db.execute('INSERT INTO problem_contests VALUES (?,?,?,?) ON CONFLICT(problem_id,contest_id) '
                                'DO UPDATE SET joined_order=excluded.joined_order', (identifier,cid,ordinal,existing[cid]))
        self.db.execute('UPDATE problems SET contest_id=?,contest_order=? WHERE id=?',
                        (ids[0] if ids else None, existing[ids[0]] if ids else 0, identifier))

    def _write_study_fields(self, identifier, values):
        """Persist an already validated selection inside the caller's transaction."""
        self._write_contest_members(identifier, values["contest_ids"])
        current = dict(self.db.execute(
            "SELECT algorithm_id,problem_order FROM problem_algorithms "
            "WHERE problem_id=? ORDER BY tag_order", (identifier,)))
        ids = values["algorithm_ids"]
        if list(current) != ids:
            self.db.executemany("DELETE FROM problem_algorithms WHERE problem_id=? AND algorithm_id=?",
                                ((identifier, tag) for tag in current.keys() - set(ids)))
            for ordinal, tag in enumerate(ids):
                if tag in current:
                    self.db.execute("UPDATE problem_algorithms SET tag_order=? WHERE problem_id=? AND algorithm_id=?",
                                    (ordinal, identifier, tag))
                else:
                    current[tag] = self._next_algorithm_order(tag)
                    self.db.execute("INSERT INTO problem_algorithms(problem_id,algorithm_id,tag_order,problem_order) "
                                    "VALUES (?,?,?,?)", (identifier, tag, ordinal, current[tag]))
        primary = ids[0] if ids else None
        self.db.execute("UPDATE problems SET algorithm_id=?,algorithm_order=?,study_status=?,mistake_note=? WHERE id=?",
                        (primary, current.get(primary, 0), values["study_status"], values["mistake_note"], identifier))

    def _validate_problem(self, payload):
        platform = editable_platform_value(payload.get("platform"))
        number = text_value(payload.get("number", ""), "题目编号", 50)
        name = text_value(payload.get("name", ""), "题目名称", 300)
        if not number and not name:
            raise AppError("请至少填写题目编号或名称")
        url = expand_schemeless_url(
            text_value(payload.get("url"), "题目链接", 2048, True)
        )
        language = payload.get("language")
        if not isinstance(language, str) or language not in EXTENSIONS:
            raise AppError("代码语言不受支持")
        contest_id = payload.get("contest_id")
        if contest_id == "":
            contest_id = None
        if contest_id is not None and not isinstance(contest_id,str):
            raise AppError('所属比赛不正确')
        contest_ids = payload.get('contest_ids', [contest_id] if contest_id else [])
        if not isinstance(contest_ids, list) or not all(isinstance(c, str) and c for c in contest_ids) or len(contest_ids) != len(set(contest_ids)):
            raise AppError('所属比赛必须是不重复的比赛 ID 列表')
        contest_id = contest_ids[0] if contest_ids else None
        for member in contest_ids:
            self._row("contests", member)
        if "algorithm_ids" in payload:
            ids = payload["algorithm_ids"]
        else:
            primary = payload.get("algorithm_id")
            ids = [] if primary in (None, "") else [primary]
        if not isinstance(ids, list) or not all(isinstance(tag, str) and tag for tag in ids):
            raise AppError("算法标签必须是算法 ID 列表")
        if len(ids) != len(set(ids)):
            raise AppError("算法标签不能重复")
        for tag in ids:
            self._row("algorithms", tag)
        status = payload.get("study_status", "unseen")
        if status not in ("unseen", "todo", "done"):
            raise AppError("学习状态必须是 unseen、todo 或 done")
        note = payload.get("mistake_note", "")
        if isinstance(note, str):
            note = note.replace("\r\n", "\n").replace("\r", "\n")
        note = multiline_text_value(note, "错题笔记", 10000, trim=False)
        code = payload.get("code", "")
        if not isinstance(code, str):
            raise AppError("代码必须是文本")
        try:
            encoded = code.encode("utf-8")
        except UnicodeError:
            raise AppError("代码包含无效字符") from None
        if len(encoded) > MAX_CODE_BYTES:
            raise AppError("单道题目的代码不能超过 2 MiB", 413, "too_large")
        return dict(platform=platform, number=number, name=name, url=url, normalized_url=url,
                    language=language, contest_id=contest_id, contest_ids=contest_ids, algorithm_id=ids[0] if ids else None,
                    algorithm_ids=ids, study_status=status, mistake_note=note), encoded

    def _validate_algorithm(self, payload):
        name = text_value(payload.get("name"), "算法名称", 200, True)
        category = text_value(payload.get("category", ""), "算法分类", 100)
        description = multiline_text_value(
            payload.get("description", ""), "算法说明", 10_000
        )
        raw_links = payload.get("links", [])
        if not isinstance(raw_links, list):
            raise AppError("参考链接必须是列表")
        if len(raw_links) > 50:
            raise AppError("单个算法最多保存 50 条参考链接", 413, "too_large")
        links = []
        seen = set()
        for item in raw_links:
            if not isinstance(item, dict):
                raise AppError("参考链接格式不正确")
            title = text_value(item.get("title", ""), "链接标题", 300)
            url, normalized = normalize_external_url(item.get("url"))
            if normalized in seen:
                continue
            seen.add(normalized)
            links.append(
                {"title": title, "url": url, "normalized_url": normalized}
            )
        return {
            "name": name,
            "category": category,
            "description": description,
        }, links

    def _validate_snippet(self, payload):
        title = text_value(payload.get("title"), "模板名称", 300, True)
        language = payload.get("language")
        if not isinstance(language, str) or language not in EXTENSIONS:
            raise AppError("代码语言不受支持")
        code = payload.get("code", "")
        if not isinstance(code, str):
            raise AppError("代码必须是文本")
        try:
            encoded = code.encode("utf-8")
        except UnicodeError:
            raise AppError("代码包含无效字符") from None
        if len(encoded) > MAX_CODE_BYTES:
            raise AppError("单份代码不能超过 2 MiB", 413, "too_large")
        return {"title": title, "language": language}, encoded, code

    def _replace_algorithm_links(self, identifier, links):
        self.db.execute(
            "DELETE FROM algorithm_links WHERE algorithm_id=?", (identifier,)
        )
        self.db.executemany(
            "INSERT INTO algorithm_links "
            "(id,algorithm_id,title,url,normalized_url) VALUES (?,?,?,?,?)",
            [
                (uuid.uuid4().hex, identifier, item["title"], item["url"], item["normalized_url"])
                for item in links
            ],
        )

    def _creation_copy_number(self, values, confirmed):
        rows = self.db.execute("""SELECT id,name,number,platform,copy_number FROM problems
            WHERE (name<>'' AND name=? COLLATE NOCASE) OR normalized_url=? ORDER BY created_at,id""",
            (values['name'], values['normalized_url'])).fetchall()
        if not rows:
            return 1
        if confirmed is not True:
            first = rows[0]
            raise AppError('已存在同名或同链接的题目。', 409, 'duplicate_problem',
                           existing_id=first['id'], existing_name=first['name'] or first['number'],
                           existing_platform=first['platform'], match_count=len(rows))
        return max(row['copy_number'] for row in rows) + 1

    def state(self):
        with self.lock:
            self._ready()
            contests = [dict(r) for r in self.db.execute("""SELECT c.*,
                (SELECT COUNT(*) FROM problem_contests p WHERE p.contest_id=c.id) AS problem_count
                FROM contests c ORDER BY c.sort_order, c.updated_at DESC, c.id""")]
            problems = [dict(r) for r in self.db.execute("""SELECT p.*,
                c.title AS contest_title, a.name AS algorithm_name
                FROM problems p
                LEFT JOIN contests c ON p.contest_id=c.id
                LEFT JOIN algorithms a ON p.algorithm_id=a.id
                ORDER BY p.updated_at DESC,p.id""")]
            self._attach_contests(problems)
            self._attach_problem_tags(problems)
            algorithms = [
                dict(row)
                for row in self.db.execute(
                    "SELECT * FROM algorithms "
                    "ORDER BY sort_order,updated_at DESC,id"
                )
            ]
            colors = dict(self.db.execute(
                "SELECT key,value FROM settings WHERE key GLOB 'card_color:*'"
            ))
            for kind, items in (("algorithm", algorithms), ("contest", contests)):
                for item in items:
                    item["card_color"] = colors.get(f"card_color:{kind}:{item['id']}")
            links_by_algorithm = {}
            snippets_by_algorithm = {}
            problem_counts = Counter(tag for p in problems for tag in p["algorithm_ids"])
            if algorithms:
                for row in self.db.execute(
                    "SELECT id,algorithm_id,title,url,normalized_url "
                    "FROM algorithm_links ORDER BY algorithm_id,rowid"
                ):
                    links_by_algorithm.setdefault(row["algorithm_id"], []).append(
                        {
                            "id": row["id"],
                            "title": row["title"],
                            "url": row["url"],
                            "normalized_url": row["normalized_url"],
                        }
                    )
                for row in self.db.execute(
                    "SELECT id,algorithm_id,title,language,code_path,created_at,updated_at,version "
                    "FROM algorithm_snippets ORDER BY algorithm_id,updated_at DESC,id"
                ):
                    snippets_by_algorithm.setdefault(row["algorithm_id"], []).append(
                        dict(row)
                    )
            for row in algorithms:
                identifier = row["id"]
                row["links"] = links_by_algorithm.get(identifier, [])
                row["snippets"] = snippets_by_algorithm.get(identifier, [])
                row["problem_count"] = problem_counts.get(identifier, 0)
            snippet_count = sum(len(item["snippets"]) for item in algorithms)
            platform_counts = Counter(platform_identity(p["platform"]) for p in problems)
            order_versions = {
                row["key"]: int(row["value"])
                for row in self.db.execute(
                    "SELECT key,value FROM settings "
                    "WHERE key IN ('problem_order_version','contest_order_version','algorithm_order_version')"
                )
            }
            return {
                "contests": contests,
                "problems": problems,
                "algorithms": algorithms,
                "profile": self.get_profile(),
                "sidebar_art": self.get_sidebar_art(),
                "platform_problem_orders": self._platform_orders(),
                "problem_order_version": order_versions["problem_order_version"],
                "contest_order_version": order_versions["contest_order_version"],
                "algorithm_order_version": order_versions["algorithm_order_version"],
                "stats": {
                    "contest_count": len(contests),
                    "problem_count": len(problems),
                    "algorithm_count": len(algorithms),
                    "snippet_count": snippet_count,
                    **{key + "_count": platform_counts[platform_identity(key)]
                       for key in ("codeforces", "atcoder", "acwing", "luogu", "niuke")},
                },
            }

    def get_problem(self, identifier):
        with self.lock:
            self._ready()
            return self._problem(identifier)

    def get_contest(self, identifier):
        with self.lock:
            self._ready()
            return self._contest(identifier)

    def get_algorithm(self, identifier):
        with self.lock:
            self._ready()
            return self._algorithm(identifier)

    def get_snippet(self, identifier):
        with self.lock:
            self._ready()
            return self._snippet(identifier)

    def create_contest(self, payload):
        with self.lock:
            self._ready()
            platform = editable_platform_value(payload.get("platform"))
            title = text_value(payload.get("title"), "比赛标题", 300, True)
            url = expand_schemeless_url(
                text_value(payload.get("url"), "比赛链接", 2048, True)
            )
            identifier, timestamp = uuid.uuid4().hex, now()
            sort_order = self._next_entity_order("contests")
            with self.db:
                self.db.execute(
                    "INSERT INTO contests "
                    "(id,platform,title,url,created_at,updated_at,version,sort_order) "
                    "VALUES (?,?,?,?,?,?,1,?)",
                    (
                        identifier,
                        platform,
                        title,
                        url,
                        timestamp,
                        timestamp,
                        sort_order,
                    ),
                )
                self._assign_card_colors("contest", [identifier])
            return self._contest(identifier)

    def update_contest(self, identifier, payload):
        with self.lock:
            self._ready()
            old = self._row("contests", identifier)
            self._version(old, payload)
            values = {**old, **payload}
            platform = editable_platform_value(values.get("platform"))
            title = text_value(values.get("title"), "比赛标题", 300, True)
            url = expand_schemeless_url(
                text_value(values.get("url"), "比赛链接", 2048, True)
            )
            if (
                platform_identity(platform) != platform_identity(old["platform"])
                and self.db.execute(
                    "SELECT 1 FROM problem_contests WHERE contest_id=? LIMIT 1",
                    (identifier,),
                ).fetchone()
            ):
                raise AppError("比赛已有题目，不能更换平台。请先取消这些题目的关联。")
            with self.db:
                self.db.execute("UPDATE contests SET platform=?,title=?,url=?,updated_at=?,version=version+1 WHERE id=?",
                                (platform, title, url, now(), identifier))
            return self._contest(identifier)

    def create_problem(self, payload):
        with self.lock:
            self._ready()
            values, encoded = self._validate_problem(payload)
            code_locked = self._validated_code_lock(payload)
            tests = self._validated_tests(payload) if "tests" in payload else []
            copy_number = self._creation_copy_number(values, payload.get("confirm_duplicate"))
            identifier, timestamp = uuid.uuid4().hex, now()
            contest_order = self._next_contest_order(values["contest_id"])
            global_order = self._next_problem_global_order()
            path = f"codes/{identifier}{EXTENSIONS[values['language']]}"
            with self.db:
                self.db.execute("""INSERT INTO problems
                    (id,platform,number,name,url,normalized_url,language,contest_id,global_order,contest_order,code_path,created_at,updated_at,version)
                    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,1)""", (identifier, values["platform"], values["number"], values["name"],
                    values["url"], values["normalized_url"], values["language"], values["contest_id"],
                    global_order, contest_order, path, timestamp, timestamp))
                self.db.execute("UPDATE problems SET copy_number=? WHERE id=?", (copy_number, identifier))
                self._write_study_fields(identifier, values)
                self.db.execute("INSERT INTO pending_files(action,path,content) VALUES ('write',?,?)", (path, encoded))
                self._write_problem_tests(identifier, tests, timestamp)
                self._write_solutions(identifier, payload.get("solutions", []))
                self._write_code_lock("problem", identifier, code_locked)
                self._touch_contests(values["contest_ids"], timestamp)
                for tag in values["algorithm_ids"]:
                    self._touch_algorithm(tag, timestamp)
                self._move_platform_member(identifier, current=platform_workspace_key(values["platform"]))
            self._flush_pending()
            return self._problem(identifier)

    def _write_solutions(self, identifier, solutions):
        if not isinstance(solutions, list) or len(solutions) > 20:
            raise AppError("每题最多添加 20 份其他代码")
        rows = []
        total_bytes = 0
        for index, item in enumerate(solutions):
            if not isinstance(item, dict):
                raise AppError("代码方案格式错误")
            name = text_value(item.get("name"), "方案名称", 80, True)
            code, language = item.get("code"), item.get("language")
            if not isinstance(language, str) or language not in EXTENSIONS or not isinstance(code, str):
                raise AppError("代码或语言格式错误")
            try:
                size = len(code.encode("utf-8"))
            except UnicodeError:
                raise AppError("代码包含无效字符") from None
            total_bytes += size
            if size > MAX_CODE_BYTES or total_bytes > 4 * 1024 * 1024:
                raise AppError("单份代码上限 2 MiB，附加代码合计上限 4 MiB", 413, "too_large")
            rows.append((identifier, index, name, language, code))
        self.db.execute("DELETE FROM problem_solutions WHERE problem_id=?", (identifier,))
        self.db.executemany("INSERT INTO problem_solutions VALUES(?,?,?,?,?)", rows)

    def update_problem(self, identifier, payload):
        with self.lock:
            self._ready()
            old = self._problem(identifier)
            self._version(old, payload)
            self._guard_code_lock(old, payload)
            values, encoded = self._validate_problem(self._problem_edit_payload(old, payload))
            tests = self._validated_tests(payload) if "tests" in payload else None
            contest_order = (
                old["contest_order"]
                if values["contest_id"] == old["contest_id"]
                else self._next_contest_order(values["contest_id"])
            )
            path = f"codes/{identifier}{EXTENSIONS[values['language']]}"
            timestamp = now()
            with self.db:
                if "solutions" in payload and payload["solutions"] != old["solutions"]:
                    if old["code_locked"]:
                        raise AppError("请先解锁代码", 409, "code_locked")
                    self._write_solutions(identifier, payload["solutions"])
                self.db.execute("""UPDATE problems SET platform=?,number=?,name=?,url=?,normalized_url=?,language=?,
                    contest_id=?,contest_order=?,code_path=?,updated_at=?,version=version+1 WHERE id=?""",
                    (values["platform"], values["number"], values["name"], values["url"], values["normalized_url"],
                     values["language"], values["contest_id"], contest_order, path, timestamp, identifier))
                if any(values[k] != old[k] for k in ("contest_ids", "algorithm_ids", "study_status", "mistake_note")):
                    self._write_study_fields(identifier, values)
                if tests is not None and not self._same_tests(tests, old["tests"]):
                    self._write_problem_tests(identifier, tests, timestamp)
                if payload.get("code", old["code"]) != old["code"] or path != old["code_path"]:
                    self.db.execute("INSERT INTO pending_files(action,path,content) VALUES ('write',?,?)", (path, encoded))
                if path != old["code_path"]:
                    self.db.execute("INSERT INTO pending_files(action,path,content) VALUES ('delete',?,NULL)", (old["code_path"],))
                self._touch_contests(old["contest_ids"] + values["contest_ids"], timestamp)
                for tag in set(old["algorithm_ids"]) | set(values["algorithm_ids"]):
                    self._touch_algorithm(tag, timestamp)
                self._move_platform_member(identifier, platform_workspace_key(old["platform"]),
                                           platform_workspace_key(values["platform"]))
            self._flush_pending()
            return self._problem(identifier)

    def reorder_algorithm_problems(self, identifier, payload):
        with self.lock:
            self._ready()
            old = self._algorithm(identifier)
            self._version(old, payload)
            problem_ids = payload.get("problem_ids")
            if not isinstance(problem_ids, list) or not all(
                isinstance(item, str) for item in problem_ids
            ):
                raise AppError("题目顺序格式不正确")
            if len(problem_ids) != len(set(problem_ids)):
                raise AppError("题目顺序中不能包含重复题目")
            current_ids = [
                row[0]
                for row in self.db.execute(
                    "SELECT problem_id FROM problem_algorithms WHERE algorithm_id=?",
                    (identifier,),
                )
            ]
            if set(problem_ids) != set(current_ids):
                raise AppError(
                    "题目列表已发生变化，请刷新页面后重新调整顺序。",
                    409,
                    "problem_set_changed",
                )
            timestamp = now()
            with self.db:
                ordered = [(order, problem_id, identifier) for order, problem_id in enumerate(problem_ids)]
                self.db.executemany(
                    "UPDATE problem_algorithms SET problem_order=? WHERE problem_id=? AND algorithm_id=?",
                    ordered,
                )
                self.db.executemany(
                    "UPDATE problems SET algorithm_order=? "
                    "WHERE id=? AND algorithm_id=?",
                    ordered,
                )
                self.db.execute(
                    "UPDATE algorithms SET updated_at=?,version=version+1 "
                    "WHERE id=?",
                    (timestamp, identifier),
                )
            return self._algorithm(identifier)

    def reorder_contest_problems(self, identifier, payload):
        with self.lock:
            self._ready()
            old = self._contest(identifier)
            self._version(old, payload)
            problem_ids = payload.get("problem_ids")
            if not isinstance(problem_ids, list) or not all(
                isinstance(item, str) for item in problem_ids
            ):
                raise AppError("题目顺序格式不正确")
            if len(problem_ids) != len(set(problem_ids)):
                raise AppError("题目顺序中不能包含重复题目")
            current_ids = {
                row[0] for row in self.db.execute(
                    "SELECT problem_id FROM problem_contests WHERE contest_id=?", (identifier,)
                )
            }
            if set(problem_ids) != current_ids:
                raise AppError(
                    "题目列表已发生变化，请刷新页面后重新调整顺序。",
                    409, "problem_set_changed",
                )
            with self.db:
                self.db.executemany(
                    "UPDATE problems SET contest_order=? WHERE id=? AND contest_id=?",
                    [(order, problem_id, identifier)
                     for order, problem_id in enumerate(problem_ids)],
                )
                self.db.executemany('UPDATE problem_contests SET contest_order=? WHERE problem_id=? AND contest_id=?',
                                    [(order,pid,identifier) for order,pid in enumerate(problem_ids)])
                self._touch_contests([identifier], now())
            return self._contest(identifier)

    def _reorder_entities(self, table, order_setting, payload, label):
        if table not in {"contests", "algorithms"}:
            raise ValueError("unsupported ordered table")
        current_version = int(
            self.db.execute(
                "SELECT value FROM settings WHERE key=?",
                (order_setting,),
            ).fetchone()[0]
        )
        if payload.get("version") != current_version:
            raise AppError(
                f"{label}列表已发生变化，请刷新页面后重新调整顺序。",
                409,
                "version_conflict",
            )
        ordered_ids = payload.get("ordered_ids")
        if not isinstance(ordered_ids, list) or not all(
            isinstance(item, str) for item in ordered_ids
        ):
            raise AppError(f"{label}顺序格式不正确")
        if len(ordered_ids) != len(set(ordered_ids)):
            raise AppError(f"{label}顺序中不能包含重复记录")
        current_ids = [
            row[0] for row in self.db.execute(f"SELECT id FROM {table}")
        ]
        if set(ordered_ids) != set(current_ids):
            raise AppError(
                f"{label}列表已发生变化，请刷新页面后重新调整顺序。",
                409,
                "order_set_changed",
            )
        next_version = current_version + 1
        with self.db:
            self.db.executemany(
                f"UPDATE {table} SET sort_order=? WHERE id=?",
                [
                    (order, identifier)
                    for order, identifier in enumerate(ordered_ids)
                ],
            )
            self.db.execute(
                "UPDATE settings SET value=? WHERE key=?",
                (str(next_version), order_setting),
            )
        return {
            "order_version": next_version,
            "ordered_ids": ordered_ids,
        }

    def reorder_contests(self, payload):
        with self.lock:
            self._ready()
            return self._reorder_entities(
                "contests",
                "contest_order_version",
                payload,
                "比赛",
            )

    def reorder_algorithms(self, payload):
        with self.lock:
            self._ready()
            return self._reorder_entities(
                "algorithms",
                "algorithm_order_version",
                payload,
                "算法",
            )

    def reorder_problems(self, payload):
        with self.lock:
            self._ready()
            current_version = int(
                self.db.execute(
                    "SELECT value FROM settings WHERE key='problem_order_version'"
                ).fetchone()[0]
            )
            if payload.get("version") != current_version:
                raise AppError(
                    "题目列表已发生变化，请刷新页面后重新调整顺序。",
                    409,
                    "version_conflict",
                )
            problem_ids = payload.get("problem_ids")
            if not isinstance(problem_ids, list) or not all(
                isinstance(item, str) for item in problem_ids
            ):
                raise AppError("题目顺序格式不正确")
            if len(problem_ids) != len(set(problem_ids)):
                raise AppError("题目顺序中不能包含重复题目")
            current_ids = [
                row[0] for row in self.db.execute("SELECT id FROM problems")
            ]
            if set(problem_ids) != set(current_ids):
                raise AppError(
                    "题目列表已发生变化，请刷新页面后重新调整顺序。",
                    409,
                    "problem_set_changed",
                )
            next_version = current_version + 1
            with self.db:
                self.db.executemany(
                    "UPDATE problems SET global_order=? WHERE id=?",
                    [
                        (order, problem_id)
                        for order, problem_id in enumerate(problem_ids)
                    ],
                )
                self.db.execute(
                    "UPDATE settings SET value=? "
                    "WHERE key='problem_order_version'",
                    (str(next_version),),
                )
            return {
                "problem_order_version": next_version,
                "problem_ids": problem_ids,
            }

    @staticmethod
    def _import_keys(item):
        """Only a web URL is a global identity. An offline note is not one."""
        platform = platform_identity(item.get("platform"))
        number = item.get("number", "")
        keys = []
        if platform and isinstance(number, str) and number.strip():
            keys.append(("number", platform, number.strip().casefold()))
        raw_url = item.get("url")
        if not isinstance(raw_url, str) or not raw_url.strip():
            return keys
        raw_url = expand_schemeless_url(raw_url.strip())
        try:
            parsed = urlsplit(raw_url)
            if parsed.scheme not in ("https", "http") or not parsed.hostname or parsed.username is not None:
                raise ValueError()
            port = parsed.port
            if port == (443 if parsed.scheme == "https" else 80):
                port = None
            # Paths, queries, nondefault ports and fragment routes may identify different problems.
            keys.append(("url", parsed.scheme, parsed.hostname.lower(), port, parsed.path or "/",
                         parsed.query, parsed.fragment))
        except ValueError:
            if platform:
                keys.append(("reference", platform, raw_url))
        return keys

    def _import_fields(self, raw, warnings):
        if not isinstance(raw, dict):
            raise AppError("题目必须是 JSON 对象")
        fields = {"platform", "number", "name", "url", "language", "code", "contest_id", "contest_ids",
                  "algorithm_id", "algorithm_ids", "study_status", "mistake_note", "tests", "code_locked"}
        item = {key: value for key, value in raw.items() if key in fields}
        aliases = {"contest", "contest_title", "algorithm", "algorithm_name"}
        unknown = sorted(set(raw) - fields - aliases)
        if unknown:
            warnings.append("未识别字段：" + ", ".join(unknown))
        for field, alias, table, column, label in (
                ("contest_id", ("contest", "contest_title"), "contests", "title", "比赛"),
                ("algorithm_id", ("algorithm", "algorithm_name"), "algorithms", "name", "算法")):
            reference = raw.get(alias[0], raw.get(alias[1]))
            if item.get(field) not in (None, ""):
                if not isinstance(item[field], str):
                    raise AppError(f"{field} 必须是文本")
                relation = self._row(table, item[field])
            elif reference not in (None, ""):
                name = text_value(reference, label, 300 if table == "contests" else 200, True)
                matches = self.db.execute(f"SELECT * FROM {table} WHERE {column}=? COLLATE NOCASE", (name,)).fetchall()
                if len(matches) != 1:
                    raise AppError(f"引用的{label}不存在：{name}" if not matches
                                   else f"{label}名称不唯一，请改用 {field}")
                relation = matches[0]
                item[field] = relation["id"]
            else:
                continue
            if field == "contest_id" and not item.get("platform"):
                item["platform"] = relation["platform"]
        return item

    def _problem_import_plan(self, items):
        if not isinstance(items, list) or not items:
            raise AppError("导入文件必须包含至少一道题目")
        if len(items) > 200:
            raise AppError("单次最多导入 200 道题目", 413, "too_large")
        indexed, by_id = {}, {}
        for existing in self.db.execute("SELECT id,platform,number,name,url,version FROM problems ORDER BY id"):
            summary = dict(existing)
            by_id[summary["id"]] = summary
            for key in self._import_keys(summary):
                indexed.setdefault(key, []).append(summary["id"])

        rows, prepared, conflicts, warnings, previous = [], [], [], [], {}
        for i, raw in enumerate(items):
            row = dict(index=i, name="", platform="", number="", url="", actions=["skip"], default_action="skip",
                       matches=[], warnings=[], reason="", changes=[])
            rows.append(row)
            prepared.append(None)
            conflicts.append(None)
            try:
                item = self._import_fields(raw, row["warnings"])
                for field in ("name", "platform", "number", "url"):
                    row[field] = item.get(field, "") if isinstance(item.get(field, ""), str) else ""
                keys = self._import_keys(item)
                reasons = {}
                for key in keys:
                    for target in indexed.get(key, ()):
                        reasons.setdefault(target, []).append(key[0])
                row["match_count"] = len(reasons)
                row["matches"] = [dict(by_id[target], by=why) for target, why in sorted(reasons.items())[:5]]
                # Two rows may hit the same saved record via different keys.
                batch_keys = keys + [("target", target) for target in reasons]
                earlier = {previous[k] + 1 for k in batch_keys if k in previous}
                if len(reasons) > 1:
                    row.update(status="conflict", reason="链接和题号命中多条本地记录，请核对后重新选文件。")
                    continue
                if earlier:
                    row.update(status="batch_duplicate", reason="与文件中第 " +
                               "、".join(map(str, sorted(earlier))) + " 条重复；本条跳过。")
                    continue
                target = next(iter(reasons), None)
                if target and reasons[target] == ["reference"]:
                    row.update(status="conflict", reason="同平台的链接备注相同，未找到可确认的题号或网页链接。")
                    continue
                old = self._problem(target) if target else None
                tests = self._validated_tests(item) if "tests" in item else None
                lock = self._validated_code_lock(item)
                if old:
                    patch = {k: v for k, v in item.items() if k not in ("tests", "code_locked") and v not in ("", None, [])}
                    code = item.get("code", "")
                    if not isinstance(code, str):
                        raise AppError("代码必须是文本")
                    if not code.strip():
                        patch.pop("code", None)
                        patch.pop("language", None)
                    if not tests or not any(t["input"] or t["output"] for t in tests):
                        tests = None
                    # Keep the existing language if the file contains source without a language.
                    values, encoded = self._validate_problem(self._problem_edit_payload(old, patch))
                    # Omitted fields survive an update. Their combined identity can collide
                    # even when the fields explicitly present in the file had just one match.
                    projected = [k for k in self._import_keys(values) if k not in keys]
                    for key in projected:
                        for other in indexed.get(key, ()):
                            if other != target:
                                reasons.setdefault(other, []).append("merged_" + key[0])
                    if len(reasons) > 1:
                        row.update(status="conflict", match_count=len(reasons),
                                   matches=[dict(by_id[t], by=why) for t, why in sorted(reasons.items())[:5]],
                                   reason="保留未提供的字段后会与其他本地题目冲突。")
                        continue
                    if any(k in previous for k in projected):
                        row.update(status="batch_duplicate", reason="保留未提供的字段后与文件中其他题目重复。")
                        continue
                    batch_keys.extend(projected)
                    lock_error = None
                    try:
                        self._guard_code_lock(old, {**patch, **({"code_locked": lock} if "code_locked" in item else {})})
                    except AppError as exc:
                        lock_error = str(exc)
                    code_changed = encoded != old["code"].encode("utf-8") or values["language"] != old["language"]
                    if tests is not None and self._same_tests(tests, old["tests"]):
                        tests = None
                    changes = [k for k in ("platform", "number", "name", "url", "contest_id", "contest_ids",
                                           "algorithm_ids", "study_status", "mistake_note", "language")
                               if values[k] != old[k]]
                    metadata_changed = any(k != "language" for k in changes)
                    if code_changed:
                        changes.append("code")
                    if tests is not None:
                        changes.append("tests")
                    # Include file contents as users can edit a source file outside the application.
                    row["source_revision"] = hashlib.sha256(old["code"].encode("utf-8")).hexdigest()
                    row.update(status="existing", reason=lock_error or ("所选字段将更新。" if changes else "已有记录内容相同。"),
                               actions=["skip"] if lock_error or not changes else ["skip", "update"], changes=changes)
                    if metadata_changed and (code_changed or tests is not None or lock_error):
                        row["actions"].insert(1, "update_metadata")
                    op = {"old": {k: old[k] for k in ("id", "contest_id", "contest_ids", "contest_order", "algorithm_ids", "code_path", "language")},
                          "encoded": encoded if code_changed else None}
                else:
                    values, encoded = self._validate_problem({"language": "cpp", **item})
                    row.update(status="new", reason="题库中没有匹配项。", actions=["create", "skip"], default_action="create")
                    op = {"old": None, "encoded": encoded}
                row["preserve_code"] = bool(old and not code_changed)
                row["preserve_tests"] = bool(old and tests is None)
                op.update(values=values, tests=tests, lock=lock)
                prepared[i] = op
                for key in batch_keys:
                    previous[key] = i
            except AppError as exc:
                if exc.status >= 500:
                    raise
                row.update(status="invalid", reason=str(exc))
                conflicts[i] = exc
            finally:
                warnings.extend(f"第 {i + 1} 道题目{w}" for w in row["warnings"])
        # Bind decisions to this input and its actual match/versions, including references resolved by name.
        bindings = [op["values"] if op else None for op in prepared]
        snapshot = json.dumps([items, rows, bindings], sort_keys=True, separators=(",", ":")).encode("utf-8")
        token = hashlib.blake2b(snapshot, key=self._import_preview_key, digest_size=32).hexdigest()
        for row in rows:
            row.pop("source_revision", None)
        return {"rows": rows, "warnings": warnings, "preview_token": token}, prepared, conflicts

    def preview_problem_import(self, payload):
        with self.lock:
            # Recovery is a write: leave the outbox untouched even after a failed file flush.
            if self.maintenance or self.db.execute("SELECT 1 FROM pending_files LIMIT 1").fetchone():
                raise AppError("数据正在迁移或等待源码写回，请稍后再预览。", 503, "storage_pending")
            return self._problem_import_plan(payload.get("problems"))[0]

    def import_problems(self, payload):
        with self.lock:
            self._ready()
            preview, prepared, errors = self._problem_import_plan(payload.get("problems"))
            rows = preview["rows"]
            if "preview_token" in payload or "decisions" in payload:
                token = payload.get("preview_token")
                if not isinstance(token, str) or token != preview["preview_token"]:
                    raise AppError("预览后题库或文件已变化，请重新预览再确认。", 409, "import_preview_changed")
                decisions = payload.get("decisions")
                if not isinstance(decisions, list) or len(decisions) != len(rows):
                    raise AppError("请为预览中的每一条题目选择处理方式")
                for row, action in zip(rows, decisions):
                    if action not in row["actions"]:
                        raise AppError(f"第 {row['index'] + 1} 条不能执行所选操作：{row['reason']}")
            else:
                # Older clients can insert an entirely new batch; they cannot authorize overwrites.
                for row, error in zip(rows, errors):
                    if error:
                        raise AppError(f"第 {row['index'] + 1} 道题目：{error}", error.status, error.code)
                    if row["status"] != "new":
                        raise AppError("导入文件含有重复题目或冲突；请先预览再确认。", 409, "import_preview_required")
                decisions = ["create"] * len(rows)
            updates = decisions.count("update") + decisions.count("update_metadata")
            backup = self.create_backup()["name"] if updates else None
            ids, contests, algorithms = [], set(), set()
            timestamp = now()
            with self.db:
                next_order = self._next_problem_global_order() if "create" in decisions else None
                for action, op in zip(decisions, prepared):
                    if action == "skip":
                        continue
                    v, old = op["values"], op["old"]
                    keep_source = action == "update_metadata"
                    if keep_source:
                        v = {**v, "language": old["language"]}
                    identifier = old["id"] if old else uuid.uuid4().hex
                    ids.append(identifier)
                    path = f"codes/{identifier}{EXTENSIONS[v['language']]}"
                    order = old["contest_order"] if old and old["contest_id"] == v["contest_id"] else self._next_contest_order(v["contest_id"])
                    params = {**v, "id": identifier, "path": path, "ts": timestamp, "contest_order": order}
                    if old:
                        self.db.execute("""UPDATE problems SET platform=:platform,number=:number,name=:name,url=:url,
                            normalized_url=:normalized_url,language=:language,contest_id=:contest_id,contest_order=:contest_order,
                            updated_at=:ts,code_path=:path,version=version+1 WHERE id=:id""", params)
                        contests.update(old["contest_ids"])
                        algorithms.update(old["algorithm_ids"])
                    else:
                        params["global_order"] = next_order
                        next_order += 1
                        self.db.execute("""INSERT INTO problems
                            (id,platform,number,name,url,normalized_url,language,contest_id,contest_order,global_order,
                             code_path,created_at,updated_at) VALUES (:id,:platform,:number,:name,:url,:normalized_url,
                             :language,:contest_id,:contest_order,:global_order,:path,:ts,:ts)""", params)
                        self._write_code_lock("problem", identifier, op["lock"])
                    self._write_study_fields(identifier, v)
                    if not keep_source and op["encoded"] is not None:
                        self.db.execute("INSERT INTO pending_files(action,path,content) VALUES ('write',?,?)", (path, op["encoded"]))
                    if old and old["code_path"] != path:
                        self.db.execute("INSERT INTO pending_files(action,path,content) VALUES ('delete',?,NULL)", (old["code_path"],))
                    if not keep_source and op["tests"] is not None:
                        self._write_problem_tests(identifier, op["tests"], timestamp)
                    contests.update(v["contest_ids"])
                    algorithms.update(v["algorithm_ids"])
                if ids:
                    self._touch_contests(contests, timestamp)
                    for algorithm in algorithms:
                        self._touch_algorithm(algorithm, timestamp)
                    if "create" in decisions:
                        self.db.execute("UPDATE settings SET value=CAST(value AS INTEGER)+1 WHERE key='problem_order_version'")
                    self._sync_platform_orders()
            self._flush_pending()
            version = int(self.db.execute("SELECT value FROM settings WHERE key='problem_order_version'").fetchone()[0])
            return {"count": len(ids), "created": decisions.count("create"), "updated": updates,
                    "skipped": decisions.count("skip"), "backup": backup, "problem_ids": ids,
                    "problem_order_version": version, "warnings": preview["warnings"]}

    def delete_problem(self, identifier, payload):
        with self.lock:
            self._ready()
            old = self._row("problems", identifier)
            self._attach_contests([old], identifier)
            self._version(old, payload)
            if payload.get("confirmed") is not True:
                raise AppError("删除题目会同时删除代码文件，请再次确认", 400, "confirmation_required")
            with self.db:
                tags = self.db.execute("SELECT algorithm_id FROM problem_algorithms WHERE problem_id=?", (identifier,)).fetchall()
                self.db.execute("DELETE FROM problems WHERE id=?", (identifier,))
                self._write_code_lock("problem", identifier, False)
                self.db.execute("INSERT INTO pending_files(action,path,content) VALUES ('delete',?,NULL)", (old["code_path"],))
                self._touch_contests(old["contest_ids"], now())
                timestamp = now()
                for (tag,) in tags:
                    self._touch_algorithm(tag, timestamp)
                self._move_platform_member(identifier, previous=platform_workspace_key(old["platform"]))
            self._flush_pending()
            return {"ok": True}

    def delete_contest(self, identifier, payload):
        with self.lock:
            self._ready()
            old = self._row("contests", identifier)
            self._version(old, payload)
            if payload.get("confirmed") is not True or type(payload.get("keep_problems")) is not bool:
                raise AppError("请确认删除比赛，并选择是否保留题目和代码", 400, "confirmation_required")
            with self.db:
                # A shared record belongs to the remaining contests even when exclusive problems are deleted.
                members = self.db.execute('SELECT problem_id FROM problem_contests WHERE contest_id=?', (identifier,)).fetchall()
                for (pid,) in members:
                    remaining = [r[0] for r in self.db.execute('SELECT contest_id FROM problem_contests WHERE problem_id=? '
                        'AND contest_id<>? ORDER BY joined_order', (pid, identifier))]
                    if remaining or payload['keep_problems']:
                        self._write_contest_members(pid, remaining)
                        self.db.execute('UPDATE problems SET version=version+1,updated_at=? WHERE id=?', (now(),pid))
                        self._touch_contests(remaining,now())
                if payload["keep_problems"]:
                    self.db.execute("UPDATE problems SET contest_id=NULL,updated_at=?,version=version+1 WHERE contest_id=?", (now(), identifier))
                else:
                    rows = self.db.execute("SELECT code_path FROM problems WHERE contest_id=?", (identifier,)).fetchall()
                    tags = self.db.execute("SELECT DISTINCT t.algorithm_id FROM problem_algorithms t "
                                           "JOIN problems p ON p.id=t.problem_id WHERE p.contest_id=?", (identifier,)).fetchall()
                    self.db.executemany("INSERT INTO pending_files(action,path,content) VALUES ('delete',?,NULL)", [(r[0],) for r in rows])
                    self.db.execute(
                        "DELETE FROM settings WHERE key IN (SELECT 'code_lock:problem:' || id FROM problems WHERE contest_id=?)",
                        (identifier,),
                    )
                    self.db.execute("DELETE FROM problems WHERE contest_id=?", (identifier,))
                    timestamp = now()
                    for (algorithm_id,) in tags:
                        self._touch_algorithm(algorithm_id, timestamp)
                self.db.execute("DELETE FROM contests WHERE id=?", (identifier,))
                self.db.execute("DELETE FROM settings WHERE key=?", (f"card_color:contest:{identifier}",))
                self._sync_platform_orders()
            self._flush_pending()
            return {"ok": True, "kept_problems": payload["keep_problems"]}

    def create_algorithm(self, payload):
        with self.lock:
            self._ready()
            values, links = self._validate_algorithm(payload)
            identifier, timestamp = uuid.uuid4().hex, now()
            sort_order = self._next_entity_order("algorithms")
            with self.db:
                self.db.execute(
                    "INSERT INTO algorithms "
                    "(id,name,category,description,created_at,updated_at,version,sort_order) "
                    "VALUES (?,?,?,?,?,?,1,?)",
                    (
                        identifier,
                        values["name"],
                        values["category"],
                        values["description"],
                        timestamp,
                        timestamp,
                        sort_order,
                    ),
                )
                self._replace_algorithm_links(identifier, links)
                self._assign_card_colors("algorithm", [identifier])
            return self._algorithm(identifier)

    def update_algorithm(self, identifier, payload):
        with self.lock:
            self._ready()
            old = self._algorithm(identifier)
            self._version(old, payload)
            values, links = self._validate_algorithm({**old, **payload})
            with self.db:
                self.db.execute(
                    "UPDATE algorithms SET name=?,category=?,description=?,"
                    "updated_at=?,version=version+1 WHERE id=?",
                    (
                        values["name"],
                        values["category"],
                        values["description"],
                        now(),
                        identifier,
                    ),
                )
                self._replace_algorithm_links(identifier, links)
            return self._algorithm(identifier)

    def delete_algorithm(self, identifier, payload):
        with self.lock:
            self._ready()
            old = self._row("algorithms", identifier)
            self._version(old, payload)
            if payload.get("confirmed") is not True:
                raise AppError(
                    "删除算法会删除此算法的代码模板；关联题目和题目代码会保留，请再次确认",
                    400,
                    "confirmation_required",
                )
            snippets = self._algorithm_snippets(identifier)
            with self.db:
                # The first surviving tag becomes the legacy primary. Mark even
                # secondary-only removals as edits, so stale forms cannot undo them.
                self.db.execute("""
                    UPDATE problems SET
                        algorithm_id=(SELECT t.algorithm_id FROM problem_algorithms t WHERE
                            t.problem_id=problems.id AND t.algorithm_id<>? ORDER BY t.tag_order LIMIT 1),
                        algorithm_order=COALESCE((SELECT t.problem_order FROM problem_algorithms t WHERE
                            t.problem_id=problems.id AND t.algorithm_id<>? ORDER BY t.tag_order LIMIT 1),0),
                        updated_at=?, version=version+1
                    WHERE id IN (SELECT problem_id FROM problem_algorithms WHERE algorithm_id=?)
                """, (identifier, identifier, now(), identifier))
                self.db.executemany(
                    "INSERT INTO pending_files(action,path,content) "
                    "VALUES ('delete',?,NULL)",
                    [(item["code_path"],) for item in snippets],
                )
                self.db.execute("DELETE FROM algorithms WHERE id=?", (identifier,))
                self.db.execute("DELETE FROM settings WHERE key=?", (f"card_color:algorithm:{identifier}",))
                for snippet in snippets:
                    self._write_code_lock("snippet", snippet["id"], False)
            self._flush_pending()
            return {"ok": True, "deleted_snippets": len(snippets)}

    def create_snippet(self, algorithm_id, payload):
        with self.lock:
            self._ready()
            code_locked = self._validated_code_lock(payload)
            algorithm = self._row("algorithms", algorithm_id)
            count = self.db.execute(
                "SELECT COUNT(*) FROM algorithm_snippets WHERE algorithm_id=?",
                (algorithm_id,),
            ).fetchone()[0]
            if count >= 100:
                raise AppError("单个算法最多保存 100 份代码", 413, "too_large")
            values, encoded, _ = self._validate_snippet(payload)
            identifier, timestamp = uuid.uuid4().hex, now()
            path = f"codes/{identifier}{EXTENSIONS[values['language']]}"
            with self.db:
                self.db.execute(
                    "INSERT INTO algorithm_snippets "
                    "(id,algorithm_id,title,language,code_path,created_at,updated_at,version) "
                    "VALUES (?,?,?,?,?,?,?,1)",
                    (
                        identifier,
                        algorithm_id,
                        values["title"],
                        values["language"],
                        path,
                        timestamp,
                        timestamp,
                    ),
                )
                self.db.execute(
                    "INSERT INTO pending_files(action,path,content) VALUES ('write',?,?)",
                    (path, encoded),
                )
                self._touch_algorithm(algorithm_id, timestamp)
                self._write_code_lock("snippet", identifier, code_locked)
            self._flush_pending()
            return self._snippet(identifier)

    def update_snippet(self, identifier, payload):
        with self.lock:
            self._ready()
            old = self._snippet(identifier)
            self._version(old, payload)
            self._guard_code_lock(old, payload)
            values, encoded, _ = self._validate_snippet({**old, **payload})
            path = f"codes/{identifier}{EXTENSIONS[values['language']]}"
            timestamp = now()
            with self.db:
                self.db.execute(
                    "UPDATE algorithm_snippets SET title=?,language=?,code_path=?,"
                    "updated_at=?,version=version+1 WHERE id=?",
                    (
                        values["title"],
                        values["language"],
                        path,
                        timestamp,
                        identifier,
                    ),
                )
                if encoded != old["code"].encode("utf-8") or path != old["code_path"]:
                    self.db.execute(
                        "INSERT INTO pending_files(action,path,content) VALUES ('write',?,?)",
                        (path, encoded),
                    )
                if path != old["code_path"]:
                    self.db.execute(
                        "INSERT INTO pending_files(action,path,content) "
                        "VALUES ('delete',?,NULL)",
                        (old["code_path"],),
                    )
                self._touch_algorithm(old["algorithm_id"], timestamp)
            self._flush_pending()
            return self._snippet(identifier)

    def delete_snippet(self, identifier, payload):
        with self.lock:
            self._ready()
            old = self._snippet(identifier)
            self._version(old, payload)
            if payload.get("confirmed") is not True:
                raise AppError(
                    "删除代码模板会同时删除源码文件，请再次确认",
                    400,
                    "confirmation_required",
                )
            timestamp = now()
            with self.db:
                self.db.execute(
                    "DELETE FROM algorithm_snippets WHERE id=?", (identifier,)
                )
                self._write_code_lock("snippet", identifier, False)
                self.db.execute(
                    "INSERT INTO pending_files(action,path,content) "
                    "VALUES ('delete',?,NULL)",
                    (old["code_path"],),
                )
                self._touch_algorithm(old["algorithm_id"], timestamp)
            self._flush_pending()
            return {"ok": True}


class LocalServer(ThreadingHTTPServer):
    # Wait for an in-flight atomic save before closing the SQLite connection.
    daemon_threads = False

    def __init__(
        self,
        address,
        repo,
        web_dir=ROOT / "web",
        config_path=None,
        config=None,
    ):
        self.repo = repo
        self._state_cache = None
        self.web_dir = Path(web_dir).resolve()
        self.config_path = Path(config_path or default_config_path()).resolve()
        self.config = _normalized_user_config(
            config if config is not None else load_user_config(self.config_path)
        )
        self.csrf_token = secrets.token_urlsafe(32)
        self.history = None
        self.user_name = getpass.getuser()
        self.project_id = hashlib.sha256(str(repo.data_dir).encode("utf-8")).hexdigest()
        self.started_at = time.time()
        self.log_path = self.config_path.parent / "logs" / "algoarchive.log"
        self.maintenance = False
        self.active_test_runs = {}
        self.active_test_runs_lock = threading.RLock()
        self.compiler_version_cache = None
        super().__init__(address, RequestHandler)
        self.log_path.parent.mkdir(parents=True, exist_ok=True)
        self.logger = logging.getLogger(
            f"algoarchive.{os.getpid()}.{self.server_address[1]}"
        )
        self.logger.setLevel(logging.INFO)
        self.logger.propagate = False
        formatter = logging.Formatter(
            "%(asctime)s %(levelname)s %(message)s",
            datefmt="%Y-%m-%d %H:%M:%S",
        )
        stream_handler = logging.StreamHandler()
        stream_handler.setFormatter(formatter)
        file_handler = RotatingFileHandler(
            self.log_path,
            maxBytes=256 * 1024,
            backupCount=1,
            encoding="utf-8",
        )
        file_handler.setLevel(logging.WARNING)
        file_handler.setFormatter(formatter)
        self.logger.addHandler(stream_handler)
        self.logger.addHandler(file_handler)

    def server_close(self):
        # Wait for request threads before releasing the session snapshots.
        super().server_close()
        if self.history is not None:
            self.history.close()
            self.history = None
        logger = getattr(self, "logger", None)
        if logger is not None:
            for handler in list(logger.handlers):
                handler.flush()
                handler.close()
                logger.removeHandler(handler)

    @property
    def local_address(self):
        return f"http://127.0.0.1:{self.server_address[1]}"

    def state_response(self, base):
        """Opt-in delta for one known snapshot; old clients still get the original API."""
        repo = self.repo
        if not base:
            return repo.state()
        with repo.lock:
            repo._ready()
            # Include other SQLite connections, restores, and external avatar changes.
            revision = (repo.db.total_changes, repo.db.execute("PRAGMA data_version").fetchone()[0],
                        self.csrf_token, repo.get_profile(), repo.data_dir)
            cached = self._state_cache
            if cached and cached[0] == revision:
                _, token, current = cached
                if base == token:
                    return {"revision": token, "base": base, "delta": {}}
            else:
                current = repo.state()
                token = secrets.token_urlsafe(16)
                self._state_cache = (revision, token, current)
            if not cached or base != cached[1]:
                return {**current, "revision": token}
            old = cached[2]
            changed = {key: value for key, value in current.items()
                       if key != "problems" and old[key] != value}
            result = {"base": base, "revision": token, "delta": changed}
            if old["problems"] != current["problems"]:
                # In the new order, send changed rows literally and unchanged
                # contiguous spans as [start, count] in the previous snapshot.
                previous = old["problems"]
                positions = {item["id"]: i for i, item in enumerate(previous)}
                segments = []
                for item in current["problems"]:
                    pos = positions.get(item["id"])
                    if pos is None or previous[pos] != item:
                        segments.append(item)
                    elif segments and isinstance(segments[-1], list) and sum(segments[-1]) == pos:
                        segments[-1][1] += 1
                    else:
                        segments.append([pos, 1])
                result["problem_segments"] = segments
            return result

    def settings_payload(self):
        compiler = self.compiler_payload()
        return {
            "version": APP_VERSION,
            "address": self.local_address,
            "data_dir": str(self.repo.data_dir),
            "default_data_dir": str(default_data_dir().resolve()),
            "config_path": str(self.config_path),
            "log_path": str(self.log_path),
            "backup_dir": str(self.repo.backup_directory()),
            "browser": dict(self.config.get("browser") or {}),
            "sidebar_art": self.repo.get_sidebar_art(),
            "started_at": datetime.fromtimestamp(
                self.started_at,
                tz=timezone.utc,
            ).isoformat().replace("+00:00", "Z"),
            "database_schema": DATABASE_SCHEMA_VERSION,
            "compiler": compiler,
            "cph": {
                "author": CPH_AUTHOR,
                "repository": CPH_REPOSITORY,
                "license": CPH_LICENSE,
                "reference_commit": CPH_REFERENCE_COMMIT,
            },
        }

    def compiler_payload(self):
        compiler_path, standard = resolve_cpp_compiler(self.config)
        if self.compiler_version_cache is None or (
            self.compiler_version_cache.get("path") != str(compiler_path or "")
        ):
            self.compiler_version_cache = {
                "path": str(compiler_path or ""),
                "version": compiler_version(compiler_path),
            }
        return {
            "path": str(compiler_path or ""),
            "configured_path": str(
                (self.config.get("compiler") or {}).get("cpp_path") or ""
            ),
            "standard": standard,
            "standards": list(CPP_STANDARDS),
            "available": bool(compiler_path and compiler_path.is_file()),
            "version": self.compiler_version_cache["version"],
            "auto_detected": not bool(
                (self.config.get("compiler") or {}).get("cpp_path")
            ),
        }

    def update_compiler_settings(self, payload):
        cpp_path = str(payload.get("cpp_path") or "").strip()
        standard = str(payload.get("standard") or DEFAULT_CPP_STANDARD)
        if standard not in CPP_STANDARDS:
            raise AppError("C++ 标准不受支持")
        if len(cpp_path) > 2048:
            raise AppError("编译器路径过长")
        if cpp_path:
            candidate = Path(cpp_path).expanduser()
            if not candidate.is_absolute() or not candidate.is_file():
                raise AppError("C++ 编译器路径不存在或不是文件")
            if os.name == "nt" and candidate.suffix.casefold() not in {
                ".exe",
                ".com",
            }:
                raise AppError("Windows C++ 编译器必须是可执行文件")
            cpp_path = str(candidate.resolve())
            if not compiler_version(candidate):
                raise AppError("无法执行所选 C++ 编译器")
        self.config["compiler"] = {
            "cpp_path": cpp_path,
            "cpp_standard": standard,
        }
        save_user_config(self.config, self.config_path)
        self.compiler_version_cache = None
        return self.compiler_payload()

    def test_compiler_capabilities(self, payload=None):
        payload = dict(payload or {})
        config = dict(self.config)
        compiler = dict(config.get("compiler") or {})
        if "cpp_path" in payload:
            compiler["cpp_path"] = str(payload.get("cpp_path") or "").strip()
        if "standard" in payload:
            compiler["cpp_standard"] = str(
                payload.get("standard") or DEFAULT_CPP_STANDARD
            )
        if compiler["cpp_standard"] not in CPP_STANDARDS:
            raise AppError("C++ 标准不受支持")
        configured_path = str(compiler.get("cpp_path") or "").strip()
        if configured_path:
            candidate = Path(configured_path).expanduser()
            if not candidate.is_absolute() or not candidate.is_file():
                raise AppError("C++ 编译器路径不存在或不是文件")
        config["compiler"] = compiler
        compiler_path, standard = resolve_cpp_compiler(config)
        if not compiler_path:
            raise AppError("未找到可用的 g++ 编译器", 503, "compiler_missing")
        runner = CppTestRunner(compiler_path, standard)
        source = r"""
#include <bits/stdc++.h>
using namespace std;
int main() {
    __int128 value = 1;
    value <<= 100;
    multiset<int> ordered{2, 1};
    unordered_map<int, int> mapped{{1, 20}};
    if (value <= 0 || *ordered.begin() != 1 || mapped[1] != 20) return 1;
    cout << "CPH_OK\n";
}
"""
        result = runner.run(
            source,
            [{"input": "", "output": "CPH_OK\n"}],
            time_limit_ms=3000,
        )
        return {
            "ok": bool(result.get("ok")),
            "compiler": str(compiler_path),
            "standard": standard,
            "checks": {
                "__int128": result.get("ok", False),
                "multiset": result.get("ok", False),
                "unordered_map": result.get("ok", False),
            },
            "result": result,
        }

    def run_cpp_tests(self, payload):
        run_id = payload.get("run_id")
        if (
            not isinstance(run_id, str)
            or not re.fullmatch(r"[A-Za-z0-9_-]{8,80}", run_id)
        ):
            raise AppError("测试运行标识不正确")
        compiler_path, standard = resolve_cpp_compiler(self.config)
        runner = CppTestRunner(compiler_path, standard)
        with self.active_test_runs_lock:
            if run_id in self.active_test_runs:
                raise AppError("该测试任务已在运行")
            self.active_test_runs[run_id] = runner
        try:
            return runner.run(
                payload.get("code", ""),
                payload.get("tests"),
                payload.get("time_limit_ms", 3000),
            )
        except ValueError as exc:
            raise AppError(str(exc)) from None
        finally:
            with self.active_test_runs_lock:
                self.active_test_runs.pop(run_id, None)

    def run_problem_tests(self, problem_id, payload):
        self.repo.get_problem(problem_id)
        return self.run_cpp_tests(payload)

    def stop_problem_tests(self, run_id):
        if not isinstance(run_id, str):
            raise AppError("测试运行标识不正确")
        with self.active_test_runs_lock:
            runner = self.active_test_runs.get(run_id)
        if runner is None:
            return {"ok": False, "message": "没有找到正在运行的测试任务"}
        runner.stop()
        return {"ok": True, "message": "已请求停止测试运行"}

    def update_browser_settings(self, payload):
        mode = str(payload.get("mode") or "default").casefold()
        window_mode = str(payload.get("window_mode") or "tab").casefold()
        custom_path = str(payload.get("custom_path") or "").strip()
        if mode not in {"default", "edge", "chrome", "firefox", "custom"}:
            raise AppError("浏览器类型无效")
        if window_mode not in {"tab", "app"}:
            raise AppError("窗口模式无效")
        if len(custom_path) > 2048:
            raise AppError("浏览器路径过长")
        if mode == "custom":
            if not custom_path:
                raise AppError("请填写自定义浏览器可执行文件路径")
            if find_browser_executable("custom", custom_path) is None:
                raise AppError("自定义浏览器路径不存在或不是可执行文件")
            custom_path = str(Path(custom_path).expanduser().resolve())
        else:
            custom_path = ""
        self.config["browser"] = {
            "mode": mode,
            "window_mode": window_mode,
            "custom_path": custom_path,
        }
        save_user_config(self.config, self.config_path)
        return dict(self.config["browser"])


class RequestHandler(BaseHTTPRequestHandler):
    server_version = f"AlgoArchive/{APP_VERSION}"
    sys_version = ""

    def _headers(self, status, content_type, length, cache_control="no-store"):
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(length))
        self.send_header("Cache-Control", cache_control)
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("Content-Security-Policy", "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'")
        self.send_header("Connection", "close")
        self.end_headers()

    def _json(self, payload, status=200):
        data = json.dumps(payload, ensure_ascii=False, allow_nan=False).encode("utf-8")
        self._headers(status, "application/json; charset=utf-8", len(data))
        if self.command != "HEAD":
            self.wfile.write(data)

    def _guard(self, mutation=False):
        port = self.server.server_address[1]
        allowed_hosts = {f"127.0.0.1:{port}", f"localhost:{port}"}
        if self.headers.get("Host", "").lower() not in allowed_hosts:
            raise AppError("仅允许通过本机地址访问", 403, "forbidden_host")
        origin = self.headers.get("Origin")
        allowed_origins = {f"http://{host}" for host in allowed_hosts}
        if origin is not None and origin not in allowed_origins:
            raise AppError("不允许跨站请求", 403, "forbidden_origin")
        if self.headers.get("Sec-Fetch-Site") == "cross-site":
            raise AppError("不允许跨站请求", 403, "forbidden_origin")
        if mutation and not secrets.compare_digest(self.headers.get("X-CSRF-Token", ""), self.server.csrf_token):
            raise AppError("页面会话已失效，请刷新页面后重试。未保存的代码请先复制保留。", 403, "csrf_invalid")

    def _body(self):
        if self.headers.get("Content-Type", "").split(";")[0].strip().lower() != "application/json":
            raise AppError("请求必须使用 JSON", 415, "invalid_content_type")
        if self.headers.get("Transfer-Encoding"):
            raise AppError("不支持此请求编码", 400, "invalid_request")
        try:
            length = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            raise AppError("请求长度无效") from None
        if length < 0 or length > MAX_BODY_BYTES:
            raise AppError("请求内容过大", 413, "too_large")
        try:
            data = json.loads(self.rfile.read(length).decode("utf-8"))
        except (ValueError, UnicodeError):
            raise AppError("JSON 格式不正确") from None
        if not isinstance(data, dict):
            raise AppError("请求内容必须是对象")
        return data

    def _receive_backup_upload(self):
        content_type = self.headers.get("Content-Type", "").split(";")[0].strip().lower()
        if content_type not in {"application/zip", "application/octet-stream"}:
            raise AppError("备份上传必须使用 ZIP 文件", 415, "invalid_content_type")
        if self.headers.get("Transfer-Encoding"):
            raise AppError("不支持此请求编码", 400, "invalid_request")
        try:
            length = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            raise AppError("请求长度无效") from None
        if length <= 0 or length > MAX_BACKUP_UPLOAD_BYTES:
            raise AppError("备份文件为空或超过 512 MiB", 413, "too_large")
        fd, name = tempfile.mkstemp(
            prefix=".algoarchive-upload-",
            suffix=".zip",
            dir=str(self.server.repo.data_dir.parent),
        )
        try:
            remaining = length
            with os.fdopen(fd, "wb") as stream:
                while remaining:
                    chunk = self.rfile.read(min(1024 * 1024, remaining))
                    if not chunk:
                        raise AppError("备份上传未完成", 400, "upload_incomplete")
                    stream.write(chunk)
                    remaining -= len(chunk)
                stream.flush()
                os.fsync(stream.fileno())
        except Exception:
            try:
                os.unlink(name)
            except OSError:
                pass
            raise
        return Path(name)

    def _dispatch(self):
        mutation = self.command in {"POST", "PUT", "DELETE"}
        self._guard(mutation)
        path = urlsplit(self.path).path
        # Run/stop need independent threads; persistent mutations share the migration barrier.
        if mutation and path != "/api/problems/import/preview" and not path.endswith(("/run", "/run/stop")):
            with self.server.repo.lock:
                # A terminal rollback may have invalidated the page while this write waited.
                self._guard(True)
                self.server.repo._ready()
                return self._dispatch_request(history=self.server.history)
        return self._dispatch_request()

    def _dispatch_request(self, history=None):
        path = urlsplit(self.path).path
        repo = self.server.repo
        if self.command in {"GET", "HEAD"}:
            if path == "/api/health":
                with repo.lock:
                    database = repo.db.execute("PRAGMA database_list").fetchone()
                    database_counts = {
                        table: repo.db.execute(
                            f"SELECT COUNT(*) FROM {table}"
                        ).fetchone()[0]
                        for table in ("contests", "problems", "algorithms")
                    }
                    page_count = repo.db.execute("PRAGMA page_count").fetchone()[0]
                return self._json({
                    "app": "AlgoArchive",
                    "version": APP_VERSION,
                    "project_id": self.server.project_id,
                    "data_dir": str(self.server.repo.data_dir),
                    "database_file": database["file"],
                    "database_counts": database_counts,
                    "database_page_count": page_count,
                })
            if path == "/api/state":
                return self._json(self.server.state_response(self.headers.get("X-AlgoArchive-State")))
            if path == "/api/settings/sidebar-art":
                return self._json({"sidebar_art": repo.get_sidebar_art()})
            if path == "/api/settings":
                return self._json({"settings": self.server.settings_payload()})
            if path == "/api/backups":
                return self._json(
                    {
                        "backup_dir": str(repo.backup_directory()),
                        "backups": repo.list_backups(),
                    }
                )
            if path == "/api/profile/avatar":
                data, content_type = repo.read_avatar()
                self._headers(200, content_type, len(data))
                if self.command != "HEAD":
                    self.wfile.write(data)
                return
            match = re.fullmatch(
                r"/api/(problems|contests|algorithms|algorithm-snippets)/([a-f0-9]{32})",
                path,
            )
            if match:
                if match[1] == "problems":
                    return self._json({"problem": repo.get_problem(match[2])})
                if match[1] == "contests":
                    return self._json({"contest": repo.get_contest(match[2])})
                if match[1] == "algorithms":
                    return self._json({"algorithm": repo.get_algorithm(match[2])})
                return self._json({"snippet": repo.get_snippet(match[2])})
            if path.startswith("/api/"):
                raise AppError("接口不存在", 404, "not_found")
            relative = "index.html" if path in {"", "/"} else unquote(path.lstrip("/"))
            target = (self.server.web_dir / relative).resolve()
            if not target.is_relative_to(self.server.web_dir) or not target.is_file():
                raise AppError("页面不存在", 404, "not_found")
            data = target.read_bytes()
            if target.name == "index.html":
                data = data.replace(b"__CSRF_TOKEN__", self.server.csrf_token.encode("ascii"))
                data = data.replace(
                    b"__USER_NAME__",
                    html.escape(self.server.user_name, quote=True).encode("utf-8"),
                )
            ctype = mimetypes.guess_type(str(target))[0] or "application/octet-stream"
            if target.suffix == ".js":
                ctype = "application/javascript"
            elif target.suffix == ".webp":
                ctype = "image/webp"
            if ctype.startswith("text/") or ctype in {"application/javascript", "application/json"}:
                ctype += "; charset=utf-8"
            versioned = bool(parse_qs(urlsplit(self.path).query).get("v"))
            cache_control = "no-store"
            if versioned and target.suffix.lower() in {
                ".js", ".css", ".png", ".webp", ".jpg", ".jpeg", ".svg", ".ico", ".woff", ".woff2"
            }:
                cache_control = "public, max-age=31536000, immutable"
            self._headers(200, ctype, len(data), cache_control)
            if self.command != "HEAD":
                self.wfile.write(data)
            return
        if self.command == "POST" and path == "/api/backups/upload":
            upload = self._receive_backup_upload()
            try:
                backup = repo.import_backup_file(
                    upload,
                    unquote(self.headers.get("X-Backup-Filename", "")),
                )
            finally:
                upload.unlink(missing_ok=True)
            return self._json({"backup": backup}, 201)
        body = self._body()
        if history:
            with history.record(self.command, path, body):
                return self._mutate(path, body)
        return self._mutate(path, body)

    def _mutate(self, path, body):
        repo = self.server.repo
        if self.command == "PUT" and path == "/api/settings/sidebar-art":
            return self._json({"sidebar_art": repo.update_sidebar_art(body)})
        if self.command == "PUT" and path == "/api/settings/browser":
            return self._json(
                {"browser": self.server.update_browser_settings(body)}
            )
        if self.command == "PUT" and path == "/api/settings/compiler":
            return self._json(
                {"compiler": self.server.update_compiler_settings(body)}
            )
        if self.command == "POST" and path == "/api/settings/browser/test":
            settings = {
                key: body.get(key, "")
                for key in ("mode", "window_mode", "custom_path")
            }
            return self._json(
                {"launch": launch_browser(self.server.local_address, settings)}
            )
        if self.command == "POST" and path == "/api/settings/compiler/test":
            return self._json(
                {"diagnostic": self.server.test_compiler_capabilities(body)}
            )
        if self.command == "POST" and path == "/api/settings/desktop-shortcut":
            return self._json(create_desktop_shortcut())
        if self.command == "POST" and path == "/api/backups/create":
            return self._json({"backup": repo.create_backup()}, 201)
        if self.command == "POST" and path == "/api/backups/restore":
            return self._json(
                repo.restore_backup(
                    body.get("name"),
                    confirmed=body.get("confirmed") is True,
                )
            )
        if self.command == "POST" and path == "/api/data-directory":
            value = body.get("data_dir")
            if not isinstance(value, str) or not value.strip():
                raise AppError("请填写新的数据目录")
            target = Path(value).expanduser()
            if not target.is_absolute():
                raise AppError("数据目录必须是绝对路径")
            def commit_migration(result):
                config = {**self.server.config, "data_dir": result["new_data_dir"]}
                save_user_config(config, self.server.config_path)
                self.server.config = config

            migrated = repo.relocate_to(target, commit=commit_migration)
            threading.Timer(0.5, self.server.shutdown).start()
            self._json(
                {
                    **migrated,
                    "restart_required": True,
                    "message": "数据已迁移，程序即将退出。请重新打开算法档案。",
                }
            )
            return
        if self.command == "POST" and path == "/api/open-data-folder":
            try:
                if os.name == "nt":
                    os.startfile(str(repo.data_dir))
                else:
                    subprocess.Popen(
                        ["xdg-open", str(repo.data_dir)],
                        close_fds=True,
                    )
            except OSError as exc:
                raise AppError(
                    "无法打开数据文件夹，请根据设置页显示的路径手动打开。",
                    503,
                    "open_folder_failed",
                ) from exc
            return self._json({"ok": True, "path": str(repo.data_dir)})
        if self.command == "POST" and path == "/api/open-log-folder":
            log_dir = self.server.log_path.parent
            log_dir.mkdir(parents=True, exist_ok=True)
            try:
                if os.name == "nt":
                    os.startfile(str(log_dir))
                else:
                    subprocess.Popen(
                        ["xdg-open", str(log_dir)],
                        close_fds=True,
                    )
            except OSError as exc:
                raise AppError(
                    "无法打开日志文件夹，请根据诊断页显示的路径手动打开。",
                    503,
                    "open_folder_failed",
                ) from exc
            return self._json({"ok": True, "path": str(log_dir)})
        if self.command == "POST" and path == "/api/shutdown":
            self._json({"ok": True})
            threading.Timer(0.3, self.server.shutdown).start()
            return
        if self.command == "PUT" and path == "/api/profile":
            return self._json({"profile": repo.update_profile(body)})
        if self.command == "POST" and path == "/api/contests":
            return self._json({"contest": repo.create_contest(body)}, 201)
        if self.command == "POST" and path == "/api/problems":
            return self._json({"problem": repo.create_problem(body)}, 201)
        if self.command == "POST" and path == "/api/problems/import/preview":
            return self._json(repo.preview_problem_import(body))
        if self.command == "POST" and path == "/api/problems/import":
            return self._json(repo.import_problems(body), 201)
        match = re.fullmatch(r"/api/(problems|algorithm-snippets)/([a-f0-9]{32})/code-lock", path)
        if self.command == "PUT" and match:
            kind = "problem" if match[1] == "problems" else "snippet"
            return self._json({kind: repo.set_code_lock(kind, match[2], body)})
        match = re.fullmatch(
            r"/api/problems/([a-f0-9]{32})/tests", path
        )
        if self.command == "PUT" and match:
            tests = repo.replace_problem_tests(match[1], body)
            return self._json({"tests": tests, "version": repo._row("problems", match[1])["version"]})
        match = re.fullmatch(
            r"/api/problems/([a-f0-9]{32})/run", path
        )
        if self.command == "POST" and match:
            return self._json(
                self.server.run_problem_tests(match[1], body)
            )
        match = re.fullmatch(
            r"/api/problems/([a-f0-9]{32})/run/stop", path
        )
        if self.command == "POST" and match:
            return self._json(
                self.server.stop_problem_tests(body.get("run_id"))
            )
        if self.command == "POST" and path == "/api/compiler/run":
            return self._json(self.server.run_cpp_tests(body))
        if self.command == "POST" and path == "/api/compiler/run/stop":
            return self._json(
                self.server.stop_problem_tests(body.get("run_id"))
            )
        if self.command == "PUT" and path == "/api/problems/order":
            return self._json(repo.reorder_problems(body))
        match = re.fullmatch(r"/api/platforms/([^/]+)/problems/order", path)
        if self.command == "PUT" and match:
            return self._json(repo.reorder_platform_problems(unquote(match[1]), body))
        if self.command == "PUT" and path == "/api/contests/order":
            return self._json(repo.reorder_contests(body))
        if self.command == "PUT" and path == "/api/algorithms/order":
            return self._json(repo.reorder_algorithms(body))
        match = re.fullmatch(
            r"/api/contests/([a-f0-9]{32})/problems/order", path
        )
        if self.command == "PUT" and match:
            return self._json({
                "contest": repo.reorder_contest_problems(match[1], body)
            })
        match = re.fullmatch(
            r"/api/algorithms/([a-f0-9]{32})/problems/order", path
        )
        if self.command == "PUT" and match:
            return self._json(
                {
                    "algorithm": repo.reorder_algorithm_problems(
                        match[1], body
                    )
                }
            )
        match = re.fullmatch(
            r"/api/(algorithms)/([a-f0-9]{32})/snippets", path
        )
        if self.command == "POST" and match:
            return self._json(
                {"snippet": repo.create_snippet(match[2], body)}, 201
            )
        if self.command == "POST" and path == "/api/algorithms":
            return self._json({"algorithm": repo.create_algorithm(body)}, 201)
        match = re.fullmatch(
            r"/api/(problems|contests|algorithms|algorithm-snippets)/([a-f0-9]{32})",
            path,
        )
        if match:
            kind, identifier = match.groups()
            if self.command == "PUT":
                methods = {
                    "problems": (repo.update_problem, "problem"),
                    "contests": (repo.update_contest, "contest"),
                    "algorithms": (repo.update_algorithm, "algorithm"),
                    "algorithm-snippets": (repo.update_snippet, "snippet"),
                }
                method, response_key = methods[kind]
                return self._json({response_key: method(identifier, body)})
            if self.command == "DELETE":
                methods = {
                    "problems": repo.delete_problem,
                    "contests": repo.delete_contest,
                    "algorithms": repo.delete_algorithm,
                    "algorithm-snippets": repo.delete_snippet,
                }
                method = methods[kind]
                return self._json(method(identifier, body))
        raise AppError("接口不存在", 404, "not_found")

    def _handle(self):
        self.connection.settimeout(20)
        try:
            self._dispatch()
        except AppError as exc:
            self._json(exc.payload(), exc.status)
        except (BrokenPipeError, ConnectionResetError, TimeoutError):
            return
        except Exception as exc:
            # Error details stay in the local terminal, never expose paths in HTTP.
            self.server.logger.exception("Unhandled request error: %s", exc)
            self._json({"error": "本地服务发生错误，请查看启动窗口。数据目录请保留。", "code": "internal_error"}, 500)

    do_GET = do_HEAD = do_POST = do_PUT = do_DELETE = _handle

    def do_OPTIONS(self):
        self._json({"error": "不允许跨站请求", "code": "forbidden_origin"}, 403)

    def log_request(self, code="-", size="-"):
        try:
            status = int(code)
        except (TypeError, ValueError):
            status = 0
        method = str(self.command or "").upper()
        if method == "POST" and status < 400 and urlsplit(self.path).path == "/api/problems/import/preview":
            return
        if (method == "PUT" and 200 <= status < 300
                and urlsplit(self.path).path == "/api/settings/sidebar-art"):
            return
        is_write = method in {"POST", "PUT", "PATCH", "DELETE"}
        if status < 400 and not is_write:
            return
        level = logging.WARNING if status >= 400 else logging.INFO
        self.server.logger.log(
            level,
            '"%s" %s %s',
            self.requestline,
            code,
            size,
        )

    def log_message(self, fmt, *args):
        # Malformed-request messages bypass log_request, so keep them visible.
        self.server.logger.warning(fmt, *args)


def create_app(data_dir=None, port=0, web_dir=None):
    """Return a bound server for integration tests or embedding."""
    repo = Repository(data_dir or default_data_dir())
    try:
        return LocalServer(("127.0.0.1", port), repo, web_dir or ROOT / "web")
    except Exception:
        repo.close()
        raise


def desktop_console_lock(data_dir):
    project = hashlib.sha256(os.path.normcase(str(data_dir)).encode("utf-8")).hexdigest()
    return DataDirectoryLock(Path(tempfile.gettempdir()) / "AlgoArchive-console" / project)


def watch_background_console(data_dir, pid):
    import _winapi
    if type(pid) is not int or not 0 < pid <= 0xffffffff:
        return
    console = desktop_console_lock(data_dir)
    if not console.acquired:
        return
    try:
        handle = _winapi.OpenProcess(_winapi.SYNCHRONIZE, False, pid)
        try:
            print("后台服务正在运行。关闭此状态窗口不会停止服务；可在设置中退出程序。", flush=True)
            while _winapi.WaitForSingleObject(handle, 1000) == _winapi.WAIT_TIMEOUT:
                pass
        finally:
            _winapi.CloseHandle(handle)
    except (OSError, KeyboardInterrupt):
        pass
    finally:
        console.close()


def main(argv=None):
    parser = argparse.ArgumentParser(description="AlgoArchive 本地算法档案管理")
    parser.add_argument("--data-dir")
    parser.add_argument("--config-path")
    parser.add_argument("--port", type=int, default=8765)
    parser.add_argument("--no-browser", action="store_true")
    args = parser.parse_args(argv)
    if not 0 <= args.port <= 65535:
        parser.error("--port 必须介于 0 和 65535")
    explicit_data_dir = args.data_dir is not None
    config_path = Path(args.config_path or default_config_path()).resolve()
    config = load_user_config(config_path)
    args.config_path = str(config_path)
    args.config = config
    data_dir = resolve_data_dir(args.data_dir, config_path)
    args.data_dir = str(data_dir)
    if not explicit_data_dir:
        legacy_candidates = [ROOT / "data"]
        local_app_data = os.environ.get("LOCALAPPDATA")
        if local_app_data:
            legacy_candidates.append(Path(local_app_data) / "AlgoArchive" / "data")
        legacy_candidates.append(
            Path.home() / "AppData" / "Local" / "AlgoArchive" / "data"
        )
        # Preparation checks each source file. Repository validates again under
        # the directory lock, so repeated pre-lock scans provide no extra guard.
        prepare_user_data_dir(data_dir, legacy_candidates)
        config["data_dir"] = str(data_dir)
        save_user_config(config, config_path)
    else:
        state = inspect_data_directory(data_dir)
        if state["state"] not in {"empty", "residual", "valid"}:
            raise AppError(
                "指定的数据目录不可用，未执行任何写入。",
                500,
                f"data_{state['state']}",
                path=str(data_dir),
            )
    desktop_console = (os.name == "nt" and not args.no_browser and
                       sys.stdin is not None and sys.stdin.isatty())
    directory_lock = DataDirectoryLock(data_dir)
    if not directory_lock.acquired:
        # The first launch may still be starting. Only trust a matching health
        # identity, and never open a browser based on arbitrary lock-file text.
        project_id = hashlib.sha256(str(data_dir).encode("utf-8")).hexdigest()
        for _ in range(15):
            owner = directory_lock.read_owner()
            port = owner.get("port")
            if type(port) is int and 0 < port <= 65535:
                try:
                    with urlopen(f"http://127.0.0.1:{port}/api/health", timeout=0.4) as response:
                        health = json.load(response)
                    if health.get("app") == "AlgoArchive" and health.get("project_id") == project_id:
                        address = f"http://127.0.0.1:{port}"
                        print(f"程序已在运行: {address}", flush=True)
                        if not args.no_browser:
                            open_browser(address, config.get("browser"))
                        if desktop_console:
                            watch_background_console(data_dir, owner.get("pid"))
                        return 0
                except Exception:
                    pass
            time.sleep(0.15)
        raise AppError("此数据目录已有程序在运行或正在启动，请查看原来的启动窗口。", 409, "already_running")
    console = None
    try:
        if desktop_console:
            console = desktop_console_lock(data_dir)
        return _run_server(args, directory_lock)
    finally:
        if console is not None:
            console.close()
        directory_lock.close()


def _run_server(args, directory_lock):
    repo = Repository(args.data_dir, acquire_lock=False)
    server = None
    candidates = [0] if args.port == 0 else list(range(args.port, min(args.port + 20, 65536))) + [0]
    for port in candidates:
        try:
            server = LocalServer(
                ("127.0.0.1", port),
                repo,
                config_path=args.config_path,
                config=args.config,
            )
            break
        except OSError:
            continue
    if server is None:
        repo.close()
        raise RuntimeError("无法建立本地服务，请检查系统端口设置")
    address = f"http://127.0.0.1:{server.server_address[1]}"
    directory_lock.set_port(server.server_address[1])
    repo.discard_undo_archives()
    terminal = None
    if sys.stdin and sys.stdout and sys.stdin.isatty() and sys.stdout.isatty():
        server.history = OperationHistory(server)
        terminal = Terminal(server, APP_VERSION, launch_browser)
        for handler in server.logger.handlers:
            if type(handler) is logging.StreamHandler:
                handler.setLevel(logging.WARNING)
        threading.Thread(target=terminal.run, name="terminal", daemon=True).start()
    else:
        print(f"AlgoArchive {APP_VERSION}\n本地地址: {address}\n数据目录: {repo.data_dir}\n关闭此窗口或按 Ctrl+C 停止服务。", flush=True)
    if not args.no_browser:
        threading.Timer(
            0.5,
            lambda: open_browser(address, args.config.get("browser")),
        ).start()
    try:
        server.serve_forever(poll_interval=0.3)
    except KeyboardInterrupt:
        print("\n正在关闭本地服务…", flush=True)
    finally:
        if terminal:
            terminal.stop()
        server.server_close()
        repo.close()
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except (AppError, OSError, sqlite3.Error) as error:
        print(f"启动失败: {error}", file=sys.stderr)
        raise SystemExit(1)
