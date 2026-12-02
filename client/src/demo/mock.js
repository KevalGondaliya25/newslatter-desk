// Stand-in for the Node backend, used only by the live demo build.
// Same endpoints and responses as server/src/routes.
// Storage: when the page runs as a published artifact it uses the hosted database ("db") and
// photo storage ("assets"), so data persists and every viewer sees the same submissions.
// Anywhere else (a local file, or a signed-out viewer) it falls back to memory with sample data.
import { analysePhoto, wordCount } from '../lib/checks.js';

const STATUSES = ['New', 'In review', 'Needs changes', 'Approved', 'Rejected'];
const DEFAULT_NAMES = ['Priya Raman', 'Arjun Mehta', 'Kavita Iyer', 'Rahul Deshpande', 'Sneha Kulkarni'];
const cfg = {
  rules: {
    minPhotos: 1, maxPhotos: 10, minLongEdgePx: 0, minFileKb: 0, maxFileMb: 20,
    blurThreshold: 60, allowBlurOverride: false, minCaptionChars: 15,
    minStoryWords: 120, maxStoryWords: 1500,
    sections: ['News', 'Events', 'People', 'Achievements', 'Community', 'Other'],
  },
  knownNames: DEFAULT_NAMES,
  googleClientId: '',
  devLogin: true,
  draftingEnabled: false,
  statuses: STATUSES,
  demo: true,
};
const USERS = { 'editor@demo.com': 'team', 'client@demo.com': 'client' };

let user = null;
try { user = JSON.parse(sessionStorage.getItem('demo-user') || 'null'); } catch { /* storage unavailable */ }
const saveUser = () => { try { sessionStorage.setItem('demo-user', JSON.stringify(user)); } catch { /* ignore */ } };
const photoUrls = new Map(); // `${id}/${photoId}` -> image URL
window.__demoPhotoUrl = (id, pid) => photoUrls.get(`${id}/${pid}`);
const remember = (rec) => rec.photos?.forEach((p) => p.url && photoUrls.set(`${rec.id}/${p.id}`, p.url));

// ---------- Storage back-ends ----------
function memoryStore() {
  const subs = [];
  const seeded = seedMemory(subs).then(() => subs.forEach(remember));
  return {
    mode: 'memory',
    async list() { await seeded; return subs.map((s) => ({ ...s })); },
    async get(id) { await seeded; const s = subs.find((x) => x.id === id); return s ? { ...s } : null; },
    async put(rec) { const i = subs.findIndex((x) => x.id === rec.id); if (i < 0) subs.push(rec); else subs[i] = rec; },
    async getNames() { return cfg.knownNames; },
    async setNames(list) { cfg.knownNames = list; },
    async uploadPhoto(file) { return { url: URL.createObjectURL(file) }; },
  };
}

function hostedStore(db, assets) {
  const col = db.collection('submissions');
  return {
    mode: 'hosted',
    async list() {
      const snap = await col.get();
      return snap.docs.map((d) => ({ ...d.data() }));
    },
    async get(id) {
      const d = await col.doc(id).get();
      return d.exists ? { ...d.data() } : null;
    },
    async put(rec) { await col.doc(rec.id).set(rec); },
    async getNames() {
      const d = await db.doc('settings/names').get();
      const list = d.exists ? d.data().list : null;
      return Array.isArray(list) && list.length ? list : DEFAULT_NAMES;
    },
    async setNames(list) { await db.doc('settings/names').set({ list }); },
    async uploadPhoto(file) {
      if (!assets) throw new Error('Photo uploads need Contributor access to this demo. Ask the owner to share it with you as a Contributor.');
      if (file.size > 20 * 1024 * 1024) throw new Error(`${file.name} is over the demo's 20 MB limit per photo.`);
      const a = await assets.upload(file);
      return { url: a.url || `/_blob/${a.id}`, assetId: a.id };
    },
  };
}

const withTimeout = (p, ms) => Promise.race([p, new Promise((r) => setTimeout(() => r(null), ms))]);
// Chosen on first use (not at load), so everything below is defined by then
let storeP;
const ready = () =>
  (storeP ||= (async () => {
    const c = window.claude;
    if (!c?.use) return memoryStore();
    const [db, assets] = await Promise.all([withTimeout(c.use('db'), 10000), withTimeout(c.use('assets'), 10000)]);
    return db ? hostedStore(db, assets) : memoryStore();
  })());

