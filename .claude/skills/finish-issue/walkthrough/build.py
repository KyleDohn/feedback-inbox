"""Builds an issue's code walkthrough page from `git diff main...HEAD` and a notes file.

Usage: python3 build.py <notes.json> <out.html> [repo]

notes.json: {title, subtitle, branch, start: {path, blurb}, files: {path: {area, summary, detail, tests, decisions}}}.
Every file in the diff (outside docs/, .claude/ and the lockfile) needs an entry, and every entry a file in the diff.
`area` is one of AREAS. .env files get no diff, because the session can't read them.
"""
import json, subprocess, sys
from pathlib import Path

AREAS = ["Pipeline", "Worker", "API", "UI", "Tests", "Config"]
STATUS = {"A": "New", "M": "Updated", "D": "Removed", "R": "Renamed"}

notes_path, out = sys.argv[1], sys.argv[2]
repo = sys.argv[3] if len(sys.argv) > 3 else "."
cfg = json.load(open(notes_path))

def git(*args):
    return subprocess.run(["git", "-C", repo, *args], capture_output=True, text=True, check=True).stdout

rows = []
for line in git("diff", "main...HEAD", "--name-status", "--", ".", ":!docs", ":!pnpm-lock.yaml", ":!.claude").splitlines():
    parts = line.split("\t")
    st, path = parts[0], parts[-1]
    note = cfg["files"].get(path)
    if note is None:
        raise SystemExit(f"no notes for {path}")
    if note["area"] not in AREAS:
        raise SystemExit(f"{path}: area must be one of {AREAS}")
    if Path(path).name.startswith(".env"):
        diff, plus, minus = "", 0, 0
    else:
        diff = git("diff", "main...HEAD", "--", path)
        num = git("diff", "main...HEAD", "--numstat", "--", path).split()
        plus, minus = (int(num[0]), int(num[1])) if num and num[0] != "-" else (0, 0)
    rows.append({"path": path, "change": STATUS.get(st[0], st), **note, "diff": diff, "plus": plus, "minus": minus})

extra = set(cfg["files"]) - {r["path"] for r in rows}
if extra:
    raise SystemExit(f"notes for files not in the diff: {sorted(extra)}")

start = cfg["start"]["path"]
rows.sort(key=lambda r: (AREAS.index(r["area"]), r["path"] != start, r["change"] != "Updated", r["path"]))
commits = git("log", "--oneline", "main..HEAD").strip().splitlines()
data = json.dumps({"rows": rows, "commits": commits, "areas": AREAS, "start": start}).replace("</", "<\\/")

html = (Path(__file__).parent / "template.html").read_text()
for key, value in {"__TITLE__": cfg["title"], "__SUBTITLE__": cfg["subtitle"], "__BRANCH__": cfg["branch"],
                   "__START__": start, "__START_BLURB__": cfg["start"]["blurb"], "__DATA__": data}.items():
    html = html.replace(key, value)
Path(out).write_text(html)
print(f"{len(rows)} files, +{sum(r['plus'] for r in rows)} -{sum(r['minus'] for r in rows)}, {len(commits)} commits -> {out}")
