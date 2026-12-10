/* Publications, from data/publications.json.

   Homepage (a container with data-view="pages" and data-limit="5"): the
   newest papers as pages, each the top of the paper's first page if the
   entry has an "image", otherwise a plain sheet with the journal's name.

   Publications page: every paper, grouped by year, with
   - a row of first pages across the top (the entries that have an image),
   - a filter (all papers, or those with the PI as first or senior author),
   - a search across titles, authors, journals and years,
   - a "Jump to year" menu that glides down the page to that year,
   - beside each paper, its links (the publisher, PubMed, and the free
     full text in PubMed Central if there is one) and the journal's mark:
     its logo if data/journal-logos.json has one (a wordmark as it is, a
     compact emblem on a disc), otherwise its standard abbreviation
     typeset in a round badge. */

const PI = 'Hong J';

// Bold the lab PI in author lists (academic convention).
const emphasize = (authors) => authors.replace(/(Hong J)\b/g, '<strong>$1</strong>');
// "Journal of Neurosurgery, 144:1224–1232" -> the journal, and the rest.
const splitVenue = (venue) => {
  const m = venue.match(/^(.*?)(,\s*\d.*)?$/);
  return [m[1], m[2] || ''];
};
const primaryLink = (pub) => (pub.links && pub.links[0] ? pub.links[0].url : null);

