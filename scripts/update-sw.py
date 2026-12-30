#!/usr/bin/env python3
"""Write the offline file list and cache version into sw.js.

Run after adding, removing or changing any site file. The version is a hash of
every cached file, so a deploy with changes makes devices fetch a fresh copy.

With --check, change nothing: exit 0 if sw.js is up to date, 1 if it is stale.
"""

import argparse
import hashlib
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SW = ROOT / "sw.js"
INCLUDE = ["css", "js", "assets", "games"]
SKIP_NAMES = {".DS_Store", "Thumbs.db"}

VERSION_RE = re.compile(r'const VERSION = "([^"]*)";')
FILES_RE = re.compile(r"const FILES = \[\n(.*?)\n\];", re.S)


def site_files() -> list[str]:
    files = ["manifest.json"]
    for folder in INCLUDE:
        for path in sorted((ROOT / folder).rglob("*")):
            if path.is_file() and path.name not in SKIP_NAMES:
                files.append(path.relative_to(ROOT).as_posix())
    return files


def wanted() -> tuple[str, list[str]]:
    """The version and cache URLs that match the site as it is now."""
    files = site_files()
    digest = hashlib.sha256()
    for name in files + ["index.html"]:
        digest.update(name.encode())
        digest.update((ROOT / name).read_bytes())

    # Pages are cached under the folder URLs they are linked by ("./", "games/count/").
    urls = ["./"] + [
        name[: -len("index.html")] if name.endswith("/index.html") else name for name in files
    ]
    return f"tiny-tap-{digest.hexdigest()[:12]}", urls


def check(source: str, version: str, urls: list[str]) -> int:
    found_version = VERSION_RE.search(source)
    found_files = FILES_RE.search(source)
    if not found_version or not found_files:
        print("sw.js: VERSION or FILES is missing", file=sys.stderr)
        return 1

    listed = re.findall(r'"([^"]*)"', found_files.group(1))
    problems = [f"  not listed: {url}" for url in urls if url not in listed]
    problems += [f"  listed but gone: {url}" for url in listed if url not in urls]
    if not problems and listed != urls:
        problems.append("  FILES is out of order or has duplicates")
    if found_version.group(1) != version:
        problems.append(f"  VERSION is {found_version.group(1)}, but the files hash to {version}")

    if problems:
        print("sw.js is stale. Run: python3 scripts/update-sw.py", file=sys.stderr)
        print("\n".join(problems), file=sys.stderr)
        return 1
    print(f"sw.js is up to date: {len(urls)} files, version {version}")
    return 0


def main() -> int:
    parser = argparse.ArgumentParser(description="Update the offline file list and version in sw.js.")
    parser.add_argument("--check", action="store_true", help="only report whether sw.js is up to date")
    args = parser.parse_args()

    version, urls = wanted()
    source = SW.read_text()
    if args.check:
        return check(source, version, urls)

    listing = "\n".join(f"  {json.dumps(url)}," for url in urls)
    source = VERSION_RE.sub(f'const VERSION = "{version}";', source)
    source = FILES_RE.sub(f"const FILES = [\n{listing}\n];", source)
    SW.write_text(source)
    print(f"sw.js: {len(urls)} files, version {version}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
