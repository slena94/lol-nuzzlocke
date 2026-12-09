import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import { fmtDate, useGame } from '../game.js';
import RecoveryCode from '../components/RecoveryCode.jsx';

export default function AccountPage() {
  const { user, setUser } = useGame();
  return (
    <div className="account">
      <Link to="/" className="back">
        ← Historique
      </Link>
      <h1>Mon compte</h1>
      <p className="muted">
        {user.email} · inscrit le {fmtDate(user.createdAt)}
        {user.isAdmin && ' · administrateur'}
      </p>
      {user.isAdmin && <InviteAdmin />}
      <PasswordForm onDone={setUser} />
      <RecoverySection user={user} onDone={() => setUser({ ...user, hasRecovery: true })} />
      <DeleteForm onDone={() => setUser(null)} />
    </div>
  );
}

function PasswordForm({ onDone }) {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [msg, setMsg] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setError(null);
    setMsg(null);
    if (next !== confirm) return setError('Les deux nouveaux mots de passe ne correspondent pas.');
    setBusy(true);
    try {
      onDone(await api.changePassword({ current, next }));
      setMsg('Mot de passe modifié. Vos autres appareils ont été déconnectés.');
      setCurrent('');
      setNext('');
      setConfirm('');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="panel-form" onSubmit={submit}>
      <h2>Changer de mot de passe</h2>
      <label>
        Mot de passe actuel
        <input type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} required />
      </label>
      <label>
        Nouveau mot de passe
        <input type="password" autoComplete="new-password" minLength={8} value={next} onChange={(e) => setNext(e.target.value)} required />
      </label>
      <label>
        Confirmer le nouveau mot de passe
        <input type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} required />
      </label>
      {error && <div className="alert">{error}</div>}
      {msg && <div className="notice">{msg}</div>}
      <button className="btn btn-primary" disabled={busy}>
        Enregistrer
      </button>
    </form>
  );
}

function DeleteForm({ onDone }) {
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState('');
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api.deleteAccount(password);
      onDone();
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  return (
    <form className="panel-form danger" onSubmit={submit}>
      <h2>Supprimer mon compte</h2>
      <p className="muted small">Votre compte et tous vos runs seront effacés définitivement.</p>
      {!open ? (
        <button type="button" className="btn btn-loss" onClick={() => setOpen(true)}>
          Supprimer mon compte…
        </button>
      ) : (
        <>
          <label>
            Confirmez avec votre mot de passe
            <input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required autoFocus />
          </label>
          {error && <div className="alert">{error}</div>}
          <div className="row">
            <button className="btn btn-loss" disabled={busy}>
              Supprimer définitivement
            </button>
            <button type="button" className="btn btn-ghost" onClick={() => setOpen(false)}>
              Annuler
            </button>
          </div>
        </>
      )}
    </form>
  );
}

function RecoverySection({ user, onDone }) {
  const [password, setPassword] = useState('');
  const [code, setCode] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  if (code)
    return (
      <div className="panel-form">
        <RecoveryCode code={code} email={user.email} onDone={() => (setCode(null), onDone())} doneLabel="Terminé" />
      </div>
    );

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      setCode((await api.newRecoveryCode(password)).recoveryCode);
      setPassword('');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="panel-form" onSubmit={submit}>
      <h2>Code de secours</h2>
      {user.hasRecovery ? (
        <p className="muted small">
          Il vous permet de changer de mot de passe vous-même si vous l’oubliez. Si vous l’avez perdu, générez-en un nouveau : l’ancien ne fonctionnera
          plus.
        </p>
      ) : (
        <div className="alert">Vous n’avez pas encore de code de secours. Créez-en un pour pouvoir récupérer votre compte en cas d’oubli du mot de passe.</div>
      )}
      <label>
        Votre mot de passe actuel
        <input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
      </label>
      {error && <div className="alert">{error}</div>}
      <button className="btn btn-primary" disabled={busy}>
        {user.hasRecovery ? 'Générer un nouveau code' : 'Créer mon code de secours'}
      </button>
    </form>
  );
}

function InviteAdmin() {
  const [code, setCode] = useState(null);
  const [draft, setDraft] = useState('');
  const [msg, setMsg] = useState(null);
  const [error, setError] = useState(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    api.getInvite().then((r) => (setCode(r.code), setDraft(r.code ?? ''))).catch((e) => setError(e.message));
  }, []);

  const link = code ? `${location.origin}/?invitation=${encodeURIComponent(code)}` : '';
  const save = async (e) => {
    e.preventDefault();
    setError(null);
    setMsg(null);
    try {
      const r = await api.setInvite(draft);
      setCode(r.code);
      setMsg('Code enregistré. L’ancien code ne permet plus de s’inscrire (les comptes existants ne sont pas touchés).');
    } catch (err) {
      setError(err.message);
    }
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {}
  };

  return (
    <form className="panel-form admin" onSubmit={save}>
      <h2>Code d’invitation</h2>
      <p className="muted small">Obligatoire pour créer un compte. Envoyez le lien ci-dessous à vos amis : le code y est déjà rempli.</p>
      {code && (
        <div className="invite-link">
          <code>{link}</code>
          <button type="button" className="btn btn-sm" onClick={copy}>
            {copied ? 'Copié ✓' : 'Copier le lien'}
          </button>
        </div>
      )}
      <label>
        Code actuel
        <input value={draft} onChange={(e) => setDraft(e.target.value)} minLength={6} maxLength={64} required autoComplete="off" />
      </label>
      {error && <div className="alert">{error}</div>}
      {msg && <div className="notice">{msg}</div>}
      <button className="btn btn-primary" disabled={draft === code}>
        Changer le code
      </button>
    </form>
  );
}

