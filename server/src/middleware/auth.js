import jwt from 'jsonwebtoken';
import { OAuth2Client } from 'google-auth-library';
import { config } from '../config.js';

const COOKIE = 'portal_session';
const oauth = new OAuth2Client();

/** Decide a role from the email: "team", "client" or null (not allowed). */
export function roleFor(email) {
  const e = String(email || '').toLowerCase();
  const domain = e.split('@')[1] || '';
  const a = config.auth;
  if (a.teamEmails.includes(e) || a.teamDomains.includes(domain)) return 'team';
  if (a.clientEmails.includes(e) || a.clientDomains.includes(domain)) return 'client';
  return null;
}

export async function verifyGoogleCredential(credential) {
  const ticket = await oauth.verifyIdToken({ idToken: credential, audience: config.google.clientId });
  const p = ticket.getPayload();
  if (!p.email_verified) throw new Error('Google account email is not verified.');
  return { email: p.email.toLowerCase(), name: p.name || p.email, picture: p.picture || '' };
}

export function issueSession(res, user) {
  const token = jwt.sign(user, config.auth.jwtSecret, { expiresIn: '7d' });
  res.cookie(COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.isProd,
    maxAge: 7 * 24 * 3600 * 1000,
  });
}

export function clearSession(res) {
  res.clearCookie(COOKIE);
}

export function readSession(req) {
  const token = req.cookies?.[COOKIE];
  if (!token) return null;
  try {
    const u = jwt.verify(token, config.auth.jwtSecret);
    // Re-check the allowlist on every request, so removing someone takes effect immediately
    const role = roleFor(u.email);
    return role ? { ...u, role } : null;
  } catch {
    return null;
  }
}

export const requireRole = (...roles) => (req, res, next) => {
  const user = readSession(req);
  if (!user) return res.status(401).json({ error: 'Please sign in.' });
  if (!roles.includes(user.role)) return res.status(403).json({ error: 'You do not have access to this.' });
  req.user = user;
  next();
};
