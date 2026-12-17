# Hong Lab — Website

The website for the [Hong Lab](https://honglab.bio) at Dartmouth's Geisel School of Medicine, a neurosurgical systems biology group. Live at **[honglab.bio](https://honglab.bio)**.

It is a static site — plain HTML, CSS, and vanilla JavaScript served by GitHub Pages. No framework, no build step, no dependencies.

## Editing content

Most updates do not require touching HTML. The content files are:

- **People** → [`data/people.json`](data/people.json) — lab members, alumni, and collaborators
- **Publications** → [`data/publications.json`](data/publications.json) — papers grouped by year, synced from the PI's NCBI bibliography (see below)
- **Software** → [`data/software.json`](data/software.json) — the lab's code and models

### Add a lab member

1. Drop a headshot into `assets/img/people/`, named `First Last.jpg`. Keep it roughly portrait, about 800px tall and under ~120 KB, with the face large and clear (a head-and-shoulders photo works best). The bio pop-up shows this whole photo.
2. Add two cropped copies, both always `.jpg`:
   - `assets/img/people/sm/First Last.jpg`: 400×500px (4:5), cropped head-and-shoulders with the face in the middle, a little above centre. This is the round portrait on the People page.
   - `assets/img/people/xs/First Last.jpg`: 96×96px, a square around the face. This is the small round face on the homepage.

   If the `sm` copy is missing the page falls back to the full photo (cropped toward the top); if the `xs` copy is missing that face is simply left out of the homepage row.
3. Add an entry to the right section's `people` array in `data/people.json`:

   ```json
   {
     "image": "../assets/img/people/First Last.jpg",
     "name": "First Last",
     "description": "A short bio.",
     "scholar": { "url": "https://scholar.google.com/citations?user=...", "label": "Google Scholar" },
     "linkedin": "https://www.linkedin.com/in/..."
   }
   ```

   `scholar`, `linkedin`, and `description` are all optional. Clicking a portrait opens a bio modal showing whatever is present. Three more optional fields: `"role"` (shown under the name when it differs from the section, e.g. `"MD-PhD Student"`), `"face"` (where the face is in the full photo, as a CSS `object-position` such as `"50% 30%"`, so the bio pop-up frames it), and `"focus"` (the same idea for the round portrait, only needed for a photo that has no `sm` copy yet).

### Add photos to the gallery

1. Export each photo as a JPEG no wider or taller than 1600px and drop it into `assets/img/gallery/`. Save a small copy under the same name in `assets/img/gallery/sm/` (960px wide for a landscape photo, 760px wide for a portrait): the mosaic's tiles and the homepage slideshow load that one, and list both in the image's `srcset` as the existing photos do.
2. In [`gallery/index.html`](gallery/index.html), add a `<figure class="gallery-item tl-entry">` for the event under its year, newest first. An event's photos all go in its `.gallery-media`; the caption is a title (`.gallery-caption`) and one line of detail (`.gallery-meta`). `data-caption` is what the homepage slideshow says.
3. Give each new photo a place in the mosaic. The mosaic is a hand-fitted grid (`.gallery-stream` in `css/style.css`) of even rows, so that no photo is much larger than the rest: currently two rows on seven column tracks, where a landscape photo takes two tracks and a portrait one (two portraits, two landscapes and a portrait across the top; a portrait and three landscapes below). Every photo sits in a named area, so a new photo needs a new area in `grid-template-areas` and a class that puts it there; when a row is full, refit the tracks or add a row. The Timeline view and phones need nothing extra: events hang from a line down the middle as small cards, alternating sides, so several are in view at once. Give an event with two photos the class `gallery-pair` so its card is wide enough to show both side by side, and a photo that is taller than wide the class `tile-portrait` (a pair of two tall photos gets a narrower card on its own). Where a tall photo is cropped to a wide frame (phones, the homepage slideshow), an inline `object-position` on the image says where to look.

The homepage slideshow picks up every gallery photo on its own.

### Publications

**The list is synced from NCBI.** [`scripts/sync_publications.py`](scripts/sync_publications.py) reads Dr. Hong's public [NCBI bibliography](https://www.ncbi.nlm.nih.gov/myncbi/1X7m-hqDefn5Fm/bibliography/public/) and adds any paper that is not yet in `data/publications.json`. So the way to add a paper is to add it to the NCBI bibliography, then run `python3 scripts/sync_publications.py` from the repository's folder and commit the result.

What the sync does and does not do:

- It only adds. Entries already in the file are never rewritten or removed, so hand edits are safe.
- A paper that is still ahead of print is added with `"pending": true` and filled in once it has a volume and pages.
- A preprint is added with `"preprint": true` and labelled as one on the page. When the published paper appears under the same title or DOI, it replaces the preprint entry.
- To keep something in the NCBI bibliography off the site, delete its entry and add its PubMed ID to a top-level `"ignore_pmids": ["12345678"]` list in `data/publications.json`.
- If NCBI changes its page or blocks the request, the script stops without changing anything.

To add something by hand (for example a paper that is not in PubMed), add an item under the matching year's `items` array:

```json
{
  "title": "Paper title",
  "authors": "Smith A, Hong J, Doe B",
  "venue": "Journal Name, 10:1-10",
  "links": [{ "label": "DOI", "url": "https://doi.org/..." }]
}
```

"Hong J" is bolded automatically in the author list.

**First pages.** The homepage lists the four newest papers (journal and year, then the whole title; the count is `data-limit` on `#publications-section` in [`index.html`](index.html)) and shows one first page beside the list: the paper being pointed at or, at rest, the newest that has one. An entry with an `"image"` shows that picture; one without shows a plain sheet with the journal's name. On phones the list stands alone. (The Publications page itself is a plain list, without pages.) To add one, save the top of the paper's first page as a 600×720px JPEG in `assets/img/papers/` and add `"image": "assets/img/papers/<name>.jpg"` to the entry. Only do this for open-access papers whose licence allows reuse (CC BY, CC BY-NC and similar, not "no derivatives"); the ones there now all are.

**Journal marks and links.** On the Publications page a paper's title is the link to the publisher (the first entry in its `"links"`). After the journal's name come its other links, quietly: PubMed (from `"pmid"`) and the free full text in PubMed Central (from `"pmcid"`, if there is one). The sync fills in those fields. At the end of every row is the journal's mark: the same white disc each time, holding the journal's standard abbreviation (the entry's `"abbr"`, e.g. `"J Neurosurg"`; without one the full name is used) or its logo.

**Journal logos.** A journal listed in [`data/journal-logos.json`](data/journal-logos.json) shows its logo in the disc instead of the typeset abbreviation. To add one, save the logo in `assets/logos/journals/` (SVG if possible) and add an entry keyed by the journal's `"abbr"`, with where the file came from, its licence, its `"shape"` (`"wide"` for a wordmark, `"round"` for a compact emblem) and its `"aspect"` (the file's width divided by its height). A wordmark wider than 3.4 to 1 would be too small to read in the disc, so that journal keeps the typeset abbreviation; compact marks work best. Add `"dark": true` for a wordmark drawn in white. Logos rest in grey and show their own colours when the row is pointed at. The logos there now are from Wikimedia Commons (the PLOS logo is by PLOS, CC BY 3.0) or from the journals' own websites. Logos are trademarks of their owners: use them only to show where a paper was published.

**Filter and search.** The Publications page can show all papers or only those with "Hong J" as first or last author, and searches titles, authors, journals and years. Both work from the same file; nothing extra to maintain.

### Add software

Add an object to the `tools` array in `data/software.json`:

```json
{
  "name": "ToolName",
  "tagline": "One line on what it does",
  "description": ["A paragraph on what it is.", "A paragraph on what is in the repository and what it is for."],
  "facts": ["Python and PyTorch", "Code: MIT"],
  "links": [{ "label": "View on GitHub", "icon": "github", "url": "https://github.com/hong-lab-dartmouth/..." }, { "label": "Documentation", "url": "https://..." }],
  "quickstart": ["git clone ...", "python run.py"],
  "citation": "Authors. Title. Journal, year."
}
```

Everything but `name` is optional. Keep the description to a sentence or two. A link with `"icon": "github"` is drawn as the GitHub logo (its label becomes the tooltip); the others are text links; `quickstart` (the commands) and `citation` stay folded under "Quick start" and "How to cite" until someone opens them.

### Edit the research areas

Each research area has a page of its own: `research/<id>/index.html` (`epilepsy-mechanisms`, `computational-neuroscience`, `novel-therapies`, `care-access-ethics`, `surgery-outcomes`), with its name over its drawing, its description, its related papers and links to the other areas. [`research/index.html`](research/index.html) lists the five; the homepage shows them as tiles in two staggered rows, two halves over three thirds ([`index.html`](index.html), `.research-feature`; a list on phones); and the menu's Research sheet lists them (`NAV` in `js/components.js`). To change an area's text, edit its own page. To add or rename an area, update all four places (and the "Other research areas" cards at the foot of each area's page, which use the same `.research-tile` markup). If the number of areas changes, refit the homepage rows (`.research-feature` in `css/style.css`: the first two tiles span half the width, the rest a third). The drawings are ink set straight on the page, their edges fading out; under the pointer the tile takes a faint violet wash. The colours are the `--plate`, `--plate-wash` and `--art-*` variables in `css/style.css`. To use a real image instead of a drawing, put an `<img>` in place of the `<svg>` inside `.research-art`.

**Related papers.** An area's page lists every paper whose entry in `data/publications.json` has `"area"` set to that area's id, newest first. Tag a paper to make it appear; an area with no tagged papers simply shows none.

### Email addresses

Do not write an address as a `mailto:` link or as `name@domain` in a page: address harvesters collect those. Write it as `<a class="email" href="/contact/" data-user="First.Last" data-domain="Dartmouth.edu">First.Last (at) Dartmouth.edu</a>`. The page shows the "(at)" form, and choosing it opens a message to the real address.

### Edit the navigation, header, or footer

These are shared across every page as web components in [`js/components.js`](js/components.js). The `NAV` list at the top holds the menu: each item has its label and page, and the groups of links shown in the sheet that rolls down when the item is pointed at (wide screens with a mouse). An item without `groups` is a plain link with no sheet: Gallery is one, since Mosaic and Timeline are two views of the same page, switched on the page itself. Edit it once and the header, the sheet, the phone menu and the footer all follow.

## Project structure

```
.
├── index.html          # Home (hero; then who we are, a row of research areas, newest papers)
├── 404.html            # Shown for any address that does not exist
├── research/           # /research/ and a page per area (/research/novel-therapies/ …)
├── people/             # /people/
├── publications/       # /publications/
├── software/           # /software/
├── gallery/            # /gallery/
├── contact/            # /contact/  (Leaflet/OpenStreetMap map)
├── css/style.css       # All styles
├── js/
│   ├── components.js   # Shared <site-header> / <site-footer> + nav
│   ├── home.js         # Homepage: team faces, hero scroll effect, photo slideshow
│   ├── people.js       # Renders the team grid + bio modal
│   ├── publications.js # Renders the bibliography (and the homepage's newest papers)
│   ├── software.js     # Renders the software page
│   ├── research.js     # Lists a research area's related papers on its page
│   └── gallery.js      # Gallery/Timeline views, photo viewer
├── data/
│   ├── people.json
│   ├── publications.json
│   ├── journal-logos.json     # Which journals have a logo for their badge
│   └── software.json
├── scripts/
│   └── sync_publications.py   # Adds new papers from the NCBI bibliography
├── assets/             # Images, logos, favicon, and the serif font (assets/fonts/)
├── CNAME               # Custom domain (honglab.bio)
├── robots.txt
└── sitemap.xml
```

Clean URLs come from the folder/`index.html` layout: `/people/` is served by `people/index.html`.

## Fonts

The serif (EB Garamond, SIL Open Font License) is served from `assets/fonts/`. The sans (Satoshi) is linked from each page's `<head>` through Fontshare: its licence does not allow the font files to be kept in a public repository, so do not add them here.

## Running locally

No dependencies. Serve the folder with any static file server that resolves directory `index.html` (so the clean URLs work):

```bash
python3 -m http.server 8799
```

Then open <http://localhost:8799/>. Opening the `.html` files directly over `file://` will not work, because the pages fetch JSON and rely on root-relative paths.

## Deploying

The site deploys automatically from the `main` branch via GitHub Pages.

1. Create a branch, make your change, and open a Pull Request into `main`.
2. After review and merge, GitHub Pages rebuilds (about a minute) and the change is live at honglab.bio.

There is no manual deploy step.

**When you change `css/style.css`, any file in `js/`, or replace a logo/favicon image under the same name,** bump the `?v=` number on its `<link>`/`<script>`/`<img>` references in every page (including the research area pages under `research/`) (and in `js/components.js` for header/footer logos) (e.g. `?v=20261006` → `?v=20261020`). GitHub Pages lets browsers reuse those files for 10 minutes, so without a new number a returning visitor can see the new page with the old styles. The custom domain and HTTPS are already configured in the repository's **Settings → Pages**.
