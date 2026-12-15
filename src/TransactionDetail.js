// One transaction in full: its fields, receipt (preview, download, replace,
// remove), quick actions and the history of changes.
import { useEffect, useState } from 'react';
import FormDialog from './FormDialog';
import { formatDate } from './dates';
import { formatMoney } from './money';
import { formatFileSize, uploadWithProgress } from './uploads';
import {
  EXPENSES_URL, KINDS, REIMBURSEMENT_LABELS, SCOPE_LABELS, fetchTransaction, patchTransaction, receiptUrl, removeReceipt,
} from './expensesApi';
import useConfirm from './useConfirm';

const ACTION_LABELS = { created: 'Added', updated: 'Changed', deleted: 'Deleted', duplicated: 'Added as a copy', receipt: 'Receipt' };

export default function TransactionDetail({ id, onClose, onChanged, onEdit, onDuplicate, onDelete, onShare }) {
  const [confirm, confirmDialog] = useConfirm();
  const [item, setItem] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let current = true;
    fetchTransaction(id).then((data) => { if (current) setItem(data); })
      .catch((loadError) => { if (current) setError(`Could not load this transaction. ${loadError.message}`); });
    return () => { current = false; };
  }, [id]);

  async function run(action) {
    setBusy(true);
    setError('');
    try {
      const saved = await action();
      const fresh = await fetchTransaction(id);
      setItem(fresh);
      onChanged(saved || fresh);
    } catch (actionError) {
      setError(actionError.message);
    } finally {
      setBusy(false);
    }
  }

  const canEdit = item?.access === 'edit';
  const isImage = item?.receipt && ['image/jpeg', 'image/png'].includes(item.receipt.mimeType);
  const rows = item ? [
    ['Amount', formatMoney(item.amount, item.currency)],
    ['Date', formatDate(item.date)],
    ['Category', [item.category, item.subcategory].filter(Boolean).join(' › ') || 'Uncategorized'],
    [KINDS[item.kind].by, item.paidBy],
    ['Belongs to', item.scope === 'members' ? item.members.join(', ') : SCOPE_LABELS[item.scope]],
    [KINDS[item.kind].source, item.merchant],
    ['Payment method', item.paymentMethod],
    ['Status', item.status === 'pending' ? (item.kind === 'saving' ? 'Planned' : 'Pending') : KINDS[item.kind].done],
    ['Reimbursement', item.reimbursement !== 'none' ? REIMBURSEMENT_LABELS[item.reimbursement] : null],
    ['Repeats', item.isRecurring ? 'Yes' : null],
    ['Tags', item.tags.join(', ')], ['Location', item.location], ['Description', item.description], ['Notes', item.notes],
  ].filter(([, value]) => value) : [];

  return <FormDialog title={item ? item.title : 'Transaction'} onClose={onClose} isBusy={busy}>
    {error && <p className="error-message" role="alert">{error}</p>}
    {!item ? !error && <p role="status">Loading…</p> : <div className="exp-detail">
      <p className={`exp-detail-kind exp-kind-${item.kind}`}>{KINDS[item.kind].label}
        {!item.isOwner && ' · Shared with you'}{item.access === 'view' && ' · View only'}</p>
      <dl className="exp-detail-fields">
        {rows.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
      </dl>

      <div className="exp-actions" role="group" aria-label="Actions">
        {canEdit && <button type="button" className="secondary-button" disabled={busy} onClick={() => onEdit(item)}>Edit</button>}
        <button type="button" className="secondary-button" disabled={busy} onClick={() => onDuplicate(item)}>Duplicate</button>
        {canEdit && item.kind !== 'income' && <button type="button" className="secondary-button" disabled={busy}
          onClick={() => run(() => patchTransaction(item.id, { status: item.status === 'pending' ? 'paid' : 'pending' }))}>
          {item.status === 'pending' ? `Mark as ${KINDS[item.kind].done.toLowerCase()}` : 'Mark as pending'}</button>}
        {canEdit && item.kind === 'expense' && item.reimbursement !== 'reimbursed' && <button type="button" className="secondary-button"
          disabled={busy} onClick={() => run(() => patchTransaction(item.id, { reimbursement: 'reimbursed' }))}>Mark as reimbursed</button>}
        {canEdit && <button type="button" className="secondary-button" aria-pressed={item.isFavorite} disabled={busy}
          onClick={() => run(() => patchTransaction(item.id, { isFavorite: !item.isFavorite }))}>
          {item.isFavorite ? '★ Favorite' : '☆ Add to favorites'}</button>}
        {item.isOwner && <button type="button" className="secondary-button" disabled={busy} onClick={() => onShare(item)}>Share</button>}
        {item.isOwner && <button type="button" className="secondary-button exp-danger" disabled={busy} onClick={() => onDelete(item)}>Delete</button>}
      </div>

      <section className="exp-receipt" aria-label="Receipt">
        <h3>Receipt</h3>
        {item.receipt ? <>
          {isImage ? <img src={receiptUrl(item.id)} alt={`Receipt for ${item.title}`} />
            : <p className="exp-help">{item.receipt.mimeType === 'application/pdf' ? 'PDF' : 'HEIC photo'} · {formatFileSize(item.receipt.size)}</p>}
          <div className="exp-actions">
            <a className="secondary-button" href={receiptUrl(item.id)} target="_blank" rel="noreferrer">Open</a>
            <a className="secondary-button" href={receiptUrl(item.id, true)}>Download</a>
            {canEdit && <button type="button" className="secondary-button exp-danger" disabled={busy} onClick={async () => {
              if (await confirm({ title: 'Remove this receipt?', message: 'It moves to the Documents Vault trash.',
                confirmLabel: 'Remove' })) run(() => removeReceipt(item.id));
            }}>Remove</button>}
          </div>
        </> : <p className="exp-help">No receipt attached.</p>}
        {canEdit && <label className="exp-upload">{item.receipt ? 'Replace receipt' : 'Attach a receipt'}
          <input type="file" accept=".pdf,.jpg,.jpeg,.png,.heic,image/*,application/pdf" disabled={busy}
            onChange={(event) => {
              const file = event.target.files[0];
              event.target.value = '';
              if (file) run(() => uploadWithProgress(`${EXPENSES_URL}/${item.id}/receipt`, { file }));
            }} /></label>}
      </section>

      <section className="exp-history" aria-label="History">
        <h3>History</h3>
        <ol>
          {item.history.map((entry, index) => <li key={index}>
            <strong>{ACTION_LABELS[entry.action] || entry.action}</strong>
            {entry.by && ` by ${entry.by}`}{entry.at && ` · ${formatDate(entry.at.slice(0, 10))}`}
            {Object.entries(entry.changes).map(([field, [before, after]]) => <span key={field} className="exp-change">
              {field}: {before ?? '—'} → {after ?? '—'}</span>)}
          </li>)}
        </ol>
      </section>
    </div>}
    {confirmDialog}
  </FormDialog>;
}
