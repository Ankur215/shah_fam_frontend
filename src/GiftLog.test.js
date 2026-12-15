import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import GiftLog from './GiftLog';
import { answerConfirmation } from './confirmTestHelpers';

function apiResponse(data, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    text: async () => JSON.stringify(data),
  };
}

afterEach(() => {
  jest.resetAllMocks();
  jest.restoreAllMocks();
});

test('loads gift history from the API', async () => {
  global.fetch = jest.fn().mockResolvedValue(
    apiResponse([
      {
        id: 8,
        recipientName: 'Maya Patel',
        recipientType: 'Friend',
        giftName: 'Handmade photo album',
        occasion: 'Birthday',
        dateGiven: '2025-11-12', access: 'edit', isOwner: true, isPrivate: true,
        amount: '35.50',
        currency: 'USD',
        notes: 'A memory from our trip.',
      },
    ])
  );

  const { container } = render(<GiftLog />);

  const recipientGroup = await screen.findByRole('button', { name: /Maya Patel/ });
  expect(recipientGroup).toHaveAttribute('aria-expanded', 'false');
  fireEvent.click(recipientGroup);
  expect(await screen.findByText(/Handmade photo album/)).toBeInTheDocument();
  expect(screen.getByText('Maya Patel')).toBeInTheDocument();
  expect(screen.getByText('A memory from our trip.')).toBeInTheDocument();
  // The gift is the headline; the occasion, amount, and icon sit with it.
  expect(container.querySelector('.gift-record h4')).toHaveTextContent('Handmade photo album');
  expect(container.querySelector('.gift-record-occasion')).toHaveTextContent('Birthday');
  expect(container.querySelector('.gift-record-amount')).toHaveTextContent('$35.50');
  expect(container.querySelector('.fin-record-emoji')).toHaveTextContent('🎂');
  expect(global.fetch).toHaveBeenCalledWith('/api/gifts');
});

test('shows the number of people matching the recipient search', async () => {
  const gift = {
    id: 1, recipientName: 'Maya Patel', recipientType: 'Friend',
    giftName: 'Photo album', dateGiven: '2025-11-12', access: 'edit', isOwner: true, isPrivate: true,
  };
  global.fetch = jest.fn().mockResolvedValue(apiResponse([
    gift, { ...gift, id: 2, recipientName: 'Rohan Shah' },
  ]));
  render(<GiftLog />);
  await screen.findByRole('button', { name: /Maya Patel/ });
  const panel = within(screen.getByRole('region', { name: 'Gifts by person' }));
  expect(panel.getByText('2 people')).toBeInTheDocument();

  fireEvent.change(panel.getByRole('searchbox', { name: 'Search gifts' }), {
    target: { value: 'MAYA' },
  });
  expect(panel.getByText('1 person')).toBeInTheDocument();
  expect(panel.queryByRole('button', { name: /Rohan Shah/ })).not.toBeInTheDocument();
  fireEvent.change(panel.getByRole('searchbox'), { target: { value: 'missing' } });
  expect(panel.getByText('0 people')).toBeInTheDocument();
  expect(panel.getByText('No gifts found')).toBeInTheDocument();
});

test('opens the gift dialog and returns focus on Escape', async () => {
  global.fetch = jest.fn().mockResolvedValue(apiResponse([]));
  render(<GiftLog />);
  await screen.findByText('No gifts logged yet');
  const openButton = screen.getByRole('button', { name: /record a gift/i });
  openButton.focus();
  fireEvent.click(openButton);
  expect(screen.getByRole('dialog', { name: 'Record a gift' })).toBeInTheDocument();
  expect(screen.getByLabelText('Direction')).toHaveFocus();
  fireEvent.keyDown(document, { key: 'Escape' });
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(openButton).toHaveFocus();
});

