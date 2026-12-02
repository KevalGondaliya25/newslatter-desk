import { Router } from 'express';
import multer from 'multer';
import { customAlphabet } from 'nanoid';
import { config, STATUSES } from '../config.js';
import { store } from '../services/store.js';
import { validateSubmission, wordCount } from '../services/validation.js';
import { requireRole } from '../middleware/auth.js';
import { draftingEnabled, draftArticle } from '../services/drafting.js';

const newId = customAlphabet('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', 8);
const ALLOWED = ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif'];

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: config.rules.maxFileMb * 1024 * 1024 + 1, files: config.rules.maxPhotos },
  fileFilter: (_req, file, cb) =>
    ALLOWED.includes(file.mimetype) ? cb(null, true) : cb(new Error(`${file.originalname} is not a supported image type.`)),
});

const r = Router();

// ---------- Public ----------

r.get('/config', async (_req, res) => {
  let names = [];
  try {
    names = await store.getKnownNames();
  } catch (e) {
    console.error('Could not load names list:', e.message);
  }
  res.json({
    rules: config.rules,
    knownNames: names,
    googleClientId: config.google.clientId,
    devLogin: config.auth.devLogin,
    draftingEnabled: draftingEnabled(),
    statuses: STATUSES,
  });
});

r.post('/submissions', (req, res, next) => {
  upload.array('photos', config.rules.maxPhotos)(req, res, (err) => {
    if (err) {
      const msg = err.code === 'LIMIT_FILE_SIZE' ? `A photo is over ${config.rules.maxFileMb} MB.` : err.message;
      return res.status(400).json({ errors: [{ field: 'photos', message: msg }] });
    }
    next();
  });
}, async (req, res) => {
  try {
    const f = req.body;
    if (f.website) return res.json({ id: 'OK' }); // honeypot field: bots fill it, people never see it
    let photoMeta = [];
    try {
      photoMeta = JSON.parse(f.photoMeta || '[]');
    } catch {
      return res.status(400).json({ errors: [{ field: 'photos', message: 'Photo details were malformed.' }] });
    }
    const files = req.files || [];
    const { errors, analysed } = await validateSubmission(f, files, photoMeta);
    if (errors.length) return res.status(422).json({ errors });

    const id = newId();
    const now = new Date().toISOString();
    const record = {
      id,
      submittedAt: now,
      status: 'New',
      selected: false,
      notes: '',
      contributorName: f.contributorName.trim(),
      contributorEmail: f.contributorEmail.trim().toLowerCase(),
      contributorPhone: (f.contributorPhone || '').trim(),
      title: f.title.trim(),
      section: f.section,
      eventDate: f.eventDate,
      location: f.location.trim(),
      story: f.story.trim(),
      wordCount: wordCount(f.story),
      confirmedNames: Array.isArray(photoMeta) ? [...new Set(photoMeta.flatMap((m) => m.confirmedNames || []))] : [],
      photos: files.map((file, i) => {
        const m = photoMeta[i] || {};
        const ext = (file.originalname.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '');
        return {
          id: String(i + 1),
          fileName: `photo-${String(i + 1).padStart(2, '0')}.${ext}`,
          originalName: file.originalname,
          mimeType: file.mimetype,
          bytes: file.size,
          width: analysed[i].width,
          height: analysed[i].height,
          blurScore: analysed[i].blurScore,
          caption: String(m.caption || '').trim(),
          credit: String(m.credit || '').trim(),
          people: (m.people || []).map((p) => String(p).trim()).filter(Boolean),
        };
      }),
      history: [{ at: now, by: 'contributor', action: 'Submitted' }],
    };
    await store.createSubmission(record, files);
    res.status(201).json({ id });
  } catch (e) {
    console.error('Submission failed:', e);
    res.status(500).json({ errors: [{ field: 'form', message: 'Something went wrong saving your submission. Please try again.' }] });
  }
});

// ---------- Team + client ----------

const CLIENT_VISIBLE = (s) => s.selected || s.status === 'Approved';

function forRole(s, role) {
  if (role === 'team') return s;
  // Client view: no contributor contact details, no internal notes or history
  const { contributorEmail, contributorPhone, notes, history, folderId, folderUrl, draftText, draftUrl, updatedBy, confirmedNames, ...rest } = s;
  return rest;
}

