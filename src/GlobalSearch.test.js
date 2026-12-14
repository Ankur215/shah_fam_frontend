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

test('searches accessible medical profiles and opens the matching profile', async () => {
  const onOpen = jest.fn();
  global.fetch = jest.fn((url) => {
    if (url === '/api/medical/profiles') return respond([
      { key: '1:self', ownerUserId: 1, familyMemberId: null, name: 'Me' },
      { key: '2:3', ownerUserId: 2, familyMemberId: 3, name: 'Family member' },
    ]);
    if (url === '/api/medical/reports?owner=1&member=self') return respond([{ id: 8, title: 'Blood report', tags: [] }]);
    if (url === '/api/medical/reports?owner=2&member=3') return respond([{ id: 8, title: 'Blood report', tags: [] }]);
    return respond([]);
  });
  render(<GlobalSearch access={{ medical: true }} members={[]} onOpen={onOpen} />);
  fireEvent.click(screen.getByRole('button', { name: /search everything/i }));
  const dialog = within(screen.getByRole('dialog', { name: 'Search everything' }));
  fireEvent.change(dialog.getByRole('searchbox'), { target: { value: 'blood' } });
  const group = await dialog.findByRole('region', { name: 'Medical reports · Family member' });
  expect(dialog.getByRole('region', { name: 'Medical reports · Me' })).toHaveTextContent('Blood report');
  fireEvent.click(within(group).getByRole('button', { name: 'Blood report' }));
  expect(onOpen).toHaveBeenCalledWith({ section: 'medical', query: 'Blood report', profileKey: '2:3' });
});

test('see all preserves medical profile and archived habit context', async () => {
  const onOpen = jest.fn();
  global.fetch = jest.fn((url) => {
    if (url === '/api/medical/profiles') return respond([{ key: '2:self', ownerUserId: 2, familyMemberId: null, name: 'Shared' }]);
    if (url === '/api/medical/reports?owner=2&member=self') return respond(
      Array.from({ length: 6 }, (_, id) => ({ id, title: `Blood report ${id}`, tags: [] }))
    );
    if (url === '/api/habits') return respond(
      Array.from({ length: 6 }, (_, id) => ({ id, name: `Blood habit ${id}`, is_archived: true }))
    );
    return respond([]);
  });
  render(<GlobalSearch access={{ medical: true, notes: true }} members={[]} onOpen={onOpen} />);
  fireEvent.click(screen.getByRole('button', { name: /search everything/i }));
  let dialog = within(screen.getByRole('dialog', { name: 'Search everything' }));
  fireEvent.change(dialog.getByRole('searchbox'), { target: { value: 'blood' } });
  fireEvent.click(await dialog.findByRole('button', { name: /See all 6 in Medical reports · Shared/ }));
  expect(onOpen).toHaveBeenLastCalledWith({ section: 'medical', query: 'blood', profileKey: '2:self' });
  fireEvent.click(screen.getByRole('button', { name: /search everything/i }));
  dialog = within(screen.getByRole('dialog', { name: 'Search everything' }));
  fireEvent.change(dialog.getByRole('searchbox'), { target: { value: 'blood' } });
  fireEvent.click(await dialog.findByRole('button', { name: /See all 6 in Archived habits/ }));
  expect(onOpen).toHaveBeenLastCalledWith({ section: 'habits', query: 'blood', habitArchived: true });
});

test('keeps medical results from available profiles and reports partial failures', async () => {
  global.fetch = jest.fn((url) => {
    if (url === '/api/medical/profiles') return respond([
      { key: '1:self', ownerUserId: 1, familyMemberId: null, name: 'Me' },
      { key: '2:self', ownerUserId: 2, familyMemberId: null, name: 'Shared' },
    ]);
    if (url === '/api/medical/reports?owner=1&member=self') return respond([{ id: 8, title: 'Blood report', tags: [] }]);
    if (url === '/api/medical/reports?owner=2&member=self') return Promise.resolve({
      ok: false, status: 503, text: async () => JSON.stringify({ error: 'Offline' }),
    });
    return respond([]);
  });
  render(<GlobalSearch access={{ medical: true }} members={[]} onOpen={jest.fn()} />);
  fireEvent.click(screen.getByRole('button', { name: /search everything/i }));
  const dialog = within(screen.getByRole('dialog', { name: 'Search everything' }));
  fireEvent.change(dialog.getByRole('searchbox'), { target: { value: 'blood' } });
  expect(await dialog.findByRole('button', { name: 'Blood report' })).toBeInTheDocument();
  expect(dialog.getByRole('alert')).toHaveTextContent('Could not search Medical reports');
});

test('reports travel search failures and clears the error after a successful search', async () => {
  global.fetch = jest.fn((url) => url.includes('q=offline')
    ? Promise.resolve({ ok: false, status: 503, text: async () => JSON.stringify({ error: 'Offline' }) })
    : respond([]));
  render(<GlobalSearch access={{ travel: true }} members={[]} onOpen={jest.fn()} />);
  fireEvent.click(screen.getByRole('button', { name: /search everything/i }));
  const dialog = within(screen.getByRole('dialog', { name: 'Search everything' }));
  const search = dialog.getByRole('searchbox');
  fireEvent.change(search, { target: { value: 'offline' } });
  expect(await dialog.findByRole('alert')).toHaveTextContent('Could not search Travel & Experiences');
  expect(dialog.queryByText(/Nothing matches/)).not.toBeInTheDocument();
  fireEvent.change(search, { target: { value: 'clear' } });
  expect(await dialog.findByText('Nothing matches “clear”.')).toBeInTheDocument();
  expect(dialog.queryByRole('alert')).not.toBeInTheDocument();
});

test('searches the words of rich notes and notebooks, not their stored format', async () => {
  const rich = (text) => `<!-- shah-family-note-format:2 -->\n${JSON.stringify({
    document: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] }, markdown: text })}`;
  global.fetch = jest.fn((url) => respond({
    '/api/notes': [{ id: 1, title: 'Plans', content: rich('Paint the fence'), tags: [], is_locked: false }],
    '/api/notebooks': [{ id: 2, title: 'Mom', content: rich('Fence repair quote') }],
  }[url] || []));
  render(<GlobalSearch access={{ notes: true }} members={[]} onOpen={jest.fn()} />);
  fireEvent.click(screen.getByRole('button', { name: /search everything/i }));
  const dialog = screen.getByRole('dialog', { name: 'Search everything' });
  fireEvent.change(within(dialog).getByRole('searchbox'), { target: { value: 'fence' } });
  expect(await within(dialog).findByRole('region', { name: 'Notebooks' })).toHaveTextContent('Mom');
  expect(within(dialog).getByRole('region', { name: 'Notes' })).toHaveTextContent('Plans');

  fireEvent.change(within(dialog).getByRole('searchbox'), { target: { value: 'paragraph' } });
  expect(await within(dialog).findByText('Nothing matches “paragraph”.')).toBeInTheDocument();
});
