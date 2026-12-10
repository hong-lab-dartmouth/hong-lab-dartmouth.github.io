/* Software page, from data/software.json: one short panel per tool with
   its name, what it does in a line or two, a few facts (language,
   licences) and links to the repository (GitHub's mark) and its parts. The commands to get started
   and how to cite it open on request, so the panel stays light. */

// GitHub's mark, for a link whose "icon" is "github". Drawn in the current
// text colour.
const GITHUB_MARK = '<svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true" focusable="false"><path d="M8 0c4.42 0 8 3.58 8 8a8.013 8.013 0 0 1-5.45 7.59c-.4.08-.55-.17-.55-.38 0-.27.01-1.13.01-2.2 0-.75-.25-1.23-.54-1.48 1.78-.2 3.65-.88 3.65-3.95 0-.88-.31-1.59-.82-2.15.08-.2.36-1.02-.08-2.12 0 0-.67-.22-2.2.82-.64-.18-1.32-.27-2-.27-.68 0-1.36.09-2 .27-1.53-1.03-2.2-.82-2.2-.82-.44 1.1-.16 1.92-.08 2.12-.51.56-.82 1.28-.82 2.15 0 3.06 1.86 3.75 3.64 3.95-.23.2-.44.55-.51 1.07-.46.21-1.61.55-2.33-.66-.15-.24-.6-.83-1.23-.82-.67.01-.27.38.01.53.34.19.73.9.82 1.13.16.45.68 1.31 2.69.94 0 .67.01 1.3.01 1.49 0 .21-.15.45-.55.38A7.995 7.995 0 0 1 0 8c0-4.42 3.58-8 8-8Z"/></svg>';

async function loadSoftware() {
  const section = document.getElementById('software-section');
  const res = await fetch('/data/software.json', { cache: 'no-store' });
  if (!res.ok) throw new Error(`Could not load software.json (${res.status})`);
  const data = await res.json();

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
    if (tool.facts && tool.facts.length) body.appendChild(el('p', 'tool-facts', tool.facts.join(', ')));
    card.appendChild(body);

    if (tool.links && tool.links.length) {
      const links = el('div', 'tool-links');
      tool.links.forEach((l) => {
        // The repository shows as GitHub's mark, named for screen readers
        // and on hover; every other link is a text link.
        const logo = l.icon === 'github';
        const a = el('a', logo ? 'tool-link is-github' : 'tool-link', logo ? null : l.label);
        if (logo) {
          a.innerHTML = GITHUB_MARK;
          a.setAttribute('aria-label', `${tool.name} on GitHub`);
          a.title = l.label;
        }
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
