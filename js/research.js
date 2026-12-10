/* A research area's page: its related papers. A paper belongs to an area
   when its entry in data/publications.json carries "area": "<the area's
   id>"; they are listed newest first. An area with none shows nothing. */

(async function () {
  const lists = Array.from(document.querySelectorAll('.research-papers'));
  if (!lists.length) return;
  try {
    const res = await fetch('/data/publications.json', { cache: 'no-store' });
    if (!res.ok) return;
    const data = await res.json();
    const emphasize = (authors) => authors.replace(/(Hong J)\b/g, '<strong>$1</strong>');
    lists.forEach((box) => {
      const area = box.dataset.area;
      const papers = [];
      data.years.forEach((group) => group.items.forEach((pub) => {
        if ([].concat(pub.area || []).includes(area)) papers.push([pub, group.year]);
      }));
      if (!papers.length) return;
      const ul = box.querySelector('ul');
      papers.forEach(([pub, year]) => {
        const href = pub.links && pub.links[0] ? pub.links[0].url : null;
        const journal = pub.venue.replace(/,\s*\d.*$/, '');
        const li = document.createElement('li');
        li.innerHTML = `
          <span class="research-paper-title">${href
            ? `<a href="${href}" target="_blank" rel="noopener noreferrer">${pub.title}</a>`
            : pub.title}</span>
          <span class="research-paper-authors">${emphasize(pub.authors)}</span>
          <span class="research-paper-venue">${journal}, ${year}</span>`;
        ul.appendChild(li);
      });
      box.hidden = false;
    });
  } catch (e) { /* the description stands on its own */ }
})();
