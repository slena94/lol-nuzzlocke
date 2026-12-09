import { gradeClass } from '../game.js';

/** Pastille de note (S+, S, A, B, C, D). */
export default function Grade({ letter, score, size = 'md', title }) {
  return (
    <span className={`grade grade-${size} ${gradeClass(letter)}`} title={title ?? (score != null ? `${score}/100` : undefined)}>
      {letter ?? '—'}
    </span>
  );
}
