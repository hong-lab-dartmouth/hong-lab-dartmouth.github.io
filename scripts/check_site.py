#!/usr/bin/env python3
"""Pass/fail check of the site, to run after every change.

    python3 scripts/check_site.py [--strict] [--quiet] [--external]

Exits 1 if there are errors. Standard library only, and no network unless
--external is given. To add a check, write a function that takes (site,
report) and decorate it with @check("name").
"""

import argparse
import datetime
import html
import json
import os
import posixpath
import re
import shutil
import subprocess
import sys
import urllib.error
import urllib.request
import xml.etree.ElementTree as ET
from concurrent.futures import ThreadPoolExecutor
from html.parser import HTMLParser
from urllib.parse import quote, unquote, urlsplit

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
HOST = "honglab.bio"
BASE_URL = "https://" + HOST
ALWAYS_SKIP = {".git", ".screenshots", "node_modules"}
# These answer scripts with 503 even when the page is fine.
BOT_503_HOSTS = ("nature.com", "springer.com")


# ---------------------------------------------------------------- findings

class Report:
    def __init__(self):
        self.findings = []  # (check, level, path, line, message)
        self.notes = []     # (check, message)
        self.current = ""

    def error(self, path, line, message):
        self.findings.append((self.current, "ERROR", path, line, message))

    def warn(self, path, line, message):
        self.findings.append((self.current, "WARN", path, line, message))

    def note(self, message):
        self.notes.append((self.current, message))


CHECKS = []


def check(name):
    def register(func):
        CHECKS.append((name, func))
        return func
    return register


# ---------------------------------------------------------------- the site

class Element:
    def __init__(self, tag, attrs, line):
        self.tag = tag
        self.attrs = attrs
        self.line = line

    def get(self, name, default=""):
        return self.attrs.get(name) or default

    def has_class(self, name):
        return name in self.get("class").split()


class Page(HTMLParser):
    def __init__(self, path, source):
        super().__init__(convert_charrefs=True)
        self.path = path
        self.doctype = False
        self.elements = []
        self.titles = []    # (text, line); SVG <title>s are not page titles
        self.texts = []     # (text, line) of what a reader can see
        self.ldjson = []    # (text, line)
        self._open = None   # "title", "script" or "style" while inside one
        self._script_type = ""
        self._svg = 0
        self.feed(source)
        self.close()

        self.ids = {}
        for el in self.elements:
            if el.get("id"):
                self.ids.setdefault(el.get("id"), []).append(el.line)
        self.redirect = any(
            el.get("http-equiv").lower() == "refresh" for el in self.find("meta"))
        self.noindex = "noindex" in self.meta("robots")[0].lower()
        # 404 is served at any address and stubs only forward the visitor,
        # so neither is meant to be found, shared or described.
        self.exempt = self.redirect or path == "404.html"
        self.indexable = not (self.exempt or self.noindex)

    @property
    def clean_path(self):
        if posixpath.basename(self.path) == "index.html":
            folder = posixpath.dirname(self.path)
            return "/" + folder + "/" if folder else "/"
        return "/" + self.path

    def find(self, tag):
        return [el for el in self.elements if el.tag == tag]

    def meta(self, key):
        """(content, line) of the meta tag with this name or property."""
        for el in self.find("meta"):
            if key in (el.get("name").lower(), el.get("property").lower()):
                return el.get("content").strip(), el.line
        return "", None

    def handle_decl(self, decl):
        if decl.lower().startswith("doctype"):
            self.doctype = True

    def handle_starttag(self, tag, attrs):
        self.elements.append(Element(tag, dict(attrs), self.getpos()[0]))
        if tag == "svg":
            self._svg += 1
        elif tag in ("script", "style") or (tag == "title" and not self._svg):
            self._open = tag
            if tag == "title":
                self.titles.append(("", self.getpos()[0]))
            if tag == "script":
                self._script_type = dict(attrs).get("type") or ""

    def handle_endtag(self, tag):
        if tag == "svg":
            self._svg = max(0, self._svg - 1)
        elif tag == self._open:
            self._open = None

    def handle_data(self, data):
        line = self.getpos()[0]
        if self._open == "script":
            if self._script_type == "application/ld+json":
                self.ldjson.append((data, line))
            return
        if self._open == "style":
            return
        if self._open == "title":
            text, start = self.titles[-1]
            self.titles[-1] = (text + data, start)
        self.texts.append((data, line))


