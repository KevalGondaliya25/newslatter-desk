import { useEffect, useRef, useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { useApp } from '../App.jsx';
import { api } from '../lib/api.js';

export default function LoginPage() {
  const { cfg, user, setUser } = useApp();
  const nav = useNavigate();
  const btnRef = useRef(null);
  const [error, setError] = useState('');
  const [devEmail, setDevEmail] = useState('');

  const done = (u) => {
    setUser(u);
    nav(u.role === 'team' ? '/team' : '/client');
  };

  useEffect(() => {
    if (!cfg.googleClientId) return;
    let tries = 0;
    const t = setInterval(() => {
      const g = window.google?.accounts?.id;
      if (!g && tries++ < 50) return;
      clearInterval(t);
      if (!g) return setError('Google sign-in could not load. Check your connection or ad blocker.');
      g.initialize({
        client_id: cfg.googleClientId,
        callback: async ({ credential }) => {
          setError('');
          try {
            done((await api.googleLogin(credential)).user);
          } catch (e) {
            setError(e.message);
          }
        },
      });
      if (btnRef.current) g.renderButton(btnRef.current, { theme: 'outline', size: 'large', width: 280, text: 'signin_with' });
    }, 100);
    return () => clearInterval(t);
  }, [cfg.googleClientId]);

  if (user) return <Navigate to={user.role === 'team' ? '/team' : '/client'} replace />;

  const dev = async (e) => {
    e.preventDefault();
    setError('');
    try {
      done((await api.devLogin(devEmail)).user);
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <div className="login-split">
      <section className="login-art">
        <h1>Every story, checked before it reaches your desk.</h1>
        <p>Review submissions, pick stories for the issue and keep photos, captions and names in order.</p>
        <div className="login-frames" aria-hidden="true">
          <span className="lf good">Sharp</span>
          <span className="lf bad">Blurry</span>
          <span className="lf good">Sharp</span>
        </div>
      </section>
      <section className="login-box">
        <h2>Sign in</h2>
        <p className="quiet">For the editorial team and client reviewers. Contributors don't need an account.</p>
        {cfg.googleClientId ? (
          <div ref={btnRef} className="gbtn" />
        ) : !cfg.demo ? (
          <p className="notice">Google sign-in isn't set up yet. Add GOOGLE_CLIENT_ID to the server settings.</p>
        ) : null}
        {cfg.devLogin && (
          <form onSubmit={dev} className="devlogin">
            {!cfg.demo && <div className="divider"><span>Development only</span></div>}
            {cfg.demo && (
              <div className="demo-accounts">
                <button type="button" onClick={() => setDevEmail('editor@demo.com')} className={devEmail === 'editor@demo.com' ? 'on' : ''}>
                  <strong>Admin</strong><span>editor@demo.com</span>
                </button>
                <button type="button" onClick={() => setDevEmail('client@demo.com')} className={devEmail === 'client@demo.com' ? 'on' : ''}>
                  <strong>Client</strong><span>client@demo.com</span>
                </button>
              </div>
            )}
            <label className="lbl" htmlFor="dev-email">Email</label>
            <input id="dev-email" type="email" placeholder="name@company.com" value={devEmail} onChange={(e) => setDevEmail(e.target.value)} required />
            <button className="btn primary">{cfg.demo ? 'Sign in to the demo' : 'Sign in without Google'}</button>
          </form>
        )}
        {error && <p className="err-text">{error}</p>}
      </section>
    </div>
  );
}
