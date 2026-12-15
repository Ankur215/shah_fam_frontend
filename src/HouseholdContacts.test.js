import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import HouseholdContacts, { dialable } from './HouseholdContacts';
import { answerConfirmation } from './confirmTestHelpers';

const response = (data, status = 200) => ({
  ok: status < 400, status, text: async () => JSON.stringify(data),
});

const PLUMBER = { id: 1, name: 'Sunil', phone: '+91 98765-43210', alternatePhone: '022 2400 1100 ext. 12',
  category: 'Plumber', notes: 'Weekends only', sortOrder: null, isOwner: true, access: 'edit' };
const DOCTOR = { id: 2, name: 'Dr. Mehta', phone: '555 0101', category: 'Doctor', sortOrder: null, isOwner: true, access: 'edit' };
const SHARED = { id: 3, name: 'Building office', phone: '555 0199', category: 'Security', sortOrder: null, isOwner: false, access: 'view' };

afterEach(() => jest.resetAllMocks());

test('numbers become tel: links with an extension after a pause', () => {
  expect(dialable('+91 98765-43210')).toBe('+919876543210');
  expect(dialable('(022) 2400.1100 ext. 12')).toBe('02224001100,12');
  expect(dialable('555 0101 x4')).toBe('5550101,4');
});

test('lists contacts with call links, searches by name, category or number, and limits shared ones', async () => {
  global.fetch = jest.fn(() => Promise.resolve(response([PLUMBER, DOCTOR, SHARED])));
  render(<HouseholdContacts />);
  const list = screen.getByRole('region', { name: 'Go-to Contacts' });
  const plumber = (await within(list).findByText('Sunil')).closest('article');
  expect(within(plumber).getByRole('link', { name: 'Call Sunil: +91 98765-43210' })).toHaveAttribute('href', 'tel:+919876543210');
  expect(within(plumber).getByRole('link', { name: /Call Sunil \(other number\)/ })).toHaveAttribute('href', 'tel:02224001100,12');
  expect(plumber).toHaveTextContent('Plumber');
  expect(plumber).toHaveTextContent('Weekends only');

  const shared = within(list).getByText('Building office').closest('article');
  expect(shared).toHaveTextContent('Shared with you');
  expect(within(shared).queryByRole('button', { name: /Edit|Delete|Share/ })).toBeNull();

  const search = screen.getByRole('searchbox');
  fireEvent.change(search, { target: { value: 'doctor' } });
  expect(screen.getByText('1 contact')).toBeInTheDocument();
  expect(within(list).getByText('Dr. Mehta')).toBeInTheDocument();
  fireEvent.change(search, { target: { value: '9876543' } });
  expect(within(list).getByText('Sunil')).toBeInTheDocument();
  expect(within(list).queryByText('Dr. Mehta')).toBeNull();
  fireEvent.change(search, { target: { value: 'nobody' } });
  expect(screen.getByText('No contacts found')).toBeInTheDocument();
});

test('adds, edits, reorders and deletes contacts', async () => {
  let nextId = 10;
  global.fetch = jest.fn((url, options = {}) => {
    if (options.method === 'POST') return Promise.resolve(response({ id: nextId++, ...JSON.parse(options.body), isOwner: true, access: 'edit' }, 201));
    if (options.method === 'PUT' && url.endsWith('/order')) {
      const ids = JSON.parse(options.body).contactIds;
      return Promise.resolve(response(ids.map((id, sortOrder) => ({ ...[PLUMBER, DOCTOR].find((item) => item.id === id), sortOrder }))));
    }
    if (options.method === 'PUT') return Promise.resolve(response({ ...PLUMBER, ...JSON.parse(options.body) }));
    if (options.method === 'DELETE') return Promise.resolve(response({ id: 2 }));
    return Promise.resolve(response([DOCTOR, PLUMBER]));
  });
  render(<HouseholdContacts />);
  const list = screen.getByRole('region', { name: 'Go-to Contacts' });
  await within(list).findByText('Sunil');

  fireEvent.click(screen.getByRole('button', { name: 'Move Sunil up' }));
  await waitFor(() => expect(global.fetch).toHaveBeenCalledWith('/api/household-contacts/order', expect.objectContaining({
    method: 'PUT', body: JSON.stringify({ contactIds: [1, 2] }),
  })));
  await waitFor(() => expect(screen.getByRole('button', { name: 'Add contact' })).toBeEnabled());

  fireEvent.click(screen.getByRole('button', { name: 'Add contact' }));
  let dialog = screen.getByRole('dialog', { name: 'Add contact' });
  fireEvent.change(within(dialog).getByLabelText('Name'), { target: { value: 'Ramesh' } });
  fireEvent.change(within(dialog).getByLabelText(/^Category/), { target: { value: 'Electrician' } });
  fireEvent.change(within(dialog).getByLabelText('Phone'), { target: { value: '555 0123' } });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Save contact' }));
  expect(await within(list).findByText('Ramesh')).toBeInTheDocument();
  const post = global.fetch.mock.calls.find(([, options]) => options?.method === 'POST');
  expect(JSON.parse(post[1].body)).toEqual({ name: 'Ramesh', phone: '555 0123', alternatePhone: '', category: 'Electrician', notes: '' });

  fireEvent.click(screen.getByRole('button', { name: 'Edit Sunil' }));
  dialog = screen.getByRole('dialog', { name: 'Edit contact' });
  expect(within(dialog).getByLabelText('Phone')).toHaveValue('+91 98765-43210');
  fireEvent.change(within(dialog).getByLabelText('Name'), { target: { value: 'Sunil Kumar' } });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Save contact' }));
  expect(await within(list).findByText('Sunil Kumar')).toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: 'Delete Dr. Mehta' }));
  await answerConfirmation('Delete "Dr. Mehta"?', 'Delete');
  await waitFor(() => expect(within(list).queryByText('Dr. Mehta')).toBeNull());
  expect(global.fetch).toHaveBeenCalledWith('/api/household-contacts/2', { method: 'DELETE' });
});

