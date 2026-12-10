document.addEventListener('DOMContentLoaded', () => {
    /* =========================
       Research index
       The first area is selected on load. Pointing at an area (hover,
       keyboard focus or tap) crossfades its description in, and the pill
       on the line glides to it; the last one stays shown so it can be
       read. The pill moves by transform at the display's full frame rate.
    ========================= */

    const list = document.querySelector('.research-list');
    if (!list) return;

    const tabs = Array.from(list.querySelectorAll('.research-tab'));
    const panels = Array.from(document.querySelectorAll('.research-area'));

    const marker = document.createElement('span');
    marker.className = 'research-marker';
    marker.setAttribute('aria-hidden', 'true');
    list.appendChild(marker);

    let current = null;

    function place() {
        if (!current) return;
        // A fixed-size pill, centred over the selected label.
        marker.style.transform = `translateX(${current.offsetLeft + current.offsetWidth / 2 - marker.offsetWidth / 2}px)`;
    }

    function show(tab) {
        if (tab === current) return;
        current = tab;
        const target = document.getElementById(tab.getAttribute('aria-controls'));

        tabs.forEach((t) => t.setAttribute('aria-pressed', String(t === tab)));
        panels.forEach((p) => p.classList.toggle('is-active', p === target));
        place();
    }

    tabs.forEach((tab) => {
        tab.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') show(tab); });
        tab.addEventListener('focus', () => show(tab));
        tab.addEventListener('click', () => {
            show(tab);
            // Narrow screens: keep the tapped area in view if the row scrolls.
            tab.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
        });
    });

    // Place the default without animating, once fonts have set the widths.
    const init = () => {
        marker.style.transition = 'none';
        show(tabs[0]);
        place();
        requestAnimationFrame(() => requestAnimationFrame(() => {
            marker.style.transition = '';
        }));
    };
    (document.fonts ? document.fonts.ready : Promise.resolve()).then(init);
    window.addEventListener('resize', place);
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