def ignored_directories():
    skip = set()
    try:
        with open(os.path.join(ROOT, ".gitignore"), encoding="utf-8") as f:
            for raw in f:
                entry = raw.strip().strip("/")
                if entry and not entry.startswith(("#", "!")) and \
                        os.path.isdir(os.path.join(ROOT, entry)):
                    skip.add(entry)
    except OSError:
        pass
    return skip


class Site:
    def __init__(self):
        # References are matched against this list, not the filesystem:
        # macOS ignores letter case and GitHub Pages does not. Ignored
        # folders are left out because they are never deployed.
        self.files, self.dirs = set(), {""}
        skip = ignored_directories()
        for folder, subdirs, names in os.walk(ROOT):
            rel = os.path.relpath(folder, ROOT).replace(os.sep, "/")
            prefix = "" if rel == "." else rel + "/"
            subdirs[:] = sorted(
                d for d in subdirs if d not in ALWAYS_SKIP and prefix + d not in skip)
            self.dirs.update(prefix + d for d in subdirs)
            self.files.update(prefix + n for n in names)
        self._text = {}
        self.pages = {p: Page(p, self.text(p)) for p in self.glob(".html")}
        self.scripts = [p for p in self.glob(".js") if posixpath.dirname(p) == "js"]

    def glob(self, suffix):
        return sorted(p for p in self.files if p.endswith(suffix))

    def text(self, path):
        if path not in self._text:
            with open(os.path.join(ROOT, path), encoding="utf-8", errors="replace") as f:
                self._text[path] = f.read()
        return self._text[path]

    def line_of(self, path, needle):
        """Best-effort line of a JSON value or other literal in a file."""
        source = self.text(path)
        for form in (needle, json.dumps(needle)[1:-1], json.dumps(needle, ensure_ascii=False)[1:-1]):
            at = source.find(form)
            if at >= 0:
                return source.count("\n", 0, at) + 1
        return None

    def json(self, path, report):
        """Parsed JSON, or None. Only the JSON check reports parse errors."""
        if path not in self.files:
            return None
        try:
            return json.loads(self.text(path))
        except ValueError:
            return None

    def target(self, path):
        """The file a repo path is served from, or None."""
        path = path.strip("/")
        if path in self.dirs:
            path = posixpath.join(path, "index.html")
        return path if path in self.files else None


def resolve(ref, source):
    """(repo path, fragment) for a local reference made in `source`, else None.
    A directory is returned with its trailing slash."""
    ref = ref.strip()
    if not ref or ref == "#":
        return None
    parts = urlsplit(ref)
    if parts.scheme not in ("", "http", "https"):
        return None
    if parts.netloc:
        if parts.netloc.lower() not in (HOST, "www." + HOST):
            return None
        path = parts.path or "/"
    else:
        path = parts.path
    fragment = unquote(parts.fragment)
    if not path:
        return source, fragment
    path = unquote(path)
    if not path.startswith("/"):
        path = "/" + posixpath.join(posixpath.dirname(source), path)
    clean = posixpath.normpath(path).lstrip("/")
    if path.endswith("/") or not clean:
        clean = posixpath.join(clean, "index.html")
    return clean, fragment


def srcset_urls(value):
    return [c.split()[0] for c in value.split(",") if c.split()]


def refresh_url(el):
    match = re.search(r"url\s*=\s*['\"]?([^'\"]+)", el.get("content"), re.I)
    return match.group(1) if match else ""


