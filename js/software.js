/* Software page, from data/software.json: one panel per tool with what
   it does, a few facts (language, licences), links to the repository,
   the commands to get started (with a copy button) and how to cite it. */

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

  (data.tools || []).forEach((tool) => {
    const card = el('article', 'tool-card');
    const body = el('div', 'tool-body');
    body.appendChild(el('h2', 'tool-name', tool.name));
    if (tool.tagline) body.appendChild(el('p', 'tool-tagline', tool.tagline));
    [].concat(tool.description || []).forEach((p) => body.appendChild(el('p', 'tool-desc', p)));

    if (tool.facts && tool.facts.length) {
      const facts = el('ul', 'tool-facts');
      tool.facts.forEach((f) => facts.appendChild(el('li', null, f)));
      body.appendChild(facts);
    }

    if (tool.links && tool.links.length) {
      const links = el('div', 'tool-links');
      tool.links.forEach((l, i) => {
        const a = el('a', i === 0 ? 'tool-link is-primary' : 'tool-link', l.label);
        a.href = l.url;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        links.appendChild(a);
      });
      body.appendChild(links);
    }
    card.appendChild(body);

    const side = el('div', 'tool-side');
    if (tool.quickstart && tool.quickstart.length) {
      const block = el('div', 'tool-code');
      const bar = el('div', 'tool-code-bar');
      bar.appendChild(el('span', null, 'Get started'));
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
      bar.appendChild(copy);
      block.appendChild(bar);
      const pre = el('pre');
      tool.quickstart.forEach((line) => pre.appendChild(el('code', null, line)));
      block.appendChild(pre);
      side.appendChild(block);
    }
    if (tool.citation) {
      const cite = el('p', 'tool-cite');
      cite.appendChild(el('strong', null, 'Cite '));
      cite.appendChild(document.createTextNode(tool.citation));
      side.appendChild(cite);
    }
    card.appendChild(side);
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
