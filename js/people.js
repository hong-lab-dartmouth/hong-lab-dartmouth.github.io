/* People page: one unified team grid (PI first, then PhD -> Medical ->
   Undergraduate) plus the alumni list, all from data/people.json.
   A photo with a bio behind it is a button that opens the bio modal
   (bio + scholar link); the modal takes focus and gives it back. */

const SECTION_ORDER = ['phd students', 'medical students', 'undergraduate students'];

async function loadPeoplePage() {
  const res = await fetch('/data/people.json', { cache: 'no-store' });
  const data = await res.json();
  const peopleSection = document.getElementById('people-section');

  /* ---- Bio modal ---- */
  const modal = document.getElementById('bio-modal');
  const mImage = document.getElementById('bio-modal-image');
  const mName = document.getElementById('bio-modal-name');
  const mTitle = document.getElementById('bio-modal-title');
  const mText = document.getElementById('bio-modal-text');
  const mLinks = document.getElementById('bio-modal-links');

  const mClose = document.getElementById('bio-modal-close');
  let opener = null;

  function openModal(person) {
    opener = document.activeElement;
    mImage.src = person.image;
    mImage.alt = person.alt || person.name;
    mName.textContent = person.name;

    mTitle.textContent = person.title || '';
    mTitle.style.display = person.title ? '' : 'none';

    const bio = (person.description || '').trim();
    mText.textContent = bio;
    mText.style.display = bio ? '' : 'none';

    mLinks.innerHTML = '';
    if (person.scholar) {
      const a = document.createElement('a');
      a.href = person.scholar.url;
      a.textContent = person.scholar.label || 'Google Scholar';
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.className = 'scholar-link';
      mLinks.appendChild(a);
    }
    if (person.linkedin) {
      const a = document.createElement('a');
      a.href = person.linkedin;
      a.textContent = 'LinkedIn';
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.className = 'scholar-link';
      mLinks.appendChild(a);
    }

    modal.classList.add('open');
    modal.setAttribute('aria-hidden', 'false');
    document.body.style.overflow = 'hidden';
    mClose.focus({ preventScroll: true });
  }

  function closeModal() {
    modal.classList.remove('open');
    modal.setAttribute('aria-hidden', 'true');
    document.body.style.overflow = '';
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

  /* ---- Build the unified team list ---- */
  const isAlumni = (s) => s.title.toLowerCase() === 'alumni';
  const team = data.sections
    .filter((s) => !isAlumni(s))
    .sort((a, b) => SECTION_ORDER.indexOf(a.title.toLowerCase()) - SECTION_ORDER.indexOf(b.title.toLowerCase()))
    // A person's own "role" (e.g. "MD-PhD Student") overrides the section's.
    .flatMap((s) => s.people.map((p) => ({ ...p, title: p.role || s.title.replace(/Students?$/i, 'Student') })));

  if (data.labDirector) {
    team.unshift({ ...data.labDirector, title: data.labDirector.title || 'Principal Investigator' });
  }

  const grid = document.createElement('div');
  grid.className = 'people-grid';

  team.forEach((person) => {
    const card = document.createElement('div');
    card.className = 'person-card';
    const clickable = (person.description && person.description.trim()) || person.scholar || person.linkedin;
    // With a bio behind it the photo is a real button (keyboard and screen reader reachable).
    const photo = clickable
      ? `<button class="person-photo is-clickable" type="button" aria-label="About ${person.name}">
           <img src="${person.image}" alt="" loading="lazy" decoding="async">
         </button>`
      : `<div class="person-photo">
           <img src="${person.image}" alt="${person.alt || person.name}" loading="lazy" decoding="async">
         </div>`;
    card.innerHTML = `
      ${photo}
      <h2>${person.name}</h2>
      ${person.title ? `<p class="person-title">${person.title}</p>` : ''}`;
    if (clickable) card.querySelector('.person-photo').addEventListener('click', () => openModal(person));

    // A photo still on its way eases in when it arrives, instead of popping.
    const img = card.querySelector('img');
    if (!img.complete) {
      img.classList.add('is-loading');
      const arrived = () => img.classList.remove('is-loading');
      img.addEventListener('load', arrived, { once: true });
      img.addEventListener('error', arrived, { once: true });
    }
    grid.appendChild(card);
  });

  peopleSection.appendChild(grid);

  /* ---- Collaborators (linked names, above alumni) ---- */
  if (Array.isArray(data.collaborators) && data.collaborators.length) {
    const wrap = document.createElement('div');
    wrap.className = 'side-by-side-lists collaborators-block';
    wrap.innerHTML = '<h2 class="page-title">Collaborators</h2>';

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
    wrap.appendChild(list);
    peopleSection.appendChild(wrap);
  }

  /* ---- Alumni ---- */
  const alumniSection = data.sections.find(isAlumni);
  if (alumniSection) {
    const wrap = document.createElement('div');
    wrap.className = 'side-by-side-lists';
    wrap.innerHTML = `<h2 class="page-title">${alumniSection.title}</h2>`;

    const groups = document.createElement('div');
    groups.className = 'grouped-list-wrapper';
    alumniSection.groups.forEach((group) => {
      const div = document.createElement('div');
      div.className = 'alumni-group';
      div.innerHTML = `<h2 class="alumni-group-title">${group.category}</h2>`;
      group.people.forEach((person) => {
        const name = document.createElement('p');
        name.className = 'alumni-name';
        name.textContent = person.note ? `${person.name} (${person.note})` : person.name;
        div.appendChild(name);
      });
      groups.appendChild(div);
    });
    wrap.appendChild(groups);
    peopleSection.appendChild(wrap);
  }
}

loadPeoplePage().catch((error) => console.error('Failed to load people page data:', error));