def references(page):
    """(url, line) for everything a page points at."""
    for el in page.elements:
        if el.tag == "link" and el.get("rel") in ("preconnect", "dns-prefetch"):
            continue
        for name in ("href", "src", "poster"):
            if el.get(name):
                yield el.get(name), el.line
        for name in ("srcset", "imagesrcset"):
            for url in srcset_urls(el.get(name)):
                yield url, el.line
        if el.tag == "meta":
            if el.get("content").startswith(BASE_URL):
                yield el.get("content"), el.line
            if el.get("http-equiv").lower() == "refresh":
                yield refresh_url(el), el.line
    pattern = re.escape(BASE_URL) + r"(?:/[^\"\s<>]*)?"
    for text, line in page.ldjson:
        for match in re.finditer(pattern, text):
            yield match.group(0), line + text.count("\n", 0, match.start())


# ---------------------------------------------------------------- checks

@check("page structure")
def check_pages(site, report):
    titles = {}
    for path, page in site.pages.items():
        if not page.doctype:
            report.error(path, 1, "missing <!DOCTYPE html>")
        root = page.find("html")
        if not root or not root[0].get("lang").strip():
            report.error(path, root[0].line if root else 1, "<html> has no lang")

        title, line = page.titles[0] if page.titles else ("", None)
        title = " ".join(title.split())
        if not title:
            report.error(path, line, "missing or empty <title>")
        elif title in titles:
            report.error(path, line, f'title "{title}" is also used by {titles[title]}')
        else:
            titles[title] = path

        for element_id, lines in page.ids.items():
            if len(lines) > 1:
                report.error(path, lines[1], f'duplicate id "{element_id}"')

        for img in page.find("img"):
            missing = [] if "alt" in img.attrs else ["alt"]
            # With no source in the markup, a script picks the picture later
            # (lightbox, bio pop-up), so there is no size to reserve.
            if img.get("src") or img.get("srcset") or img.get("data-src"):
                missing += [a for a in ("width", "height") if not img.get(a)]
            if missing:
                report.error(path, img.line, "<img> %s has no %s" % (
                    img.get("src") or img.get("id") or "(no src)", ", ".join(missing)))

        for el in page.find("a") + page.find("area"):
            if el.get("target") == "_blank" and "noopener" not in el.get("rel").split():
                report.error(path, el.line, f'target="_blank" without rel="noopener": {el.get("href")}')

        if page.redirect:
            continue  # nobody reads a stub, so it needs no layout or summary

        if not page.meta("viewport")[0]:
            report.error(path, None, "missing viewport meta")
        h1 = page.find("h1")
        if len(h1) != 1:
            report.error(path, h1[1].line if h1 else None, f"expected one <h1>, found {len(h1)}")

        if page.exempt:
            continue

        description, line = page.meta("description")
        if not description:
            report.error(path, line, "missing meta description")
        # Search results cut a description off at about 160 characters, which
        # does no harm; the upper bound is only there to catch a whole
        # paragraph pasted in.
        elif not 50 <= len(description) <= 200:
            report.warn(path, line, f"meta description is {len(description)} characters (aim for 50 to 200)")

        expected = BASE_URL + page.clean_path
        canonical = [el for el in page.find("link") if "canonical" in el.get("rel").split()]
        if not canonical:
            report.error(path, None, f"missing canonical link ({expected})")
        elif canonical[0].get("href") != expected:
            report.error(path, canonical[0].line,
                         f'canonical is "{canonical[0].get("href")}", expected "{expected}"')

        for key in ("og:title", "og:description", "og:image", "og:url"):
            if not page.meta(key)[0]:
                report.error(path, None, f"missing {key}")


def fragment_exists(site, target, fragment, scripts_source):
    page = site.pages.get(target)
    if page is None:
        return True
    if fragment in page.ids or fragment == "top" or \
            any(a.get("name") == fragment for a in page.find("a")):
        return True
    # Several pages build their sections in JavaScript.
    return re.search(r"""['"`]%s['"`]""" % re.escape(fragment), scripts_source) is not None


