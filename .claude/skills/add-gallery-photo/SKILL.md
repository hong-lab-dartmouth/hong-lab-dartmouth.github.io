---
name: add-gallery-photo
description: Add photos of a lab event to the Hong Lab site's gallery (and so to the homepage slideshow). Covers the two image sizes, the entry in gallery/index.html, the mosaic grid and the checks.
---

# Add photos to the gallery

README, "Add photos to the gallery", is the reference for sizes, markup and class names. The part that goes wrong is the mosaic, which is a hand-fitted grid, so work in this order.

1. Ask for the event's name, month and year, and which photos to use. Everyone in a photo should be fine with it being public. Never use a photo that shows a patient, a screen with patient information, or a badge that can be read.

2. Images: a full copy (longest side at most 1600 px) in `assets/img/gallery/` and a small copy under the same name in `assets/img/gallery/sm/` (960 px wide for landscape, 760 px for portrait). Strip location data: `sips` keeps EXIF, so export without it or remove it.

3. Add the event's `<figure>` to `gallery/index.html` under its year, newest first, copying the markup of an existing event with the same number of photos. Write real `alt` text (who and what is visible), `width` and `height`, both sizes in `srcset`, and the `data-caption` the homepage slideshow will show.

4. Place each new photo in the mosaic (`.gallery-stream` in `css/style.css`): a new named area in `grid-template-areas` and a class that puts the photo there. Landscape photos take two column tracks and portraits one. Keep the rows even: no photo should be much larger than the rest. If a row is full, refit the tracks or add a row.

5. The stylesheet changed, so:

   ```bash
   python3 scripts/bump_version.py
   python3 scripts/check_site.py
   node scripts/browser_check.mjs --only /gallery/ --only /
   ```

6. Look at `.screenshots/gallery-desktop-full.jpg` and `.screenshots/gallery-phone-full.jpg`: no gaps or stretched tiles in the mosaic, faces not cropped off, the tiles roughly equal in weight. The Timeline view is not in the screenshots; open http://localhost:8799/gallery/ (after `python3 -m http.server 8799`), switch to Timeline and check the new event there too.
