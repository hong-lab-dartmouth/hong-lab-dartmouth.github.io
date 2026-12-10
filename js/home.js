/* =========================
   Research tiles
   Choosing a tile opens that area's description under the row (and
   closes it again); one is open at a time. The row's height eases open
   in CSS; a description is only hidden once it has finished closing.
========================= */

document.addEventListener('DOMContentLoaded', () => {
    const tiles = Array.from(document.querySelectorAll('.research-tile'));
    const detail = document.querySelector('.research-detail');
    if (!tiles.length || !detail) return;

    const panelOf = (tile) => document.getElementById(tile.getAttribute('aria-controls'));
    let closing = 0;

    function close() {
        tiles.forEach((t) => t.setAttribute('aria-expanded', 'false'));
        detail.classList.remove('is-open');
        clearTimeout(closing);
        closing = setTimeout(() => tiles.forEach((t) => { panelOf(t).hidden = true; }), 460);
    }

    function open(tile) {
        clearTimeout(closing);
        tiles.forEach((t) => {
            t.setAttribute('aria-expanded', String(t === tile));
            panelOf(t).hidden = t !== tile;
        });
        detail.classList.add('is-open');
        // Bring the text into view if it opened below the window's edge.
        setTimeout(() => {
            const r = detail.getBoundingClientRect();
            if (r.bottom > window.innerHeight) detail.scrollIntoView({ block: 'end', behavior: 'smooth' });
        }, 470);
    }

    tiles.forEach((tile) => {
        tile.addEventListener('click', () => {
            if (tile.getAttribute('aria-expanded') === 'true') close();
            else open(tile);
        });
    });
});

/* =========================
   The lab's faces
   Small portraits from data/people.json beside "Meet the team": the PI,
   then everyone in the order of the People page. CSS shows as many as
   fit on one line.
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
