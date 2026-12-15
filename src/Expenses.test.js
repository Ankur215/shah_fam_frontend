import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import Expenses from './Expenses';
import { flattenCategories, monthLabel, monthRange, queryString, shiftMonth, thisMonth } from './expensesApi';
import { answerConfirmation } from './confirmTestHelpers';

const response = (data, status = 200) => ({ ok: status < 400, status, text: async () => JSON.stringify(data) });

const CATEGORIES = {
  canManage: true,
  expense: [
    { id: 1, name: 'Food & Dining', icon: '🍽', kind: 'expense', parentId: null, isActive: true, transactionCount: 2,
      subcategories: [{ id: 2, name: 'Groceries', kind: 'expense', parentId: 1, isActive: true, transactionCount: 1 }] },
    { id: 3, name: 'Shopping', icon: '🛍', kind: 'expense', parentId: null, isActive: true, transactionCount: 0, subcategories: [] },
  ],
  income: [{ id: 9, name: 'Salary', icon: '💼', kind: 'income', parentId: null, isActive: true, transactionCount: 1, subcategories: [] }],
  saving: [{ id: 20, name: 'Emergency Fund', icon: '☂', kind: 'saving', parentId: null, isActive: true, transactionCount: 1, subcategories: [] }],
};
const MEMBERS = [{ id: 50, firstName: 'Asha', lastName: 'Shah', isSelf: true }, { id: 51, firstName: 'Ravi', lastName: 'Shah', isSelf: false }];
const SHOP = {
  id: 1, kind: 'expense', title: 'Weekly shop', amount: '80.00', currency: 'USD', date: '2026-03-02', categoryId: 1,
  category: 'Food & Dining', categoryIcon: '🍽', subcategoryId: 2, subcategory: 'Groceries', paymentMethod: 'Cash',
  paidByMemberId: 50, paidBy: 'Asha Shah', scope: 'family', memberIds: [], members: [], merchant: 'Bazaar', description: null,
  tags: [], location: null, notes: null, status: 'pending', reimbursement: 'none', isRecurring: false, isFavorite: false,
  receipt: null, isOwner: true, access: 'edit',
};
const SALARY = { ...SHOP, id: 2, kind: 'income', title: 'Salary', amount: '4000.00', categoryId: 9, category: 'Salary',
  subcategoryId: null, subcategory: null, scope: 'personal', status: 'paid', merchant: 'Acme' };
const SHARED = { ...SHOP, id: 3, title: 'Electricity', scope: 'personal', isOwner: false, access: 'view', status: 'paid' };
const FUND = { ...SHOP, id: 4, kind: 'saving', title: 'Rainy day', amount: '500.00', categoryId: 20, category: 'Emergency Fund',
  subcategoryId: null, subcategory: null, scope: 'personal', status: 'paid', merchant: 'Savings account' };
const ALL = [SHOP, SALARY, SHARED, FUND];
const SUMMARY = {
  from: '2026-03-01', to: '2026-03-31', view: 'family', currency: 'USD', currencies: ['EUR', 'USD'], otherCurrencies: { EUR: 2 },
  cards: { income: '4000.00', expenses: '1850.00', savings: '500.00', net: '1650.00', savingsRate: 12.5 },
  monthly: Array.from({ length: 12 }, (_, index) => ({ month: shiftMonth('2026-03', index - 11), income: index === 11 ? '4000.00' : '0.00',
    expense: index === 11 ? '1850.00' : '0.00', saving: index === 11 ? '500.00' : '0.00' })),
  byCategory: [{ categoryId: 1, name: 'Food & Dining', icon: '🍽', amount: '300.00', count: 2 }],
  recent: [SHOP],
  upcoming: [{ type: 'subscription', id: 7, title: 'Streaming', date: '2026-03-20', amount: '15.00', currency: 'USD', overdue: false }],
};
const DETAIL = { ...SHOP, history: [
  { action: 'updated', changes: { Amount: ['70.00', '80.00'] }, by: 'Asha Shah', at: '2026-03-03T10:00:00' },
  { action: 'created', changes: {}, by: 'Asha Shah', at: '2026-03-02T10:00:00' }] };

