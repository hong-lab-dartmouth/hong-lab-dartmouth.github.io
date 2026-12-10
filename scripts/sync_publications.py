#!/usr/bin/env python3
"""Sync data/publications.json with the PI's public NCBI "My Bibliography".

Usage (from the repo root):
    python3 scripts/sync_publications.py             # update the file
    python3 scripts/sync_publications.py --dry-run   # report only, write nothing

What it does
  * Reads every page of the public bibliography and collects the PubMed ids
    (plus any manually entered citations that have no PMID).
  * Fetches metadata for those PMIDs from NCBI E-utilities (efetch).
  * Matches bibliography items to existing entries by PMID, then DOI, then
    normalised title. Hand-written entries are never rewritten; a matched
    entry only gains fields it lacks: "pmid", "abbr" (the journal's
    standard abbreviation, shown in the round badge on the Publications
    page) and "pmcid" (a free full text in PubMed Central, if any).
  * Adds missing papers in the same style as the existing ones.
      - Ahead-of-print papers get "pending": true and are refreshed on later
        runs until volume/pages exist.
      - Preprints get "preprint": true. The same preprint on two servers
        becomes one entry with a link to each. When the published paper
        turns up under the same title or DOI, it replaces the preprint
        entry and keeps a "Preprint" link.
  * Never deletes anything; errata and non-PubMed citations are only reported.
  * To keep a bibliography item off the site, list its PMID in a top-level
    "ignore_pmids": ["12345678"] array in data/publications.json.

Standard library only. Exits non-zero (writing nothing) if anything looks wrong.
"""
import argparse
import html
import json
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from pathlib import Path

BIB_URL = "https://www.ncbi.nlm.nih.gov/myncbi/1X7m-hqDefn5Fm/bibliography/public/"
EUTILS = "https://eutils.ncbi.nlm.nih.gov/entrez/eutils/efetch.fcgi"
UA = ("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 "
      "(KHTML, like Gecko) Chrome/124.0 Safari/537.36")
