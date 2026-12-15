import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import SectionSharing from './SectionSharing';

function respond(data, status = 200) {
  return Promise.resolve({ ok: status < 400, status, text: () => Promise.resolve(JSON.stringify(data)), json: () => Promise.resolve(data) });
}

test('lists your sections, what others share with you, and shares a whole section', async () => {
  const state = {
    sections: ['notes', 'reminders', 'habits', 'gifts'],
    sectionInfo: {
      notes: { label: 'Notes', icon: '✎', color: 'blue', noun: 'notes', viewOnly: false },
      reminders: { label: 'Reminders', icon: '◷', color: 'amber', noun: 'reminders', viewOnly: false },
      habits: { label: 'Habits', icon: '✓', color: 'green', noun: 'habits', viewOnly: false },
      gifts: { label: 'Gifts', icon: '🎁', color: 'orange', noun: 'gifts', viewOnly: false },
    },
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
  render(<SectionSharing onClose={jest.fn()} />);

  const yours = within(await screen.findByRole('region', { name: 'Your sections' }));
  expect(yours.getByText('Shared with Mira (can view)')).toBeInTheDocument();
  expect(yours.getAllByText('Not shared')).toHaveLength(3);
  expect(within(screen.getByRole('region', { name: 'Shared with you' })).getByText('Ravi’s Gifts')).toBeInTheDocument();
  // Grouped as in the sidebar: Daily Planner's three, then FinTrack's Gifts.
  expect(yours.getAllByRole('group').map((group) => group.getAttribute('aria-label')))
    .toEqual(['Daily Planner', 'FinTrack']);
  expect(within(yours.getByRole('group', { name: 'Daily Planner' })).getAllByRole('listitem')
    .map((item) => item.querySelector('strong').textContent)).toEqual(['Everything in Daily Planner', 'Notes', 'Reminders', 'Habits']);
  expect(within(screen.getByRole('region', { name: 'Shared with you' })).getByText(/In FinTrack/)).toBeInTheDocument();

  // Share all gifts with Boss, who can open Gifts.
  fireEvent.click(yours.getByRole('button', { name: 'Share all your Gifts' }));
  const dialog = await screen.findByRole('dialog', { name: 'Share all your Gifts' });
  fireEvent.click(await within(dialog).findByRole('checkbox', { name: /Boss/ }));
  fireEvent.click(within(dialog).getByRole('button', { name: 'Can Edit' }));
  fireEvent.click(within(dialog).getByRole('button', { name: 'Add' }));
  await waitFor(() => expect(global.fetch).toHaveBeenCalledWith('/api/section-shares', expect.objectContaining({
    method: 'POST', body: JSON.stringify({ section: 'gifts', userId: 1, permission: 'edit' }),
  })));
  expect(await within(dialog).findByRole('group', { name: 'Access for Boss' })).toBeInTheDocument();
});

test('displays registered sections and shares milestones for editing', async () => {
  const state = {
    sections: ['milestones', 'journal'],
    sectionInfo: {
      milestones: { label: 'Milestones', icon: '⚑', color: 'purple', noun: 'milestones', viewOnly: false },
      journal: { label: 'Journal', icon: '✎', color: 'blue', noun: 'entries', viewOnly: false },
    },
    given: [], received: [],
  };
  global.fetch = jest.fn((url, options = {}) => {
    if (url === '/api/section-shares' && options.method === 'POST') {
      const body = JSON.parse(options.body);
      state.given.push({ id: 1, section: body.section, userId: body.userId, name: 'Ravi', permission: body.permission });
      return respond({ id: 1 }, 201);
    }
    if (url === '/api/section-shares') return respond(state);
    if (url === '/api/workspace-members?section=milestones') return respond([{ id: 2, name: 'Ravi', email: 'ravi@example.com' }]);
    return respond([]);
  });
  render(<SectionSharing onClose={jest.fn()} />);
  const yours = within(await screen.findByRole('region', { name: 'Your sections' }));
  expect(yours.getByText('Journal')).toBeInTheDocument();
  // A section the sidebar does not list comes last, under Other.
  expect(yours.getAllByRole('group').map((group) => group.getAttribute('aria-label'))).toEqual(['Family', 'Other']);
  fireEvent.click(yours.getByRole('button', { name: 'Share all your Milestones' }));
  const dialog = await screen.findByRole('dialog', { name: 'Share all your Milestones' });
  const person = await within(dialog).findByRole('checkbox', { name: /Ravi/ });
  fireEvent.click(person);
  fireEvent.click(within(dialog).getByRole('button', { name: 'Can Edit' }));
  fireEvent.click(within(dialog).getByRole('button', { name: 'Add' }));
  await waitFor(() => expect(global.fetch).toHaveBeenCalledWith('/api/section-shares', expect.objectContaining({
    method: 'POST', body: JSON.stringify({ section: 'milestones', userId: 2, permission: 'edit' }),
  })));
  expect(await within(dialog).findByRole('group', { name: 'Access for Ravi' })).toBeInTheDocument();
});

test('reports invalid section metadata rather than hiding a section', async () => {
  global.fetch = jest.fn(() => respond({
    sections: ['new-section'], sectionInfo: {}, given: [], received: [],
  }));
  render(<SectionSharing onClose={jest.fn()} />);
  expect(await screen.findByRole('alert')).toHaveTextContent('unsupported sharing sections');
});

test('Travel, Restaurants and Medical are each shared from their own row, Medical for viewing only', async () => {
  const info = (label, icon, color, noun, viewOnly = false) => ({ label, icon, color, noun, viewOnly });
  global.fetch = jest.fn((url) => {
    if (url === '/api/section-shares') {
      return respond({
        sections: ['medical', 'travel', 'restaurants'],
        sectionInfo: {
          medical: info('Medical reports', '✚', 'red', 'medical records', true),
          travel: info('Travel & Experiences', '✈', 'indigo', 'trips and wishlist'),
          restaurants: info('Restaurants', '🍽', 'orange', 'restaurants and restaurant folders'),
        },
        given: [{ id: 1, section: 'restaurants', userId: 3, name: 'Mira', permission: 'view' }],
        received: [],
      });
    }
    return respond([]);
  });
  render(<SectionSharing onClose={jest.fn()} />);
  const yours = within(await screen.findByRole('region', { name: 'Your sections' }));
  expect(yours.getAllByRole('group').map((group) => group.getAttribute('aria-label')))
    .toEqual(['Medical', 'Travel & Experiences', 'Restaurants']);
  const travel = within(yours.getByRole('group', { name: 'Travel & Experiences' }));
  expect(travel.getByRole('heading', { name: 'Travel & Experiences' })).toBeInTheDocument();
  expect(travel.getByText('All your trips and wishlist')).toBeInTheDocument();
  expect(travel.getByText('Not shared')).toBeInTheDocument();
  const restaurants = within(yours.getByRole('group', { name: 'Restaurants' }));
  expect(restaurants.getByText('All your restaurants and restaurant folders')).toBeInTheDocument();
  expect(restaurants.getByText('Shared with Mira (can view)')).toBeInTheDocument();
  expect(restaurants.getByRole('button', { name: 'Manage sharing for all your Restaurants' })).toBeInTheDocument();
  // No "Open" buttons: every section is shared the same way.
  expect(yours.queryByRole('button', { name: /^Open/ })).toBeNull();

  fireEvent.click(within(yours.getByRole('group', { name: 'Medical' }))
    .getByRole('button', { name: 'Share all your Medical reports' }));
  const dialog = await screen.findByRole('dialog', { name: 'Share all your Medical reports' });
  expect(within(dialog).getByText(/never change or download them/)).toBeInTheDocument();
  expect(within(dialog).queryByRole('button', { name: 'Can Edit' })).toBeNull();
});

const FINTRACK = {
  sections: ['expenses', 'gifts', 'charity', 'travel'],
  sectionInfo: {
    expenses: { label: 'Earnings, Savings & Expenses', icon: '👛', color: 'yellow', noun: 'earnings, savings and expenses', viewOnly: false },
    gifts: { label: 'Gifts', icon: '🎁', color: 'fuchsia', noun: 'gifts', viewOnly: false },
    charity: { label: 'Charity', icon: '🤲', color: 'rose', noun: 'charity records', viewOnly: false },
    travel: { label: 'Travel & Experiences', icon: '✈', color: 'indigo', noun: 'trips and wishlist', viewOnly: false },
  },
};

test('shares everything in a section with tabs in one step, and stops it in one step', async () => {
  const state = { ...FINTRACK, given: [], received: [] };
  let nextId = 1;
  global.fetch = jest.fn((url, options = {}) => {
    if (url === '/api/section-shares' && options.method === 'POST') {
      const body = JSON.parse(options.body);
      state.given.push({ id: nextId, section: body.section, userId: body.userId, name: 'Mira', permission: body.permission });
      nextId += 1;
      return respond({ id: nextId - 1 }, 201);
    }
    if (options.method === 'DELETE') {
      const id = Number(url.split('/').pop());
      state.given = state.given.filter((share) => share.id !== id);
      return respond({ id });
    }
    if (url === '/api/section-shares') return respond(state);
    // Mira can open Expenses and Gifts, not Charity.
    if (url === '/api/workspace-members?section=charity') return respond([]);
    if (url.startsWith('/api/workspace-members')) return respond([{ id: 3, name: 'Mira', email: 'mira@example.com' }]);
    return respond([]);
  });
  render(<SectionSharing onClose={jest.fn()} />);
  const yours = within(await screen.findByRole('region', { name: 'Your sections' }));
  // Only sections with several tabs get an "Everything in" row.
  expect(yours.queryByRole('button', { name: 'Share everything in Travel & Experiences' })).toBeNull();
  fireEvent.click(yours.getByRole('button', { name: 'Share everything in FinTrack' }));

  const dialog = await screen.findByRole('dialog', { name: 'Share everything in FinTrack' });
  expect(within(dialog).getByText(/Earnings, Savings & Expenses, Gifts, Charity/)).toBeInTheDocument();
  fireEvent.click(await within(dialog).findByRole('checkbox', { name: /Mira/ }));
  fireEvent.click(within(dialog).getByRole('button', { name: 'Add' }));
  expect(await within(dialog).findByRole('group', { name: 'Access for Mira' })).toBeInTheDocument();
  expect(state.given.map((share) => share.section)).toEqual(['expenses', 'gifts']);

  fireEvent.click(within(dialog).getByRole('button', { name: 'Stop sharing with Mira' }));
  await waitFor(() => expect(state.given).toEqual([]));
  expect(await within(dialog).findByRole('checkbox', { name: /Mira/ })).toBeInTheDocument();
});

test('opened for one section, shows only that section and can show all sharing', async () => {
  global.fetch = jest.fn((url) => {
    if (url === '/api/section-shares') {
      return respond({ ...FINTRACK, given: [],
        received: [{ id: 2, section: 'travel', userId: 4, name: 'Ravi', permission: 'view' }] });
    }
    return respond([]);
  });
  const onShowAll = jest.fn();
  render(<SectionSharing sectionId="expenses" onClose={jest.fn()} onShowAll={onShowAll} />);
  const dialog = await screen.findByRole('dialog', { name: 'Share FinTrack' });
  const yours = within(await within(dialog).findByRole('region', { name: 'Your sections' }));
  expect(yours.getAllByRole('group').map((group) => group.getAttribute('aria-label'))).toEqual(['FinTrack']);
  expect(yours.getByRole('button', { name: 'Share everything in FinTrack' })).toBeInTheDocument();
  expect(yours.getByRole('button', { name: 'Share all your Gifts' })).toBeInTheDocument();
  // Travel shared with you belongs to another section.
  expect(within(dialog).getByText('No one has shared a whole section with you yet.')).toBeInTheDocument();
  fireEvent.click(within(dialog).getByRole('button', { name: 'See all your sharing' }));
  expect(onShowAll).toHaveBeenCalled();
});
