import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import ShareDialog from './Sharing';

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
