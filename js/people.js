/* People page, from data/people.json: the PI set out in full, then each
   role as its own section of round portraits (PhD -> Medical ->
   Undergraduate), then collaborators and alumni. A sidebar menu lists
   the sections and marks the one in view. A portrait with a bio behind
   it is a button that opens the bio modal, which shows the whole photo;
   the modal takes focus and gives it back. */

const SECTION_ORDER = ['phd students', 'medical students', 'undergraduate students'];

async function loadPeoplePage() {
  const peopleSection = document.getElementById('people-section');
  const index = document.getElementById('people-index');
  const res = await fetch('/data/people.json', { cache: 'no-store' });
  if (!res.ok) throw new Error(`Could not load people.json (${res.status})`);
  const data = await res.json();

  // Portraits in the grid use small copies cropped around the face
  // (assets/img/people/sm/<name>.jpg); the bio modal shows the full photo,
  // framed on the face if the person has a "face" position. A person
  // without a small copy falls back to the full photo.
  const small = (src) => src.replace(/\/people\/([^/]+)\.\w+$/, '/people/sm/$1.jpg');
  const withFallback = (img, full) => {
    img.addEventListener('error', () => { if (img.getAttribute('src') !== full) img.src = full; }, { once: true });
  };

  /* ---- Bio modal ---- */
  const modal = document.getElementById('bio-modal');
  const mImage = document.getElementById('bio-modal-image');
  const mName = document.getElementById('bio-modal-name');
  const mTitle = document.getElementById('bio-modal-title');
  const mText = document.getElementById('bio-modal-text');
  const mLinks = document.getElementById('bio-modal-links');
  const mClose = document.getElementById('bio-modal-close');
  let opener = null;
  // While the bio is open, the page behind it is out of reach of keyboard and screen reader.
  const behind = () => document.querySelectorAll('site-header, main, site-footer');

  const externalLink = (href, label) => {
    const a = document.createElement('a');
    a.href = href;
    a.textContent = label;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    a.className = 'scholar-link';
    return a;
  };

  function openModal(person, from) {
    opener = from || document.activeElement;       // (Safari and Firefox do not focus a clicked button)
    mImage.src = person.image;
    mImage.style.objectPosition = person.face || '';
    mImage.alt = person.alt || person.name;
    mName.textContent = person.name;

    mTitle.textContent = person.title || '';
    mTitle.style.display = person.title ? '' : 'none';

    const bio = (person.description || '').trim();
    mText.textContent = bio;
    mText.style.display = bio ? '' : 'none';

    mLinks.innerHTML = '';
    if (person.scholar) mLinks.appendChild(externalLink(person.scholar.url, person.scholar.label || 'Google Scholar'));
    if (person.linkedin) mLinks.appendChild(externalLink(person.linkedin, 'LinkedIn'));

    modal.classList.add('open');
    modal.setAttribute('aria-hidden', 'false');
    document.body.style.overflow = 'hidden';
    behind().forEach((el) => { el.inert = true; });
    mClose.focus({ preventScroll: true });
  }

  function closeModal() {
    modal.classList.remove('open');
    modal.setAttribute('aria-hidden', 'true');
    document.body.style.overflow = '';
    behind().forEach((el) => { el.inert = false; });
    if (opener && opener.focus) opener.focus({ preventScroll: true });
  }

  mClose.addEventListener('click', closeModal);
  document.getElementById('bio-modal-overlay').addEventListener('click', closeModal);
  document.addEventListener('keydown', (e) => {
    if (!modal.classList.contains('open')) return;
    if (e.key === 'Escape') closeModal();
    else if (e.key === 'Tab') {
      // Keep focus inside the bio while it is open.
      const f = Array.from(modal.querySelectorAll('button, a[href]'));
      const first = f[0], last = f[f.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
  });

  /* ---- Sections, each listed in the sidebar index ---- */
  const groups = [];
  const addGroup = (id, title) => {
    const el = document.createElement('section');
    el.className = 'people-group';
    el.id = id;
    el.innerHTML = `<h2 class="people-group-title">${title}</h2>`;
    peopleSection.appendChild(el);
    groups.push({ id, title, el });
    return el;
  };

  // A portrait still on its way eases in when it arrives, instead of popping.
  // A person may carry "focus" (an object-position) if the default crop misses the face.
  const settle = (root, person) => {
    const img = root.querySelector('img');
    withFallback(img, person.image);
    if (person.focus) img.style.objectPosition = person.focus;
    if (!img.complete) {
      img.classList.add('is-loading');
      const arrived = () => img.classList.remove('is-loading');
      img.addEventListener('load', arrived, { once: true });
      img.addEventListener('error', arrived, { once: true });
    }
  };

  /* ---- The PI, with the bio in full ---- */
  if (data.labDirector) {
    const pi = data.labDirector;
    const el = addGroup('principal-investigator', pi.title || 'Principal Investigator');
    const card = document.createElement('div');
    card.className = 'pi-card';
    card.innerHTML = `
      <div class="person-photo person-photo-lg">
        <img src="${small(pi.image)}" alt="${pi.alt || pi.name}" width="480" height="600" decoding="async">
      </div>
      <div class="pi-body">
        <h3>${pi.name}</h3>
        ${pi.description ? `<p class="pi-bio">${pi.description}</p>` : ''}
      </div>`;
    if (pi.scholar) {
      card.querySelector('.pi-body').appendChild(externalLink(pi.scholar.url, pi.scholar.label || 'Google Scholar'));
    }
    settle(card, pi);
    el.appendChild(card);
  }

  /* ---- One section per role ---- */
  const isAlumni = (s) => s.title.toLowerCase() === 'alumni';
  const slug = (t) => t.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

  data.sections
    .filter((s) => !isAlumni(s))
    .sort((a, b) => SECTION_ORDER.indexOf(a.title.toLowerCase()) - SECTION_ORDER.indexOf(b.title.toLowerCase()))
    .forEach((section) => {
      const el = addGroup(slug(section.title), section.title);
      const grid = document.createElement('div');
      grid.className = 'people-grid';

      section.people.forEach((p) => {
        // In the modal: the person's own role (e.g. "MD-PhD Student"), else the section's.
        const person = { ...p, title: p.role || section.title.replace(/Students?$/i, 'Student') };
        const card = document.createElement('div');
        card.className = 'person-card';
        const clickable = (person.description && person.description.trim()) || person.scholar || person.linkedin;
        // With a bio behind it the portrait is a real button (keyboard and screen reader reachable).
        const photo = clickable
          ? `<button class="person-photo is-clickable" type="button" aria-label="About ${person.name}">
               <img src="${small(person.image)}" alt="" width="400" height="500" loading="lazy" decoding="async">
             </button>`
          : `<div class="person-photo">
               <img src="${small(person.image)}" alt="${person.alt || person.name}" width="400" height="500" loading="lazy" decoding="async">
             </div>`;
        card.innerHTML = `
          ${photo}
          <h3>${person.name}</h3>
          ${p.role ? `<p class="person-title">${p.role}</p>` : ''}`;
        if (clickable) card.querySelector('.person-photo').addEventListener('click', (e) => openModal(person, e.currentTarget));
        settle(card, person);
        grid.appendChild(card);
      });

      el.appendChild(grid);
    });

  /* ---- Collaborators (linked names) ---- */
  if (Array.isArray(data.collaborators) && data.collaborators.length) {
    const el = addGroup('collaborators', 'Collaborators');
    const list = document.createElement('div');
    list.className = 'collaborators-list';
    data.collaborators.forEach((c) => {
      const a = document.createElement('a');
      a.className = 'collaborator-link';
      a.href = c.url;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.textContent = c.name;
      list.appendChild(a);
    });
    el.appendChild(list);
  }

  /* ---- Alumni ---- */
  const alumniSection = data.sections.find(isAlumni);
  if (alumniSection) {
    const el = addGroup('alumni', alumniSection.title);
    const wrap = document.createElement('div');
    wrap.className = 'grouped-list-wrapper';
    alumniSection.groups.forEach((group) => {
      const div = document.createElement('div');
      div.className = 'alumni-group';
      div.innerHTML = `<h3 class="alumni-group-title">${group.category}</h3>`;
      group.people.forEach((person) => {
        const name = document.createElement('p');
        name.className = 'alumni-name';
        name.textContent = person.note ? `${person.name} (${person.note})` : person.name;
        div.appendChild(name);
      });
      wrap.appendChild(div);
    });
    el.appendChild(wrap);
  }

  /* ---- Sidebar index: one link per section, the one in view marked ---- */
  if (index) {
    const links = groups.map((g) => {
      const li = document.createElement('li');
      const a = document.createElement('a');
      a.href = `#${g.id}`;
      a.textContent = g.title;
      li.appendChild(a);
      index.appendChild(li);
      return a;
    });

    let ticking = false;
    let chosen = -1;      // a section just picked from the index stays marked until the reader scrolls
    // Where a section lands when its index link is followed (its scroll margin), plus a little.
    const line = (parseFloat(getComputedStyle(groups[0].el).scrollMarginTop) || 96) + 8;
    const mark = () => {
      ticking = false;
      // The last section whose top has reached that line.
      let current = 0;
      groups.forEach((g, i) => { if (g.el.getBoundingClientRect().top <= line) current = i; });
      // At the very bottom, the last section is the one in view.
      if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2) current = groups.length - 1;
      // The last sections cannot scroll up to the line, so a picked one is taken at its word.
      if (chosen >= 0) current = chosen;
      links.forEach((a, i) => (i === current ? a.setAttribute('aria-current', 'true') : a.removeAttribute('aria-current')));
    };
    links.forEach((a, i) => a.addEventListener('click', (e) => {
      chosen = i;
      mark();
      // Glide there rather than jump, and keep the address in step.
      if (window.glideTo && !(e.metaKey || e.ctrlKey || e.shiftKey)) {
        e.preventDefault();
        window.glideTo(groups[i].el);
        history.replaceState(null, '', `#${groups[i].id}`);
      }
    }));
    ['wheel', 'touchmove', 'keydown'].forEach((type) =>
      window.addEventListener(type, () => { chosen = -1; }, { passive: true }));
    window.addEventListener('scroll', () => { if (!ticking) { ticking = true; requestAnimationFrame(mark); } }, { passive: true });
    window.addEventListener('resize', mark);
    mark();
  }

  // Arrived with a section in the address (e.g. /people/#alumni): go to it now that it exists.
  if (location.hash.length > 1) {
    let id = location.hash.slice(1);
    try { id = decodeURIComponent(id); } catch (e) { /* a malformed address: use it as typed */ }
    const target = document.getElementById(id);
    if (target) target.scrollIntoView();
  }
}

loadPeoplePage().catch((error) => {
  console.error('Failed to load people page data:', error);
  const section = document.getElementById('people-section');
  if (section && !section.children.length) {
    section.innerHTML = '<p class="load-error">The team list could not be loaded just now. Please refresh the page to try again.</p>';
  }
});