function mockApi(overrides = {}) {
  const calls = [];
  global.fetch = jest.fn((url, options = {}) => {
    const method = options.method || 'GET';
    calls.push({ url, method, body: options.body ? JSON.parse(options.body) : undefined });
    for (const [pattern, handler] of Object.entries(overrides)) {
      if (`${method} ${url}`.startsWith(pattern)) return Promise.resolve(handler(url, options));
    }
    if (url.startsWith('/api/expense-categories')) return Promise.resolve(response(CATEGORIES));
    if (url.startsWith('/api/expenses/family-members')) return Promise.resolve(response(MEMBERS));
    if (url.startsWith('/api/expenses/summary')) return Promise.resolve(response(SUMMARY));
    if (/\/api\/expenses\/\d+$/.test(url) && method === 'GET') return Promise.resolve(response(DETAIL));
    if (url.startsWith('/api/expenses?') || url === '/api/expenses') {
      if (method === 'POST') return Promise.resolve(response({ ...SHOP, id: 99, ...JSON.parse(options.body) }, 201));
      // Like the server: only the requested kind.
      const kind = new URLSearchParams(url.split('?')[1]).get('kind');
      const transactions = ALL.filter((item) => !kind || item.kind === kind);
      const sum = (rows) => (rows.length ? { USD: rows.reduce((total, row) => total + Number(row.amount), 0).toFixed(2) } : {});
      return Promise.resolve(response({ transactions, total: transactions.length, page: 1, perPage: 50,
        totals: Object.fromEntries(['expense', 'income', 'saving'].map((name) => [name, sum(transactions.filter((row) => row.kind === name))])),
        largest: transactions.length ? { USD: Math.max(...transactions.map((row) => Number(row.amount))).toFixed(2) } : {},
        categories: [{ kind: 'expense', categoryId: 1, name: 'Food & Dining', icon: '🍽', currency: 'USD', amount: '160.00', count: 2 }] }));
    }
    return Promise.resolve(response({}));
  });
  return calls;
}

// Expenses always opens on the overview; this switches to a list tab.
const TAB_LABELS = { income: 'Earnings', saving: 'Savings', expense: 'Expenses' };
const openTab = (name) => fireEvent.click(within(screen.getByRole('navigation', { name: 'FinTrack sections' }))
  .getByRole('button', { name: TAB_LABELS[name] }));
const listCalls = (calls) => calls.filter((call) => call.method === 'GET' && call.url.startsWith('/api/expenses?'));

beforeEach(() => window.localStorage.clear());
afterEach(() => jest.restoreAllMocks());

test('helpers build queries, month ranges and a category index', () => {
  expect(queryString({ kind: 'expense', q: '', page: 2, favorite: false })).toBe('?kind=expense&page=2');
  expect(monthRange('2024-02')).toEqual({ from: '2024-02-01', to: '2024-02-29' });
  expect(shiftMonth('2026-01', -1)).toBe('2025-12');
  expect(shiftMonth('2026-12', 1)).toBe('2027-01');
  const index = flattenCategories(CATEGORIES);
  expect(index.get(2).parent.name).toBe('Food & Dining');
  expect(index.get(9).name).toBe('Salary');
  expect(index.get(20).name).toBe('Emergency Fund');
});

test('overview shows the summary cards and opens filtered transactions from a card', async () => {
  const calls = mockApi();
  render(<Expenses />);
  const summary = await screen.findByLabelText('Summary');
  // The overview offers all three add buttons, expense first.
  expect(within(screen.getByRole('group', { name: 'Quick actions' })).getAllByRole('button').map((button) => button.textContent))
    .toEqual(['+ Expense', '+ Earning', '+ Saving']);
  expect(within(summary).getByRole('button', { name: /Total earnings\s*\$4,000.00/ })).toBeInTheDocument();
  expect(within(summary).getByRole('button', { name: /Saved\s*\$500.00\s*12.5% of earnings/ })).toBeInTheDocument();
  // Left over mixes kinds, so it is a figure, not a link to one list.
  expect(summary).toHaveTextContent('Left over$1,650.00Earnings minus expenses and savings');
  expect(within(summary).queryByRole('button', { name: /Left over/ })).toBeNull();
  // Just the four figures that matter.
  expect(within(summary).getAllByText(/^(Total earnings|Total expenses|Saved|Left over)$/)).toHaveLength(4);
  expect(screen.getByRole('region', { name: 'Coming up' })).toHaveTextContent('Streaming');
  expect(screen.getByText(/2 in EUR not included; amounts are never converted/)).toBeInTheDocument();
  expect(screen.getByRole('img', { name: /Earnings, savings and expenses by month/ })).toBeInTheDocument();
  expect(calls.find((call) => call.url.startsWith('/api/expenses/summary')).url).toContain('view=family');

  // The overview covers everything this account can see; there is no Personal/Family switch.
  expect(screen.queryByRole('group', { name: 'Overview for' })).toBeNull();

  fireEvent.click(within(await screen.findByLabelText('Summary')).getByRole('button', { name: /Total expenses/ }));
  await screen.findByText('Weekly shop');
  expect(screen.getByRole('button', { name: 'Expenses', pressed: true })).toBeInTheDocument();
  const last = listCalls(calls).at(-1).url;
  expect(last).toContain('kind=expense');
  expect(last).toContain('currency=USD');
  expect(screen.getByRole('list', { name: 'Active filters' })).toHaveTextContent('Currency: USD');

  fireEvent.click(screen.getByRole('button', { name: 'Overview' }));
  fireEvent.click(within(await screen.findByLabelText('Summary')).getByRole('button', { name: /Saved/ }));
  await screen.findByText('Rainy day');
  expect(screen.getByRole('button', { name: 'Savings', pressed: true })).toBeInTheDocument();
  expect(listCalls(calls).at(-1).url).toContain('kind=saving');
});