test('saves a gift and displays the saved entry', async () => {
  const savedGift = {
    id: 9,
    recipientName: 'Asha Shah',
    recipientType: 'Family',
    direction: 'Given',
    giftName: 'A book',
    occasion: 'Just because',
    dateGiven: '2025-10-10', access: 'edit', isOwner: true, isPrivate: true,
    amount: '',
    currency: 'USD',
    notes: '',
    familyMemberIds: [],
  };
  global.fetch = jest.fn()
    .mockResolvedValueOnce(apiResponse([]))
    .mockResolvedValueOnce(apiResponse(savedGift, 201));

  const { container } = render(
    <GiftLog
      familyMembers={[
        {
          id: 5,
          firstName: 'Asha',
          lastName: 'Shah',
        },
      ]}
    />
  );

  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: /record a gift/i }));
  expect(screen.getByRole('dialog', { name: 'Record a gift' })).toBeInTheDocument();
  expect(screen.getByLabelText('Currency code')).toHaveValue('USD');
  expect(
    [...container.querySelectorAll('.gift-form-grid input, .gift-form-grid select, .gift-form-grid textarea')]
      .map((field) => field.name)
  ).toEqual([
    'direction', 'recipientType', 'recipientName', 'giftName', 'dateGiven',
    'occasion', 'amount', 'currency', 'notes',
  ]);

  fireEvent.change(screen.getByPlaceholderText('Person’s name'), {
    target: { value: 'Asha Shah' },
  });
  fireEvent.change(screen.getByPlaceholderText('What was given?'), {
    target: { value: 'A book' },
  });
  fireEvent.change(screen.getByLabelText('Gift date *'), {
    target: { value: '2025-10-10' },
  });
  fireEvent.change(screen.getByPlaceholderText('Birthday, wedding, just because…'), {
    target: { value: 'Just because' },
  });
  expect(screen.queryByText('Family members for this gift')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Save gift' }));

  await waitFor(() => expect(global.fetch).toHaveBeenCalledTimes(2));
  expect(global.fetch).toHaveBeenLastCalledWith('/api/gifts', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      recipientName: 'Asha Shah',
      recipientType: 'Family',
      direction: 'Given',
      giftName: 'A book',
      occasion: 'Just because',
      dateGiven: '2025-10-10',
      amount: '',
      currency: 'USD',
      notes: '',
      familyMemberIds: [], isPrivate: true }),
  });
  expect(await screen.findByText(/A book/)).toBeInTheDocument();
  expect(screen.getByText('Asha Shah', { selector: 'strong' })).toBeInTheDocument();
});

