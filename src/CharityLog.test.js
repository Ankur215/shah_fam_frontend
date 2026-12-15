import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import CharityLog from './CharityLog';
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

test('loads and shows every charity record newest first', async () => {
  global.fetch = jest.fn().mockResolvedValue(
    apiResponse([
      {
        id: 1,
        organization: 'Community Pantry',
        workType: 'Goods donation',
        activity: 'Donated groceries',
        datePerformed: '2025-03-10', access: 'edit', isOwner: true, isPrivate: true,
        amount: '',
        currency: '',
        volunteerHours: '',
        notes: '',
      },
      {
        id: 2,
        organization: 'Local Shelter',
        workType: 'Volunteering',
        activity: 'Prepared dinner',
        datePerformed: '2026-02-15', access: 'edit', isOwner: true, isPrivate: true,
        amount: '',
        currency: '',
        volunteerHours: '2.50',
        notes: 'Helped serve families',
      },
    ])
  );

  const { container } = render(<CharityLog />);

  const entries = await screen.findAllByRole('article');
  expect(entries.map((entry) => entry.querySelector('.charity-record-activity').textContent))
    .toEqual(['Prepared dinner', 'Donated groceries']);
  expect(screen.getByText('Local Shelter')).toBeInTheDocument();
  expect(screen.getByText('2.5 hours')).toBeInTheDocument();
  expect(container.querySelector('.charity-record-notes')).toHaveTextContent(
    'Helped serve families'
  );
  expect(container.querySelector('.fin-summary')).toHaveTextContent('2.5');
  expect(global.fetch).toHaveBeenCalledWith('/api/charity-records');
});

test('shows the matching charity count and prevents reordering while searching', async () => {
  const record = {
    id: 1, organization: 'Community Pantry', workType: 'Donation',
    activity: 'Donated groceries', datePerformed: '2025-03-10', sortOrder: 0, access: 'edit', isOwner: true, isPrivate: true,
  };
  global.fetch = jest.fn().mockResolvedValue(apiResponse([
    record, { ...record, id: 2, organization: 'Local Shelter', activity: 'Prepared dinner', sortOrder: 1 },
  ]));
  render(<CharityLog />);
  await screen.findByText('Community Pantry');
  const panel = within(screen.getByRole('region', { name: 'All charity records' }));
  expect(panel.getByText('2 records')).toBeInTheDocument();

  const search = panel.getByRole('searchbox', { name: 'Search charity records' });
  fireEvent.change(search, { target: { value: 'PANTRY' } });
  expect(panel.getByText('1 record')).toBeInTheDocument();
  expect(panel.queryByText('Local Shelter')).not.toBeInTheDocument();
  expect(panel.getByRole('button', { name: 'Move Donated groceries down' })).toBeDisabled();
  fireEvent.change(search, { target: { value: 'missing' } });
  expect(panel.getByText('0 records')).toBeInTheDocument();
  expect(panel.getByText('No matching records')).toBeInTheDocument();
  fireEvent.change(search, { target: { value: '' } });
  expect(panel.getByRole('button', { name: 'Move Donated groceries down' })).toBeEnabled();
});

