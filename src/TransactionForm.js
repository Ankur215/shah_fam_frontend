// Add or edit an expense, earning or saving. The basics (amount, what, category, date)
// come first so a quick expense takes a few seconds; a few extras sit under
// "More details". Fields the form does not show (tags, location, description,
// recurring) are left out of the update, so the server keeps their values. A receipt chosen here is uploaded right after saving.
import { useState } from 'react';
import FormDialog from './FormDialog';
import MemberChipPicker from './MemberChipPicker';
import { localDateString } from './dates';
import { memberFullName } from './members';
import { CurrencyField, lastUsedCurrency, rememberCurrency } from './money';
import { fileRules, uploadWithProgress } from './uploads';
import {
  EXPENSES_URL, KINDS, KIND_ORDER, PAYMENT_METHODS, REIMBURSEMENT_LABELS, SCOPE_LABELS, saveTransaction,
} from './expensesApi';

const receiptProblem = fileRules({ extensions: ['pdf', 'jpg', 'jpeg', 'png', 'heic'], maxBytes: 15 * 1024 * 1024,
  typeText: 'PDF, JPG, PNG and HEIC' });

export default function TransactionForm({ initial, categories, members, onSaved, onClose }) {
  const editing = Boolean(initial.id);
  const self = members.find((member) => member.isSelf);
  const [kind, setKind] = useState(initial.kind || 'expense');
  const [categoryId, setCategoryId] = useState(initial.categoryId || '');
  const [scope, setScope] = useState(initial.scope || 'personal');
  const [memberIds, setMemberIds] = useState(initial.memberIds || []);
  const [status, setStatus] = useState(initial.status || 'paid');
  const [receipt, setReceipt] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const today = localDateString();
  const canChangeSharing = !editing || initial.isOwner;
  const choices = (categories[kind] || []).filter((row) => row.isActive || row.id === initial.categoryId);
  const chosen = choices.find((row) => row.id === Number(categoryId));
  const subchoices = (chosen?.subcategories || []).filter((row) => row.isActive || row.id === initial.subcategoryId);
  const isExpense = kind === 'expense';
  // Earnings are always received; expenses and savings can be planned ahead.
  const hasStatus = kind !== 'income';
  const meta = KINDS[kind];

  async function submit(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const value = (key) => (form.get(key) || '').toString().trim();
    if (!(Number(value('amount')) > 0)) return setError('Enter an amount greater than zero.');
    if (!value('title')) return setError(meta.missingTitle);
    if (!value('date')) return setError('Enter the date.');
    if (scope === 'members' && !memberIds.length) return setError('Choose the family members it belongs to.');
    const problem = receipt && receiptProblem(receipt);
    if (problem) return setError(problem);
    const id = (key) => (value(key) ? Number(value(key)) : null);
    const payload = {
      kind, title: value('title'), amount: value('amount'), currency: value('currency').toUpperCase(), date: value('date'),
      categoryId: id('categoryId'), subcategoryId: id('subcategoryId'), paymentMethod: value('paymentMethod'),
      paidByMemberId: id('paidByMemberId'), merchant: value('merchant'), notes: value('notes'),
      status: hasStatus ? status : 'paid', reimbursement: isExpense ? value('reimbursement') || 'none' : 'none',
    };
    if (canChangeSharing) Object.assign(payload, { scope, memberIds: scope === 'members' ? memberIds : [] });
    setBusy(true);
    setError('');
    let saved;
    try {
      saved = await saveTransaction(initial.id, payload);
      rememberCurrency(saved.currency);
    } catch (saveError) {
      setBusy(false);
      return setError(`Could not save. ${saveError.message}`);
    }
    if (receipt) {
      try {
        saved = await uploadWithProgress(`${EXPENSES_URL}/${saved.id}/receipt`, { file: receipt });
      } catch (uploadError) {
        setBusy(false);
        return onSaved(saved, { receiptError: `Saved, but the receipt was not attached. ${uploadError.message}` });
      }
    }
    setBusy(false);
    onSaved(saved);
  }

  return <FormDialog title={`${editing ? 'Edit' : 'Add'} ${meta.label.toLowerCase()}`} onClose={onClose} isBusy={busy}>
    <form onSubmit={submit} className="exp-form">
      {!editing && <div className="exp-kind-toggle" role="radiogroup" aria-label="Type">
        {KIND_ORDER.map((option) => <label key={option} className={kind === option ? 'active' : ''}>
          <input type="radio" name="kind" value={option} checked={kind === option}
            onChange={() => { setKind(option); setCategoryId(''); if (option === 'income') setStatus('paid'); }} />
          {KINDS[option].label}
        </label>)}
      </div>}
      <div className="form-grid">
        <label>Amount<input name="amount" type="number" min="0.01" step="0.01" inputMode="decimal" required autoFocus
          defaultValue={initial.amount || ''} /></label>
        <CurrencyField id="transaction-currency" defaultValue={editing ? initial.currency || '' : lastUsedCurrency()} />
        <label className="form-full-width">{meta.title}
          <input name="title" defaultValue={initial.title || ''} maxLength={150} required
            placeholder={meta.placeholder} /></label>
        <label>Category
          <select name="categoryId" value={categoryId} onChange={(event) => setCategoryId(event.target.value)}>
            <option value="">Choose…</option>
            {choices.map((row) => <option key={row.id} value={row.id}>{row.icon ? `${row.icon} ` : ''}{row.name}</option>)}
          </select></label>
        <label>Subcategory <span className="field-optional">(optional)</span>
          <select name="subcategoryId" key={categoryId} defaultValue={initial.categoryId === Number(categoryId) ? initial.subcategoryId || '' : ''}
            disabled={!subchoices.length}>
            <option value="">{subchoices.length ? 'None' : '—'}</option>
            {subchoices.map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}
          </select></label>
        <label>{meta.date}
          <input name="date" type="date" required max={status === 'pending' ? undefined : today}
            defaultValue={initial.date || today} /></label>
        <label>{meta.by}
          <select name="paidByMemberId" defaultValue={editing ? initial.paidByMemberId || '' : self?.id || ''}>
            <option value="">Not set</option>
            {members.map((member) => <option key={member.id} value={member.id}>{memberFullName(member)}</option>)}
          </select></label>
      </div>

      <fieldset className="exp-scope" disabled={!canChangeSharing}>
        <legend>Belongs to</legend>
        {Object.entries(SCOPE_LABELS).map(([value, label]) => <label key={value}>
          <input type="radio" name="scope" value={value} checked={scope === value} onChange={() => setScope(value)} />{label}
        </label>)}
        <p className="exp-help">{scope === 'personal' ? 'Private to you unless you share it.'
          : scope === 'family' ? 'Everyone who can open Expenses can see and edit it.'
            : 'The chosen members can see it; it stays private from everyone else.'}
          {!canChangeSharing && ' Only the person who added it can change this.'}</p>
      </fieldset>
      {scope === 'members' && canChangeSharing && <MemberChipPicker members={members} value={memberIds} onChange={setMemberIds}
        legend="Members" addLabel="Add a member" />}

      <details className="exp-more" open={editing && Boolean(initial.merchant || initial.notes || initial.paymentMethod)}>
        <summary>More details</summary>
        <div className="form-grid">
          {hasStatus && <label>Status
            <select name="status" value={status} onChange={(event) => setStatus(event.target.value)}>
              <option value="paid">{meta.done}</option>
              <option value="pending">{isExpense ? 'Pending (not paid yet)' : 'Planned (not saved yet)'}</option>
            </select></label>}
          <label>{meta.method} <span className="field-optional">(optional)</span>
            <input name="paymentMethod" defaultValue={initial.paymentMethod || ''} maxLength={40} list="transaction-methods"
              autoComplete="off" placeholder="e.g. Credit Card" />
            <datalist id="transaction-methods">{PAYMENT_METHODS.map((method) => <option key={method} value={method} />)}</datalist>
          </label>
          <label>{meta.source} <span className="field-optional">(optional)</span>
            <input name="merchant" defaultValue={initial.merchant || ''} maxLength={120} /></label>
          {isExpense && <label>Reimbursement
            <select name="reimbursement" defaultValue={initial.reimbursement || 'none'}>
              {Object.entries(REIMBURSEMENT_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select></label>}
          <label className="form-full-width">Notes <span className="field-optional">(optional)</span>
            <textarea name="notes" defaultValue={initial.notes || ''} maxLength={1000} rows={2} /></label>
          <label className="form-full-width">{initial.receipt ? 'Replace receipt' : 'Receipt'} <span className="field-optional">(PDF, JPG, PNG or HEIC)</span>
            <input type="file" accept=".pdf,.jpg,.jpeg,.png,.heic,image/*,application/pdf"
              onChange={(event) => setReceipt(event.target.files[0] || null)} /></label>
        </div>
      </details>
      {error && <p className="error-message" role="alert">{error}</p>}
      <div className="form-actions">
        <button type="button" className="secondary-button" disabled={busy} onClick={onClose}>Cancel</button>
        <button type="submit" className="primary-button" disabled={busy}>{busy ? 'Saving…' : `Save ${meta.label.toLowerCase()}`}</button>
      </div>
    </form>
  </FormDialog>;
}
