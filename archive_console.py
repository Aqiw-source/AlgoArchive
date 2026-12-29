"""Session-only undo for the local interactive server. No HTTP undo endpoint."""
from __future__ import annotations

from collections import deque
from contextlib import contextmanager
from dataclasses import dataclass, field
from datetime import datetime
import hashlib
import os
import secrets
import shutil
import sqlite3
import sys
import threading
import zlib
from urllib.parse import unquote

MAX_HISTORY_BYTES = 32 * 1024 * 1024
MAX_SERIALIZE_BYTES = 64 * 1024 * 1024


def clean(value):
    # Problem names can come from imports. Never print terminal control sequences.
    text = " ".join("".join(c if c.isprintable() else " " for c in str(value)).split())
    return text if len(text) <= 48 else text[:47] + "…"


def describe(db, method, path, body):
    if not path.startswith("/api/"):
        return None
    parts = path.split("/")[2:]
    if path == "/api/problems/import":
        rows = body.get("problems")
        decisions = body.get("decisions")
        if isinstance(decisions, list):
            return (f"批量导入 · 新增 {decisions.count('create')} 题，"
                    f"更新 {decisions.count('update') + decisions.count('update_metadata')} 题")
        return f"批量导入 · {len(rows) if isinstance(rows, list) else 0} 题"
    fixed = {
        "profile": "修改个人资料",
        "problems/order": "调整全部题目顺序",
        "contests/order": "调整比赛顺序",
        "algorithms/order": "调整算法分类顺序",
    }
    if path[5:] in fixed:
        return fixed[path[5:]]
    if parts[0] == "platforms" and parts[2:] == ["problems", "order"]:
        return f"调整平台题序 · {clean(unquote(parts[1]))}"
    kinds = {
        "problems": ("题目", "problems", "name"),
        "contests": ("比赛", "contests", "title"),
        "algorithms": ("算法分类", "algorithms", "name"),
        "algorithm-snippets": ("代码模板", "algorithm_snippets", "title"),
    }
    if parts[0] not in kinds:
        return None
    kind, table, column = kinds[parts[0]]
    if len(parts) == 1:
        return f"新增{kind} · {clean(body.get(column, ''))}"
    row = db.execute(f"SELECT {column} FROM {table} WHERE id=?", (parts[1],)).fetchone()
    if not row:
        return None
    name = clean(row[0])
    if parts[-1] == "snippets":
        return f"新增代码模板 · {name} / {clean(body.get('title', ''))}"
    if parts[-1] == "order":
        return f"调整{kind}题序 · {name}"
    if parts[-1] == "tests":
        tests = body.get("tests")
        count = f"（{len(tests)} 组）" if isinstance(tests, list) else ""
        return f"保存测试用例 · {name}{count}"
    if parts[-1] == "code-lock":
        return f"{'锁定' if body.get('code_locked') else '解锁'}{kind}代码 · {name}"
    if method == "DELETE":
        extra = ""
        if kind == "比赛":
            extra = "（保留题目）" if body.get("keep_problems") else "（含独属题目）"
        return f"删除{kind} · {name}{extra}"
    new = clean(body.get(column, name))
    return f"修改{kind} · {name}" + (f" → {new}" if new != name else "")


def digest(path):
    return hashlib.sha256(path.read_bytes()).digest() if path.exists() else None


# Keep each checkpoint independently restorable. Adjacent steps can reference
# the same immutable compressed database blocks even after older steps expire.
SNAPSHOT_BLOCK = 64 * 1024


def snapshot_blocks(db, previous=()):
    data = memoryview(db.serialize())
    blocks = []
    # Small archives compress better as a single stream without block overhead.
    stride = max(len(data), 1) if len(data) <= 4 * SNAPSHOT_BLOCK else SNAPSHOT_BLOCK
    for i, start in enumerate(range(0, len(data), stride)):
        block = data[start:start + stride]
        signature = hashlib.sha256(block).digest()
        if i < len(previous) and previous[i][0] == signature:
            blocks.append(previous[i])
        else:
            blocks.append((signature, zlib.compress(block, 1)))
    return tuple(blocks)