DATA = Path(__file__).resolve().parent.parent / "data" / "publications.json"
SMALL = {"of", "and", "the", "for", "in", "on", "a", "an", "to", "with", "at", "by", "or"}
MONTHS = {m: i for i, m in enumerate(
    ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"], 1)}
SKIP_TYPES = {"Published Erratum", "Retraction of Publication"}


class SyncError(Exception):
    pass


# ---------------------------------------------------------------- networking
def fetch(url, data=None):
    last = None
    for attempt in range(3):
        try:
            req = urllib.request.Request(url, data=data, headers={"User-Agent": UA})
            with urllib.request.urlopen(req, timeout=30) as r:
                return r.read().decode("utf-8", "replace")
        except (urllib.error.URLError, TimeoutError, OSError) as e:
            last = e
            time.sleep(2 * (attempt + 1))
    raise SyncError(f"fetch failed for {url}: {last}")


def get_bibliography():
    """Return (pmids in order, non-PubMed citations as text)."""
    pmids, others, page, total = [], [], 1, 1
    while page <= total:
        if page > 1:
            time.sleep(0.4)
        url = BIB_URL + (f"?page={page}" if page > 1 else "")
        page_html = fetch(url)
        m = re.search(r'class="totalPages">(\d+)<', page_html)
        total = int(m.group(1)) if m else 1
        for block in re.split(r'<div class="citation-wrap">', page_html)[1:]:
            pm = re.search(r'pmid="(\d+)"', block)
            if pm:
                if pm.group(1) not in pmids:
                    pmids.append(pm.group(1))
            else:
                d = re.search(r'<div class="ncbi-docsum">(.*?)</div>', block, re.S)
                text = clean_text(d.group(1)) if d else clean_text(block)
                others.append(text)
        page += 1
    return pmids, others


# ------------------------------------------------------------------ text utils
def clean_text(s):
    s = re.sub(r"<[^>]+>", "", s)
    return re.sub(r"\s+", " ", html.unescape(s)).strip()


def norm_title(s):
    s = html.unescape(re.sub(r"<[^>]+>", "", s or "")).lower()
    return re.sub(r"[\W_]+", "", s)


def norm_doi(s):
    return (s or "").strip().lower()


def doi_of(entry):
    for l in entry.get("links", []):
        m = re.match(r"https?://(?:dx\.)?doi\.org/(.+)", l.get("url", ""), re.I)
        if m:
            return norm_doi(urllib.parse.unquote(m.group(1)))
    return ""


def journal_key(name):
    name = name.lower().replace("&", "and")
    return re.sub(r"[^a-z0-9]+", "", name)


def tidy_journal(name):
    name = re.sub(r"\s*\([^)]*\)", "", name)          # (London, England)
    name = re.sub(r"\s*:\s.*$", "", name)             # " : subtitle"
    name = re.sub(r"\.\s+", ": ", name.strip().rstrip("."))  # "X. Pediatrics"
    words = name.split()
    out = []
    for i, w in enumerate(words):
        if any(c.isupper() for c in w[1:]) or w.isupper():
            out.append(w)                              # IEEE, MRS, E&B
        elif w.lower() in SMALL and i > 0 and not words[i - 1].endswith(":"):
            out.append(w.lower())
        else:
            out.append("-".join(x[:1].upper() + x[1:] for x in w.split("-")))
    return " ".join(out)


def expand_pages(p):
    """'1224-32' -> '1224–1232'; 'e213-9' -> 'e213–e219'; 'e209520' unchanged."""
    p = p.strip()
    m = re.match(r"^([A-Za-z]*)(\d+)(\.[\w.]+)?-([A-Za-z]*)(\d+)(\.[\w.]+)?$", p)
    if not m:
        return p.replace("-", "–")
    pre1, a, suf1, pre2, b, suf2 = m.groups()
    suf1, suf2 = suf1 or "", suf2 or ""
    if len(b) < len(a):
        b = a[: len(a) - len(b)] + b
    if pre1 and not pre2:
        pre2 = pre1
    return f"{pre1}{a}{suf1}–{pre2}{b}{suf2}"


# ------------------------------------------------------------- PubMed records
def inner_text(el):
    return clean_text(ET.tostring(el, encoding="unicode")) if el is not None else ""


def date_tuple(el):
    if el is None:
        return None
    y = el.findtext("Year")
    if not y:
        md = el.findtext("MedlineDate") or ""
        m = re.search(r"(\d{4})", md)
        if not m:
            return None
        mm = re.search(r"\b([A-Za-z]{3})", md[m.end():])
        return (int(m.group(1)), MONTHS.get(mm.group(1).lower(), 1) if mm else 1, 1)
    mo = (el.findtext("Month") or "1").strip()
    mo = int(mo) if mo.isdigit() else MONTHS.get(mo[:3].lower(), 1)
    d = (el.findtext("Day") or "1").strip()
    return (int(y), mo, int(d) if d.isdigit() else 1)


def parse_article(art):
    pmid = art.findtext("MedlineCitation/PMID")
    a = art.find("MedlineCitation/Article")
    ji = a.find("Journal/JournalIssue")
    authors = []
    for au in a.findall("AuthorList/Author"):
        if au.findtext("CollectiveName"):
            authors.append(au.findtext("CollectiveName").strip())
        elif au.findtext("LastName"):
            authors.append(f"{au.findtext('LastName').strip()} {(au.findtext('Initials') or '').strip()}".strip())
    doi = ""
    for e in a.findall("ELocationID"):
        if e.get("EIdType") == "doi":
            doi = e.text.strip()
    if not doi:
        for i in art.findall("PubmedData/ArticleIdList/ArticleId"):
            if i.get("IdType") == "doi":
                doi = i.text.strip()
    title = inner_text(a.find("ArticleTitle")).rstrip(".").strip()
    title = re.sub(r"^\[(.*)\]$", r"\1", title)
    volume = (ji.findtext("Volume") or "").strip()
    issue = (ji.findtext("Issue") or "").strip()
    pages = (a.findtext("Pagination/MedlinePgn") or "").strip()
    if not pages:
        for e in a.findall("ELocationID"):
            if e.get("EIdType") == "pii" and volume:
                pages = e.text.strip() if not doi else ""
    types = {t.text for t in a.findall("PublicationTypeList/PublicationType")}
    preprint = "Preprint" in types
    pd = ji.find("PubDate")
    pubdate = date_tuple(pd)
    has_month = pd is not None and bool(
        pd.findtext("Month") or re.search(r"[A-Za-z]{3}", pd.findtext("MedlineDate") or ""))
    artdate = date_tuple(a.find("ArticleDate"))
    pending = not preprint and not volume and not pages
    # Sort key within a year. Journals that publish continuously often give
    # the issue date as a bare year; the electronic date then says when.
    if pending or pubdate is None:
        key = artdate or pubdate or (0, 0, 0)
    elif not has_month and artdate and artdate[0] == pubdate[0]:
        key = artdate
    else:
        key = pubdate
    return {
        "pmid": pmid, "title": title, "authors": ", ".join(authors), "doi": doi,
        "journal": (a.findtext("Journal/Title") or "").strip(),
        "abbr": (a.findtext("Journal/ISOAbbreviation")
                 or art.findtext("MedlineCitation/MedlineJournalInfo/MedlineTA") or "").strip(),
        "pmcid": next((i.text.strip() for i in art.findall("PubmedData/ArticleIdList/ArticleId")
                       if i.get("IdType") == "pmc" and i.text), ""),
        "issn": (a.findtext("Journal/ISSN") or "").strip(),
        "volume": volume, "issue": issue, "pages": pages, "pending": pending,
        "preprint": preprint, "key": key, "year": str(key[0]), "types": types,
    }


def get_metadata(pmids):
    out = {}
    for i in range(0, len(pmids), 50):
        if i:
            time.sleep(0.4)
        params = urllib.parse.urlencode({
            "db": "pubmed", "id": ",".join(pmids[i:i + 50]), "retmode": "xml",
            "tool": "honglab-site-sync"})
        root = ET.fromstring(fetch(EUTILS, data=params.encode()))
        for art in root.findall("PubmedArticle"):
            rec = parse_article(art)
            out[rec["pmid"]] = rec
    return out


# ------------------------------------------------------------- serialisation
def j(v):
    return json.dumps(v, ensure_ascii=False)


def dump(data):
    ys = []
    for g in data["years"]:
        items = []
        for it in g["items"]:
            f = []
            order = ["title", "authors", "venue", "abbr", "pmid", "pmcid", "also_pmids", "preprint", "pending"]
            for k in order + [k for k in it if k not in order + ["links"]]:
                if k in it:
                    f.append(f'          "{k}": {j(it[k])}')
            links = it.get("links") or []
            ls = ",\n".join(
                f'            {{ "label": {j(l["label"])}, "url": {j(l["url"])} }}' for l in links)
            f.append('          "links": [\n' + ls + '\n          ]')
            items.append("        {\n" + ",\n".join(f) + "\n        }")
        ys.append('    {\n      "year": ' + j(g["year"]) + ',\n      "items": [\n'
                  + ",\n".join(items) + '\n      ]\n    }')
    extra = "".join(f',\n  "{k}": {j(v)}' for k, v in data.items() if k != "years")
    return "{\n  \"years\": [\n" + ",\n".join(ys) + "\n  ]" + extra + "\n}\n"


# -------------------------------------------------------------------- merge
def build_entry(rec, jmap):
    jn = jmap.get(rec["issn"]) or jmap.get(journal_key(tidy_journal(rec["journal"]))) \
        or tidy_journal(rec["journal"])
    venue = jn
    if rec["volume"]:
        venue += ", " + rec["volume"]
        if rec["pages"]:
            venue += ":" + expand_pages(rec["pages"])
        elif rec["issue"]:
            venue += f"({rec['issue']})"
    elif rec["pages"]:
        venue += ", " + expand_pages(rec["pages"])
    url = (f"https://doi.org/{rec['doi']}" if rec["doi"]
           else f"https://pubmed.ncbi.nlm.nih.gov/{rec['pmid']}/")
    e = {"title": rec["title"], "authors": rec["authors"], "venue": venue}
    if rec["abbr"]:
        e["abbr"] = rec["abbr"]
    e["pmid"] = rec["pmid"]
    if rec["pmcid"]:
        e["pmcid"] = rec["pmcid"]
    if rec["preprint"]:
        e["preprint"] = True
    if rec["pending"]:
        e["pending"] = True
    e["links"] = [{"label": "DOI" if rec["doi"] else "PubMed", "url": url}]
    return e


def rec_url(rec):
    return (f"https://doi.org/{rec['doi']}" if rec["doi"]
            else f"https://pubmed.ncbi.nlm.nih.gov/{rec['pmid']}/")


def remove(data, entry, keys):
    for g in data["years"]:
        g["items"] = [i for i in g["items"] if i is not entry]
    data["years"] = [g for g in data["years"] if g["items"]]
    keys.pop(id(entry), None)


def place(data, entry, rec, keys):
    """Insert entry in its year group, newest first."""
    grp = next((g for g in data["years"] if g["year"] == rec["year"]), None)
    if grp is None:
        grp = {"year": rec["year"], "items": []}
        data["years"].append(grp)
        data["years"].sort(key=lambda g: g["year"], reverse=True)
    pos = len(grp["items"])
    for n, it in enumerate(grp["items"]):
        k = keys.get(id(it))
        if k is not None and k < rec["key"]:
            pos = n
            break
    grp["items"].insert(pos, entry)
    keys[id(entry)] = rec["key"]


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--dry-run", action="store_true", help="report only, write nothing")
    args = ap.parse_args()

    raw = DATA.read_text(encoding="utf-8")
    data = json.loads(raw)
    original = json.loads(raw)
    before = sum(len(g["items"]) for g in data["years"])
    ignore = {str(p) for p in data.get("ignore_pmids", [])}

    pmids, others = get_bibliography()
    if not pmids and not others:
        print("ERROR: no citations found (blocked or markup changed); nothing written",
              file=sys.stderr)
        return 1
    print(f"Bibliography: {len(pmids) + len(others)} citations "
          f"({len(pmids)} PubMed, {len(others)} without PMID)")
    meta = get_metadata(pmids)
    no_meta = [p for p in pmids if p not in meta]      # e.g. book chapters: reported, not fatal
    if len(no_meta) > max(3, len(pmids) // 5):
        print(f"ERROR: no metadata for {len(no_meta)} of {len(pmids)} PMIDs; nothing written",
              file=sys.stderr)
        return 1

    entries = [it for g in data["years"] for it in g["items"]]
    by_pmid = {}
    for it in entries:
        for p in ([it["pmid"]] if it.get("pmid") else []) + list(it.get("also_pmids", [])):
            by_pmid[str(p)] = it
    by_doi = {doi_of(it): it for it in entries if doi_of(it)}
    by_title = {norm_title(it["title"]): it for it in entries}
    jmap, keys, matched = {}, {}, set()

    def find(rec):
        return (by_pmid.get(rec["pmid"]) or by_doi.get(norm_doi(rec["doi"]))
                or by_title.get(norm_title(rec["title"])))

    erratum, attach, to_add, refresh, supersede, merge, ignored = [], [], [], [], [], [], []
    extras = set()
    for p in pmids:
        if p in ignore:
            ignored.append(p)
            continue
        rec = meta.get(p)
        if rec is None:
            continue
        ex = find(rec)
        if ex is None:
            (erratum if rec["types"] & SKIP_TYPES else to_add).append(rec)
            continue
        matched.add(id(ex))
        if p == ex.get("pmid"):
            keys[id(ex)] = rec["key"]
            for k in ("abbr", "pmcid"):                 # filled in once, never overwritten
                if rec[k] and not ex.get(k):
                    ex[k] = rec[k]
                    extras.add(id(ex))
            jn = re.sub(r",\s*\d.*$", "", ex["venue"])
            jmap.setdefault(journal_key(jn), jn)
            if rec["issn"]:
                jmap.setdefault(rec["issn"], jn)
            if ex.get("pending"):
                refresh.append((ex, rec))
        elif p in ex.get("also_pmids", []):
            pass                                        # a record already folded into this entry
        elif not ex.get("pmid"):
            attach.append((ex, rec))
            keys[id(ex)] = rec["key"]
        elif ex.get("preprint") and not rec["preprint"]:
            supersede.append((ex, rec))                 # the published paper of a listed preprint
        else:
            merge.append((ex, rec))                     # a second record of the same work

    for ex, rec in attach:
        ex["pmid"] = rec["pmid"]

    for ex, rec in merge:
        ex.setdefault("also_pmids", []).append(rec["pmid"])
        if ex.get("preprint") and rec["preprint"]:
            label = tidy_journal(rec["journal"])
            if all(l["url"] != rec_url(rec) for l in ex["links"]):
                ex["links"].append({"label": label, "url": rec_url(rec)})

    refreshed = []
    for ex, rec in refresh:
        new = build_entry(rec, jmap)
        for k in ex:                                    # hand-added fields (e.g. "image") carry over
            if k not in new and k != "pending":
                new[k] = ex[k]
        if new == ex:
            continue
        remove(data, ex, keys)
        place(data, new, rec, keys)
        refreshed.append(rec)

    superseded = []
    for ex, rec in supersede:
        new = build_entry(rec, jmap)
        new["also_pmids"] = [ex["pmid"]] + list(ex.get("also_pmids", []))
        new["links"].append({"label": "Preprint", "url": ex["links"][0]["url"]})
        remove(data, ex, keys)
        place(data, new, rec, keys)
        superseded.append(rec)

    # New items. Two new records of one work (a preprint on two servers, or a
    # preprint and its paper) become a single entry: the paper if there is
    # one, otherwise the newer preprint.
    groups = {}
    for rec in to_add:
        groups.setdefault(norm_title(rec["title"]), []).append(rec)
    added = []
    for recs in sorted(groups.values(), key=lambda rs: max(r["key"] for r in rs)):  # oldest first
        recs.sort(key=lambda r: (not r["preprint"], r["key"]), reverse=True)
        rec, rest = recs[0], recs[1:]
        if not rec["title"] or not rec["authors"]:
            print(f"ERROR: PMID {rec['pmid']} lacks title/authors; nothing written", file=sys.stderr)
            return 1
        entry = build_entry(rec, jmap)
        if rest:
            entry["also_pmids"] = [r["pmid"] for r in rest]
            for r in rest:
                label = tidy_journal(r["journal"]) if rec["preprint"] else "Preprint"
                entry["links"].append({"label": label, "url": rec_url(r)})
            entry = {k: entry[k] for k in ["title", "authors", "venue", "abbr", "pmid", "pmcid",
                                           "also_pmids", "preprint", "pending", "links"] if k in entry}
        place(data, entry, rec, keys)
        added.append(rec)

    # non-PubMed citations: try to match, else list for manual entry
    manual = []
    for text in others:
        t = norm_title(text)
        d = re.search(r"10\.\d{4,9}/\S+", text)
        hit = (d and norm_doi(d.group(0).rstrip(".")) in by_doi) or any(
            k and k in t for k in by_title)
        if not hit:
            manual.append(text)

    not_in_bib = [it for it in entries if id(it) not in matched]

    # safety checks
    after = sum(len(g["items"]) for g in data["years"])
    out = dump(data)
    if json.loads(out) != data:
        print("ERROR: serialiser lost data; nothing written", file=sys.stderr)
        return 1
    if after < before - len(superseded):
        print("ERROR: entry count would decrease; nothing written", file=sys.stderr)
        return 1
    for g in data["years"]:
        for it in g["items"]:
            if not (it.get("title") and it.get("authors") and it.get("venue")):
                print(f"ERROR: incomplete entry {it}; nothing written", file=sys.stderr)
                return 1

    print(f"Added {len(added)}; pmid attached to {len(attach)}; abbreviation or PMC id added to "
          f"{len(extras)}; pending refreshed {len(refreshed)}; "
          f"preprints replaced by their papers {len(superseded)}; duplicate records folded in {len(merge)}; "
          f"errata skipped {len(erratum)}; ignored {len(ignored)}; needs manual entry "
          f"{len(manual) + len(no_meta)}; in file but not in bibliography {len(not_in_bib)}")
    for r in added:
        print(f"  + [{r['year']}] {r['title']} (PMID {r['pmid']})")
    for r in refreshed:
        print(f"  ~ refreshed PMID {r['pmid']}: {r['title']}")
    for r in superseded:
        print(f"  ~ published version replaces preprint, PMID {r['pmid']}: {r['title']}")
    for r in erratum:
        print(f"  skipped erratum/retraction PMID {r['pmid']}: {r['title']}")
    for t in manual:
        print(f"  NEEDS MANUAL ENTRY: {t}")
    for p in no_meta:
        print(f"  NEEDS MANUAL ENTRY: PMID {p} (no article record, e.g. a book chapter)")
    for it in not_in_bib:
        print(f"  not in bibliography: {it['title']}")

    # Written only when the content changed, so a hand-edit that merely
    # formats the file differently is left alone.
    if data == original:
        print("No changes.")
    elif args.dry_run:
        print("Dry run: file not written.")
    else:
        DATA.write_text(out, encoding="utf-8")
        print(f"Wrote {DATA}")
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except SyncError as e:
        print(f"ERROR: {e}", file=sys.stderr)
        sys.exit(1)
