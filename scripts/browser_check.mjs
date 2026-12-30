#!/usr/bin/env node
// Opens every page of the site in headless Chrome, reports what only a browser
// can show (script errors, failed requests, overflow, broken images, empty
// JS-rendered sections) and saves screenshots to look at.
//
// Node built-ins only, on purpose: the site has no dependencies and no build
// step, so checking it must not introduce either. Needs Node 22+ and Chrome.

import { spawn } from 'node:child_process';
import { createReadStream, existsSync, readFileSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, realpath, rm, stat, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { delimiter, dirname, extname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

/* ---- What each page must have rendered ----
   Most of the site is drawn in the browser from data/, so a page whose script
   failed quietly still looks "valid". Each row is [CSS selector, minimum count].
   The minimums sit a little under today's numbers so ordinary edits pass; if a
   list shrinks on purpose or a class is renamed, change the row here.
   The homepage's papers need no row: the strip should hold every paper with an
   "image" in data/publications.json, and the lists every one with an "area". */
const EXPECT = {
  '/': [
    ['.area-band', 5],                                // the research areas, in the page itself
  ],
  '/people/': [['.person-card, .pi-card', 15]],       // js/people.js
  '/publications/': [['.pub-item', 40]],              // js/publications.js
  '/software/': [['.tool-card', 1]],                  // js/software.js
};

// Widths tried for sideways scroll, besides the two photographed.
const SWEEP_WIDTHS = [320, 360, 414, 480, 600, 768, 834, 1024, 1180, 1280, 1680, 1920];

const VIEWPORTS = [
  { name: 'desktop', width: 1440, height: 900, mobile: false },
  { name: 'phone', width: 390, height: 844, mobile: true },
];
const MISSING = '/definitely-missing/';   // exercises 404.html
const LOAD_CAP = 15_000;                  // load + network quiet, per page
const PAGE_CAP = 40_000;                  // everything for one page at one viewport
const RUN_CAP = 240_000;
const FULL_SHOT_MAX = 6000;

const USAGE = `Usage: node scripts/browser_check.mjs [options]

  --only <path>   check only this page, e.g. --only /people/ (repeatable)
  --no-shots      do not save screenshots
  --out <dir>     screenshot directory (default: .screenshots/ in the repo)
  --quiet         print only findings and the summary
  --help          show this message

Chrome is taken from CHROME_PATH, the macOS app, or PATH.
Exit status: 0 no errors, 1 errors found, 2 could not run.`;

const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

class SetupError extends Error {}

function parseArgs(argv) {
  const opts = { only: [], shots: true, out: join(ROOT, '.screenshots'), quiet: false, help: false };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    const value = () => {
      const v = argv[++i];
      if (v === undefined || v.startsWith('--')) throw new SetupError(`${arg} needs a value`);
      return v;
    };
    if (arg === '--only') opts.only.push(`/${value()}/`.replace(/\/{2,}/g, '/'));
    else if (arg === '--no-shots') opts.shots = false;
    else if (arg === '--out') opts.out = resolve(value());
    else if (arg === '--quiet') opts.quiet = true;
    else if (arg === '--help' || arg === '-h') opts.help = true;
    else throw new SetupError(`unknown option: ${arg}\n${USAGE}`);
  }
  return opts;
}

/* ---- Static server, behaving like GitHub Pages where it matters ---- */

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp',
  '.woff2': 'font/woff2', '.ico': 'image/x-icon', '.xml': 'application/xml',
  '.txt': 'text/plain; charset=utf-8',
};

