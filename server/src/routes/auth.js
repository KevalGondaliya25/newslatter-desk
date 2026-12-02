import { Router } from 'express';
import { config } from '../config.js';
import { roleFor, verifyGoogleCredential, issueSession, clearSession, readSession } from '../middleware/auth.js';

const r = Router();

r.post('/google', async (req, res) => {
  try {
    const user = await verifyGoogleCredential(req.body?.credential);
    const role = roleFor(user.email);
    if (!role) return res.status(403).json({ error: `${user.email} is not on the access list.` });
    issueSession(res, { email: user.email, name: user.name, picture: user.picture });
    res.json({ user: { ...user, role } });
  } catch (e) {
    res.status(401).json({ error: 'Google sign-in failed. Please try again.' });
  }
});

// Development only: sign in with an allow-listed email, no Google needed.
r.post('/dev', (req, res) => {
  if (!config.auth.devLogin) return res.status(404).json({ error: 'Not found' });
  const email = String(req.body?.email || '').toLowerCase().trim();
  const role = roleFor(email);
  if (!role) return res.status(403).json({ error: `${email} is not on the access list.` });
  issueSession(res, { email, name: email.split('@')[0], picture: '' });
  res.json({ user: { email, name: email.split('@')[0], role } });
});

r.get('/me', (req, res) => {
  const user = readSession(req);
  res.json({ user });
});

r.post('/logout', (req, res) => {
  clearSession(res);
  res.json({ ok: true });
});

export default r;