test('editing a gift preserves existing family member links without showing a picker', async () => {
  const members = [
    { id: 5, firstName: 'Asha', lastName: 'Shah' },
    { id: 6, firstName: 'Maya', lastName: 'Shah' },
  ];
  const gift = {
    id: 9, recipientName: 'A friend', recipientType: 'Friend', direction: 'Given',
    giftName: 'A book', occasion: '', dateGiven: '2025-01-01', access: 'edit', isOwner: true, isPrivate: true,
    amount: '', currency: '', notes: '', familyMemberIds: [5, 6], hasOtherFamilyMembers: true,
  };
  global.fetch = jest.fn()
    .mockResolvedValueOnce(apiResponse([gift]))
    .mockResolvedValueOnce(apiResponse(gift));
  render(<GiftLog familyMembers={members} />);
  fireEvent.click(await screen.findByRole('button', { name: /A friend/ }));
  fireEvent.click(screen.getByRole('button', { name: 'Edit A book gift for A friend' }));
  expect(screen.queryByText('Family members for this gift')).not.toBeInTheDocument();
  expect(screen.queryByRole('combobox', { name: 'Add a family member' })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
  await waitFor(() => expect(global.fetch).toHaveBeenCalledTimes(2));
  expect(JSON.parse(global.fetch.mock.calls[1][1].body).familyMemberIds).toEqual([5, 6]);
});

test('records a received gift from the recipient group', async () => {
  const receivedGift = {
    id: 15,
    recipientName: 'Example Friend Group',
    recipientType: 'Friend',
    direction: 'Received',
    giftName: 'Wine bottle',
    occasion: 'Home visit',
    dateGiven: '2026-11-11', access: 'edit', isOwner: true, isPrivate: true,
    amount: '20.00',
    currency: 'CAD',
    notes: '',
    familyMemberIds: [],
  };
  global.fetch = jest.fn()
    .mockResolvedValueOnce(apiResponse([]))
    .mockResolvedValueOnce(apiResponse(receivedGift, 201));

  render(<GiftLog />);

  fireEvent.click(screen.getByRole('button', { name: /record a gift/i }));
  fireEvent.change(screen.getByLabelText('Direction'), {
    target: { value: 'Received' },
  });
  fireEvent.change(screen.getByLabelText('They’re my'), {
    target: { value: 'Friend' },
  });
  fireEvent.change(screen.getByLabelText('From *'), {
    target: { value: 'Example Friend Group' },
  });
  fireEvent.change(screen.getByPlaceholderText('What was given?'), {
    target: { value: 'Wine bottle' },
  });
  fireEvent.change(screen.getByLabelText('Gift date *'), {
    target: { value: '2026-11-11' },
  });
  fireEvent.change(screen.getByLabelText('Amount'), {
    target: { value: '20.00' },
  });
  fireEvent.change(screen.getByLabelText('Currency code'), {
    target: { value: 'CAD' },
  });
  fireEvent.change(screen.getByPlaceholderText('Birthday, wedding, just because…'), {
    target: { value: 'Home visit' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Save gift' }));

  await waitFor(() => expect(global.fetch).toHaveBeenCalledTimes(2));
  expect(global.fetch).toHaveBeenLastCalledWith('/api/gifts', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      recipientName: 'Example Friend Group',
      recipientType: 'Friend',
      direction: 'Received',
      giftName: 'Wine bottle',
      occasion: 'Home visit',
      dateGiven: '2026-11-11',
      amount: '20.00',
      currency: 'CAD',
      notes: '',
      familyMemberIds: [], isPrivate: true }),
  });
  expect(await screen.findByText(/Wine bottle/)).toBeInTheDocument();
  expect(screen.getByRole('button', { name: /Friend · 1 received/ }))
    .toHaveTextContent('Friend · 1 received');
  expect(screen.getByRole('heading', { name: 'Received' })).toBeInTheDocument();
  expect(screen.getByText('No gifts given to this person yet.')).toBeInTheDocument();
});

test('groups gifts by recipient and reveals all of their entries', async () => {
  const firstGift = {
    id: 21,
    recipientName: 'Tanmay-Janki',
    recipientType: 'Friend',
    direction: 'Given',
    giftName: 'Tummy time toy',
    occasion: 'Siya born',
    dateGiven: '2026-11-11', access: 'edit', isOwner: true, isPrivate: true,
    amount: '40.00',
    currency: 'USD',
    notes: '',
  };
  const secondGift = {
    ...firstGift,
    id: 22,
    direction: 'Received',
    giftName: 'Writing board',
    occasion: 'Siya - 2 year bday',
    amount: '50.00',
  };
  const thirdGift = {
    ...firstGift,
    id: 23,
    giftName: 'Family meal',
    occasion: 'New Year',
    amount: '12.50',
    currency: 'CAD',
  };
  global.fetch = jest.fn().mockResolvedValue(apiResponse([firstGift, secondGift, thirdGift]));

  render(<GiftLog />);

  const recipientGroup = await screen.findByRole('button', { name: /Tanmay-Janki/ });
  expect(recipientGroup).toHaveTextContent('2 given · 1 received');
  expect(recipientGroup).toHaveAttribute('aria-expanded', 'false');
  expect(document.getElementById('gift-group-21')).toHaveAttribute('hidden');

  fireEvent.click(recipientGroup);

  expect(recipientGroup).toHaveAttribute('aria-expanded', 'true');
  expect(document.getElementById('gift-group-21')).not.toHaveAttribute('hidden');
  const givenSection = screen.getByRole('region', { name: 'Given' });
  const receivedSection = screen.getByRole('region', { name: 'Received' });
  expect(within(givenSection).getByText(/Tummy time toy/)).toBeInTheDocument();
  expect(within(givenSection).getByText(/Siya born/)).toBeInTheDocument();
  expect(within(givenSection).getByText(/Family meal/)).toBeInTheDocument();
  expect(within(givenSection).queryByText(/Writing board/)).not.toBeInTheDocument();
  expect(within(receivedSection).getByText(/Writing board/)).toBeInTheDocument();
  expect(within(receivedSection).getByText(/Siya - 2 year bday/)).toBeInTheDocument();
  expect(within(givenSection).getByText('Total: CA$12.50 · $40.00')).toBeInTheDocument();
  expect(within(receivedSection).getByText('Total: $50.00')).toBeInTheDocument();

  const givenAccordion = within(givenSection).getByRole('button', {
    name: /Given.*2 gifts.*Total: CA\$12\.50 · \$40\.00/,
  });
  fireEvent.click(givenAccordion);
  expect(givenAccordion).toHaveAttribute('aria-expanded', 'false');
  expect(within(givenSection).getByText(/Tummy time toy/)).not.toBeVisible();
  fireEvent.click(givenAccordion);
  expect(within(givenSection).getByText(/Tummy time toy/)).toBeVisible();
});

test('edits a saved gift and displays the updated entry', async () => {
  const existingGift = {
    id: 12,
    recipientName: 'Maya Patel',
    recipientType: 'Friend',
    direction: 'Given',
    giftName: 'Photo album',
    occasion: 'Birthday',
    dateGiven: '2025-11-12', access: 'edit', isOwner: true, isPrivate: true,
    amount: '35.50',
    currency: 'USD',
    notes: 'An old note',
  };
  const updatedGift = {
    ...existingGift,
    giftName: 'Framed photo',
    amount: '45.00',
    notes: 'Updated note',
  };
  global.fetch = jest.fn()
    .mockResolvedValueOnce(apiResponse([existingGift]))
    .mockResolvedValueOnce(apiResponse(updatedGift));

  render(<GiftLog />);

  fireEvent.click(await screen.findByRole('button', { name: /Maya Patel/ }));
  fireEvent.click(await screen.findByRole('button', {
    name: 'Edit Birthday gift for Maya Patel',
  }));
  expect(screen.getByRole('heading', { name: 'Edit gift' })).toBeInTheDocument();
  expect(screen.getByLabelText('To *')).toHaveValue('Maya Patel');
  expect(screen.getByLabelText('They’re my')).toHaveValue('Friend');
  expect(screen.getByLabelText('Gift *')).toHaveValue('Photo album');
  expect(screen.getByLabelText('Amount')).toHaveValue(35.5);
  expect(screen.getByLabelText('Details or note')).toHaveValue('An old note');

  fireEvent.change(screen.getByLabelText('Gift *'), {
    target: { value: 'Framed photo' },
  });
  fireEvent.change(screen.getByLabelText('Amount'), {
    target: { value: '45.00' },
  });
  fireEvent.change(screen.getByLabelText('Details or note'), {
    target: { value: 'Updated note' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));

  await waitFor(() => expect(global.fetch).toHaveBeenCalledTimes(2));
  expect(global.fetch).toHaveBeenLastCalledWith('/api/gifts/12', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      recipientName: 'Maya Patel',
      recipientType: 'Friend',
      direction: 'Given',
      giftName: 'Framed photo',
      occasion: 'Birthday',
      dateGiven: '2025-11-12',
      amount: '45.00',
      currency: 'USD',
      notes: 'Updated note',
      familyMemberIds: [] }),
  });
  expect(await screen.findByText(/Framed photo/)).toBeInTheDocument();
  expect(screen.getByText('Updated note')).toBeInTheDocument();
  expect(screen.queryByText('Photo album')).not.toBeInTheDocument();
});