test('earnings, savings and expenses each have their own tab and list', async () => {
  const calls = mockApi();
  render(<Expenses />);
  openTab('income');
  const salary = (await screen.findByText('Salary', { selector: 'button' })).closest('article');
  expect(salary).toHaveTextContent('+$4,000.00');
  // The same summary cards as Gifts and Charity.
  const earned = screen.getByRole('group', { name: 'Earnings summary' });
  expect(earned).toHaveTextContent('EARNINGS1');
  expect(earned).toHaveTextContent('EARNED$4,000.00');
  expect(earned).toHaveTextContent('LARGEST$4,000.00');
  expect(screen.queryByText('Weekly shop')).toBeNull();
  // A list tab adds only its own kind, from its toolbar.
  expect(screen.getByRole('button', { name: 'Add earning' })).toHaveClass('primary-button');
  expect(screen.queryByRole('button', { name: 'Add saving' })).toBeNull();
  expect(screen.queryByRole('group', { name: 'Quick actions' })).toBeNull();
  // One list: one search, one set of records.
  expect(screen.getAllByRole('searchbox')).toHaveLength(1);
  expect(screen.getAllByRole('list', { name: 'Earnings' })).toHaveLength(1);

  fireEvent.click(screen.getByRole('button', { name: 'Savings' }));
  const fund = (await screen.findByText('Rainy day')).closest('article');
  expect(fund).toHaveTextContent('Emergency Fund');
  expect(screen.getByRole('group', { name: 'Savings summary' })).toHaveTextContent('SAVED$500.00');
  expect(screen.queryByText('Salary', { selector: 'button' })).toBeNull();
  expect(listCalls(calls).at(-1).url).toContain('kind=saving');
  // Savings are never reimbursed, so that filter is not offered.
  expect(screen.queryByLabelText('Reimbursement')).toBeNull();
  expect(screen.getByRole('button', { name: 'Add saving' })).toHaveClass('primary-button');
  expect(screen.queryByRole('button', { name: 'Add earning' })).toBeNull();
});

test('lists transactions with totals and limits actions on view-only ones', async () => {
  mockApi();
  render(<Expenses />);
  openTab('expense');
  const row = (await screen.findByText('Weekly shop')).closest('article');
  expect(row).toHaveTextContent('Food & Dining › Groceries');
  expect(row).toHaveTextContent('Pending');
  expect(within(row).getByRole('button', { name: 'Edit Weekly shop' })).toBeInTheDocument();
  expect(screen.getByRole('group', { name: 'Expenses summary' })).toHaveTextContent('SPENT$160.00');
  expect(screen.getByText('2 expenses')).toBeVisible();
  expect(screen.queryByText('Salary', { selector: 'button' })).toBeNull();
  const shared = screen.getByText('Electricity').closest('article');
  expect(shared).toHaveTextContent('Shared with you');
  expect(within(shared).queryByRole('button', { name: /Share|Edit|Delete|favorites/ })).toBeNull();
  // The list stays short: favorite and duplicate live in the details.
  expect(within(row).queryByRole('button', { name: /Duplicate|favorites/ })).toBeNull();
  // Like Gifts and Charity: who can see it, and a share button for its owner.
  expect(row).toHaveTextContent('Family visibility');
  fireEvent.click(within(row).getByRole('button', { name: 'Share Weekly shop' }));
  expect(await screen.findByRole('dialog', { name: 'Share Weekly shop' })).toBeInTheDocument();
});

test('filters, search and sorting are sent to the server and can be cleared', async () => {
  const calls = mockApi();
  render(<Expenses />);
  openTab('expense');
  await screen.findByText('Weekly shop');
  expect(screen.queryByLabelText('Type')).toBeNull();
  fireEvent.change(screen.getByLabelText('Category'), { target: { value: '1' } });
  await waitFor(() => expect(listCalls(calls).at(-1).url).toContain('categoryId=1'));
  fireEvent.change(screen.getByLabelText('Sort'), { target: { value: 'amount_desc' } });
  await waitFor(() => expect(listCalls(calls).at(-1).url).toContain('sort=amount_desc'));
  fireEvent.change(screen.getByLabelText('Status'), { target: { value: 'pending' } });
  await waitFor(() => expect(listCalls(calls).at(-1).url).toContain('status=pending'));
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'bazaar' } });
  await waitFor(() => expect(listCalls(calls).at(-1).url).toContain('q=bazaar'));

  // Each tab keeps its own filters.
  fireEvent.click(screen.getByRole('button', { name: 'Earnings' }));
  await waitFor(() => expect(listCalls(calls).at(-1).url).toMatch(/^\/api\/expenses\?from=\d{4}-\d{2}-01&to=\d{4}-\d{2}-\d{2}&kind=income&sort=amount_desc&per_page=50&page=1$/));
  expect(screen.getByRole('searchbox')).toHaveValue('');
  fireEvent.click(screen.getByRole('button', { name: 'Expenses' }));
  await waitFor(() => expect(screen.getByRole('searchbox')).toHaveValue('bazaar'));

  fireEvent.click(screen.getByRole('button', { name: 'Remove Category filter' }));
  await waitFor(() => expect(listCalls(calls).at(-1).url).not.toContain('categoryId='));
  fireEvent.click(screen.getByRole('button', { name: 'Clear all' }));
  await waitFor(() => expect(listCalls(calls).at(-1).url).not.toContain('status'));
  expect(listCalls(calls).at(-1).url).toContain('kind=expense');
  expect(screen.getByRole('searchbox')).toHaveValue('');
});