r.get('/submissions', requireRole('team', 'client'), async (req, res) => {
  let rows = await store.listSubmissions();
  if (req.user.role === 'client') rows = rows.filter(CLIENT_VISIBLE);
  rows.sort((a, b) => (b.submittedAt || '').localeCompare(a.submittedAt || ''));
  res.json({ submissions: rows.map((s) => forRole(s, req.user.role)) });
});

r.get('/submissions/:id', requireRole('team', 'client'), async (req, res) => {
  const s = await store.getSubmission(req.params.id);
  if (!s || (req.user.role === 'client' && !CLIENT_VISIBLE(s))) return res.status(404).json({ error: 'Not found' });
  res.json({ submission: forRole(s, req.user.role) });
});

r.get('/submissions/:id/photos/:photoId', requireRole('team', 'client'), async (req, res) => {
  const s = await store.getSubmission(req.params.id);
  if (!s || (req.user.role === 'client' && !CLIENT_VISIBLE(s))) return res.status(404).end();
  const p = s.photos.find((x) => x.id === req.params.photoId);
  if (!p) return res.status(404).end();
  try {
    const { stream, mimeType } = await store.getPhoto(s, p);
    res.setHeader('Content-Type', mimeType);
    res.setHeader('Cache-Control', 'private, max-age=3600');
    if (req.query.download) res.setHeader('Content-Disposition', `attachment; filename="${s.id}-${p.fileName}"`);
    stream.on('error', () => res.status(500).end());
    stream.pipe(res);
  } catch (e) {
    console.error('Photo fetch failed:', e.message);
    res.status(500).end();
  }
});

r.patch('/submissions/:id', requireRole('team'), express_json_guard, async (req, res) => {
  const s = await store.getSubmission(req.params.id);
  if (!s) return res.status(404).json({ error: 'Not found' });
  const patch = {};
  const changes = [];
  if (req.body.status !== undefined) {
    if (!STATUSES.includes(req.body.status)) return res.status(400).json({ error: 'Unknown status.' });
    if (req.body.status !== s.status) changes.push(`Status: ${s.status} → ${req.body.status}`);
    patch.status = req.body.status;
  }
  if (req.body.selected !== undefined) {
    patch.selected = Boolean(req.body.selected);
    if (patch.selected !== s.selected) changes.push(patch.selected ? 'Selected for issue' : 'Removed from issue');
  }
  if (req.body.notes !== undefined) {
    patch.notes = String(req.body.notes).slice(0, 5000);
    if (patch.notes !== s.notes) changes.push('Notes updated');
  }
  const now = new Date().toISOString();
  patch.updatedAt = now;
  patch.updatedBy = req.user.email;
  patch.history = [...(s.history || []), ...changes.map((action) => ({ at: now, by: req.user.email, action }))];
  const updated = await store.updateSubmission(s.id, patch);
  res.json({ submission: updated });
});

r.post('/submissions/:id/draft', requireRole('team'), async (req, res) => {
  if (!draftingEnabled()) return res.status(400).json({ error: 'AI drafting is not configured (ANTHROPIC_API_KEY missing).' });
  const s = await store.getSubmission(req.params.id);
  if (!s) return res.status(404).json({ error: 'Not found' });
  try {
    const draft = await draftArticle(s);
    const saved = await store.saveDraft(s, draft.title, draft.body);
    const now = new Date().toISOString();
    const updated = await store.updateSubmission(s.id, {
      draftUrl: saved.url || '',
      draftText: `${draft.title}\n\n${draft.body}`,
      updatedAt: now,
      updatedBy: req.user.email,
      history: [...(s.history || []), { at: now, by: req.user.email, action: 'AI draft created' }],
    });
    res.json({ submission: updated, draft });
  } catch (e) {
    console.error('Drafting failed:', e.message);
    res.status(502).json({ error: 'Could not create the draft. ' + e.message });
  }
});

function express_json_guard(req, res, next) {
  if (!req.body || typeof req.body !== 'object') return res.status(400).json({ error: 'JSON body required.' });
  next();
}

export default r;
