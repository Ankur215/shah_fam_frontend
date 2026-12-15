import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import ShareDialog, { wholeSectionShareApi, wholeSectionShares } from './Sharing';

const response = (data) => Promise.resolve({
  ok: true, status: 200, text: () => Promise.resolve(JSON.stringify(data)),
});

afterEach(() => jest.resetAllMocks());

test('shows available accounts and shares with multiple selected people', async () => {
  const people = [
    { id: 1, name: 'Rohan', email: 'rohan@example.com' },
    { id: 2, name: 'Mira', email: 'mira@example.com' },
  ];
  const shares = [];
  global.fetch = jest.fn(() => response(people));
  const api = {
    key: 'test',
    list: jest.fn(async () => [...shares]),
    grant: jest.fn(async (id, permission) => {
      const person = people.find((entry) => entry.id === id);
      shares.push({ id, user_id: id, name: person.name, email: person.email, permission });
    }),
    revoke: jest.fn(),
  };
  render(<ShareDialog api={api} title="Share milestone" onClose={() => {}} viewOnly />);
  const rohan = await screen.findByRole('checkbox', { name: /Rohan.*rohan@example.com/i });
  const mira = screen.getByRole('checkbox', { name: /Mira.*mira@example.com/i });
  expect(rohan).toBeVisible();
  expect(mira).toBeVisible();
  const add = screen.getByRole('button', { name: 'Add' });
  expect(add).toBeDisabled();
  fireEvent.click(rohan);
  fireEvent.click(mira);
  expect(screen.getByRole('button', { name: 'Add 2 people' })).toBeEnabled();
  fireEvent.click(rohan);
  expect(rohan).not.toBeChecked();
  fireEvent.click(rohan);
  fireEvent.click(screen.getByRole('button', { name: 'Add 2 people' }));
  await waitFor(() => expect(api.grant).toHaveBeenCalledTimes(2));
  expect(api.grant).toHaveBeenCalledWith(1, 'view');
  expect(api.grant).toHaveBeenCalledWith(2, 'view');
  expect(await screen.findByText('All available accounts already have access.')).toBeInTheDocument();
});

test('does not show an empty account list before sharing has loaded', async () => {
  let finish;
  const api = { key: 'test', list: () => new Promise((resolve) => { finish = resolve; }) };
  global.fetch = jest.fn(() => response([]));
  render(<ShareDialog api={api} title="Share milestone" onClose={() => {}} viewOnly />);
  expect(screen.getByRole('status')).toHaveTextContent('Loading sharing');
  expect(screen.queryByText('No other family accounts are available yet.')).not.toBeInTheDocument();
  await act(async () => finish([]));
  expect(await screen.findByText('No other family accounts are available yet.')).toBeInTheDocument();
});

test('reports loading errors without claiming there are no accounts', async () => {
  global.fetch = jest.fn(() => response([]));
  const api = { key: 'test', list: () => Promise.reject(new Error('Unavailable')) };
  render(<ShareDialog api={api} title="Share milestone" onClose={() => {}} viewOnly />);
  expect(await screen.findByRole('alert')).toHaveTextContent('Could not load sharing. Unavailable');
  expect(screen.queryByText('No other family accounts are available yet.')).not.toBeInTheDocument();
});

test('lists the people who see an item through its folder, list or section', async () => {
  const people = [{ id: 1, name: 'Rohan', email: 'rohan@example.com' }];
  global.fetch = jest.fn((url) => {
    if (url.includes('/api/shares/inherited')) {
      return response([{ user_id: 1, name: 'Rohan', permission: 'view', via: 'the “Smokies” folder' },
        { user_id: 2, name: 'Mira', permission: 'edit', via: 'your whole Travel & Experiences section' }]);
    }
    if (url.includes('/api/shares')) return response([]);
    return response(people);
  });
  render(<ShareDialog module="restaurant" itemType="item" item={{ id: 10 }} title="Share Diner" onClose={() => {}} />);
  const section = await screen.findByRole('region', { name: 'Also shared through' });
  expect(section).toHaveTextContent('Can view · through the “Smokies” folder');
  expect(section).toHaveTextContent('Can edit · through your whole Travel & Experiences section');
  expect(screen.getByText('Shared with 2 people')).toBeInTheDocument();
  expect(global.fetch.mock.calls.map(([url]) => url))
    .toContain('/api/shares/inherited?module=restaurant&item_type=item&item_id=10');
});