test('loads more transactions a page at a time', async () => {
  const calls = mockApi({
    'GET /api/expenses?': (url) => response({
      transactions: url.includes('page=2') ? [SHARED] : [SHOP], total: 2, page: url.includes('page=2') ? 2 : 1, perPage: 50,
      totals: { expense: {}, income: {}, saving: {} } }),
  });
  render(<Expenses />);
  openTab('expense');
  await screen.findByText('Weekly shop');
  fireEvent.click(screen.getByRole('button', { name: 'Show more (1 left)' }));
  expect(await screen.findByText('Electricity')).toBeInTheDocument();
  expect(screen.getByText('Weekly shop')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /Show more/ })).toBeNull();
  expect(listCalls(calls).at(-1).url).toContain('page=2');
});

test('calendar and category views', async () => {
  const calls = mockApi();
  render(<Expenses />);
  openTab('expense');
  await screen.findByText('Weekly shop');
  fireEvent.click(screen.getByRole('button', { name: 'By category' }));
  await waitFor(() => expect(listCalls(calls).at(-1).url).toContain('groups=category'));
  const groups = await screen.findByRole('region', { name: 'Expenses by category' });
  fireEvent.click(within(groups).getByRole('button', { name: /Food & Dining/ }));
  await waitFor(() => expect(listCalls(calls).at(-1).url).toContain('categoryId=1'));

  fireEvent.click(screen.getByRole('button', { name: 'Calendar' }));
  await waitFor(() => expect(listCalls(calls).at(-1).url).toContain('per_page=200'));
  const grid = await screen.findByRole('grid');
  expect(within(grid).getAllByRole('gridcell').length).toBeGreaterThanOrEqual(28);
});

test('adds an expense in a few steps, with the signed-in member as payer', async () => {
  const calls = mockApi();
  render(<Expenses />);
  await screen.findByLabelText('Summary');
  fireEvent.click(screen.getByRole('button', { name: '+ Expense' }));
  const dialog = await screen.findByRole('dialog', { name: 'Add expense' });
  await waitFor(() => expect(within(dialog).getByLabelText('Paid by')).toHaveValue('50'));
  fireEvent.change(within(dialog).getByLabelText('Amount'), { target: { value: '12.5' } });
  fireEvent.change(within(dialog).getByLabelText('What for'), { target: { value: 'Coffee' } });
  fireEvent.change(within(dialog).getByLabelText('Category'), { target: { value: '1' } });
  fireEvent.change(within(dialog).getByLabelText(/Subcategory/), { target: { value: '2' } });
  fireEvent.click(within(dialog).getByLabelText('Whole family'));
  fireEvent.click(within(dialog).getByRole('button', { name: 'Save expense' }));
  await screen.findByText('Saved “Coffee”.');
  const post = calls.find((call) => call.method === 'POST');
  expect(post.body).toMatchObject({ kind: 'expense', title: 'Coffee', amount: '12.5', categoryId: 1, subcategoryId: 2,
    paidByMemberId: 50, scope: 'family', status: 'paid', reimbursement: 'none' });
  // Fields the form does not show are left out, so an edit never clears them.
  expect(post.body).not.toHaveProperty('tags');
  expect(post.body).not.toHaveProperty('location');
  expect(screen.queryByRole('dialog')).toBeNull();
});

test('earnings use earning categories, and selected members must be chosen', async () => {
  const calls = mockApi();
  render(<Expenses />);
  await screen.findByLabelText('Summary');
  fireEvent.click(screen.getByRole('button', { name: '+ Earning' }));
  const dialog = await screen.findByRole('dialog', { name: 'Add earning' });
  expect(within(dialog).getByLabelText('Category')).toHaveTextContent('Salary');
  expect(within(dialog).getByLabelText('Category')).not.toHaveTextContent('Shopping');
  fireEvent.change(within(dialog).getByLabelText('Amount'), { target: { value: '100' } });
  fireEvent.change(within(dialog).getByLabelText('What it was'), { target: { value: 'Refund' } });
  fireEvent.click(within(dialog).getByLabelText('Selected members'));
  fireEvent.click(within(dialog).getByRole('button', { name: 'Save earning' }));
  expect(await within(dialog).findByRole('alert')).toHaveTextContent('Choose the family members it belongs to.');
  fireEvent.change(within(dialog).getByLabelText('Add a member'), { target: { value: '51' } });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Save earning' }));
  await waitFor(() => expect(calls.find((call) => call.method === 'POST')?.body)
    .toMatchObject({ kind: 'income', scope: 'members', memberIds: [51], status: 'paid' }));
});

