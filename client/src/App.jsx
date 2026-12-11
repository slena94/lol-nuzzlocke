import { useCallback, useEffect, useState } from 'react';
import { Link, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { api } from './api.js';
import { GameContext } from './game.js';
import Home from './pages/Home.jsx';
import RunPage from './pages/RunPage.jsx';
import GlobalDex from './pages/GlobalDex.jsx';
import AuthPage, { ResetPage } from './pages/AuthPage.jsx';
import AccountPage from './pages/AccountPage.jsx';
import Leaderboard from './pages/Leaderboard.jsx';
import RulesPage from './pages/RulesPage.jsx';

export default function App() {
  const [base, setBase] = useState(null); // config + liste des champions (publiques)
  const [user, setUser] = useState(undefined); // undefined = en cours de vérification, null = déconnecté
  const [error, setError] = useState(null);
  const [redirecting, setRedirecting] = useState(null);
  const nav = useNavigate();
  const { pathname } = useLocation();
  const isReset = pathname === '/reinitialiser';
  const isRules = pathname === '/regles'; // lisible sans compte

  useEffect(() => {
    Promise.all([api.config(), api.champions()])
      .then(([config, dd]) => {
        // Ouvert depuis une autre adresse que l'officielle (ancien lien de déploiement…) : on y renvoie.
        const canonical = config.canonicalHost;
        if (canonical && location.host !== canonical) {
          setRedirecting(canonical);
          location.replace(`https://${canonical}${location.pathname}${location.search}${location.hash}`);
          return;
        }
        setBase({ config, dd, rules: config.rules });
      })
      .catch((e) => setError(e.message));
    api.me().then(setUser).catch(() => setUser(null));
  }, []);

  useEffect(() => {
    const onExpired = () => setUser(null);
    window.addEventListener('auth:expired', onExpired);
    return () => window.removeEventListener('auth:expired', onExpired);
  }, []);

  const logout = useCallback(async () => {
    await api.logout().catch(() => {});
    setUser(null);
    nav('/');
  }, [nav]);

  const ctx = base && user ? { ...base, user, setUser, logout } : null;

  return (
    <div className="app">
      <header className="topbar">
        <Link to="/" className="brand">
          <span className="brand-mark">◆</span>
          <span>
            Nuzlocke <em>de la Faille</em>
          </span>
        </Link>
        {user && (
          <nav className="topnav">
            <Link to="/">Runs</Link>
            <Link to="/pokedex">Pokédex</Link>
            <Link to="/classements">Classements</Link>
            <Link to="/regles">Règles</Link>
          </nav>
        )}
        {!user && (
          <nav className="topnav">
            <Link to="/regles">Règles du jeu</Link>
          </nav>
        )}
        {base && !base.config.riotEnabled && <span className="pill pill-warn">Mode simulation — aucune clé API Riot</span>}
        {base?.dd.offline && <span className="pill pill-warn">Data Dragon hors-ligne</span>}
        {user && (
          <div className="user-menu">
            <Link to="/compte" className="user-email" title="Mon compte">
              {user.email}
            </Link>
            <button className="btn btn-ghost btn-sm" onClick={logout}>
              Déconnexion
            </button>
          </div>
        )}
      </header>
      <main>
        {error && <div className="alert">Impossible de joindre le serveur : {error}</div>}
        {redirecting && <div className="loading">Redirection vers la dernière version du site ({redirecting})…</div>}
        {(!base || user === undefined) && !error && !redirecting && <div className="loading">Chargement de la Faille…</div>}
        {base && user !== undefined && isRules && <RulesPage config={base.config} loggedIn={!!user} />}
        {base && user !== undefined && isReset && <ResetPage onAuth={(u) => (setUser(u), nav('/'))} />}
        {base && user === null && !isReset && !isRules && <AuthPage config={base.config} onAuth={setUser} />}
        {ctx && !isReset && !isRules && (
          <GameContext.Provider value={ctx}>
            <Routes>
              <Route path="/" element={<Home />} />
              <Route path="/run/:id" element={<RunPage />} />
              <Route path="/pokedex" element={<GlobalDex />} />
              <Route path="/compte" element={<AccountPage />} />
              <Route path="/classements" element={<Leaderboard />} />
            </Routes>
          </GameContext.Provider>
        )}
      </main>
    </div>
  );
}
