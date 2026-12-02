import { useState } from 'react';
import { api } from '../lib/api.js';
import { Icon } from './Icon.jsx';

export const fmtDate = (iso, time) => {
  if (!iso) return '';
  const d = new Date(iso.length === 10 ? iso + 'T00:00:00' : iso);
  return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric', ...(time ? { hour: '2-digit', minute: '2-digit' } : {}) });
};

export function StatusBadge({ status }) {
  return <span className={`badge st-${String(status).replace(/\s/g, '-').toLowerCase()}`}>{status}</span>;
}

export function StoryView({ s, showDownloads }) {
  const [zoom, setZoom] = useState(null);
  return (
    <article className="story">
      <div className="story-meta">
        <span className="section-tag">{s.section}</span>
        <span>{fmtDate(s.eventDate)}</span>
        <span>{s.location}</span>
      </div>
      <h2 className="story-title">{s.title}</h2>
      <p className="story-by">By {s.contributorName}, {s.wordCount} words</p>
      <div className="story-body">
        {s.story.split(/\n{2,}|\r\n\r\n/).map((para, i) => <p key={i}>{para}</p>)}
      </div>
      <h3 className="story-photos-h">Photos <span className="quiet">({s.photos.length})</span></h3>
      <div className="story-photos">
        {s.photos.map((p) => (
          <figure key={p.id}>
            <button className="img-btn" onClick={() => setZoom(p)} aria-label="View larger">
              <img src={api.photoUrl(s.id, p.id)} alt={p.caption} loading="lazy" />
            </button>
            <figcaption>
              <span className="cap">{p.caption}</span>
              <span className="credit">Photo by {p.credit}</span>
              {p.people?.length > 0 && <span className="credit">In the photo: {p.people.join(', ')}</span>}
              <span className="tech">
                {p.width}×{p.height}px
                {showDownloads && (
                  <a href={api.photoUrl(s.id, p.id, true)} download><Icon name="download" size={13} /> Download</a>
                )}
              </span>
            </figcaption>
          </figure>
        ))}
      </div>
      {zoom && (
        <div className="lightbox" onClick={() => setZoom(null)} role="dialog" aria-label="Photo">
          <img src={api.photoUrl(s.id, zoom.id)} alt={zoom.caption} />
          <p>{zoom.caption} <span className="quiet">Photo by {zoom.credit}</span></p>
        </div>
      )}
    </article>
  );
}
