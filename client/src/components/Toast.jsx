import { useEffect } from 'react';

// A toast with optional actions. Stays longer when it has buttons.
export default function Toast({ text, actions = [], reasons, onReason, onClose, ms }) {
  useEffect(() => {
    const t = setTimeout(onClose, ms || (actions.length || reasons ? 9000 : 3500));
    return () => clearTimeout(t);
  }, [text, reasons]);
  return (
    <div className="toast" role="status" aria-live="polite">
      <span style={{ fontWeight: 600 }}>{text}</span>
      {actions.map((a) => <button key={a.label} onClick={() => { a.run(); if (!a.keep) onClose(); }}>{a.label}</button>)}
      {reasons && (
        <div className="reasons" role="group" aria-label="Why did you dismiss it?">
          {reasons.map((r) => <button key={r} onClick={() => { onReason(r); }}>{r}</button>)}
        </div>
      )}
    </div>
  );
}