test('preserves an existing blank currency when editing', async () => {
  const gift = {
    id: 22, recipientName: 'Maya Patel', recipientType: 'Friend',
    direction: 'Given', giftName: 'Book', occasion: '', dateGiven: '2025-11-12', access: 'edit', isOwner: true, isPrivate: true,
    amount: '10.00', currency: '', notes: '',
  };
  global.fetch = jest.fn().mockResolvedValue(apiResponse([gift]));
  render(<GiftLog />);
  fireEvent.click(await screen.findByRole('button', { name: /Maya Patel/ }));
  fireEvent.click(screen.getByRole('button', { name: 'Edit Book gift for Maya Patel' }));
  expect(screen.getByLabelText('Currency code')).toHaveValue('');
});

test('confirms and deletes a gift from its recipient history', async () => {
  const gift = {
    id: 31,
    recipientName: 'Maya Patel',
    recipientType: 'Friend',
    direction: 'Given',
    giftName: 'Photo album',
    occasion: 'Birthday',
    dateGiven: '2025-11-12', access: 'edit', isOwner: true, isPrivate: true,
    amount: '35.50',
    currency: 'USD',
    notes: '',
  };
  global.fetch = jest.fn()
    .mockResolvedValueOnce(apiResponse([gift]))
    .mockResolvedValueOnce(apiResponse({ id: gift.id }));

  render(<GiftLog />);

  fireEvent.click(await screen.findByRole('button', { name: /Maya Patel/ }));
  fireEvent.click(screen.getByRole('button', {
    name: 'Delete Birthday gift for Maya Patel',
  }));

  const question = await answerConfirmation('Delete “Birthday — Photo album” for Maya Patel?', 'Delete');
  expect(question).toHaveTextContent('This cannot be undone.');
  await waitFor(() => expect(global.fetch).toHaveBeenCalledTimes(2));
  expect(global.fetch).toHaveBeenLastCalledWith('/api/gifts/31', {
    method: 'DELETE',
  });
  expect(await screen.findByText('No gifts logged yet')).toBeInTheDocument();
});

