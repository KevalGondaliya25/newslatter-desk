import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useApp } from '../App.jsx';
import { analysePhoto, checkForm, wordCount } from '../lib/checks.js';
import { Icon } from '../components/Icon.jsx';

const DRAFT_KEY = 'newsletter-submission-draft';
const EMPTY = {
  contributorName: '', contributorEmail: '', contributorPhone: '',
  title: '', section: '', eventDate: '', location: '', story: '',
  confirmedNames: [], website: '',
};

let keySeq = 0;

export default function SubmitPage() {
  const { cfg } = useApp();
  const r = cfg.rules;
  const nav = useNavigate();
  const [form, setForm] = useState(() => {
    try {
      return { ...EMPTY, ...JSON.parse(localStorage.getItem(DRAFT_KEY) || '{}') };
    } catch {
      return EMPTY;
    }
  });
  const [photos, setPhotos] = useState([]);
  const [touched, setTouched] = useState({});
  const [showAll, setShowAll] = useState(false);
  const [sending, setSending] = useState(false);
  const [progress, setProgress] = useState(0);
  const [serverErrors, setServerErrors] = useState([]);
  const [dragOver, setDragOver] = useState(false);
  const fileInput = useRef(null);

  // Keep text fields in this browser so a refresh doesn't lose work (photos can't be kept)
  useEffect(() => {
    try {
      const { website, ...keep } = form;
      localStorage.setItem(DRAFT_KEY, JSON.stringify(keep));
    } catch {
      /* storage unavailable */
    }
  }, [form]);

  useEffect(() => () => photos.forEach((p) => URL.revokeObjectURL(p.preview)), []); // eslint-disable-line

  const deferredForm = useDeferredValue(form);
  const issues = useMemo(() => checkForm(deferredForm, photos, cfg), [deferredForm, photos, cfg]);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const touch = (k) => () => setTouched((t) => ({ ...t, [k]: true }));
  const visible = (field) => showAll || touched[field] || field.startsWith('photo.') && !field.match(/\.(caption|credit|people)$/);
  const fieldIssues = (prefix, exact = true) =>
    issues.filter((i) => (exact ? i.field === prefix : i.field.startsWith(prefix)) && visible(i.field));

  // ---------- Photos ----------
  const addFiles = (list) => {
    const files = [...list].filter((f) => f.type.startsWith('image/') || /\.(heic|heif)$/i.test(f.name));
    const room = r.maxPhotos - photos.length;
    const take = files.slice(0, Math.max(0, room));
    const fresh = take.map((file) => ({
      key: `p${++keySeq}`,
      file,
      preview: URL.createObjectURL(file),
      status: 'analysing',
      caption: '',
      credit: '',
      people: [],
      peopleInput: '',
      blurOverride: false,
    }));
    setPhotos((p) => [...p, ...fresh]);
    fresh.forEach(async (p) => {
      try {
        const a = await analysePhoto(p.file);
        updatePhoto(p.key, { ...a, status: 'ok' });
      } catch {
        updatePhoto(p.key, { status: 'error' });
      }
    });
  };
  const updatePhoto = (key, patch) => setPhotos((ps) => ps.map((p) => (p.key === key ? { ...p, ...patch } : p)));
  const removePhoto = (key) =>
    setPhotos((ps) => {
      const p = ps.find((x) => x.key === key);
      if (p) URL.revokeObjectURL(p.preview);
      return ps.filter((x) => x.key !== key);
    });
  const movePhoto = (key, dir) =>
    setPhotos((ps) => {
      const i = ps.findIndex((p) => p.key === key);
      const j = i + dir;
      if (j < 0 || j >= ps.length) return ps;
      const copy = [...ps];
      [copy[i], copy[j]] = [copy[j], copy[i]];
      return copy;
    });
  const addPerson = (key) => {
    setPhotos((ps) =>
      ps.map((p) => {
        if (p.key !== key) return p;
        const names = p.peopleInput.split(',').map((s) => s.trim()).filter(Boolean);
        return { ...p, people: [...p.people, ...names], peopleInput: '' };
      }),
    );
  };

  // ---------- One-click fixes ----------
  const applyFix = (fix) => {
    if (!fix) return;
    if (fix.type === 'replaceInStory') setForm((f) => ({ ...f, story: f.story.split(fix.from).join(fix.to) }));
    if (fix.type === 'replaceInCaption') {
      setPhotos((ps) => ps.map((p) => (p.key === fix.key ? { ...p, caption: p.caption.split(fix.from).join(fix.to) } : p)));
    }
    if (fix.type === 'photoField') updatePhoto(fix.key, { [fix.prop]: fix.to });
    if (fix.type === 'person') {
      setPhotos((ps) => ps.map((p) => (p.key === fix.key ? { ...p, people: p.people.map((n, i) => (i === fix.index ? fix.to : n)) } : p)));
    }
  };
  const confirmName = (name) => setForm((f) => ({ ...f, confirmedNames: [...new Set([...f.confirmedNames, name])] }));

  const jumpTo = (field) => {
    const id = field.startsWith('photo.') ? field.split('.').slice(0, 2).join('-') : `f-${field}`;
    const el = document.getElementById(id);
    el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    el?.querySelector?.('input,textarea,select')?.focus({ preventScroll: true });
    if (el?.matches?.('input,textarea,select')) el.focus({ preventScroll: true });
  };

  // ---------- Submit ----------
  const submit = (e) => {
    e.preventDefault();
    setShowAll(true);
    setServerErrors([]);
    const current = checkForm(form, photos, cfg);
    if (current.length) {
      jumpTo(current[0].field);
      return;
    }
    const fd = new FormData();
    Object.entries(form).forEach(([k, v]) => k !== 'confirmedNames' && fd.append(k, v));
    const meta = photos.map((p) => ({
      caption: p.caption,
      credit: p.credit,
      people: p.people,
      blurOverride: p.blurOverride,
      confirmedNames: form.confirmedNames,
    }));
    fd.append('photoMeta', JSON.stringify(meta));
    photos.forEach((p) => fd.append('photos', p.file, p.file.name));

    setSending(true);
    setProgress(0);
    const xhr = new XMLHttpRequest();
    xhr.open('POST', '/api/submissions');
    xhr.upload.onprogress = (ev) => ev.lengthComputable && setProgress(Math.round((ev.loaded / ev.total) * 100));
    xhr.onload = () => {
      setSending(false);
      let data = {};
      try {
        data = JSON.parse(xhr.responseText);
      } catch {
        /* ignore */
      }
      if (xhr.status >= 200 && xhr.status < 300) {
        try {
          localStorage.removeItem(DRAFT_KEY);
        } catch {
          /* ignore */
        }
        nav(`/thanks/${data.id}`);
      } else {
        setServerErrors(data.errors || [{ message: 'Upload failed. Please try again.' }]);
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    };
    xhr.onerror = () => {
      setSending(false);
      setServerErrors([{ message: 'Network error — check your connection and try again.' }]);
    };
    xhr.send(fd);
  };

  const wc = wordCount(form.story);
  const allIssues = showAll ? issues : issues.filter((i) => visible(i.field));
  const hiddenCount = issues.length - allIssues.length;

  const groupOf = (f) => (f.startsWith('contributor') ? 'about' : f.startsWith('photo') ? 'photos' : 'story');
  const steps = [
    { key: 'about', label: 'About you', target: 'contributorName' },
    { key: 'story', label: 'Your story', target: 'title' },
    { key: 'photos', label: 'Photos', target: 'photos' },
  ].map((s) => ({ ...s, open: issues.filter((i) => groupOf(i.field) === s.key).length }));

  return (
    <div className="submit-page">
      <section className="submit-hero">
        <div className="hero-inner">
          <h1>Send your story to the newsletter</h1>
          <p>
            Share news, events and achievements from your team. Fill in the three parts below. The checklist tells you
            exactly what to fix, so your story arrives ready to print.
          </p>
        </div>
      </section>

      <div className="submit-layout">
        <aside className="rail">
          <div className="rail-card">
            <ol className="steps">
              {steps.map((s, n) => (
                <li key={s.key}>
                  <button type="button" className={`step-btn ${s.open ? '' : 'done'}`} onClick={() => jumpTo(s.target)}>
                    <span className="step-dot">{s.open ? n + 1 : <Icon name="check" size={14} />}</span>
                    <span className="step-label">{s.label}</span>
                    <span className="step-state">{s.open ? `${s.open} to fix` : 'Done'}</span>
                  </button>
                </li>
              ))}
            </ol>

            <div className="rail-issues">
              <h3>{issues.length === 0 ? 'Ready to send' : 'Before you send'}</h3>
              {issues.length === 0 && <p className="quiet">Everything checks out. Press Send story when you're ready.</p>}
              <ul>
                {allIssues.map((i) => (
                  <li key={i.id}>
                    <button type="button" className="issue-link" onClick={() => jumpTo(i.field)}>{i.message}</button>
                    <FixButtons issue={i} onFix={applyFix} onConfirm={confirmName} />
                  </li>
                ))}
              </ul>
              {hiddenCount > 0 && (
                <p className="quiet small">{hiddenCount} required field{hiddenCount > 1 ? 's' : ''} still empty</p>
              )}
            </div>
          </div>
        </aside>

        <form className="submit-form" onSubmit={submit} noValidate>
          {serverErrors.length > 0 && (
            <div className="alert">
              <strong>The story wasn't sent. Fix these and try again:</strong>
              <ul>{serverErrors.map((e, i) => <li key={i}>{e.message}</li>)}</ul>
            </div>
          )}

          {/* honeypot: hidden from people, bots fill it */}
          <input className="hp" tabIndex={-1} autoComplete="off" value={form.website} onChange={set('website')} name="website" aria-hidden="true" />

          <section className="panel">
            <header className="panel-head">
              <span className="panel-num">1</span>
              <div>
                <h2>About you</h2>
                <p className="quiet">So the editors can reach you about your story.</p>
              </div>
            </header>
            <div className="grid2">
              <Field id="contributorName" label="Your full name" issues={fieldIssues('contributorName')}>
                <input id="f-contributorName" value={form.contributorName} onChange={set('contributorName')} onBlur={touch('contributorName')} autoComplete="name" />
              </Field>
              <Field id="contributorEmail" label="Email" issues={fieldIssues('contributorEmail')}>
                <input id="f-contributorEmail" type="email" value={form.contributorEmail} onChange={set('contributorEmail')} onBlur={touch('contributorEmail')} autoComplete="email" />
              </Field>
              <Field id="contributorPhone" label="Phone" hint="Optional">
                <input id="f-contributorPhone" type="tel" value={form.contributorPhone} onChange={set('contributorPhone')} autoComplete="tel" />
              </Field>
            </div>
          </section>

          <section className="panel">
            <header className="panel-head">
              <span className="panel-num">2</span>
              <div>
                <h2>Your story</h2>
                <p className="quiet">Who, what, when, where and why. Use full names for everyone you mention.</p>
              </div>
            </header>
            <Field id="title" label="Headline" issues={fieldIssues('title')}>
              <input id="f-title" className="input-lg" value={form.title} onChange={set('title')} onBlur={touch('title')} placeholder="Pune office raises ₹2 lakh for local school" />
            </Field>
            <div className="grid3">
              <Field id="section" label="Section" issues={fieldIssues('section')}>
                <select id="f-section" value={form.section} onChange={set('section')} onBlur={touch('section')}>
                  <option value="">Choose a section</option>
                  {r.sections.map((s) => <option key={s}>{s}</option>)}
                </select>
              </Field>
              <Field id="eventDate" label="Date of the event" issues={fieldIssues('eventDate')}>
                <input id="f-eventDate" type="date" value={form.eventDate} onChange={set('eventDate')} onBlur={touch('eventDate')} />
              </Field>
              <Field id="location" label="Location" issues={fieldIssues('location')}>
                <input id="f-location" value={form.location} onChange={set('location')} onBlur={touch('location')} placeholder="City or venue" />
              </Field>
            </div>
            <Field
              id="story"
              label="Story"
              hint={
                <span className="wordmeter">
                  <span className="wm-bar"><span style={{ width: `${Math.min(100, (wc / r.minStoryWords) * 100)}%` }} className={wc >= r.minStoryWords ? 'ok' : ''} /></span>
                  <span className={wc > r.maxStoryWords ? 'over' : ''}>{wc} of {r.minStoryWords}+ words</span>
                </span>
              }
              issues={fieldIssues('story')}
              onFix={applyFix}
              onConfirm={confirmName}
            >
              <textarea id="f-story" rows={12} value={form.story} onChange={set('story')} onBlur={touch('story')} placeholder="Start with what happened, then add the details readers will want: names, numbers, quotes." />
            </Field>
          </section>

          <section className="panel">
            <header className="panel-head">
              <span className="panel-num">3</span>
              <div>
                <h2>Photos</h2>
                <p className="quiet">
                  {r.minLongEdgePx > 0 ? `At least ${r.minLongEdgePx}px on the long edge. ` : 'Any size is fine; originals print best. '}
                  Every photo needs a caption and the photographer's name. Up to {r.maxPhotos}.
                </p>
              </div>
            </header>

            <div
              id="f-photos"
              className={`dropzone ${dragOver ? 'over' : ''} ${photos.length ? 'compact' : ''}`}
              onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
              onDragLeave={() => setDragOver(false)}
              onDrop={(e) => { e.preventDefault(); setDragOver(false); addFiles(e.dataTransfer.files); }}
              onClick={() => fileInput.current?.click()}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && fileInput.current?.click()}
            >
              <input ref={fileInput} type="file" accept="image/jpeg,image/png,image/webp,image/heic,.heic" multiple hidden onChange={(e) => { addFiles(e.target.files); e.target.value = ''; }} />
              <span className="dz-icon"><Icon name="camera" size={26} /></span>
              <span className="dz-text">
                <strong>{photos.length ? 'Add more photos' : 'Drop photos here or browse'}</strong>
                <span className="quiet small">{photos.length} of {r.maxPhotos} added. JPG, PNG or WebP.</span>
              </span>
            </div>
            {fieldIssues('photos').map((i) => <p key={i.id} className="err-text">{i.message}</p>)}

            <div className="contact-sheet">
              {photos.map((p, idx) => {
                const quality = issues.filter((i) => i.field === `photo.${p.key}`);
                const cap = fieldIssues(`photo.${p.key}.caption`);
                const cred = fieldIssues(`photo.${p.key}.credit`);
                const ppl = fieldIssues(`photo.${p.key}.people`);
                const stamp = p.status === 'analysing' ? ['checking', 'Checking'] : p.status === 'error' ? ['bad', "Can't read"] : quality.length ? ['bad', 'Blurry'] : ['good', 'Sharp'];
                return (
                  <article key={p.key} id={`photo-${p.key}`} className={`frame ${stamp[0]}`}>
                    <div className="frame-img">
                      <img src={p.preview} alt="" />
                      <span className={`stamp ${stamp[0]}`}>
                        {stamp[0] === 'good' && <Icon name="check" size={13} />}
                        {stamp[0] === 'bad' && <Icon name="alert" size={13} />}
                        {stamp[1]}
                      </span>
                      <span className="frame-no">{idx + 1}</span>
                      <span className="frame-tools">
                        <button type="button" onClick={() => movePhoto(p.key, -1)} disabled={idx === 0} aria-label="Move earlier"><Icon name="up" size={15} /></button>
                        <button type="button" onClick={() => movePhoto(p.key, 1)} disabled={idx === photos.length - 1} aria-label="Move later"><Icon name="down" size={15} /></button>
                        <button type="button" onClick={() => removePhoto(p.key)} aria-label="Remove photo"><Icon name="x" size={15} /></button>
                      </span>
                    </div>
                    <div className="frame-meta">
                      <span className="fname" title={p.file.name}>{p.file.name}</span>
                      {p.status === 'ok' && <span>{p.width}×{p.height}px, {(p.file.size / 1048576).toFixed(1)} MB</span>}
                    </div>
                    {quality.length > 0 && (
                      <ul className="frame-problems">
                        {quality.map((q) => (
                          <li key={q.id}>
                            {tidy(q.message)}
                            {q.blurOverride && (
                              <label className="override">
                                <input type="checkbox" checked={p.blurOverride} onChange={(e) => updatePhoto(p.key, { blurOverride: e.target.checked })} />
                                The soft focus is intentional
                              </label>
                            )}
                          </li>
                        ))}
                      </ul>
                    )}
                    <div className="frame-fields">
                      <Field id={`cap-${p.key}`} label="Caption" issues={cap} onFix={applyFix} onConfirm={confirmName} strip={`Photo ${idx + 1} `}>
                        <textarea rows={2} value={p.caption} onChange={(e) => updatePhoto(p.key, { caption: e.target.value })} onBlur={touch(`photo.${p.key}.caption`)} placeholder="Who is in it, what they're doing, where" />
                      </Field>
                      <Field id={`cred-${p.key}`} label="Photographer" issues={cred} onFix={applyFix} onConfirm={confirmName} strip={`Photo ${idx + 1} `}>
                        <input value={p.credit} onChange={(e) => updatePhoto(p.key, { credit: e.target.value })} onBlur={touch(`photo.${p.key}.credit`)} />
                      </Field>
                      <Field id={`ppl-${p.key}`} label="People in the photo" hint="Enter after each" issues={ppl} onFix={applyFix} onConfirm={confirmName} strip={`Photo ${idx + 1} `}>
                        <div className="chips">
                          {p.people.map((n, j) => (
                            <span key={j} className="chip">
                              {n}
                              <button type="button" onClick={() => updatePhoto(p.key, { people: p.people.filter((_, k) => k !== j) })} aria-label={`Remove ${n}`}>×</button>
                            </span>
                          ))}
                          <input
                            value={p.peopleInput}
                            placeholder={p.people.length ? 'Add another' : 'Full name'}
                            onChange={(e) => updatePhoto(p.key, { peopleInput: e.target.value })}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ',') {
                                e.preventDefault();
                                addPerson(p.key);
                              }
                            }}
                            onBlur={() => { addPerson(p.key); touch(`photo.${p.key}.people`)(); }}
                          />
                        </div>
                      </Field>
                    </div>
                  </article>
                );
              })}
            </div>
          </section>

          <div className="send-bar">
            <div className="send-status">
              {issues.length ? (
                <><span className="dot bad" /> {issues.length} thing{issues.length > 1 ? 's' : ''} to fix before sending</>
              ) : (
                <><span className="dot good" /> Ready to send</>
              )}
            </div>
            {/* preventDefault on mousedown keeps focus in the current field, so its error message
                doesn't appear mid-click and push this button out from under the pointer */}
            <button className="btn primary big" disabled={sending || (showAll && issues.length > 0)} onMouseDown={(e) => e.preventDefault()}>
              {sending ? `Sending… ${progress}%` : 'Send story'}
            </button>
            {sending && <div className="progress"><div style={{ width: `${progress}%` }} /></div>}
          </div>
        </form>
      </div>
    </div>
  );
}

