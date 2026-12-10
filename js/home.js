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

    let photos;
    try {
        const html = await (await fetch(galleryUrl)).text();
        const doc = new DOMParser().parseFromString(html, 'text/html');
        // Every photo, including each one of a multi-photo event, under its event's caption.
        photos = Array.from(doc.querySelectorAll('.gallery-item')).flatMap((item) => {
            const cap = item.querySelector('.gallery-caption') || item.querySelector('figcaption');
            const text = item.dataset.caption || (cap ? cap.textContent.trim() : '');
            return Array.from(item.querySelectorAll('img')).map((img) => ({
                src: new URL(img.getAttribute('src'), galleryUrl).href,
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
            img.src = p.src;
            img.alt = p.alt;
            img.loading = i === 0 ? 'eager' : 'lazy';
            img.decoding = 'async';
        }
        if (p.focus) img.style.objectPosition = p.focus;
        if (!reuse) frame.appendChild(img);
        return img;
    });
    if (first < 0 && builtIn) builtIn.remove();

    const dots = document.createElement('div');
    dots.className = 'lab-life-dots';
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

    let index = 0;
    let captionTimer = null;
    function go(i) {
        index = (i + photos.length) % photos.length;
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
    const stop = () => { stopped = true; pause(); };

    figure.addEventListener('pointerenter', pause);
    figure.addEventListener('pointerleave', start);
    figure.addEventListener('focusin', pause);
    figure.addEventListener('focusout', start);
    start();
});
