/* =============================================================
   Shared site chrome — single source of truth for the header
   and footer. Rendered as custom elements (<site-header> /
   <site-footer>) so every page stays in sync. All paths are
   root-relative, so the same markup works at any URL depth.

   Loaded from each page's <head>, so the header is already in
   place at first paint (loaded later, it would arrive after the
   page had painted and push everything down).
   ============================================================= */

// The menu, shared by the header and the footer. An item with "groups"
// opens a sheet under the bar (wide screens with a mouse) with that
// section's own links; one without is a plain link. On phones and in the
// footer only the top-level links are used. A link's third value marks it
// as external.
const YEAR = new Date().getFullYear();
const NAV = [
  // The research areas are sections of the homepage; each link is its id.
  { label: 'Research', href: '/#research',
    groups: [{ title: 'Research areas', links: [
      ['Molecular &amp; Cellular Mechanisms of Epilepsy', '/#epilepsy-mechanisms'],
      ['AI &amp; Computational Neuroscience', '/#computational-neuroscience'],
      ['Novel Therapies in Neurological Disease', '/#novel-therapies'],
      ['Neurosurgical Care, Access &amp; Ethics', '/#care-access-ethics'],
      ['Epilepsy Surgery &amp; Outcomes', '/#surgery-outcomes'],
    ] }] },
  { label: 'People', href: '/people/',
    groups: [
      { title: 'The lab', links: [
        ['Principal Investigator', '/people/#principal-investigator'],
        ['PhD Students', '/people/#phd-students'],
        ['Medical Students', '/people/#medical-students'],
        ['Undergraduate Students', '/people/#undergraduate-students'],
      ] },
      { title: 'With us', links: [
        ['Collaborators', '/people/#collaborators'],
        ['Alumni', '/people/#alumni'],
      ] },
    ] },
  { label: 'Publications', href: '/publications/',
    groups: [
      { title: 'Papers', links: [
        ['All publications', '/publications/'],
        ['Full bibliography on NCBI', 'https://www.ncbi.nlm.nih.gov/myncbi/1X7m-hqDefn5Fm/bibliography/public/', true],
      ] },
      { title: 'Jump to a year', links: [0, 1, 2].map((n) => [String(YEAR - n), `/publications/#y${YEAR - n}`]) },
    ] },
  { label: 'Software', href: '/software/',
    groups: [{ links: [
      ['VirtualPNN', '/software/'],
      ['All repositories on GitHub', 'https://github.com/hong-lab-dartmouth', true],
    ] }] },
  // No sheet: Mosaic and Timeline are two views of the one page, chosen on it.
  { label: 'Gallery', href: '/gallery/' },
  { label: 'Contact', href: '/contact/',
    groups: [{ links: [
      ['Find the lab', '/contact/'],
      ['Join the lab', '/contact/#join'],
    ] }] },
];

// Marks the link for the current section so the nav shows where you are.
const isCurrent = (href) => location.pathname.startsWith(href);

// The sheet's contents for one item.
const navPanel = (item, i) => `
  <div class="nav-panel" id="nav-panel-${i}">
    <div class="nav-panel-inner">
      <div class="nav-panel-links">
        ${item.groups.map((g) => `
          <div class="nav-group">
            ${g.title ? `<p class="nav-group-title">${g.title}</p>` : ''}
            <ul>${g.links.map(([text, href, external]) =>
              `<li><a href="${href}"${external ? ' target="_blank" rel="noopener"' : ''}>${text}</a></li>`).join('')}</ul>
          </div>`).join('')}
      </div>
    </div>
  </div>`;

const navItems = () => NAV.map((item, i) => `
  <li>
    <a class="nav-top" href="${item.href}"${isCurrent(item.href) ? ' aria-current="page"' : ''}${item.groups ? ` aria-expanded="false" aria-controls="nav-panel-${i}"` : ''}>${item.label}</a>
    ${item.groups ? navPanel(item, i) : ''}
  </li>`).join('');

const footerItems = () => NAV.map((item) => `<li><a href="${item.href}">${item.label}</a></li>`).join('');

// Off the homepage, a "Hong Lab" wordmark leads the header and links home
// (the homepage already carries the name large in its banner).
const onHome = () => location.pathname === '/' || location.pathname === '/index.html';