test('keeps a gift when deletion is canceled', async () => {
  const gift = {
    id: 32,
    recipientName: 'Maya Patel',
    recipientType: 'Friend',
    direction: 'Received',
    giftName: 'Flowers',
    occasion: 'Thank you',
    dateGiven: '2025-11-12', access: 'edit', isOwner: true, isPrivate: true,
    amount: '',
    currency: '',
    notes: '',
  };
  global.fetch = jest.fn().mockResolvedValue(apiResponse([gift]));

  render(<GiftLog />);

  fireEvent.click(await screen.findByRole('button', { name: /Maya Patel/ }));
  fireEvent.click(screen.getByRole('button', {
    name: 'Delete Thank you gift for Maya Patel',
  }));
  await answerConfirmation('Delete “Thank you — Flowers” for Maya Patel?', 'Cancel');

  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(global.fetch).toHaveBeenCalledTimes(1);
  expect(await screen.findByText(/Flowers/)).toBeInTheDocument();
});

test('shows deletion errors when the gift form is closed', async () => {
  const gift = {
    id: 32, recipientName: 'Maya Patel', recipientType: 'Friend',
    direction: 'Received', giftName: 'Flowers', occasion: '',
    dateGiven: '2025-11-12', access: 'edit', isOwner: true, isPrivate: true, amount: '', currency: '', notes: '',
  };
  jest.spyOn(console, 'error').mockImplementation(() => {});
  global.fetch = jest.fn()
    .mockResolvedValueOnce(apiResponse([gift]))
    .mockResolvedValueOnce(apiResponse({ error: 'Could not delete gift.' }, 503));
  render(<GiftLog />);
  fireEvent.click(await screen.findByRole('button', { name: /Maya Patel/ }));
  fireEvent.click(screen.getByRole('button', { name: 'Delete Flowers gift for Maya Patel' }));
  await answerConfirmation(/^Delete “.*Flowers” for Maya Patel\?$/, 'Delete');
  expect(await screen.findByRole('alert')).toHaveTextContent('Could not delete gift.');
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});

