import { useLocation, useNavigate } from 'react-router-dom';
import { useApp } from '../App.jsx';
import { api } from '../lib/api.js';

// Demo only: one-click switch between the three portals.
export default function DemoSwitcher() {
  const { user, setUser, cfg } = useApp();
  const nav = useNavigate();
  const loc = useLocation();
  const current = loc.pathname.startsWith('/team') ? 'admin' : loc.pathname.startsWith('/client') ? 'client' : 'contributor';

  const go = async (view) => {
    if (view === 'contributor') return nav('/');
    const email = view === 'admin' ? 'editor@demo.com' : 'client@demo.com';
    const wantRole = view === 'admin' ? 'team' : 'client';
    if (user?.role !== wantRole) {
      await api.logout().catch(() => {});
      setUser((await api.devLogin(email)).user);
    }
    nav(view === 'admin' ? '/team' : '/client');
  };

  return (
    <div className="demo-bar">
      <span>Live demo · view as:</span>
      <span className="seg">
        {[['contributor', 'Contributor form'], ['admin', 'Admin portal'], ['client', 'Client view']].map(([k, label]) => (
          <button key={k} className={current === k ? 'on' : ''} onClick={() => go(k)}>{label}</button>
        ))}
      </span>
      <span className="note">
        {cfg.storageMode === 'hosted' ? 'Saved online: everyone with this link sees the same submissions.' : 'Sample data in this tab only; it resets on reload.'}
      </span>
    </div>
  );
}
