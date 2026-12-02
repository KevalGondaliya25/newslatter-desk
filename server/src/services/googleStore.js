// Production storage: photos + story in Google Drive (one folder per submission),
// one row per submission in a Google Sheet. The Sheet is the source of truth for
// Status / Selected / Notes, so the team can also edit those columns directly in Sheets.
import { Readable } from 'node:stream';
import { google } from 'googleapis';
import { config } from '../config.js';
import { storyText } from './localStore.js';

const SHEET = 'Submissions';
const NAMES_SHEET = 'Names';
const HEADERS = [
  'ID', 'Submitted At', 'Status', 'Selected', 'Headline', 'Section', 'Contributor', 'Email', 'Phone',
  'Event Date', 'Location', 'Photos', 'Drive Folder', 'Reviewer Notes', 'Updated At', 'Updated By',
  'Draft Doc', 'Record JSON (do not edit)',
];
const COL = Object.fromEntries(HEADERS.map((h, i) => [h, i]));
const LAST_COL = String.fromCharCode(64 + HEADERS.length); // 18 columns -> "R"

let clients;
function api() {
  if (clients) return clients;
  const g = config.google;
  const opts = {
    scopes: ['https://www.googleapis.com/auth/drive', 'https://www.googleapis.com/auth/spreadsheets'],
  };
  if (g.serviceAccountJson) opts.credentials = JSON.parse(g.serviceAccountJson);
  else opts.keyFile = g.serviceAccountKeyFile;
  const auth = new google.auth.GoogleAuth(opts);
  clients = {
    drive: google.drive({ version: 'v3', auth }),
    sheets: google.sheets({ version: 'v4', auth }),
  };
  return clients;
}

const shared = { supportsAllDrives: true };

async function ensureSheet() {
  const { sheets } = api();
  const meta = await sheets.spreadsheets.get({ spreadsheetId: config.google.sheetId });
  const titles = meta.data.sheets.map((s) => s.properties.title);
  const add = [SHEET, NAMES_SHEET].filter((t) => !titles.includes(t));
  if (add.length) {
    await sheets.spreadsheets.batchUpdate({
      spreadsheetId: config.google.sheetId,
      requestBody: { requests: add.map((title) => ({ addSheet: { properties: { title } } })) },
    });
  }
  const head = await sheets.spreadsheets.values.get({
    spreadsheetId: config.google.sheetId,
    range: `${SHEET}!A1:${LAST_COL}1`,
  });
  if (!head.data.values?.length) {
    await sheets.spreadsheets.values.update({
      spreadsheetId: config.google.sheetId,
      range: `${SHEET}!A1`,
      valueInputOption: 'RAW',
      requestBody: { values: [HEADERS] },
    });
  }
  if (add.includes(NAMES_SHEET)) {
    await sheets.spreadsheets.values.update({
      spreadsheetId: config.google.sheetId,
      range: `${NAMES_SHEET}!A1`,
      valueInputOption: 'RAW',
      requestBody: { values: [['Known names (one per row, used to catch misspellings)']] },
    });
  }
}
let ready;
const init = () => (ready ||= ensureSheet().catch((e) => { ready = null; throw e; }));

function toRow(r) {
  return [
    r.id, r.submittedAt, r.status, r.selected ? 'TRUE' : 'FALSE', r.title, r.section, r.contributorName,
    r.contributorEmail, r.contributorPhone || '', r.eventDate, r.location, r.photos.length, r.folderUrl || '',
    r.notes || '', r.updatedAt || '', r.updatedBy || '', r.draftUrl || '', JSON.stringify(r),
  ];
}

function fromRow(row) {
  let r;
  try {
    r = JSON.parse(row[COL['Record JSON (do not edit)']] || '{}');
  } catch {
    r = {};
  }
  // Columns the team may edit by hand in Sheets win over the stored JSON
  r.id = row[COL.ID] || r.id;
  if (row[COL.Status]) r.status = row[COL.Status];
  r.selected = String(row[COL.Selected] || '').toUpperCase() === 'TRUE';
  r.notes = row[COL['Reviewer Notes']] ?? r.notes ?? '';
  if (row[COL['Draft Doc']]) r.draftUrl = row[COL['Draft Doc']];
  return r;
}