test('shows an API error when gift history cannot be loaded', async () => {
  global.fetch = jest.fn().mockResolvedValue(
    apiResponse({ error: 'Could not load gifts from the database.' }, 503)
  );

  render(<GiftLog />);

  expect(await screen.findByRole('alert')).toHaveTextContent(
    'Could not load gifts from the database.'
  );
  expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument();
});

test('moves a gift within its direction and saves the reordered sequence', async () => {
  const firstGift = {
    id: 1,
    recipientName: 'Asha Shah',
    recipientType: 'Family',
    direction: 'Given',
    giftName: 'First gift',
    occasion: '',
    dateGiven: '2025-11-12', access: 'edit', isOwner: true, isPrivate: true,
    amount: '',
    currency: '',
    notes: '',
  };
  const secondGift = { ...firstGift, id: 2, giftName: 'Second gift' };
  global.fetch = jest.fn()
    .mockResolvedValueOnce(apiResponse([firstGift, secondGift]))
    .mockResolvedValueOnce(apiResponse([secondGift, firstGift]));

  const { container } = render(<GiftLog />);
  fireEvent.click(await screen.findByRole('button', { name: /Asha Shah/ }));
  fireEvent.click(
    await screen.findByRole('button', { name: 'Move Second gift for Asha Shah up' })
  );

  await waitFor(() =>
    expect(global.fetch).toHaveBeenLastCalledWith('/api/gifts/order', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ giftIds: [2, 1] }),
    })
  );
  await waitFor(() => {
    const names = [...container.querySelectorAll('.gift-record h4')].map(
      (giftName) => giftName.textContent
    );
    expect(names).toEqual(['Second gift', 'First gift']);
  });
});