@check("internal references")
def check_references(site, report):
    scripts_source = "\n".join(site.text(p) for p in site.scripts)

    def verify(source, line, url):
        found = resolve(url, source)
        if found is None:
            return
        path, fragment = found
        target = site.target(path)
        if target is None:
            report.error(source, line, f'"{url}" points at a file that does not exist ({path})')
        elif fragment and not fragment_exists(site, target, fragment, scripts_source):
            report.error(source, line, f'"{url}": no id "{fragment}" in {target} or in js/')

    for path, page in site.pages.items():
        for url, line in references(page):
            verify(path, line, url)

    css = "css/style.css"
    if css in site.files:
        # Blank out comments but keep their newlines, so line numbers hold.
        source = re.sub(r"/\*.*?\*/", lambda m: "\n" * m.group(0).count("\n"),
                        site.text(css), flags=re.S)
        for m in re.finditer(r"""url\(\s*(?:"([^"]*)"|'([^']*)'|([^)\s]*))\s*\)""", source):
            url = next(g for g in m.groups() if g is not None)
            verify(css, source.count("\n", 0, m.start()) + 1, url)

    literal = re.compile(r"""(['"`])((?:/?assets/|/?data/|\.\./assets/)[^'"`\n]*)\1""")
    for path in site.scripts:
        source = site.text(path)
        for m in literal.finditer(source):
            value = m.group(2)
            joined = source[m.end():].lstrip().startswith("+") or \
                source[:m.start()].rstrip().endswith("+")
            if joined or "${" in value or value.endswith("/"):
                continue
            # Scripts run on pages at any depth; these prefixes all mean the root.
            rooted = "/" + re.sub(r"^(\.\./|/)", "", value)
            verify(path, source.count("\n", 0, m.start()) + 1, rooted)


@check("cache busting")
def check_versions(site, report):
    tracked = set(site.scripts) | {"css/style.css"}
    uses = {}  # asset -> [(version, page, line)]
    for path, page in site.pages.items():
        for url, line in references(page):
            found = resolve(url, path)
            if found and found[0] in tracked:
                m = re.search(r"(?:^|&)v=(\d+)(?:&|$)", urlsplit(url).query)
                uses.setdefault(found[0], []).append((m.group(1) if m else None, path, line))
    for asset, refs in sorted(uses.items()):
        versions = [v for v, _, _ in refs if v]
        # The most common number is taken as right; on a tie, the newest.
        usual = max(set(versions), key=lambda v: (versions.count(v), int(v))) if versions else None
        for version, path, line in refs:
            if version is None:
                report.error(path, line, f"{asset} is referenced without ?v=")
            elif version != usual:
                report.error(path, line, f"{asset} uses ?v={version}, other pages use ?v={usual}")


# Domains ending like a file name are versions or retina suffixes, not addresses.
FILE_ENDINGS = {"png", "jpg", "jpeg", "webp", "gif", "svg", "avif", "ico", "js", "mjs",
                "css", "json", "map", "woff", "woff2", "pdf", "html"}
ADDRESS = re.compile(r"[A-Za-z0-9._%+-]+@(?:[A-Za-z0-9-]+\.)+([A-Za-z]{2,})\b")
# Followed by a literal character: "mailto:${user}" built on click is the allowed way.
MAILTO = re.compile(r"mailto:[A-Za-z0-9._%+-]", re.I)


@check("email addresses")
def check_email(site, report):
    for path in site.glob(".html") + site.glob(".js") + site.glob(".json"):
        for number, raw in enumerate(site.text(path).split("\n"), 1):
            # Harvesters decode entities and percent escapes, so do the same.
            line = unquote(html.unescape(raw))
            if MAILTO.search(line):
                report.error(path, number, "mailto: link with an address (use the (at) form in the README)")
            for m in ADDRESS.finditer(line):
                if m.group(1).lower() not in FILE_ENDINGS:
                    report.error(path, number, f'harvestable address "{m.group(0)}"')


def strings(value, keys=()):
    """(key path, string) for every string value in parsed JSON."""
    if isinstance(value, str):
        yield keys, value
    elif isinstance(value, dict):
        for key, item in value.items():
            yield from strings(item, keys + (key,))
    elif isinstance(value, list):
        for index, item in enumerate(value):
            yield from strings(item, keys + (index,))


