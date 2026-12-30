/* =========================
   The lab's faces
   Small portraits from data/people.json above "The team", at the foot of
   the page: the PI, then everyone in the order of the People page.
========================= */

document.addEventListener('DOMContentLoaded', async () => {
    const row = document.getElementById('home-faces');
    if (!row) return;
    try {
        const res = await fetch('/data/people.json');
        if (!res.ok) return;
        const data = await res.json();
        const order = ['PhD Students', 'Medical Students', 'Undergraduate Students'];
        const sections = (data.sections || []).filter((s) => !/alumni/i.test(s.title))
            .sort((a, b) => (order.indexOf(a.title) + 1 || 99) - (order.indexOf(b.title) + 1 || 99));
        const people = [data.labDirector, ...sections.flatMap((s) => s.people || [])]
            .filter((p) => p && p.image && !/placeholder/.test(p.image));
        people.forEach((p) => {
            const img = new Image(80, 80);
            img.alt = '';
            img.decoding = 'async';
            img.src = p.image.replace(/^\.\.\//, '/').replace(/\/people\/([^/]+)\.\w+$/, '/people/xs/$1.jpg');
            img.addEventListener('error', () => img.remove());
            row.appendChild(img);
        });
    } catch (e) { /* the links beside the row still work */ }
});

/* =========================
   Hero scroll transition
   Over the first screen of scrolling, the full-bleed nerve image eases
   into a slightly inset panel with rounded corners (insets keep its
   aspect ratio) and zooms in gently. Transform and clip-path only, so
   it runs at the display's frame rate; skipped under reduced motion.
========================= */

document.addEventListener('DOMContentLoaded', () => {
    const box = document.querySelector('.hero-image-box');
    const img = box && box.querySelector('.hero-media img');
    if (!box || !img) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    let ticking = false;
    const update = () => {
        ticking = false;
        const W = box.offsetWidth, H = box.offsetHeight;
        const p = Math.min(1, Math.max(0, window.scrollY / (H * 0.85)));
        const e = 1 - Math.pow(1 - p, 3);                       // ease-out
        const root = getComputedStyle(document.documentElement);
        const rem = parseFloat(root.fontSize) || 16;
        // Never drawn in past the page frame's edge, so the header's logo and
        // menu button (which sit on that edge) stay inside the panel.
        const frameEdge = Math.max(parseFloat(root.getPropertyValue('--gutter')) * rem,
                                   (W - parseFloat(root.getPropertyValue('--content-max')) * rem) / 2);
        const side = e * Math.max(0, Math.min(3.5 * rem, W * 0.05, frameEdge - 0.5 * rem));
        const vert = side * (H / W);
        box.style.clipPath = `inset(${vert.toFixed(1)}px ${side.toFixed(1)}px round ${(e * rem).toFixed(1)}px)`;
        // The header's frosted bar keeps to the same sides as the panel beneath it.
        document.documentElement.style.setProperty('--hero-inset', `${side.toFixed(1)}px`);
        // The photo credit and scroll cue ride up with the panel's bottom edge.
        box.style.setProperty('--hero-inset-y', `${vert.toFixed(1)}px`);
        img.style.transform = `scale(${(1 + 0.07 * e).toFixed(4)})`;
    };
    const onScroll = () => { if (!ticking) { ticking = true; requestAnimationFrame(update); } };
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    update();
});

/* =========================
   The papers
   data/publications.json, fetched once for the two parts of this page that
   show papers: the strip of first pages and the lists under the research
   areas. Both are in the order of the file, newest first.
========================= */

const papersBy = fetch('/data/publications.json', { cache: 'no-store' })
    .then((res) => res.json())
    .then((data) => (wanted) => data.years.flatMap((group) => group.items
        .filter((pub) => pub.links && pub.links[0] && wanted(pub))
        .map((pub) => ({
            href: pub.links[0].url,
            title: pub.title,
            journal: pub.venue.replace(/,\s*\d.*$/, ''),       // without the volume and pages
            year: group.year,
            image: pub.image,
        }))))
    .catch(() => () => []);

/* =========================
   First pages
   The first page of every paper that has one ("image" in
   data/publications.json) on a strip the full width of the window, in
   order: the newest at the left, the oldest at the right. It drifts
   slowly to the left on its own. It has two ends rather than running
   round in a loop, so that an old paper never stands beside a new one:
   at the last page it waits a moment, glides back to the newest and sets
   off again. It can be moved by hand between the two ends (drag, swipe,
   sideways scroll). It has no pause; it holds still only while a page has
   keyboard focus, which it would otherwise carry out of view, and under
   prefers-reduced-motion. Each page is a link to its paper.
========================= */

document.addEventListener('DOMContentLoaded', async () => {
    const strip = document.getElementById('paper-strip');
    if (!strip) return;

    const papers = (await papersBy)((pub) => pub.image);
    if (!papers.length) { strip.hidden = true; return; }    // the button below still leads to them all

    const track = document.createElement('ul');
    track.className = 'paper-track';
    track.innerHTML = papers.map((paper) => `
        <li><a href="${paper.href}" target="_blank" rel="noopener noreferrer" draggable="false">
            <img src="/${paper.image}" alt="${paper.title.replace(/<[^>]*>/g, '').replace(/"/g, '&quot;')}" width="560" height="725" loading="lazy" decoding="async" draggable="false">
            <span class="paper-journal"><span>${paper.journal}</span>, ${paper.year}</span>
        </a></li>`).join('');
    strip.append(track);

    const SPEED = 26;         // pixels a second: a page takes about ten seconds to pass its own width
    const EASE = 0.4;         // seconds to take up, or lose, most of a change in speed
    const WAIT = 3;           // seconds at the oldest page before going back to the newest
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let x = 0, v = 0;         // where the strip is, and how fast it is going (leftward is negative)
    let end = 0;              // where it is when the oldest page is in full view; the newest is at 0
    let glide = null;         // a smooth move under way: back to the newest, or to a page with focus
    let grip = null;          // the finger or mouse button that has hold of it
    let focused = false, seen = false, dragged = false;
    let waited = 0, frame = 0, last = 0;

    const within = (place) => Math.max(end, Math.min(0, place));
    const drifting = () => !still && seen && !focused && end < 0;
    const show = () => { track.style.transform = `translate3d(${x.toFixed(2)}px, 0, 0)`; };

    const tick = (now) => {
        const dt = Math.min(0.05, (now - last) / 1000);
        last = now;
        if (glide) {
            const t = Math.min(1, (now - glide.began) / glide.time);
            x = glide.from + (glide.to - glide.from) * (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
            if (t === 1) glide = null;
        } else if (!grip) {
            v += ((drifting() ? -SPEED : 0) - v) * (1 - Math.exp(-dt / EASE));
            x = within(x + v * dt);
            waited = x === end && drifting() ? waited + dt : 0;
            if (waited > WAIT) glideTo(0, 1200 - end * 0.5);
        }
        const going = glide || grip || drifting() || Math.abs(v) > 1;
        if (!going) { v = 0; x = Math.round(x); }           // at rest on a whole pixel, so the pages are sharp
        show();
        frame = going ? requestAnimationFrame(tick) : 0;
    };
    const wake = () => {
        if (!frame) { last = performance.now(); frame = requestAnimationFrame(tick); }
    };
    function glideTo(place, time) {
        glide = { from: x, to: within(place), began: performance.now(), time: still ? 1 : time };
        v = 0;
        waited = 0;
        wake();
    }

    const fit = () => {
        end = Math.min(0, strip.clientWidth - track.offsetWidth);
        x = within(x);
        show();
    };
    fit();
    window.addEventListener('resize', fit);

    // By hand: drag or swipe it (it keeps some of the push when let go), or
    // scroll sideways over it. A drag does not count as a click on a page.
    strip.addEventListener('pointerdown', (e) => {
        dragged = false;
        if (e.button) return;
        grip = { id: e.pointerId, from: e.clientX, at: e.clientX, time: e.timeStamp };
        glide = null;
        v = 0;
        wake();
    });
    strip.addEventListener('pointermove', (e) => {
        if (!grip || e.pointerId !== grip.id) return;
        if (!dragged) {
            if (Math.abs(e.clientX - grip.from) < 6) return;
            dragged = true;
            grip.at = e.clientX;
            strip.setPointerCapture(e.pointerId);
        }
        const step = e.clientX - grip.at;
        const dt = Math.max(1, e.timeStamp - grip.time) / 1000;
        x = within(x + step);
        v = 0.6 * v + 0.4 * Math.max(-2400, Math.min(2400, step / dt));
        grip.at = e.clientX;
        grip.time = e.timeStamp;
    });
    const release = (e) => {
        if (!grip || e.pointerId !== grip.id) return;
        if (e.timeStamp - grip.time > 80) v = 0;            // held still before letting go
        grip = null;
        wake();
    };
    window.addEventListener('pointerup', release);          // wherever it is let go
    window.addEventListener('pointercancel', release);
    strip.addEventListener('click', (e) => {
        if (dragged && e.detail) { e.preventDefault(); e.stopPropagation(); }    // detail is 0 for the Enter key
    }, true);
    strip.addEventListener('wheel', (e) => {
        if (Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return;    // an ordinary scroll down the page
        e.preventDefault();
        glide = null;
        x = within(x - e.deltaX);
        waited = 0;
        wake();
    }, { passive: false });

    // By keyboard: a page that takes focus is brought into full view.
    track.addEventListener('focusin', (e) => {
        if (!e.target.matches(':focus-visible')) return;
        focused = true;
        const page = e.target.closest('li');
        const edge = parseFloat(getComputedStyle(track).paddingLeft);
        const left = page.offsetLeft - track.offsetLeft + (glide ? glide.to : x);
        if (left < edge || left + page.offsetWidth > strip.clientWidth - edge) {
            glideTo(edge - (page.offsetLeft - track.offsetLeft), 350);
        }
    });
    track.addEventListener('focusout', () => { focused = false; wake(); });
    // A browser may scroll the strip itself to reach a page with focus; undo that.
    strip.addEventListener('scroll', () => { strip.scrollLeft = 0; });

    // Out of sight, it rests. Once it has been seen, the pages still to come
    // are fetched too, so that none arrives blank.
    new IntersectionObserver(([entry]) => {
        seen = entry.isIntersecting;
        if (seen) track.querySelectorAll('img').forEach((img) => { img.loading = 'eager'; });
        wake();
    }).observe(strip);
});

/* =========================
   Papers under the research areas
   Each area lists the papers tagged with it ("area" in
   data/publications.json), one to a line. An area with none shows nothing.
========================= */

document.addEventListener('DOMContentLoaded', async () => {
    const lists = Array.from(document.querySelectorAll('.area-papers'));
    if (!lists.length) return;

    // A visitor sent to one area (/#novel-therapies) is put there before the
    // lists exist. Filling the ones above it pushes that area down the page,
    // so it is brought back to the top, unless they have already moved on.
    let moved = false;
    const leave = () => { moved = true; };
    const signs = ['wheel', 'touchstart', 'keydown', 'mousedown'];
    signs.forEach((type) => window.addEventListener(type, leave, { passive: true, once: true }));

    const papers = await papersBy;
    lists.forEach((list) => {
        const own = papers((pub) => [].concat(pub.area || []).includes(list.dataset.area));
        list.innerHTML = own.map((paper) => `
            <li><a href="${paper.href}" target="_blank" rel="noopener noreferrer">
                <span class="area-paper-year">${paper.year}</span>
                <span class="area-paper-title">${paper.title}</span>
                <span class="area-paper-journal">${paper.journal}</span>
            </a></li>`).join('');
        list.hidden = !own.length;
    });

    const target = location.hash.length > 1 && document.getElementById(decodeURIComponent(location.hash.slice(1)));
    if (target && !moved && target.closest('.home-research')) target.scrollIntoView();
    signs.forEach((type) => window.removeEventListener(type, leave));
});

/* =========================
   Life in the lab
   The photos come from the Gallery page itself, so a photo added
   there joins the slideshow automatically. The first photo is in the
   page markup, so something shows even if this never runs. Pauses
   while pointed at or focused; never auto-advances under
   prefers-reduced-motion.
========================= */

document.addEventListener('DOMContentLoaded', async () => {
    const figure = document.querySelector('.lab-life');
    if (!figure) return;

    const frame = figure.querySelector('.lab-life-frame');
    const caption = figure.querySelector('.lab-life-caption');
    const galleryUrl = new URL('/gallery/', location.href);
    // The slideshow shows the gallery's small copies (assets/img/gallery/sm/).
    const small = (url) => url.replace('/img/gallery/', '/img/gallery/sm/');

    let photos;
    try {
        const html = await (await fetch(galleryUrl)).text();
        const doc = new DOMParser().parseFromString(html, 'text/html');
        // Every photo, including each one of a multi-photo event, under its event's caption.
        photos = Array.from(doc.querySelectorAll('.gallery-item')).flatMap((item) => {
            const cap = item.querySelector('.gallery-caption') || item.querySelector('figcaption');
            const text = item.dataset.caption || (cap ? cap.textContent.trim() : '');
            return Array.from(item.querySelectorAll('img')).map((img) => ({
                src: small(new URL(img.getAttribute('src'), galleryUrl).href),
                alt: img.getAttribute('alt') || '',
                caption: text || img.getAttribute('alt') || '',
                focus: (img.style && img.style.objectPosition) || '',   // where a cropped frame should look
            }));
        });
    } catch (e) {
        return; // keep the single photo already on the page
    }
    if (photos.length < 2) return;

    // Start from the photo already on the page, so nothing swaps as this loads.
    const builtIn = frame.querySelector('img');
    const first = builtIn ? photos.findIndex((p) => p.src === builtIn.src) : -1;
    if (first > 0) photos = photos.slice(first).concat(photos.slice(0, first));

    caption.textContent = photos[0].caption;
    const slides = photos.map((p, i) => {
        const reuse = i === 0 && first >= 0;
        const img = reuse ? builtIn : document.createElement('img');
        if (!reuse) {
            img.className = 'lab-life-slide' + (i === 0 ? ' is-active' : '');
            if (i === 0) img.src = p.src;      // the rest are fetched just before their turn
            img.alt = p.alt;
            img.decoding = 'async';
        }
        if (p.focus) img.style.objectPosition = p.focus;
        if (!reuse) frame.appendChild(img);
        return img;
    });
    if (first < 0 && builtIn) builtIn.remove();

    const dots = document.createElement('div');
    dots.className = 'lab-life-dots';
    dots.setAttribute('role', 'group');
    dots.setAttribute('aria-label', 'Choose a photo');
    const dotButtons = photos.map((p, i) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'lab-life-dot';
        b.setAttribute('aria-label', `Show photo ${i + 1}: ${p.caption}`);
        if (i === 0) b.setAttribute('aria-current', 'true');
        b.addEventListener('click', () => { stop(); go(i); });
        dots.appendChild(b);
        return b;
    });
    caption.after(dots);

    // Pause / play, last in the row of dots.
    const toggle = document.createElement('button');
    toggle.type = 'button';
    toggle.className = 'lab-life-toggle';
    toggle.innerHTML = '<svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true"><g class="icon-pause" fill="currentColor"><rect x="2" y="1.5" width="3" height="9"/><rect x="7" y="1.5" width="3" height="9"/></g><path class="icon-play" fill="currentColor" d="M3 1.5v9l7.5-4.5z"/></svg>';
    dots.appendChild(toggle);

    // Fetch a slide's photo if it has not been yet; resolves once it can be shown.
    const ready = (i) => {
        const img = slides[i];
        if (!img.getAttribute('src')) img.src = photos[i].src;
        return img.complete ? Promise.resolve() : new Promise((done) => {
            img.addEventListener('load', done, { once: true });
            img.addEventListener('error', done, { once: true });
        });
    };

    let index = 0;
    let captionTimer = null;
    let request = 0;
    async function go(i) {
        const next = (i + photos.length) % photos.length;
        const mine = ++request;
        await ready(next);
        if (mine !== request) return;                    // a later choice took over while this one loaded
        index = next;
        ready((index + 1) % photos.length);              // have the following photo waiting
        slides.forEach((s, n) => s.classList.toggle('is-active', n === index));
        dotButtons.forEach((d, n) => (n === index ? d.setAttribute('aria-current', 'true') : d.removeAttribute('aria-current')));
        // Switch the caption at the midpoint of the 1.1s photo crossfade, so
        // the words never run ahead of the picture.
        clearTimeout(captionTimer);
        caption.style.opacity = '0';
        captionTimer = setTimeout(() => {
            caption.textContent = photos[index].caption;
            caption.style.opacity = '1';
        }, 450);
    }

    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let timer = null;
    let stopped = reduceMotion;
    const start = () => { if (!stopped && !timer) timer = setInterval(() => go(index + 1), 5000); };
    const pause = () => { clearInterval(timer); timer = null; };
    // Stopped (by choosing a photo, pressing pause, or reduced motion): the caption is
    // announced when it changes. While it plays on its own, it is not.
    const reflect = () => {
        toggle.setAttribute('aria-label', stopped ? 'Play the slideshow' : 'Pause the slideshow');
        toggle.classList.toggle('is-stopped', stopped);
        caption.setAttribute('aria-live', stopped ? 'polite' : 'off');
    };
    const stop = () => { stopped = true; pause(); reflect(); };
    toggle.addEventListener('click', () => {
        if (stopped) { stopped = false; reflect(); go(index + 1); start(); } else stop();
    });
    reflect();

    ready(1);                                            // the second photo, ahead of the first change
    figure.addEventListener('pointerenter', pause);
    figure.addEventListener('pointerleave', start);
    figure.addEventListener('focusin', pause);
    figure.addEventListener('focusout', (e) => { if (!figure.contains(e.relatedTarget)) start(); });
    start();
});
