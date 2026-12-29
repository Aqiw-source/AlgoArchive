import contextlib
import io
import json
from pathlib import Path
import tempfile
import threading
import unittest
from unittest.mock import Mock, patch
from urllib.error import HTTPError
from urllib.request import Request, urlopen

import app
from archive_console import OperationHistory, Terminal


class TerminalTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        base = Path(temp.name)
        self.repo = app.Repository(base / "data")
        self.addCleanup(self.repo.close)
        self.server = app.LocalServer(("127.0.0.1", 0), self.repo, config_path=base / "config.json")
        self.addCleanup(self.server.server_close)
        self.server.logger.disabled = True
        self.history = self.server.history = OperationHistory(self.server)
        threading.Thread(target=self.server.serve_forever, args=(0.02,), daemon=True).start()
        self.addCleanup(self.server.shutdown)
        self.open = Mock(return_value={"message": "打开成功"})
        self.terminal = Terminal(self.server, app.APP_VERSION, self.open)

    def write(self, method, path, body, token=None):
        request = Request(self.server.local_address + "/api/" + path, json.dumps(body).encode(),
                          {"Content-Type": "application/json", "X-CSRF-Token": token or self.server.csrf_token},
                          method=method)
        with urlopen(request, timeout=5) as response:
            return json.load(response)

    def menu(self, *keys):
        output = io.StringIO()
        with patch.object(self.terminal, "read", side_effect=[*keys, EOFError]), \
                patch("archive_console.enable_color", return_value=True), \
                contextlib.redirect_stdout(output):
            self.terminal.run()
        return output.getvalue()

    def problem(self):
        return self.write("POST", "problems", {
            "name": "练习", "url": "离线", "platform": "AcWing", "language": "cpp",
            "code": "int main() {}", "tests": [{"input": "1", "output": "2"}],
        })["problem"]

    def test_sidebar_preferences_do_not_consume_history_or_rewind_with_problems(self):
        original = self.problem()
        with self.repo.lock:
            notices = list(self.history.notices)
        with patch("archive_console.snapshot_blocks") as snapshot:
            for index in range(18):
                art = {"image": ("debug", "thinking", "celebration")[index % 3], "hidden": bool(index % 2)}
                self.assertEqual(self.write("PUT", "settings/sidebar-art", art)["sidebar_art"], art)
            snapshot.assert_not_called()
        self.assertEqual([n for n, _ in self.history.entries()], [1])
        self.assertEqual(list(self.history.notices), notices)
        self.write("PUT", "problems/" + original["id"], {**original, "code": "int main() {return 1;}"})
        self.assertEqual([n for n, _ in self.history.entries()], [1, 2])
        current = {"image": "thinking", "hidden": False}
        self.write("PUT", "settings/sidebar-art", current)
        self.history.undo(2, 2)
        self.assertEqual(self.repo.get_problem(original["id"]), original)
        self.assertEqual(self.repo.get_sidebar_art(), current)
        self.write("PUT", "settings/sidebar-art", art)
        self.history.undo(1, 1)
        self.assertFalse(self.repo.state()["problems"])
        self.assertEqual(self.repo.get_sidebar_art(), art)

    def test_sidebar_disconnect_after_commit_keeps_previous_undo(self):
        self.problem()
        art = {"image": "celebration", "hidden": True}
        with self.repo.lock, self.assertRaises(BrokenPipeError):
            with self.history.record("PUT", "/api/settings/sidebar-art", art):
                self.repo.update_sidebar_art(art)
                raise BrokenPipeError()
        self.history.undo(1, 1)
        self.assertFalse(self.repo.state()["problems"])
        self.assertEqual(self.repo.get_sidebar_art(), art)

    def test_sidebar_write_does_not_mask_untracked_changes(self):
        self.problem()
        with self.repo.lock, self.repo.db:
            self.repo.db.execute("UPDATE problems SET name='outside history'")
        self.write("PUT", "settings/sidebar-art", {"image": "debug", "hidden": True})
        with self.assertRaises(ValueError):
            self.history.undo(1, 1)
        self.assertEqual(self.repo.state()["problems"][0]["name"], "outside history")

    def test_undo_across_language_change_and_deletion(self):
        original = self.problem()
        path = "problems/" + original["id"]
        changed = self.write("PUT", path, {**original, "name": "新题名", "language": "python",
                                           "code": "print(3)", "tests": [{"input": "x", "output": "3"}]})["problem"]
        self.write("DELETE", path, {"version": changed["version"], "confirmed": True})
        text = self.menu("1", "2", "2", "0")
        self.assertIn("修改题目 · 练习 → 新题名", text)
        self.assertIn("删除题目 · 新题名", text)
        self.assertFalse(self.repo.state()["problems"])
        token = self.server.csrf_token
        self.assertIn("共撤销 2 步", self.menu("2", "2", ""))
        self.assertEqual(self.repo.get_problem(original["id"]), original)
        self.assertEqual(len(list((self.repo.data_dir / "codes").iterdir())), 1)
        self.assertEqual(len(self.repo.list_backups()), 1)
        with self.assertRaises(HTTPError) as invalid:
            self.write("PUT", path, original, token)
        self.assertEqual(invalid.exception.code, 403)
        self.history.undo(1, 1)
        self.assertFalse(self.repo.state()["problems"])
        self.assertFalse(list((self.repo.data_dir / "codes").iterdir()))

    def test_shared_blocks_restore_after_eviction_and_branch(self):
        with self.repo.db:
            self.repo.db.execute("INSERT INTO settings VALUES ('large-test',?)", ("z" * 1048576,))
        for i in range(17):
            self.write("PUT", "profile", {"name": f"step-{i}"})
        with self.repo.lock:
            a, b = list(self.history.steps)[-2:]
            self.assertGreater(sum(x is y for x, y in zip(a.database, b.database)), 10)
            self.assertTrue(any(x is not y for x, y in zip(a.database, b.database)))
            self.history.undo(15, 17)
            self.assertEqual(self.repo.get_profile()["name"], "step-13")
        self.write("PUT", "profile", {"name": "branch"})
        with self.repo.lock:
            self.history.undo(3, 18)
            self.assertEqual(self.repo.get_profile()["name"], "step-1")
            self.assertEqual(self.repo.db.execute("SELECT length(value) FROM settings WHERE key='large-test'").fetchone()[0], 1048576)
            self.assertEqual(self.repo.db.execute("PRAGMA integrity_check").fetchone()[0], "ok")

    def test_limit_confirmation_race_and_menu(self):
        for i in range(1, 17):
            self.write("PUT", "profile", {"name": f"用户{i}"})
        with self.assertRaises(HTTPError):
            self.write("PUT", "profile", {"name": ""})
        self.assertEqual([n for n, _ in self.history.entries()], list(range(2, 17)))
        with self.assertRaises(ValueError):
            self.history.undo(1, 16)
        with self.assertRaises(ValueError):
            self.history.undo(2, 15)
        self.menu("3", "5")
        self.open.assert_called_once_with(self.server.local_address, self.server.config["browser"])
        self.assertEqual(len(self.history.steps), 15)
        self.history.undo(2, 16)
        self.assertEqual(self.repo.get_profile()["name"], "用户1")
        self.assertEqual(self.history.entries(), [])
        with patch.object(self.server, "shutdown") as shutdown:
            self.menu("4")
            shutdown.assert_called_once()

    def test_external_code_and_failed_backup_are_protected(self):
        original = self.problem()
        code = self.repo.data_dir / original["code_path"]
        with patch.object(self.repo, "create_backup", side_effect=OSError("full")):
            with self.assertRaises(OSError):
                self.history.undo(1, 1)
        code.write_text("external", encoding="utf-8")
        with self.assertRaisesRegex(ValueError, "程序外修改"):
            self.history.undo(1, 1)
        self.assertEqual(code.read_text(encoding="utf-8"), "external")
        self.assertEqual(len(self.history.entries()), 1)
        self.assertFalse(self.repo.list_backups())

    def test_session_cleanup_preserves_manual_backups_and_other_libraries(self):
        manual = Path(self.repo.create_backup()["path"])
        other = app.Repository(self.repo.data_dir.parent / "other")
        self.addCleanup(other.close)
        foreign = Path(other.create_backup(temporary_undo=True)["path"])
        for name in ("一", "二", "三"):
            self.write("PUT", "profile", {"name": name})
        first = Path(self.history.undo(3, 3))
        second = Path(self.history.undo(2, 2))
        self.assertFalse(first.exists())
        self.assertTrue(second.exists())
        self.assertEqual(len(self.repo.list_backups()), 2)
        self.assertTrue(self.history.entries())
        self.server.shutdown()
        self.server.server_close()
        self.assertFalse(self.history.steps)
        self.assertFalse(self.history.notices)
        self.assertFalse(second.exists())
        self.assertTrue(manual.exists())
        self.assertTrue(foreign.exists())
        self.assertEqual(self.repo.get_profile()["name"], "一")

    def test_size_cap_evicts_oldest_and_never_skips_a_write_on_undo(self):
        self.write("PUT", "profile", {"name": "first"})
        self.write("PUT", "profile", {"name": "second"})
        # The response can arrive before the handler leaves its recording context.
        with self.repo.lock:
            cap = max(s.size for s in self.history.steps) * 3 // 2
        with patch("archive_console.MAX_HISTORY_BYTES", cap):
            self.write("PUT", "profile", {"name": "third"})
            self.assertEqual([n for n, _ in self.history.entries()], [3])
        with patch("archive_console.MAX_HISTORY_BYTES", 1):
            self.write("PUT", "profile", {"name": "fourth"})
        self.assertEqual(self.repo.get_profile()["name"], "fourth")
        self.assertFalse(self.history.entries())
        with self.assertRaises(ValueError):
            self.history.undo(3, 3)

    def test_log_rotation_and_stale_temporary_cleanup(self):
        manual = Path(self.repo.create_backup()["path"])
        stale = Path(self.repo.create_backup(temporary_undo=True)["path"])
        self.repo.discard_undo_archives()
        self.assertFalse(stale.exists())
        self.assertTrue(manual.exists())
        self.server.logger.disabled = False
        self.addCleanup(setattr, self.server.logger, "disabled", True)
        for handler in self.server.logger.handlers:
            if not hasattr(handler, "baseFilename"):
                handler.setLevel(100)
        self.write("PUT", "profile", {"name": "小明"})
        self.assertEqual(self.server.log_path.stat().st_size, 0)
        for _ in range(9):
            self.server.logger.warning("a" * 100000)
        logs = list(self.server.log_path.parent.glob("algoarchive.log*"))
        self.assertEqual(len(logs), 2)
        self.assertLessEqual(sum(f.stat().st_size for f in logs), 512 * 1024)

    def test_contest_delete_and_restore_boundary(self):
        contest = self.write("POST", "contests", {"title": "赛一", "platform": "AtCoder", "url": "离线"})["contest"]
        p = self.problem()
        assigned = self.write("PUT", "problems/" + p["id"], {**p, "contest_ids": [contest["id"]]})
        self.assertEqual(assigned["problem"]["contest_id"], contest["id"])
        backup = self.repo.create_backup()
        current = self.repo.get_contest(contest["id"])
        self.write("DELETE", "contests/" + contest["id"], {"confirmed": True, "keep_problems": False,
                                                           "version": current["version"]})
        self.assertFalse(self.repo.state()["problems"])
        self.history.undo(4, 4)
        restored = self.repo.get_problem(p["id"])
        self.assertEqual(restored["contest_ids"], [contest["id"]])
        self.assertEqual(restored["code"], p["code"])
        self.write("POST", "backups/restore", {"name": backup["name"], "confirmed": True})
        self.assertFalse(self.history.entries())
