// One kind of transaction (earnings, savings or expenses): keyword search and
// combinable filters (all applied by the server), sorting, and three views of
// the result: a list loaded 50 at a time, a month calendar, and totals by
// category. Filters live in the parent so the overview's cards can open a
// filtered list. The list shows FinTrack's period (the same as the overview);
// a keyword search looks across all dates.
import { useEffect, useState } from 'react';
import EmptyState from './EmptyState';
import { periodRange } from './ExpenseDashboard';
import { ActionIconButton, AddIcon, DownloadIcon, BadgeGlyph } from './icons';
// The list uses the same look as Gifts and Charity: summary cards, a search
// toolbar panel, and record cards.
import './Giving.css';
import './CharityLog.css';
import { downloadCsv } from './csv';
import { formatDate, localDateString } from './dates';
import { memberFullName } from './members';
import { formatMoney } from './money';
import {
  EXPENSES_COLOR, EXPENSES_ICON, KINDS, SORT_LABELS, fetchTransactions,
  monthLabel, monthOf, monthRange, shiftMonth,
} from './expensesApi';

const PAGE_SIZE = 50;
// A CSV export asks for at most 50 pages of 200 (10,000 rows), so one click
// cannot load an unbounded amount into the browser.
const EXPORT_PAGE_SIZE = 200;
const EXPORT_MAX_PAGES = 50;
// The badge for each kind, as on the Expenses tabs.
const KIND_BADGES = {
  income: { glyph: '＋', color: 'blue' },
  saving: { glyph: '◎', color: 'green' },
  expense: { glyph: '−', color: 'orange' },
};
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
  kind, filters, onFiltersChange, period, onPeriodChange, sort, onSortChange, view, onViewChange, categories, categoryById, members,
  refreshKey, onOpen, onEdit, onDelete, onShare, canAdd, onAdd,
}) {
  const [search, setSearch] = useState(filters.q || '');
  const query = useDebounced(search);
  const [result, setResult] = useState(null);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [exporting, setExporting] = useState(false);
  const [exportNotice, setExportNotice] = useState('');
  const meta = KINDS[kind];
  const plural = meta.plural.toLowerCase();

  useEffect(() => setSearch(filters.q || ''), [filters.q]);
  // Pass the typed search up only when it changes; listing filters too would
  // send it back up every time the parent changes another filter.
  useEffect(() => {
    if ((filters.q || '') !== query) onFiltersChange({ ...filters, q: query });
  }, [query]); // eslint-disable-line react-hooks/exhaustive-deps

  // The period's dates, unless a day was picked (from the calendar) or a search
  // looks across all dates.
  const range = periodRange(period);
  const dated = filters.q ? filters : { ...filters, from: filters.from || range.from, to: filters.to || range.to };
  const calendarMonth = period.type === 'month' ? period.month : monthOf(range.from);
  const params = view === 'calendar'
    ? { ...filters, kind, ...monthRange(calendarMonth), sort: 'oldest', per_page: 200 }
    : { ...dated, kind, sort, per_page: PAGE_SIZE, groups: view === 'category' ? 'category' : '' };
  const key = JSON.stringify(params);
  useEffect(() => { setPage(1); }, [key, refreshKey]);
  useEffect(() => {
    let current = true;
    setLoading(true);
    setError('');
    fetchTransactions({ ...params, page }).then((transactionPage) => {
      if (!current) return;
      setResult((previous) => (page > 1 && previous
        ? { ...transactionPage, transactions: [...previous.transactions, ...transactionPage.transactions] }
        : transactionPage));
    }).catch((loadError) => { if (current) setError(`Could not load transactions. ${loadError.message}`); })
      .finally(() => { if (current) setLoading(false); });
    return () => { current = false; };
    // params is rebuilt every render; key is its JSON, so it reloads only when a filter really changes.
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
    setExportNotice('');
    try {
      const rows = [];
      let matchCount = 0;
      for (let pageNumber = 1; pageNumber <= EXPORT_MAX_PAGES; pageNumber += 1) {
        const exportPage = await fetchTransactions({ ...dated, kind, sort, per_page: EXPORT_PAGE_SIZE, page: pageNumber });
        rows.push(...exportPage.transactions);
        matchCount = exportPage.total;
        if (rows.length >= exportPage.total || !exportPage.transactions.length) break;
      }
      if (rows.length < matchCount) {
        setExportNotice(`Exported the first ${rows.length.toLocaleString()} of ${matchCount.toLocaleString()} ${plural}. `
          + 'Choose a shorter period or add filters to export the rest.');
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

  const total = result?.total ?? 0;
  const totals = Object.entries(result?.totals?.[kind] || {});
  // The largest single entry, in one currency; amounts are never compared across currencies.
  const largestEntries = Object.entries(result?.largest || {});
  const largest = largestEntries.length === 1 && total > 0 ? formatMoney(largestEntries[0][1], largestEntries[0][0]) : '';
  const badge = KIND_BADGES[kind];
  const isSearching = active.length > 0 || Boolean(filters.q);

  return <section className="exp-transactions fin-list-section" aria-labelledby="exp-transactions-heading">
    <h2 id="exp-transactions-heading" className="visually-hidden">{meta.plural}</h2>

    {/* The same summary cards as Gifts and Charity. */}
    {result && view !== 'calendar' && <div className="fin-summary exp-summary" role="group" aria-label={`${meta.plural} summary`}>
      <div>
        <span className={`fin-summary-icon icon-badge icon-badge-${badge.color}`} aria-hidden="true"><BadgeGlyph glyph={badge.glyph} /></span>
        <div>
          <span className="summary-label">{meta.plural.toUpperCase()}{filters.q ? ' · ALL DATES' : isSearching ? ' (FILTERED)' : ''}</span>
          <strong>{total}</strong>
        </div>
      </div>
      <div>
        <span className="fin-summary-icon icon-badge icon-badge-amber" aria-hidden="true">✦</span>
        <div>
          <span className="summary-label">{meta.total.toUpperCase()}</span>
          <strong className={`exp-amount-${kind}${totals.length ? '' : ' fin-summary-empty'}`}>
            {totalsText(result.totals, kind) || 'No amounts yet'}</strong>
        </div>
      </div>
      <div>
        <span className="fin-summary-icon icon-badge icon-badge-slate" aria-hidden="true">▲</span>
        <div>
          <span className="summary-label">LARGEST</span>
          <strong className={largest ? undefined : 'fin-summary-empty'}>{largest || (largestEntries.length > 1 ? 'Several currencies' : '—')}</strong>
        </div>
      </div>
    </div>}

    <div className="content-panel search-panel fin-list-toolbar">
      <div className="panel-toolbar search-toolbar fin-toolbar">
        <label className="search-box">
          <span className="search-icon" aria-hidden="true">⌕</span>
          <span className="visually-hidden">Search {plural}</span>
          <input type="search" placeholder={`Search ${plural}…`} value={search}
            onChange={(event) => setSearch(event.target.value)} />
        </label>
        <div className="fin-filters">
          <div className="fin-chips" role="group" aria-label="View">
            {VIEWS.map(([value, label]) => <button key={value} type="button" aria-pressed={view === value}
              className={`fin-chip${view === value ? ' fin-chip-active' : ''}`} onClick={() => onViewChange(value)}>{label}</button>)}
          </div>
          <select className="fin-select" aria-label="Category" value={filters.categoryId || ''}
            onChange={(event) => set('categoryId', event.target.value)}>
            <option value="">All categories</option>
            {kindCategories.map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}
          </select>
          {view !== 'calendar' && <select className="fin-select" aria-label="Sort" value={sort}
            onChange={(event) => onSortChange(event.target.value)}>
            {Object.entries(SORT_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>}
        </div>
        <div className="search-actions">
          {result && <span className="item-count">{total} {total === 1 ? meta.label.toLowerCase() : plural}</span>}
          <button className="secondary-button" type="button" aria-label={`Export ${plural} as CSV`}
            disabled={!items.length || exporting} onClick={exportCsv}>
            <DownloadIcon />{exporting ? 'Exporting…' : 'Export'}
          </button>
          {canAdd && <button className="primary-button" type="button" aria-label={`Add ${meta.label.toLowerCase()}`}
            onClick={() => onAdd(kind)}><AddIcon />{meta.label}</button>}
        </div>
      </div>

      <details className="exp-filters">
        <summary>More filters</summary>
      <div className="exp-filter-grid">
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
      <li><button type="button" className="link-button" onClick={() => { setSearch(''); onFiltersChange({}); }}>Clear all</button></li>
    </ul>}
    </div>

    {exportNotice && <p className="tx-help" role="status">{exportNotice}</p>}
    {error && <div className="error-message" role="alert"><span>{error}</span>
      <button type="button" className="retry-button" onClick={() => setAttempt((value) => value + 1)}>Reload</button></div>}

    <div className="content-panel fin-list-panel">
    {!result && loading ? <div className="exp-skeleton exp-skeleton-rows" role="status" aria-label="Loading transactions">
      {Array.from({ length: 5 }, (_, index) => <span key={index} />)}</div>
      : view === 'calendar' ? <CalendarView kind={kind} month={calendarMonth}
        onMonth={(month) => onPeriodChange({ type: 'month', month })} items={items} truncated={result && result.total > items.length}
        onDay={(day) => { onFiltersChange({ ...filters, from: day, to: day }); onViewChange('list'); }} />
        : view === 'category' ? <CategoryView kind={kind} groups={result?.categories || []}
          onPick={(group) => { onFiltersChange({ ...filters, categoryId: group.categoryId || '' }); onViewChange('list'); }} />
          : items.length ? <>
            {/* Record cards, as in Charity. */}
            <div className="fin-record-list exp-record-list" role="list" aria-label={meta.plural}>
              {items.map((item) => <TransactionEntry key={item.id} item={item} kind={kind} meta={meta}
                onOpen={onOpen} onEdit={onEdit} onDelete={onDelete} onShare={onShare} />)}
            </div>
            {items.length < result.total && <button type="button" className="secondary-button exp-more-button" disabled={loading}
              onClick={() => setPage((value) => value + 1)}>{loading ? 'Loading…' : `Show more (${result.total - items.length} left)`}</button>}
          </> : !error && <EmptyState icon={isSearching ? '⌕' : EXPENSES_ICON} color={isSearching ? 'gray' : EXPENSES_COLOR}
            title={isSearching ? `No matching ${plural}` : `No ${plural} yet`}>
            {isSearching ? 'Try removing a filter or searching for another word.' : EMPTY_TEXT[kind]}
          </EmptyState>}
    </div>
  </section>;
}

// Who can see a transaction, as on Gifts and Charity records.
const VISIBILITY = { personal: 'Private', family: 'Family visibility', members: 'Selected members' };

// One transaction as a record card: category icon, title, date and category,
// who can see it, what needs attention, and the amount with share, edit and delete.
function TransactionEntry({ item, kind, meta, onOpen, onEdit, onDelete, onShare }) {
  const badge = KIND_BADGES[kind];
  const category = [item.category, item.subcategory].filter(Boolean).join(' › ');
  return <article className="fin-record exp-record" role="listitem">
    {/* A category's own symbol sits on a plain circle; without one, the kind's coloured badge. */}
    {item.categoryIcon ? <span className="fin-record-emoji exp-record-icon" aria-hidden="true">{item.categoryIcon}</span>
      : <span className={`fin-record-icon icon-badge icon-badge-${badge.color}`} aria-hidden="true"><BadgeGlyph glyph={badge.glyph} /></span>}
    <div className="fin-record-body">
      <header className="fin-record-top">
        <div>
          <h3 className="fin-record-title">
            <button type="button" className="title-button" onClick={() => onOpen(item.id)}>{item.title}</button>
            {item.isFavorite && <span className="exp-badge" title="Favorite">★</span>}
            {item.receipt && <span className="exp-badge" title="Has a receipt">🧾</span>}
          </h3>
          <div className="fin-record-meta">
            <time dateTime={item.date}>{formatDate(item.date)}</time>
            {category && <span className="fin-record-type">{category}</span>}
            {/* Only what needs attention; everything else is in the details. */}
            {item.status === 'pending' && <span className="exp-status exp-status-pending">{kind === 'saving' ? 'Planned' : 'Pending'}</span>}
            {item.reimbursement === 'pending' && <span className="exp-status exp-status-pending">To reimburse</span>}
            <span className="fin-visibility-tag">{item.isOwner ? VISIBILITY[item.scope] || 'Private' : 'Shared with you'}</span>
          </div>
        </div>
        <div className="fin-record-actions">
          <strong className={`exp-record-amount exp-amount-${item.kind}`}>{meta.sign}{formatMoney(item.amount, item.currency)}</strong>
          {item.isOwner && <ActionIconButton action="share" label={`Share ${item.title}`} onClick={() => onShare(item)} />}
          {item.access === 'edit' && <ActionIconButton action="edit" label={`Edit ${item.title}`} onClick={() => onEdit(item)} />}
          {item.isOwner && <ActionIconButton action="delete" label={`Delete ${item.title}`} onClick={() => onDelete(item)} />}
        </div>
      </header>
    </div>
  </article>;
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
        <span className="chart-rank-bar" aria-hidden="true"><span style={{ width: `${(Number(row.amount) / largest) * 100}%` }} /></span>
        <strong className={`exp-amount-${kind}`}>{formatMoney(row.amount, row.currency)}</strong>
        <small>{row.count} {row.count === 1 ? KINDS[kind].label.toLowerCase() : KINDS[kind].plural.toLowerCase()}</small>
      </button>
    </li>)}</ul>
  </section>;
}
