// The Expenses overview: four summary cards for a month or a custom range, in
// one currency, the monthly chart, top spending categories, recent entries,
// and unpaid bills or renewals when there are any. Each card and ranked row opens the
// matching transactions.
import { useEffect, useState } from 'react';
import EmptyState from './EmptyState';
import { IncomeExpenseChart } from './ExpenseCharts';
import { RankBars } from './TravelCharts';
import { formatDate } from './dates';
import { formatMoney } from './money';
import {
  EXPENSES_COLOR, EXPENSES_ICON, KINDS, fetchSummary, monthLabel, monthRange, shiftMonth, thisMonth,
} from './expensesApi';

export function PeriodPicker({ period, onChange }) {
  const custom = period.type === 'range';
  return <div className="exp-period" role="group" aria-label="Period">
    {custom ? <>
      <label>From<input type="date" value={period.from} max={period.to}
        onChange={(event) => event.target.value && onChange({ ...period, from: event.target.value })} /></label>
      <label>To<input type="date" value={period.to} min={period.from}
        onChange={(event) => event.target.value && onChange({ ...period, to: event.target.value })} /></label>
      <button type="button" className="tx-link-button" onClick={() => onChange({ type: 'month', month: thisMonth() })}>
        Back to months</button>
    </> : <>
      <button type="button" className="secondary-button exp-step" aria-label="Previous month"
        onClick={() => onChange({ type: 'month', month: shiftMonth(period.month, -1) })}>‹</button>
      <strong aria-live="polite">{monthLabel(period.month)}</strong>
      <button type="button" className="secondary-button exp-step" aria-label="Next month"
        onClick={() => onChange({ type: 'month', month: shiftMonth(period.month, 1) })}>›</button>
      <button type="button" className="tx-link-button" onClick={() => onChange({ type: 'range', ...monthRange(period.month) })}>
        Custom range</button>
    </>}
  </div>;
}

export const periodRange = (period) => (period.type === 'range' ? { from: period.from, to: period.to } : monthRange(period.month));

// A card that opens the matching list, or a plain figure when it mixes kinds.
function Card({ label, value, detail, tone, onClick }) {
  const body = <>
    <span className="exp-card-label">{label}</span>
    <strong className="exp-card-value">{value}</strong>
    {detail && <span className="exp-card-detail">{detail}</span>}
  </>;
  const className = `exp-card${tone ? ` exp-card-${tone}` : ''}${onClick ? '' : ' exp-card-static'}`;
  return onClick ? <button type="button" className={className} onClick={onClick}>{body}</button>
    : <div className={className}>{body}</div>;
}

function MiniList({ items, empty, onOpen }) {
  if (!items.length) return <p className="exp-help">{empty}</p>;
  return <ul className="exp-mini-list">
    {items.map((item) => <li key={`${item.type || 't'}-${item.id}`}>
      <button type="button" className="exp-mini-row" disabled={item.type === 'subscription'}
        onClick={() => onOpen(item)}>
        <span>{item.categoryIcon || (item.type === 'subscription' ? '↻' : item.kind === 'income' ? '＋' : '•')}</span>
        <span className="exp-mini-title">{item.title}
          <small>{[formatDate(item.date), item.type === 'subscription' ? 'Subscription renewal' : item.category,
            item.overdue && 'Overdue', item.paidBy].filter(Boolean).join(' · ')}</small></span>
        <strong className={item.kind ? `exp-amount-${item.kind}` : ''}>
          {item.amount ? `${KINDS[item.kind]?.sign || ''}${formatMoney(item.amount, item.currency)}` : '—'}</strong>
      </button>
    </li>)}
  </ul>;
}

