// Subscriptions: the paid services the household uses (streaming, music, cloud
// storage, software), with their cost, renewal date and the account they are
// under. Works like Go-to Contacts: private to whoever adds them, and
// shareable one by one or as a whole section so family members know which
// account to sign in with. Passwords are not stored here.
import { useEffect, useState } from 'react';
import FormDialog from './FormDialog';
import { API_URL, apiJson } from './api';
import { formatDate, localDateString } from './dates';
import { ActionIconButton, AddIcon, BadgeGlyph } from './icons';
import { CurrencyField, formatMoney, formatTotals, lastUsedCurrency, rememberCurrency } from './money';
import EmptyState from './EmptyState';
import ShareDialog from './Sharing';
import useConfirm from './useConfirm';
import { SUBSCRIPTIONS_TAB } from './sections';

const endpoint = `${API_URL}/api/subscriptions`;


export const SUBSCRIPTION_CATEGORIES = [
  'Streaming', 'Music', 'Cloud storage', 'Software', 'News', 'Fitness', 'Gaming', 'Shopping',
  'Education', 'Phone', 'Internet', 'Insurance', 'Utilities', 'Other',
];
export const BILLING_CYCLES = [
  { value: 'weekly', label: 'Weekly', per: 'week', months: 12 / 52 },
  { value: 'monthly', label: 'Monthly', per: 'month', months: 1 },
  { value: 'quarterly', label: 'Every 3 months', per: '3 months', months: 3 },
  { value: 'yearly', label: 'Yearly', per: 'year', months: 12 },
];
const cycleOf = (value) => BILLING_CYCLES.find((cycle) => cycle.value === value) || BILLING_CYCLES[1];
const RENEWS_SOON_DAYS = 7;
const DAY = 24 * 60 * 60 * 1000;

function utcDate(iso) {
  const [year, month, day] = iso.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day));
}

// The same day `months` months later, kept within shorter months (Jan 31 → Feb 28).
function addMonths(iso, months) {
  const [year, month, day] = iso.split('-').map(Number);
  const target = new Date(Date.UTC(year, month - 1 + months, 1));
  const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(day, lastDay));
  return target.toISOString().slice(0, 10);
}

// The first renewal on or after today, counting forward from the saved date
// so a renewal date entered months ago still shows the next one.
export function nextRenewal(renewalDate, billingCycle, today = localDateString()) {
  if (!renewalDate) return null;
  if (renewalDate >= today) return renewalDate;
  const months = { monthly: 1, quarterly: 3, yearly: 12 }[billingCycle];
  if (!months) {
    const weeks = Math.ceil((utcDate(today) - utcDate(renewalDate)) / (7 * DAY));
    return new Date(utcDate(renewalDate).getTime() + weeks * 7 * DAY).toISOString().slice(0, 10);
  }
  let step = Math.floor(((utcDate(today) - utcDate(renewalDate)) / DAY) / (months * 31));
  let next = addMonths(renewalDate, step * months);
  while (next < today) next = addMonths(renewalDate, ++step * months);
  return next;
}

function renewalText(date, today) {
  if (!date) return '';
  const days = Math.round((utcDate(date) - utcDate(today)) / DAY);
  if (days === 0) return 'Renews today';
  if (days === 1) return 'Renews tomorrow';
  if (days <= RENEWS_SOON_DAYS) return `Renews in ${days} days`;
  return `Renews ${formatDate(date)}`;
}

// What each subscription costs per month, for the totals line.
export function monthlyAmounts(items) {
  return items.filter((item) => item.amount !== '' && item.amount != null).map((item) => ({
    currency: item.currency, amount: Number(item.amount) / cycleOf(item.billingCycle).months,
  }));
}

function CategoryField({ initial }) {
  return <label>Category <span className="field-optional">(optional)</span>
    <input name="category" defaultValue={initial} maxLength={50} list="subscription-categories"
      placeholder="e.g. Streaming" autoComplete="off" />
    <datalist id="subscription-categories">
      {SUBSCRIPTION_CATEGORIES.map((name) => <option key={name} value={name} />)}
    </datalist>
  </label>;
}