test('adds a saving with savings categories, which can be planned ahead', async () => {
  const calls = mockApi();
  render(<Expenses />);
  openTab('saving');
  await screen.findByText('Rainy day');
  fireEvent.click(screen.getByRole('button', { name: 'Add saving' }));
  const dialog = await screen.findByRole('dialog', { name: 'Add saving' });
  const category = within(dialog).getByLabelText('Category');
  expect(category).toHaveTextContent('Emergency Fund');
  expect(category).not.toHaveTextContent('Salary');
  expect(within(dialog).getByLabelText('Saved by')).toBeInTheDocument();
  expect(within(dialog).queryByLabelText('Reimbursement')).toBeNull();
  fireEvent.change(within(dialog).getByLabelText('Amount'), { target: { value: '250' } });
  fireEvent.change(within(dialog).getByLabelText('What for'), { target: { value: 'Top-up' } });
  fireEvent.change(category, { target: { value: '20' } });
  fireEvent.change(within(dialog).getByLabelText('Status'), { target: { value: 'pending' } });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Save saving' }));
  await screen.findByText('Saved “Top-up”.');
  expect(calls.find((call) => call.method === 'POST').body).toMatchObject({ kind: 'saving', title: 'Top-up', categoryId: 20,
    status: 'pending', reimbursement: 'none' });
});