test('asks for a name and a number before saving, and opens the share dialog', async () => {
  global.fetch = jest.fn(() => Promise.resolve(response([PLUMBER])));
  render(<HouseholdContacts />);
  await screen.findByText('Sunil');
  fireEvent.click(screen.getByRole('button', { name: 'Add contact' }));
  const dialog = screen.getByRole('dialog', { name: 'Add contact' });
  fireEvent.change(within(dialog).getByLabelText('Name'), { target: { value: 'Gas' } });
  fireEvent.submit(within(dialog).getByRole('button', { name: 'Save contact' }).closest('form'));
  expect(within(dialog).getByRole('alert')).toHaveTextContent('Enter a phone number.');
  fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
  fireEvent.click(screen.getByRole('button', { name: 'Share Sunil' }));
  expect(await screen.findByRole('dialog', { name: 'Share Sunil' })).toBeInTheDocument();
});

test('a custom category can be typed, is saved, and is offered again in the dropdown', async () => {
  let saved = [{ ...DOCTOR }];
  global.fetch = jest.fn((url, options = {}) => {
    if (options.method === 'POST') {
      const created = { id: 20, ...JSON.parse(options.body), isOwner: true, access: 'edit' };
      saved = [...saved, created];
      return Promise.resolve(response(created, 201));
    }
    return Promise.resolve(response(saved));
  });
  render(<HouseholdContacts />);
  await screen.findByText('Dr. Mehta');
  fireEvent.click(screen.getByRole('button', { name: 'Add contact' }));
  let dialog = screen.getByRole('dialog', { name: 'Add contact' });
  const category = within(dialog).getByLabelText(/^Category/);
  expect(category).toHaveValue('');
  expect(within(category).getByRole('option', { name: 'Plumber' })).toBeInTheDocument();
  expect(within(dialog).queryByLabelText('Custom category')).toBeNull();
  fireEvent.change(category, { target: { value: '__custom' } });
  fireEvent.change(within(dialog).getByLabelText('Name'), { target: { value: 'Asha' } });
  fireEvent.change(within(dialog).getByLabelText('Phone'), { target: { value: '555 0177' } });
  fireEvent.submit(within(dialog).getByRole('button', { name: 'Save contact' }).closest('form'));
  expect(within(dialog).getByRole('alert')).toHaveTextContent('Enter a custom category');
  fireEvent.change(within(dialog).getByLabelText('Custom category'), { target: { value: 'Tailor' } });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Save contact' }));
  expect(await screen.findByText('Asha')).toBeInTheDocument();
  const post = global.fetch.mock.calls.find(([, options]) => options?.method === 'POST');
  expect(JSON.parse(post[1].body).category).toBe('Tailor');

  // Next time, Tailor is in the list, and editing Asha shows it selected.
  fireEvent.click(screen.getByRole('button', { name: 'Edit Asha' }));
  dialog = screen.getByRole('dialog', { name: 'Edit contact' });
  expect(within(dialog).getByLabelText(/^Category/)).toHaveValue('Tailor');
  expect(within(dialog).queryByLabelText('Custom category')).toBeNull();
  expect(within(dialog).getByLabelText(/^Notes/).tagName).toBe('TEXTAREA');
});