def data_files(site):
    return [p for p in site.glob(".json") if p.startswith("data/")]


@check("house style")
def check_middle_dots(site, report):
    dot = "\u00b7"
    message = "middle-dot separator in visible text"
    visible_attrs = ("alt", "title", "aria-label", "placeholder", "data-caption")
    for path, page in site.pages.items():
        for text, line in page.texts:
            for m in re.finditer(dot, text):
                report.error(path, line + text.count("\n", 0, m.start()), message)
        for el in page.elements:
            values = [el.get(a) for a in visible_attrs]
            if el.tag == "meta":
                values.append(el.get("content"))
            if any(dot in v for v in values):
                report.error(path, el.line, message)

    # Inside a title or citation the dot may be part of the published name.
    quoted = {"title", "venue", "authors", "citation"}
    for path in data_files(site):
        for keys, value in strings(site.json(path, report)):
            if dot not in html.unescape(value):
                continue
            field = next((k for k in reversed(keys) if isinstance(k, str)), "")
            line = site.line_of(path, value)
            if path in ("data/publications.json", "data/software.json") and field in quoted:
                report.warn(path, line, f'middle dot in "{field}" (fine if the published text has it)')
            else:
                report.error(path, line, f'{message} ("{field}")')


@check("JSON syntax")
def check_json(site, report):
    for path in data_files(site):
        try:
            json.loads(site.text(path))
        except ValueError as e:
            report.error(path, getattr(e, "lineno", None), f"invalid JSON: {getattr(e, 'msg', e)}")


def filled(value):
    return isinstance(value, str) and bool(value.strip())


def is_https(url):
    return filled(url) and url.startswith("https://") and bool(urlsplit(url).netloc)


@check("people.json")
def check_people(site, report):
    path = "data/people.json"
    data = site.json(path, report)
    if data is None:
        return
    current, alumni = [], []
    if data.get("labDirector"):
        current.append(data["labDirector"])
    for section in data.get("sections", []):
        group = alumni if str(section.get("title", "")).lower() == "alumni" else current
        group.extend(section.get("people", []))
        for sub in section.get("groups", []):
            group.extend(sub.get("people", []))

    for person in current + alumni + data.get("collaborators", []):
        if not filled(person.get("name")):
            report.error(path, None, f"person without a name: {json.dumps(person)[:80]}")

    seen = set()
    for person in current:
        name = str(person.get("name", "")).strip()
        if name and name.lower() in seen:
            report.error(path, site.line_of(path, name), f'"{name}" is listed twice')
        seen.add(name.lower())

        image = person.get("image")
        if not image:
            continue
        found = resolve(quote(image), "people/index.html")
        line = site.line_of(path, image)
        if not found or found[0] not in site.files:
            report.error(path, line, f"image does not exist: {image}")
            continue
        folder, filename = posixpath.split(found[0])
        stem = posixpath.splitext(filename)[0]
        for size in ("sm", "xs"):
            copy = posixpath.join(folder, size, stem + ".jpg")
            if copy not in site.files:
                report.warn(path, line, f"no {size} copy of the portrait ({copy})")


def research_areas(site):
    """The areas' ids: the sections written out on the homepage."""
    home = site.pages.get("index.html")
    return [el.get("id") for el in home.elements if el.has_class("area-band")] if home else []


