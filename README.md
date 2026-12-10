# Hong Lab — Website

The website for the [Hong Lab](https://honglab.bio) at Dartmouth's Geisel School of Medicine, a neurosurgical systems biology group. Live at **[honglab.bio](https://honglab.bio)**.

It is a static site — plain HTML, CSS, and vanilla JavaScript served by GitHub Pages. No framework, no build step, no dependencies.

## Editing content

Most updates do not require touching HTML. The two content files are:

- **People** → [`data/people.json`](data/people.json) — lab members, alumni, and collaborators
- **Publications** → [`data/publications.json`](data/publications.json) — papers grouped by year

### Add a lab member

1. Drop a headshot into `assets/img/people/`, named `First Last.jpg`. Keep it roughly portrait, about 800px tall and under ~120 KB (the cards crop to a 3:4 frame).
2. Add an entry to the right section's `people` array in `data/people.json`:

   ```json
   {
     "image": "../assets/img/people/First Last.jpg",
     "name": "First Last",
     "description": "A short bio.",
     "scholar": { "url": "https://scholar.google.com/citations?user=...", "label": "Google Scholar" },
     "linkedin": "https://www.linkedin.com/in/..."
   }
   ```

   `scholar`, `linkedin`, and `description` are all optional. Clicking a photo opens a bio modal showing whatever is present.

### Add photos to the gallery

1. Export each photo as a JPEG no wider or taller than 1600px and drop it into `assets/img/gallery/`.
2. In [`gallery/index.html`](gallery/index.html), add a `<figure class="gallery-item tl-entry">` for the event under its year, newest first. An event's photos all go in its `.gallery-media`; the caption is a title (`.gallery-caption`) and one line of detail (`.gallery-meta`). `data-caption` is what the homepage slideshow says.
3. Give each new photo a place in the mosaic. The mosaic is a hand-fitted grid (`.gallery-stream` in `css/style.css`): every photo sits in a named area sized to its shape (4:3 or 3:4), so a new photo needs a new area in `grid-template-areas` and a class that puts it there. The Timeline view and phones need nothing extra.

The homepage slideshow picks up every gallery photo on its own.

### Add a publication

Add an item under the matching year's `items` array in `data/publications.json`:

```json
{
  "title": "Paper title",
  "authors": "Smith A, Hong J, Doe B",
  "venue": "Journal Name, 10:1-10",
  "links": [{ "label": "DOI", "url": "https://doi.org/..." }]
}
```

"Hong J" is bolded automatically in the author list.

### Edit the navigation, header, or footer

These are shared across every page as web components in [`js/components.js`](js/components.js) — edit the `NAV` array or the footer markup once and it updates everywhere.

## Project structure

```
.
├── index.html          # Home (hero, statement, research areas, newest papers, join)
├── people/             # /people/
├── publications/       # /publications/
├── gallery/            # /gallery/
├── contact/            # /contact/  (Leaflet/OpenStreetMap map)
├── css/style.css       # All styles
├── js/
│   ├── components.js   # Shared <site-header> / <site-footer> + nav
│   ├── home.js         # Homepage: hero scroll effect, photo slideshow
│   ├── people.js       # Renders the team grid + bio modal
│   ├── publications.js # Renders the bibliography (and the homepage's newest three)
│   └── gallery.js      # Gallery/Timeline views, photo viewer
├── data/
│   ├── people.json
│   └── publications.json
├── assets/             # Images, logos, favicon
├── CNAME               # Custom domain (honglab.bio)
├── robots.txt
└── sitemap.xml
```

Clean URLs come from the folder/`index.html` layout: `/people/` is served by `people/index.html`.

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

**When you change `css/style.css`, any file in `js/`, or replace a logo/favicon image under the same name,** bump the `?v=` number on its `<link>`/`<script>`/`<img>` references in every page (and in `js/components.js` for header/footer logos) (e.g. `?v=20261006` → `?v=20261020`). GitHub Pages lets browsers reuse those files for 10 minutes, so without a new number a returning visitor can see the new page with the old styles. The custom domain and HTTPS are already configured in the repository's **Settings → Pages**.