test('filters gifts by direction, who they are, and gift details, and exports them', async () => {
  const base = { recipientType: 'Family', occasion: '', amount: '', currency: '', notes: '' };
  global.fetch = jest.fn().mockResolvedValueOnce(apiResponse([
    { ...base, id: 1, recipientName: 'Asha Shah', direction: 'Given', giftName: 'Watch', occasion: 'Birthday', dateGiven: '2025-03-01', access: 'edit', isOwner: true, isPrivate: true, amount: '100', currency: 'USD' },
    { ...base, id: 2, recipientName: 'Asha Shah', direction: 'Received', giftName: 'Scarf', dateGiven: '2025-04-01', access: 'edit', isOwner: true, isPrivate: true, amount: '20', currency: 'USD' },
    { ...base, id: 3, recipientName: 'Maya Patel', recipientType: 'Friend', direction: 'Given', giftName: 'Vase', occasion: 'Wedding', dateGiven: '2024-06-01', access: 'edit', isOwner: true, isPrivate: true },
  ]));
  render(<GiftLog />);
  const panel = within(await screen.findByRole('region', { name: 'Gifts by person' }));
  await panel.findByText('2 people');

  // Stats show what was given and received, with totals.
  const stats = document.querySelector('.gift-stats');
  expect(stats).toHaveTextContent('GIVEN2$100.00');
  expect(stats).toHaveTextContent('RECEIVED1$20.00');

  fireEvent.click(panel.getByRole('button', { name: '↙ Received' }));
  expect(panel.getByText('1 person')).toBeInTheDocument();
  // Filtering opens the matching people and shows only that direction.
  expect(panel.getByText('Scarf')).toBeVisible();
  expect(panel.queryByRole('heading', { name: 'Given' })).not.toBeInTheDocument();
  fireEvent.click(panel.getByRole('button', { name: 'All' }));

  fireEvent.change(panel.getByRole('combobox', { name: 'Filter by who they are' }), { target: { value: 'Friend' } });
  expect(panel.getByText('1 person')).toBeInTheDocument();
  expect(panel.getByText('Vase')).toBeVisible();
  fireEvent.change(panel.getByRole('combobox', { name: 'Filter by who they are' }), { target: { value: 'All' } });

  // Search matches gifts and occasions, not only names.
  fireEvent.change(panel.getByRole('searchbox', { name: 'Search gifts' }), { target: { value: 'wedding' } });
  expect(panel.getByText('1 person')).toBeInTheDocument();
  expect(panel.getByText('Vase')).toBeVisible();
  // Reordering waits until the search is cleared.
  expect(panel.getByRole('button', { name: 'Move Wedding gift for Maya Patel up' })).toBeDisabled();

  const createObjectURL = jest.fn(() => 'blob:gifts');
  const revokeObjectURL = jest.fn();
  Object.assign(URL, { createObjectURL, revokeObjectURL });
  const click = jest.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
  fireEvent.click(panel.getByRole('button', { name: 'Export gifts as CSV' }));
  expect(click).toHaveBeenCalled();
  const csv = await new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.readAsText(createObjectURL.mock.calls[0][0]);
  });
  expect(csv).toContain('Date,Direction,Person,They are my,Gift,Occasion,Amount,Currency,Family members,Notes');
  expect(csv).toContain('2024-06-01,Given,Maya Patel,Friend,Vase,Wedding');
  expect(csv).not.toContain('Watch');
  click.mockRestore();
});

test('a gift shared to view has no Edit or Delete, and only owners can share', async () => {
  const mine = { id: 1, recipientName: 'Maya Patel', recipientType: 'Friend', giftName: 'Photo album',
    dateGiven: '2025-11-12', access: 'edit', isOwner: true, isPrivate: true, sortOrder: 0 };
  const theirs = { ...mine, id: 2, giftName: 'Scarf', access: 'view', isOwner: false, sortOrder: 1 };
  global.fetch = jest.fn((url) => Promise.resolve(apiResponse(
    url.endsWith('/api/gifts') ? [mine, theirs] : [],
  )));
  render(<GiftLog />);
  fireEvent.click(await screen.findByRole('button', { name: /Maya Patel/ }));

  expect(await screen.findByRole('button', { name: 'Edit Photo album gift for Maya Patel' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Share Photo album gift for Maya Patel' })).toBeInTheDocument();
  expect(screen.getByText('Private')).toBeInTheDocument();

  // Someone else's gift, shared to view: no changes, no sharing.
  expect(screen.queryByRole('button', { name: 'Edit Scarf gift for Maya Patel' })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Delete Scarf gift for Maya Patel' })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Share Scarf gift for Maya Patel' })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Move Scarf for Maya Patel up' })).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Move Photo album for Maya Patel down' })).toBeDisabled();
  expect(screen.getByText('Shared with you')).toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: 'Share Photo album gift for Maya Patel' }));
  expect(await screen.findByRole('dialog', { name: 'Share Photo album' })).toBeInTheDocument();
  expect(await screen.findByText('No individual shares.')).toBeInTheDocument();
  expect(screen.getByText(/People may also have access through Gifts section sharing/)).toBeInTheDocument();
});