export default function Subscriptions({ canEdit = true, searchRequest }) {
  const [confirm, confirmDialog] = useConfirm();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [editing, setEditing] = useState(null);
  const [sharing, setSharing] = useState(null);
  const [search, setSearch] = useState('');
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState('');
  const today = localDateString();

  useEffect(() => {
    if (searchRequest) setSearch(searchRequest.query);
  }, [searchRequest]);

  useEffect(() => {
    let current = true;
    setLoading(true);
    setError('');
    apiJson(endpoint).then((data) => {
      if (!Array.isArray(data)) throw new Error('Unexpected response from the server.');
      if (current) setItems(data);
    }).catch((failure) => {
      if (current) setError(`Could not load subscriptions. ${failure.message}`);
    }).finally(() => {
      if (current) setLoading(false);
    });
    return () => { current = false; };
  }, [attempt]);

  async function save(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const value = (key) => (form.get(key) || '').trim();
    if (!value('name')) return setFormError('Enter a name.');
    const currency = value('currency').toUpperCase();
    setBusy(true);
    setFormError('');
    try {
      const saved = await apiJson(editing.id ? `${endpoint}/${editing.id}` : endpoint, {
        method: editing.id ? 'PUT' : 'POST',
        body: JSON.stringify({
          name: value('name'), category: value('category'), plan: value('plan'),
          amount: value('amount'), currency, billingCycle: value('billingCycle'),
          renewalDate: value('renewalDate'), login: value('login'), website: value('website'),
          notes: value('notes'),
        }),
      });
      rememberCurrency(saved.currency);
      setItems((previous) => (editing.id
        ? previous.map((item) => (item.id === saved.id ? saved : item))
        : [...previous, saved]));
      setEditing(null);
    } catch (saveError) {
      setFormError(`Could not save subscription. ${saveError.message}`);
    } finally {
      setBusy(false);
    }
  }

  async function remove(item) {
    if (!(await confirm({ title: `Delete "${item.name}"?`, confirmLabel: 'Delete' }))) return;
    setBusy(true);
    setError('');
    try {
      await apiJson(`${endpoint}/${item.id}`, { method: 'DELETE' });
      setItems((previous) => previous.filter((other) => other.id !== item.id));
    } catch (deleteError) {
      setError(`Could not delete subscription. ${deleteError.message}`);
    } finally {
      setBusy(false);
    }
  }

  // Next to renew first; those without a renewal date last, by name.
  const withNext = items.map((item) => ({ ...item, next: nextRenewal(item.renewalDate, item.billingCycle, today) }));
  const ordered = withNext.sort((a, b) => {
    if (a.next && b.next && a.next !== b.next) return a.next < b.next ? -1 : 1;
    if (Boolean(a.next) !== Boolean(b.next)) return a.next ? -1 : 1;
    return a.name.localeCompare(b.name);
  });
  const query = search.trim().toLowerCase();
  const shown = query ? ordered.filter((item) => [item.name, item.category, item.plan, item.login, item.website, item.notes]
    .filter(Boolean).join(' ').toLowerCase().includes(query)) : ordered;
  const monthlyTotal = formatTotals(monthlyAmounts(shown));

  return <section className="list-section important-dates subscriptions" aria-labelledby="subscriptions-heading">
    <h2 id="subscriptions-heading" className="visually-hidden">{SUBSCRIPTIONS_TAB.label}</h2>
    <div className="content-panel search-panel list-toolbar">
      <div className="panel-toolbar search-toolbar">
        <label className="search-box">
          <span className="search-icon" aria-hidden="true">⌕</span>
          <span className="visually-hidden">Search subscriptions</span>
          <input type="search" placeholder="Search by name, category, plan, or login..." value={search}
            onChange={(event) => setSearch(event.target.value)} />
        </label>
        <div className="search-actions">
          <span className="item-count">{shown.length} {shown.length === 1 ? 'subscription' : 'subscriptions'}
            {monthlyTotal && <> · about {monthlyTotal} a month</>}</span>
          {canEdit && <button aria-label="Add subscription" className="primary-button" type="button" disabled={busy} onClick={() => {
            setFormError('');
            setEditing({});
          }}><AddIcon />Subscription</button>}
        </div>
      </div>
    </div>
    <div className="content-panel">
      {!canEdit && <p className="readonly-note">Subscriptions are read-only.</p>}
      {error && <div className="error-message" role="alert">
        <span>{error}</span>
        <button className="retry-button" type="button" onClick={() => setAttempt((value) => value + 1)}>Reload</button>
      </div>}
      {loading ? <div role="status"><EmptyState icon={SUBSCRIPTIONS_TAB.icon} color={SUBSCRIPTIONS_TAB.color} title="Loading subscriptions…" /></div>
        : shown.length ? <div className="household-list">
          {shown.map((item) => {
            const soon = item.next && (utcDate(item.next) - utcDate(today)) / DAY <= RENEWS_SOON_DAYS;
            return <article className="household-row subscription-row" key={item.id}>
              <span className={`household-row-icon icon-badge icon-badge-${SUBSCRIPTIONS_TAB.color}`} aria-hidden="true"><BadgeGlyph glyph={SUBSCRIPTIONS_TAB.icon} /></span>
              <div className="household-row-details">
                <div className="household-row-label">
                  <strong className="important-date-title">{item.name}</strong>
                  <span>{[item.category, item.plan, !item.isOwner && 'Shared with you'].filter(Boolean).join(' · ')}</span>
                  {item.login && <span className="subscription-login">Sign in as <strong>{item.login}</strong></span>}
                  {item.notes && <span className="household-row-notes">{item.notes}</span>}
                </div>
                <div className="household-row-when subscription-billing">
                  {item.amount !== '' && <strong>{formatMoney(item.amount, item.currency)} / {cycleOf(item.billingCycle).per}</strong>}
                  {item.next && <span className={soon ? 'subscription-renews-soon' : undefined}>{renewalText(item.next, today)}</span>}
                  {item.website && <a href={item.website} target="_blank" rel="noopener noreferrer"
                    aria-label={`Open ${item.name} website`}>Open site ↗</a>}
                </div>
              </div>
              {canEdit && (item.isOwner || item.access === 'edit') && <div className="row-actions">
                {item.isOwner && <ActionIconButton action="share" label={`Share ${item.name}`} disabled={busy} onClick={() => setSharing(item)} />}
                <ActionIconButton action="edit" label={`Edit ${item.name}`} disabled={busy} onClick={() => { setFormError(''); setEditing(item); }} />
                {item.isOwner && <ActionIconButton action="delete" label={`Delete ${item.name}`} disabled={busy} onClick={() => remove(item)} />}
              </div>}
            </article>;
          })}
        </div> : !error && <EmptyState icon={query ? '⌕' : SUBSCRIPTIONS_TAB.icon} color={query ? 'gray' : SUBSCRIPTIONS_TAB.color}
          title={query ? 'No subscriptions found' : 'No subscriptions yet'}>
          {query ? 'Try another name, category, plan, or login.'
            : 'Keep track of what the family pays for, like streaming, music or cloud storage, and share them so everyone knows which account to use.'}
        </EmptyState>}
      <p className="storage-note">Don't save passwords here. Share them through a password manager.</p>
    </div>
    {editing && <FormDialog title={editing.id ? 'Edit subscription' : 'Add subscription'} onClose={() => setEditing(null)} isBusy={busy}>
      <form onSubmit={save}>
        <div className="form-grid">
          <label className="form-full-width">Name<input name="name" defaultValue={editing.name || ''} maxLength={120} required
            placeholder="e.g. Netflix" /></label>
          <CategoryField initial={editing.category || ''} />
          <label>Plan <span className="field-optional">(optional)</span>
            <input name="plan" defaultValue={editing.plan || ''} maxLength={80} placeholder="e.g. Family" /></label>
          <label>Cost <span className="field-optional">(optional)</span>
            <input name="amount" type="number" min="0" step="0.01" inputMode="decimal" defaultValue={editing.amount || ''} /></label>
          <CurrencyField id="subscription-currency" defaultValue={editing.id ? editing.currency || '' : lastUsedCurrency()} />
          <label>Billed
            <select name="billingCycle" defaultValue={editing.billingCycle || 'monthly'}>
              {BILLING_CYCLES.map((cycle) => <option key={cycle.value} value={cycle.value}>{cycle.label}</option>)}
            </select>
          </label>
          <label>Next renewal <span className="field-optional">(optional)</span>
            <input name="renewalDate" type="date" defaultValue={editing.renewalDate || ''} /></label>
          <label>Login <span className="field-optional">(optional)</span>
            <input name="login" defaultValue={editing.login || ''} maxLength={200} autoComplete="off"
              placeholder="Email or username" /></label>
          <label>Website <span className="field-optional">(optional)</span>
            <input name="website" defaultValue={editing.website || ''} maxLength={300} autoComplete="off"
              placeholder="e.g. netflix.com" /></label>
          <label className="form-full-width">Notes <span className="field-optional">(optional)</span>
            <textarea name="notes" defaultValue={editing.notes || ''} maxLength={1000} rows={3}
              placeholder="e.g. which profile is whose, who pays, how to cancel" /></label>
        </div>
        {formError && <p className="error-message" role="alert">{formError}</p>}
        <div className="form-actions">
          <button type="button" className="secondary-button" disabled={busy} onClick={() => setEditing(null)}>Cancel</button>
          <button type="submit" className="primary-button" disabled={busy}>{busy ? 'Saving…' : 'Save subscription'}</button>
        </div>
      </form>
    </FormDialog>}
    {sharing && <ShareDialog module="subscription" itemType="item" item={sharing}
      title={`Share ${sharing.name}`} onClose={() => setSharing(null)}
      privateText="Only you can see this." notice="Only you can delete or share this subscription." />}
    {confirmDialog}
  </section>;
}
