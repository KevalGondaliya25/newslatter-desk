import 'dotenv/config';

const list = (v) =>
  (v || '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);

const num = (v, d) => (v === undefined || v === '' ? d : Number(v));

export const config = {
  port: num(process.env.PORT, 4000),
  isProd: process.env.NODE_ENV === 'production',
  appUrl: process.env.APP_URL || 'http://localhost:5173',

  // Storage: "google" (Drive + Sheets) or "local" (folder on disk, for development)
  storage: process.env.STORAGE_MODE || 'local',
  localDataDir: process.env.LOCAL_DATA_DIR || './data',

  google: {
    clientId: process.env.GOOGLE_CLIENT_ID || '',
    serviceAccountKeyFile: process.env.GOOGLE_SERVICE_ACCOUNT_KEY_FILE || '',
    serviceAccountJson: process.env.GOOGLE_SERVICE_ACCOUNT_JSON || '',
    driveRootFolderId: process.env.GOOGLE_DRIVE_ROOT_FOLDER_ID || '',
    draftsFolderId: process.env.GOOGLE_DRIVE_DRAFTS_FOLDER_ID || '',
    sheetId: process.env.GOOGLE_SHEET_ID || '',
  },

  auth: {
    jwtSecret: process.env.JWT_SECRET || 'change-me-in-production',
    teamEmails: list(process.env.TEAM_EMAILS),
    teamDomains: list(process.env.TEAM_DOMAINS),
    clientEmails: list(process.env.CLIENT_EMAILS),
    clientDomains: list(process.env.CLIENT_DOMAINS),
    // Lets you sign in by typing an allow-listed email, without Google. Never enable in production.
    devLogin: process.env.DEV_LOGIN === 'true' && process.env.NODE_ENV !== 'production',
  },

  drafting: {
    apiKey: process.env.ANTHROPIC_API_KEY || '',
    model: process.env.ANTHROPIC_MODEL || 'claude-sonnet-5-5',
  },

  // Quality rules shared with the frontend through GET /api/config
  rules: {
    minPhotos: num(process.env.MIN_PHOTOS, 1),
    maxPhotos: num(process.env.MAX_PHOTOS, 10),
    // Photo size limits. 0 = no minimum, so photos of any size are accepted.
    minLongEdgePx: num(process.env.MIN_LONG_EDGE_PX, 0),
    minFileKb: num(process.env.MIN_FILE_KB, 0),
    // Technical upload ceiling per photo (protects the server), not a quality rule
    maxFileMb: num(process.env.MAX_FILE_MB, 100),
    blurThreshold: num(process.env.BLUR_THRESHOLD, 60),
    // If true, contributors may tick "this softness is intentional" on a flagged photo
    allowBlurOverride: process.env.ALLOW_BLUR_OVERRIDE === 'true',
    minCaptionChars: num(process.env.MIN_CAPTION_CHARS, 15),
    minStoryWords: num(process.env.MIN_STORY_WORDS, 120),
    maxStoryWords: num(process.env.MAX_STORY_WORDS, 1500),
    sections: (process.env.SECTIONS || 'News,Events,People,Achievements,Community,Other')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
  },
};

export const STATUSES = ['New', 'In review', 'Needs changes', 'Approved', 'Rejected'];
