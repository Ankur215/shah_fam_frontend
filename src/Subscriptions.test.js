import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import Subscriptions, { monthlyAmounts, nextRenewal } from './Subscriptions';
import { localDateString } from './dates';
import { answerConfirmation } from './confirmTestHelpers';

const response = (data, status = 200) => ({
  ok: status < 400, status, text: async () => JSON.stringify(data),
});

const inDays = (days) => {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return localDateString(date);
};

const NETFLIX = { id: 1, name: 'Netflix', category: 'Streaming', plan: 'Premium', amount: '649.00', currency: 'INR',
  billingCycle: 'monthly', renewalDate: inDays(3), login: 'family@example.com', website: 'https://netflix.com',
  notes: null, isOwner: true, access: 'edit' };
const CLOUD = { id: 2, name: 'Cloud storage', category: 'Cloud storage', plan: null, amount: '1200.00', currency: 'INR',
  billingCycle: 'yearly', renewalDate: null, login: null, website: null, notes: null, isOwner: true, access: 'edit' };
const SHARED = { id: 3, name: 'Music', category: 'Music', plan: 'Family', amount: '', currency: '',
  billingCycle: 'monthly', renewalDate: inDays(40), login: 'kiran@example.com', website: null, notes: null,
  isOwner: false, access: 'view' };

afterEach(() => jest.restoreAllMocks());

test('rolls a past renewal date forward to the next one', () => {
  expect(nextRenewal('2026-01-31', 'monthly', '2026-03-05')).toBe('2026-03-31');
  expect(nextRenewal('2026-01-31', 'monthly', '2026-02-10')).toBe('2026-02-28');
  expect(nextRenewal('2024-06-15', 'yearly', '2026-12-06')).toBe('2027-06-15');
  expect(nextRenewal('2026-10-01', 'quarterly', '2026-12-06')).toBe('2027-01-01');
  expect(nextRenewal('2026-12-01', 'weekly', '2026-12-06')).toBe('2026-12-08');
  expect(nextRenewal('2026-12-20', 'monthly', '2026-12-06')).toBe('2026-12-20');
  expect(nextRenewal(null, 'monthly', '2026-12-06')).toBeNull();
});

test('works out what each subscription costs per month', () => {
  expect(monthlyAmounts([CLOUD, NETFLIX, SHARED])).toEqual([
    { currency: 'INR', amount: 100 }, { currency: 'INR', amount: 649 },
  ]);
});

test('lists subscriptions by next renewal with cost, login and a monthly total, and limits shared ones', async () => {
  global.fetch = jest.fn(() => Promise.resolve(response([CLOUD, SHARED, NETFLIX])));
  render(<Subscriptions />);
  const list = screen.getByRole('region', { name: 'Subscriptions' });
  await within(list).findByText('Netflix');
  expect(within(list).getAllByRole('article').map((row) => row.querySelector('strong').textContent))
    .toEqual(['Netflix', 'Music', 'Cloud storage']);

  const netflix = within(list).getByText('Netflix').closest('article');
  expect(netflix).toHaveTextContent('Streaming · Premium');
  expect(netflix).toHaveTextContent('Sign in as family@example.com');
  expect(netflix).toHaveTextContent('/ month');
  expect(netflix).toHaveTextContent('Renews in 3 days');
  expect(within(netflix).getByRole('link', { name: 'Open Netflix website' })).toHaveAttribute('href', 'https://netflix.com');
  expect(screen.getByText(/3 subscriptions · about .*749.* a month/)).toBeInTheDocument();

  const shared = within(list).getByText('Music').closest('article');
  expect(shared).toHaveTextContent('Shared with you');
  expect(within(shared).queryByRole('button', { name: /Edit|Delete|Share/ })).toBeNull();

  fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'kiran@' } });
  expect(within(list).getByText('Music')).toBeInTheDocument();
  expect(within(list).queryByText('Netflix')).toBeNull();
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'nothing' } });
  expect(screen.getByText('No subscriptions found')).toBeInTheDocument();
});

test('adds, edits, shares and deletes subscriptions', async () => {
  global.fetch = jest.fn((url, options = {}) => {
    if (options.method === 'POST') return Promise.resolve(response({ id: 10, ...JSON.parse(options.body), isOwner: true, access: 'edit' }, 201));
    if (options.method === 'PUT') return Promise.resolve(response({ ...NETFLIX, ...JSON.parse(options.body) }));
    if (options.method === 'DELETE') return Promise.resolve(response({ id: 2 }));
    return Promise.resolve(response([NETFLIX, CLOUD]));
  });
  render(<Subscriptions />);
  const list = screen.getByRole('region', { name: 'Subscriptions' });
  await within(list).findByText('Netflix');

  fireEvent.click(screen.getByRole('button', { name: 'Add subscription' }));
  let dialog = screen.getByRole('dialog', { name: 'Add subscription' });
  fireEvent.change(within(dialog).getByLabelText('Name'), { target: { value: 'Spotify' } });
  fireEvent.change(within(dialog).getByLabelText(/^Cost/), { target: { value: '9.99' } });
  fireEvent.change(within(dialog).getByLabelText('Currency code'), { target: { value: 'usd' } });
  fireEvent.change(within(dialog).getByLabelText('Billed'), { target: { value: 'yearly' } });
  fireEvent.change(within(dialog).getByLabelText(/^Login/), { target: { value: 'me@example.com' } });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Save subscription' }));
  expect(await within(list).findByText('Spotify')).toBeInTheDocument();
  const post = global.fetch.mock.calls.find(([, options]) => options?.method === 'POST');
  expect(JSON.parse(post[1].body)).toEqual({
    name: 'Spotify', category: '', plan: '', amount: '9.99', currency: 'USD', billingCycle: 'yearly',
    renewalDate: '', login: 'me@example.com', website: '', notes: '',
  });

  fireEvent.click(screen.getByRole('button', { name: 'Edit Netflix' }));
  dialog = screen.getByRole('dialog', { name: 'Edit subscription' });
  expect(within(dialog).getByLabelText(/^Login/)).toHaveValue('family@example.com');
  fireEvent.change(within(dialog).getByLabelText('Name'), { target: { value: 'Netflix Family' } });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Save subscription' }));
  expect(await within(list).findByText('Netflix Family')).toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: 'Delete Cloud storage' }));
  await answerConfirmation('Delete "Cloud storage"?', 'Delete');
  await waitFor(() => expect(within(list).queryByText('Cloud storage')).toBeNull());
  expect(global.fetch).toHaveBeenCalledWith('/api/subscriptions/2', { method: 'DELETE' });

  fireEvent.click(screen.getByRole('button', { name: 'Share Netflix Family' }));
  expect(await screen.findByRole('dialog', { name: 'Share Netflix Family' })).toBeInTheDocument();
});
