---
name: Hong Lab
description: A neurosurgical research lab's site. Calm, near-monochrome, led by real images.
# Each colour is the CSS variable of the same name in css/style.css
# (bg is --bg). scripts/check_site.py fails if the two disagree, so change
# them together.
colors:
  bg: "#F5F3EF"
  text: "#1E1428"
  text-soft: "#3A3042"
  muted: "#5C5366"
  ink: "#1C0F2E"
  hero-ink: "#120624"
  violet: "#5B3FA8"
  accent-bright: "#3E8E88"
  frame-line: "#C9C4BC"
typography:
  serif: EB Garamond
  sans: Satoshi
layout:
  content-max: 70rem
  gutter: 2.75rem
  header-h: 4.5rem
---

# Design

The values above are exact. The rest of this file is the reasoning, so that a new page or component can be designed to belong here without anyone having to say so again. Sizes, timings and breakpoints not listed above are in `css/style.css`; read how a neighbouring component does it and match it.

## Overview

The site should read as the work of a serious lab that is also a good place to be: quiet, confident, quick to take in. The opening image is one of the lab's own micrographs, and it carries nearly all of the colour on the site. Every page closes on the other end of the same nerve in dimmer light: its colours kept, at about 60% of their brightness, so that it does not compete. Everything under it is warm paper, plum ink and space.

A visitor is usually a prospective student, a collaborator or a reviewer. They want to know what the lab studies, who is in it, what it has published and how to get in touch, in that order, without reading paragraphs to find out.

## Colors

- The page is warm off-white (`bg`) and the text plum-black (`text`). Greys are tinted toward the plum of the micrograph, never neutral grey.
- `violet` is for interaction only: links, the selected filter, focus rings, the faint wash under the pointer.
- `accent-bright` (teal) marks a functional cue and nothing else: a footer link under the pointer, a focus ring on the banner or the footer, the lab's pin on the map. It does not appear inside drawings or as decoration.
- Colour beyond these arrives with real material: a photograph, a micrograph, a journal's logo. Logos rest in grey and take their own colours when their row is pointed at.
- Large areas of saturated colour break the flow of the page. A block that needs to stand apart does it with space or a slightly different surface, not a coloured panel.
- Body text meets WCAG AA contrast (4.5:1) against its background. Check any new text colour.

## Typography

- Headings, names and the lab's statement are EB Garamond; body text, labels and controls are Satoshi. Two families, no third.
- Headings are light or regular weight, never bold, and sit close to what they introduce.
- No eyebrow labels: no small uppercase, letter-spaced line above a heading. The heading is the label.
- No line of counts or metadata under a page title.
- Items in a row of text are separated by commas or space, not by a middle dot.

## Layout

- Every band of every page shares the same left and right edges. Three things run the full width of the window instead: the homepage's opening image, its strip of papers' first pages, and the footer.
- Pages are compact. An inner page is one or two screens. Prefer a tighter arrangement, a filter or a folded detail to a longer page.
- The homepage is the exception, on purpose: the research areas are written out in full there, one after another, because reading them by scrolling beats clicking away to a page each and back. It is about six screens, and then the footer. Each area is a name, one paragraph and a drawing, and the two sides swap from one area to the next so the run does not read as a list. Its papers follow in small type across the whole frame, one line each (year, title, journal), and then plenty of room before the next area: much more between areas than within one.
- A picture sits close to the words it belongs to, level with them, with no empty column between.
- What is obvious is not labelled: there is no heading over the first pages or over the research areas. (Screen readers get one, as an `aria-label`.)
- The way on from a band is a plain link in the middle under it, where the pointer already is, not off in a corner. No pill, box or outline goes around it: space sets it apart. (A link that belongs to one element stays with it, like the one in the slideshow's own bar or the two under Dr. Hong's details.) Its words are as few as will do: "All photos", not "See all photos".
- A short page still fills the first screen, so the footer always needs a scroll to reach.
- The footer is tall and nearly empty on purpose: the picture, then the lab's name, the links and the partner marks on the middle line. Its presence comes from the image and the space, so do not fill it with columns.
- Sections are separated by space and by their headings. Hairline rules between sections make the page rigid; use them sparingly, inside a component, if at all.
- Tiles in a set are near the same size. In the gallery no photograph dominates the others.
- The header stays visible while scrolling. Its menu sheet opens directly under the item being pointed at.

## Imagery

- Real material first: photographs of the lab, micrographs, the first page of a paper, a journal's own logo.
- Do not generate illustrations, icons, patterns or stock-style pictures to fill a space. The five ink drawings beside the research areas are the site's only drawn art; they are neutral ink on the page and should give way to real images of the work when the lab supplies them.
- Where there is no real image, use type and space.
- Portraits are cropped around the face. On the People page they are round; the pop-up shows the whole photograph.
- Every photograph of a person is there with that person's knowledge. Photographs of the work never show patients or anything that could identify one.

## Motion

- Scrolling is the browser's own. Nothing smooths, snaps or takes over the wheel.
- A thing that can be clicked responds to the pointer with one small change, in about a fifth of a second. No stacked effects.
- Cursors are the browser's defaults: the hand on links, the arrow on buttons.
- Sections do not animate into view as the page scrolls.
- The strip of first pages drifts slowly to the left by itself, like a display. It runs from the newest paper to the oldest and then glides back; it never loops, so that the order of the papers stays clear. By the lab's choice it has no pause. It holds still for a page with keyboard focus.
- Everything moving respects `prefers-reduced-motion`.

## Voice and content

- Short. One or two sentences where a paragraph was the first instinct, with detail folded away for the reader who wants it (as "Quick start" and "How to cite" are on the Software page).
- Plain, specific words about the science. No slogans.
- A section with one or two items in it looks unfinished. Leave it out until there is enough to fill it; a News section with a single entry is worse than no News section.
- Nothing is invented. Every fact on the site comes from the lab or from a public record such as PubMed.

## Do's and don'ts

Do

- Look at the page in a browser at desktop and phone widths before calling a visual change done.
- Reuse the existing variables and the nearest existing component.
- Give every clickable thing a visible focus state and an accessible name.
- Set `width` and `height` on images so the page does not jump while it loads.

Don't

- Add a framework, a bundler, a dependency or a third font.
- Add eyebrow labels, middle-dot separators, external-link arrows, coloured panels, drawn icons or decorative dividers.
- Copy another lab's layout. Other sites are a source of ideas, and what ships here should be recognisably this site.
- Replace a whole design to answer a criticism of one part of it.