test('details show history and run quick actions, duplicate and delete', async () => {
  const calls = mockApi({
    'PATCH /api/expenses/1': () => response({ ...SHOP, status: 'paid' }),
    'POST /api/expenses/1/duplicate': () => response({ ...SHOP, id: 5, status: 'paid' }, 201),
    'DELETE /api/expenses/1': () => response({ id: 1 }),
  });
  render(<Expenses />);
  openTab('expense');
  fireEvent.click(await screen.findByRole('button', { name: 'Weekly shop' }));
  const dialog = await screen.findByRole('dialog', { name: 'Weekly shop' });
  const history = await within(dialog).findByRole('region', { name: 'History' });
  expect(history).toHaveTextContent('Changed by Asha Shah');
  expect(history).toHaveTextContent('Amount: 70.00 → 80.00');
  expect(within(dialog).getByRole('region', { name: 'Receipt' })).toHaveTextContent('No receipt attached.');

  fireEvent.click(within(dialog).getByRole('button', { name: 'Mark as paid' }));
  await waitFor(() => expect(calls.find((call) => call.method === 'PATCH').body).toEqual({ status: 'paid' }));
  await waitFor(() => expect(within(dialog).getByRole('button', { name: 'Mark as reimbursed' })).toBeEnabled());
  fireEvent.click(within(dialog).getByRole('button', { name: 'Mark as reimbursed' }));
  await waitFor(() => expect(calls.filter((call) => call.method === 'PATCH').at(-1).body).toEqual({ reimbursement: 'reimbursed' }));

  await waitFor(() => expect(within(dialog).getByRole('button', { name: 'Duplicate' })).toBeEnabled());
  fireEvent.click(within(dialog).getByRole('button', { name: 'Duplicate' }));
  expect(await screen.findByRole('dialog', { name: 'Edit expense' })).toBeInTheDocument();
  expect(screen.getByText(/Copied “Weekly shop” with today’s date/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

  fireEvent.click(screen.getByRole('button', { name: 'Delete Weekly shop' }));
  await answerConfirmation('Delete “Weekly shop”?', 'Delete');
  await screen.findByText('Deleted “Weekly shop”.');
  expect(calls.some((call) => call.method === 'DELETE' && call.url === '/api/expenses/1')).toBe(true);
});

test('shows a receipt preview and removes it after confirming', async () => {
  const withReceipt = { ...DETAIL, receipt: { id: 4, name: 'Receipt', mimeType: 'image/png', size: 2048 } };
  const calls = mockApi({
    'GET /api/expenses/1': () => response(withReceipt),
    'DELETE /api/expenses/1/receipt': () => response({ ...SHOP, receipt: null }),
  });
  render(<Expenses />);
  openTab('expense');
  fireEvent.click(await screen.findByRole('button', { name: 'Weekly shop' }));
  const receipt = await screen.findByRole('region', { name: 'Receipt' });
  await within(receipt).findByRole('img', { name: 'Receipt for Weekly shop' });
  expect(within(receipt).getByRole('link', { name: 'Download' })).toHaveAttribute('href', '/api/expenses/1/receipt?download=1');
  fireEvent.click(within(receipt).getByRole('button', { name: 'Remove' }));
  await answerConfirmation('Remove this receipt?', 'Cancel');
  expect(calls.some((call) => call.method === 'DELETE')).toBe(false);
  // The question closed alone: the transaction stays open behind it.
  expect(screen.getByRole('dialog', { name: 'Weekly shop' })).toBeInTheDocument();
  fireEvent.click(within(receipt).getByRole('button', { name: 'Remove' }));
  await answerConfirmation('Remove this receipt?', 'Remove');
  await waitFor(() => expect(calls.some((call) => call.method === 'DELETE' && call.url.endsWith('/receipt'))).toBe(true));
});

test('administrators manage categories; deleting a used one asks where its transactions go', async () => {
  const calls = mockApi({
    'DELETE /api/expense-categories/1': () => response({ id: 1, moved: 2 }),
    'PUT /api/expense-categories/order': () => response({ ids: [3, 1] }),
  });
  render(<Expenses />);
  fireEvent.click(await screen.findByRole('button', { name: 'Categories' }));
  expect(screen.queryByRole('group', { name: 'Quick actions' })).toBeNull();
  const manager = await screen.findByRole('region', { name: 'Categories' });
  expect(manager).toHaveTextContent('Food & Dining · 2 transactions');
  fireEvent.click(within(manager).getByRole('button', { name: 'Savings' }));
  expect(manager).toHaveTextContent('Emergency Fund');
  fireEvent.click(within(manager).getByRole('button', { name: 'Expenses' }));
  fireEvent.click(within(manager).getByRole('button', { name: 'Move Shopping up' }));
  await waitFor(() => expect(calls.find((call) => call.method === 'PUT').body).toEqual({ ids: [3, 1] }));

  await waitFor(() => expect(within(manager).getAllByRole('button', { name: 'Delete' })[0]).toBeEnabled());
  fireEvent.click(within(manager).getAllByRole('button', { name: 'Delete' })[0]);
  const dialog = await screen.findByRole('dialog', { name: 'Delete Food & Dining' });
  expect(dialog).toHaveTextContent('2 transactions use this category.');
  const target = within(dialog).getByLabelText('Move to');
  expect(within(target).queryByRole('option', { name: 'Food & Dining › Groceries' })).toBeNull();
  fireEvent.change(target, { target: { value: '3' } });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Move and delete' }));
  await screen.findByText('Deleted “Food & Dining”.');
  expect(calls.some((call) => call.method === 'DELETE' && call.url === '/api/expense-categories/1?reassignTo=3')).toBe(true);
});

test('people who are not administrators do not see category management', async () => {
  mockApi({ 'GET /api/expense-categories': () => response({ ...CATEGORIES, canManage: false }) });
  render(<Expenses />);
  await screen.findByLabelText('Summary');
  await waitFor(() => expect(global.fetch).toHaveBeenCalledWith('/api/expense-categories'));
  expect(screen.queryByRole('button', { name: 'Categories' })).toBeNull();
});

test('a search from Search everything opens matching transactions in their tab', async () => {
  const calls = mockApi();
  render(<Expenses searchRequest={{ query: 'bazaar', section: 'expenses' }} />);
  await screen.findByText('Weekly shop');
  expect(listCalls(calls).at(-1).url).toContain('q=bazaar');
  expect(screen.getByRole('searchbox')).toHaveValue('bazaar');
  expect(screen.getByRole('button', { name: 'Expenses', pressed: true })).toBeInTheDocument();
});

test('a search whose first match is an earning opens the Earnings tab', async () => {
  const calls = mockApi({ 'GET /api/expenses?q=acme&per_page=1': () => response({ transactions: [SALARY], total: 1 }) });
  render(<Expenses searchRequest={{ query: 'acme', section: 'expenses' }} />);
  expect(await screen.findByRole('button', { name: 'Earnings', pressed: true })).toBeInTheDocument();
  await waitFor(() => expect(listCalls(calls).at(-1).url).toContain('kind=income'));
  expect(listCalls(calls).at(-1).url).toContain('q=acme');
});

test('always opens on the overview, even after a list tab was used', async () => {
  mockApi();
  const { unmount } = render(<Expenses />);
  openTab('income');
  expect(await screen.findByText('Salary', { selector: 'button' })).toBeVisible();
  unmount();
  render(<Expenses />);
  expect(within(screen.getByRole('navigation', { name: 'FinTrack sections' })).getByRole('button', { name: 'Overview' }))
    .toHaveAttribute('aria-pressed', 'true');
});

test('the overview and the lists share one period; a search looks across all dates', async () => {
  const calls = mockApi();
  render(<Expenses />);
  await screen.findByLabelText('Summary');
  fireEvent.click(screen.getByRole('button', { name: 'Previous month' }));
  const month = shiftMonth(thisMonth(), -1);
  const { from, to } = monthRange(month);
  await waitFor(() => expect(calls.at(-1).url).toContain(`from=${from}`));
  openTab('expense');
  // The same period above the list, and in its request.
  expect(screen.getByText(monthLabel(month))).toBeVisible();
  await waitFor(() => expect(listCalls(calls).at(-1).url).toContain(`from=${from}&to=${to}`));
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'shop' } });
  await waitFor(() => expect(listCalls(calls).at(-1).url).toContain('q=shop'));
  expect(listCalls(calls).at(-1).url).not.toContain('from=');
  expect(screen.getByRole('group', { name: 'Expenses summary' })).toHaveTextContent('ALL DATES');
});

test('gifts and charity count as spending on the overview, and their rows open their tabs', async () => {
  mockApi({
    'GET /api/expenses/summary': () => response({ ...SUMMARY,
      cards: { ...SUMMARY.cards, expenses: '2150.00', giving: '300.00' },
      byCategory: [...SUMMARY.byCategory, { categoryId: null, source: 'gifts', name: 'Gifts', icon: '🎁', amount: '100.00', count: 1 }] }),
  });
  const onExtraTab = jest.fn();
  render(<Expenses onExtraTab={onExtraTab} />);
  const summary = await screen.findByLabelText('Summary');
  expect(within(summary).getByRole('button', { name: /Total expenses/ })).toHaveTextContent('Includes $300.00 gifts & charity');
  fireEvent.click(screen.getByRole('button', { name: /Gifts/ }));
  expect(onExtraTab).toHaveBeenCalledWith('gifts');
});