@dataclass
class Step:
    number: int
    label: str
    database: tuple[tuple[bytes, bytes], ...] = field(repr=False)
    time: str = field(default_factory=lambda: datetime.now().strftime("%H:%M:%S"))
    files: dict = field(default_factory=dict, repr=False)
    after: dict = field(default_factory=dict, repr=False)
    file_bytes: int = 0

    @property
    def size(self):
        return sum(len(block) + 192 for _, block in self.database) + self.file_bytes

    def __str__(self):
        return f"#{self.number:02d}  {self.time}  {self.label}"


class OperationHistory:
    """Caller holds repo.lock from snapshot to commit. Keep only touched file preimages."""

    def __init__(self, server):
        self.server = server
        self.repo = server.repo
        self.steps = deque(maxlen=15)
        self.serial = 0
        self.notices = deque(maxlen=15)
        self.revision = self._revision()

    def _revision(self):
        db = self.repo.db
        return db.total_changes, db.execute("PRAGMA data_version").fetchone()[0]

    def clear(self, reason):
        self.steps.clear()
        self.notices.clear()
        self.notices.append(reason)
        self.revision = self._revision()

    def close(self):
        with self.repo.lock:
            self.steps.clear()
            self.notices.clear()
            self.repo.discard_undo_archives()

    @contextmanager
    def record(self, method, path, body):
        if path in ("/api/backups/restore", "/api/data-directory"):
            yield
            self.clear("已恢复备份或迁移题库，原操作记录已清空。")
            return
        repo = self.repo
        if method == "PUT" and path == "/api/settings/sidebar-art":
            # The caller holds repo.lock. Accept our preference write without
            # masking an earlier untracked edit or another connection's write.
            before = self._revision()
            try:
                yield
            finally:
                # The preference may have committed before a client disconnect.
                after = self._revision()
                if self.revision == before and after[1] == before[1]:
                    self.revision = after
            return
        label = describe(repo.db, method, path, body)
        if not label:
            yield
            return
        if self.revision != self._revision():
            self.clear("题库已在记录之外更改，原操作记录已清空。")
        try:
            pages = repo.db.execute("PRAGMA page_count").fetchone()[0]
            page_size = repo.db.execute("PRAGMA page_size").fetchone()[0]
            if pages * page_size > MAX_SERIALIZE_BYTES:
                raise MemoryError
            previous = self.steps[-1].database if self.steps else ()
            step = Step(self.serial + 1, label, snapshot_blocks(repo.db, previous))
            if step.size > MAX_HISTORY_BYTES:
                raise MemoryError
        except (AttributeError, OSError, MemoryError, zlib.error, sqlite3.Error, RuntimeError):
            self.clear("无法创建回退记录，本次操作不支持回退。")
            yield
            return
        failed = False

        def capture(target):
            nonlocal failed
            key = target.relative_to(repo.data_dir).as_posix()
            if key in step.files or failed:
                return
            try:
                previous = None
                if target.exists():
                    if target.stat().st_size > MAX_SERIALIZE_BYTES:
                        raise MemoryError
                    previous = zlib.compress(target.read_bytes(), 1)
                # Include a conservative allowance for the path, digest and mappings.
                step.file_bytes += len(previous or b"") + len(key) + 512
                if step.size > MAX_HISTORY_BYTES:
                    raise MemoryError
                step.files[key] = previous
            except (OSError, MemoryError, zlib.error):
                failed = True

        repo.before_file_change = capture
        try:
            yield
        except Exception:
            if self.revision != self._revision() or step.files:
                self.clear("写入中断，无法安全跨过此操作回退。")
            raise
        finally:
            repo.before_file_change = None
        if self.revision == self._revision() and not step.files:
            return
        try:
            step.after = {key: digest(repo.data_dir / key) for key in step.files}
        except (OSError, MemoryError):
            failed = True
        if failed:
            self.clear("文件快照不完整，原操作记录已清空。")
            return
        self.revision = self._revision()
        self.serial = step.number
        self.steps.append(step)
        # The same block is charged once, plus one reference per checkpoint.
        # Walk newest first, dropping only a contiguous prefix of old steps.
        seen = set()
        total = 0
        keep = 0
        for item in reversed(self.steps):
            total += item.file_bytes + 8 * len(item.database)
            for block in item.database:
                if id(block) not in seen:
                    seen.add(id(block))
                    total += len(block[1]) + 184
            if total > MAX_HISTORY_BYTES:
                break
            keep += 1
        while len(self.steps) > keep:
            self.steps.popleft()
        self.notices.append(str(step))

    def entries(self):
        with self.repo.lock:
            return [(step.number, str(step)) for step in self.steps]

    def undo(self, number, latest):
        repo = self.repo
        with repo.lock:
            repo._ready()
            if not self.steps or self.steps[-1].number != latest or self.revision != self._revision():
                raise ValueError("题库已变化，请重新查看记录后再选择。")
            selected = [s for s in self.steps if s.number >= number]
            if not selected or selected[0].number != number:
                raise ValueError("该步骤已不在可回退范围。")

            def rewind(staging):
                for step in reversed(selected):
                    for key, previous in step.files.items():
                        target = staging / key
                        if digest(target) != step.after[key]:
                            raise ValueError("代码或头像文件已在程序外修改，已取消回退。")
                        if previous is None:
                            target.unlink(missing_ok=True)
                        else:
                            target.write_bytes(zlib.decompress(previous))
                with (staging / "archive.sqlite3").open("wb") as stream:
                    for signature, compressed in selected[0].database:
                        block = zlib.decompress(compressed)
                        if hashlib.sha256(block).digest() != signature:
                            raise ValueError("回退记录校验失败。")
                        stream.write(block)

            backup = repo.create_backup(temporary_undo=True)
            try:
                repo._restore_backup_locked(backup["name"], confirmed=True, rewind=rewind)
            except ValueError:
                # A file changed externally: no switch occurred, preserve the last successful undo.
                (repo.backup_directory() / backup["name"]).unlink(missing_ok=True)
                raise
            except Exception:
                # Preserve the latest safety copy even if the restore itself failed.
                repo.discard_undo_archives(keep=backup["name"])
                raise
            # Old pages must never save with a version that was reused after undo.
            self.server.csrf_token = secrets.token_urlsafe(32)
            repo._import_preview_key = secrets.token_bytes(32)
            for _ in selected:
                self.steps.pop()
            self.revision = self._revision()
            self.notices.clear()
            repo.discard_undo_archives(keep=backup["name"])
            return backup["path"]