test('saves a charity record with amount, activity, and notes in order', async () => {
  const savedRecord = {
    id: 7,
    organization: 'Community Food Bank',
    workType: 'Volunteering',
    activity: 'Packed meal boxes',
    datePerformed: '2026-11-10',
    amount: '25.50',
    currency: 'USD',
    volunteerHours: '2.50',
    notes: 'Family volunteer day',
    sortOrder: 0, access: 'edit', isOwner: true, isPrivate: true,
  };
  const existingRecord = {
    id: 6,
    organization: 'Local Shelter',
    workType: 'Donation',
    activity: 'Provided supplies',
    datePerformed: '2026-11-11',
    amount: '',
    currency: '',
    volunteerHours: '',
    notes: '',
    sortOrder: 0, access: 'edit', isOwner: true, isPrivate: true,
  };
  global.fetch = jest.fn()
    .mockResolvedValueOnce(apiResponse([existingRecord]))
    .mockResolvedValueOnce(apiResponse(savedRecord, 201));

  const { container } = render(<CharityLog />);

  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: /record charity/i }));
  expect(screen.getByRole('dialog', { name: 'Record charity' })).toBeInTheDocument();
  expect(
    [...container.querySelectorAll('.charity-form-grid [name]')]
      .map((field) => field.name)
  ).toEqual([
    'organization', 'activity', 'workType', 'datePerformed',
    'amount', 'currency', 'volunteerHours', 'notes',
  ]);
  expect(screen.queryByLabelText('Who can see this')).not.toBeInTheDocument();
  expect(screen.getByText(/Charity records are private unless you share/)).toBeInTheDocument();
  expect(screen.queryByRole('group', { name: /family members for this charity record/i }))
    .not.toBeInTheDocument();

  fireEvent.change(screen.getByLabelText(/organization \/ charity/i), {
    target: { value: 'Community Food Bank' },
  });
  fireEvent.change(screen.getByLabelText(/^work type/i), {
    target: { value: 'Volunteering' },
  });
  fireEvent.change(screen.getByLabelText(/activity \/ work done/i), {
    target: { value: 'Packed meal boxes' },
  });
  fireEvent.change(screen.getByLabelText(/date/i), {
    target: { value: '2026-11-10' },
  });
  fireEvent.change(screen.getByLabelText('Amount'), {
    target: { value: '25.50' },
  });
  fireEvent.change(screen.getByLabelText('Currency code'), {
    target: { value: 'usd' },
  });
  fireEvent.change(screen.getByLabelText(/volunteer hours/i), {
    target: { value: '2.5' },
  });
  fireEvent.change(screen.getByLabelText('Notes'), {
    target: { value: 'Family volunteer day' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Save record' }));

  await waitFor(() => expect(global.fetch).toHaveBeenCalledTimes(2));
  expect(global.fetch).toHaveBeenLastCalledWith('/api/charity-records', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      organization: 'Community Food Bank',
      workType: 'Volunteering',
      activity: 'Packed meal boxes',
      datePerformed: '2026-11-10',
      amount: '25.50',
      currency: 'USD',
      volunteerHours: '2.5',
      notes: 'Family volunteer day', isPrivate: true }),
  });
  expect(await screen.findByText('Packed meal boxes')).toBeInTheDocument();
  expect(
    [...container.querySelectorAll('.charity-record-activity')].map(
      (activity) => activity.textContent
    )
  ).toEqual(['Packed meal boxes', 'Provided supplies']);
  const first = container.querySelector('.fin-record');
  expect(first.querySelector('.charity-record-metrics')).toHaveTextContent('$25.50');
  expect(first.querySelector('.charity-record-notes')).toHaveTextContent('Family volunteer day');
  // The work-type icon sits beside the details.
  // Volunteering: a drawn people icon on its blue badge, not a colour emoji.
  const icon = first.querySelector('.fin-record-icon');
  expect(icon).toHaveClass('icon-badge-blue');
  expect(icon.querySelector('svg')).not.toBeNull();
  expect(icon).not.toHaveTextContent('🤝');
  expect(
    [...first.querySelector('.fin-record-body').children].map((element) => element.className)
  ).toEqual([
    'fin-record-top',
    'charity-record-activity',
    'charity-record-metrics',
    'charity-record-notes',
  ]);
});

test('editing preserves existing member links without showing a picker', async () => {
  const members = [
    { id: 5, firstName: 'Asha', lastName: 'Shah' },
    { id: 6, firstName: 'Maya', lastName: 'Shah' },
  ];
  const record = {
    id: 7,
    organization: 'Food Bank',
    workType: 'Donation',
    activity: 'Donated meals',
    datePerformed: '2025-01-01', access: 'edit', isOwner: true, isPrivate: false,
    amount: '',
    currency: '',
    volunteerHours: '',
    notes: '',
    familyMemberIds: [5, 6], hasOtherFamilyMembers: true,
  };
  global.fetch = jest.fn()
    .mockResolvedValueOnce(apiResponse([record]))
    .mockResolvedValueOnce(apiResponse(record));
  render(<CharityLog familyMembers={members} />);

  fireEvent.click(await screen.findByRole('button', { name: 'Edit Donated meals at Food Bank' }));
  expect(screen.queryByRole('group', { name: /family members for this charity record/i }))
    .not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
  await waitFor(() => expect(global.fetch).toHaveBeenCalledTimes(2));
  expect(JSON.parse(global.fetch.mock.calls[1][1].body)).not.toHaveProperty('familyMemberIds');
  expect(JSON.parse(global.fetch.mock.calls[1][1].body)).not.toHaveProperty('isPrivate');
});