@check("publications.json")
def check_publications(site, report):
    path = "data/publications.json"
    data = site.json(path, report)
    if data is None:
        return
    areas = research_areas(site)
    previous = None
    for group in data.get("years", []):
        year = str(group.get("year", ""))
        if not re.fullmatch(r"\d{4}", year):
            report.error(path, None, f'year "{year}" is not four digits')
        else:
            if previous is not None and int(year) >= previous:
                report.error(path, site.line_of(path, f'"year": "{year}"'),
                             f"year {year} comes after {previous}; years must descend")
            previous = int(year)

        for item in group.get("items", []):
            title = item.get("title")
            line = site.line_of(path, title) if filled(title) else None
            label = f'"{str(title)[:50]}" ({year})'
            for key in ("title", "authors", "venue"):
                if not filled(item.get(key)):
                    report.error(path, line, f"{label}: missing {key}")
            for link in item.get("links", []):
                if not filled(link.get("label")):
                    report.error(path, line, f"{label}: link without a label")
                if not is_https(link.get("url")):
                    report.error(path, line, f'{label}: link url is not https: {link.get("url")}')
            for pmid in ([item["pmid"]] if "pmid" in item else []) + item.get("also_pmids", []):
                if not re.fullmatch(r"\d+", str(pmid)):
                    report.error(path, line, f'{label}: pmid "{pmid}" is not digits')
            if "pmcid" in item and not re.fullmatch(r"PMC\d+", str(item["pmcid"])):
                report.error(path, line, f'{label}: pmcid "{item["pmcid"]}" is not PMC and digits')
            for area in [item["area"]] if isinstance(item.get("area"), str) else item.get("area", []):
                if area not in areas:
                    report.error(path, line, f'{label}: "{area}" is not a research area on the homepage')
            if "image" in item and str(item["image"]).lstrip("/") not in site.files:
                report.error(path, line, f'{label}: image does not exist: {item["image"]}')


@check("journal-logos.json and software.json")
def check_logos_and_software(site, report):
    path = "data/journal-logos.json"
    data = site.json(path, report)
    if data is not None:
        for journal, logo in data.get("logos", {}).items():
            file = logo.get("file")
            if file and file.lstrip("/") not in site.files:
                report.error(path, site.line_of(path, file), f'"{journal}": logo does not exist: {file}')

    path = "data/software.json"
    data = site.json(path, report)
    if data is not None:
        for tool in data.get("tools", []):
            name = tool.get("name")
            if not filled(name):
                report.error(path, None, f"tool without a name: {json.dumps(tool)[:80]}")
            for link in tool.get("links", []):
                if not is_https(link.get("url")):
                    report.error(path, site.line_of(path, str(link.get("url"))),
                                 f'{name}: link url is not https: {link.get("url")}')


@check("sitemap.xml")
def check_sitemap(site, report):
    path = "sitemap.xml"
    if path not in site.files:
        report.error(path, None, "sitemap.xml is missing")
        return
    try:
        root = ET.fromstring(site.text(path).encode("utf-8"))
    except ET.ParseError as e:
        report.error(path, e.position[0], f"invalid XML: {e}")
        return

    listed = set()
    today = datetime.date.today()
    for url in (el for el in root if el.tag.endswith("}url") or el.tag == "url"):
        fields = {child.tag.split("}")[-1]: (child.text or "").strip() for child in url}
        loc = fields.get("loc", "")
        line = site.line_of(path, f">{loc}<")
        found = resolve(loc, path) if loc.startswith(BASE_URL + "/") else None
        target = site.target(found[0]) if found else None
        page = site.pages.get(target)
        if page is None:
            report.error(path, line, f"<loc> does not match a page: {loc}")
        else:
            listed.add(target)
            if not page.indexable:
                report.warn(path, line, f"lists a page that should not be indexed: {loc}")
        lastmod = fields.get("lastmod")
        if lastmod is not None:
            try:
                if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", lastmod):
                    raise ValueError
                if datetime.date.fromisoformat(lastmod) > today:
                    report.error(path, line, f"lastmod {lastmod} is in the future")
            except ValueError:
                report.error(path, line, f'lastmod "{lastmod}" is not a valid YYYY-MM-DD date')

    for name, page in site.pages.items():
        if page.indexable and name not in listed:
            report.error(path, None, f"page is not listed: {BASE_URL}{page.clean_path}")