// Every way to the paper: the links in the file, then PubMed and PubMed Central.
const allLinks = (pub) => {
  const links = (pub.links || []).slice();
  const has = (re) => links.some((l) => re.test(l.url));
  if (pub.pmid && !has(/pubmed\.ncbi/)) links.push({ label: 'PubMed', url: `https://pubmed.ncbi.nlm.nih.gov/${pub.pmid}/` });
  if (pub.pmcid && !has(/pmc\.ncbi|\/pmc\//)) links.push({ label: 'Free full text', url: `https://pmc.ncbi.nlm.nih.gov/articles/${pub.pmcid}/` });
  return links;
};

// The journal badge: the abbreviation in a circle, its ring in one of a few
// colours (always the same one for a given journal), the type sized to fit.
const RINGS = ['#3E8E88', '#8B6FE0', '#C4506F', '#C9923A', '#4A86C9'];
function badge(pub, journal, logos) {
  const text = pub.abbr || journal;
  const logo = logos[text];
  if (logo && logo.file) {
    // A compact emblem sits on a white disc; a wordmark is shown as it is, on a white plate.
    const cls = logo.shape === 'wide' ? `pub-logo${logo.dark ? ' is-dark' : ''}` : 'pub-badge has-logo';
    return `<span class="${cls}" aria-hidden="true"><img src="/${logo.file}" alt="" loading="lazy" decoding="async"></span>`;
  }
  const words = text.split(/\s+/);
  const longest = Math.max(...words.map((w) => w.length));
  const size = longest >= 15 ? 0.625 : longest >= 13 ? 0.6875 : longest >= 10 ? 0.8125 : text.length > 20 ? 0.75 : text.length <= 7 ? 1.125 : 0.9375;
  let hash = 0;
  for (const ch of text) hash = (hash * 31 + ch.charCodeAt(0)) % 9973;
  return `<span class="pub-badge" style="--ring:${RINGS[hash % RINGS.length]};font-size:${size}rem" aria-hidden="true">${text}</span>`;
}

function pageCard(pub, year, tag) {
  const [journal] = splitVenue(pub.venue);
  const href = primaryLink(pub);
  const card = document.createElement(href ? 'a' : 'div');
  card.className = 'paper-card';
  if (href) { card.href = href; card.target = '_blank'; card.rel = 'noopener noreferrer'; }
  const page = pub.image
    ? `<img src="/${pub.image}" alt="" width="600" height="720" loading="lazy" decoding="async">`
    : `<div class="paper-page-plain"><span class="paper-page-journal">${journal}</span><span class="paper-page-issue">${year}</span></div>`;
  card.innerHTML = `
    <div class="paper-page">${page}</div>
    <p class="paper-venue">${journal}, ${year}${pub.preprint ? ' (preprint)' : ''}</p>
    <${tag} class="paper-title">${pub.title}</${tag}>`;
  return card;
}

async function loadPublications() {
  const res = await fetch('/data/publications.json', { cache: 'no-store' });
  if (!res.ok) throw new Error('Could not load publications.json');
  const data = await res.json();
  const container = document.getElementById('publications-section');

  /* ---- Homepage: the newest few, as pages ---- */
  if (container.dataset.view === 'pages') {
    let remaining = Number(container.dataset.limit) || Infinity;
    data.years.forEach((group) => {
      group.items.slice(0, Math.max(0, remaining)).forEach((pub) => {
        remaining -= 1;
        container.appendChild(pageCard(pub, group.year, 'h3'));
      });
    });
    return;
  }

  /* ---- Publications page ---- */
  const all = data.years.flatMap((g) => g.items);
  // Journal logos are optional: without the file, every badge is typeset.
  const logos = await fetch('/data/journal-logos.json')
    .then((r) => (r.ok ? r.json() : {}))
    .then((j) => j.logos || {})
    .catch(() => ({}));

  // "51 papers and 1 preprint, 2012 to 2026", counted from the data.
  const summary = document.getElementById('pub-summary');
  if (summary && data.years.length) {
    const preprints = all.filter((p) => p.preprint).length;
    const years = data.years.map((g) => Number(g.year)).filter(Boolean);
    summary.textContent = `${all.length - preprints} papers`
      + (preprints ? ` and ${preprints} preprint${preprints > 1 ? 's' : ''}` : '')
      + `, ${Math.min(...years)}–${Math.max(...years)}`;
  }

  // The list. Each row remembers what the search and the filter look at.
  const rows = [];
  data.years.forEach((group) => {
    const yearDiv = document.createElement('div');
    yearDiv.className = 'pub-year';
    yearDiv.id = `y${group.year}`;
    yearDiv.innerHTML = `<h2 class="pub-year-title">${group.year}</h2>`;
    const list = document.createElement('div');
    list.className = 'pub-list';

    group.items.forEach((pub) => {
      const href = primaryLink(pub);
      const [journal, rest] = splitVenue(pub.venue);
      const title = href
        ? `<a class="pub-title-link" href="${href}" target="_blank" rel="noopener noreferrer">${pub.title}</a>`
        : pub.title;

      const article = document.createElement('article');
      article.className = 'pub-item';
      article.innerHTML = `
        <h3 class="pub-title">${title}</h3>
        <p class="pub-authors">${emphasize(pub.authors)}</p>
        <p class="pub-venue"><span class="pub-journal">${journal}</span>${rest}${pub.preprint ? '<span class="pub-tag">Preprint</span>' : ''}</p>`;

      const side = document.createElement('div');
      side.className = 'pub-side';
      const links = document.createElement('div');
      links.className = 'pub-links';
      allLinks(pub).forEach((link) => {
        const a = document.createElement('a');
        a.href = link.url;
        a.className = 'pub-link';
        a.textContent = link.label;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        links.appendChild(a);
      });
      side.appendChild(links);
      side.insertAdjacentHTML('beforeend', badge(pub, journal, logos));
      article.appendChild(side);
      list.appendChild(article);

      const names = pub.authors.split(/,\s*/);
      rows.push({
        el: article,
        group: yearDiv,
        text: `${pub.title} ${pub.authors} ${pub.venue} ${group.year}`.toLowerCase(),
        lead: names[0] === PI || names[names.length - 1] === PI,
      });
    });

    yearDiv.appendChild(list);
    container.appendChild(yearDiv);
  });

  /* ---- First pages across the top ---- */
  const strip = document.getElementById('pub-pages');
  const stripRow = document.getElementById('pub-pages-row');
  const withPages = data.years.flatMap((g) => g.items.filter((p) => p.image).map((p) => [p, g.year]));
  if (strip && withPages.length < 3) strip.hidden = true;
  else if (strip) {
    withPages.forEach(([pub, year]) => {
      const card = pageCard(pub, year, 'p');
      card.setAttribute('role', 'listitem');
      stripRow.appendChild(card);
    });

    // Arrows appear only while there is more of the row in that direction.
    const prev = document.getElementById('pub-pages-prev');
    const next = document.getElementById('pub-pages-next');
    const sync = () => {
      const max = stripRow.scrollWidth - stripRow.clientWidth;
      prev.hidden = stripRow.scrollLeft < 8;
      next.hidden = stripRow.scrollLeft > max - 8;
    };
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const step = (dir) => stripRow.scrollBy({ left: dir * stripRow.clientWidth * 0.8, behavior: calm ? 'auto' : 'smooth' });
    prev.addEventListener('click', () => step(-1));
    next.addEventListener('click', () => step(1));
    stripRow.addEventListener('scroll', sync, { passive: true });
    window.addEventListener('resize', sync);
    sync();
  }

  /* ---- Filter and search ---- */
  const search = document.getElementById('pub-search');
  const count = document.getElementById('pub-count');
  const empty = document.getElementById('pub-empty');
  const filters = Array.from(document.querySelectorAll('.pub-filter button'));
  let filter = 'all';

  // How many the second filter keeps (the line under the title has the total).
  const leadButton = filters.find((b) => b.dataset.filter === 'lead');
  if (leadButton) leadButton.textContent += ` (${rows.filter((r) => r.lead).length})`;

  function apply() {
    const words = search.value.toLowerCase().split(/\s+/).filter(Boolean);
    let shown = 0;
    const groups = new Map();
    rows.forEach((row) => {
      const show = (filter === 'all' || row.lead) && words.every((w) => row.text.includes(w));
      row.el.hidden = !show;
      if (show) shown += 1;
      groups.set(row.group, (groups.get(row.group) || 0) + (show ? 1 : 0));
    });
    groups.forEach((n, group) => { group.hidden = n === 0; });
    empty.hidden = shown > 0;
    count.textContent = words.length ? `${shown} of ${rows.length} match` : '';
  }

  // Jump to a year: glide down to it. If the search or filter has hidden
  // that year, they are cleared first so there is somewhere to land.
  const jump = document.getElementById('pub-year-jump');
  if (jump) {
    data.years.forEach((g) => jump.add(new Option(g.year, g.year)));
    jump.addEventListener('change', () => {
      const target = document.getElementById(`y${jump.value}`);
      jump.value = '';
      if (!target) return;
      if (target.hidden) {
        search.value = '';
        filter = 'all';
        filters.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.filter === 'all')));
        apply();
      }
      if (window.glideTo) window.glideTo(target);
      else target.scrollIntoView();
    });
  }

  // Arrived with a year in the address (e.g. /publications/#y2025, from the menu): go to it.
  const wanted = /^#y\d{4}$/.test(location.hash) && document.getElementById(location.hash.slice(1));
  if (wanted) wanted.scrollIntoView();
  window.addEventListener('hashchange', () => {
    const target = /^#y\d{4}$/.test(location.hash) && document.getElementById(location.hash.slice(1));
    if (target && window.glideTo) window.glideTo(target);
  });

  filters.forEach((button) => {
    button.addEventListener('click', () => {
      filter = button.dataset.filter;
      filters.forEach((b) => b.setAttribute('aria-pressed', String(b === button)));
      apply();
    });
  });
  search.addEventListener('input', apply);
  document.getElementById('pub-reset').addEventListener('click', () => {
    search.value = '';
    filter = 'all';
    filters.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.filter === 'all')));
    apply();
    search.focus();
  });
}

loadPublications().catch((err) => console.error('Failed to load publications:', err));