test('the owner can stop existing family visibility when editing', async () => {
  const record = {
    id: 7, organization: 'Food Bank', workType: 'Donation', activity: 'Donated meals',
    datePerformed: '2025-01-01', access: 'edit', isOwner: true, isPrivate: false,
  };
  global.fetch = jest.fn()
    .mockResolvedValueOnce(apiResponse([record]))
    .mockResolvedValueOnce(apiResponse({ ...record, isPrivate: true }));
  render(<CharityLog />);
  fireEvent.click(await screen.findByRole('button', { name: 'Edit Donated meals at Food Bank' }));
  expect(screen.queryByLabelText('Who can see this')).not.toBeInTheDocument();
  const stop = screen.getByLabelText('Stop existing family visibility');
  expect(stop).not.toBeChecked();
  fireEvent.click(stop);
  fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
  await waitFor(() => expect(global.fetch).toHaveBeenCalledTimes(2));
  expect(JSON.parse(global.fetch.mock.calls[1][1].body).isPrivate).toBe(true);
  expect(await screen.findByText('Private')).toBeInTheDocument();
});

test('charity sharing explains section access and existing family visibility', async () => {
  const record = {
    id: 7, organization: 'Food Bank', workType: 'Donation', activity: 'Donated meals',
    datePerformed: '2025-01-01', access: 'edit', isOwner: true, isPrivate: false,
  };
  global.fetch = jest.fn((url) => Promise.resolve(apiResponse(
    url.endsWith('/api/charity-records') ? [record] : [],
  )));
  render(<CharityLog />);
  fireEvent.click(await screen.findByRole('button', { name: 'Share Donated meals at Food Bank' }));
  expect(await screen.findByText('No individual shares.')).toBeInTheDocument();
  expect(screen.getByText(/People may also have access through Charity section sharing/)).toHaveTextContent(
    'This record also has existing family visibility'
  );
});

test('moves a charity record and saves the new sequence', async () => {
  const firstRecord = {
    id: 1,
    organization: 'Community Pantry',
    workType: 'Donation',
    activity: 'Donated groceries',
    datePerformed: '2026-03-10',
    amount: '',
    currency: '',
    volunteerHours: '',
    notes: '',
    sortOrder: 0, access: 'edit', isOwner: true, isPrivate: true,
  };
  const secondRecord = {
    ...firstRecord,
    id: 2,
    organization: 'Local Shelter',
    activity: 'Prepared dinner',
    sortOrder: 1, access: 'edit', isOwner: true, isPrivate: true,
  };
  global.fetch = jest.fn()
    .mockResolvedValueOnce(apiResponse([firstRecord, secondRecord]))
    .mockResolvedValueOnce(
      apiResponse([
        { ...secondRecord, sortOrder: 0 },
        { ...firstRecord, sortOrder: 1 },
      ])
    );

  const { container } = render(<CharityLog />);

  expect(await screen.findByText('Prepared dinner')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Move Prepared dinner up' }));

  await waitFor(() => expect(global.fetch).toHaveBeenCalledTimes(2));
  expect(global.fetch).toHaveBeenLastCalledWith('/api/charity-records/order', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ recordIds: [2, 1] }),
  });
  expect(
    [...container.querySelectorAll('.charity-record-activity')].map(
      (activity) => activity.textContent
    )
  ).toEqual(['Prepared dinner', 'Donated groceries']);
});