async function readRows() {
  await init();
  const { sheets } = api();
  const res = await sheets.spreadsheets.values.get({
    spreadsheetId: config.google.sheetId,
    range: `${SHEET}!A2:${LAST_COL}`,
  });
  return res.data.values || [];
}

export const googleStore = {
  name: 'google',

  async createSubmission(record, files) {
    await init();
    const { drive, sheets } = api();
    const folder = await drive.files.create({
      ...shared,
      requestBody: {
        name: `${record.submittedAt.slice(0, 10)} - ${record.title.slice(0, 60)} (${record.id})`,
        mimeType: 'application/vnd.google-apps.folder',
        parents: [config.google.driveRootFolderId],
      },
      fields: 'id, webViewLink',
    });
    const folderId = folder.data.id;
    for (let i = 0; i < files.length; i++) {
      const up = await drive.files.create({
        ...shared,
        requestBody: { name: record.photos[i].fileName, parents: [folderId], description: record.photos[i].caption },
        media: { mimeType: files[i].mimetype, body: Readable.from(files[i].buffer) },
        fields: 'id',
      });
      record.photos[i].storageRef = up.data.id;
    }
    record.folderId = folderId;
    record.folderUrl = folder.data.webViewLink;
    await drive.files.create({
      ...shared,
      requestBody: { name: 'story.txt', parents: [folderId] },
      media: { mimeType: 'text/plain', body: storyText(record) },
      fields: 'id',
    });
    await sheets.spreadsheets.values.append({
      spreadsheetId: config.google.sheetId,
      range: `${SHEET}!A1`,
      valueInputOption: 'RAW',
      insertDataOption: 'INSERT_ROWS',
      requestBody: { values: [toRow(record)] },
    });
    return record;
  },

  async listSubmissions() {
    return (await readRows()).filter((r) => r[0]).map(fromRow);
  },

  async getSubmission(id) {
    const row = (await readRows()).find((r) => r[0] === id);
    return row ? fromRow(row) : null;
  },

  async updateSubmission(id, patch) {
    const rows = await readRows();
    const idx = rows.findIndex((r) => r[0] === id);
    if (idx < 0) return null;
    const updated = { ...fromRow(rows[idx]), ...patch };
    await api().sheets.spreadsheets.values.update({
      spreadsheetId: config.google.sheetId,
      range: `${SHEET}!A${idx + 2}:${LAST_COL}${idx + 2}`,
      valueInputOption: 'RAW',
      requestBody: { values: [toRow(updated)] },
    });
    return updated;
  },

  async getPhoto(_submission, photo) {
    const res = await api().drive.files.get(
      { fileId: photo.storageRef, alt: 'media', ...shared },
      { responseType: 'stream' },
    );
    return { stream: res.data, mimeType: photo.mimeType };
  },

  async getKnownNames() {
    await init();
    const res = await api().sheets.spreadsheets.values.get({
      spreadsheetId: config.google.sheetId,
      range: `${NAMES_SHEET}!A2:A`,
    });
    return (res.data.values || []).map((r) => String(r[0] || '').trim()).filter(Boolean);
  },

  async setKnownNames(names) {
    await init();
    const { sheets } = api();
    await sheets.spreadsheets.values.clear({ spreadsheetId: config.google.sheetId, range: `${NAMES_SHEET}!A2:A` });
    if (names.length) {
      await sheets.spreadsheets.values.update({
        spreadsheetId: config.google.sheetId,
        range: `${NAMES_SHEET}!A2`,
        valueInputOption: 'RAW',
        requestBody: { values: names.map((n) => [n]) },
      });
    }
  },

  async saveDraft(submission, title, text) {
    // Uploading plain text with a Google Docs mimeType makes Drive convert it into a Doc
    const doc = await api().drive.files.create({
      ...shared,
      requestBody: {
        name: `DRAFT - ${title}`,
        mimeType: 'application/vnd.google-apps.document',
        parents: [config.google.draftsFolderId || submission.folderId || config.google.driveRootFolderId],
      },
      media: { mimeType: 'text/plain', body: `${title}\n\n${text}` },
      fields: 'id, webViewLink',
    });
    return { url: doc.data.webViewLink };
  },
};
