import { useState } from 'react';
import { champInfo, useGame } from '../game.js';

export default function ChampIcon({ id, size = 48, dead = false, title, className = '' }) {
  const { dd } = useGame();
  const info = champInfo(dd, id);
  const [broken, setBroken] = useState(false);
  const style = { width: size, height: size, fontSize: size * 0.36 };
  return (
    <span className={`champ-icon ${dead ? 'is-dead' : ''} ${className}`} style={style} title={title ?? info.name}>
      {info.img && !broken ? (
        <img src={info.img} alt={info.name} onError={() => setBroken(true)} />
      ) : (
        <span className="champ-initials">{info.name.slice(0, 2)}</span>
      )}
    </span>
  );
}