test('edits and deletes an existing charity record', async () => {
  const record = {
    id: 12,
    organization: 'Community Food Bank',
    workType: 'Donation',
    activity: 'Donated groceries',
    datePerformed: '2026-08-20', access: 'edit', isOwner: true, isPrivate: true,
    amount: '35.00',
    currency: 'USD',
    volunteerHours: '',
    notes: '',
  };
  const updatedRecord = { ...record, activity: 'Donated fresh produce' };
  global.fetch = jest.fn()
    .mockResolvedValueOnce(apiResponse([record]))
    .mockResolvedValueOnce(apiResponse(updatedRecord))
    .mockResolvedValueOnce(apiResponse({ id: record.id }));

  render(<CharityLog />);

  fireEvent.click(
    await screen.findByRole('button', {
      name: 'Edit Donated groceries at Community Food Bank',
    })
  );
  fireEvent.change(screen.getByLabelText(/activity \/ work done/i), {
    target: { value: 'Donated fresh produce' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));

  await waitFor(() => expect(global.fetch).toHaveBeenCalledTimes(2));
  expect(global.fetch).toHaveBeenLastCalledWith('/api/charity-records/12', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      organization: 'Community Food Bank',
      workType: 'Donation',
      activity: 'Donated fresh produce',
      datePerformed: '2026-08-20',
      amount: '35.00',
      currency: 'USD',
      volunteerHours: '',
      notes: '' }),
  });

  fireEvent.click(
    await screen.findByRole('button', {
      name: 'Delete Donated fresh produce at Community Food Bank',
    })
  );
  const question = await answerConfirmation('Delete “Donated fresh produce” for Community Food Bank?', 'Delete');
  expect(question).toHaveTextContent('This cannot be undone.');
  await waitFor(() => expect(global.fetch).toHaveBeenCalledTimes(3));
  expect(global.fetch).toHaveBeenLastCalledWith('/api/charity-records/12', {
    method: 'DELETE',
  });
  expect(await screen.findByText('No charity recorded yet')).toBeInTheDocument();
});

test('filters charity by year and work type with matching totals', async () => {
  const base = { notes: '', amount: '', currency: '', volunteerHours: '', familyMemberIds: [] };
  global.fetch = jest.fn().mockResolvedValueOnce(apiResponse([
    { ...base, id: 1, sortOrder: 0, access: 'edit', isOwner: true, isPrivate: true, organization: 'Red Cross', activity: 'Relief', workType: 'Donation', datePerformed: '2026-02-01', amount: '200', currency: 'USD' },
    { ...base, id: 2, sortOrder: 1, access: 'edit', isOwner: true, isPrivate: true, organization: 'Food Bank', activity: 'Packed meals', workType: 'Volunteering', datePerformed: '2026-03-01', volunteerHours: '3' },
    { ...base, id: 3, sortOrder: 2, access: 'edit', isOwner: true, isPrivate: true, organization: 'Shelter', activity: 'Blankets', workType: 'Donation', datePerformed: '2025-12-01', amount: '50', currency: 'USD', notes: 'winter drive' },
  ]));
  const { container } = render(<CharityLog />);
  await screen.findByText('Red Cross');
  const summary = container.querySelector('.fin-summary');
  expect(summary).toHaveTextContent('$250.00');

  fireEvent.change(screen.getByRole('combobox', { name: 'Filter by year' }), { target: { value: '2026' } });
  expect(screen.getByText('2 records')).toBeInTheDocument();
  expect(summary).toHaveTextContent('FINANCIAL SUPPORT IN 2026$200.00');
  expect(summary).toHaveTextContent('VOLUNTEER HOURS IN 20263');
  expect(screen.getByRole('button', { name: 'Move Packed meals up' })).toBeDisabled();

  const typeFilter = screen.getByRole('combobox', { name: 'Filter by work type' });
  expect(typeFilter).toHaveValue('All');
  fireEvent.change(typeFilter, { target: { value: 'Volunteering' } });
  expect(screen.getByText('1 record')).toBeInTheDocument();
  expect(screen.queryByText('Red Cross')).not.toBeInTheDocument();
  expect(summary).toHaveTextContent('VOLUNTEER HOURS IN 20263');

  fireEvent.change(screen.getByRole('combobox', { name: 'Filter by year' }), { target: { value: 'All' } });
  fireEvent.change(typeFilter, { target: { value: 'All' } });
  // Search also looks at notes.
  fireEvent.change(screen.getByRole('searchbox', { name: 'Search charity records' }), { target: { value: 'winter' } });
  expect(screen.getByText('1 record')).toBeInTheDocument();
  expect(screen.getByText('Shelter')).toBeInTheDocument();
});