test('shows an empty state with a way to start', async () => {
  mockApi({ 'GET /api/expenses/summary': () => response({ ...SUMMARY, currencies: [], otherCurrencies: {} }) });
  render(<Expenses />);
  expect(await screen.findByText('No transactions yet')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Add your first expense' }));
  expect(await screen.findByRole('dialog', { name: 'Add expense' })).toBeInTheDocument();
});

test('saving a new earning from its tab keeps a single list', async () => {
  const calls = mockApi();
  render(<Expenses />);
  openTab('income');
  await screen.findByText('Salary', { selector: 'button' });
  fireEvent.click(screen.getByRole('button', { name: 'Add earning' }));
  const dialog = await screen.findByRole('dialog', { name: 'Add earning' });
  fireEvent.change(within(dialog).getByLabelText('Amount'), { target: { value: '100' } });
  fireEvent.change(within(dialog).getByLabelText('What it was'), { target: { value: 'Refund' } });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Save earning' }));
  await waitFor(() => expect(calls.some((call) => call.method === 'POST')).toBe(true));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  await waitFor(() => expect(listCalls(calls).length).toBeGreaterThan(1));
  expect(screen.getAllByRole('list', { name: 'Earnings' })).toHaveLength(1);
  expect(screen.getAllByRole('searchbox')).toHaveLength(1);
});

test('the overview compares spending with each category budget', async () => {
  const calls = mockApi({ 'GET /api/expenses/summary': () => response({ ...SUMMARY, budgets: [
    { categoryId: 3, name: 'Shopping', icon: '🛍', monthly: '100.00', limit: '100.00', spent: '150.00', over: true },
    { categoryId: 1, name: 'Food & Dining', icon: '🍽', monthly: '500.00', limit: '500.00', spent: '420.00', over: false },
  ] }) });
  render(<Expenses />);
  const budgets = await screen.findByRole('region', { name: 'Budgets' });
  const rows = within(budgets).getAllByRole('button');
  expect(rows[0]).toHaveTextContent('🛍 Shopping$150.00 of $100.00$50.00 over budget');
  expect(rows[0]).toHaveClass('exp-budget-over');
  expect(rows[1]).toHaveTextContent('Food & Dining$420.00 of $500.00$80.00 left');
  fireEvent.click(rows[1]);
  await screen.findByText('Weekly shop');
  expect(listCalls(calls).at(-1).url).toContain('categoryId=1');
});

test('without budgets, administrators are pointed to Categories', async () => {
  mockApi();
  render(<Expenses />);
  const hint = await screen.findByRole('region', { name: 'Budgets' });
  fireEvent.click(within(hint).getByRole('button', { name: 'Set budgets in Categories' }));
  expect(await screen.findByRole('heading', { name: 'Categories' })).toBeInTheDocument();
});

test('repeating entries are added on their usual day, and can be undone', async () => {
  const calls = mockApi({
    'GET /api/expenses/summary': () => response({ ...SUMMARY, repeat: [
      { id: 5, kind: 'expense', title: 'Rent', amount: '1000.00', currency: 'USD', lastDate: '2026-02-01', date: '2026-03-01' }] }),
    'POST /api/expenses/5/duplicate': () => response({ ...SHOP, id: 77, title: 'Rent' }, 201),
    'DELETE /api/expenses/77': () => response({}),
  });
  render(<Expenses />);
  const repeat = await screen.findByRole('region', { name: 'Repeat this month' });
  expect(repeat).toHaveTextContent('Expense · last added');
  expect(repeat).toHaveTextContent('$1,000.00');
  fireEvent.click(within(repeat).getByRole('button', { name: 'Add Rent for this month' }));
  expect(await screen.findByText('Added “Rent” for this month.')).toBeInTheDocument();
  expect(calls.find((call) => call.method === 'POST' && call.url === '/api/expenses/5/duplicate').body)
    .toEqual({ date: '2026-03-01' });
  fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
  expect(await screen.findByText('Removed “Rent”.')).toBeInTheDocument();
  expect(calls.some((call) => call.method === 'DELETE' && call.url === '/api/expenses/77')).toBe(true);
});

test('summary cards compare with the month before', async () => {
  mockApi({ 'GET /api/expenses/summary': () => response({ ...SUMMARY,
    previous: { from: '2026-02-01', to: '2026-02-28', income: '4000.00', expenses: '1000.00', savings: '1000.00' } }) });
  render(<Expenses />);
  const summary = await screen.findByLabelText('Summary');
  const month = monthLabel(shiftMonth(thisMonth(), -1), 'short');
  expect(within(summary).getByRole('button', { name: /Total earnings/ })).toHaveTextContent(`Same as ${month}`);
  const spent = within(summary).getByText(`↑ 85% vs ${month}`);
  expect(spent).toHaveClass('exp-change-bad');
  expect(within(summary).getByText(`↓ 50% vs ${month}`)).toHaveClass('exp-change-bad');
});

test('the budget hint says when budgets exist only in another currency', async () => {
  const withBudget = { ...CATEGORIES, expense: [{ ...CATEGORIES.expense[0], budget: { amount: '500.00', currency: 'EUR' } },
    CATEGORIES.expense[1]] };
  mockApi({ 'GET /api/expense-categories': () => response(withBudget) });
  render(<Expenses />);
  const hint = await screen.findByRole('region', { name: 'Budgets' });
  await waitFor(() => expect(hint).toHaveTextContent('No budgets in USD.'));
});

test('a new expense category can be given a budget', async () => {
  const calls = mockApi({ 'POST /api/expense-categories': () => response({ id: 30 }, 201) });
  render(<Expenses />);
  fireEvent.click(await within(screen.getByRole('navigation', { name: 'FinTrack sections' })).findByRole('button', { name: 'Categories' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Add category' }));
  fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Pets' } });
  fireEvent.change(screen.getByLabelText(/Monthly budget/), { target: { value: '60' } });
  fireEvent.change(screen.getByLabelText('Currency code'), { target: { value: 'USD' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  await screen.findByText('Category added.');
  expect(calls.find((call) => call.method === 'POST' && call.url === '/api/expense-categories').body)
    .toEqual({ name: 'Pets', icon: '', kind: 'expense', parentId: null, budget: { amount: '60', currency: 'USD' } });
});

test('read-only accounts are not offered repeating entries', async () => {
  mockApi({ 'GET /api/expenses/summary': () => response({ ...SUMMARY, repeat: [
    { id: 5, kind: 'expense', title: 'Rent', amount: '1000.00', currency: 'USD', lastDate: '2026-02-01' }] }) });
  render(<Expenses canEdit={false} />);
  await screen.findByLabelText('Summary');
  expect(screen.queryByRole('region', { name: 'Repeat this month' })).toBeNull();
});

test('administrators set a monthly budget on a top-level expense category', async () => {
  const calls = mockApi({ 'PUT /api/expense-categories/1': () => response({ id: 1 }) });
  render(<Expenses />);
  fireEvent.click(await within(screen.getByRole('navigation', { name: 'FinTrack sections' })).findByRole('button', { name: 'Categories' }));
  await screen.findByRole('heading', { name: 'Categories' });
  fireEvent.click(screen.getAllByRole('button', { name: 'Edit' })[0]);
  fireEvent.change(screen.getByLabelText(/Monthly budget/), { target: { value: '500' } });
  fireEvent.change(screen.getByLabelText('Currency code'), { target: { value: 'usd' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  await screen.findByText('Category saved.');
  const put = calls.find((call) => call.method === 'PUT' && call.url === '/api/expense-categories/1');
  expect(put.body).toEqual({ name: 'Food & Dining', icon: '🍽', isActive: true, budget: { amount: '500', currency: 'USD' } });
  // Subcategories have no budget of their own.
  fireEvent.click(screen.getAllByRole('button', { name: 'Edit' })[1]);
  expect(screen.queryByLabelText(/Monthly budget/)).toBeNull();
});

test('Quick Add opens the add-expense form', async () => {
  mockApi();
  render(<Expenses createRequest={{ kind: 'expense', at: 1 }} />);
  expect(await screen.findByRole('dialog', { name: 'Add expense' })).toBeInTheDocument();
});

test('Quick Add does not open a form when expenses are read-only', async () => {
  mockApi();
  render(<Expenses canEdit={false} createRequest={{ kind: 'expense', at: 1 }} />);
  await screen.findByLabelText('Summary');
  expect(screen.queryByRole('dialog')).toBeNull();
});

test('an export that reaches the row limit says how much was left out', async () => {
  URL.createObjectURL = jest.fn(() => 'blob:export');
  URL.revokeObjectURL = jest.fn();
  const calls = mockApi({
    'GET /api/expenses?': () => response({
      transactions: Array.from({ length: 200 }, (_, index) => ({ ...SHOP, id: index + 1 })), total: 12000, page: 1, perPage: 200,
      totals: { expense: {}, income: {}, saving: {} } }),
  });
  render(<Expenses />);
  openTab('expense');
  await screen.findAllByText('Weekly shop');
  const before = listCalls(calls).length;
  fireEvent.click(screen.getByRole('button', { name: 'Export expenses as CSV' }));
  expect(await screen.findByText(/Exported the first 10,000 of 12,000 expenses\./)).toBeInTheDocument();
  expect(listCalls(calls).length - before).toBe(50);
  expect(URL.createObjectURL).toHaveBeenCalled();
});

test('an export of every match shows no limit notice', async () => {
  URL.createObjectURL = jest.fn(() => 'blob:export');
  URL.revokeObjectURL = jest.fn();
  mockApi();
  render(<Expenses />);
  openTab('expense');
  await screen.findByText('Weekly shop');
  fireEvent.click(screen.getByRole('button', { name: 'Export expenses as CSV' }));
  await waitFor(() => expect(URL.createObjectURL).toHaveBeenCalled());
  expect(screen.queryByText(/Exported the first/)).toBeNull();
});
