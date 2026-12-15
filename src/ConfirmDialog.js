// A yes/no confirmation shown before a destructive action (delete, stop
// sharing). Used directly by Medical reports and Travel, and everywhere else
// through useConfirm. If onConfirm throws, its message is shown and the
// dialog stays open.
import { useState } from 'react';
import FormDialog from './FormDialog';
import './ConfirmDialog.css';

export default function ConfirmDialog({ title, children, confirmLabel, danger = false, onConfirm, onClose }) {
  const [isBusy, setIsBusy] = useState(false);
  const [error, setError] = useState('');
  return <FormDialog title={title} onClose={onClose} isBusy={isBusy}>
    <div className="confirm-dialog">
      <div className="confirm-dialog-text">{children}</div>
      {error && <p className="confirm-dialog-error" role="alert">{error}</p>}
      <div className="confirm-dialog-actions">
        <button type="button" className="cancel-button" onClick={onClose} disabled={isBusy}>Cancel</button>
        <button type="button" className={`primary-button${danger ? ' danger-button' : ''}`} disabled={isBusy}
          onClick={async () => {
            setIsBusy(true);
            try {
              await onConfirm();
            } catch (confirmError) {
              setError(confirmError.message);
              setIsBusy(false);
            }
          }}>{confirmLabel}</button>
      </div>
    </div>
  </FormDialog>;
}
