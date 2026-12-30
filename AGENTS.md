# Working on this site with a coding agent

The Hong Lab website (honglab.bio): plain HTML, CSS and vanilla JavaScript on GitHub Pages. No framework, no build step, no dependencies. Keep it that way.

Two other files do most of the explaining, so this one stays short:

- [README.md](README.md) is the manual for content: adding a person, photos, papers, software, a research area. Read the section for the thing you are changing before you change it.
- [DESIGN.md](DESIGN.md) is the look and the reasons for it. Read it before any visual change.

## Commands

| What | Command |
| --- | --- |
| Preview | `python3 -m http.server 8799`, then http://localhost:8799/ |
| Check (static, about a second) | `python3 scripts/check_site.py` |
| Check in a real browser, with screenshots | `node scripts/browser_check.mjs` (add `--only /people/` for one page) |
| After editing `css/style.css` or anything in `js/` | `python3 scripts/bump_version.py` |
| Pull new papers from the NCBI bibliography | `python3 scripts/sync_publications.py` |

## Done means

1. `python3 scripts/check_site.py` reports 0 errors.
2. `node scripts/browser_check.mjs` reports 0 errors for the pages you touched.
3. For anything visible, you opened the screenshots in `.screenshots/` (desktop and phone) and looked at them. Reasoning about CSS is not looking.
4. Your report gives the commands you ran and their summary lines, and says plainly what you did not check.

If a check is wrong, fix the check in the same change and say so. Do not work around it.

## Easy to get wrong

- People, publications and software are drawn in the browser from `data/*.json`. Edit the JSON, not the page.
- The header, menu and footer live once, in `js/components.js`.
- The research areas are sections of the homepage (`<article class="area-band">` in `index.html`), and the section's `id` is the area's id. The same ids are used by `NAV` in `js/components.js`, by the `"area"` tags in `data/publications.json` and by the forwarding pages under `research/`. The check compares them.
- Browsers keep the stylesheet and scripts for ten minutes. A change to them needs a new `?v=` on every page, which `bump_version.py` does.
- Email addresses are never written as `mailto:` or `name@domain`. README, "Email addresses", has the form to use.
- A person's photo needs two cropped copies (`sm/`, `xs/`), each centred on the face. Open the crops and look before committing them.
- Paper first pages and journal logos have licence rules. README, "Publications", has them.
- The Satoshi font files must not be added to this repository (licence). EB Garamond is already here.
- The publications sync only adds entries; hand edits to existing ones are safe and stay.

## Boundaries

- The repository is public and so is its history. No personal email addresses, no patient information, no unpublished results, nothing from the lab's private notes.
- Do not invent content. Bios, news, openings, funding, alumni destinations and descriptions of the research come from the lab. If something is missing, ask for it and leave the section out until it arrives.
- Do not generate illustrations, icons or stock imagery to fill a space. DESIGN.md says what to do instead.
- Work on a branch and open a pull request. Do not push to `main` or merge unless the person you are working with says to in that conversation; an earlier go-ahead does not carry over.
- Leave `CNAME` and the Pages settings alone.

## Working on the design

- Before building something new, look at how two or three well-made lab sites handle it and at how this site already does. Borrow the idea, not the layout.
- When a part of a design is criticised, find out which part (colour, arrangement, content) and change that. Do not rebuild what was not criticised.
- When asked whether an idea is good, answer with evidence first. When asked to build it, build it in its best form before arguing for something else.
- When a feel is described by pointing at another site, measure that site (timings, sizes, behaviour) instead of interpreting the adjective.
