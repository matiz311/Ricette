"""Assemble static Pages files from Git objects, without executing PR code."""
import argparse
import html
import json
import os
from pathlib import Path, PurePosixPath
import re
import shutil
import subprocess

ROOT_FILES = {"index.html", "README.md", "FONTI_NUTRIZIONALI.md", ".nojekyll"}
REQUIRED = ROOT_FILES | {"web/app.js", "web/model.js", "web/style.css"}
WEB_EXT = {".js", ".css", ".html", ".md", ".json", ".svg", ".png", ".jpg", ".jpeg", ".webp", ".ico", ".woff2"}

def git(*args):
    return subprocess.check_output(["git", *args])

def allowed(name):
    p = PurePosixPath(name)
    if p.is_absolute() or ".." in p.parts:
        return False
    if name in ROOT_FILES:
        return True
    if any(part.startswith(".") for part in p.parts):
        return False
    return (len(p.parts) > 1 and
            ((p.parts[0] == "web" and p.suffix.lower() in WEB_EXT) or
             (p.parts[0] == "ricette" and p.suffix == ".md")))

def stage(commit, dest):
    files = {}
    for entry in git("ls-tree", "-r", "-z", commit).split(b"\0"):
        if not entry:
            continue
        meta, raw_name = entry.split(b"\t", 1)
        mode, kind, oid = meta.decode().split()
        name = raw_name.decode()
        if not allowed(name):
            continue
        if mode not in {"100644", "100755"} or kind != "blob":
            raise ValueError(f"File non regolare: {name}")
        files[name] = oid
    if not REQUIRED <= files.keys():
        raise ValueError(f"File mancanti: {REQUIRED - files.keys()}")
    if not any(n.startswith("ricette/") for n in files):
        raise ValueError("Nessuna ricetta")
    for name, oid in files.items():
        path = dest / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(git("cat-file", "blob", oid))
    for name in REQUIRED - {".nojekyll"}:
        if not (dest / name).stat().st_size:
            raise ValueError(f"File vuoto: {name}")

def open_prs(repo):
    raw = subprocess.check_output(["gh", "api", "--paginate", "--slurp",
                                   f"repos/{repo}/pulls?state=open&per_page=100"])
    return [pr for page in json.loads(raw) for pr in page
            if (pr.get("head", {}).get("repo") or {}).get("full_name") == repo]

def assemble(dest, repo=None):
    if dest.exists():
        raise ValueError("La destinazione deve essere nuova")
    stage("HEAD", dest)
    root = dest / "pr-preview"
    root.mkdir()
    previews = []
    items = []
    for pr in open_prs(repo) if repo else []:
        number = pr["number"]
        if not isinstance(number, int) or number <= 0:
            continue
        target = root / f"pr-{number}"
        try:
            git("fetch", "--no-tags", "--depth=1", "origin", f"+refs/pull/{number}/head:refs/remotes/pr/{number}")
            sha = git("rev-parse", f"refs/remotes/pr/{number}").decode().strip()
            if not re.fullmatch(r"[a-f0-9]{40}|[a-f0-9]{64}", sha):
                raise ValueError("SHA non valido")
            stage(sha, target)
        except (ValueError, subprocess.CalledProcessError, UnicodeError) as e:
            shutil.rmtree(target, ignore_errors=True)
            print(f"::warning::Anteprima PR #{number} saltata: {e}")
            continue
        previews.append({"number": number, "sha": sha})
        items.append(f'<li><a href="./pr-{number}/">PR #{number}</a> — {html.escape(pr["title"])} <code>{sha[:12]}</code></li>')
    body = "".join(items) or "<li>Nessuna anteprima attiva.</li>"
    (root / "index.html").write_text(
        '<!doctype html><html lang="it"><head><meta charset="utf-8">'
        '<meta name="viewport" content="width=device-width, initial-scale=1">'
        '<meta name="robots" content="noindex"><title>Anteprime Ricette</title></head>'
        '<body><h1>Anteprime delle pull request</h1>'
        '<p>Versioni pubbliche di revisione, non integrate. <a href="../">Sito di produzione</a></p>'
        f'<ul>{body}</ul></body></html>', encoding="utf-8")
    return previews

if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("destination", type=Path)
    parser.add_argument("--repository")
    args = parser.parse_args()
    previews = assemble(args.destination, args.repository)
    if os.environ.get("GITHUB_OUTPUT"):
        with open(os.environ["GITHUB_OUTPUT"], "a") as out:
            out.write("previews=" + json.dumps(previews, separators=(",", ":")) + "\n")
