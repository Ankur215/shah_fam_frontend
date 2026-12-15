// Family administrators manage transaction categories here: add, rename,
// reorder, deactivate and delete. A category that transactions use can only
// be deleted after choosing where those transactions move. Top-level expense
// categories can have a monthly budget, shown on the FinTrack overview.
import { useState } from 'react';
import FormDialog from './FormDialog';
import { apiJson, apiJsonMutation } from './api';
import { CATEGORIES_URL, KINDS, KIND_ORDER } from './expensesApi';
import { CurrencyField, formatMoney, lastUsedCurrency } from './money';
import useConfirm from './useConfirm';

// Budgets are set on top-level expense categories (subcategories count towards their parent's).
const canBudget = (row, kind) => kind === 'expense' && !row.parentId;

export default function CategoryManager({ categories, onChanged, notify }) {
  const [confirm, confirmDialog] = useConfirm();
  const [kind, setKind] = useState('expense');
  const [editing, setEditing] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const rows = categories[kind] || [];

  async function run(action, message) {
    setBusy(true);
    setError('');
    try {
      await action();
      await onChanged();
      if (message) notify(message);
      return true;
    } catch (actionError) {
      setError(actionError.message);
      return false;
    } finally {
      setBusy(false);
    }
  }

  function move(siblings, index, by) {
    const ids = siblings.map((row) => row.id);
    [ids[index], ids[index + by]] = [ids[index + by], ids[index]];
    run(() => apiJsonMutation(`${CATEGORIES_URL}/order`, 'PUT', { ids }));
  }

  async function save(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const payload = { name: (form.get('name') || '').trim(), icon: (form.get('icon') || '').trim() };
    if (canBudget(editing, kind)) {
      const amount = (form.get('budget') || '').trim();
      payload.budget = amount ? { amount, currency: (form.get('currency') || '').trim().toUpperCase() } : null;
    }
    const done = await run(() => (editing.id
      ? apiJsonMutation(`${CATEGORIES_URL}/${editing.id}`, 'PUT', { ...payload, isActive: editing.isActive })
      : apiJsonMutation(CATEGORIES_URL, 'POST', { ...payload, kind, parentId: editing.parentId || null })),
    editing.id ? 'Category saved.' : 'Category added.');
    if (done) setEditing(null);
  }

  async function remove(row, reassignTo) {
    setBusy(true);
    setError('');
    try {
      await apiJson(`${CATEGORIES_URL}/${row.id}${reassignTo ? `?reassignTo=${reassignTo}` : ''}`, { method: 'DELETE' });
      setDeleting(null);
      await onChanged();
      notify(`Deleted “${row.name}”.`);
    } catch (deleteError) {
      setError(deleteError.message);
    } finally {
      setBusy(false);
    }
  }

  const targets = (row) => rows.flatMap((parent) => [parent, ...parent.subcategories.map((sub) => ({ ...sub, label: `${parent.name} › ${sub.name}` }))])
    .filter((target) => target.isActive && target.id !== row.id && target.parentId !== row.id);

  function Row({ row, siblings, index }) {
    return <div className={`exp-category-row${row.isActive ? '' : ' exp-inactive'}`}>
      <span className="exp-category-name">{row.icon && <span aria-hidden="true">{row.icon} </span>}{row.name}
        {!row.isActive && <small> (inactive)</small>}
        <small> · {row.transactionCount} {row.transactionCount === 1 ? 'transaction' : 'transactions'}</small>
        {row.budget && <small className="exp-category-budget"> · Budget {formatMoney(row.budget.amount, row.budget.currency)} a month</small>}</span>
      <span className="exp-category-actions">
        <button type="button" className="exp-icon-button" disabled={busy || index === 0} aria-label={`Move ${row.name} up`}
          onClick={() => move(siblings, index, -1)}>↑</button>
        <button type="button" className="exp-icon-button" disabled={busy || index === siblings.length - 1} aria-label={`Move ${row.name} down`}
          onClick={() => move(siblings, index, 1)}>↓</button>
        <button type="button" className="link-button" disabled={busy} onClick={() => setEditing(row)}>Edit</button>
        <button type="button" className="link-button" disabled={busy}
          onClick={() => run(() => apiJsonMutation(`${CATEGORIES_URL}/${row.id}`, 'PUT', { name: row.name, icon: row.icon, isActive: !row.isActive }),
            row.isActive ? `“${row.name}” is no longer offered for new transactions.` : `“${row.name}” is active again.`)}>
          {row.isActive ? 'Deactivate' : 'Activate'}</button>
        <button type="button" className="link-button exp-danger" disabled={busy}
          onClick={async () => {
            if (row.transactionCount) setDeleting(row);
            else if (await confirm({ title: `Delete “${row.name}”${row.subcategories?.length ? ' and its subcategories' : ''}?`,
              confirmLabel: 'Delete' })) remove(row);
          }}>
          Delete</button>
      </span>
    </div>;
  }

  return <section className="exp-categories-manager" aria-labelledby="exp-categories-heading">
    <div className="card-panel-head">
      <h2 id="exp-categories-heading">Categories</h2>
      <div className="exp-view-switch" role="group" aria-label="Category type">
        {KIND_ORDER.map((value) => <button key={value} type="button" aria-pressed={kind === value}
          className={kind === value ? 'active' : ''} onClick={() => setKind(value)}>{KINDS[value].plural}</button>)}
      </div>
      <button type="button" className="primary-button" disabled={busy} onClick={() => setEditing({ parentId: null })}>Add category</button>
    </div>
    <p className="exp-help">Deactivated categories stay on past transactions but are not offered for new ones.</p>
    {error && <p className="error-message" role="alert">{error}</p>}
    <ul className="exp-category-tree">
      {rows.map((row, index) => <li key={row.id}>
        <Row row={row} siblings={rows} index={index} />
        <ul>
          {row.subcategories.map((sub, subIndex) => <li key={sub.id}><Row row={sub} siblings={row.subcategories} index={subIndex} /></li>)}
          <li><button type="button" className="link-button" disabled={busy}
            onClick={() => setEditing({ parentId: row.id, parentName: row.name })}>+ Subcategory of {row.name}</button></li>
        </ul>
      </li>)}
    </ul>

    {editing && <FormDialog title={editing.id ? `Edit ${editing.name}` : editing.parentId ? `Add a subcategory to ${editing.parentName}` : `Add ${KINDS[kind].label.toLowerCase()} category`}
      onClose={() => setEditing(null)} isBusy={busy}>
      <form onSubmit={save}>
        <div className="form-grid">
          <label>Name<input name="name" required maxLength={50} defaultValue={editing.name || ''} autoFocus /></label>
          <label>Icon <span className="field-optional">(optional symbol)</span>
            <input name="icon" maxLength={8} defaultValue={editing.icon || ''} placeholder="e.g. 🧸" /></label>
          {canBudget(editing, kind) && <>
            <label>Monthly budget <span className="field-optional">(optional)</span>
              <input name="budget" type="number" min="0" step="0.01" inputMode="decimal"
                defaultValue={editing.budget?.amount || ''} placeholder="No budget" /></label>
            <CurrencyField id="category-budget-currency" defaultValue={editing.budget?.currency || lastUsedCurrency()} />
          </>}
        </div>
        {canBudget(editing, kind) && <p className="exp-help">Spending in this category and its subcategories is compared
          with the budget on the overview. Leave it empty for no budget.</p>}
        {error && <p className="error-message" role="alert">{error}</p>}
        <div className="form-actions">
          <button type="button" className="secondary-button" onClick={() => setEditing(null)}>Cancel</button>
          <button type="submit" className="primary-button" disabled={busy}>Save</button>
        </div>
      </form>
    </FormDialog>}

    {deleting && <FormDialog title={`Delete ${deleting.name}`} onClose={() => setDeleting(null)} isBusy={busy}>
      <form onSubmit={(event) => { event.preventDefault(); remove(deleting, new FormData(event.currentTarget).get('target')); }}>
        <p>{deleting.transactionCount} {deleting.transactionCount === 1 ? 'transaction uses' : 'transactions use'} this category.
          Choose where to move {deleting.transactionCount === 1 ? 'it' : 'them'} before deleting.</p>
        <label>Move to<select name="target" required defaultValue="">
          <option value="" disabled>Choose a category…</option>
          {targets(deleting).map((target) => <option key={target.id} value={target.id}>{target.label || target.name}</option>)}
        </select></label>
        {error && <p className="error-message" role="alert">{error}</p>}
        <div className="form-actions">
          <button type="button" className="secondary-button" onClick={() => setDeleting(null)}>Cancel</button>
          <button type="submit" className="primary-button exp-danger" disabled={busy}>Move and delete</button>
        </div>
      </form>
    </FormDialog>}
    {confirmDialog}
  </section>;
}
