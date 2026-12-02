import { useEffect, useRef } from 'react';

// A short message with an Undo button, shown after an action that removes,
// hides, or moves something. It closes by itself after `duration` ms. Render it
// with a new `key` per message so each one gets the full time. Without
// `onUndo` it is a plain notice, e.g. "Copied".
export default function UndoToast({ message, onUndo, onDismiss, duration = 6000 }) {
  const dismiss = useRef(onDismiss);
  dismiss.current = onDismiss;

  useEffect(() => {
    const timer = setTimeout(() => dismiss.current(), duration);
    return () => clearTimeout(timer);
  }, [duration]);

  // aria-live instead of role="status" keeps this separate from the editors'
  // own status messages for assistive technology and tests.
  return <div className="undo-toast" aria-live="polite">
    <span>{message}</span>
    {onUndo && <button type="button" onClick={() => { onDismiss(); onUndo(); }}>Undo</button>}
  </div>;
}
