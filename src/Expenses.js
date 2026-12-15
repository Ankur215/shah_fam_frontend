// FinTrack (the Expenses module): the family's money. An overview (of everything the account can see), then one
// tab each for earnings, savings and expenses (each with its own filters and
// three views), and category management for administrators. Savings are money
// set aside and are never counted as spending. Transactions are private to whoever adds
// them unless they belong to the family or to chosen members, or are shared.
// Gifts and Charity (their own logs, with their own access) appear as more tabs
// here; App passes them in as extraTabs. A standalone module (see modules.js).
import { Fragment, useCallback, useEffect, useState } from 'react';
import CategoryManager from './CategoryManager';
import ExpenseDashboard, { PeriodPicker } from './ExpenseDashboard';
import ShareDialog from './Sharing';
import TransactionDetail from './TransactionDetail';
import TransactionForm from './TransactionForm';
import TransactionList from './TransactionList';
import UndoToast from './UndoToast';
import { API_URL, apiJson } from './api';
import { TabIcon } from './icons';
import usePersistentState from './persistentState';
import {
  EXPENSES_COLOR, EXPENSES_ICON, KINDS, KIND_ORDER, deleteTransaction, duplicateTransaction, fetchCategories,
  fetchTransactions, flattenCategories, thisMonth,
} from './expensesApi';
import './Expenses.css';
import useConfirm from './useConfirm';

export { EXPENSES_COLOR, EXPENSES_ICON };

const TABS = [
  { id: 'overview', label: 'Overview', glyph: '◔', color: 'yellow' },
  { id: 'income', label: 'Earnings', glyph: '＋', color: 'blue', kind: 'income' },
  { id: 'saving', label: 'Savings', glyph: '◎', color: 'green', kind: 'saving' },
  { id: 'expense', label: 'Expenses', glyph: '−', color: 'orange', kind: 'expense' },
  { id: 'categories', label: 'Categories', glyph: '▦', color: 'slate', adminOnly: true },
];
const NO_FILTERS = { income: {}, saving: {}, expense: {} };
const VIEWS = ['list', 'calendar', 'category'];