customElements.define('site-header', class extends HTMLElement {
  connectedCallback() {
    this.innerHTML = `
      <header class="site-header">
        <a class="skip-link" href="#main">Skip to content</a>
        <div class="nav-sheet" aria-hidden="true"></div>
        <div class="header-inner">
          <div class="header-brand">
          ${onHome() ? '' : '<a class="home-link" href="/">Hong Lab</a>'}
          <div class="header-affiliations">
            <a class="affil-geisel" href="https://geiselmed.dartmouth.edu/" target="_blank" rel="noopener" aria-label="Dartmouth Geisel School of Medicine"><img src="/assets/logos/shield-grey.webp" alt="" width="140" height="184"></a>
          </div>
          </div>
          <button class="nav-toggle" type="button" aria-label="Menu" aria-expanded="false" aria-controls="site-nav">
            <svg class="icon-menu" viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><line x1="3" y1="7" x2="21" y2="7"/><line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="17" x2="21" y2="17"/></svg>
            <svg class="icon-close" viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><line x1="5" y1="5" x2="19" y2="19"/><line x1="19" y1="5" x2="5" y2="19"/></svg>
          </button>
          <nav class="main-nav" id="site-nav" aria-label="Main navigation">
            <ul>${navItems()}</ul>
          </nav>
        </div>
      </header>`;

    // Mobile menu toggle
    const header = this.querySelector('.site-header');
    const toggle = this.querySelector('.nav-toggle');
    const setOpen = (open) => {
      header.classList.toggle('nav-open', open);
      toggle.setAttribute('aria-expanded', String(open));
    };
    toggle.addEventListener('click', () => setOpen(!header.classList.contains('nav-open')));
    this.querySelectorAll('.main-nav .nav-top').forEach((a) => a.addEventListener('click', () => setOpen(false)));
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && header.classList.contains('nav-open')) { setOpen(false); toggle.focus(); }
    });


    /* The menu's sheet (wide screens with a mouse). Pointing at an item
       rolls a frosted sheet down from the bar with that section's links;
       the other items fall back. Moving along the bar keeps
       the one sheet open: it changes height to fit while its contents
       swap. Leaving the bar and the sheet rolls it back up. Focus opens
       it too, so the links in it can be reached by keyboard; Escape
       closes it. */
    const sheet = this.querySelector('.nav-sheet');
    const items = Array.from(this.querySelectorAll('.main-nav > ul > li'));
    const wide = window.matchMedia('(hover: hover) and (pointer: fine) and (min-width: 1025px)');
    let active = null;
    let closing = 0;
    let opening = 0;
    const openMenu = (li) => {
      if (!wide.matches) return;
      clearTimeout(closing);
      clearTimeout(opening);
      if (active === li) return;
      const panel = li.querySelector('.nav-panel');
      // A plain link has nothing to show, so the sheet rolls up: after the
      // same short grace as leaving the bar, so that a pointer crossing it
      // on the way to the next item does not close and reopen the sheet.
      if (!panel) { closing = setTimeout(closeMenu, 140); return; }
      // The links go straight under the word being pointed at, so the
      // pointer only has to drop down (kept inside the page frame).
      const links = panel.querySelector('.nav-panel-links');
      const top = li.querySelector('.nav-top');
      const inner = panel.querySelector('.nav-panel-inner');
      links.style.marginLeft = '0px';
      const box = links.getBoundingClientRect();
      const frameRight = inner.getBoundingClientRect().right - parseFloat(getComputedStyle(inner).paddingRight);
      const want = top.getBoundingClientRect().left + parseFloat(getComputedStyle(top).paddingLeft) - box.left;
      links.style.marginLeft = `${Math.max(0, Math.min(want, frameRight - box.width - box.left))}px`;
      items.forEach((item) => {
        item.classList.toggle('is-active', item === li);
        if (item.querySelector('.nav-panel')) item.querySelector('.nav-top').setAttribute('aria-expanded', String(item === li));
      });
      active = li;
      header.classList.add('menu-open');
      sheet.style.height = `${header.querySelector('.header-inner').offsetHeight + panel.offsetHeight}px`;
    };
    const closeMenu = () => {
      clearTimeout(closing);
      clearTimeout(opening);
      if (!active) return;
      active = null;
      header.classList.remove('menu-open');
      sheet.style.height = '';
      items.forEach((item) => {
        item.classList.remove('is-active');
        if (item.querySelector('.nav-panel')) item.querySelector('.nav-top').setAttribute('aria-expanded', 'false');
      });
    };
    items.forEach((li) => {
      // Once the sheet is open, moving along the bar switches at once. The
      // first opening waits a moment, so a pointer merely crossing the bar
      // on its way elsewhere does not flash the sheet open.
      li.addEventListener('pointerenter', (e) => {
        if (e.pointerType !== 'mouse') return;
        clearTimeout(opening);
        if (active) openMenu(li);
        else opening = setTimeout(() => openMenu(li), 70);
      });
      li.addEventListener('pointerleave', () => clearTimeout(opening));
      li.addEventListener('focusin', () => openMenu(li));
    });
    header.addEventListener('pointerleave', () => { closing = setTimeout(closeMenu, 140); });
    header.addEventListener('pointerenter', () => clearTimeout(closing));
    header.addEventListener('focusout', (e) => { if (!header.contains(e.relatedTarget)) closeMenu(); });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && active) { const top = active.querySelector('.nav-top'); closeMenu(); top.blur(); }
    });
    window.addEventListener('resize', closeMenu);
    // A link in the menu to a place on this same page (on the homepage, the
    // research areas): close, and glide there.
    this.querySelectorAll('.main-nav a').forEach((a) => a.addEventListener('click', (e) => {
      closeMenu();
      glideIfHere(a, e);
    }));

    // Scroll: the bar stays in reach on every page; it turns translucent
    // once the page has moved under it.
    let ticking = false;
    const onScroll = () => {
      header.classList.toggle('is-scrolled', window.scrollY > 8);
      // Homepage: clear header while it sits over the full-screen image.
      // (While the page is still loading the banner may not be parsed yet;
      // on the homepage it is then assumed to be there, at the top.)
      const hero = document.querySelector('.hero-image-box');
      const overHero = hero
        ? hero.getBoundingClientRect().bottom > header.offsetHeight + 1
        : document.readyState === 'loading' && document.body.classList.contains('homepage');
      header.classList.toggle('is-over-hero', overHero);
      ticking = false;
    };
    window.addEventListener('scroll', () => {
      if (!ticking) { ticking = true; requestAnimationFrame(onScroll); }
    }, { passive: true });
    document.addEventListener('DOMContentLoaded', onScroll);
    onScroll();
  }
});

