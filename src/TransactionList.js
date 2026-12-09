// One kind of transaction (earnings, savings or expenses): keyword search and
// combinable filters (all applied by the server), sorting, and three views of
// the result: a list loaded 50 at a time, a month calendar, and totals by
// category. Filters live in the parent so the overview's cards can open a
// filtered list.
import { useEffect, useState } from 'react';
import EmptyState from './EmptyState';
import { downloadCsv } from './csv';
import { formatDate, localDateString } from './dates';
import { memberFullName } from './members';
import { formatMoney } from './money';
import {
  EXPENSES_COLOR, EXPENSES_ICON, KINDS, SORT_LABELS, fetchTransactions,
  monthLabel, monthOf, monthRange, shiftMonth,
} from './expensesApi';

const PAGE_SIZE = 50;
const VIEWS = [['list', 'List'], ['calendar', 'Calendar'], ['category', 'By category']];
// Filters shown as removable chips, with how each value reads.
const FILTER_LABELS = {
  q: 'Search', categoryId: 'Category', subcategoryId: 'Subcategory', memberId: 'Member',
  paymentMethod: 'Payment', scope: 'Belongs to', sharing: 'Sharing', from: 'From', to: 'To', min: 'Min', max: 'Max',
  status: 'Status', reimbursement: 'Reimbursement', recurring: 'Recurring', favorite: 'Favorites', receipt: 'Receipt',
  currency: 'Currency',
};

function useDebounced(value, delay = 300) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return debounced;
}

function totalsText(totals, kind) {
  // Totals stay per currency: amounts are never converted or added across currencies.
  return Object.entries(totals?.[kind] || {}).map(([currency, amount]) => formatMoney(amount, currency)).join(' · ');
}

