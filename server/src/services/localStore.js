// Development storage: keeps submissions in a JSON file and photos in folders on disk.
import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import path from 'node:path';
import { config } from '../config.js';

const root = path.resolve(config.localDataDir);
const dbFile = path.join(root, 'submissions.json');
const namesFile = path.join(root, 'names.json');
const draftsDir = path.join(root, 'drafts');

async function ensure() {
  await fs.mkdir(path.join(root, 'files'), { recursive: true });
  await fs.mkdir(draftsDir, { recursive: true });
  if (!fsSync.existsSync(dbFile)) await fs.writeFile(dbFile, '[]');
  if (!fsSync.existsSync(namesFile)) {
    await fs.writeFile(
      namesFile,
      JSON.stringify(['Priya Raman', 'Arjun Mehta', 'Kavita Iyer', 'Rahul Deshpande', 'Sneha Kulkarni'], null, 2),
    );
  }
}

async function readAll() {
  await ensure();
  return JSON.parse(await fs.readFile(dbFile, 'utf8'));
}
async function writeAll(rows) {
  const tmp = dbFile + '.tmp';
  await fs.writeFile(tmp, JSON.stringify(rows, null, 2));
  await fs.rename(tmp, dbFile);
}

// Serialise writes so two requests can't overwrite each other
let queue = Promise.resolve();
const locked = (fn) => (queue = queue.then(fn, fn));

export const localStore = {
  name: 'local',

  async createSubmission(record, files) {
    await ensure();
    const dir = path.join(root, 'files', record.id);
    await fs.mkdir(dir, { recursive: true });
    for (let i = 0; i < files.length; i++) {
      await fs.writeFile(path.join(dir, record.photos[i].fileName), files[i].buffer);
      record.photos[i].storageRef = record.photos[i].fileName;
    }
    await fs.writeFile(path.join(dir, 'story.txt'), storyText(record));
    record.folderUrl = null;
    return locked(async () => {
      const rows = await readAll();
      rows.push(record);
      await writeAll(rows);
      return record;
    });
  },

  async listSubmissions() {
    return readAll();
  },

  async getSubmission(id) {
    return (await readAll()).find((r) => r.id === id) || null;
  },

  async updateSubmission(id, patch) {
    return locked(async () => {
      const rows = await readAll();
      const i = rows.findIndex((r) => r.id === id);
      if (i < 0) return null;
      rows[i] = { ...rows[i], ...patch };
      await writeAll(rows);
      return rows[i];
    });
  },

  async getPhoto(submission, photo) {
    const file = path.join(root, 'files', submission.id, path.basename(photo.storageRef));
    return { stream: fsSync.createReadStream(file), mimeType: photo.mimeType };
  },

  async getKnownNames() {
    await ensure();
    return JSON.parse(await fs.readFile(namesFile, 'utf8'));
  },

  async setKnownNames(names) {
    await ensure();
    await fs.writeFile(namesFile, JSON.stringify(names, null, 2));
  },

  async saveDraft(submission, title, text) {
    await ensure();
    const file = path.join(draftsDir, `${submission.id}.md`);
    await fs.writeFile(file, `# ${title}\n\n${text}\n`);
    return { url: null, localPath: file };
  },
};

export function storyText(r) {
  const lines = [
    `Headline: ${r.title}`,
    `Section: ${r.section}`,
    `Contributor: ${r.contributorName} <${r.contributorEmail}>${r.contributorPhone ? ' ' + r.contributorPhone : ''}`,
    `Event date: ${r.eventDate}`,
    `Location: ${r.location}`,
    `Submitted: ${r.submittedAt}`,
    '',
    r.story,
    '',
    'PHOTOS',
    ...r.photos.map(
      (p, i) =>
        `${i + 1}. ${p.fileName}\n   Caption: ${p.caption}\n   Credit: ${p.credit}\n   People: ${(p.people || []).join(', ') || '-'}`,
    ),
  ];
  return lines.join('\n');
}
