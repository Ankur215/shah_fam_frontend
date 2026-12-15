// The FinTrack overview: four summary cards for a month or a custom range, in
// one currency, the monthly chart, top spending categories, budgets, repeating
// entries still to add this month, recent entries, and unpaid bills or renewals when there are any. Each card and ranked row opens the
// matching transactions. Gifts given and charity count as spending (the server
// adds them); their rows open the Gifts and Charity tabs. The period is chosen
// above FinTrack's tabs (PeriodPicker), so the lists show the same dates.
import { useEffect, useState } from 'react';
import EmptyState from './EmptyState';
import { IncomeExpenseChart } from './ExpenseCharts';
import { RankBars } from './Charts';
import { formatDate } from './dates';
import { formatMoney } from './money';
import { BadgeGlyph } from './icons';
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
      <button type="button" className="link-button" onClick={() => onChange({ type: 'month', month: thisMonth() })}>
        Back to months</button>
    </> : <>
      <button type="button" className="secondary-button exp-step" aria-label="Previous month"
        onClick={() => onChange({ type: 'month', month: shiftMonth(period.month, -1) })}>‹</button>
      <strong aria-live="polite">{monthLabel(period.month)}</strong>
      <button type="button" className="secondary-button exp-step" aria-label="Next month"
        onClick={() => onChange({ type: 'month', month: shiftMonth(period.month, 1) })}>›</button>
      <button type="button" className="link-button" onClick={() => onChange({ type: 'range', ...monthRange(period.month) })}>
        Custom range</button>
    </>}
  </div>;
}

// How a card's figure moved since the period before: "↑ 12% vs Feb". For
// spending, up is shown as bad; for earnings and savings, as good.
export function compareWith(current, previous, label, upIsGood) {
  const now = Number(current);
  const before = Number(previous);
  if (!(before > 0)) return null;
  const percent = Math.round(((now - before) / before) * 100);
  if (percent === 0) return { text: `Same as ${label}`, tone: 'flat', title: `Same as ${label}` };
  const up = percent > 0;
  return { text: `${up ? '↑' : '↓'} ${Math.abs(percent)}% vs ${label}`, tone: up === upIsGood ? 'good' : 'bad',
    title: `${up ? 'Up' : 'Down'} ${Math.abs(percent)}% compared with ${label}` };
}

export const periodRange = (period) => (period.type === 'range' ? { from: period.from, to: period.to } : monthRange(period.month));

// A summary card in the Gifts and Charity style (icon badge, small label,
// serif figure): it opens the matching list, or is a plain figure when it mixes kinds.
function Card({ label, value, detail, change, glyph, color, tone, onClick }) {
  const body = <>
    <span className={`fin-summary-icon icon-badge icon-badge-${color}`} aria-hidden="true"><BadgeGlyph glyph={glyph} /></span>
    <span className="exp-card-text">
      <span className="summary-label exp-card-label">{label}</span>
      <strong className={`exp-card-value${tone ? ` exp-card-${tone}` : ''}`}>{value}</strong>
      {detail && <small className="exp-card-detail">{detail}</small>}
      {change && <small className={`exp-card-change exp-change-${change.tone}`} title={change.title}>{change.text}</small>}
    </span>
  </>;
  const className = `exp-card${onClick ? '' : ' exp-card-static'}`;
  return onClick ? <button type="button" className={className} onClick={onClick}>{body}</button>
    : <div className={className}>{body}</div>;
}

// Each budgeted category: spent against its limit for the period, red when over.
function BudgetList({ rows, money, onOpen }) {
  return <ul className="exp-budget-list">
    {rows.map((row) => {
      const spent = Number(row.spent);
      const limit = Number(row.limit);
      const share = limit > 0 ? Math.min(100, Math.round((spent / limit) * 100)) : 100;
      return <li key={row.categoryId}>
        <button type="button" className={`exp-budget-row${row.over ? ' exp-budget-over' : ''}`} onClick={() => onOpen(row)}>
          <span className="exp-budget-top">
            <span className="exp-budget-name">{row.icon ? `${row.icon} ` : ''}{row.name}</span>
            <span><strong>{money(row.spent)}</strong> of {money(row.limit)}</span>
          </span>
          <span className="exp-budget-bar" aria-hidden="true"><i style={{ width: `${share}%` }} /></span>
          <small>{row.over ? `${money(spent - limit)} over budget` : `${money(limit - spent)} left`}</small>
        </button>
      </li>;
    })}
  </ul>;
}