function Field({ label, hint, issues = [], children, onFix, onConfirm, strip }) {
  return (
    <div className={`field ${issues.length ? 'has-err' : ''}`}>
      <div className="label-row">
        <label>{label}</label>
        {hint && <span className="hint">{hint}</span>}
      </div>
      {children}
      {issues.map((i) => (
        <div key={i.id} className="err-text">
          <Icon name="alert" size={14} />
          <span>{strip ? tidy(i.message) : i.message}</span>
          <FixButtons issue={i} onFix={onFix} onConfirm={onConfirm} />
        </div>
      ))}
    </div>
  );
}

// "Photo 2 caption: Too short" -> "Too short" when shown under the photo itself
const tidy = (m) => {
  const t = m.replace(/^Photo \d+(\s(caption|credit|people))?:\s*/, '');
  return t.charAt(0).toUpperCase() + t.slice(1);
};

function FixButtons({ issue, onFix, onConfirm }) {
  if (!issue.fix && !issue.confirm) return null;
  return (
    <span className="fix-btns">
      {issue.fix && onFix && <button type="button" className="mini" onClick={() => onFix(issue.fix)}>Use “{issue.fix.to}”</button>}
      {issue.confirm && onConfirm && <button type="button" className="mini ghost" onClick={() => onConfirm(issue.confirm)}>It's spelled right</button>}
    </span>
  );
}
