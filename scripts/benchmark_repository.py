"""Measure temporary library operations. Pass a checkout directory to compare revisions."""
from contextlib import closing
import json
from pathlib import Path
import shutil
import statistics
import sys
import tempfile
from time import perf_counter


def elapsed_ms(operation):
    start = perf_counter()
    operation()
    return round(1000 * (perf_counter() - start), 3)


def sample(run):
    run()  # Warm up independently of the seven recorded samples.
    times = [run() for _ in range(7)]
    return {"median_ms": statistics.median(times), "ms": times}


def measure(base):
    from app import Repository
    from cph_runner import CppTestRunner

    batch = [dict(platform="AtCoder", number=str(i), name=f"数据结构 {i}",
                  url=f"https://example.org/problem/{i}", language="cpp",
                  code="// testcase\n" * 100) for i in range(200)]

    def run_import():
        with tempfile.TemporaryDirectory(dir=base) as folder, closing(Repository(Path(folder) / "data")) as repo:
            duration = elapsed_ms(lambda: repo.import_problems({"problems": batch}))
            rows = repo.state()["problems"]
            assert len(rows) == len(batch)
            last = max(rows, key=lambda p: p["global_order"])
            assert repo.get_problem(last["id"])["code"] == batch[-1]["code"]
            return duration

    results = {"import_200": sample(run_import)}
    with closing(Repository(base / "data")) as repo:
        queries = []
        repo.db.set_trace_callback(queries.append)
        repo.import_problems({"problems": batch})
        repo.db.set_trace_callback(None)
        results["import_commits"] = queries.count("COMMIT")

        cases = [dict(input="x" * 16384, output="y" * 16384) for _ in range(32)]
        saved = repo.create_problem(dict(batch[0], name="source", url="https://example.org/source", tests=cases))

        def save():
            nonlocal saved
            code = f"int n = {saved['version']};"
            saved = repo.update_problem(saved["id"], dict(code=code, tests=cases, version=saved["version"]))
            assert saved["code"] == code and len(saved["tests"]) == len(cases)

        results["save_1MiB_cases"] = sample(lambda: elapsed_ms(save))
        with repo.db:
            repo.db.executemany(
                "INSERT INTO algorithms(id,name,created_at,updated_at,sort_order) VALUES(?,?,?,?,?)",
                ((f"{i:032x}", str(i), "2026", "2026", i) for i in range(1200)),
            )
        repo._initialize_card_colors()
        queries.clear()
        repo.db.set_trace_callback(queries.append)
        repo._initialize_card_colors()
        repo.db.set_trace_callback(None)
        results["color_selects"] = sum(q.lstrip().startswith("SELECT") for q in queries)
        results["color_check_1200"] = sample(lambda: elapsed_ms(repo._initialize_card_colors))

    if compiler := shutil.which("g++"):
        def run_cases():
            run = CppTestRunner(compiler, temp_root=base).run(
                "int main() { return 0; }", [{"input": "", "output": ""}] * 100)
            assert run["ok"] and len(run["cases"]) == 100
            return run["elapsed_ms"]  # Excludes compilation.

        results["cpp_100_no_compile"] = sample(run_cases)
    return results


if __name__ == "__main__":
    checkout = Path(sys.argv[1]).resolve() if len(sys.argv) > 1 else Path(__file__).resolve().parents[1]
    sys.path.insert(0, str(checkout))
    with tempfile.TemporaryDirectory(prefix="algo-bench-") as folder:
        print(json.dumps(measure(Path(folder)), indent=2))