// A link to a place on the page it is on glides there instead of jumping.
// Any other link is left to the browser. Returns whether it took the click.
const glideIfHere = (a, e) => {
  const url = new URL(a.href, location.href);
  const here = url.pathname === location.pathname && url.hash.length > 1 && document.getElementById(url.hash.slice(1));
  if (!here || !window.glideTo || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button) return false;
  e.preventDefault();
  if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
  window.glideTo(here);
  history.replaceState(null, '', url.hash);
  return true;
};

/* =============================================================
   Email addresses are kept out of the pages' source so that address
   harvesters do not pick them up: the page shows "name (at) domain",
   and the real address is put together only when someone chooses
   the link. Delegated on the document, so it covers the footer and
   anything rendered later.
   ============================================================= */
document.addEventListener('click', (e) => {
  const link = e.target.closest('a.email[data-user][data-domain]');
  if (!link) return;
  e.preventDefault();
  window.location.href = `mailto:${link.dataset.user}@${link.dataset.domain}`;
});

/* =============================================================
   A smooth scroll to a place on the page, used by the People
   menu and the Publications year jump: about half a second,
   easing in and out, and it lets go the moment the reader
   scrolls for themselves. Instant under reduced motion.
   ============================================================= */
window.glideTo = (target) => {
  if (!target) return;
  const margin = parseFloat(getComputedStyle(target).scrollMarginTop) || 0;
  const end = Math.max(0, Math.min(
    target.getBoundingClientRect().top + window.scrollY - margin,
    document.documentElement.scrollHeight - window.innerHeight));
  const start = window.scrollY;
  const distance = end - start;
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches || Math.abs(distance) < 4) {
    window.scrollTo(0, end);
    return;
  }
  const duration = Math.min(900, 380 + Math.abs(distance) * 0.12);
  const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  let began = 0;
  let stopped = false;
  const stop = () => { stopped = true; };
  ['wheel', 'touchstart', 'keydown', 'mousedown'].forEach((type) =>
    window.addEventListener(type, stop, { passive: true, once: true }));
  const frame = (now) => {
    if (stopped) return;
    if (!began) began = now;
    const t = Math.min(1, (now - began) / duration);
    window.scrollTo(0, start + distance * ease(t));
    if (t < 1) requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
};