@check("research areas")
def check_research_areas(site, report):
    # The areas are written out on the homepage, one after another, each with
    # an id. The menu links to each, and each one's old page
    # (research/<id>/) forwards to it.
    home = "index.html"
    if home not in site.pages:
        return
    areas = research_areas(site)
    if not areas:
        report.error(home, None, 'no research areas found (elements with class "area-band")')
        return
    for area in areas:
        if not area:
            report.error(home, None, "a research area has no id")
    areas = [a for a in areas if a]
    lists = [el.get("data-area") for el in site.pages[home].elements if el.has_class("area-papers")]
    if lists != areas:
        report.error(home, None, "each research area needs its own list of papers, in order "
                                 f'(class "area-papers", data-area="<the area\'s id>"): areas {areas}, lists {lists}')

    path = "js/components.js"
    nav = re.search(r"const NAV = \[.*?\n\];", site.text(path), re.S) if path in site.files else None
    if nav is None:
        report.error(path, None, "could not find the NAV list")
    else:
        line = site.text(path).count("\n", 0, nav.start()) + 1
        research = re.search(r"label: 'Research'.*?\] \}\] \}", nav.group(0), re.S)
        got = re.findall(r"""['"]/#([^'"]+)['"]""", research.group(0)) if research else []
        got = [g for g in got if g != "research"]
        for area in areas:
            if area not in got:
                report.error(path, line, f'NAV has no link to the area "{area}" (/#{area})')
        for area in got:
            if area not in areas:
                report.error(path, line, f'NAV links to "/#{area}", which is not an area on the homepage')
        if [g for g in got if g in areas] != [a for a in areas if a in got]:
            report.warn(path, line, "NAV lists the research areas in a different order from the homepage")

    # An area's old address should still arrive at it.
    for stub in sorted(p for p in site.pages if re.fullmatch(r"research/[^/]+/index\.html", p)):
        page = site.pages[stub]
        area = stub.split("/")[1]
        to = next((refresh_url(el) for el in page.find("meta")
                   if el.get("http-equiv").lower() == "refresh"), None)
        if to is None:
            report.error(stub, None, "the research areas live on the homepage; this page should only forward there")
        elif area in areas and to != f"/#{area}":
            report.error(stub, None, f'forwards to "{to}", expected "/#{area}"')


@check("DESIGN.md")
def check_design_tokens(site, report):
    # DESIGN.md states the site's colours and frame sizes as exact values so
    # that a person or an agent can design from it. A copy of a value is only
    # useful while it is true, so the stylesheet is checked against it.
    if "DESIGN.md" not in site.files or "css/style.css" not in site.files:
        return
    doc = site.text("DESIGN.md")
    front = re.match(r"---\n(.*?)\n---\n", doc, re.S)
    if not front:
        report.error("DESIGN.md", 1, "no front matter (the block between --- lines) to read values from")
        return
    css = site.text("css/style.css")

    def variable(name):
        m = re.search(r"^\s*--" + re.escape(name) + r"\s*:\s*([^;]+);", css, re.M)
        return m.group(1).strip() if m else None

    group = None
    for number, line in enumerate(front.group(1).split("\n"), start=2):
        if not line.strip() or line.lstrip().startswith("#"):
            continue
        top = re.match(r"(\w[\w-]*):\s*(.*)$", line)
        if top:
            group = top.group(1) if not top.group(2) else None
            continue
        entry = re.match(r"\s+([\w-]+):\s*\"?([^\"#]*|#[0-9A-Fa-f]+)\"?\s*$", line)
        if not entry or group not in ("colors", "layout", "typography"):
            continue
        key, stated = entry.group(1), entry.group(2).strip()
        name = "font-" + key if group == "typography" else key
        actual = variable(name)
        if actual is None:
            report.error("DESIGN.md", number, f"{group}.{key}: css/style.css has no --{name}")
        elif group == "typography":
            # The stylesheet holds a whole font stack; the named family leads it.
            if not actual.strip("\"' ").lower().startswith(stated.lower()):
                report.error("DESIGN.md", number,
                             f"typography.{key} is {stated}, but --{name} starts {actual.split(',')[0]}")
        elif actual.lower() != stated.lower():
            report.error("DESIGN.md", number,
                         f"{group}.{key} is {stated}, but --{name} is {actual} in css/style.css")


