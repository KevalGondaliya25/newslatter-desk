import sharp from 'sharp';
import { config } from '../config.js';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const wordCount = (s = '') => (s.trim().match(/\S+/g) || []).length;

/**
 * Blur score = variance of the Laplacian on a grayscale copy whose long edge is 512 px.
 * The browser uses the same method, so both sides agree. Lower = blurrier.
 */
export async function analyseImage(buffer) {
  const meta = await sharp(buffer).metadata();
  const { data, info } = await sharp(buffer)
    .rotate()
    .resize(512, 512, { fit: 'inside', withoutEnlargement: true })
    .greyscale()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const { width: w, height: h } = info;
  let sum = 0;
  let sumSq = 0;
  let n = 0;
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      const lap = data[i - w] + data[i + w] + data[i - 1] + data[i + 1] - 4 * data[i];
      sum += lap;
      sumSq += lap * lap;
      n++;
    }
  }
  const mean = n ? sum / n : 0;
  const blurScore = n ? sumSq / n - mean * mean : 0;

  // EXIF orientation 5-8 means width/height are swapped on display
  const swapped = meta.orientation >= 5;
  return {
    width: swapped ? meta.height : meta.width,
    height: swapped ? meta.width : meta.height,
    format: meta.format,
    blurScore: Math.round(blurScore),
  };
}

/** Server-side re-check of everything the form checks, so the rules cannot be bypassed. */
export async function validateSubmission(fields, files, photoMeta) {
  const r = config.rules;
  const errors = [];

  const req = (key, label) => {
    if (!String(fields[key] || '').trim()) errors.push({ field: key, message: `${label} is required.` });
  };
  req('contributorName', 'Your name');
  req('contributorEmail', 'Your email');
  req('title', 'Headline');
  req('section', 'Section');
  req('story', 'Story');
  req('eventDate', 'Date of the event');
  req('location', 'Location');

  if (fields.contributorEmail && !EMAIL_RE.test(fields.contributorEmail.trim())) {
    errors.push({ field: 'contributorEmail', message: 'Email address looks invalid.' });
  }
  if (fields.section && !r.sections.includes(fields.section)) {
    errors.push({ field: 'section', message: 'Choose a section from the list.' });
  }
  const wc = wordCount(fields.story);
  if (fields.story && wc < r.minStoryWords) {
    errors.push({ field: 'story', message: `Story is ${wc} words; at least ${r.minStoryWords} needed.` });
  }
  if (wc > r.maxStoryWords) {
    errors.push({ field: 'story', message: `Story is ${wc} words; maximum is ${r.maxStoryWords}.` });
  }

  if (files.length < r.minPhotos) errors.push({ field: 'photos', message: `Add at least ${r.minPhotos} photo(s).` });
  if (files.length > r.maxPhotos) errors.push({ field: 'photos', message: `No more than ${r.maxPhotos} photos.` });

  const analysed = [];
  for (let i = 0; i < files.length; i++) {
    const f = files[i];
    const m = photoMeta[i] || {};
    const label = `Photo ${i + 1}`;
    let a;
    try {
      a = await analyseImage(f.buffer);
    } catch {
      errors.push({ field: `photo.${i}`, message: `${label} could not be read as an image.` });
      analysed.push(null);
      continue;
    }
    analysed.push(a);
    const kb = f.size / 1024;
    if (r.minFileKb > 0 && kb < r.minFileKb) errors.push({ field: `photo.${i}`, message: `${label} file is too small (${Math.round(kb)} KB).` });
    if (kb > r.maxFileMb * 1024) errors.push({ field: `photo.${i}`, message: `${label} is over ${r.maxFileMb} MB.` });
    if (r.minLongEdgePx > 0 && Math.max(a.width, a.height) < r.minLongEdgePx) {
      errors.push({ field: `photo.${i}`, message: `${label} is ${a.width}×${a.height}px; long edge must be at least ${r.minLongEdgePx}px.` });
    }
    if (a.blurScore < r.blurThreshold && !(r.allowBlurOverride && m.blurOverride)) {
      errors.push({ field: `photo.${i}`, message: `${label} looks blurred.` });
    }
    if (String(m.caption || '').trim().length < r.minCaptionChars) {
      errors.push({ field: `photo.${i}.caption`, message: `${label} needs a caption of at least ${r.minCaptionChars} characters.` });
    }
    if (!String(m.credit || '').trim()) {
      errors.push({ field: `photo.${i}.credit`, message: `${label} needs a photographer credit.` });
    }
  }
  return { errors, analysed };
}