export default function ExpenseDashboard({ view, period, onPeriodChange, refreshKey, onOpenList, onOpenTransaction, onAdd }) {
  const [currency, setCurrency] = useState('');
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const range = periodRange(period);

  useEffect(() => {
    let current = true;
    setError('');
    fetchSummary({ ...range, view, currency }).then((summary) => { if (current) setData(summary); })
      .catch((loadError) => { if (current) setError(`Could not load the overview. ${loadError.message}`); });
    return () => { current = false; };
    // range is derived from period; listing its parts keeps the effect stable.
  }, [range.from, range.to, view, currency, refreshKey, attempt]); // eslint-disable-line react-hooks/exhaustive-deps

  const money = (value) => formatMoney(value, data?.currency);
  const periodFilters = { from: range.from, to: range.to, currency: data?.currency };
  if (error) return <div className="error-message" role="alert"><span>{error}</span>
    <button type="button" className="retry-button" onClick={() => setAttempt((value) => value + 1)}>Retry</button></div>;
  if (!data) return <div className="exp-skeleton" role="status" aria-label="Loading overview">
    {Array.from({ length: 4 }, (_, index) => <span key={index} />)}</div>;
  const nothing = !data.currencies.length;
  if (nothing) return <EmptyState icon={EXPENSES_ICON} color={EXPENSES_COLOR} title="No transactions yet"
    action={<button type="button" className="primary-button" onClick={() => onAdd('expense')}>Add your first expense</button>}>
    {view === 'personal' ? 'Your personal earnings, savings and expenses will be summarized here.'
      : 'Record earnings, savings and expenses to see where the money goes each month.'}
  </EmptyState>;

  const { cards } = data;
  const others = Object.entries(data.otherCurrencies);
  const net = Number(cards.net);
  return <div className="exp-dashboard">
    <div className="exp-dashboard-bar">
      <PeriodPicker period={period} onChange={onPeriodChange} />
      {data.currencies.length > 1 && <label className="exp-currency">Currency
        <select value={data.currency} onChange={(event) => setCurrency(event.target.value)}>
          {data.currencies.map((code) => <option key={code} value={code}>{code || 'No currency'}</option>)}
        </select></label>}
    </div>
    {others.length > 0 && <p className="exp-help">Showing {data.currency || 'amounts without a currency'} only.
      {' '}{others.map(([code, count]) => `${count} in ${code || 'no currency'}`).join(', ')} not included; amounts are never converted.</p>}

    <div className="exp-cards" aria-label="Summary">
      <Card label="Total earnings" value={money(cards.income)} tone="income" onClick={() => onOpenList({ ...periodFilters, kind: 'income' })} />
      <Card label="Total expenses" value={money(cards.expenses)} tone="expense" onClick={() => onOpenList({ ...periodFilters, kind: 'expense' })} />
      <Card label="Saved" value={money(cards.savings)} tone="saving"
        detail={cards.savingsRate !== null ? `${cards.savingsRate}% of earnings` : 'No earnings recorded'}
        onClick={() => onOpenList({ ...periodFilters, kind: 'saving' })} />
      <Card label="Left over" value={money(cards.net)} tone={net < 0 ? 'negative' : undefined}
        detail="Earnings minus expenses and savings" />
    </div>

    <div className="exp-grid">
      <section className="tx-panel exp-wide" aria-label="Earnings, savings and expenses">
        <IncomeExpenseChart data={data.monthly} formatValue={money} />
      </section>
      <section className="tx-panel" aria-label="Spending by category">
        {data.byCategory.length ? <RankBars title="Spending by category" valueLabel="spent"
          items={data.byCategory.map((row) => ({ ...row, label: `${row.icon ? `${row.icon} ` : ''}${row.name}`,
            value: Number(row.amount), detail: `${row.count} ${row.count === 1 ? 'expense' : 'expenses'}` }))}
          formatValue={money} onSelect={(row) => onOpenList({ ...periodFilters, kind: 'expense', categoryId: row.categoryId || '' })} />
          : <p className="exp-help">No expenses in this period.</p>}
      </section>
      <section className="tx-panel" aria-labelledby="exp-recent">
        <h3 id="exp-recent">Recent</h3>
        <MiniList items={data.recent} empty="Nothing recorded in this period." onOpen={(item) => onOpenTransaction(item.id)} />
      </section>
      {data.upcoming.length > 0 && <section className="tx-panel exp-wide" aria-labelledby="exp-upcoming">
        <h3 id="exp-upcoming">Coming up</h3>
        <MiniList items={data.upcoming} onOpen={(item) => onOpenTransaction(item.id)} />
      </section>}
    </div>
  </div>;
}