test('a new gift is private and has no family visibility option', async () => {
  global.fetch = jest.fn((url, options) => Promise.resolve(apiResponse(
    options?.method === 'POST' ? { id: 9, recipientName: 'A friend', recipientType: 'Friend', giftName: 'Book',
      dateGiven: '2025-10-10', access: 'edit', isOwner: true, isPrivate: true, familyMemberIds: [] } : [],
    options?.method === 'POST' ? 201 : 200,
  )));
  render(<GiftLog />);
  fireEvent.click(await screen.findByRole('button', { name: /record a gift/i }));
  expect(screen.queryByText('Everyone in the family')).not.toBeInTheDocument();
  expect(screen.getByText(/Gifts are private unless you share/)).toBeInTheDocument();
  fireEvent.change(screen.getByPlaceholderText('Person’s name'), { target: { value: 'A friend' } });
  fireEvent.change(screen.getByPlaceholderText('What was given?'), { target: { value: 'Book' } });
  fireEvent.change(screen.getByLabelText('Gift date *'), { target: { value: '2025-10-10' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save gift' }));
  await screen.findByText('Book');
  const post = global.fetch.mock.calls.find(([, options]) => options?.method === 'POST');
  expect(JSON.parse(post[1].body).isPrivate).toBe(true);
});

test('only the owner can delete a gift shared for editing', async () => {
  const gift = { id: 2, recipientName: 'Maya Patel', recipientType: 'Friend', giftName: 'Scarf',
    dateGiven: '2025-10-10', access: 'edit', isOwner: false, isPrivate: true };
  global.fetch = jest.fn().mockResolvedValue(apiResponse([gift]));
  render(<GiftLog />);
  fireEvent.click(await screen.findByRole('button', { name: /Maya Patel/ }));
  expect(screen.getByRole('button', { name: 'Edit Scarf gift for Maya Patel' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Delete Scarf gift for Maya Patel' })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Share Scarf gift for Maya Patel' })).not.toBeInTheDocument();
});

test('the owner can stop existing family visibility without changing it by default', async () => {
  const gift = { id: 2, recipientName: 'Maya Patel', recipientType: 'Friend', direction: 'Given',
    giftName: 'Scarf', dateGiven: '2025-10-10', access: 'edit', isOwner: true, isPrivate: false };
  global.fetch = jest.fn((url, options) => Promise.resolve(apiResponse(
    options?.method === 'PUT' ? { ...gift, isPrivate: true } : [gift]
  )));
  render(<GiftLog />);
  fireEvent.click(await screen.findByRole('button', { name: /Maya Patel/ }));
  expect(screen.getByText('Family visibility')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Edit Scarf gift for Maya Patel' }));
  const stop = screen.getByLabelText('Stop existing family visibility');
  expect(stop).not.toBeChecked();
  fireEvent.click(stop);
  fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
  await waitFor(() => {
    const put = global.fetch.mock.calls.find(([, options]) => options?.method === 'PUT');
    expect(JSON.parse(put[1].body).isPrivate).toBe(true);
  });
  expect(await screen.findByText('Private')).toBeInTheDocument();
});

test('editing a family-visible gift as an editor preserves its member links', async () => {
  const gift = { id: 2, recipientName: 'Maya Patel', recipientType: 'Friend', direction: 'Given',
    giftName: 'Scarf', dateGiven: '2025-10-10', access: 'edit', isOwner: false, isPrivate: false,
    familyMemberIds: [5] };
  global.fetch = jest.fn()
    .mockResolvedValueOnce(apiResponse([gift]))
    .mockResolvedValueOnce(apiResponse(gift));
  render(<GiftLog familyMembers={[{ id: 5, firstName: 'Asha', lastName: 'Shah' }]} />);
  fireEvent.click(await screen.findByRole('button', { name: /Maya Patel/ }));
  fireEvent.click(screen.getByRole('button', { name: 'Edit Scarf gift for Maya Patel' }));
  expect(screen.queryByText('Family members for this gift')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
  await waitFor(() => expect(global.fetch).toHaveBeenCalledTimes(2));
  expect(JSON.parse(global.fetch.mock.calls[1][1].body).familyMemberIds).toEqual([5]);
});
