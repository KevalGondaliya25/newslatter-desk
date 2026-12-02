import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cookieParser from 'cookie-parser';
import { config } from './config.js';
import authRoutes from './routes/auth.js';
import submissionRoutes from './routes/submissions.js';
import adminRoutes from './routes/admin.js';
import { store } from './services/store.js';

const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '1mb' }));
app.use(cookieParser());

// Basic security headers
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  next();
});

// Simple in-memory rate limit for public submissions (per IP, 20 per hour)
const hits = new Map();
app.use('/api/submissions', (req, res, next) => {
  if (req.method !== 'POST') return next();
  const now = Date.now();
  const list = (hits.get(req.ip) || []).filter((t) => now - t < 3600_000);
  if (list.length >= 20) return res.status(429).json({ errors: [{ field: 'form', message: 'Too many submissions. Please try again later.' }] });
  list.push(now);
  hits.set(req.ip, list);
  next();
});

app.get('/api/health', (_req, res) => res.json({ ok: true, storage: store.name }));
app.use('/api/auth', authRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api', submissionRoutes);
app.use('/api', (_req, res) => res.status(404).json({ error: 'Not found' }));

// Serve the built React app in production
const here = path.dirname(fileURLToPath(import.meta.url));
const dist = path.resolve(here, '../../client/dist');
if (fs.existsSync(dist)) {
  app.use(express.static(dist));
  app.get(/^(?!\/api).*/, (_req, res) => res.sendFile(path.join(dist, 'index.html')));
}

if (config.isProd && config.auth.jwtSecret === 'change-me-in-production') {
  console.error('JWT_SECRET is not set. Refusing to start in production.');
  process.exit(1);
}

app.listen(config.port, () => {
  console.log(`Newsletter portal API on http://localhost:${config.port} (storage: ${store.name})`);
  if (config.auth.devLogin) console.log('DEV_LOGIN is on: anyone can sign in by typing an allow-listed email. Turn it off in production.');
});
