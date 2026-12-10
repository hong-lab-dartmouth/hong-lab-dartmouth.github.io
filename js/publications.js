/* Publications: render papers from data/publications.json.
   On the Publications page that is every paper, grouped by year. A
   container with data-limit="4" gets only the newest four, and with
   data-view="pages" (the homepage) shows each as a page: the top of the
   paper's first page if the entry has an "image", otherwise a plain
   sheet with the journal's name. */

async function loadPublications() {
  const res = await fetch('/data/publications.json', { cache: 'no-store' });
  if (!res.ok) throw new Error('Could not load publications.json');

  const data = await res.json();
  const container = document.getElementById('publications-section');
  let remaining = Number(container.dataset.limit) || Infinity;

  // "51 papers and 1 preprint, 2012 to 2026", counted from the data.
  const summary = document.getElementById('pub-summary');
  if (summary && data.years.length) {
    const all = data.years.flatMap((g) => g.items);
    const preprints = all.filter((p) => p.preprint).length;
    const years = data.years.map((g) => Number(g.year)).filter(Boolean);
    summary.textContent = `${all.length - preprints} papers`
      + (preprints ? ` and ${preprints} preprint${preprints > 1 ? 's' : ''}` : '')
      + `, ${Math.min(...years)}\u2013${Math.max(...years)}`;
  }

  // Bold the lab PI in author lists (academic convention).
  const emphasize = (authors) => authors.replace(/(Hong J)\b/g, '<strong>$1</strong>');

  if (container.dataset.view === 'pages') {
    data.years.forEach((group) => {
      group.items.slice(0, Math.max(0, remaining)).forEach((pub) => {
        remaining -= 1;
        const journal = pub.venue.replace(/,\s*\d.*$/, '');
        const primary = pub.links && pub.links[0] ? pub.links[0].url : null;
        const card = document.createElement(primary ? 'a' : 'div');
        card.className = 'paper-card';
        if (primary) { card.href = primary; card.target = '_blank'; card.rel = 'noopener noreferrer'; }
        const page = pub.image
          ? `<img src="/${pub.image}" alt="" width="600" height="720" loading="lazy" decoding="async">`
          : `<div class="paper-page-plain"><span class="paper-page-journal">${journal}</span><span class="paper-page-issue">${group.year}</span></div>`;
        card.innerHTML = `
          <div class="paper-page">${page}</div>
          <p class="paper-venue">${journal}, ${group.year}${pub.preprint ? ' (preprint)' : ''}</p>
          <h3 class="paper-title">${pub.title}</h3>`;
        container.appendChild(card);
      });
    });
    return;
  }

  data.years.forEach((group) => {
    if (remaining <= 0) return;
    const yearDiv = document.createElement('div');
    yearDiv.className = 'pub-year';
    yearDiv.innerHTML = `<h2 class="pub-year-title">${group.year}</h2>`;

    const list = document.createElement('div');
    list.className = 'pub-list';

    group.items.slice(0, remaining).forEach((pub) => {
      remaining -= 1;
      const primary = pub.links && pub.links[0] ? pub.links[0].url : null;
      const title = primary
        ? `<a class="pub-title-link" href="${primary}" target="_blank" rel="noopener noreferrer">${pub.title}</a>`
        : pub.title;

      const article = document.createElement('article');
      article.className = 'pub-item';
      article.innerHTML = `
        <h3 class="pub-title">${title}</h3>
        <p class="pub-authors">${emphasize(pub.authors)}</p>
        <p class="pub-venue">${pub.venue}<span class="pub-item-year">, ${group.year}</span>${pub.preprint ? '<span class="pub-tag">Preprint</span>' : ''}</p>`;

      if (pub.links && pub.links.length > 0) {
        const links = document.createElement('div');
        links.className = 'pub-links';
        pub.links.forEach((link) => {
          const a = document.createElement('a');
          a.href = link.url;
          a.className = 'pub-link';
          a.textContent = link.label;
          a.target = '_blank';
          a.rel = 'noopener noreferrer';
          links.appendChild(a);
        });
        article.appendChild(links);
      }

      list.appendChild(article);
    });

    yearDiv.appendChild(list);
    container.appendChild(yearDiv);
  });
}

loadPublications().catch((err) => console.error('Failed to load publications:', err));