def enable_color():
    if os.name != "nt":
        return os.environ.get("TERM") != "dumb"
    import ctypes
    import msvcrt
    kernel = ctypes.windll.kernel32
    handle = ctypes.c_void_p(msvcrt.get_osfhandle(sys.stdout.fileno()))
    mode = ctypes.c_ulong()
    return bool(kernel.GetConsoleMode(handle, ctypes.byref(mode)) and
                kernel.SetConsoleMode(handle, mode.value | 4))


class Terminal:
    def __init__(self, server, version, launch_browser):
        self.server = server
        self.history = server.history
        self.version = version
        self.launch_browser = launch_browser
        self.stopped = threading.Event()
        self.color = False

    def accent(self, text):
        return f"\033[96m{text}\033[0m" if self.color else text

    def menu(self):
        width = shutil.get_terminal_size().columns
        line = "─" * max(8, min(width - 1, 62))
        print(f"\n{self.accent('算法档案')}  /  AlgoArchive {self.version}\n{line}")
        print(f"本地地址  {self.server.local_address}\n数据目录  {self.server.repo.data_dir}")
        print(f"{line}\n操作菜单")
        names = ("查看操作记录", "回退操作", "打开网页", "退出程序", "清空终端")
        for index, name in enumerate(names, 1):
            end = "\n" if width < 42 or index % 2 == 0 or index == 5 else " " * (20 - 2 * len(name))
            print(f"  {self.accent(f'[{index}]')} {name}", end=end)
        print("\n最多保留最近 15 次题库操作 · 退出清除记录 · Ctrl+C 退出")

    def read(self, prompt, *, live=False):
        if os.name != "nt":
            return input(prompt)
        # Keep the typed digits when a browser save arrives while the menu is open.
        import msvcrt
        print(prompt, end="", flush=True)
        value = ""
        while not self.stopped.is_set():
            if live and self.history.notices:
                with self.server.repo.lock:
                    lines = list(self.history.notices)
                    self.history.notices.clear()
                for notice in lines:
                    print(f"\n  {self.accent('›')} {notice}", end="")
                print(f"\n{prompt}{value}", end="", flush=True)
            if not msvcrt.kbhit():
                self.stopped.wait(0.08)
                continue
            key = msvcrt.getwch()
            if key in ("\x00", "\xe0"):
                msvcrt.getwch()
            elif key in ("\r", "\n"):
                print(flush=True)
                return value
            elif key == "\x1b":
                print(flush=True)
                return "0"
            elif key == "\b" and value:
                value = value[:-1]
                print("\b \b", end="", flush=True)
            elif key.isprintable() and len(value) < 16:
                value += key
                print(key, end="", flush=True)
        raise EOFError

    def show_history(self, choose):
        entries = self.history.entries()
        if not entries:
            print("本次运行还没有可回退的操作。")
            return
        print(f"\n{self.accent('操作记录')}  {len(entries)}/15 · 由早到晚")
        for _, text in entries:
            print("  " + text)
        if not choose:
            return
        answer = self.read("回到第几步之前？输入编号，直接回车取消 > ").strip()
        if answer in ("", "0"):
            return
        if not answer.isdecimal() or len(answer) > 15 or int(answer) not in dict(entries):
            print("编号不在上面的记录中，已取消。")
            return
        number = int(answer)
        affected = [text for index, text in entries if index >= number]
        print(f"\n将撤销以下 {len(affected)} 步（含第 {number} 步）：")
        for text in reversed(affected):
            print("  ↶ " + text)
        print("只保留最近一次回退前的临时备份，退出时清除。重要内容请先手动备份。")
        if self.read("按 Enter 确认回退，输入任意内容后回车取消 > ") != "":
            print("已取消，题库未改动。")
            return
        print("正在备份并回退，请勿关闭窗口…", flush=True)
        path = self.history.undo(number, entries[-1][0])
        print(f"已回到第 {number} 步之前，共撤销 {len(affected)} 步。\n临时备份（退出清理）：{path}")
        print("请刷新已打开的网页，或输入 3 打开新页面。")

    def stop(self):
        self.stopped.set()

    def run(self):
        self.color = enable_color()
        self.menu()
        while not self.stopped.is_set():
            try:
                choice = self.read(f"\n选择 {self.accent('[1–5]')}，回车确认 > ", live=True).strip()
                if choice in ("1", "2"):
                    self.show_history(choice == "2")
                elif choice == "3":
                    result = self.launch_browser(self.server.local_address, self.server.config.get("browser"))
                    print(clean(result["message"]))
                elif choice == "4":
                    print("正在退出算法档案…", flush=True)
                    self.server.shutdown()
                    return
                elif choice == "5":
                    if self.color:
                        print("\033[2J\033[3J\033[H", end="")
                    elif os.name == "nt":
                        os.system("cls")
                    else:
                        print("\n" * shutil.get_terminal_size().lines)
                    self.menu()
                elif choice:
                    print("请输入 1 到 5 之间的编号。")
                else:
                    self.menu()
            except (KeyboardInterrupt, EOFError):
                return
            except Exception as exc:
                print("操作未完成：" + clean(exc))
