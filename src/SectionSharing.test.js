import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import SectionSharing from './SectionSharing';

function respond(data, status = 200) {
  return Promise.resolve({ ok: status < 400, status, text: () => Promise.resolve(JSON.stringify(data)), json: () => Promise.resolve(data) });
}

test('lists your sections, what others share with you, and shares a whole section', async () => {
  const state = {
    sections: ['notes', 'reminders', 'habits', 'gifts'],
    given: [{ id: 1, section: 'notes', userId: 3, name: 'Mira', permission: 'view' }],
    received: [{ id: 2, section: 'gifts', userId: 4, name: 'Ravi', permission: 'edit' }],
  };
  global.fetch = jest.fn((url, options = {}) => {
    if (url === '/api/section-shares' && options.method === 'POST') {
      const body = JSON.parse(options.body);
      state.given.push({ id: 9, section: body.section, userId: body.userId, name: 'Boss', permission: body.permission });
      return respond({ id: 9 }, 201);
    }
    if (url === '/api/section-shares') return respond(state);
    if (url === '/api/workspace-members?section=gifts') return respond([{ id: 1, name: 'Boss', email: 'boss@example.com' }]);
    return respond([]);
  });
  const onOpenMedical = jest.fn();
  render(<SectionSharing hasMedical onOpenMedicalSharing={onOpenMedical} onClose={jest.fn()} />);

  const yours = within(await screen.findByRole('region', { name: 'Your sections' }));
  expect(yours.getByText('Shared with Mira (can view)')).toBeInTheDocument();
  expect(yours.getAllByText('Not shared')).toHaveLength(3);
  expect(within(screen.getByRole('region', { name: 'Shared with you' })).getByText('Ravi’s Gifts')).toBeInTheDocument();
  fireEvent.click(yours.getByRole('button', { name: 'Open' }));
  expect(onOpenMedical).toHaveBeenCalled();

  // Share all gifts with Boss, who can open Gifts.
  fireEvent.click(yours.getByRole('button', { name: 'Share all your Gifts' }));
  const dialog = await screen.findByRole('dialog', { name: 'Share all your Gifts' });
  const people = await within(dialog).findByLabelText('Family members');
  within(people).getByRole('option', { name: /Boss/ }).selected = true;
  fireEvent.change(people);
  fireEvent.click(within(dialog).getByRole('button', { name: 'Can Edit' }));
  fireEvent.click(within(dialog).getByRole('button', { name: 'Add' }));
  await waitFor(() => expect(global.fetch).toHaveBeenCalledWith('/api/section-shares', expect.objectContaining({
    method: 'POST', body: JSON.stringify({ section: 'gifts', userId: 1, permission: 'edit' }),
  })));
  expect(await within(dialog).findByText('Boss')).toBeInTheDocument();
});
