import { useState } from 'react';
import { api } from '../api.js';
import RecoveryCode from '../components/RecoveryCode.jsx';

/** Connexion, création de compte (sur invitation) et mot de passe oublié. */
export default function AuthPage({ config, onAuth }) {
  const [tab, setTab] = useState('login'); // login | register | forgot
  const [pending, setPending] = useState(null); // { user, recoveryCode } à afficher avant d'entrer

  if (pending)
    return (
      <div className="auth auth-single">
        <div className="auth-card">
          <RecoveryCode code={pending.recoveryCode} email={pending.user.email} onDone={() => onAuth(pending.user)} doneLabel="Entrer dans la Faille" />
        </div>
      </div>
    );

  return (
    <div className="auth">
      <section className="auth-intro">
        <h1>Nuzlocke de la Faille</h1>
        <p>
          Un starter tiré au sort, des champions capturés au combat, et chaque défaite est définitive. Le site est sur invitation : demandez le code à la
          personne qui vous a envoyé le lien. Une fois inscrit, vous pouvez lancer des runs avec autant de comptes Riot que vous voulez.
        </p>
        <a href="/regles" className="btn rules-cta">
          📖 Lire les règles du jeu
        </a>
      </section>
      <div className="auth-card">
        {tab !== 'forgot' && (
          <div className="seg-control">
            <button type="button" className={tab === 'login' ? 'on' : ''} onClick={() => setTab('login')}>
              Connexion
            </button>
            <button type="button" className={tab === 'register' ? 'on' : ''} onClick={() => setTab('register')}>
              Créer un compte
            </button>
          </div>
        )}
        {tab === 'login' && <LoginForm onAuth={onAuth} onForgot={() => setTab('forgot')} />}
        {tab === 'register' && <RegisterForm onRegistered={(r) => setPending({ user: r, recoveryCode: r.recoveryCode })} />}
        {tab === 'forgot' && (
          <Forgot config={config} onBack={() => setTab('login')} onRecovered={(r) => setPending({ user: r, recoveryCode: r.recoveryCode })} />
        )}
      </div>
    </div>
  );
}

function useForm() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const run = (fn) => async (e) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await fn();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, setError, run };
}

function PasswordInput({ value, onChange, autoComplete, label = 'Mot de passe', hint }) {
  const [show, setShow] = useState(false);
  return (
    <label>
      {label}
      <div className="pw-field">
        <input type={show ? 'text' : 'password'} autoComplete={autoComplete} value={value} onChange={(e) => onChange(e.target.value)} required />
        <button type="button" className="pw-toggle" onClick={() => setShow((v) => !v)}>
          {show ? 'Masquer' : 'Afficher'}
        </button>
      </div>
      {hint && <small className="muted">{hint}</small>}
    </label>
  );
}

function LoginForm({ onAuth, onForgot }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const f = useForm();
  return (
    <form className="auth-form" onSubmit={f.run(async () => onAuth(await api.login({ email, password })))}>
      <label>
        Adresse e-mail
        <input type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoFocus />
      </label>
      <PasswordInput value={password} onChange={setPassword} autoComplete="current-password" />
      {f.error && <div className="alert">{f.error}</div>}
      <button className="btn btn-primary btn-lg" disabled={f.busy}>
        {f.busy ? '…' : 'Se connecter'}
      </button>
      <button type="button" className="link-btn" onClick={onForgot}>
        Mot de passe oublié ?
      </button>
    </form>
  );
}

function RegisterForm({ onRegistered }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [invite, setInvite] = useState(() => new URLSearchParams(location.search).get('invitation') ?? '');
  const f = useForm();
  const submit = f.run(async () => {
    if (password !== confirm) throw new Error('Les deux mots de passe ne correspondent pas.');
    onRegistered(await api.register({ email, password, invite }));
  });
  return (
    <form className="auth-form" onSubmit={submit}>
      <label>
        Code d’invitation
        <input value={invite} onChange={(e) => setInvite(e.target.value)} required autoComplete="off" placeholder="Donné par l’administrateur du site" />
      </label>
      <label>
        Adresse e-mail
        <input type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
      </label>
      <PasswordInput value={password} onChange={setPassword} autoComplete="new-password" hint="8 caractères minimum." />
      <PasswordInput value={confirm} onChange={setConfirm} autoComplete="new-password" label="Confirmer le mot de passe" />
      {f.error && <div className="alert">{f.error}</div>}
      <button className="btn btn-primary btn-lg" disabled={f.busy}>
        {f.busy ? '…' : 'Créer mon compte'}
      </button>
    </form>
  );
}

