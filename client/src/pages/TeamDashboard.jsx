import { useEffect, useMemo, useState } from 'react';
import { useApp } from '../App.jsx';
import { api } from '../lib/api.js';
import { StoryView, StatusBadge, fmtDate } from '../components/StoryView.jsx';
import { Icon } from '../components/Icon.jsx';

export default function TeamDashboard() {
  const { cfg } = useApp();
  const [rows, setRows] = useState(null);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('All');
  const [section, setSection] = useState('');
  const [selectedOnly, setSelectedOnly] = useState(false);
  const [q, setQ] = useState('');
  const [openId, setOpenId] = useState(null);
  const [loading, setLoading] = useState(false);

  const load = () => {
    setLoading(true);
    return api.list()
      .then((d) => setRows(d.submissions))
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  };
  useEffect(() => {
    load();
  }, []);

  const counts = useMemo(() => {
    const c = { All: rows?.length || 0 };
    cfg.statuses.forEach((s) => (c[s] = rows?.filter((r) => r.status === s).length || 0));
    return c;
  }, [rows, cfg.statuses]);

  const filtered = useMemo(() => {
    if (!rows) return [];
    const needle = q.trim().toLowerCase();
    return rows.filter(
      (r) =>
        (status === 'All' || r.status === status) &&
        (!section || r.section === section) &&
        (!selectedOnly || r.selected) &&
        (!needle || [r.title, r.contributorName, r.contributorEmail, r.id, r.location].join(' ').toLowerCase().includes(needle)),
    );
  }, [rows, status, section, selectedOnly, q]);

  const replace = (s) => setRows((rs) => rs.map((r) => (r.id === s.id ? s : r)));
  const quickSelect = async (r, e) => {
    e.stopPropagation();
    try {
      replace((await api.update(r.id, { selected: !r.selected })).submission);
    } catch (err) {
      setError(err.message);
    }
  };

  const open = rows?.find((r) => r.id === openId);
  const selectedCount = rows?.filter((r) => r.selected).length || 0;
  const monthKey = new Date().toISOString().slice(0, 7);
  const thisMonth = rows?.filter((r) => (r.submittedAt || '').startsWith(monthKey)).length || 0;
  const pick = (st, sel = false) => { setStatus(st); setSelectedOnly(sel); };

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <h1>Submissions</h1>
          <p className="quiet">Review what contributors sent and pick stories for the next issue.</p>
        </div>
        <button className="btn ghost" onClick={load} disabled={loading}>
          <Icon name="refresh" size={16} /> {loading ? 'Refreshing…' : 'Refresh'}
        </button>
      </header>

      {error && <div className="alert" role="alert" onClick={() => setError('')}>{error}</div>}

      {rows && (
        <div className="metrics">
          <button className={`metric ${status === 'New' && !selectedOnly ? 'on' : ''}`} onClick={() => pick('New')}>
            <span className={`m-n ${counts.New ? 'attn' : ''}`}>{counts.New}</span>
            <span className="m-l">Waiting for review</span>
          </button>
          <button className={`metric ${status === 'Needs changes' ? 'on' : ''}`} onClick={() => pick('Needs changes')}>
            <span className="m-n">{counts['Needs changes']}</span>
            <span className="m-l">Sent back for changes</span>
          </button>
          <button className={`metric pick ${selectedOnly ? 'on' : ''}`} onClick={() => pick('All', true)}>
            <span className="m-n">{selectedCount}</span>
            <span className="m-l">Picked for next issue</span>
          </button>
          <button className={`metric ${status === 'All' && !selectedOnly ? 'on' : ''}`} onClick={() => pick('All')}>
            <span className="m-n">{rows.length}</span>
            <span className="m-l">All submissions, {thisMonth} this month</span>
          </button>
        </div>
      )}

      <div className="toolbar">
        <div className="seg-tabs" role="tablist">
          {['All', ...cfg.statuses].map((s) => (
            <button key={s} role="tab" aria-selected={status === s} className={status === s ? 'on' : ''} onClick={() => setStatus(s)}>
              {s} <span className="count">{counts[s]}</span>
            </button>
          ))}
        </div>
        <div className="filters">
          <label className="search">
            <Icon name="search" size={16} />
            <input placeholder="Search headline, contributor or reference" value={q} onChange={(e) => setQ(e.target.value)} />
          </label>
          <select value={section} onChange={(e) => setSection(e.target.value)} aria-label="Section">
            <option value="">All sections</option>
            {cfg.rules.sections.map((s) => <option key={s}>{s}</option>)}
          </select>
          <label className="toggle">
            <input type="checkbox" checked={selectedOnly} onChange={(e) => setSelectedOnly(e.target.checked)} />
            <span className="track"><span /></span> Picked only
          </label>
        </div>
      </div>

      {!rows ? (
        <div className="empty"><span className="spinner" /> Loading submissions…</div>
      ) : filtered.length === 0 ? (
        <div className="empty">
          <strong>{rows.length ? 'No submissions match these filters.' : 'No submissions yet.'}</strong>
          <span className="quiet">{rows.length ? 'Clear the search or pick another status.' : 'Share the contributor form link to start receiving stories.'}</span>
        </div>
      ) : (
        <div className="list">
          {filtered.map((r) => (
            <div
              key={r.id}
              className={`row ${openId === r.id ? 'active' : ''}`}
              onClick={() => setOpenId(r.id)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => e.key === 'Enter' && setOpenId(r.id)}
            >
              <button className={`pick-btn ${r.selected ? 'on' : ''}`} onClick={(e) => quickSelect(r, e)} title={r.selected ? 'Remove from next issue' : 'Pick for next issue'} aria-label={r.selected ? 'Remove from next issue' : 'Pick for next issue'}>
                <Icon name="star" size={18} fill={r.selected} />
              </button>
              <div className="row-thumb">
                {r.photos?.[0] ? <img src={api.photoUrl(r.id, r.photos[0].id)} alt="" loading="lazy" /> : <Icon name="camera" />}
                {r.photos?.length > 1 && <span className="thumb-count">+{r.photos.length - 1}</span>}
              </div>
              <div className="row-main">
                <div className="row-title">{r.title}</div>
                <div className="row-sub">
                  <span>{r.contributorName}</span>
                  <span>{r.section}</span>
                  <span>{r.location}</span>
                </div>
              </div>
              <div className="row-date">{fmtDate(r.submittedAt)}</div>
              <StatusBadge status={r.status} />
            </div>
          ))}
        </div>
      )}

      {open && <ReviewDrawer s={open} onClose={() => setOpenId(null)} onChange={replace} />}
    </div>
  );
}

