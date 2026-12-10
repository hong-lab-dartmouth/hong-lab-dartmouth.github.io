/* Software page, from data/software.json: one short panel per tool with
   its name, what it does in a line or two, a few facts (language,
   licences) and links to the repository. The commands to get started
   and how to cite it open on request, so the panel stays light. */

async function loadSoftware() {
  const section = document.getElementById('software-section');
  const res = await fetch('/data/software.json', { cache: 'no-store' });
  if (!res.ok) throw new Error(`Could not load software.json (${res.status})`);
  const data = await res.json();

  if (data.github) document.getElementById('software-github').href = data.github;

  const el = (tag, cls, text) => {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text != null) node.textContent = text;
    return node;
  };
  const more = (label) => {
    const details = el('details', 'tool-more');
    details.appendChild(el('summary', null, label));
    return details;
  };

  (data.tools || []).forEach((tool) => {
    const card = el('article', 'tool-card');

    const body = el('div', 'tool-body');
    body.appendChild(el('h2', 'tool-name', tool.name));
    if (tool.tagline) body.appendChild(el('p', 'tool-tagline', tool.tagline));
    [].concat(tool.description || []).forEach((p) => body.appendChild(el('p', 'tool-desc', p)));
    if (tool.facts && tool.facts.length) body.appendChild(el('p', 'tool-facts', tool.facts.join(' \u00b7 ')));
    card.appendChild(body);

    if (tool.links && tool.links.length) {
      const links = el('div', 'tool-links');
      tool.links.forEach((l, i) => {
        const a = el('a', i === 0 ? 'tool-link is-primary' : 'tool-link', l.label);
        a.href = l.url;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        links.appendChild(a);
      });
      card.appendChild(links);
    }

    const extra = el('div', 'tool-extra');
    if (tool.quickstart && tool.quickstart.length) {
      const details = more('Quick start');
      const block = el('div', 'tool-code');
      const copy = el('button', 'tool-copy', 'Copy');
      copy.type = 'button';
      copy.addEventListener('click', async () => {
        try {
          await navigator.clipboard.writeText(tool.quickstart.join('\n'));
          copy.textContent = 'Copied';
        } catch (e) {
          copy.textContent = 'Select and copy';
        }
        setTimeout(() => { copy.textContent = 'Copy'; }, 1800);
      });
      block.appendChild(copy);
      const pre = el('pre');
      tool.quickstart.forEach((line) => pre.appendChild(el('code', null, line)));
      block.appendChild(pre);
      details.appendChild(block);
      extra.appendChild(details);
    }
    if (tool.citation) {
      const details = more('How to cite');
      details.appendChild(el('p', 'tool-cite', tool.citation));
      extra.appendChild(details);
    }
    if (extra.children.length) card.appendChild(extra);

    section.appendChild(card);
  });
}

loadSoftware().catch((error) => {
  console.error('Failed to load software page data:', error);
  const section = document.getElementById('software-section');
  if (section && !section.children.length) {
    section.innerHTML = '<p class="load-error">The software list could not be loaded just now. Please refresh the page to try again.</p>';
  }
});
