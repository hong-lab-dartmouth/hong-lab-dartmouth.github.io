---
name: add-person
description: Add, update or move a lab member on the Hong Lab site (a new student, a new photo, someone becoming an alumnus). Covers the three photo files, the people.json entry and the checks.
---

# Add or update a lab member

README, "Add a lab member", is the reference for file names, sizes and fields. This is the order to work in and what to verify.

1. Ask for what you do not have: the name as the person writes it, their section (PhD, medical, undergraduate), a photo, and optionally a one or two sentence bio and links. Do not write a bio yourself and do not take a photo from the web.

2. Photo, three files, all `.jpg`, named `First Last.jpg`:

   - `assets/img/people/First Last.jpg`: the original, about 800 px tall, under about 120 KB.
   - `assets/img/people/sm/First Last.jpg`: 400x500, head and shoulders, face in the middle and a little above centre.
   - `assets/img/people/xs/First Last.jpg`: 96x96, a square around the face.

   Look at the original first and find the face; a crop taken from the centre of the frame is often wrong. On a Mac, `sips` can do it:

   ```bash
   # crop H W starting at offset Y X (from the top left), then scale to the target size
   sips -s format jpeg -c <H> <W> --cropOffset <Y> <X> "in.jpg" --out "sm.jpg" && sips -z 500 400 "sm.jpg"
   sips -s format jpeg -c <S> <S> --cropOffset <Y> <X> "in.jpg" --out "xs.jpg" && sips -z 96 96 "xs.jpg"
   ```

   Open both crops and look at them. The face should fill the round frame and be centred. Redo the crop if it is not.

3. Add the entry to the right section in `data/people.json`, in the same order as the people already there. Set `"face"` (a CSS `object-position` such as `"50% 30%"`) so the pop-up frames the face in the full photo.

4. Someone leaving: move them to Alumni (name and a short note such as their next position, if the lab has given one). Leave their photo files in place only if another page still uses them.

5. Verify.

   ```bash
   python3 scripts/check_site.py
   node scripts/browser_check.mjs --only /people/ --only /
   ```

   Then look at `.screenshots/people-desktop-full.jpg`, `.screenshots/people-phone-full.jpg` and `.screenshots/home-desktop.jpg`: the new portrait is there, the face is centred, the name does not wrap awkwardly, and the homepage face row still fits on one line.
