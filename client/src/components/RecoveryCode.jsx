import { useState } from 'react';

/** Affiche un code de secours une seule fois, avec copie / téléchargement, et demande confirmation. */
export default function RecoveryCode({ code, email, onDone, doneLabel = 'Continuer' }) {
  const [saved, setSaved] = useState(false);
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {}
  };
  const download = () => {
    const text = `Nuzlocke de la Faille — code de secours\nCompte : ${email}\nCode : ${code}\n\nIl permet de choisir un nouveau mot de passe si vous oubliez le vôtre (lien « Mot de passe oublié ? »).\nIl ne sert qu'une fois : un nouveau code vous sera donné après usage.\n`;
    const url = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
    const a = Object.assign(document.createElement('a'), { href: url, download: 'nuzlocke-code-de-secours.txt' });
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="recovery">
      <h2>Votre code de secours</h2>
      <p className="muted">
        Si vous oubliez votre mot de passe, ce code vous permettra d’en choisir un nouveau vous-même. Gardez-le en lieu sûr (gestionnaire de mots de
        passe, note, fichier). <strong>Il ne sera plus jamais affiché.</strong>
      </p>
      <div className="recovery-code" aria-label="Code de secours">
        {code}
      </div>
      <div className="row">
        <button type="button" className="btn" onClick={copy}>
          {copied ? 'Copié ✓' : 'Copier'}
        </button>
        <button type="button" className="btn" onClick={download}>
          Télécharger (.txt)
        </button>
      </div>
      <label className="toggle">
        <input type="checkbox" checked={saved} onChange={(e) => setSaved(e.target.checked)} /> J’ai mis mon code de secours de côté
      </label>
      <button type="button" className="btn btn-primary btn-lg" disabled={!saved} onClick={onDone}>
        {doneLabel}
      </button>
    </div>
  );
}