// ---------- Fake HTTP layer ----------
const json = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const newId = () => Array.from({ length: 8 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[Math.floor(Math.random() * 32)]).join('');
const visibleToClient = (s) => s.selected || s.status === 'Approved';
const forRole = (s) => {
  if (user?.role === 'team') return s;
  const { contributorEmail, contributorPhone, notes, history, ...rest } = s;
  return rest;
};
const errMsg = (e) => (e && (e.message || e.code)) || 'Something went wrong';

const realFetch = window.fetch.bind(window);
window.fetch = async (input, opts = {}) => {
  const url = typeof input === 'string' ? input : input.url;
  if (!url.startsWith('/api/')) return realFetch(input, opts);
  try {
    return await route(url, (opts.method || 'GET').toUpperCase(), opts.body && typeof opts.body === 'string' ? JSON.parse(opts.body) : {});
  } catch (e) {
    console.error('[demo api]', e);
    return json({ error: `Couldn't reach the demo database: ${errMsg(e)}` }, 503);
  }
};

async function route(url, method, body) {
  const store = await ready();
  if (url === '/api/config') {
    return json({ ...cfg, knownNames: await store.getNames(), storageMode: store.mode, maxPhotoMb: cfg.rules.maxFileMb });
  }
  if (url === '/api/auth/me') return json({ user });
  if (url === '/api/auth/logout') { user = null; saveUser(); return json({ ok: true }); }
  if (url === '/api/auth/dev') {
    const email = String(body.email || '').toLowerCase().trim();
    if (!USERS[email]) return json({ error: `${email} isn't a demo account. Use editor@demo.com or client@demo.com.` }, 403);
    user = { email, name: email.split('@')[0], role: USERS[email] };
    saveUser();
    return json({ user });
  }
  if (url.startsWith('/api/admin/')) {
    if (!user) return json({ error: 'Sign in to continue.' }, 401);
    if (user.role !== 'team') return json({ error: "You don't have access to this." }, 403);
    if (url === '/api/admin/settings') {
      return json({
        knownNames: await store.getNames(), rules: cfg.rules, storage: store.mode === 'hosted' ? 'demo-hosted' : 'demo', draftingEnabled: false,
        access: { teamEmails: ['editor@demo.com'], teamDomains: [], clientEmails: ['client@demo.com'], clientDomains: [] },
      });
    }
    if (url === '/api/admin/names' && method === 'PUT') {
      const list = [...new Set((body.names || []).map((n) => String(n).trim().replace(/\s+/g, ' ')).filter(Boolean))].sort((a, b) => a.localeCompare(b));
      await store.setNames(list);
      return json({ knownNames: list });
    }
  }
  const m = url.match(/^\/api\/submissions(?:\/([A-Z0-9]+))?(\/draft)?$/);
  if (m) {
    if (!user) return json({ error: 'Sign in to continue.' }, 401);
    const [, id] = m;
    if (!id && method === 'GET') {
      const all = await store.list();
      all.forEach(remember);
      const rows = (user.role === 'client' ? all.filter(visibleToClient) : all)
        .sort((a, b) => (b.submittedAt || '').localeCompare(a.submittedAt || ''));
      return json({ submissions: rows.map(forRole) });
    }
    const s = await store.get(id);
    if (!s || (user.role === 'client' && !visibleToClient(s))) return json({ error: 'Not found' }, 404);
    remember(s);
    if (method === 'GET') return json({ submission: forRole(s) });
    if (method === 'PATCH') {
      if (user.role !== 'team') return json({ error: "You don't have access to this." }, 403);
      const now = new Date().toISOString();
      const changes = [];
      if (body.status !== undefined && body.status !== s.status) { changes.push(`Status: ${s.status} → ${body.status}`); s.status = body.status; }
      if (body.selected !== undefined && Boolean(body.selected) !== Boolean(s.selected)) { s.selected = Boolean(body.selected); changes.push(s.selected ? 'Picked for the next issue' : 'Removed from the next issue'); }
      if (body.notes !== undefined && body.notes !== s.notes) { s.notes = body.notes; changes.push('Notes updated'); }
      s.updatedAt = now;
      s.updatedBy = user.email;
      s.history = [...(s.history || []), ...changes.map((action) => ({ at: now, by: user.email, action }))];
      await store.put(s);
      return json({ submission: { ...s } });
    }
  }
  return json({ error: 'Not found' }, 404);
}

// The submit page uploads with XMLHttpRequest (for the progress bar), so handle that too.
const RealXHR = window.XMLHttpRequest;
class DemoXHR {
  constructor() { this.upload = {}; this.status = 0; this.responseText = ''; }
  open(method, url) { this.method = method; this.url = url; if (!url.startsWith('/api/')) { this.real = new RealXHR(); this.real.open(method, url); } }
  setRequestHeader() {}
  async send(fd) {
    if (this.real) return this.real.send(fd);
    try {
      const id = await createFromForm(fd, (p) => this.upload.onprogress?.({ lengthComputable: true, loaded: p, total: 100 }));
      this.status = 201;
      this.responseText = JSON.stringify({ id });
    } catch (e) {
      console.error('[demo submit]', e);
      this.status = 422;
      this.responseText = JSON.stringify({ errors: [{ message: errMsg(e) }] });
    }
    this.onload?.();
  }
}
window.XMLHttpRequest = DemoXHR;

async function createFromForm(fd, progress) {
  const store = await ready();
  const f = Object.fromEntries([...fd.entries()].filter(([, v]) => typeof v === 'string'));
  const files = fd.getAll('photos');
  const meta = JSON.parse(f.photoMeta || '[]');
  const id = newId();
  const now = new Date().toISOString();
  const photos = [];
  progress(5);
  for (let i = 0; i < files.length; i++) {
    const a = await analysePhoto(files[i]);
    if (a.blurScore < cfg.rules.blurThreshold) throw new Error(`Photo ${i + 1} looks blurred.`);
    const up = await store.uploadPhoto(files[i]);
    photos.push({
      id: String(i + 1), fileName: files[i].name, mimeType: files[i].type, bytes: files[i].size, ...a, ...up,
      caption: meta[i]?.caption || '', credit: meta[i]?.credit || '', people: meta[i]?.people || [],
    });
    progress(Math.round(10 + (80 * (i + 1)) / files.length));
  }
  const rec = {
    id, submittedAt: now, status: 'New', selected: false, notes: '',
    contributorName: f.contributorName, contributorEmail: f.contributorEmail, contributorPhone: f.contributorPhone || '',
    title: f.title, section: f.section, eventDate: f.eventDate, location: f.location,
    story: f.story, wordCount: wordCount(f.story), photos,
    history: [{ at: now, by: 'contributor', action: 'Submitted' }],
  };
  await store.put(rec);
  remember(rec);
  progress(100);
  return id;
}

// ---------- Sample submissions so the dashboard isn't empty ----------
function samplePhoto(hueA, hueB, seed) {
  const c = document.createElement('canvas');
  c.width = 1200; c.height = 800;
  const g = c.getContext('2d');
  const sky = g.createLinearGradient(0, 0, 0, 800);
  sky.addColorStop(0, `hsl(${hueA} 70% 72%)`); sky.addColorStop(1, `hsl(${hueB} 60% 88%)`);
  g.fillStyle = sky; g.fillRect(0, 0, 1200, 800);
  let x = seed;
  const rnd = () => ((x = (x * 9301 + 49297) % 233280) / 233280);
  g.fillStyle = `hsl(${hueB} 35% 40%)`;
  g.beginPath(); g.moveTo(0, 560);
  for (let i = 0; i <= 12; i++) g.lineTo(i * 100, 480 + rnd() * 120);
  g.lineTo(1200, 800); g.lineTo(0, 800); g.fill();
  for (let i = 0; i < 9; i++) {
    const px = 120 + i * 115 + rnd() * 30, py = 600 + rnd() * 40;
    g.fillStyle = `hsl(${(hueA + i * 40) % 360} 55% 45%)`;
    g.beginPath(); g.ellipse(px, py + 60, 34, 70, 0, 0, Math.PI * 2); g.fill();
    g.fillStyle = 'hsl(28 45% 62%)';
    g.beginPath(); g.arc(px, py - 30, 24, 0, Math.PI * 2); g.fill();
  }
  return new Promise((r) => c.toBlob((b) => r(URL.createObjectURL(b)), 'image/jpeg', 0.9));
}

const para = (s) => s;
const SAMPLES = [
  {
    title: 'Kothrud team plants 300 saplings along the canal road', section: 'Community', location: 'Kothrud, Pune',
    contributorName: 'Kavita Iyer', contributorEmail: 'kavita@example.com', eventDate: '2026-11-15', status: 'Approved', selected: true,
    story: para(`On a bright Saturday morning, forty-two colleagues from the Pune office joined residents of Kothrud to plant 300 native saplings along the canal road. The drive was organised by Kavita Iyer with support from the local ward office, which provided the saplings, tools and water tankers.

Volunteers worked in small groups of five, each adopting a stretch of roughly fifty metres. Species were chosen for shade and resilience, including neem, karanj and jamun, and every sapling was tagged with the name of the group that planted it so that it can be watered and checked through the dry months.

Rahul Deshpande, who coordinated with the ward office, said the plan is to return every month until the monsoon. Residents have already set up a WhatsApp group to share watering duties. The team hopes to repeat the drive at two more sites before March and invites anyone interested to join the next one.`),
    photos: [[140, 60, 7, 'Volunteers plant neem saplings along the canal road in Kothrud', 'Rahul Deshpande', ['Kavita Iyer']], [30, 200, 3, 'Kavita Iyer briefs the groups before planting begins', 'Arjun Mehta', ['Kavita Iyer']]],
  },
  {
    title: 'Arjun Mehta wins regional award for apprentice mentoring', section: 'Achievements', location: 'Mumbai',
    contributorName: 'Priya Raman', contributorEmail: 'priya@example.com', eventDate: '2026-11-08', status: 'New', selected: false,
    story: para(`Arjun Mehta, workshop lead at our Mumbai site, has received the regional Skills Excellence Award for his work mentoring apprentices over the past three years. The award was presented at a ceremony in Mumbai attended by industry bodies and training institutes from across the state.

Since 2023, Arjun has guided twenty-six apprentices through their training, and twenty-two of them now work full time with the company. His approach pairs each apprentice with a senior technician for their first six months, followed by a rotation through every section of the workshop so that they understand the full process.

Accepting the award, Arjun thanked the technicians who give their time to mentoring and said the recognition belongs to the whole workshop. Priya Raman from the HR team, who nominated him, said his patience and clear explanations have made the programme one of the most popular in the region.`),
    photos: [[260, 320, 11, 'Arjun Mehta receives the Skills Excellence Award in Mumbai', 'Sneha Kulkarni', ['Arjun Mehta']]],
  },
];

async function seedMemory(subs) {
  for (let i = 0; i < SAMPLES.length; i++) {
    const s = SAMPLES[i];
    const id = newId();
    const submittedAt = new Date(Date.now() - (i + 1) * 5 * 3600000).toISOString();
    const photos = [];
    for (let j = 0; j < s.photos.length; j++) {
      const [a, b, seed, caption, credit, people] = s.photos[j];
      const url = await samplePhoto(a, b, seed);
      photos.push({ url, id: String(j + 1), fileName: `photo-0${j + 1}.jpg`, mimeType: 'image/jpeg', width: 4032, height: 3024, blurScore: 410 + j * 37, caption, credit, people });
    }
    const { photos: _p, ...rest } = s;
    subs.push({
      ...rest, id, submittedAt, notes: s.status === 'Approved' ? 'Lead story for December.' : '',
      contributorPhone: '', wordCount: wordCount(s.story), photos,
      history: [{ at: submittedAt, by: 'contributor', action: 'Submitted' }, ...(s.status !== 'New' ? [{ at: submittedAt, by: 'editor@demo.com', action: `Status: New → ${s.status}` }] : [])],
    });
  }
}
