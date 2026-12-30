#!/usr/bin/env python3
"""Give the stylesheet and scripts a new ?v= number on every page.

GitHub Pages lets browsers keep css/style.css and js/*.js for ten minutes,
so after a change to any of them a returning visitor can get the new page
with the old styles. A new number in the address makes the browser fetch
the file again.

Usage:  python3 scripts/bump_version.py           # write the new number
        python3 scripts/bump_version.py --dry-run # show what would change
"""
import argparse
import datetime
import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
SKIP = {".git", ".screenshots", "node_modules"}

# Only the stylesheet and the page scripts. Images carry their own numbers,
# changed by hand when one is replaced under the same name.
REF = re.compile(r'((?:css/style\.css|js/[\w.-]+\.js)\?v=)(\d+)')


def pages():
    for path in sorted(ROOT.rglob("*.html")):
        if not SKIP.intersection(path.relative_to(ROOT).parts):
            yield path


def main():
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("--dry-run", action="store_true",
                        help="report what would change without writing")
    args = parser.parse_args()

    texts = {path: path.read_text(encoding="utf-8") for path in pages()}
    current = [int(m.group(2)) for text in texts.values() for m in REF.finditer(text)]
    if not current:
        sys.exit("bump_version: no ?v= references found; nothing to do")

    # Today's date when that moves the number forward; otherwise one more
    # than the highest in use, so the number never goes backwards.
    today = int(datetime.date.today().strftime("%Y%m%d"))
    new = max(today, max(current) + 1)

    changed = 0
    for path, text in texts.items():
        updated, count = REF.subn(lambda m: m.group(1) + str(new), text)
        if count and updated != text:
            changed += 1
            if not args.dry_run:
                path.write_text(updated, encoding="utf-8")
            print(f"{'would update' if args.dry_run else 'updated'} "
                  f"{path.relative_to(ROOT)} ({count} references)")

    print(f"bump_version: ?v={new} on {changed} pages"
          + (" (dry run, nothing written)" if args.dry_run else ""))


if __name__ == "__main__":
    main()