@check("JavaScript syntax")
def check_javascript(site, report):
    node = shutil.which("node")
    if not node:
        report.note("node is not installed: JavaScript syntax not checked")
        return

    def run(path):
        try:
            return path, subprocess.run([node, "--check", os.path.join(ROOT, path)],
                                        capture_output=True, text=True, timeout=30)
        except (OSError, subprocess.TimeoutExpired) as e:
            return path, e

    with ThreadPoolExecutor(8) as pool:
        for path, result in pool.map(run, site.scripts):
            if isinstance(result, Exception):
                report.error(path, None, f"node --check did not run: {result}")
            elif result.returncode:
                at = re.search(r":(\d+)\s*$", result.stderr.split("\n")[0])
                why = re.search(r"^\w*Error.*$", result.stderr, re.M)
                report.error(path, int(at.group(1)) if at else None,
                             why.group(0) if why else "syntax error")


def external_links(site):
    """url -> (path, line) of its first use."""
    links = {}

    def add(url, path, line):
        parts = urlsplit(url)
        if parts.scheme in ("http", "https") and parts.netloc and \
                parts.netloc.lower() not in (HOST, "www." + HOST) and not re.search(r"\s", url):
            links.setdefault(url, (path, line))

    for path, page in site.pages.items():
        for url, line in references(page):
            add(url, path, line)
    for path in data_files(site):
        for _, value in strings(site.json(path, None)):
            if value.startswith("http"):
                add(value, path, site.line_of(path, value))
    return links


def probe(url):
    """None if the link answers, else why not."""
    safe = quote(url.split("#")[0], safe=":/?&=%@,;+()!$'*-._~[]")
    problem = None
    for method in ("HEAD", "GET"):  # some servers refuse HEAD
        request = urllib.request.Request(safe, method=method,
                                         headers={"User-Agent": "site-link-check"})
        try:
            with urllib.request.urlopen(request, timeout=10):
                return None
        except urllib.error.HTTPError as e:
            # Publishers (and LinkedIn, with 999) turn away scripts.
            host = urlsplit(e.url or url).hostname or ""  # after redirects
            if e.code in (403, 429, 999) or \
                    (e.code == 503 and host.endswith(BOT_503_HOSTS)):
                return None
            problem = f"HTTP {e.code}"
        except Exception as e:  # timeouts, DNS, TLS, malformed URLs
            problem = str(getattr(e, "reason", e))
    return problem


def check_external(site, report):
    links = external_links(site)
    with ThreadPoolExecutor(8) as pool:
        for url, problem in zip(links, pool.map(probe, links)):
            if problem:
                path, line = links[url]
                report.warn(path, line, f"{url}: {problem}")


# ---------------------------------------------------------------- run

def main():
    parser = argparse.ArgumentParser(description="Check the site for mistakes.")
    parser.add_argument("--strict", action="store_true", help="treat warnings as errors")
    parser.add_argument("--quiet", action="store_true", help="print only findings and the summary")
    parser.add_argument("--external", action="store_true", help="also request external links (network)")
    args = parser.parse_args()

    checks = CHECKS + ([("external links", check_external)] if args.external else [])
    report = Report()
    site = Site()
    for name, func in checks:
        report.current = name
        try:
            func(site, report)
        except Exception as e:  # unexpected data shapes must fail, not hide later checks
            report.error("scripts/check_site.py", None, f"check crashed: {type(e).__name__}: {e}")

    errors = warnings = 0
    for name, _ in checks:
        found = [f for f in report.findings if f[0] == name]
        if not args.quiet:
            for check_name, note in report.notes:
                if check_name == name:
                    print(f"note: {note}")
            if found:
                print(f"== {name}")
        for _, level, path, line, message in sorted(found, key=lambda f: (f[2], f[3] or 0)):
            level = "ERROR" if args.strict else level
            errors += level == "ERROR"
            warnings += level == "WARN"
            where = f"{path}:{line}" if line else path
            print(f"{level} {where}: {message}")

    print(f"check_site: {errors} errors, {warnings} warnings")
    return 1 if errors else 0


if __name__ == "__main__":
    sys.exit(main())
