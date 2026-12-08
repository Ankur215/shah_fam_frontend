// Expenses: money the family spends, by month and category. Private to
// whoever adds them, and shareable one by one or as a whole section.
// A standalone module (see modules.js); it stands apart from Travel for now.
import { useEffect, useState } from 'react';
import FormDialog from './FormDialog';
import { API_URL, apiJson } from './api';
import { downloadCsv } from './csv';
import { formatDate, localDateString } from './dates';
import { ActionIconButton, AddIcon, DownloadIcon } from './icons';
import { CurrencyField, formatMoney, formatTotals, lastUsedCurrency, rememberCurrency } from './money';
import EmptyState from './EmptyState';
import ShareDialog from './Sharing';

const endpoint = `${API_URL}/api/expenses`;

export const EXPENSES_ICON = '💳';
export const EXPENSES_COLOR = 'yellow';
export const EXPENSE_CATEGORIES = [
  'Groceries', 'Dining out', 'Housing', 'Utilities', 'Transport', 'Fuel', 'Health', 'Insurance',
  'Education', 'Childcare', 'Shopping', 'Clothing', 'Entertainment', 'Subscriptions', 'Travel',
  'Gifts', 'Personal care', 'Home maintenance', 'Pets', 'Taxes', 'Other',
];
export const PAYMENT_METHODS = ['Cash', 'Credit card', 'Debit card', 'Bank transfer', 'Online wallet', 'Cheque'];
const ALL = 'all';
const UNCATEGORIZED = 'Uncategorized';

const monthOf = (date) => date.slice(0, 7);
function monthLabel(month) {
  const [year, number] = month.split('-').map(Number);
  return new Intl.DateTimeFormat('en', { month: 'long', year: 'numeric', timeZone: 'UTC' })
    .format(new Date(Date.UTC(year, number - 1, 1)));
}

// Totals per category for the shown expenses, largest first (by item count
// when currencies differ), as [{ category, total, count }].
export function categoryTotals(items) {
  const groups = new Map();
  items.forEach((item) => {
    const category = item.category || UNCATEGORIZED;
    groups.set(category, [...(groups.get(category) || []), item]);
  });
  return [...groups.entries()].map(([category, rows]) => ({
    category, total: formatTotals(rows), count: rows.length,
    sum: rows.reduce((sum, row) => sum + Number(row.amount), 0),
  })).sort((a, b) => b.sum - a.sum || a.category.localeCompare(b.category));
}

function Suggestions({ id, values }) {
  return <datalist id={id}>{values.map((value) => <option key={value} value={value} />)}</datalist>;
}

