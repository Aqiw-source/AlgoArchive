import concurrent.futures
from contextlib import closing
import hashlib
from pathlib import Path
import sqlite3
import tempfile
import unittest
import zipfile

import app


class ProblemLinkTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(prefix="algo-links-")
        self.addCleanup(self.temp.cleanup)
        self.path = Path(self.temp.name) / "data"
        self.repo = app.Repository(self.path)
        self.addCleanup(lambda: self.repo.close())

    def add(self, name="加法", url="https://www.acwing.com/problem/content/1/?a=1&b=two#题面"):
        return self.repo.create_problem_link({"name": name, "url": url})

    def ordered_ids(self):
        return [item["id"] for item in self.repo.list_problem_links()["links"]]

    def formal_snapshot(self):
        rows = {
            table: [tuple(row) for row in self.repo.db.execute(f"SELECT * FROM {table} ORDER BY id")]
            for table in ("problems", "contests", "algorithms")
        }
        codes = {
            str(file.relative_to(self.path)): hashlib.sha256(file.read_bytes()).hexdigest()
            for file in (self.path / "codes").rglob("*") if file.is_file()
        }
        return self.repo.state(), rows, codes

    def test_links_and_order_never_change_formal_records_statistics_or_code_files(self):
        contest = self.repo.create_contest({
            "platform": "AcWing", "title": "测试比赛", "url": "https://www.acwing.com/activity/1/"
        })
        self.repo.create_problem({
            "platform": "AcWing", "name": "加法", "url": "https://www.acwing.com/problem/content/1/",
            "language": "cpp", "code": "int main(){}", "contest_id": contest["id"]
        })
        before = self.formal_snapshot()
        a = self.add(url="https://www.acwing.com/problem/content/1/")
        self.assertEqual(before, self.formal_snapshot())
        b = self.add(name="洛谷题目", url="https://www.luogu.com.cn/problem/P1001?x=1#submit")
        a = self.repo.update_problem_link(a["id"], {
            "version": a["version"], "name": "题名已修改", "url": a["url"] + "?x=2#submit"
        })
        self.assertEqual(before, self.formal_snapshot())
        self.repo.reorder_problem_links({
            "version": self.repo.list_problem_links()["order_version"], "ordered_ids": [b["id"], a["id"]]
        })
        self.assertEqual(before, self.formal_snapshot())
        self.repo.delete_problem_link(a["id"], {"version": a["version"], "confirmed": True})
        self.assertEqual(before, self.formal_snapshot())

    def test_full_url_duplicate_bookmarks_and_restart(self):
        a, b = self.add(), self.add()
        self.assertNotEqual(a["id"], b["id"])
        self.assertEqual(a["url"], b["url"])
        self.repo.reorder_problem_links({
            "version": self.repo.list_problem_links()["order_version"],
            "ordered_ids": [b["id"], a["id"]],
        })
        self.repo.close()
        self.repo = app.Repository(self.path)
        self.assertEqual(self.ordered_ids(), [b["id"], a["id"]])
        self.assertEqual(self.repo.list_problem_links()["links"][0]["url"], a["url"])
        self.assertEqual(set(a), {"id", "name", "url", "platform", "version", "sort_order"})

    def test_platform_validation_update_and_backup(self):
        item = self.repo.create_problem_link({
            "name": "平台题目", "url": "https://example.com/problem/1", "platform": "nowcoder"
        })
        self.assertEqual(item["platform"], "牛客")
        item = self.repo.update_problem_link(item["id"], dict(item, platform="我的平台"))
        backup = self.repo.create_backup()
        legacy_payload = {key: value for key, value in item.items() if key != "platform"}
        item = self.repo.update_problem_link(item["id"], dict(legacy_payload, name="修改标题"))
        self.assertEqual(item["platform"], "我的平台")
        for platform in (None, "x" * 101, "a\nb"):
            with self.subTest(platform=platform), self.assertRaises(app.AppError):
                self.repo.update_problem_link(item["id"], dict(item, platform=platform))
        self.repo.restore_backup(backup["name"], confirmed=True)
        self.assertEqual(self.repo.list_problem_links()["links"][0]["platform"], "我的平台")

    def test_schema_12_links_keep_urls_and_order_when_platform_is_added(self):
        a, b = self.add(), self.add(name="旧收藏")
        self.repo.reorder_problem_links({
            "version": self.repo.list_problem_links()["order_version"],
            "ordered_ids": [b["id"], a["id"]]
        })
        self.repo.close()
        with closing(sqlite3.connect(self.path / "archive.sqlite3")) as database:
            with database:
                database.execute("ALTER TABLE problem_links DROP COLUMN platform")
                database.execute("UPDATE settings SET value='12' WHERE key='schema_version'")
        self.repo = app.Repository(self.path)
        links = self.repo.list_problem_links()["links"]
        self.assertEqual([item["id"] for item in links], [b["id"], a["id"]])
        self.assertEqual(links[1]["url"], a["url"])
        self.assertEqual(links[1]["platform"], "")
        self.assertEqual(app.inspect_data_directory(self.path)["schema_version"], 13)

    def test_link_notes_and_non_http_text_match_problem_url_behavior(self):
        a = self.add()
        for url in ("", "  ", "x" * 2049, "a\x00b"):
            with self.subTest(url=url), self.assertRaises(app.AppError):
                self.add(url=url)
        for name in ("", "  ", None, "x" * 301):
            with self.subTest(name=name), self.assertRaises(app.AppError):
                self.add(name=name)
        updated = self.repo.update_problem_link(a["id"], dict(a, name="changed"))
        with self.assertRaises(app.AppError) as error:
            self.repo.update_problem_link(a["id"], dict(a, name="stale"))
        self.assertEqual(error.exception.code, "version_conflict")
        with self.assertRaises(app.AppError):
            self.repo.delete_problem_link(a["id"], {"version": updated["version"]})
        self.assertEqual(self.ordered_ids(), [a["id"]])
        for value in ("无", "链接待补", "example.com", "javascript:alert(1)", "file:///C:/test",
                      "ftp://example.com", "https://"):
            with self.subTest(value=value):
                link = self.add(url=value)
                self.assertEqual(link["url"], value)

    def test_invalid_order_stale_order_and_concurrent_saves(self):
        a, b = self.add(), self.add()
        version = self.repo.list_problem_links()["order_version"]
        for ids in ([], [a["id"]], [a["id"], a["id"]], [a["id"], "missing"], [False, b["id"]]):
            with self.subTest(ids=ids), self.assertRaises(app.AppError):
                self.repo.reorder_problem_links({"version": version, "ordered_ids": ids})
        with self.assertRaises(app.AppError):
            self.repo.reorder_problem_links({"version": True, "ordered_ids": [a["id"], b["id"]]})
        def reorder(ids):
            try:
                self.repo.reorder_problem_links({"version": version, "ordered_ids": ids})
                return "ok"
            except app.AppError as error:
                return error.code
        with concurrent.futures.ThreadPoolExecutor(max_workers=2) as pool:
            results = list(pool.map(reorder, ([b["id"], a["id"]], [a["id"], b["id"]])))
        self.assertCountEqual(results, ["ok", "version_conflict"])

    def test_backup_restore_and_relocation_preserve_links_and_order(self):
        a, b = self.add(), self.add(name="第二题")
        self.repo.reorder_problem_links({
            "version": self.repo.list_problem_links()["order_version"], "ordered_ids": [b["id"], a["id"]]
        })
        backup = self.repo.create_backup()
        old_order_version = self.repo.list_problem_links()["order_version"]
        self.repo.delete_problem_link(a["id"], {"version": a["version"], "confirmed": True})
        self.repo.restore_backup(backup["name"], confirmed=True)
        self.assertEqual(self.ordered_ids(), [b["id"], a["id"]])
        self.assertEqual(self.repo.list_problem_links()["links"][1]["url"], a["url"])
        with self.assertRaises(app.AppError):
            self.repo.reorder_problem_links({"version": old_order_version, "ordered_ids": [a["id"], b["id"]]})
        with self.assertRaises(app.AppError):
            self.repo.update_problem_link(a["id"], a)
        target = Path(self.temp.name) / "moved" / "data"
        self.repo.relocate_to(target)
        with closing(app.Repository(target)) as moved:
            self.assertEqual([item["id"] for item in moved.list_problem_links()["links"]], [b["id"], a["id"]])
            self.assertEqual(moved.list_problem_links()["links"][1]["url"], a["url"])

    def test_schema_11_upgrade_and_old_backup_restore(self):
        self.repo.close()
        with closing(sqlite3.connect(self.path / "archive.sqlite3")) as database:
            with database:
                database.execute("DROP TABLE problem_links")
                database.execute("DELETE FROM settings WHERE key='problem_link_order_version'")
                database.execute("UPDATE settings SET value='11' WHERE key='schema_version'")
        backup_dir = self.path.parent / "backups"
        backup_dir.mkdir(exist_ok=True)
        with zipfile.ZipFile(backup_dir / "old-schema.zip", "w") as archive:
            archive.write(self.path / "archive.sqlite3", "archive.sqlite3")
            archive.writestr("manifest.json", '{"format":1,"database_schema":11}')
        self.repo = app.Repository(self.path)
        self.assertEqual(self.repo.list_problem_links()["links"], [])
        self.assertEqual(app.inspect_data_directory(self.path)["schema_version"], 13)
        self.assertTrue(any((self.path.parent / "backups").glob("before-schema-upgrade-*")))
        self.add()
        self.repo.restore_backup("old-schema.zip", confirmed=True)
        self.assertEqual(self.repo.list_problem_links()["links"], [])