test('does not offer a share of their own to people who already see the whole section', async () => {
  const people = [
    { id: 1, name: 'Rohan', email: 'rohan@example.com' },
    { id: 2, name: 'Mira', email: 'mira@example.com' },
  ];
  let inherited = [{ user_id: 2, name: 'Mira', permission: 'view', via: 'your whole Gifts section', whole_section: true }];
  global.fetch = jest.fn((url) => {
    if (url.includes('/api/shares/inherited')) return response(inherited);
    if (url.includes('/api/shares')) return response([]);
    return response(people);
  });
  const { unmount } = render(<ShareDialog module="gift" itemType="item" item={{ id: 5 }} title="Share gift" onClose={() => {}} />);
  expect(await screen.findByRole('checkbox', { name: /Rohan/ })).toBeInTheDocument();
  expect(screen.queryByRole('checkbox', { name: /Mira/ })).toBeNull();
  expect(screen.getByRole('region', { name: 'Also shared through' })).toHaveTextContent('Mira');
  unmount();

  // A folder share still leaves the person on offer; once everyone sees the
  // whole section, the sheet says so.
  inherited = [
    { user_id: 1, name: 'Rohan', permission: 'view', via: 'the “Home” folder', whole_section: false },
    { user_id: 2, name: 'Mira', permission: 'view', via: 'your whole Gifts section', whole_section: true },
  ];
  const view = render(<ShareDialog module="gift" itemType="item" item={{ id: 5 }} title="Share gift" onClose={() => {}} />);
  expect(await screen.findByRole('checkbox', { name: /Rohan/ })).toBeInTheDocument();
  view.unmount();
  inherited = people.map((person) => ({ user_id: person.id, name: person.name, permission: 'edit',
    via: 'your whole Gifts section', whole_section: true }));
  render(<ShareDialog module="gift" itemType="item" item={{ id: 5 }} title="Share gift" onClose={() => {}} />);
  expect(await screen.findByText('Everyone else already sees all of these through your whole-section sharing.'))
    .toBeInTheDocument();
  expect(screen.queryByRole('checkbox')).toBeNull();
});

test('a person has the whole section once every tab they can open is shared', () => {
  const given = [
    { id: 1, section: 'expenses', userId: 3, name: 'Mira', permission: 'edit' },
    { id: 2, section: 'gifts', userId: 3, name: 'Mira', permission: 'view' },
    { id: 3, section: 'expenses', userId: 4, name: 'Ravi', permission: 'edit' },
    { id: 4, section: 'notes', userId: 4, name: 'Ravi', permission: 'edit' },
  ];
  // Mira can open Expenses and Gifts; Ravi all three, but has only Expenses.
  const tabsFor = (userId) => (userId === 3 ? ['expenses', 'gifts'] : ['expenses', 'gifts', 'charity']);
  expect(wholeSectionShares(given, ['expenses', 'gifts', 'charity'], tabsFor)).toEqual([
    { id: 'whole:3', user_id: 3, name: 'Mira', ids: [1, 2], permission: 'view' },
  ]);
  expect(wholeSectionShares(given, ['expenses', 'gifts', 'charity'], () => [])).toEqual([]);
});

test('sharing a whole section shares only the tabs each person can open, and stops all of them', async () => {
  global.fetch = jest.fn((url) => {
    if (url === '/api/workspace-members?section=expenses') return response([{ id: 3, name: 'Mira', email: 'mira@example.com' }]);
    if (url === '/api/workspace-members?section=gifts') return response([]);
    return response({ id: 1 });
  });
  const api = wholeSectionShareApi(['expenses', 'gifts']);
  expect(await api.people()).toEqual([{ id: 3, name: 'Mira', email: 'mira@example.com' }]);
  await api.grant(3, 'edit');
  const posts = global.fetch.mock.calls.filter(([, options]) => options?.method === 'POST');
  expect(posts.map(([, options]) => JSON.parse(options.body))).toEqual([{ section: 'expenses', userId: 3, permission: 'edit' }]);
  await api.revoke({ ids: [7, 8] });
  expect(global.fetch.mock.calls.filter(([, options]) => options?.method === 'DELETE').map(([url]) => url))
    .toEqual(['/api/section-shares/7', '/api/section-shares/8']);
});

test('reports a failed whole-section share', async () => {
  global.fetch = jest.fn((url) => {
    if (url.startsWith('/api/workspace-members')) return response([{ id: 3, name: 'Mira', email: 'mira@example.com' }]);
    return Promise.resolve({ ok: false, status: 503, text: () => Promise.resolve(JSON.stringify({ error: 'Could not share this section.' })) });
  });
  await expect(wholeSectionShareApi(['expenses']).grant(3, 'view')).rejects.toThrow('Could not share this section.');
});
