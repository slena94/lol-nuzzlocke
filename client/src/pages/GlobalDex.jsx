import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import Pokedex from '../components/Pokedex.jsx';

/** Pokédex cumulé sur tous les runs. */
export default function GlobalDex() {
  const [dex, setDex] = useState(null);
  const [error, setError] = useState(null);
  useEffect(() => {
    api.pokedex().then(setDex).catch((e) => setError(e.message));
  }, []);
  return (
    <div>
      <Link to="/" className="back">
        ← Historique
      </Link>
      <h1>Pokédex global</h1>
      <p className="muted">
        Tous les champions rencontrés sur l’ensemble de vos runs ({dex?.runs ?? '…'}). Le Pokédex de chaque run est dans son onglet « Pokédex ».
      </p>
      {error && <div className="alert">{error}</div>}
      {dex && <Pokedex seen={dex.seen} killed={dex.killed} obtained={dex.obtained} scope="global" />}
    </div>
  );
}
