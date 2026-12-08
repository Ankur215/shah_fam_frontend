import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import Expenses, { categoryTotals } from './Expenses';
import { localDateString } from './dates';

const response = (data, status = 200) => ({
  ok: status < 400, status, text: async () => JSON.stringify(data),
});

const TODAY = localDateString();
const THIS_MONTH = TODAY.slice(0, 7);
const GROCERIES = { id: 1, title: 'Weekly shop', amount: '80.00', currency: 'USD', date: TODAY, category: 'Groceries',
  paymentMethod: 'Card', notes: null, isOwner: true, access: 'edit' };
const DINNER = { id: 2, title: 'Dinner out', amount: '45.50', currency: 'USD', date: TODAY, category: 'Dining out',
  paymentMethod: null, notes: 'Birthday', isOwner: true, access: 'edit' };
const SHARED = { id: 3, title: 'Electricity', amount: '120.00', currency: 'USD', date: TODAY, category: 'Utilities',
  paymentMethod: 'Bank transfer', notes: null, isOwner: false, access: 'view' };
const OLD = { id: 4, title: 'School fees', amount: '300.00', currency: 'USD', date: '2020-01-15', category: 'Education',
  paymentMethod: null, notes: null, isOwner: true, access: 'edit' };

afterEach(() => jest.restoreAllMocks());

test('totals expenses per category, largest first', () => {
  expect(categoryTotals([GROCERIES, DINNER, { ...GROCERIES, id: 9, amount: '20' }, { ...DINNER, id: 8, category: null }])
    .map((row) => [row.category, row.count])).toEqual([['Groceries', 2], ['Dining out', 1], ['Uncategorized', 1]]);
});

test('shows this month with a total and category breakdown, filters by month and search, and limits shared ones', async () => {
  global.fetch = jest.fn(() => Promise.resolve(response([GROCERIES, DINNER, SHARED, OLD])));
  render(<Expenses />);
  const list = screen.getByRole('region', { name: 'Expense list' });
  await within(list).findByText('Weekly shop');
  expect(within(list).queryByText('School fees')).toBeNull();
  const summary = screen.getByLabelText('Expense summary');
  expect(summary).toHaveTextContent('$245.50');
  expect(summary).toHaveTextContent('3 expenses');
  expect(within(summary).getByRole('list', { name: 'By category' }).textContent).toMatch(/^Utilities.*Groceries.*Dining out/);

  const shared = within(list).getByText('Electricity').closest('article');
  expect(shared).toHaveTextContent('Utilities · Bank transfer · Shared with you');
  expect(within(shared).queryByRole('button', { name: /Edit|Delete|Share/ })).toBeNull();

  fireEvent.change(screen.getByLabelText('Period'), { target: { value: '2020-01' } });
  expect(within(list).getByText('School fees')).toBeInTheDocument();
  expect(within(list).queryByText('Groceries')).toBeNull();
  fireEvent.change(screen.getByLabelText('Period'), { target: { value: 'all' } });
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'birthday' } });
  expect(within(list).getAllByRole('article')).toHaveLength(1);
  expect(within(list).getByText('Dinner out')).toBeInTheDocument();
});

test('adds, edits, shares and deletes expenses', async () => {
  global.fetch = jest.fn((url, options = {}) => {
    if (options.method === 'POST') return Promise.resolve(response({ id: 10, ...JSON.parse(options.body), isOwner: true, access: 'edit' }, 201));
    if (options.method === 'PUT') return Promise.resolve(response({ ...GROCERIES, ...JSON.parse(options.body) }));
    if (options.method === 'DELETE') return Promise.resolve(response({ id: 2 }));
    return Promise.resolve(response([GROCERIES, DINNER]));
  });
  jest.spyOn(window, 'confirm').mockReturnValue(true);
  render(<Expenses />);
  const list = screen.getByRole('region', { name: 'Expense list' });
  await within(list).findByText('Weekly shop');

  fireEvent.click(screen.getByRole('button', { name: 'Add expense' }));
  let dialog = screen.getByRole('dialog', { name: 'Add expense' });
  expect(within(dialog).getByLabelText('Date')).toHaveValue(TODAY);
  fireEvent.change(within(dialog).getByLabelText('What'), { target: { value: 'Bus pass' } });
  fireEvent.submit(within(dialog).getByRole('button', { name: 'Save expense' }).closest('form'));
  expect(within(dialog).getByRole('alert')).toHaveTextContent('Enter an amount greater than zero.');
  fireEvent.change(within(dialog).getByLabelText('Amount'), { target: { value: '30' } });
  fireEvent.change(within(dialog).getByLabelText('Currency code'), { target: { value: 'usd' } });
  fireEvent.change(within(dialog).getByLabelText(/^Category/), { target: { value: 'Transport' } });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Save expense' }));
  expect(await within(list).findByText('Bus pass')).toBeInTheDocument();
  const post = global.fetch.mock.calls.find(([, options]) => options?.method === 'POST');
  expect(JSON.parse(post[1].body)).toEqual({
    title: 'Bus pass', amount: '30', currency: 'USD', date: TODAY, category: 'Transport', paymentMethod: '', notes: '',
  });
  expect(screen.getByLabelText('Period')).toHaveValue(THIS_MONTH);

  fireEvent.click(screen.getByRole('button', { name: 'Edit Weekly shop' }));
  dialog = screen.getByRole('dialog', { name: 'Edit expense' });
  expect(within(dialog).getByLabelText('Amount')).toHaveValue(80);
  fireEvent.change(within(dialog).getByLabelText('What'), { target: { value: 'Big grocery run' } });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Save expense' }));
  expect(await within(list).findByText('Big grocery run')).toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: 'Delete Dinner out' }));
  await waitFor(() => expect(within(list).queryByText('Dinner out')).toBeNull());
  expect(global.fetch).toHaveBeenCalledWith('/api/expenses/2', { method: 'DELETE' });

  fireEvent.click(screen.getByRole('button', { name: 'Share Big grocery run' }));
  expect(await screen.findByRole('dialog', { name: 'Share Big grocery run' })).toBeInTheDocument();
});