export default function Expenses({ canEdit = true, searchRequest }) {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [editing, setEditing] = useState(null);
  const [sharing, setSharing] = useState(null);
  const [search, setSearch] = useState('');
  const [period, setPeriod] = useState(monthOf(localDateString()));
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState('');
  const today = localDateString();

  useEffect(() => {
    if (searchRequest) {
      setSearch(searchRequest.query);
      setPeriod(ALL);
    }
  }, [searchRequest]);

  useEffect(() => {
    let current = true;
    setLoading(true);
    setError('');
    apiJson(endpoint).then((data) => {
      if (!Array.isArray(data)) throw new Error('Unexpected response from the server.');
      if (current) setItems(data);
    }).catch((failure) => {
      if (current) setError(`Could not load expenses. ${failure.message}`);
    }).finally(() => {
      if (current) setLoading(false);
    });
    return () => { current = false; };
  }, [attempt]);

  async function save(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const value = (key) => (form.get(key) || '').trim();
    if (!value('title')) return setFormError('Enter what it was for.');
    if (!(Number(value('amount')) > 0)) return setFormError('Enter an amount greater than zero.');
    if (!value('date')) return setFormError('Enter the date.');
    setBusy(true);
    setFormError('');
    try {
      const saved = await apiJson(editing.id ? `${endpoint}/${editing.id}` : endpoint, {
        method: editing.id ? 'PUT' : 'POST',
        body: JSON.stringify({
          title: value('title'), amount: value('amount'), currency: value('currency').toUpperCase(),
          date: value('date'), category: value('category'), paymentMethod: value('paymentMethod'),
          notes: value('notes'),
        }),
      });
      rememberCurrency(saved.currency);
      setItems((previous) => (editing.id
        ? previous.map((item) => (item.id === saved.id ? saved : item))
        : [saved, ...previous]));
      // Show the month the expense was saved in.
      if (period !== ALL) setPeriod(monthOf(saved.date));
      setEditing(null);
    } catch (saveError) {
      setFormError(`Could not save expense. ${saveError.message}`);
    } finally {
      setBusy(false);
    }
  }

  async function remove(item) {
    if (!window.confirm(`Delete "${item.title}"?`)) return;
    setBusy(true);
    setError('');
    try {
      await apiJson(`${endpoint}/${item.id}`, { method: 'DELETE' });
      setItems((previous) => previous.filter((other) => other.id !== item.id));
    } catch (deleteError) {
      setError(`Could not delete expense. ${deleteError.message}`);
    } finally {
      setBusy(false);
    }
  }

  // Newest first; the server's order, kept after local adds and edits.
  const ordered = [...items].sort((a, b) => (a.date === b.date ? b.id - a.id : a.date < b.date ? 1 : -1));
  const months = [...new Set([monthOf(today), ...items.map((item) => monthOf(item.date))])].sort().reverse();
  const query = search.trim().toLowerCase();
  const shown = ordered.filter((item) => (period === ALL || monthOf(item.date) === period)
    && (!query || [item.title, item.category, item.paymentMethod, item.notes].filter(Boolean).join(' ').toLowerCase().includes(query)));
  const total = formatTotals(shown);
  const byCategory = categoryTotals(shown);
  const usedCategories = [...new Set(items.map((item) => item.category).filter(Boolean))];
  const periodName = period === ALL ? 'all time' : monthLabel(period);

  function exportCsv() {
    downloadCsv(`expenses-${period === ALL ? 'all' : period}.csv`,
      ['Date', 'What', 'Amount', 'Currency', 'Category', 'Payment method', 'Notes', 'Shared with you'],
      shown.map((item) => [item.date, item.title, item.amount, item.currency, item.category, item.paymentMethod,
        item.notes, item.isOwner ? '' : 'Yes']));
  }

  return <section className="page-content">
    <h1 className="visually-hidden">Expenses</h1>
    <section className="family-list-section important-dates expenses" aria-labelledby="expenses-heading">
      <h2 id="expenses-heading" className="visually-hidden">Expense list</h2>
      <div className="members-panel nr-search-panel family-list-toolbar">
        <div className="member-toolbar nr-search-toolbar">
          <label className="search-box">
            <span className="search-icon" aria-hidden="true">⌕</span>
            <span className="visually-hidden">Search expenses</span>
            <input type="search" placeholder="Search by what, category, or payment method..." value={search}
              onChange={(event) => setSearch(event.target.value)} />
          </label>
          <div className="nr-search-actions">
            <label className="expense-period">
              <span className="visually-hidden">Period</span>
              <select value={period} onChange={(event) => setPeriod(event.target.value)}>
                {months.map((month) => <option key={month} value={month}>{monthLabel(month)}</option>)}
                <option value={ALL}>All time</option>
              </select>
            </label>
            <button type="button" className="secondary-button" disabled={!shown.length} onClick={exportCsv}
              aria-label="Export shown expenses as CSV"><DownloadIcon />CSV</button>
            {canEdit && <button aria-label="Add expense" className="primary-button" type="button" disabled={busy} onClick={() => {
              setFormError('');
              setEditing({});
            }}><AddIcon />Expense</button>}
          </div>
        </div>
      </div>

      {!loading && shown.length > 0 && <div className="members-panel expense-summary" aria-label="Expense summary">
        <div className="expense-summary-total">
          <span>Spent in {periodName}</span>
          <strong>{total}</strong>
          <span>{shown.length} {shown.length === 1 ? 'expense' : 'expenses'}</span>
        </div>
        <ul className="expense-categories" aria-label="By category">
          {byCategory.map((row) => <li key={row.category}>
            <span>{row.category}</span> <strong>{row.total}</strong>
          </li>)}
        </ul>
      </div>}

      <div className="members-panel">
        {!canEdit && <p className="family-readonly-note">Expenses are read-only.</p>}
        {error && <div className="error-message" role="alert">
          <span>{error}</span>
          <button className="retry-button" type="button" onClick={() => setAttempt((value) => value + 1)}>Reload</button>
        </div>}
        {loading ? <div role="status"><EmptyState icon={EXPENSES_ICON} color={EXPENSES_COLOR} title="Loading expenses…" /></div>
          : shown.length ? <div className="important-date-list">
            {shown.map((item) => <article className="important-date-row expense-row" key={item.id}>
              <span className={`important-date-icon icon-badge icon-badge-${EXPENSES_COLOR}`} aria-hidden="true">{EXPENSES_ICON}</span>
              <div className="important-date-details">
                <div className="important-date-label">
                  <strong className="important-date-title">{item.title}</strong>
                  <span>{[item.category, item.paymentMethod, !item.isOwner && 'Shared with you'].filter(Boolean).join(' · ')}</span>
                  {item.notes && <span className="contact-notes">{item.notes}</span>}
                </div>
                <div className="important-date-when expense-amount">
                  <strong>{formatMoney(item.amount, item.currency)}</strong>
                  <span>{formatDate(item.date)}</span>
                </div>
              </div>
              {canEdit && (item.isOwner || item.access === 'edit') && <div className="member-actions">
                {item.isOwner && <ActionIconButton action="share" label={`Share ${item.title}`} disabled={busy} onClick={() => setSharing(item)} />}
                <ActionIconButton action="edit" label={`Edit ${item.title}`} disabled={busy} onClick={() => { setFormError(''); setEditing(item); }} />
                {item.isOwner && <ActionIconButton action="delete" label={`Delete ${item.title}`} disabled={busy} onClick={() => remove(item)} />}
              </div>}
            </article>)}
          </div> : !error && <EmptyState icon={query ? '⌕' : EXPENSES_ICON} color={query ? 'gray' : EXPENSES_COLOR}
            title={query ? 'No expenses found' : `No expenses in ${periodName}`}>
            {query ? 'Try another word, or choose All time.'
              : 'Add what the family spends, like groceries, bills or school fees, to see where the money goes each month.'}
          </EmptyState>}
      </div>
    </section>
    {editing && <FormDialog title={editing.id ? 'Edit expense' : 'Add expense'} onClose={() => setEditing(null)} isBusy={busy}>
      <form onSubmit={save}>
        <div className="form-grid">
          <label className="form-full-width">What<input name="title" defaultValue={editing.title || ''} maxLength={150} required
            placeholder="e.g. Weekly groceries" /></label>
          <label>Amount<input name="amount" type="number" min="0.01" step="0.01" inputMode="decimal" required
            defaultValue={editing.amount || ''} /></label>
          <CurrencyField id="expense-currency" defaultValue={editing.id ? editing.currency || '' : lastUsedCurrency()} />
          <label>Date<input name="date" type="date" max={today} required defaultValue={editing.date || today} /></label>
          <label>Category <span className="field-optional">(optional)</span>
            <input name="category" defaultValue={editing.category || ''} maxLength={50} list="expense-categories"
              autoComplete="off" placeholder="e.g. Groceries" />
            <Suggestions id="expense-categories"
              values={[...EXPENSE_CATEGORIES, ...usedCategories.filter((name) => !EXPENSE_CATEGORIES.includes(name))]} />
          </label>
          <label>Paid with <span className="field-optional">(optional)</span>
            <input name="paymentMethod" defaultValue={editing.paymentMethod || ''} maxLength={40} list="expense-payment-methods"
              autoComplete="off" placeholder="e.g. Credit card" />
            <Suggestions id="expense-payment-methods" values={PAYMENT_METHODS} />
          </label>
          <label className="form-full-width">Notes <span className="field-optional">(optional)</span>
            <textarea name="notes" defaultValue={editing.notes || ''} maxLength={1000} rows={3} /></label>
        </div>
        {formError && <p className="error-message" role="alert">{formError}</p>}
        <div className="form-actions">
          <button type="button" className="secondary-button" disabled={busy} onClick={() => setEditing(null)}>Cancel</button>
          <button type="submit" className="primary-button" disabled={busy}>{busy ? 'Saving…' : 'Save expense'}</button>
        </div>
      </form>
    </FormDialog>}
    {sharing && <ShareDialog module="expense" itemType="item" item={sharing}
      title={`Share ${sharing.title}`} onClose={() => setSharing(null)}
      privateText="Only you can see this." notice="Only you can delete or share this expense." />}
  </section>;
}