function Forgot({ config, onBack, onRecovered }) {
  const [mode, setMode] = useState(config.mailEnabled ? 'email' : 'code');
  return (
    <div className="auth-form">
      <h2 className="auth-title">Mot de passe oublié</h2>
      {config.mailEnabled && (
        <div className="seg-control">
          <button type="button" className={mode === 'email' ? 'on' : ''} onClick={() => setMode('email')}>
            Lien par e-mail
          </button>
          <button type="button" className={mode === 'code' ? 'on' : ''} onClick={() => setMode('code')}>
            Code de secours
          </button>
        </div>
      )}
      {mode === 'email' ? <ForgotByEmail /> : <ForgotByCode onRecovered={onRecovered} />}
      <button type="button" className="link-btn" onClick={onBack}>
        ← Retour à la connexion
      </button>
    </div>
  );
}

function ForgotByEmail() {
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const f = useForm();
  if (sent)
    return (
      <div className="notice">
        Si un compte existe pour <strong>{email}</strong>, un e-mail vient de partir avec un lien pour choisir un nouveau mot de passe (valable 1 heure).
        Pensez à regarder dans les courriers indésirables.
      </div>
    );
  return (
    <form className="auth-form" onSubmit={f.run(async () => (await api.forgot(email), setSent(true)))}>
      <p className="muted small">Indiquez l’adresse de votre compte : vous recevrez un lien pour choisir un nouveau mot de passe.</p>
      <label>
        Adresse e-mail
        <input type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoFocus />
      </label>
      {f.error && <div className="alert">{f.error}</div>}
      <button className="btn btn-primary btn-lg" disabled={f.busy}>
        {f.busy ? 'Envoi…' : 'Recevoir le lien'}
      </button>
    </form>
  );
}

function ForgotByCode({ onRecovered }) {
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const f = useForm();
  const submit = f.run(async () => {
    if (password !== confirm) throw new Error('Les deux mots de passe ne correspondent pas.');
    onRecovered(await api.recover({ email, code, password }));
  });
  return (
    <form className="auth-form" onSubmit={submit}>
      <p className="muted small">Le code de secours vous a été donné à la création du compte (format XXXX-XXXX-XXXX-XXXX).</p>
      <label>
        Adresse e-mail
        <input type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
      </label>
      <label>
        Code de secours
        <input className="mono" value={code} onChange={(e) => setCode(e.target.value)} required autoComplete="off" placeholder="XXXX-XXXX-XXXX-XXXX" />
      </label>
      <PasswordInput value={password} onChange={setPassword} autoComplete="new-password" label="Nouveau mot de passe" hint="8 caractères minimum." />
      <PasswordInput value={confirm} onChange={setConfirm} autoComplete="new-password" label="Confirmer le nouveau mot de passe" />
      {f.error && <div className="alert">{f.error}</div>}
      <button className="btn btn-primary btn-lg" disabled={f.busy}>
        {f.busy ? '…' : 'Changer mon mot de passe'}
      </button>
    </form>
  );
}

/** Page ouverte depuis le lien reçu par e-mail : /reinitialiser?token=… */
export function ResetPage({ onAuth }) {
  const token = new URLSearchParams(location.search).get('token') ?? '';
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const f = useForm();
  const submit = f.run(async () => {
    if (password !== confirm) throw new Error('Les deux mots de passe ne correspondent pas.');
    const user = await api.reset(token, password);
    history.replaceState(null, '', '/');
    onAuth(user);
  });
  return (
    <div className="auth auth-single">
      <form className="auth-card auth-form" onSubmit={submit}>
        <h2 className="auth-title">Choisir un nouveau mot de passe</h2>
        {!token && <div className="alert">Lien incomplet : rouvrez le lien reçu par e-mail.</div>}
        <PasswordInput value={password} onChange={setPassword} autoComplete="new-password" label="Nouveau mot de passe" hint="8 caractères minimum." />
        <PasswordInput value={confirm} onChange={setConfirm} autoComplete="new-password" label="Confirmer le nouveau mot de passe" />
        {f.error && <div className="alert">{f.error}</div>}
        <button className="btn btn-primary btn-lg" disabled={f.busy || !token}>
          {f.busy ? '…' : 'Enregistrer et me connecter'}
        </button>
        <a className="link-btn" href="/">
          ← Retour à la connexion
        </a>
      </form>
    </div>
  );
}
