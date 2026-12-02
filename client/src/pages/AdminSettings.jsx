import { useEffect, useState } from 'react';
import { api } from '../lib/api.js';
import { useApp } from '../App.jsx';

export default function AdminSettings() {
  const { setCfg } = useApp();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [namesText, setNamesText] = useState('');
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState('');

  useEffect(() => {
    api.adminSettings()
      .then((d) => {
        setData(d);
        setNamesText(d.knownNames.join('\n'));
      })
      .catch((e) => setError(e.message));
  }, []);

  const save = async () => {
    setSaving(true);
    setSaved('');
    setError('');
    try {
      const d = await api.saveNames(namesText.split('\n'));
      setNamesText(d.knownNames.join('\n'));
      setData((x) => ({ ...x, knownNames: d.knownNames }));
      setCfg((c) => ({ ...c, knownNames: d.knownNames }));
      setSaved(`Saved ${d.knownNames.length} names. The submission form uses them straight away.`);
    } catch (e) {
      setError(e.message);
    } finally {
      setSaving(false);
    }
  };

  if (error && !data) return <div className="center-msg">{error}</div>;
  if (!data) return <div className="center-msg">Loading…</div>;

  const r = data.rules;
  const count = namesText.split('\n').filter((n) => n.trim()).length;
  const dirty = namesText.trim() !== data.knownNames.join('\n').trim();

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <h1>Settings</h1>
          <p className="quiet">Manage the names used for spelling checks, and see the quality rules and who can sign in.</p>
        </div>
      </header>

      <div className="settings-grid">
        <section className="panel">
          <h3>Known names ({count})</h3>
          <p className="quiet small">
            One full name per line: staff, regular contributors, people often featured. The form flags close misspellings of
            these (e.g. "Priya Ramen" → "Priya Raman") in credits, people lists, captions and the story.
            {data.storage === 'google' && ' Stored in the "Names" tab of your Google Sheet.'}
          </p>
          <textarea rows={16} value={namesText} onChange={(e) => { setNamesText(e.target.value); setSaved(''); }} />
          <div className="row-between" style={{ marginTop: 10 }}>
            <span>{saved && <span className="ok-text">✓ {saved}</span>}{error && <span className="err-text">{error}</span>}</span>
            <button className="btn small" onClick={save} disabled={saving || !dirty}>{saving ? 'Saving…' : 'Save names'}</button>
          </div>
        </section>

        <div style={{ display: 'grid', gap: 16 }}>
          <section className="panel">
            <h3>Quality rules</h3>
            <table className="kv">
              <tbody>
                <tr><td>Photos per submission</td><td>{r.minPhotos}–{r.maxPhotos}</td></tr>
                <tr><td>Minimum photo resolution</td><td>{r.minLongEdgePx > 0 ? `${r.minLongEdgePx}px long edge` : 'Any size'}</td></tr>
                <tr><td>Minimum file size</td><td>{r.minFileKb > 0 ? `${r.minFileKb} KB` : 'Any size'}</td></tr>
                <tr><td>Upload limit per photo</td><td>{r.maxFileMb} MB</td></tr>
                <tr><td>Blur threshold (sharpness)</td><td>{r.blurThreshold}</td></tr>
                <tr><td>Contributors can override blur</td><td>{r.allowBlurOverride ? 'Yes' : 'No'}</td></tr>
                <tr><td>Minimum caption</td><td>{r.minCaptionChars} characters</td></tr>
                <tr><td>Story length</td><td>{r.minStoryWords}–{r.maxStoryWords} words</td></tr>
                <tr><td>Sections</td><td>{r.sections.join(', ')}</td></tr>
              </tbody>
            </table>
            <p className="quiet small">Change these in the server's environment settings (.env) and restart.</p>
          </section>

          <section className="panel">
            <h3>Who can sign in</h3>
            <div className="lbl">Admin (editorial team)</div>
            <div className="access-list">
              {[...data.access.teamEmails, ...data.access.teamDomains.map((d) => `anyone @${d}`)].map((e) => <span key={e} className="chip">{e}</span>)}
              {!data.access.teamEmails.length && !data.access.teamDomains.length && <span className="quiet small">Nobody yet</span>}
            </div>
            <div className="lbl">Client team (read-only view)</div>
            <div className="access-list">
              {[...data.access.clientEmails, ...data.access.clientDomains.map((d) => `anyone @${d}`)].map((e) => <span key={e} className="chip">{e}</span>)}
              {!data.access.clientEmails.length && !data.access.clientDomains.length && <span className="quiet small">Nobody yet</span>}
            </div>
            <p className="quiet small">Set with TEAM_EMAILS / TEAM_DOMAINS and CLIENT_EMAILS / CLIENT_DOMAINS.</p>
          </section>

          <section className="panel">
            <h3>Integrations</h3>
            <table className="kv">
              <tbody>
                <tr><td>Storage</td><td>{data.storage === 'google' ? 'Google Drive + Sheets' : data.storage === 'demo-hosted' ? 'Hosted demo database' : data.storage === 'demo' ? 'Demo (this browser tab)' : 'Local folder (development)'}</td></tr>
                <tr><td>AI article drafting</td><td>{data.draftingEnabled ? 'On' : 'Off'}</td></tr>
              </tbody>
            </table>
          </section>
        </div>
      </div>
    </div>
  );
}
