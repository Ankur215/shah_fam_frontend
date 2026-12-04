import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import GlobalSearch from './GlobalSearch';

function respond(data) {
  return Promise.resolve({ ok: true, status: 200, text: () => Promise.resolve(JSON.stringify(data)), json: () => Promise.resolve(data) });
}

const RECORDS = {
  '/api/notes': [
    { id: 1, title: 'Grandma recipes', content: '<p>Dal and rice</p>', tags: [], is_locked: false },
    { id: 2, title: 'Bank details', content: 'ENCRYPTED-rice', tags: [], is_locked: true },
  ],
  '/api/reminders': [{ id: 3, title: 'Buy rice', description: '', tags: [], due_date: '2026-12-05' }],
  '/api/habits': [],
  '/api/important-dates': [{ id: 8, title: 'Family reunion', date: '2024-01-02', memberName: 'Asha Patel' }],
  '/api/gifts': [{ id: 4, giftName: 'Rice cooker', recipientName: 'Asha Patel', direction: 'Given', occasion: 'Birthday', dateGiven: '2026-01-02' }],
};

beforeEach(() => {
  global.fetch = jest.fn((url) => respond(RECORDS[url] || []));
});

test('searches every allowed section and groups the matches', async () => {
  const onOpen = jest.fn();
  render(<GlobalSearch access={{ family: true, notes: true, gifts: true }} onOpen={onOpen}
    members={[{ id: 9, firstName: 'Ravi', lastName: 'Rice', relationship: 'Brother' }]} />);
  fireEvent.click(screen.getByRole('button', { name: /search everything/i }));
  const dialog = screen.getByRole('dialog', { name: 'Search everything' });
  fireEvent.change(within(dialog).getByRole('searchbox'), { target: { value: 'rice' } });

  const notes = await within(dialog).findByRole('region', { name: 'Notes' });
  // A locked note is matched by its title only, never its encrypted text.
  expect(within(notes).getByText('Grandma recipes')).toBeInTheDocument();
  expect(within(notes).queryByText('Bank details')).not.toBeInTheDocument();
  expect(within(dialog).getByRole('region', { name: 'Reminders' })).toHaveTextContent('Buy rice');
  expect(within(dialog).getByRole('region', { name: 'Gifts' })).toHaveTextContent('Rice cooker — Asha Patel');
  expect(within(dialog).getByRole('region', { name: 'Family members' })).toHaveTextContent('Ravi Rice');
  // Sections the person cannot open are never fetched.
  expect(global.fetch).not.toHaveBeenCalledWith(expect.stringContaining('/api/medical'));

  fireEvent.click(within(dialog).getByRole('button', { name: /Rice cooker/ }));
  expect(onOpen).toHaveBeenCalledWith({ section: 'gifts', query: 'Asha Patel' });
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
});

test('says when nothing matches and closes with Escape', async () => {
  render(<GlobalSearch access={{ notes: true }} members={[]} onOpen={jest.fn()} />);
  fireEvent.click(screen.getByRole('button', { name: /search everything/i }));
  const dialog = screen.getByRole('dialog', { name: 'Search everything' });
  fireEvent.change(within(dialog).getByRole('searchbox'), { target: { value: 'zebra' } });
  expect(await within(dialog).findByText('Nothing matches “zebra”.')).toBeInTheDocument();
  fireEvent.keyDown(dialog, { key: 'Escape' });
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});

test('finds visible milestones and opens their section', async () => {
  const onOpen = jest.fn();
  render(<GlobalSearch access={{ milestones: true }} members={[]} onOpen={onOpen} />);
  fireEvent.click(screen.getByRole('button', { name: /search everything/i }));
  const dialog = screen.getByRole('dialog', { name: 'Search everything' });
  fireEvent.change(within(dialog).getByRole('searchbox'), { target: { value: 'reunion' } });
  fireEvent.click(await within(dialog).findByRole('button', { name: /Family reunion/ }));
  expect(onOpen).toHaveBeenCalledWith({ section: 'milestones', query: 'Family reunion' });
});