export default function TransactionList({
  kind, filters, onFiltersChange, sort, onSortChange, view, onViewChange, categories, categoryById, members,
  refreshKey, onOpen, onEdit, onDelete, canAdd, onAdd, actions = null,
}) {
  const [search, setSearch] = useState(filters.q || '');
  const query = useDebounced(search);
  const [calendarMonth, setCalendarMonth] = useState(monthOf(filters.from || localDateString()));
  const [result, setResult] = useState(null);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [exporting, setExporting] = useState(false);
  const meta = KINDS[kind];
  const plural = meta.plural.toLowerCase();

  useEffect(() => setSearch(filters.q || ''), [filters.q]);
  useEffect(() => {
    if ((filters.q || '') !== query) onFiltersChange({ ...filters, q: query });
  }, [query]); // eslint-disable-line react-hooks/exhaustive-deps

  const params = view === 'calendar'
    ? { ...filters, kind, ...monthRange(calendarMonth), sort: 'oldest', per_page: 200 }
    : { ...filters, kind, sort, per_page: PAGE_SIZE, groups: view === 'category' ? 'category' : '' };
  const key = JSON.stringify(params);
  useEffect(() => { setPage(1); }, [key, refreshKey]);
  useEffect(() => {
    let current = true;
    setLoading(true);
    setError('');
    fetchTransactions({ ...params, page }).then((data) => {
      if (!current) return;
      setResult((previous) => (page > 1 && previous
        ? { ...data, transactions: [...previous.transactions, ...data.transactions] } : data));
    }).catch((loadError) => { if (current) setError(`Could not load transactions. ${loadError.message}`); })
      .finally(() => { if (current) setLoading(false); });
    return () => { current = false; };
  }, [key, page, refreshKey, attempt]); // eslint-disable-line react-hooks/exhaustive-deps

  const set = (name, value) => onFiltersChange({ ...filters, [name]: value,
    ...(name === 'categoryId' ? { subcategoryId: '' } : {}) });
  const active = Object.entries(filters).filter(([name, value]) => value && FILTER_LABELS[name] && name !== 'q');
  const describe = (name, value) => {
    if (name === 'categoryId' || name === 'subcategoryId') return categoryById.get(Number(value))?.name || 'Unknown';
    if (name === 'memberId') return memberFullName(members.find((member) => member.id === Number(value)) || {}) || 'Member';
    if (name === 'from' || name === 'to') return formatDate(value);
    if (name === 'favorite') return 'Only';
    if (name === 'scope' && value === 'shared') return 'Family or members';
    return String(value);
  };
  const kindCategories = categories[kind] || [];
  const subcategories = categoryById.get(Number(filters.categoryId))?.subcategories || [];
  const items = result?.transactions || [];

  async function exportCsv() {
    setExporting(true);
    try {
      const rows = [];
      for (let next = 1; next <= 50; next += 1) {
        const data = await fetchTransactions({ ...filters, kind, sort, per_page: 200, page: next });
        rows.push(...data.transactions);
        if (rows.length >= data.total || !data.transactions.length) break;
      }
      downloadCsv(`${plural}-${localDateString()}.csv`,
        ['Date', 'Type', 'Title', 'Amount', 'Currency', 'Category', 'Subcategory', 'Paid / received by', 'Belongs to',
          'Merchant / source', 'Payment method', 'Status', 'Reimbursement', 'Tags', 'Notes'],
        rows.map((item) => [item.date, item.kind, item.title, item.amount, item.currency, item.category, item.subcategory,
          item.paidBy, item.scope === 'members' ? item.members.join('; ') : item.scope, item.merchant, item.paymentMethod,
          item.status, item.reimbursement, item.tags.join('; '), item.notes]));
    } catch (exportError) {
      setError(`Could not export. ${exportError.message}`);
    } finally {
      setExporting(false);
    }
  }

  return <section className="exp-transactions" aria-labelledby="exp-transactions-heading">
    <h2 id="exp-transactions-heading" className="visually-hidden">{meta.plural}</h2>
    {/* Search and the add buttons on one row; the list's filters below. */}
    <div className="exp-toolbar exp-search-row">
      <label className="search-box">
        <span className="search-icon" aria-hidden="true">⌕</span>
        <span className="visually-hidden">Search {plural}</span>
        <input type="search" placeholder={`Search ${plural}…`} value={search}
          onChange={(event) => setSearch(event.target.value)} />
      </label>
      {actions}
    </div>
    <div className="exp-toolbar exp-filter-row">
      <label><span className="visually-hidden">Category</span>
        <select aria-label="Category" value={filters.categoryId || ''} onChange={(event) => set('categoryId', event.target.value)}>
          <option value="">All categories</option>
          {kindCategories.map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}
        </select></label>
      {view !== 'calendar' && <label><span className="visually-hidden">Sort</span>
        <select aria-label="Sort" value={sort} onChange={(event) => onSortChange(event.target.value)}>
          {Object.entries(SORT_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select></label>}
      <div className="exp-view-switch" role="group" aria-label="View">
        {VIEWS.map(([value, label]) => <button key={value} type="button" aria-pressed={view === value}
          className={view === value ? 'active' : ''} onClick={() => onViewChange(value)}>{label}</button>)}
      </div>
    </div>

    <details className="exp-filters">
      <summary>More filters</summary>
      <div className="exp-filter-grid">
        <label>From<input type="date" value={filters.from || ''} onChange={(event) => set('from', event.target.value)} /></label>
        <label>To<input type="date" value={filters.to || ''} onChange={(event) => set('to', event.target.value)} /></label>
        <label>Subcategory<select value={filters.subcategoryId || ''} disabled={!subcategories.length}
          onChange={(event) => set('subcategoryId', event.target.value)}>
          <option value="">All</option>{subcategories.map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}
        </select></label>
        <label>Family member<select value={filters.memberId || ''} onChange={(event) => set('memberId', event.target.value)}>
          <option value="">Anyone</option>
          {members.map((member) => <option key={member.id} value={member.id}>{memberFullName(member)}</option>)}
        </select></label>
        {kind !== 'income' && <label>Status<select value={filters.status || ''} onChange={(event) => set('status', event.target.value)}>
          <option value="">Any</option><option value="paid">{meta.done}</option>
          <option value="pending">{kind === 'saving' ? 'Planned' : 'Pending'}</option>
        </select></label>}
        <label className="exp-check"><input type="checkbox" checked={filters.favorite === '1'}
          onChange={(event) => set('favorite', event.target.checked ? '1' : '')} />Favorites only</label>
      </div>
    </details>

    {active.length > 0 && <ul className="exp-chips" aria-label="Active filters">
      {active.map(([name, value]) => <li key={name}>{FILTER_LABELS[name]}: {describe(name, value)}
        <button type="button" aria-label={`Remove ${FILTER_LABELS[name]} filter`} onClick={() => set(name, '')}>×</button></li>)}
      <li><button type="button" className="tx-link-button" onClick={() => { setSearch(''); onFiltersChange({}); }}>Clear all</button></li>
    </ul>}

    {error && <div className="error-message" role="alert"><span>{error}</span>
      <button type="button" className="retry-button" onClick={() => setAttempt((value) => value + 1)}>Reload</button></div>}

    {result && view !== 'calendar' && <p className="exp-result-summary" aria-live="polite">
      {result.total} {result.total === 1 ? meta.label.toLowerCase() : plural}
      {totalsText(result.totals, kind) && <> · {meta.total} <strong className={`exp-amount-${kind}`}>{totalsText(result.totals, kind)}</strong></>}
      {items.length > 0 && <> · <button type="button" className="tx-link-button" disabled={exporting} onClick={exportCsv}>
        {exporting ? 'Exporting…' : 'Export CSV'}</button></>}
    </p>}

    {!result && loading ? <div className="exp-skeleton exp-skeleton-rows" role="status" aria-label="Loading transactions">
      {Array.from({ length: 5 }, (_, index) => <span key={index} />)}</div>
      : view === 'calendar' ? <CalendarView kind={kind} month={calendarMonth} onMonth={setCalendarMonth} items={items} truncated={result && result.total > items.length}
        onDay={(day) => { onFiltersChange({ ...filters, from: day, to: day }); onViewChange('list'); }} />
        : view === 'category' ? <CategoryView kind={kind} groups={result?.categories || []}
          onPick={(group) => { onFiltersChange({ ...filters, categoryId: group.categoryId || '' }); onViewChange('list'); }} />
          : items.length ? <>
            <table className="exp-table">
              <thead><tr>
                <th scope="col">Date</th><th scope="col">{meta.label}</th><th scope="col">Category</th>
                <th scope="col" className="exp-num">Amount</th><th scope="col"><span className="visually-hidden">Actions</span></th>
              </tr></thead>
              <tbody>{items.map((item) => <tr key={item.id} className={`exp-row exp-row-${item.kind}`}>
                <td data-label="Date">{formatDate(item.date)}</td>
                <td data-label={meta.label}>
                  <button type="button" className="tx-title-button" onClick={() => onOpen(item.id)}>{item.title}</button>
                  {item.isFavorite && <span className="exp-badge" title="Favorite">★</span>}
                  {item.receipt && <span className="exp-badge" title="Has a receipt">🧾</span>}
                  {/* Only what needs attention; everything else is in the details. */}
                  {(item.status === 'pending' || item.reimbursement === 'pending' || !item.isOwner) && <div className="exp-flags">
                    {item.status === 'pending' && <span className="exp-status exp-status-pending">{kind === 'saving' ? 'Planned' : 'Pending'}</span>}
                    {item.reimbursement === 'pending' && <span className="exp-status exp-status-pending">To reimburse</span>}
                    {!item.isOwner && <span className="exp-status">Shared with you</span>}
                  </div>}
                </td>
                <td data-label="Category">{item.categoryIcon && <span aria-hidden="true">{item.categoryIcon} </span>}
                  {[item.category, item.subcategory].filter(Boolean).join(' › ') || '—'}</td>
                <td data-label="Amount" className={`exp-num exp-amount-${item.kind}`}>
                  {meta.sign}{formatMoney(item.amount, item.currency)}</td>
                <td className="exp-row-actions">
                  {item.access === 'edit' && <button type="button" className="exp-icon-button" aria-label={`Edit ${item.title}`}
                    onClick={() => onEdit(item)}>✎</button>}
                  {item.isOwner && <button type="button" className="exp-icon-button exp-danger" aria-label={`Delete ${item.title}`}
                    onClick={() => onDelete(item)}>🗑</button>}
                </td>
              </tr>)}</tbody>
            </table>
            {items.length < result.total && <button type="button" className="secondary-button exp-more-button" disabled={loading}
              onClick={() => setPage((value) => value + 1)}>{loading ? 'Loading…' : `Show more (${result.total - items.length} left)`}</button>}
          </> : !error && <EmptyState icon={active.length || filters.q ? '⌕' : EXPENSES_ICON} color={active.length || filters.q ? 'gray' : EXPENSES_COLOR}
            title={active.length || filters.q ? `No matching ${plural}` : `No ${plural} yet`}
            action={canAdd && !active.length && !filters.q
              ? <button type="button" className="primary-button" onClick={() => onAdd(kind)}>Add {meta.label.toLowerCase()}</button> : null}>
            {active.length || filters.q ? 'Try removing a filter or searching for another word.' : EMPTY_TEXT[kind]}
          </EmptyState>}
  </section>;
}

const EMPTY_TEXT = {
  income: 'Record salary and other earnings to see what comes in each month.',
  saving: 'Record money you set aside, such as an emergency fund or investments. Savings are never counted as spending.',
  expense: 'Add expenses to see where your family’s money goes.',
};

function CalendarView({ kind, month, onMonth, items, truncated, onDay }) {
  const { from, to } = monthRange(month);
  const days = Number(to.slice(8));
  const offset = new Date(`${from}T00:00:00`).getDay();
  const byDay = new Map();
  items.forEach((item) => {
    const day = byDay.get(item.date) || { amounts: new Map(), count: 0 };
    const bucket = day.amounts;
    bucket.set(item.currency, (bucket.get(item.currency) || 0) + Number(item.amount));
    day.count += 1;
    byDay.set(item.date, day);
  });
  const sum = (bucket) => [...bucket].map(([currency, amount]) => formatMoney(amount, currency)).join(' · ');
  return <div className="exp-calendar">
    <div className="exp-period" role="group" aria-label="Calendar month">
      <button type="button" className="secondary-button exp-step" aria-label="Previous month" onClick={() => onMonth(shiftMonth(month, -1))}>‹</button>
      <strong>{monthLabel(month)}</strong>
      <button type="button" className="secondary-button exp-step" aria-label="Next month" onClick={() => onMonth(shiftMonth(month, 1))}>›</button>
    </div>
    {truncated && <p className="exp-help">Showing the first 200 of this month. Add a filter to see the rest.</p>}
    <div className="exp-calendar-grid" role="grid" aria-label={`${KINDS[kind].plural} in ${monthLabel(month)}`}>
      {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((name) => <span key={name} className="exp-calendar-head" role="columnheader">{name}</span>)}
      {Array.from({ length: offset }, (_, index) => <span key={`blank-${index}`} aria-hidden="true" />)}
      {Array.from({ length: days }, (_, index) => {
        const date = `${month}-${String(index + 1).padStart(2, '0')}`;
        const day = byDay.get(date);
        return <button type="button" role="gridcell" key={date} className={`exp-calendar-day${day ? ' has-items' : ''}`}
          disabled={!day} onClick={() => onDay(date)}
          aria-label={`${formatDate(date)}: ${day ? `${day.count} ${day.count === 1 ? KINDS[kind].label.toLowerCase() : KINDS[kind].plural.toLowerCase()}, ${sum(day.amounts)}` : 'nothing'}`}>
          <span className="exp-calendar-date">{index + 1}</span>
          {day && <span className={`exp-calendar-amount exp-amount-${kind}`}>{KINDS[kind].sign}{sum(day.amounts)}</span>}
        </button>;
      })}
    </div>
  </div>;
}

function CategoryView({ kind, groups, onPick }) {
  const rows = groups.filter((group) => group.kind === kind);
  if (!rows.length) return <p className="exp-help">Nothing matches these filters.</p>;
  const largest = Math.max(...rows.map((row) => Number(row.amount)));
  return <section className="exp-category-groups" aria-label={`${KINDS[kind].plural} by category`}>
    <ul>{rows.map((row) => <li key={`${row.categoryId}-${row.currency}`}>
      <button type="button" onClick={() => onPick(row)}>
        <span>{row.icon && <span aria-hidden="true">{row.icon} </span>}{row.name}</span>
        <span className="tx-rank-bar" aria-hidden="true"><span style={{ width: `${(Number(row.amount) / largest) * 100}%` }} /></span>
        <strong className={`exp-amount-${kind}`}>{formatMoney(row.amount, row.currency)}</strong>
        <small>{row.count} {row.count === 1 ? KINDS[kind].label.toLowerCase() : KINDS[kind].plural.toLowerCase()}</small>
      </button>
    </li>)}</ul>
  </section>;
}