function ReviewDrawer({ s, onClose, onChange }) {
  const { cfg } = useApp();
  const [notes, setNotes] = useState(s.notes || '');
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');

  useEffect(() => {
    setNotes(s.notes || '');
  }, [s.id]); // eslint-disable-line
  useEffect(() => {
    const k = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);

  const save = async (patch, label) => {
    setBusy(label);
    setErr('');
    try {
      onChange((await api.update(s.id, patch)).submission);
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy('');
    }
  };
  const draft = async () => {
    setBusy('draft');
    setErr('');
    try {
      onChange((await api.draft(s.id)).submission);
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy('');
    }
  };

  return (
    <div className="drawer-backdrop" onClick={onClose}>
      <aside className="drawer" onClick={(e) => e.stopPropagation()} role="dialog" aria-label={`Review ${s.title}`}>
        <div className="drawer-bar">
          <span className="ref">Ref {s.id}</span>
          <div className="drawer-actions">
            {s.folderUrl && <a className="btn ghost small" href={s.folderUrl} target="_blank" rel="noreferrer"><Icon name="external" size={15} /> Drive folder</a>}
            <button className="icon-btn" onClick={onClose} aria-label="Close"><Icon name="x" /></button>
          </div>
        </div>

        <section className="review-box">
          <div className="lbl">Status</div>
          <div className="status-row">
            {cfg.statuses.map((st) => (
              <button key={st} className={`status-pill ${s.status === st ? 'on' : ''} st-${st.replace(/\s/g, '-').toLowerCase()}`} disabled={!!busy} onClick={() => save({ status: st }, 'status')}>
                {st}
              </button>
            ))}
          </div>
          <label className={`pick-toggle ${s.selected ? 'on' : ''}`}>
            <input type="checkbox" checked={!!s.selected} disabled={!!busy} onChange={(e) => save({ selected: e.target.checked }, 'select')} />
            <Icon name="star" size={18} fill={s.selected} />
            <span>
              <strong>{s.selected ? 'Picked for the next issue' : 'Pick for the next issue'}</strong>
              <span className="quiet small">Picked stories appear in the client view.</span>
            </span>
          </label>
          <div className="lbl">Notes for the team</div>
          <textarea rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Only admins see these notes" />
          <div className="row-between">
            <a className="contact" href={`mailto:${s.contributorEmail}?subject=${encodeURIComponent('Your newsletter story: ' + s.title)}`}>
              <Icon name="mail" size={15} /> {s.contributorName}, {s.contributorEmail}
            </a>
            <button className="btn small" disabled={busy === 'notes' || notes === (s.notes || '')} onClick={() => save({ notes }, 'notes')}>
              {busy === 'notes' ? 'Saving…' : 'Save notes'}
            </button>
          </div>
          {s.contributorPhone && <div className="quiet small">Phone {s.contributorPhone}</div>}
          {err && <p className="err-text">{err}</p>}
        </section>

        <StoryView s={s} showDownloads />

        {cfg.draftingEnabled && (
          <section className="review-box">
            <div className="row-between">
              <h3>Article draft</h3>
              <button className="btn small" onClick={draft} disabled={busy === 'draft'}>
                {busy === 'draft' ? 'Writing draft…' : s.draftText ? 'Write again' : 'Write a draft'}
              </button>
            </div>
            {s.draftUrl && <p><a href={s.draftUrl} target="_blank" rel="noreferrer">Open the Google Doc</a></p>}
            {s.draftText ? <pre className="draft-text">{s.draftText}</pre> : <p className="quiet small">Turns this submission into a polished article and saves it as a Google Doc.</p>}
          </section>
        )}

        {s.history?.length > 0 && (
          <section className="review-box">
            <h3>Activity</h3>
            <ol className="timeline">
              {[...s.history].reverse().map((h, i) => (
                <li key={i}>
                  <span className="t-what">{h.action}</span>
                  <span className="quiet small">{h.by}, {fmtDate(h.at, true)}</span>
                </li>
              ))}
            </ol>
          </section>
        )}
      </aside>
    </div>
  );
}
