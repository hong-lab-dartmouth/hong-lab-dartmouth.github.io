/* Publications: render papers grouped by year from data/publications.json.
   On the Publications page that is every paper; a container with
   data-limit="3" (the homepage) gets only the newest three. */

async function loadPublications() {
  const res = await fetch('/data/publications.json', { cache: 'no-store' });
  if (!res.ok) throw new Error('Could not load publications.json');

  const data = await res.json();
  const container = document.getElementById('publications-section');
  let remaining = Number(container.dataset.limit) || Infinity;

  // "45 papers, 2012 to 2026", counted from the data.
  const summary = document.getElementById('pub-summary');
  if (summary && data.years.length) {
    const count = data.years.reduce((n, g) => n + g.items.length, 0);
    const years = data.years.map((g) => Number(g.year)).filter(Boolean);
    summary.textContent = `${count} peer-reviewed papers, ${Math.min(...years)}\u2013${Math.max(...years)}`;
  }

  // Bold the lab PI in author lists (academic convention).
  const emphasize = (authors) => authors.replace(/(Hong J)\b/g, '<strong>$1</strong>');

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
        <p class="pub-venue">${pub.venue}<span class="pub-item-year">, ${group.year}</span></p>`;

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
