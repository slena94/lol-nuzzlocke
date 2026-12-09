import { useState } from 'react';

/** Surnom modifiable en ligne. */
export default function NameEditor({ value, placeholder, onSave, disabled }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value ?? '');

  if (!editing)
    return (
      <button
        className="name-display"
        disabled={disabled}
        onClick={() => {
          setDraft(value ?? '');
          setEditing(true);
        }}
        title={disabled ? undefined : 'Renommer'}
      >
        <span>{value || placeholder}</span>
        {!disabled && <span className="pencil">✎</span>}
      </button>
    );

  const commit = async () => {
    setEditing(false);
    if ((draft.trim() || null) !== (value ?? null)) await onSave(draft.trim());
  };
  return (
    <input
      className="name-input"
      autoFocus
      maxLength={24}
      value={draft}
      placeholder={placeholder}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur();
        if (e.key === 'Escape') {
          setDraft(value ?? '');
          setEditing(false);
        }
      }}
    />
  );
}