async function startServer() {
  const root = await realpath(ROOT);
  const inside = (p) => p === root || p.startsWith(root + sep);

  const send = (res, status, file) => {
    // no-store so that every page load requests, and therefore reports, its own files.
    res.writeHead(status, {
      'Content-Type': TYPES[extname(file).toLowerCase()] || 'application/octet-stream',
      'Cache-Control': 'no-store',
    });
    createReadStream(file).on('error', () => res.destroy()).pipe(res);
  };

  const server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://localhost');
      let file = join(root, decodeURIComponent(url.pathname));
      if (!inside(file)) throw new Error('outside the root');
      let info = await stat(file);
      if (info.isDirectory()) {
        // Without the redirect, a page's relative links would resolve one level up.
        if (!url.pathname.endsWith('/')) {
          res.writeHead(301, { Location: `${url.pathname}/${url.search}` });
          return res.end();
        }
        file = join(file, 'index.html');
        info = await stat(file);
      }
      // A symlink must not lead out of the repo either.
      if (!info.isFile() || !inside(await realpath(file))) throw new Error('not servable');
      send(res, 200, file);
    } catch {
      const notFound = join(root, '404.html');
      if (existsSync(notFound)) send(res, 404, notFound);
      else res.writeHead(404).end('Not found');
    }
  });

  await new Promise((done, fail) => server.once('error', fail).listen(0, '127.0.0.1', done));
  return { server, origin: `http://127.0.0.1:${server.address().port}` };
}

/* ---- Chrome and the DevTools Protocol ---- */

function findChrome() {
  if (process.env.CHROME_PATH) {
    if (existsSync(process.env.CHROME_PATH)) return process.env.CHROME_PATH;
    throw new SetupError(`CHROME_PATH does not exist: ${process.env.CHROME_PATH}`);
  }
  const mac = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
  if (existsSync(mac)) return mac;
  const dirs = (process.env.PATH || '').split(delimiter).filter(Boolean);
  for (const name of ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser']) {
    const hit = dirs.map((d) => join(d, name)).find((p) => existsSync(p));
    if (hit) return hit;
  }
  throw new SetupError('Chrome was not found. Install Google Chrome or Chromium, or set CHROME_PATH to the executable.');
}

async function launchChrome(state) {
  const binary = findChrome();
  state.profile = await mkdtemp(join(tmpdir(), 'browser-check-'));
  const args = [
    '--headless=new', '--remote-debugging-port=0', `--user-data-dir=${state.profile}`,
    '--hide-scrollbars', '--no-first-run', '--no-default-browser-check',
    // CI containers usually cannot create Chrome's sandbox; elsewhere keep it.
    ...(process.env.CI ? ['--no-sandbox'] : []),
    'about:blank',
  ];
  state.chrome = spawn(binary, args, { stdio: ['ignore', 'ignore', 'pipe'] });

  return new Promise((done, fail) => {
    let log = '';
    const giveUp = (why) => fail(new SetupError(`${why}\n${log.slice(-2000)}`));
    const timer = setTimeout(() => giveUp('Chrome did not open a DevTools port within 20 s.'), 20_000);
    state.chrome.once('error', (e) => { clearTimeout(timer); giveUp(`Chrome could not be started: ${e.message}`); });
    state.chrome.once('exit', (code) => { clearTimeout(timer); giveUp(`Chrome exited early (code ${code}).`); });
    // The listener stays on for the whole run so the pipe never fills up.
    state.chrome.stderr.on('data', (chunk) => {
      if (log.length > 20_000) return;
      log += chunk;
      const match = log.match(/DevTools listening on (ws:\/\/\S+)/);
      if (match) { clearTimeout(timer); done(match[1]); }
    });
  });
}

class CDP {
  #ws; #id = 0; #pending = new Map(); #listeners = new Map();