customElements.define('site-footer', class extends HTMLElement {
  connectedCallback() {
    // The homepage and the Contact page give these details themselves.
    const reach = onHome() || isCurrent('/contact/') ? '' : `
          <p class="footer-reach"><span>Jennifer Hong, MD,</span> <a class="email" href="/contact/" data-user="Jennifer.Hong" data-domain="Dartmouth.edu">Jennifer.Hong (at) Dartmouth.edu</a><br><span>Vail Basic Sciences Building,</span> <span>74 College St, Hanover, NH 03755</span></p>`;
    this.innerHTML = `
      <footer class="site-footer">
        <picture class="footer-image">
          <source media="(max-width: 860px)" srcset="/assets/img/nerve-end-narrow.webp">
          <img src="/assets/img/nerve-end.webp" alt="" width="2440" height="1080" loading="lazy" decoding="async">
        </picture>
        <div class="footer-inner">
          <p class="footer-name"><a href="/">Hong Lab</a></p>
          <p class="footer-tagline">neurosurgical systems biology</p>
          <nav class="footer-nav" aria-label="Footer navigation">
            <ul>${footerItems()}<li><a href="https://github.com/hong-lab-dartmouth" target="_blank" rel="noopener">GitHub</a></li></ul>
          </nav>${reach}
          <div class="footer-logos" role="group" aria-label="Affiliations">
            <a href="https://geiselmed.dartmouth.edu/" target="_blank" rel="noopener" aria-label="Dartmouth Geisel School of Medicine"><img src="/assets/logos/geisel-sm.webp" alt="" width="645" height="220" loading="lazy"></a>
            <a href="https://sites.dartmouth.edu/cqb/" target="_blank" rel="noopener" aria-label="Center for Quantitative Biology"><img src="/assets/logos/cqb.webp" alt="" width="493" height="298" loading="lazy"></a>
            <a href="https://sites.dartmouth.edu/ind/" target="_blank" rel="noopener" aria-label="Integrative Neuroscience at Dartmouth"><img src="/assets/logos/ind-sm.webp" alt="" width="194" height="220" loading="lazy"></a>
            <a href="https://www.dartmouth-health.org/" target="_blank" rel="noopener" aria-label="Dartmouth Health"><img src="/assets/logos/dartmouth-health.webp" alt="" width="450" height="127" loading="lazy"></a>
          </div>
          <div class="footer-small">
            <p>&copy; ${YEAR} Hong Lab, Geisel School of Medicine at Dartmouth</p>
            <p>Mouse sciatic nerve, imaged by Brizha Knowles</p>
          </div>
        </div>
      </footer>`;
    this.querySelectorAll('.footer-nav a[href*="#"]').forEach((a) =>
      a.addEventListener('click', (e) => glideIfHere(a, e)));
  }
});

/* =============================================================
   Get the next page ready the moment a link is pointed at, so the
   click lands on a page that is already there (browsers with
   speculation rules; others simply load as usual).
   ============================================================= */
if (HTMLScriptElement.supports && HTMLScriptElement.supports('speculationrules')) {
  const rules = document.createElement('script');
  rules.type = 'speculationrules';
  // Not links to a place within a page, and not Contact (its map would start fetching tiles).
  rules.textContent = JSON.stringify({
    prerender: [{
      where: { and: [
        { href_matches: '/*' },
        { not: { href_matches: '/contact/*' } },
        { not: { selector_matches: 'a[href*="#"]' } },
      ] },
      eagerness: 'moderate',
    }],
  });
  document.head.appendChild(rules);
}

/* =============================================================
   Mobile: open links that would open a new tab in the same tab
   instead. Delegated on the document, so it also covers links
   rendered asynchronously (people, publications).
   ============================================================= */
document.addEventListener('click', (e) => {
  if (!window.matchMedia('(max-width: 760px)').matches) return;
  if (e.metaKey || e.ctrlKey || e.shiftKey || e.button) return;   // a deliberate "open in new tab" stays one
  const link = e.target.closest('a[target="_blank"]');
  if (link && link.href) {
    e.preventDefault();
    window.location.href = link.href;
  }
});

