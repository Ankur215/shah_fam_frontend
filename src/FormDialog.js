import { useId, useRef } from 'react';
import useModalFocus from './useModalFocus';
import './FormDialog.css';

function FormDialog({ title, description, onClose, isBusy = false, children }) {
  const headingId = useId();
  const panelRef = useRef(null);
  useModalFocus(panelRef, onClose, {
    isBusy,
    initialFocus: (panel) => panel.querySelector('input:not([type="hidden"]), select, textarea'),
  });

  return (
    <div
      className="form-dialog-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !isBusy) onClose();
      }}
    >
      <section
        ref={panelRef}
        className="form-dialog-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby={headingId}
        tabIndex={-1}
      >
        <div className="form-dialog-heading">
          <div>
            <h2 id={headingId}>{title}</h2>
            {description && <p>{description}</p>}
          </div>
          <button
            type="button"
            className="form-dialog-close"
            aria-label="Close form"
            disabled={isBusy}
            onClick={onClose}
          >
            ×
          </button>
        </div>
        {children}
      </section>
    </div>
  );
}

export default FormDialog;
