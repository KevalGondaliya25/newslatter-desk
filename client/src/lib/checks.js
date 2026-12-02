// Real-time quality checks that run in the browser. The server repeats them on submit.

export const wordCount = (s = '') => (s.trim().match(/\S+/g) || []).length;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Read size and blur score from a photo. Same method as the server (Laplacian variance at 512px). */
export async function analysePhoto(file) {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const width = bitmap.width;
  const height = bitmap.height;
  const scale = Math.min(1, 512 / Math.max(width, height));
  const w = Math.max(3, Math.round(width * scale));
  const h = Math.max(3, Math.round(height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(bitmap, 0, 0, w, h);
  bitmap.close?.();
  const px = ctx.getImageData(0, 0, w, h).data;
  const g = new Float32Array(w * h);
  for (let i = 0, j = 0; i < px.length; i += 4, j++) {
    g[j] = Math.round(0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2]);
  }
  let sum = 0;
  let sumSq = 0;
  let n = 0;
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      const lap = g[i - w] + g[i + w] + g[i - 1] + g[i + 1] - 4 * g[i];
      sum += lap;
      sumSq += lap * lap;
      n++;
    }
  }
  const mean = n ? sum / n : 0;
  return { width, height, blurScore: Math.round(n ? sumSq / n - mean * mean : 0) };
}

// ---------- Names ----------

function levenshtein(a, b) {
  const m = a.length;
  const n = b.length;
  const d = Array.from({ length: m + 1 }, (_, i) => [i, ...Array(n).fill(0)]);
  for (let j = 1; j <= n; j++) d[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
  }
  return d[m][n];
}
const norm = (s) => s.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim();
const maxDist = (s) => (s.length <= 6 ? 1 : s.length <= 14 ? 2 : 3);

const titleCase = (s) =>
  s
    .trim()
    .replace(/\s+/g, ' ')
    .split(' ')
    .map((w) => w.split('-').map((p) => (p ? p[0].toUpperCase() + p.slice(1) : p)).join('-'))
    .join(' ');

/**
 * Check one name the contributor typed.
 * Returns null if fine, or { message, fix } where fix is the suggested correction.
 */
export function checkName(name, knownNames, confirmed = []) {
  const raw = name.trim();
  if (!raw) return null;
  if (confirmed.includes(raw)) return null;
  if (/\d/.test(raw)) return { message: `"${raw}" contains numbers.`, fix: null };
  const n = norm(raw);
  const exact = knownNames.find((k) => norm(k) === n);
  if (exact) return exact === raw ? null : { message: `Use the correct spelling: "${exact}".`, fix: exact };
  let best = null;
  for (const k of knownNames) {
    const dist = levenshtein(n, norm(k));
    if (dist <= maxDist(n) && (!best || dist < best.dist)) best = { k, dist };
  }
  if (best) return { message: `"${raw}" may be misspelt. Did you mean "${best.k}"?`, fix: best.k, confirmable: true };
  if (raw.split(/\s+/).some((w) => w[0] !== w[0].toUpperCase())) {
    return { message: `Check capitalisation of "${raw}".`, fix: titleCase(raw) };
  }
  if (!raw.includes(' ')) return { message: `Give a full name for "${raw}" (first and last name).`, fix: null, confirmable: true };
  return null;
}