  static async connect(url) {
    const cdp = new CDP();
    cdp.#ws = new WebSocket(url);
    await new Promise((done, fail) => {
      cdp.#ws.addEventListener('open', done, { once: true });
      cdp.#ws.addEventListener('error', () => fail(new SetupError('Could not connect to Chrome.')), { once: true });
    });
    cdp.#ws.addEventListener('message', (e) => cdp.#receive(JSON.parse(e.data)));
    cdp.#ws.addEventListener('close', () => {
      for (const { fail, method } of cdp.#pending.values()) fail(new Error(`Chrome went away during ${method}`));
      cdp.#pending.clear();
    });
    return cdp;
  }

  #receive(message) {
    if (message.id !== undefined) {
      const waiting = this.#pending.get(message.id);
      if (!waiting) return;
      this.#pending.delete(message.id);
      if (message.error) waiting.fail(new Error(`${waiting.method}: ${message.error.message}`));
      else waiting.done(message.result);
    } else {
      this.#listeners.get(message.sessionId)?.(message.method, message.params);
    }
  }

  send(method, params = {}, sessionId, timeout = 10_000) {
    if (this.#ws.readyState !== WebSocket.OPEN) return Promise.reject(new Error(`no connection for ${method}`));
    const id = ++this.#id;
    return new Promise((done, fail) => {
      // A page stuck in a loop never answers; the timeout keeps the run moving.
      const timer = setTimeout(() => { this.#pending.delete(id); fail(new Error(`${method} timed out`)); }, timeout);
      this.#pending.set(id, {
        method,
        done: (r) => { clearTimeout(timer); done(r); },
        fail: (e) => { clearTimeout(timer); fail(e); },
      });
      this.#ws.send(JSON.stringify({ id, method, params, sessionId }));
    });
  }

  listen(sessionId, fn) { this.#listeners.set(sessionId, fn); }
  forget(sessionId) { this.#listeners.delete(sessionId); }
  close() { this.#ws.close(); }
}

/* ---- Checks that run inside the page ----
   This function is sent to the browser as source text, so it must not refer to
   anything outside itself. */
function inspectPage(expectations, view) {
  const findings = [];
  const add = (level, message) => findings.push({ level, message });
  const describe = (el) => {
    const id = el.id ? `#${el.id}` : '';
    const classes = [...el.classList].map((c) => `.${c}`).join('');
    return `${el.tagName.toLowerCase()}${id}${classes}`;
  };
  const where = (el) => {
    const hint = el.getAttribute('href') || el.getAttribute('src');
    return `${describe(el)}${hint ? ` (${hint.slice(0, 80)})` : ''}`;
  };
  const ariaHidden = (el) => !!el.closest('[aria-hidden="true"]');
  const shown = (el) => el.checkVisibility({ visibilityProperty: true });

  // Horizontal overflow
  const root = document.documentElement;
  if (root.scrollWidth > root.clientWidth + 1) {
    // Something inside its own scrolling or clipping box cannot widen the page.
    const contained = (el) => {
      for (let p = el.parentElement; p && p !== document.body && p !== root; p = p.parentElement) {
        if (getComputedStyle(p).overflowX !== 'visible') return true;
      }
      return false;
    };
    const wide = [...document.body.querySelectorAll('*')]
      .map((el) => ({ el, box: el.getBoundingClientRect() }))
      .filter(({ el, box }) => box.width > 0 && box.right + window.scrollX > root.clientWidth + 1 && !contained(el))
      .sort((a, b) => b.box.width - a.box.width)
      .slice(0, 3)
      .map(({ el, box }) => `${describe(el)} ${Math.round(box.width)}px`);
    add('ERROR', `horizontal overflow: ${root.scrollWidth}px wide in a ${root.clientWidth}px viewport${wide.length ? `; widest: ${wide.join(', ')}` : ''}`);
  }

  // Images
  const suspects = [];
  for (const img of document.images) {
    const attr = img.getAttribute('src');
    if (attr === '') add('WARN', `<img> with an empty src: ${describe(img)}`);
    const source = img.currentSrc || attr;
    if (img.complete && img.naturalWidth === 0 && source && source !== location.href) suspects.push(img);
  }

  // Accessible names
  const nameFrom = (node) => {
    if (node.nodeType === Node.TEXT_NODE) return node.textContent.trim();
    if (node.nodeType !== Node.ELEMENT_NODE) return '';
    if (node.getAttribute('aria-hidden') === 'true') return '';
    const style = getComputedStyle(node);
    if (style.display === 'none' || style.visibility === 'hidden') return '';
    const label = (node.getAttribute('aria-label') || '').trim();
    if (label) return label;
    if (node.tagName === 'IMG') return (node.getAttribute('alt') || '').trim();
    if (node.tagName.toLowerCase() === 'svg') return (node.querySelector('title')?.textContent || '').trim();
    return [...node.childNodes].map(nameFrom).join(' ').trim();
  };
  const hasName = (el) => {
    if ((el.getAttribute('aria-label') || '').trim() || (el.getAttribute('title') || '').trim()) return true;
    const by = (el.getAttribute('aria-labelledby') || '').split(/\s+/).filter(Boolean);
    if (by.some((id) => document.getElementById(id)?.textContent.trim())) return true;
    if ([...(el.labels || [])].some((l) => l.textContent.trim())) return true;
    if (el.tagName === 'INPUT') {
      if (el.type === 'submit' || el.type === 'reset') return true;   // the browser supplies one
      if (el.type === 'button') return !!el.value.trim();
      if (el.type === 'image') return !!el.alt.trim();
      return false;
    }
    // A select's options are its value, not its name.
    if (el.tagName === 'SELECT' || el.tagName === 'TEXTAREA') return false;
    return !![...el.childNodes].map(nameFrom).join('').trim();
  };
  const controls = 'a[href], button, [role=button], input:not([type=hidden]), select, textarea';
  for (const el of document.querySelectorAll(controls)) {
    if (!ariaHidden(el) && shown(el) && !hasName(el)) add('ERROR', `no accessible name: ${where(el)}`);
  }

  // Headings
  const headings = [...document.querySelectorAll('h1, h2, h3, h4, h5, h6')]
    .filter((h) => !ariaHidden(h) && shown(h));
  const h1s = headings.filter((h) => h.tagName === 'H1').length;
  if (h1s !== 1) add('ERROR', h1s ? `${h1s} visible h1 headings` : 'no visible h1');
  let previous = 0;
  for (const h of headings) {
    const level = Number(h.tagName[1]);
    if (previous && level > previous + 1) {
      add('WARN', `heading level skips from h${previous} to h${level}: "${h.textContent.trim().slice(0, 60)}"`);
    }
    previous = level;
  }

  // ---- Design measurements. These are warnings: each is a published
  // guideline with a number attached, and a person decides what to do.
  const seen = new Set();
  const warnOnce = (message) => { if (!seen.has(message)) { seen.add(message); add('WARN', message); } };
  const snippet = (el) => `"${el.textContent.trim().replace(/\s+/g, ' ').slice(0, 40)}"`;
  const textElements = [...document.body.querySelectorAll('*')].filter((el) =>
    !['SCRIPT', 'STYLE', 'NOSCRIPT', 'OPTION'].includes(el.tagName) &&
    [...el.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && n.textContent.trim().length > 1) &&
    !ariaHidden(el) && shown(el) && !el.closest('[disabled]'));

  // Contrast (WCAG 2.x AA, 1.4.3): 4.5:1, or 3:1 for large text. Colours are
  // read as the browser computed them; text set over a photograph cannot be
  // measured this way and is skipped.
  const parse = (c) => {
    const m = c.match(/^rgba?\(([^)]+)\)$/);
    if (!m) return null;
    const [r, g, b, a = 1] = m[1].split(/[\s,/]+/).filter(Boolean).map(Number);
    return { r, g, b, a };
  };
  const over = (top, under) => ({
    r: top.r * top.a + under.r * (1 - top.a), g: top.g * top.a + under.g * (1 - top.a),
    b: top.b * top.a + under.b * (1 - top.a), a: 1,
  });
  const luminance = ({ r, g, b }) => {
    const f = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
  };
  const hex = ({ r, g, b }) => '#' + [r, g, b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('').toUpperCase();
  const backgroundBehind = (el) => {
    // Paint the ancestors' backgrounds from the page up to the element.
    const chain = [];
    for (let n = el; n; n = n.parentElement) chain.unshift(n);
    let colour = { r: 255, g: 255, b: 255, a: 1 };
    for (const n of chain) {
      const style = getComputedStyle(n);
      if (style.backgroundImage !== 'none') return null;
      const layer = parse(style.backgroundColor);
      if (!layer) return null;
      if (layer.a > 0) colour = over(layer, colour);
    }
    return colour;
  };
  const sampled = new Map();
  for (const el of textElements) {
    const style = getComputedStyle(el);
    const key = `${describe(el)}|${style.color}|${style.fontSize}|${style.fontWeight}`;
    if (sampled.has(key)) continue;
    sampled.set(key, true);
    const box = el.getBoundingClientRect();
    if (box.width < 2 || box.height < 2) continue;                    // visually hidden
    const size = parseFloat(style.fontSize);
    if (size < 12) warnOnce(`text smaller than 12px (${size}px): ${describe(el)} ${snippet(el)}`);
    // The homepage banner (and the header while it floats over it) and the
    // photo viewer set text over a picture, where the ancestors' colours are
    // not what is behind it.
    if (el.closest('.hero, .lightbox, .site-header.is-over-hero')) continue;
    // Caught mid-fade (the slideshow's caption between two photos).
    if (el.getAnimations().some((a) => a.playState === 'running')) continue;
    const text = parse(style.color);
    const behind = backgroundBehind(el);
    if (!text || !behind) continue;
    let alpha = text.a;
    for (let n = el; n; n = n.parentElement) alpha *= parseFloat(getComputedStyle(n).opacity);
    if (alpha < 0.02) continue;                                       // not showing at all
    const shownColour = over({ ...text, a: alpha }, behind);
    const [hi, lo] = [luminance(shownColour), luminance(behind)].sort((a, b) => b - a);
    const ratio = (hi + 0.05) / (lo + 0.05);
    const large = size >= 24 || (size >= 18.66 && Number(style.fontWeight) >= 700);
    const need = large ? 3 : 4.5;
    if (ratio < need - 0.005) {
      warnOnce(`low contrast ${ratio.toFixed(2)}:1 (AA needs ${need}): ${describe(el)} ${snippet(el)}, ${hex(shownColour)} on ${hex(behind)}`);
    }
  }

  // Tap targets (WCAG 2.2 AA, 2.5.8): 24 by 24 CSS px, unless the target is a
  // link in a sentence or has that much room to itself. Phones only.
  if (view.phone) {
    const targets = [...document.querySelectorAll(controls)]
      .filter((el) => !ariaHidden(el) && shown(el))
      .map((el) => ({ el, box: el.getBoundingClientRect() }))
      .filter(({ box }) => box.width > 0 && box.height > 0);
    const grown = (box) => {
      const w = Math.max(box.width, 24), h = Math.max(box.height, 24);
      const cx = box.left + box.width / 2, cy = box.top + box.height / 2;
      return { left: cx - w / 2, right: cx + w / 2, top: cy - h / 2, bottom: cy + h / 2 };
    };
    const touch = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
    for (const t of targets) {
      if (t.box.width >= 24 && t.box.height >= 24) continue;
      const inSentence = getComputedStyle(t.el).display === 'inline' &&
        t.el.parentElement.textContent.trim().length > t.el.textContent.trim().length + 20;
      if (inSentence) continue;
      const crowded = targets.some((o) => o !== t && !t.el.contains(o.el) && !o.el.contains(t.el) && touch(grown(t.box), grown(o.box)));
      if (crowded) {
        warnOnce(`small tap target ${Math.round(t.box.width)}x${Math.round(t.box.height)}px with another close by: ${where(t.el)}`);
      }
    }
  }

  // Line length: past about 90 characters a line, the eye loses its place
  // coming back to the left edge. Wide screens only, and running text only:
  // a reference line such as a paper's author list is scanned, not read.
  if (!view.phone) {
    for (const el of document.querySelectorAll('p')) {
      const length = el.textContent.trim().length;
      if (length < 240 || ariaHidden(el) || !shown(el)) continue;
      const style = getComputedStyle(el);
      if (parseFloat(style.fontSize) < 15) continue;
      const lineHeight = parseFloat(style.lineHeight) || parseFloat(style.fontSize) * 1.5;
      const lines = Math.max(1, Math.round(el.getBoundingClientRect().height / lineHeight));
      const perLine = Math.round(length / lines);
      if (lines > 1 && perLine > 90) warnOnce(`long lines, about ${perLine} characters each: ${describe(el)} ${snippet(el)}`);
    }
  }

  // Rendered content
  for (const [selector, min] of expectations) {
    const count = document.querySelectorAll(selector).length;
    if (count < min) add('ERROR', `expected at least ${min} of "${selector}", found ${count}`);
  }

  // An SVG without an intrinsic size also has naturalWidth 0, so let decoding decide.
  return Promise.all(suspects.map((img) => Promise.race([
    img.decode().catch(() => add('ERROR', `broken image: ${where(img)}`)),
    new Promise((done) => setTimeout(done, 2000)),
  ]))).then(() => findings);
}

/* ---- One page at one viewport ---- */

async function checkPage(cdp, { origin, path, viewport, expectations, shots, out, targets }) {
  const findings = new Map();   // keyed by text, so a repeated failure is listed once
  const add = (level, message) => findings.set(`${level} ${message}`, { level, message });
  const url = origin + path;
  const local = (u) => u.startsWith(`${origin}/`);
  const short = (u) => (local(u) ? u.slice(origin.length) : u);
  const inflight = new Map();
  let lastActivity = Date.now();
  let loaded = false;
  let shotCount = 0;

  const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' });
  targets.add(targetId);
  try {
    const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
    const send = (method, params, timeout) => cdp.send(method, params, sessionId, timeout);

    const failed = (u, why) => {
      if (u.startsWith('data:') || u.startsWith('blob:')) return;
      // Other hosts (web font, map tiles) may be unreachable offline; that is not the site's bug.
      add(local(u) ? 'ERROR' : 'WARN', `request failed: ${short(u)} (${why})`);
    };

    cdp.listen(sessionId, (method, p) => {
      if (method === 'Page.loadEventFired') loaded = true;
      else if (method === 'Network.requestWillBeSent') {
        inflight.set(p.requestId, p.request.url);
        lastActivity = Date.now();
      } else if (method === 'Network.responseReceived') {
        const { status, url: u } = p.response;
        if (status >= 400 && !(path === MISSING && u === url && status === 404)) failed(u, `HTTP ${status}`);
      } else if (method === 'Network.loadingFinished' || method === 'Network.loadingFailed') {
        const u = inflight.get(p.requestId);
        inflight.delete(p.requestId);
        lastActivity = Date.now();
        // Cancelled requests are the browser changing its mind, not a failure.
        if (u && p.errorText && !p.canceled) failed(u, p.errorText);
      } else if (method === 'Runtime.exceptionThrown') {
        const d = p.exceptionDetails;
        const text = (d.exception?.description || d.exception?.value || d.text || '').toString().split('\n')[0];
        add('ERROR', `uncaught exception: ${text}${d.url ? ` (${short(d.url)}:${d.lineNumber + 1})` : ''}`);
      } else if (method === 'Runtime.consoleAPICalled' && p.type === 'error') {
        const text = p.args.map((a) => (a.description ?? a.value ?? a.type).toString().split('\n')[0]).join(' ');
        add('ERROR', `console error: ${text}`);
      } else if (method === 'Log.entryAdded' && p.entry.level === 'error' && p.entry.source !== 'network') {
        // Network entries are skipped because the request events above report them with more detail.
        add('ERROR', `console error: ${p.entry.text}${p.entry.url ? ` (${short(p.entry.url)})` : ''}`);
      } else if (method === 'Page.javascriptDialogOpening') {
        add('ERROR', `page opened a ${p.type} dialog: ${p.message}`);
        send('Page.handleJavaScriptDialog', { accept: false }).catch(() => {});
      }
    });

    const evaluate = async (expression, timeout = 10_000) => {
      const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }, timeout);
      if (r.exceptionDetails) {
        throw new Error(`in-page check failed: ${r.exceptionDetails.exception?.description || r.exceptionDetails.text}`);
      }
      return r.result.value;
    };
    const quiet = async (deadline) => {
      while (Date.now() < deadline) {
        if (loaded && inflight.size === 0 && Date.now() - lastActivity >= 500) return true;
        await sleep(50);
      }
      return false;
    };
    const capture = async (suffix, params) => {
      const name = path === MISSING ? '404' : path.replace(/^\/|\/$/g, '').replaceAll('/', '-') || 'home';
      const { data } = await send('Page.captureScreenshot', { format: 'jpeg', quality: 80, ...params }, 20_000);
      await writeFile(join(out, `${name}-${viewport.name}${suffix}.jpg`), Buffer.from(data, 'base64'));
      shotCount++;
    };

    for (const domain of ['Page', 'Network', 'Runtime', 'Log']) await send(`${domain}.enable`);
    await send('Emulation.setDeviceMetricsOverride', {
      width: viewport.width, height: viewport.height, deviceScaleFactor: 1, mobile: viewport.mobile,
    });
    if (viewport.mobile) await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
    // Background tabs throttle timers and animation frames, which the page scripts use.
    await send('Page.bringToFront');

    const deadline = Date.now() + LOAD_CAP;
    lastActivity = Date.now();
    const navigation = await send('Page.navigate', { url }, LOAD_CAP);
    if (navigation.errorText) add('ERROR', `could not open the page: ${navigation.errorText}`);
    const settle = async () => {
      await evaluate('document.fonts.ready.then(() => true)', 5000)
        .catch(() => add('WARN', 'fonts were still loading after 5 s'));
      await sleep(600);
    };
    if (!(await quiet(deadline))) {
      if (!loaded) add('ERROR', `no load event within ${LOAD_CAP / 1000} s`);
      for (const u of inflight.values()) add('WARN', `still loading after ${LOAD_CAP / 1000} s: ${short(u)}`);
    }
    await settle();
    // An image decoded asynchronously can be missing from a capture (the
    // homepage panorama came out blank in the tall one, and a gallery tile
    // differed between identical runs), so finish decoding before each shot.
    const decodeImages = () => evaluate(`Promise.all([...document.images].map((i) => {
      i.decoding = 'sync';
      return i.complete && i.naturalWidth ? Promise.race([i.decode().catch(() => {}), new Promise((r) => setTimeout(r, 2000))]) : null;
    })).then(() => true)`);
    if (shots) {
      await decodeImages();
      await capture('');
    }

    // Scroll to the bottom in steps so that lazy images load and get checked too.
    await evaluate(`(async () => {
      const step = Math.max(200, innerHeight * 0.8);
      for (let y = 0, i = 0; y < document.documentElement.scrollHeight && i < 80; y += step, i++) {
        scrollTo({ top: y, behavior: 'instant' });
        await new Promise((done) => setTimeout(done, 100));
      }
      scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' });
    })()`, 15_000);
    await sleep(200);
    await quiet(Date.now() + 5000);
    await evaluate(`scrollTo({ top: 0, behavior: 'instant' })`);
    await settle();

    const inPage = await evaluate(`(${inspectPage})(${JSON.stringify(expectations)}, ${JSON.stringify({ phone: viewport.mobile })})`);
    for (const f of inPage) add(f.level, f.message);

    if (shots) {
      const height = await evaluate('document.documentElement.scrollHeight');
      await decodeImages();
      // Clip rather than resize the viewport: the homepage hero is sized in viewport units.
      await capture('-full', {
        captureBeyondViewport: true,
        clip: { x: 0, y: 0, width: viewport.width, height: Math.min(height, FULL_SHOT_MAX), scale: 1 },
      });
    }

    // Layouts break between the two sizes photographed, where a breakpoint is
    // a little off. Narrow and widen the same page and look for sideways scroll.
    if (viewport.name === 'desktop') {
      for (const width of SWEEP_WIDTHS) {
        await send('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: width < 700 });
        await sleep(200);
        const extra = await evaluate('document.documentElement.scrollWidth - document.documentElement.clientWidth');
        if (extra > 1) add('ERROR', `horizontal overflow of ${extra}px at ${width}px wide`);
      }
    }
  } catch (e) {
    add('ERROR', `check did not finish: ${e.message}`);
  } finally {
    await cdp.send('Target.closeTarget', { targetId }).catch(() => {});
    targets.delete(targetId);
  }
  return { findings: [...findings.values()], shotCount };
}

/* ---- The run ---- */

async function listPages(only) {
  const sitemap = await readFile(join(ROOT, 'sitemap.xml'), 'utf8')
    .catch(() => { throw new SetupError('sitemap.xml could not be read'); });
  const pages = [...sitemap.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/g)].map((m) => new URL(m[1]).pathname);
  if (!pages.length) throw new SetupError('sitemap.xml lists no pages');
  pages.push(MISSING);
  if (!only.length) return pages;
  const unknown = only.filter((p) => !pages.includes(p));
  if (unknown.length) throw new SetupError(`not in sitemap.xml: ${unknown.join(', ')}`);
  return pages.filter((p) => only.includes(p));
}

function expectationsFor(path, papers) {
  const rows = EXPECT[path] || [];
  if (path !== '/') return rows;
  return [...rows,                                    // js/home.js
    ['.paper-track li', papers.filter((p) => p.image).length],
    ['.area-papers li', papers.reduce((n, p) => n + [].concat(p.area || []).length, 0)]];
}

const state = { server: null, chrome: null, cdp: null, profile: null };
let cleaning = null;
function cleanup() {
  cleaning ||= (async () => {
    const { chrome, cdp, server, profile } = state;
    if (chrome && chrome.exitCode === null && chrome.signalCode === null && chrome.pid) {
      const exited = new Promise((done) => chrome.once('exit', done));
      // Ask nicely first so Chrome takes its helper processes with it.
      await cdp?.send('Browser.close', {}, undefined, 2000).catch(() => {});
      await Promise.race([exited, sleep(3000)]);
      if (chrome.exitCode === null && chrome.signalCode === null) {
        chrome.kill('SIGKILL');
        await Promise.race([exited, sleep(2000)]);
      }
    }
    cdp?.close();
    server?.closeAllConnections();
    server?.close();
    if (profile) await rm(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }).catch(() => {});
  })();
  return cleaning;
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) { console.log(USAGE); return 0; }
  if (typeof WebSocket === 'undefined') throw new SetupError('Node 22 or newer is needed.');

  const pages = await listPages(opts.only);
  let papers;
  try {
    papers = JSON.parse(readFileSync(join(ROOT, 'data/publications.json'), 'utf8')).years.flatMap((y) => y.items);
  } catch (e) {
    throw new SetupError(`data/publications.json could not be read: ${e.message}`);
  }
  if (opts.shots) await mkdir(opts.out, { recursive: true });

  const { server, origin } = await startServer();
  state.server = server;
  state.cdp = await CDP.connect(await launchChrome(state));

  const totals = { ERROR: 0, WARN: 0, shots: 0 };
  for (const path of pages) {
    for (const viewport of VIEWPORTS) {
      const targets = new Set();
      let timer;
      const result = await Promise.race([
        checkPage(state.cdp, {
          origin, path, viewport, targets, shots: opts.shots, out: opts.out,
          expectations: expectationsFor(path, papers),
        }),
        new Promise((done) => {
          timer = setTimeout(async () => {
            for (const targetId of targets) await state.cdp.send('Target.closeTarget', { targetId }).catch(() => {});
            done({ findings: [{ level: 'ERROR', message: `page took longer than ${PAGE_CAP / 1000} s` }], shotCount: 0 });
          }, PAGE_CAP);
        }),
      ]).finally(() => clearTimeout(timer));

      totals.shots += result.shotCount;
      for (const { level, message } of result.findings) {
        totals[level]++;
        console.log(`${level} ${path} [${viewport.name}]: ${message}`);
      }
      if (!result.findings.length && !opts.quiet) console.log(`ok ${path} [${viewport.name}]`);
    }
  }
  console.log(`browser_check: ${totals.ERROR} errors, ${totals.WARN} warnings, ${totals.shots} screenshots${opts.shots ? ` in ${opts.out}` : ''}`);
  return totals.ERROR ? 1 : 0;
}

for (const [signal, code] of [['SIGINT', 130], ['SIGTERM', 143]]) {
  process.once(signal, () => cleanup().then(() => process.exit(code)));
}
const runTimer = setTimeout(() => {
  console.error(`browser_check: gave up after ${RUN_CAP / 60_000} minutes; the run is incomplete`);
  cleanup().then(() => process.exit(2));
}, RUN_CAP);

let status = 2;
try {
  status = await main();
} catch (e) {
  console.error(`browser_check: ${e instanceof SetupError ? e.message : e.stack}`);
} finally {
  clearTimeout(runTimer);
  await cleanup();
}
process.exitCode = status;
