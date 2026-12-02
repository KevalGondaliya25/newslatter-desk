import { createContext, useContext, useEffect, useState } from 'react';
import { Routes, Route, Navigate, Link, NavLink, useNavigate, useLocation } from 'react-router-dom';
import { api } from './lib/api.js';
import SubmitPage from './pages/SubmitPage.jsx';
import ThanksPage from './pages/ThanksPage.jsx';
import LoginPage from './pages/LoginPage.jsx';
import TeamDashboard from './pages/TeamDashboard.jsx';
import ClientView from './pages/ClientView.jsx';
import AdminSettings from './pages/AdminSettings.jsx';
import DemoSwitcher from './demo/DemoSwitcher.jsx';
import { Icon } from './components/Icon.jsx';

const AppCtx = createContext(null);
export const useApp = () => useContext(AppCtx);

export default function App() {
  const [cfg, setCfg] = useState(null);
  const [user, setUser] = useState(undefined); // undefined = loading, null = signed out
  const [loadError, setLoadError] = useState('');
  const loc = useLocation();

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [loc.pathname]);

  useEffect(() => {
    api.config().then(setCfg).catch(() => setLoadError('The portal could not reach its server. Refresh the page in a minute.'));
    api.me().then((d) => setUser(d.user)).catch(() => setUser(null));
  }, []);

  if (loadError) return <div className="center-msg">{loadError}</div>;
  if (!cfg) return <div className="center-msg"><span className="spinner" /> Loading the portal…</div>;

  const inApp = user && (loc.pathname.startsWith('/team') || loc.pathname.startsWith('/client'));

  return (
    <AppCtx.Provider value={{ cfg, setCfg, user, setUser }}>
      <div className={cfg.demo ? 'has-demo' : ''}>
      {cfg.demo && <DemoSwitcher />}
      {inApp ? (
        <div className="shell">
          <Sidebar />
          <main className="shell-main">
            <Pages />
          </main>
        </div>
      ) : (
        <>
          <PublicHeader />
          <main className="public-main">
            <Pages />
          </main>
        </>
      )}
      </div>
    </AppCtx.Provider>
  );
}

function Pages() {
  return (
    <Routes>
      <Route path="/" element={<SubmitPage />} />
      <Route path="/thanks/:id" element={<ThanksPage />} />
      <Route path="/login" element={<LoginPage />} />
      <Route path="/team" element={<Guard role="team"><TeamDashboard /></Guard>} />
      <Route path="/team/settings" element={<Guard role="team"><AdminSettings /></Guard>} />
      <Route path="/client" element={<Guard role="client"><ClientView /></Guard>} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

function Guard({ role, children }) {
  const { user } = useApp();
  if (user === undefined) return <div className="center-msg"><span className="spinner" /></div>;
  if (!user) return <Navigate to="/login" replace />;
  if (user.role !== role) return <Navigate to={user.role === 'team' ? '/team' : '/client'} replace />;
  return children;
}

function Brand({ light }) {
  return (
    <span className={`brand ${light ? 'light' : ''}`}>
      <span className="brand-mark" aria-hidden="true">
        <svg viewBox="0 0 24 24" width="18" height="18"><path d="M4 5h11a3 3 0 0 1 3 3v11H7a3 3 0 0 1-3-3V5Z" fill="none" stroke="currentColor" strokeWidth="2" /><path d="M8 9h6M8 13h6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /><path d="M18 9h2v8a2 2 0 0 1-2 2" fill="none" stroke="currentColor" strokeWidth="2" /></svg>
      </span>
      <span>Newsletter desk</span>
    </span>
  );
}

function PublicHeader() {
  const { user } = useApp();
  return (
    <header className="public-header">
      <Link to="/" className="brand-link"><Brand /></Link>
      {user ? (
        <Link to={user.role === 'team' ? '/team' : '/client'} className="btn ghost small">
          {user.role === 'team' ? 'Open admin portal' : 'Open client view'}
        </Link>
      ) : (
        <Link to="/login" className="header-link">Admin sign-in</Link>
      )}
    </header>
  );
}

function Sidebar() {
  const { user, setUser } = useApp();
  const nav = useNavigate();
  const logout = async () => {
    await api.logout().catch(() => {});
    window.google?.accounts?.id?.disableAutoSelect?.();
    setUser(null);
    nav('/login');
  };
  const initials = (user.name || user.email).slice(0, 2).toUpperCase();
  return (
    <aside className="sidebar">
      <Link to={user.role === 'team' ? '/team' : '/client'} className="brand-link"><Brand light /></Link>
      <div className="side-role">{user.role === 'team' ? 'Admin portal' : 'Client review'}</div>
      <nav className="side-nav">
        {user.role === 'team' ? (
          <>
            <NavLink to="/team" end><Icon name="inbox" /> Submissions</NavLink>
            <NavLink to="/team/settings"><Icon name="settings" /> Settings</NavLink>
          </>
        ) : (
          <NavLink to="/client"><Icon name="layout" /> Issue line-up</NavLink>
        )}
        <Link to="/"><Icon name="form" /> Contributor form</Link>
      </nav>
      <div className="side-user">
        <span className="avatar">{initials}</span>
        <span className="side-email" title={user.email}>{user.email}</span>
        <button className="icon-btn" onClick={logout} title="Sign out" aria-label="Sign out"><Icon name="logout" /></button>
      </div>
    </aside>
  );
}
