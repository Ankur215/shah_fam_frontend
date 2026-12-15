import { useEffect, useRef } from 'react';

const FOCUSABLE = [
  'button:not(:disabled)',
  'input:not(:disabled):not([type="hidden"])',
  'select:not(:disabled)',
  'textarea:not(:disabled)',
  'a[href]',
  '[tabindex]:not([tabindex="-1"])',
].join(', ');

// Panels open now, oldest first. Only the newest one answers Escape and Tab, so
// a confirmation opened from a dialog closes alone and keeps focus to itself.
const openPanels = [];

// Modal behaviour for a panel (dialogs, the navigation drawer): while it is
// shown the page does not scroll, Tab stays inside the panel, Escape closes it
// (unless it is busy), and focus goes back to where it was when it closes.
// `initialFocus(panel)` returns the element to focus first (default: the panel);
// `returnFocus()` the one to focus on closing (default: the one focused before,
// which some browsers leave on the page when a button is clicked).
// When panels are stacked, only the newest one handles the keyboard.
export default function useModalFocus(panelRef, onClose, { isBusy = false, initialFocus = null, returnFocus = null } = {}) {
  const closeRef = useRef(onClose);
  const busyRef = useRef(isBusy);
  const initialFocusRef = useRef(initialFocus);
  const returnFocusRef = useRef(returnFocus);
  closeRef.current = onClose;
  busyRef.current = isBusy;

  useEffect(() => {
    const previousFocus = document.activeElement;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const panel = panelRef.current;
    const returnFocusTo = returnFocusRef.current;
    openPanels.push(panel);
    (initialFocusRef.current?.(panel) || panel).focus();

    function handleKeyDown(event) {
      if (openPanels[openPanels.length - 1] !== panel) return;
      if (event.key === 'Escape' && !busyRef.current) {
        event.preventDefault();
        closeRef.current();
      } else if (event.key === 'Tab') {
        const focusable = [...panel.querySelectorAll(FOCUSABLE)];
        if (!focusable.length) {
          event.preventDefault();
          panel.focus();
        } else if (event.shiftKey && (
          document.activeElement === focusable[0] || !panel.contains(document.activeElement)
        )) {
          event.preventDefault();
          focusable[focusable.length - 1].focus();
        } else if (!event.shiftKey && (
          document.activeElement === focusable[focusable.length - 1]
          || !panel.contains(document.activeElement)
        )) {
          event.preventDefault();
          focusable[0].focus();
        }
      }
    }

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      openPanels.splice(openPanels.lastIndexOf(panel), 1);
      document.body.style.overflow = previousOverflow;
      const target = returnFocusTo?.() || previousFocus;
      if (target?.isConnected) target.focus();
    };
  }, [panelRef]);
}