/** Find near-misses of known names inside free text such as a caption. */
export function findMisspeltNamesInText(text, knownNames, confirmed = []) {
  const out = [];
  if (!text) return out;
  const tokens = [...text.matchAll(/[\p{L}'-]+/gu)];
  for (const k of knownNames) {
    const kn = norm(k);
    const size = kn.split(' ').length;
    for (let i = 0; i + size <= tokens.length; i++) {
      const start = tokens[i].index;
      const last = tokens[i + size - 1];
      const end = last.index + last[0].length;
      const phrase = text.slice(start, end);
      if (phrase[0] !== phrase[0].toUpperCase()) continue; // only look at capitalised words
      const pn = norm(phrase);
      if (pn === kn || Math.abs(pn.length - kn.length) > 2 || pn[0] !== kn[0]) continue; // cheap filters first
      if (confirmed.includes(phrase)) continue;
      const dist = levenshtein(pn, kn);
      if (dist > 0 && dist <= maxDist(kn) && !out.some((o) => o.phrase === phrase)) {
        out.push({ phrase, suggestion: k }); // one entry per misspelling, even if repeated
      }
    }
  }
  return out;
}

// ---------- Whole form ----------

/**
 * Returns a list of issues: { id, field, message, fix?, confirm? }
 * fix/confirm are callbacks the UI can attach to one-click buttons.
 */
export function checkForm(form, photos, cfg) {
  const r = cfg.rules;
  const known = cfg.knownNames || [];
  const confirmed = form.confirmedNames || [];
  const issues = [];
  const seen = new Set();
  const add = (field, message, extra = {}) => {
    const id = `${field}:${message}`;
    if (seen.has(id)) return;
    seen.add(id);
    issues.push({ id, field, message, ...extra });
  };

  if (!form.contributorName.trim()) add('contributorName', 'Add your name.');
  if (!form.contributorEmail.trim()) add('contributorEmail', 'Add your email address.');
  else if (!EMAIL_RE.test(form.contributorEmail.trim())) add('contributorEmail', 'Email address looks invalid.');
  if (!form.title.trim()) add('title', 'Add a headline.');
  else if (form.title.trim().length < 10) add('title', 'Headline is too short (10+ characters).');
  if (!form.section) add('section', 'Choose a section.');
  if (!form.eventDate) add('eventDate', 'Add the date of the event.');
  if (!form.location.trim()) add('location', 'Add where it took place.');

  const wc = wordCount(form.story);
  if (!wc) add('story', 'Write your story.');
  else if (wc < r.minStoryWords) add('story', `Story is ${wc} words; at least ${r.minStoryWords} needed.`);
  else if (wc > r.maxStoryWords) add('story', `Story is ${wc} words; maximum is ${r.maxStoryWords}.`);
  findMisspeltNamesInText(form.story, known, confirmed).forEach((m) =>
    add('story', `Story: "${m.phrase}" may be misspelt. Did you mean "${m.suggestion}"?`, {
      fix: { type: 'replaceInStory', from: m.phrase, to: m.suggestion },
      confirm: m.phrase,
    }),
  );

  if (photos.length < r.minPhotos) add('photos', `Add at least ${r.minPhotos} photo${r.minPhotos > 1 ? 's' : ''}.`);
  if (photos.length > r.maxPhotos) add('photos', `Remove photos: maximum is ${r.maxPhotos}.`);

  photos.forEach((p, i) => {
    const L = `Photo ${i + 1}`;
    const f = `photo.${p.key}`;
    if (p.status === 'analysing') add(f, `${L}: still checking…`);
    if (p.status === 'error') add(f, `${L}: can't be read. Please use JPG or PNG.`);
    if (p.status === 'ok') {
      const kb = p.file.size / 1024;
      if (r.minFileKb > 0 && kb < r.minFileKb) add(f, `${L}: file is too small (${Math.round(kb)} KB). Send the original, not a WhatsApp or screenshot copy.`);
      if (kb > r.maxFileMb * 1024) add(f, `${L}: file is over ${r.maxFileMb} MB.`);
      if (r.minLongEdgePx > 0 && Math.max(p.width, p.height) < r.minLongEdgePx) {
        add(f, `${L}: ${p.width}×${p.height}px is too small for print. Long edge must be ${r.minLongEdgePx}px+.`);
      }
      if (p.blurScore < r.blurThreshold && !(r.allowBlurOverride && p.blurOverride)) {
        add(f, `${L}: looks blurred or out of focus. Please choose a sharper photo.`, {
          blurOverride: r.allowBlurOverride ? p.key : undefined,
        });
      }
    }
    if (p.caption.trim().length === 0) add(`${f}.caption`, `${L}: add a caption.`);
    else if (p.caption.trim().length < r.minCaptionChars) add(`${f}.caption`, `${L}: caption is too short. Say who, what and where.`);
    if (!p.credit.trim()) add(`${f}.credit`, `${L}: add the photographer's name.`);
    else {
      const c = checkName(p.credit, known, confirmed);
      if (c) add(`${f}.credit`, `${L} credit: ${c.message}`, { fix: c.fix ? { type: 'photoField', key: p.key, prop: 'credit', to: c.fix } : null, confirm: c.confirmable ? p.credit.trim() : null });
    }
    p.people.forEach((name, j) => {
      const c = checkName(name, known, confirmed);
      if (c) add(`${f}.people`, `${L} people: ${c.message}`, { fix: c.fix ? { type: 'person', key: p.key, index: j, to: c.fix } : null, confirm: c.confirmable ? name.trim() : null });
    });
    findMisspeltNamesInText(p.caption, known, confirmed).forEach((m) =>
      add(`${f}.caption`, `${L} caption: "${m.phrase}" may be misspelt. Did you mean "${m.suggestion}"?`, {
        fix: { type: 'replaceInCaption', key: p.key, from: m.phrase, to: m.suggestion },
        confirm: m.phrase,
      }),
    );
  });

  return issues;
}
