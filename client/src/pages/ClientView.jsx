import { useEffect, useState } from 'react';
import { api } from '../lib/api.js';
import { StoryView, fmtDate } from '../components/StoryView.jsx';
import { Icon } from '../components/Icon.jsx';

// Read-only view for the client team: only stories picked for the issue or approved.
export default function ClientView() {
  const [rows, setRows] = useState(null);
  const [error, setError] = useState('');
  const [open, setOpen] = useState(null);

  useEffect(() => {
    api.list().then((d) => setRows(d.submissions)).catch((e) => setError(e.message));
  }, []);

  if (error) return <div className="center-msg">{error}</div>;
  if (!rows) return <div className="center-msg"><span className="spinner" /> Loading the line-up…</div>;

  if (open) {
    return (
      <div className="page narrow-page">
        <button className="btn ghost small back" onClick={() => setOpen(null)}><Icon name="back" size={15} /> All stories</button>
        <StoryView s={open} />
      </div>
    );
  }

  const [lead, ...rest] = rows;
  return (
    <div className="page">
      <header className="page-head">
        <div>
          <h1>Next issue line-up</h1>
          <p className="quiet">
            {rows.length ? `${rows.length} ${rows.length === 1 ? 'story' : 'stories'} picked by the editorial team.` : 'The editorial team hasn’t picked any stories yet.'}
          </p>
        </div>
      </header>
      {rows.length === 0 ? (
        <div className="empty"><strong>Nothing picked yet</strong><span className="quiet">Stories appear here as soon as the editors pick them.</span></div>
      ) : (
        <div className="lineup">
          <StoryCard s={lead} lead onOpen={() => setOpen(lead)} />
          {rest.map((s) => <StoryCard key={s.id} s={s} onOpen={() => setOpen(s)} />)}
        </div>
      )}
    </div>
  );
}

function StoryCard({ s, lead, onOpen }) {
  return (
    <button className={`story-card ${lead ? 'lead' : ''}`} onClick={onOpen}>
      <div className="sc-img">
        {s.photos[0] ? <img src={api.photoUrl(s.id, s.photos[0].id)} alt="" loading="lazy" /> : <Icon name="camera" size={28} />}
      </div>
      <div className="sc-body">
        <span className="section-tag">{s.section}</span>
        <h3>{s.title}</h3>
        {lead && <p className="sc-excerpt">{s.story.slice(0, 220).trim()}…</p>}
        <p className="quiet small">
          {s.contributorName}, {fmtDate(s.eventDate)}. {s.photos.length} photo{s.photos.length === 1 ? '' : 's'}
        </p>
      </div>
    </button>
  );
}