// Repeating entries from earlier months not yet added this month.
function RepeatList({ items, onAdd, busyId }) {
  return <ul className="exp-mini-list exp-repeat-list">
    {items.map((item) => <li key={item.id} className="exp-repeat-row">
      <span aria-hidden="true">↻</span>
      <span className="exp-mini-title">{item.title}
        <small>{KINDS[item.kind]?.label} · last added {formatDate(item.lastDate)}</small></span>
      <strong className={`exp-amount-${item.kind}`}>{KINDS[item.kind]?.sign}{formatMoney(item.amount, item.currency)}</strong>
      <button type="button" className="secondary-button exp-repeat-add" disabled={busyId === item.id}
        aria-label={`Add ${item.title} for this month`} onClick={() => onAdd(item)}>Add</button>
    </li>)}
  </ul>;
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

export default function ExpenseDashboard({
  view, period, refreshKey, onOpenList, onOpenGiving, onOpenTransaction, onAdd, onRepeat, onSetBudgets, hasBudgets = false,
}) {
  const [repeating, setRepeating] = useState(null);
  const [currency, setCurrency] = useState('');
  const [summary, setSummary] = useState(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const range = periodRange(period);

  useEffect(() => {
    let current = true;
    setError('');
    fetchSummary({ ...range, view, currency }).then((nextSummary) => { if (current) setSummary(nextSummary); })
      .catch((loadError) => { if (current) setError(`Could not load the overview. ${loadError.message}`); });
    return () => { current = false; };
    // range is derived from period; listing its parts keeps the effect stable.
  }, [range.from, range.to, view, currency, refreshKey, attempt]); // eslint-disable-line react-hooks/exhaustive-deps

  const money = (value) => formatMoney(value, summary?.currency);
  // The lists already show the chosen period; only the currency carries over.
  const periodFilters = { currency: summary?.currency };
  if (error) return <div className="error-message" role="alert"><span>{error}</span>
    <button type="button" className="retry-button" onClick={() => setAttempt((value) => value + 1)}>Retry</button></div>;
  if (!summary) return <div className="exp-skeleton" role="status" aria-label="Loading overview">
    {Array.from({ length: 4 }, (_, index) => <span key={index} />)}</div>;
  const nothing = !summary.currencies.length;
  if (nothing) return <EmptyState icon={EXPENSES_ICON} color={EXPENSES_COLOR} title="No transactions yet"
    action={<button type="button" className="primary-button" onClick={() => onAdd('expense')}>Add your first expense</button>}>
    {view === 'personal' ? 'Your personal earnings, savings and expenses will be summarized here.'
      : 'Record earnings, savings and expenses to see where the money goes each month.'}
  </EmptyState>;

  const { cards } = summary;
  const others = Object.entries(summary.otherCurrencies);
  const net = Number(cards.net);
  const budgets = summary.budgets || [];
  const repeat = summary.repeat || [];
  const previous = summary.previous;
  const before = period.type === 'month' ? monthLabel(shiftMonth(period.month, -1), 'short') : 'the period before';
  const change = (key, upIsGood) => previous && compareWith(cards[key], previous[key], before, upIsGood);
  return <div className="exp-dashboard">
    {summary.currencies.length > 1 && <div className="exp-dashboard-bar">
      <label className="exp-currency">Currency
        <select value={summary.currency} onChange={(event) => setCurrency(event.target.value)}>
          {summary.currencies.map((code) => <option key={code} value={code}>{code || 'No currency'}</option>)}
        </select></label>
    </div>}
    {others.length > 0 && <p className="exp-help">Showing {summary.currency || 'amounts without a currency'} only.
      {' '}{others.map(([code, count]) => `${count} in ${code || 'no currency'}`).join(', ')} not included; amounts are never converted.</p>}

    <div className="exp-cards" role="group" aria-label="Summary">
      <Card label="Total earnings" value={money(cards.income)} glyph="＋" color="blue" change={change('income', true)}
        onClick={() => onOpenList({ ...periodFilters, kind: 'income' })} />
      <Card label="Total expenses" value={money(cards.expenses)} glyph="−" color="orange" change={change('expenses', false)}
        detail={Number(cards.giving) > 0 ? `Includes ${money(cards.giving)} gifts & charity` : undefined}
        onClick={() => onOpenList({ ...periodFilters, kind: 'expense' })} />
      <Card label="Saved" value={money(cards.savings)} glyph="◎" color="green" change={change('savings', true)}
        detail={cards.savingsRate !== null ? `${cards.savingsRate}% of earnings` : 'No earnings recorded'}
        onClick={() => onOpenList({ ...periodFilters, kind: 'saving' })} />
      <Card label="Left over" value={money(cards.net)} glyph="=" color={net < 0 ? 'red' : 'slate'}
        tone={net < 0 ? 'negative' : undefined} detail="Earnings minus expenses and savings" />
    </div>

    <div className="exp-grid">
      <section className="card-panel exp-wide" aria-label="Earnings, savings and expenses">
        <IncomeExpenseChart data={summary.monthly} formatValue={money} />
      </section>
      <section className="card-panel" aria-label="Spending by category">
        {summary.byCategory.length ? <RankBars title="Spending by category" valueLabel="spent"
          items={summary.byCategory.map((row) => ({ ...row, label: `${row.icon ? `${row.icon} ` : ''}${row.name}`,
            value: Number(row.amount), detail: `${row.count} ${row.source === 'gifts' ? (row.count === 1 ? 'gift' : 'gifts')
              : row.source === 'charity' ? (row.count === 1 ? 'donation' : 'donations')
                : row.count === 1 ? 'expense' : 'expenses'}` }))}
          formatValue={money} onSelect={(row) => (row.source ? onOpenGiving(row.source)
            : onOpenList({ ...periodFilters, kind: 'expense', categoryId: row.categoryId || '' }))} />
          : <p className="exp-help">No expenses in this period.</p>}
      </section>
      {budgets.length > 0 ? <section className="card-panel" aria-labelledby="exp-budgets">
        <h3 id="exp-budgets">Budgets</h3>
        <BudgetList rows={budgets} money={money}
          onOpen={(row) => onOpenList({ ...periodFilters, kind: 'expense', categoryId: row.categoryId })} />
      </section> : onSetBudgets && <section className="card-panel exp-budget-hint" aria-labelledby="exp-budgets">
        <h3 id="exp-budgets">Budgets</h3>
        <p className="exp-help">{hasBudgets
          ? `No budgets in ${summary.currency || 'this currency'}. Each budget counts spending in the currency it is set in.`
          : 'Give a category a monthly budget to see how much of it is left here.'}</p>
        <button type="button" className="secondary-button" onClick={onSetBudgets}>Set budgets in Categories</button>
      </section>}
      {repeat.length > 0 && onRepeat && <section className="card-panel" aria-labelledby="exp-repeat">
        <h3 id="exp-repeat">Repeat this month</h3>
        <p className="exp-help">Repeating entries you have not added yet this month.</p>
        <RepeatList items={repeat} busyId={repeating} onAdd={async (item) => {
          setRepeating(item.id);
          try { await onRepeat(item); } finally { setRepeating(null); }
        }} />
      </section>}
      <section className="card-panel" aria-labelledby="exp-recent">
        <h3 id="exp-recent">Recent</h3>
        <MiniList items={summary.recent} empty="Nothing recorded in this period." onOpen={(item) => onOpenTransaction(item.id)} />
      </section>
      {summary.upcoming.length > 0 && <section className="card-panel exp-wide" aria-labelledby="exp-upcoming">
        <h3 id="exp-upcoming">Coming up</h3>
        <MiniList items={summary.upcoming} onOpen={(item) => onOpenTransaction(item.id)} />
      </section>}
    </div>
  </div>;
}
