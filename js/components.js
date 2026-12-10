/* =============================================================
   Shared site chrome — single source of truth for the header
   and footer. Rendered as custom elements (<site-header> /
   <site-footer>) so every page stays in sync. All paths are
   root-relative, so the same markup works at any URL depth.

   Loaded from each page's <head>, so the header is already in
   place at first paint (loaded later, it would arrive after the
   page had painted and push everything down).
   ============================================================= */

// [label, href] — clean root-relative URLs, shared by the header and footer nav.
const NAV = [
  ['Research',     '/research/'],
  ['People',       '/people/'],
  ['Publications', '/publications/'],
  ['Software',     '/software/'],
  ['Gallery',      '/gallery/'],
  ['Contact',      '/contact/'],
];

// Marks the link for the current section so the nav shows where you are.
const isCurrent = (href) => location.pathname.startsWith(href);

const navItems = (links) =>
  links.map(([label, href]) =>
    `<li><a href="${href}"${isCurrent(href) ? ' aria-current="page"' : ''}>${label}</a></li>`).join('');

// Off the homepage, a "Hong Lab" wordmark leads the header and links home
// (the homepage already carries the name large in its banner).
const onHome = () => location.pathname === '/' || location.pathname === '/index.html';

customElements.define('site-header', class extends HTMLElement {
  connectedCallback() {
    this.innerHTML = `
      <header class="site-header">
        <a class="skip-link" href="#main">Skip to content</a>
        <div class="header-inner">
          <div class="header-brand">
          ${onHome() ? '' : '<a class="home-link" href="/">Hong Lab</a>'}
          <div class="header-affiliations">
            <a class="affil-geisel" href="https://geiselmed.dartmouth.edu/" target="_blank" rel="noopener" aria-label="Dartmouth Geisel School of Medicine"><img src="/assets/logos/shield-grey.png?v=20261006" alt="" width="140" height="184"></a>
          </div>
          </div>
          <button class="nav-toggle" type="button" aria-label="Menu" aria-expanded="false" aria-controls="site-nav">
            <svg class="icon-menu" viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><line x1="3" y1="7" x2="21" y2="7"/><line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="17" x2="21" y2="17"/></svg>
            <svg class="icon-close" viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><line x1="5" y1="5" x2="19" y2="19"/><line x1="19" y1="5" x2="5" y2="19"/></svg>
          </button>
          <nav class="main-nav" id="site-nav" aria-label="Main navigation">
            <ul>${navItems(NAV)}</ul>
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
    this.querySelectorAll('.main-nav a').forEach((a) => a.addEventListener('click', () => setOpen(false)));
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && header.classList.contains('nav-open')) { setOpen(false); toggle.focus(); }
    });


    // The menu's marker: a short rule under the current page's link that
    // glides to whichever link is pointed at (or focused) and back again.
    // It moves by transform only, so it runs at the display's frame rate.
    const nav = this.querySelector('.main-nav');
    const glide = document.createElement('span');
    glide.className = 'nav-glide';
    glide.setAttribute('aria-hidden', 'true');
    nav.appendChild(glide);
    const current = nav.querySelector('a[aria-current="page"]');
    let shown = false;
    const place = (link) => {
      if (!link || getComputedStyle(glide).display === 'none') { glide.style.opacity = '0'; shown = false; return; }
      const box = link.getBoundingClientRect();
      const origin = nav.getBoundingClientRect();
      const to = `translateX(${(box.left - origin.left).toFixed(1)}px) scaleX(${box.width.toFixed(1)})`;
      if (!shown) {                                  // appearing: start where it is needed, then fade in
        glide.style.transition = 'opacity 0.2s cubic-bezier(0.4, 0, 0.2, 1)';
        glide.style.transform = to;
        glide.getBoundingClientRect();
        glide.style.transition = '';
      } else glide.style.transform = to;
      glide.style.opacity = '1';
      shown = true;
    };
    nav.querySelectorAll('a').forEach((a) => {
      a.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') place(a); });
      a.addEventListener('focus', () => place(a));
    });
    nav.addEventListener('pointerleave', () => place(current));
    nav.addEventListener('focusout', (e) => { if (!nav.contains(e.relatedTarget)) place(current); });
    window.addEventListener('resize', () => { shown = false; place(current); });
    (document.fonts ? document.fonts.ready : Promise.resolve()).then(() => { shown = false; place(current); });
    place(current);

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
    this.innerHTML = `
      <footer class="site-footer">
        <div class="footer-inner">

          <div class="footer-brand">
            <a class="footer-geisel" href="https://geiselmed.dartmouth.edu/" target="_blank" rel="noopener"
               aria-label="Dartmouth Geisel School of Medicine">
              <img src="/assets/logos/geisel-sm.png" width="645" height="220" loading="lazy"
                   alt="Dartmouth Geisel School of Medicine">
            </a>
          </div>

          <nav class="footer-col" aria-label="Footer navigation">
            <h2>Explore</h2>
            <ul>${navItems(NAV)}<li><a href="https://github.com/hong-lab-dartmouth" target="_blank" rel="noopener">GitHub</a></li></ul>
          </nav>

          <nav class="footer-col" aria-label="Affiliations">
            <h2>Affiliations</h2>
            <ul>
              <li><a href="https://geiselmed.dartmouth.edu/" target="_blank" rel="noopener">Geisel School of Medicine</a></li>
              <li><a href="https://sites.dartmouth.edu/cqb/" target="_blank" rel="noopener">Center for Quantitative Biology</a></li>
              <li><a href="https://sites.dartmouth.edu/ind/" target="_blank" rel="noopener">Integrative Neuroscience (IND)</a></li>
              <li><a href="https://www.dartmouth-health.org/" target="_blank" rel="noopener">Dartmouth Health</a></li>
            </ul>
          </nav>

          <div class="footer-col footer-contact">
            <h2>Contact</h2>
            <p class="footer-pi">Jennifer Hong, MD</p>
            <p class="footer-role">Principal Investigator</p>
            <a href="mailto:Jennifer.Hong@Dartmouth.edu">Jennifer.Hong@Dartmouth.edu</a>
            <p class="footer-address">Vail Basic Sciences Building<br>74 College St<br>Hanover, NH 03755</p>
          </div>

        </div>
      </footer>`;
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

