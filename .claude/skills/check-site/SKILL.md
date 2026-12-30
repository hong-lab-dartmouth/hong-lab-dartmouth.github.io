---
name: check-site
description: Verify a change to the Hong Lab site before calling it done. Runs the static check and the browser check, then looks at the screenshots. Use after any edit to a page, the stylesheet, a script or a data file.
---

# Check the site

1. Static check. Fix every error; read every warning.

   ```bash
   python3 scripts/check_site.py
   ```

2. If `css/style.css` or a file in `js/` changed since the last commit, give them a new address so browsers fetch them again, then repeat step 1.

   ```bash
   git diff --name-only HEAD -- css js | grep -q . && python3 scripts/bump_version.py
   ```

3. Browser check. It serves the folder itself, opens every page at a desktop and a phone width, and fails on script errors, missing files, sideways scrolling (at a dozen widths in between as well), unnamed controls and pages that render empty. It warns about low-contrast text, text under 12px, crowded tap targets on a phone and over-long lines; treat a warning as a question to answer, not something to silence. About two minutes for every page.

   ```bash
   node scripts/browser_check.mjs                 # every page
   node scripts/browser_check.mjs --only /people/ # one page
   ```

4. Look. For each page you changed, open both screenshots in `.screenshots/` (`<page>-desktop-full.jpg`, `<page>-phone-full.jpg`) and compare what you see with DESIGN.md. Things the checks cannot tell you:

   - Does the change look like it belongs next to what is around it (edges aligned, same spacing, same type sizes)?
   - Is anything cramped, orphaned or wrapped badly at phone width?
   - Is the footer below the first screen?
   - Are faces centred in their crops?

   The screenshots are for looking at. They are not identical from run to run (the homepage slideshow moves, images decode at slightly different moments), so do not compare them byte for byte.

5. Report the two summary lines, the pages you looked at, and anything you did not check. Do not say "done" on the strength of step 1 alone when the change is visible.

A change to the header, menu or footer (`js/components.js`) affects every page: check all of them, and hover the menu in a real browser if its behaviour changed, since the screenshots do not show hover.