// extraTabs: [{ id, label, glyph, color, content }], shown after the expense
// tabs; activeExtra is the one open (or null), and onExtraTab(id | null) asks
// App to open one or go back to the expense tabs. canUseExpenses is false for
// an account with only Gifts or Charity access: just those tabs show.
export default function Expenses({
  canEdit = true, searchRequest, createRequest = null, canUseExpenses = true, extraTabs = [], activeExtra = null, onExtraTab = () => {},
}) {
  const [confirm, confirmDialog] = useConfirm();
  // Always opens on the overview; a search from Search everything can open a list tab.
  const [tab, setTab] = useState('overview');
  const [listView, setListView] = usePersistentState('expenses.listView', 'list', (value) => VIEWS.includes(value));
  const [period, setPeriod] = useState({ type: 'month', month: thisMonth() });
  const [filtersByKind, setFiltersByKind] = useState(NO_FILTERS);
  const [sort, setSort] = useState('newest');
  const [categories, setCategories] = useState({ expense: [], income: [], canManage: false });
  const [members, setMembers] = useState([]);
  const [setupError, setSetupError] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);
  const [form, setForm] = useState(null);
  const [detailId, setDetailId] = useState(null);
  const [sharing, setSharing] = useState(null);
  const [toast, setToast] = useState(null);
  const refresh = () => setRefreshKey((value) => value + 1);
  const notify = (message, onUndo) => setToast({ message, onUndo, key: Date.now() });

  const loadCategories = useCallback(() => fetchCategories().then(setCategories), []);
  useEffect(() => {
    if (!canUseExpenses) return;
    Promise.all([loadCategories(), apiJson(`${API_URL}/api/expenses/family-members`).then(setMembers)])
      .catch((error) => setSetupError(`Some details could not be loaded. ${error.message}`));
  }, [loadCategories, canUseExpenses]);

  // A search from "Search everything" opens the tab of the first match.
  // Only a new search request should open a list; openList and the access
  // flags are read as they are at that moment.
  useEffect(() => {
    if (!searchRequest || !canUseExpenses) return;
    const query = searchRequest.query;
    // Without the first match, the search still opens on the Expenses tab.
    fetchTransactions({ q: query, per_page: 1 }).then((page) => page.transactions[0]?.kind).catch(() => null)
      .then((kind) => openList({ kind: KINDS[kind] ? kind : 'expense', q: query }));
  }, [searchRequest]); // eslint-disable-line react-hooks/exhaustive-deps

  // Quick Add: open the new-expense form, as the "+ Expense" button does.
  useEffect(() => {
    if (createRequest && canUseExpenses && canEdit) setForm({ kind: 'expense' });
  }, [createRequest, canUseExpenses, canEdit]);

  const categoryById = flattenCategories(categories);
  const tabs = canUseExpenses ? TABS.filter((item) => !item.adminOnly || categories.canManage) : [];
  const shownTab = tabs.some((item) => item.id === tab) ? tab : 'overview';
  const listKind = tabs.find((item) => item.id === shownTab)?.kind;

  // Opens a kind's tab with these filters (from the overview's cards and charts).
  function openList({ kind = 'expense', ...nextFilters }) {
    setFiltersByKind((previous) => ({ ...previous, [kind]: nextFilters }));
    setListView('list');
    openTab(kind);
  }

  function openTab(id) {
    setTab(id);
    if (activeExtra) onExtraTab(null);
  }

  async function remove(item) {
    if (!(await confirm({ title: `Delete “${item.title}”?`, message: 'This cannot be undone.', confirmLabel: 'Delete' }))) return;
    try {
      await deleteTransaction(item.id);
      setDetailId(null);
      refresh();
      notify(`Deleted “${item.title}”.`);
    } catch (error) {
      notify(`Could not delete. ${error.message}`);
    }
  }

  async function duplicate(item) {
    try {
      const copy = await duplicateTransaction(item.id);
      setDetailId(null);
      refresh();
      setForm(copy);
      notify(`Copied “${item.title}” with today’s date. Adjust it if needed.`);
    } catch (error) {
      notify(`Could not duplicate. ${error.message}`);
    }
  }

  // Adds a repeating entry again for this month, on its usual day; Undo removes the copy.
  async function repeatEntry(item) {
    try {
      const copy = await duplicateTransaction(item.id, item.date);
      refresh();
      notify(`Added “${item.title}” for this month.`, async () => {
        try {
          await deleteTransaction(copy.id);
          refresh();
          notify(`Removed “${item.title}”.`);
        } catch (error) {
          notify(`Could not undo. ${error.message}`);
        }
      });
    } catch (error) {
      notify(`Could not add “${item.title}”. ${error.message}`);
    }
  }

  // The overview offers all three; each list tab has its own add button.
  const quickActions = canEdit && <div className="exp-quick-actions" role="group" aria-label="Quick actions">
    {['expense', ...KIND_ORDER.filter((kind) => kind !== 'expense')].map((kind, index) =>
      <button key={kind} type="button" className={index === 0 ? 'primary-button' : 'secondary-button'}
        onClick={() => setForm({ kind })}>+ {KINDS[kind].label}</button>)}
  </div>;

  // With the Expenses list available, Gifts and Charity are sub-tabs of it;
  // an account with only Gifts or Charity access gets them as main tabs.
  const nestExtras = extraTabs.length > 0 && tabs.some((item) => item.id === 'expense');
  const inExpenseGroup = Boolean(activeExtra) || shownTab === 'expense';
  const renderExtraTab = (item) => <button type="button" key={item.id} className={activeExtra === item.id ? 'active' : ''}
    aria-pressed={activeExtra === item.id} onClick={() => onExtraTab(item.id)}>
    <TabIcon glyph={item.glyph} color={item.color} />{item.label}</button>;

  return <section className="page-content expenses-page" aria-labelledby="expenses-heading">
    <h1 id="expenses-heading" className="visually-hidden">FinTrack</h1>
    <nav className="section-tabs" aria-label="FinTrack sections">
      {tabs.map((item) => {
        // With Gifts and Charity nested, the Expenses tab stays open on any of its three.
        const isOpen = item.id === 'expense' && nestExtras ? inExpenseGroup : !activeExtra && shownTab === item.id;
        return <button type="button" key={item.id} className={isOpen ? 'active' : ''}
          aria-pressed={isOpen} onClick={() => openTab(item.id)}>
          <TabIcon glyph={item.glyph} color={item.color} />{item.label}</button>;
      })}
      {!nestExtras && extraTabs.map(renderExtraTab)}
    </nav>
    {/* Gifts and Charity are kinds of spending, so they sit under Expenses. */}
    {nestExtras && inExpenseGroup && <nav className="section-tabs section-subtabs exp-subtabs" aria-label="Expense types">
      <button type="button" className={activeExtra ? '' : 'active'} aria-pressed={!activeExtra} onClick={() => openTab('expense')}>
        <TabIcon glyph="−" color="orange" />Expenses</button>
      {extraTabs.map(renderExtraTab)}
    </nav>}

    {!activeExtra && canUseExpenses && <>
    {/* One period for the overview and the three lists, so their totals agree.
        On a list tab the add buttons sit beside its search; Categories has none. */}
    {(shownTab === 'overview' || listKind) && <div className="exp-header">
      <PeriodPicker period={period} onChange={setPeriod} />
      {shownTab === 'overview' && quickActions}
    </div>}
    {!canEdit && <p className="readonly-note">Expenses are read-only.</p>}
    {setupError && <p className="error-message" role="alert">{setupError}</p>}

    {shownTab === 'overview' && <ExpenseDashboard view="family" period={period} refreshKey={refreshKey}
      onOpenList={openList} onOpenGiving={onExtraTab} onOpenTransaction={setDetailId} onAdd={(kind) => setForm({ kind })}
      onRepeat={canEdit ? repeatEntry : undefined}
      onSetBudgets={categories.canManage ? () => openTab('categories') : undefined}
      hasBudgets={(categories.expense || []).some((category) => category.budget && category.isActive)} />}
    {/* Keys are prefixed: the list and the add form share a parent, and both
        would otherwise be keyed by the kind (e.g. 'income'), leaving a stale copy. */}
    {listKind && <TransactionList key={`list-${listKind}`} kind={listKind} filters={filtersByKind[listKind]}
      onFiltersChange={(next) => setFiltersByKind((previous) => ({ ...previous, [listKind]: next }))} sort={sort} onSortChange={setSort}
      period={period} onPeriodChange={setPeriod}
      view={listView} onViewChange={setListView} categories={categories} categoryById={categoryById} members={members}
      refreshKey={refreshKey} onOpen={setDetailId} onEdit={setForm} onDelete={remove} onShare={setSharing}
      canAdd={canEdit} onAdd={(kind) => setForm({ kind })} />}
    {shownTab === 'categories' && <CategoryManager categories={categories} notify={notify}
      onChanged={() => loadCategories().then(refresh)} />}
    </>}
    {/* Gifts and Charity stay mounted (each hides itself) so they keep their place. */}
    {extraTabs.map((item) => <Fragment key={`extra-${item.id}`}>{item.content}</Fragment>)}

    {form && <TransactionForm key={`form-${form.id || form.kind}`} initial={form} categories={categories} members={members}
      onClose={() => setForm(null)} onSaved={(saved, { receiptError } = {}) => {
        refresh();
        setForm(null);
        // The receipt can be attached again from the transaction's details.
        if (receiptError) setDetailId(saved.id);
        notify(receiptError || `Saved “${saved.title}”.`);
      }} />}
    {detailId && !form && <TransactionDetail id={detailId} onClose={() => setDetailId(null)} onChanged={refresh}
      onEdit={setForm} onDuplicate={duplicate} onDelete={remove} onShare={setSharing} />}
    {sharing && <ShareDialog module="expense" itemType="item" item={sharing}
      title={`Share ${sharing.title}`} onClose={() => setSharing(null)}
      privateText="Only you can see this." notice="Only you can delete or share this transaction." />}
    {toast && <UndoToast key={toast.key} message={toast.message} onUndo={toast.onUndo} onDismiss={() => setToast(null)} />}
    {confirmDialog}
  </section>;
}
