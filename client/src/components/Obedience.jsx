export default function Obedience({ value, max = 5 }) {
  const level = value === 0 ? 'zero' : value <= 2 ? 'low' : 'ok';
  return (
    <div className={`obedience ob-${level}`} title={`Obéissance ${value}/${max}`}>
      {Array.from({ length: max }, (_, i) => (
        <span key={i} className={i < value ? 'pip on' : 'pip'} />
      ))}
      <span className="ob-label">{value === 0 ? 'Désobéit' : `${value}/${max}`}</span>
    </div>
  );
}
