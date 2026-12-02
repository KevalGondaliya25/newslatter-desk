// Admin-only settings: known names list (used for spelling checks), plus read-only view of rules and access.
import { Router } from 'express';
import { config } from '../config.js';
import { store } from '../services/store.js';
import { requireRole } from '../middleware/auth.js';

const r = Router();
r.use(requireRole('team'));

r.get('/settings', async (_req, res) => {
  let names = [];
  try {
    names = await store.getKnownNames();
  } catch (e) {
    console.error('Could not load names:', e.message);
  }
  res.json({
    knownNames: names,
    rules: config.rules,
    access: {
      teamEmails: config.auth.teamEmails,
      teamDomains: config.auth.teamDomains,
      clientEmails: config.auth.clientEmails,
      clientDomains: config.auth.clientDomains,
    },
    storage: store.name,
    draftingEnabled: Boolean(config.drafting.apiKey),
  });
});

r.put('/names', async (req, res) => {
  if (!Array.isArray(req.body?.names)) return res.status(400).json({ error: 'names must be a list.' });
  const names = [...new Set(req.body.names.map((n) => String(n).trim().replace(/\s+/g, ' ')).filter(Boolean))]
    .slice(0, 5000)
    .sort((a, b) => a.localeCompare(b));
  try {
    await store.setKnownNames(names);
    res.json({ knownNames: names });
  } catch (e) {
    console.error('Saving names failed:', e.message);
    res.status(500).json({ error: 'Could not save the names list.' });
  }
});

export default r;
