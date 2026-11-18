"""Builds an issue's code walkthrough page from `git diff main...HEAD` and a notes file.

Usage: python3 build.py <notes.json> <out.html> [repo]

notes.json: {
  title, subtitle, branch,
  start: {path, blurb},
  files: {path: {area, summary, detail, tests, decisions}},
  architecture: {                      # the data-flow diagram at the top of the page
    caption,                           # one sentence: what the picture shows
    nodes: [{id, label, sub, col, row, kind, note, files}],
                                       # kind: changed | context (unchanged code) | store | external
                                       # col/row: grid position; sub: a short second line; note: one sentence
                                       # files: repo paths behind the box (changed or not; they must exist)
    edges: [{from, to, label, fromPort?, toPort?}]
                                       # label every arrow with what moves along it ("request + 5 candidates")
                                       # ports: top|bottom|left|right, optionally ":<offset -0.4..0.4>", e.g. "bottom:-0.25"
  },
  journey: [{title, text, files}]      # follow one request (or one user action) through the change, step by step
}
Every file in the diff (outside docs/, .claude/ and the lockfile) needs an entry, and every entry a file in the diff.
`area` is one of AREAS. .env files get no diff, because the session can't read them.
Imports between changed files are worked out from the code, so each file's panel can show what it uses and what uses it.
"""
import json, posixpath, re, subprocess, sys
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

changed = {r["path"] for r in rows}

def resolve(src, spec):
    if spec.startswith("@/"):
        base = "src/" + spec[2:]
    elif spec.startswith("."):
        base = posixpath.normpath(posixpath.join(posixpath.dirname(src), spec))
    else:
        return None
    for suffix in ("", ".ts", ".tsx", "/index.ts", "/index.tsx"):
        if base + suffix in changed:
            return base + suffix
    return None

uses = {p: set() for p in changed}
for r in rows:
    if r["change"] == "Removed" or not r["path"].endswith((".ts", ".tsx")):
        continue
    text = git("show", f"HEAD:{r['path']}")
    for spec in re.findall(r"""from\s+["']([^"']+)["']""", text):
        target = resolve(r["path"], spec)
        if target and target != r["path"]:
            uses[r["path"]].add(target)
for r in rows:
    r["uses"] = sorted(uses[r["path"]])
    r["usedBy"] = sorted(p for p, ts in uses.items() if r["path"] in ts)

arch = cfg.get("architecture")
if arch:
    ids = {n["id"] for n in arch["nodes"]}
    for n in arch["nodes"]:
        if n["kind"] not in ("changed", "context", "store", "external"):
            raise SystemExit(f"node {n['id']}: kind must be changed, context, store or external")
        for f in n.get("files", []):
            if not (Path(repo) / f).exists() and f not in changed:
                raise SystemExit(f"node {n['id']}: no such file {f}")
    for e in arch["edges"]:
        if e["from"] not in ids or e["to"] not in ids:
            raise SystemExit(f"edge {e['from']} -> {e['to']}: unknown node")
for step in cfg.get("journey", []):
    for f in step["files"]:
        if not (Path(repo) / f).exists() and f not in changed:
            raise SystemExit(f"journey step {step['title']!r}: no such file {f}")

start = cfg["start"]["path"]
rows.sort(key=lambda r: (AREAS.index(r["area"]), r["path"] != start, r["change"] != "Updated", r["path"]))
commits = git("log", "--oneline", "main..HEAD").strip().splitlines()
data = json.dumps({"rows": rows, "commits": commits, "areas": AREAS, "start": start,
                   "architecture": arch, "journey": cfg.get("journey", [])}).replace("</", "<\\/")

html = (Path(__file__).parent / "template.html").read_text()
for key, value in {"__TITLE__": cfg["title"], "__SUBTITLE__": cfg["subtitle"], "__BRANCH__": cfg["branch"],
                   "__START__": start, "__START_BLURB__": cfg["start"]["blurb"], "__DATA__": data}.items():
    html = html.replace(key, value)
Path(out).write_text(html)
print(f"{len(rows)} files, +{sum(r['plus'] for r in rows)} -{sum(r['minus'] for r in rows)}, {len(commits)} commits -> {out}")
