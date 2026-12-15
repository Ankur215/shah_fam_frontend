import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import MedicalReports from './MedicalReports';
import { answerConfirmation } from './confirmTestHelpers';

function respond(data, status = 200) {
  return Promise.resolve({
    ok: status < 400, status, text: () => Promise.resolve(JSON.stringify(data)),
    json: () => Promise.resolve(data), blob: () => Promise.resolve(new Blob(['%PDF-'])),
  });
}

const ME = { key: '1:self', ownerUserId: 1, familyMemberId: null, name: 'Me', isOwn: true, sharedBy: null };
const SHARED = { key: '7:self', ownerUserId: 7, familyMemberId: null, name: 'Asha', isOwn: false, sharedBy: 'Asha' };

const REPORT = {
  id: 10, ownerUserId: 1, familyMemberId: null, title: 'March blood work', category: 'Blood Tests', reportDate: '2024-03-12',
  provider: 'City Lab', tags: ['annual'], isPinned: false, sourceType: 'upload', status: 'review_required',
  statusMessage: '2 readings found. Check them against the report before relying on them.',
  uploadedAt: '2024-03-13T10:00:00Z', isTrash: false, isOwner: true, canDownload: true, readingCount: 2, unverifiedCount: 1,
  document: { id: 50, filename: 'cbc.pdf', contentType: 'application/pdf', size: 2000, uploadedAt: '2024-03-13T10:00:00Z', isCurrent: true },
  personalNotes: '', reminderIds: [], shareCount: 0,
};
const OLDER = { ...REPORT, id: 11, title: 'January blood work', reportDate: '2023-01-05', status: 'ready', unverifiedCount: 0, readingCount: 1 };

function reading(fields) {
  return {
    reportTitle: 'March blood work', reportCategory: 'Blood Tests', provider: 'City Lab', testKey: 'hemoglobin', testName: 'Hemoglobin',
    unit: 'g/dL', referenceRange: '13.0 - 17.0', refLow: 13, refHigh: 17, flag: null, testDate: null, section: 'Complete Blood Count',
    source: 'extracted', confidence: 'high', isVerified: true, original: null, notes: '', createdAt: '2024-03-13T10:00:00Z', ...fields,
  };
}

const READINGS = [
  reading({ id: 1, reportId: 10, value: '13.5', valueNum: 13.5, date: '2024-03-12', reportDate: '2024-03-12' }),
  reading({ id: 2, reportId: 11, reportTitle: 'January blood work', value: '12.9', valueNum: 12.9, date: '2023-01-05', reportDate: '2023-01-05' }),
  reading({ id: 3, reportId: 10, testKey: 'tsh', testName: 'TSH', unit: 'mIU/L', value: '2.10', valueNum: 2.1, referenceRange: '0.40 - 4.00',
    date: '2024-03-12', reportDate: '2024-03-12', isVerified: false, confidence: 'low', sourceLine: 'TSH 2.10 mIU/L 0.40 - 4.00', page: 2 }),
];

function mockApi(overrides = {}) {
  const calls = [];
  global.fetch = jest.fn((url, options = {}) => {
    calls.push({ url, method: options.method || 'GET', body: options.body });
    const path = url.replace(/\?.*$/, '');
    const routes = {
      '/api/medical/profiles': [ME, SHARED],
      '/api/medical/categories': { defaults: ['Blood Tests', 'Imaging'], custom: [] },
      '/api/medical/family-members': [],
      '/api/medical/shares': [],
      '/api/medical/share-people': [{ id: 7, name: 'Asha', email: 'asha@example.com' }],
      '/api/medical/reports': url.includes('trash=true') ? [] : url.includes('owner=7') ? [] : [REPORT, OLDER],
      '/api/medical/readings': url.includes('owner=7') ? [] : READINGS,
      '/api/medical/documents/50': {},
      '/api/medical/reports/10': { ...REPORT, readings: READINGS.filter((item) => item.reportId === 10), versions: [REPORT.document], profileName: 'Me' },
      ...overrides,
    };
    const value = typeof routes[path] === 'function' ? routes[path](url, options) : routes[path];
    return value === undefined ? respond({ error: 'Not found' }, 404) : respond(value);
  });
  return calls;
}

beforeEach(() => {
  window.localStorage.clear();
  global.URL.createObjectURL = jest.fn(() => 'blob:report');
  global.URL.revokeObjectURL = jest.fn();
  window.scrollTo = jest.fn();
});

test('overview shows counts, items to review and latest readings without judging them', async () => {
  mockApi();
  render(<MedicalReports />);
  const summary = await screen.findByRole('list', { name: 'Summary' });
  expect(within(summary).getByText('Reports').nextSibling).toHaveTextContent('2');
  expect(within(summary).getByText('Tests tracked').nextSibling).toHaveTextContent('2');
  expect(screen.getByRole('heading', { name: 'Needs your review' })).toBeInTheDocument();
  const latest = screen.getByRole('region', { name: 'Latest readings' });
  expect(within(latest).getByText('13.5 g/dL')).toBeInTheDocument();
  expect(within(latest).getByText(/\+0\.6 g\/dL since Jan 5, 2023/)).toBeInTheDocument();
  expect(within(latest).getByText('Unverified')).toBeInTheDocument();
  expect(screen.getByText(/not medical advice/i)).toBeInTheDocument();
  expect(screen.queryByText(/improv|deteriorat|healthy|dangerous/i)).not.toBeInTheDocument();
});

test('an explicit sharing request opens Sharing even when starting on the first tab', async () => {
  mockApi();
  render(<MedicalReports startOnFirstTab searchRequest={{ tab: 'sharing' }} />);
  const tabs = within(await screen.findByRole('navigation', { name: 'Medical report sections' }));
  expect(await tabs.findByRole('button', { name: 'Sharing' })).toHaveAttribute('aria-pressed', 'true');
});

test('a late response for the previous profile cannot replace a searched profile', async () => {
  mockApi({
    '/api/medical/reports': (url) => url.includes('trash=true') ? []
      : url.includes('owner=7') ? [{ ...REPORT, id: 20, title: 'Shared report', isOwner: false }] : [REPORT],
  });
  const fetchApi = global.fetch;
  let resolveOwnReport;
  global.fetch = jest.fn((url, options) => url === '/api/medical/reports?owner=1&member=self'
    ? new Promise((resolve) => { resolveOwnReport = resolve; })
    : fetchApi(url, options));
  const { rerender } = render(<MedicalReports />);
  await waitFor(() => expect(resolveOwnReport).toBeDefined());
  rerender(<MedicalReports searchRequest={{ query: 'Shared report', profileKey: '7:self' }} />);
  expect(await screen.findByRole('button', { name: 'Shared report' })).toBeVisible();
  await act(async () => { resolveOwnReport(await respond([REPORT])); });
  expect(screen.getByLabelText('Showing records for')).toHaveValue('7:self');
  expect(screen.getByRole('button', { name: 'Shared report' })).toBeVisible();
  expect(screen.queryByRole('button', { name: 'March blood work' })).not.toBeInTheDocument();
});

test('a new report search clears previous report filters', async () => {
  mockApi();
  const { rerender } = render(<MedicalReports />);
  fireEvent.click(await screen.findByRole('button', { name: 'Reports' }));
  fireEvent.change(await screen.findByLabelText('Report category'), { target: { value: 'Imaging' } });
  expect(screen.queryByRole('button', { name: 'March blood work' })).not.toBeInTheDocument();
  rerender(<MedicalReports searchRequest={{ query: 'March blood work', profileKey: '1:self' }} />);
  expect(await screen.findByRole('button', { name: 'March blood work' })).toBeVisible();
  expect(screen.getByLabelText('Report category')).toHaveValue('');
});

test('health readings table shows latest and previous results and a trend chart', async () => {
  mockApi();
  render(<MedicalReports />);
  await screen.findByRole('list', { name: 'Summary' });
  fireEvent.click(screen.getByRole('button', { name: 'Health readings' }));
  fireEvent.click(screen.getByRole('button', { name: 'A–Z list' }));
  const table = screen.getByRole('table', { name: 'Latest health readings' });
  const row = within(table).getByRole('button', { name: /Hemoglobin/ }).closest('tr');
  expect(within(row).getByText('13.5 g/dL')).toBeInTheDocument();
  expect(within(row).getByText('12.9 g/dL')).toBeInTheDocument();
  expect(within(row).getByText('+0.6 g/dL')).toBeInTheDocument();
  expect(within(row).getByText('13.0 - 17.0')).toBeInTheDocument();

  fireEvent.click(within(table).getByRole('button', { name: /Hemoglobin/ }));
  expect(screen.getByRole('img', { name: 'Hemoglobin results over time, in g/dL' })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: '12.9 g/dL on Jan 5, 2023' }));
  expect(document.querySelector('.med-chart-selected')).toHaveTextContent('12.9 g/dL on Jan 5, 2023 · range on that report: 13.0 - 17.0');
  fireEvent.click(screen.getByRole('button', { name: 'Table' }));
  expect(screen.getByRole('table', { name: 'Hemoglobin history' })).toBeInTheDocument();

  fireEvent.change(screen.getByRole('searchbox', { name: 'Search tests' }), { target: { value: 'tsh' } });
  expect(within(table).queryByRole('button', { name: /Hemoglobin/ })).not.toBeInTheDocument();
  expect(within(table).getByRole('button', { name: /TSH/ })).toBeInTheDocument();
});

test('reports search includes test names and opening a report keeps the filters', async () => {
  mockApi();
  render(<MedicalReports />);
  await screen.findByRole('list', { name: 'Summary' });
  fireEvent.click(screen.getByRole('button', { name: 'Reports' }));
  const search = screen.getByRole('searchbox', { name: 'Search reports' });
  fireEvent.change(search, { target: { value: 'tsh' } });
  expect(screen.getByRole('button', { name: 'March blood work' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'January blood work' })).not.toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: 'March blood work' }));
  expect(await screen.findByRole('heading', { name: 'March blood work', level: 2 })).toBeInTheDocument();
  expect(await screen.findByTitle('Original file: cbc.pdf')).toBeInTheDocument();
  expect(screen.getByText('Uncertain — please check')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Show where it was found' }));
  expect(screen.getByText('TSH 2.10 mIU/L 0.40 - 4.00')).toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: /Back to your records/ }));
  expect(screen.getByRole('searchbox', { name: 'Search reports' })).toHaveValue('tsh');
});

test('report reminders require an editable list and use the selected list', async () => {
  const calls = mockApi({
    '/api/reminder-lists': [{ id: 21, name: 'Private' }, { id: 22, name: 'Read only', access: 'view' }],
    '/api/reminders': (url, options) => options.method === 'POST' ? { id: 91 } : [],
  });
  render(<MedicalReports canUseReminders />);
  await screen.findByRole('list', { name: 'Summary' });
  fireEvent.click(screen.getAllByRole('button', { name: 'March blood work' })[0]);
  const picker = await screen.findByLabelText('Reminder list');
  expect(within(picker).queryByRole('option', { name: 'Read only' })).not.toBeInTheDocument();
  const add = screen.getByRole('button', { name: 'Add reminder' });
  expect(add).toBeDisabled();
  fireEvent.change(picker, { target: { value: '21' } });
  fireEvent.click(add);
  await waitFor(() => expect(calls.some((call) => call.url === '/api/reminders' && call.method === 'POST')).toBe(true));
  const body = JSON.parse(calls.find((call) => call.url === '/api/reminders' && call.method === 'POST').body);
  expect(body).toEqual(expect.objectContaining({ title: 'Follow-up appointment', list_id: 21 }));
});

test('retest reminders require and use a selected list', async () => {
  const flagged = { ...READINGS[0], value: '20', valueNum: 20 };
  const calls = mockApi({
    '/api/medical/readings': [flagged],
    '/api/reminder-lists': [{ id: 21, name: 'Private' }],
    '/api/reminders': (url, options) => options.method === 'POST' ? { id: 92 } : [],
  });
  render(<MedicalReports canUseReminders />);
  fireEvent.click(await screen.findByRole('button', { name: 'Set a retest reminder' }));
  const picker = await screen.findByLabelText('Reminder list');
  expect(screen.getByRole('button', { name: 'Add reminder' })).toBeDisabled();
  fireEvent.change(picker, { target: { value: '21' } });
  fireEvent.click(screen.getByRole('button', { name: 'Add reminder' }));
  await waitFor(() => expect(calls.some((call) => call.url === '/api/reminders' && call.method === 'POST')).toBe(true));
  const body = JSON.parse(calls.find((call) => call.url === '/api/reminders' && call.method === 'POST').body);
  expect(body).toEqual(expect.objectContaining({ title: 'Repeat lab test', list_id: 21 }));
});

test('confirming an extracted reading sends a verification', async () => {
  const calls = mockApi({ '/api/medical/readings/3': (url, options) => ({ ...READINGS[2], isVerified: true, method: options.method }) });
  render(<MedicalReports />);
  await screen.findByRole('list', { name: 'Summary' });
  fireEvent.click(screen.getAllByRole('button', { name: 'March blood work' })[0]);
  fireEvent.click(await screen.findByRole('button', { name: 'Confirm TSH' }));
  await waitFor(() => expect(calls.some((call) => call.url === '/api/medical/readings/3' && call.method === 'PUT'
    && call.body === JSON.stringify({ isVerified: true }))).toBe(true));
});

test('manual entry posts readings and requires a test name and result', async () => {
  const calls = mockApi({ '/api/medical/reports/manual': { ...OLDER, id: 12, sourceType: 'manual' } });
  render(<MedicalReports />);
  await screen.findByRole('list', { name: 'Summary' });
  fireEvent.click(screen.getByRole('button', { name: 'Manual readings' }));
  const dialog = screen.getByRole('dialog', { name: 'Manual readings' });
  fireEvent.change(within(dialog).getByLabelText('Test name'), { target: { value: 'Vitamin D' } });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Save readings' }));
  expect(within(dialog).getByRole('alert')).toHaveTextContent('enter both the test name and the result');
  fireEvent.change(within(dialog).getByLabelText('Result'), { target: { value: '32' } });
  fireEvent.change(within(dialog).getByLabelText('Unit'), { target: { value: 'ng/mL' } });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Save readings' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  const body = JSON.parse(calls.find((call) => call.url === '/api/medical/reports/manual').body);
  expect(body.readings).toEqual([expect.objectContaining({ testName: 'Vitamin D', value: '32', unit: 'ng/mL' })]);
  expect(body.title).toBe('Manual entry — Vitamin D');
});

test('sharing selected reports sends one share per report', async () => {
  const calls = mockApi({ '/api/medical/shares': (url, options) => (options.method === 'POST' ? { id: 1 } : []) });
  render(<MedicalReports />);
  await screen.findByRole('list', { name: 'Summary' });
  fireEvent.click(screen.getByRole('button', { name: 'Sharing' }));
  expect(screen.getByText('Your records are private')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Share records' }));
  const dialog = screen.getByRole('dialog', { name: 'Share medical records' });
  fireEvent.click(within(dialog).getByRole('checkbox', { name: 'March blood work' }));
  fireEvent.click(within(dialog).getByRole('button', { name: 'Share' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  const posts = calls.filter((call) => call.url === '/api/medical/shares' && call.method === 'POST');
  expect(posts.map((call) => JSON.parse(call.body))).toEqual([
    { userId: 7, familyMemberId: null, allowDownload: false, scope: 'report', reportId: 10 },
  ]);
});

test('shared records are labelled, read-only and kept apart from your own', async () => {
  mockApi();
  render(<MedicalReports />);
  await screen.findByRole('list', { name: 'Summary' });
  fireEvent.change(screen.getByLabelText('Showing records for'), { target: { value: '7:self' } });
  expect(await screen.findByText('Nothing shared yet')).toBeInTheDocument();
  expect(screen.getByText(/shared with you by/)).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Upload reports' })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Sharing' })).not.toBeInTheDocument();
  await waitFor(() => expect(global.fetch).toHaveBeenCalledWith(expect.stringContaining('/api/medical/readings?owner=7&member=self')));
});

test('records saved for a family member switch the page to that person', async () => {
  const MIRA = { key: '1:17', ownerUserId: 1, familyMemberId: 17, name: 'Mira', isOwn: true, sharedBy: null };
  let saved = false;
  mockApi({
    '/api/medical/family-members': [{ id: 17, name: 'Mira' }],
    '/api/medical/profiles': () => (saved ? [ME, MIRA] : [ME]),
    '/api/medical/reports/manual': () => { saved = true; return { ...OLDER, id: 12, familyMemberId: 17, sourceType: 'manual' }; },
  });
  render(<MedicalReports />);
  await screen.findByRole('list', { name: 'Summary' });
  fireEvent.click(screen.getByRole('button', { name: 'Manual readings' }));
  const dialog = screen.getByRole('dialog', { name: 'Manual readings' });
  expect(within(dialog).getByRole('option', { name: 'Me (my own records)' })).toBeInTheDocument();
  fireEvent.change(within(dialog).getByLabelText(/Whose report/), { target: { value: '17' } });
  fireEvent.change(within(dialog).getByLabelText('Test name'), { target: { value: 'TSH' } });
  fireEvent.change(within(dialog).getByLabelText('Result'), { target: { value: '2.1' } });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Save readings' }));
  await waitFor(() => expect(screen.getByLabelText('Showing records for')).toHaveValue('1:17'));
  expect(screen.getByText('Readings saved to Mira’s records.')).toBeInTheDocument();
});

test('health readings are grouped into panels with every date side by side', async () => {
  mockApi();
  render(<MedicalReports />);
  await screen.findByRole('list', { name: 'Summary' });
  fireEvent.click(screen.getByRole('button', { name: 'Health readings' }));
  const cbc = screen.getByRole('table', { name: 'Blood count (CBC): results over time' });
  expect(within(cbc).getByRole('columnheader', { name: 'Jan 5, 2023' })).toBeInTheDocument();
  const row = within(cbc).getByRole('button', { name: /Hemoglobin/ }).closest('tr');
  expect(within(row).getByText('12.9')).toBeInTheDocument();
  expect(within(row).getByText('13.5')).toBeInTheDocument();
  expect(within(row).getByText('+0.6 g/dL')).toBeInTheDocument();
  expect(screen.getByRole('table', { name: 'Thyroid: results over time' })).toBeInTheDocument();
});

test('notes can be added to a chart and are listed under it', async () => {
  const events = [];
  const calls = mockApi({
    '/api/medical/events': (url, options) => {
      if (options.method === 'POST') {
        const body = JSON.parse(options.body);
        events.push({ id: 1, isOwner: true, ...body });
        return events[0];
      }
      return events;
    },
  });
  render(<MedicalReports />);
  await screen.findByRole('list', { name: 'Summary' });
  fireEvent.click(screen.getByRole('button', { name: 'Health readings' }));
  const cbc = screen.getByRole('table', { name: 'Blood count (CBC): results over time' });
  fireEvent.click(within(cbc).getByRole('button', { name: /Hemoglobin/ }));
  fireEvent.click(screen.getByRole('button', { name: '+ Add a note to this chart' }));
  fireEvent.change(screen.getByLabelText('Date'), { target: { value: '2023-06-01' } });
  fireEvent.change(screen.getByLabelText('Note'), { target: { value: 'Started iron tablets' } });
  fireEvent.click(screen.getByRole('button', { name: 'Add note' }));
  const list = await screen.findByRole('list', { name: 'Notes on this chart' });
  expect(within(list).getByText('Started iron tablets')).toBeInTheDocument();
  const post = calls.find((call) => call.url.includes('/api/medical/events') && call.method === 'POST');
  expect(JSON.parse(post.body)).toEqual({ date: '2023-06-01', text: 'Started iron tablets', testKey: 'hemoglobin', familyMemberId: null });
});

test('a note on a chart can be edited', async () => {
  const events = [{ id: 1, isOwner: true, date: '2023-06-01', text: 'Started iron', testKey: 'hemoglobin' }];
  const calls = mockApi({
    '/api/medical/events': () => events,
    '/api/medical/events/1': (url, options) => {
      Object.assign(events[0], JSON.parse(options.body));
      return events[0];
    },
  });
  render(<MedicalReports />);
  await screen.findByRole('list', { name: 'Summary' });
  fireEvent.click(screen.getByRole('button', { name: 'Health readings' }));
  const cbc = screen.getByRole('table', { name: 'Blood count (CBC): results over time' });
  fireEvent.click(within(cbc).getByRole('button', { name: /Hemoglobin/ }));
  fireEvent.click(await screen.findByRole('button', { name: 'Edit note: Started iron' }));
  expect(screen.getByLabelText('Note')).toHaveValue('Started iron');
  fireEvent.change(screen.getByLabelText('Note'), { target: { value: 'Started iron tablets, 65 mg' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save note' }));
  const list = await screen.findByRole('list', { name: 'Notes on this chart' });
  expect(await within(list).findByText('Started iron tablets, 65 mg')).toBeInTheDocument();
  const put = calls.find((call) => call.url.includes('/api/medical/events/1') && call.method === 'PUT');
  expect(JSON.parse(put.body)).toEqual({ date: '2023-06-01', text: 'Started iron tablets, 65 mg', testKey: 'hemoglobin' });
});

test('visit summary lists recent results by panel', async () => {
  mockApi();
  render(<MedicalReports />);
  await screen.findByRole('list', { name: 'Summary' });
  fireEvent.click(screen.getByRole('button', { name: 'Visit summary' }));
  expect(screen.getByRole('heading', { name: 'Health summary — Me' })).toBeInTheDocument();
  expect(screen.getByRole('table', { name: 'Blood count (CBC): recent results' })).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'Questions for my doctor' })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: '← Back' }));
  expect(screen.getByRole('list', { name: 'Summary' })).toBeInTheDocument();
});

test('reports titled from their file name can be renamed from their results', async () => {
  const fileNamed = { ...REPORT, title: 'cbc' };
  const calls = mockApi({ '/api/medical/reports': (url) => (url.includes('trash=true') ? [] : [fileNamed, OLDER]) });
  render(<MedicalReports />);
  await screen.findByRole('list', { name: 'Summary' });
  fireEvent.click(screen.getByRole('button', { name: 'Reports' }));
  fireEvent.click(screen.getByRole('button', { name: 'Tidy titles & categories' }));
  const question = await answerConfirmation('Rename and categorize from the results read in each report?', 'Tidy reports');
  expect(question).toHaveTextContent('“cbc” → “Blood count (CBC), Thyroid · Mar 12, 2024”');
  await waitFor(() => expect(calls.some((call) => call.url.endsWith('/api/medical/reports/10') && call.method === 'PUT')).toBe(true));
  const put = calls.find((call) => call.url.endsWith('/api/medical/reports/10') && call.method === 'PUT');
  expect(JSON.parse(put.body)).toEqual({ title: 'Blood count (CBC), Thyroid · Mar 12, 2024' });
});

test('reading a file again replaces confirmed readings only after asking', async () => {
  const calls = mockApi({ '/api/medical/reports/10/process': { ...REPORT, status: 'review_required' } });
  render(<MedicalReports />);
  await screen.findByRole('list', { name: 'Summary' });
  fireEvent.click(screen.getByRole('button', { name: 'Reports' }));
  fireEvent.click(screen.getByRole('button', { name: 'March blood work' }));
  await screen.findByRole('heading', { name: 'March blood work', level: 2 });
  const processCalls = () => calls.filter((call) => call.url.includes('/process'));

  fireEvent.click(screen.getByRole('button', { name: 'Read again' }));
  const question = await answerConfirmation('Read the file again?', 'Cancel');
  expect(question).toHaveTextContent(/replaces all 2 readings .* including 1 you confirmed/);
  expect(processCalls()).toHaveLength(0);

  fireEvent.click(screen.getByRole('button', { name: 'Read again' }));
  await answerConfirmation('Read the file again?', 'Read again');
  await waitFor(() => expect(processCalls()).toHaveLength(1));
  expect(processCalls()[0].url).toMatch(/\/reports\/10\/process\?replace=1$/);
});

test('the health map opens a panel, and tests can be compared on one chart', async () => {
  mockApi();
  render(<MedicalReports />);
  const map = await screen.findByRole('region', { name: 'Health map' });
  const tile = within(map).getByRole('button', { name: /Blood count \(CBC\)/ });
  expect(tile).toHaveTextContent('All latest results in range');
  fireEvent.click(tile);
  expect(screen.getByRole('button', { name: 'By panel' })).toHaveAttribute('aria-pressed', 'true');
  const cbc = screen.getByRole('table', { name: 'Blood count (CBC): results over time' });
  expect(within(cbc).getByRole('img', { name: /Hemoglobin: 2 results from Jan 5, 2023 \(12\.9\) to Mar 12, 2024 \(13\.5\)/ })).toBeInTheDocument();
  expect(within(cbc).getByRole('img', { name: '13.5 g/dL is within the range 13.0 - 17.0' })).toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: 'Compare tests' }));
  fireEvent.click(screen.getByRole('button', { name: /^Hemoglobin/ }));
  expect(screen.getByRole('img', { name: 'Hemoglobin as a percentage of each report’s normal range' })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Show as table' }));
  const table = screen.getByRole('table', { name: 'Results as a percentage of each report’s normal range' });
  expect(within(table).getByText('13.5 g/dL')).toBeInTheDocument();
  expect(within(table).getByText('13% of range')).toBeInTheDocument();
});

test('trend chart points can be stepped through with the keyboard', async () => {
  mockApi();
  render(<MedicalReports />);
  await screen.findByRole('list', { name: 'Summary' });
  fireEvent.click(screen.getByRole('button', { name: 'Health readings' }));
  const cbc = screen.getByRole('table', { name: 'Blood count (CBC): results over time' });
  fireEvent.click(within(cbc).getByRole('button', { name: /Hemoglobin/ }));
  const latest = screen.getByRole('button', { name: '13.5 g/dL on Mar 12, 2024' });
  act(() => latest.focus());
  fireEvent.keyDown(latest, { key: 'ArrowLeft' });
  expect(document.querySelector('.med-chart-selected')).toHaveTextContent('12.9 g/dL on Jan 5, 2023');
  expect(document.activeElement).toHaveAttribute('aria-label', '12.9 g/dL on Jan 5, 2023');
});

test('the owner stars a report from its page, and starred reports lead the overview', async () => {
  const calls = mockApi({
    '/api/medical/reports': (url) => (url.includes('trash=true') || url.includes('owner=7') ? [] : [{ ...REPORT, isPinned: true }, OLDER]),
    '/api/medical/reports/10': (url, options) => (options.method === 'GET' || !options.method
      ? { ...REPORT, readings: [], versions: [REPORT.document], profileName: 'Me' } : { ...REPORT, isPinned: true }),
  });
  render(<MedicalReports />);
  expect(await screen.findByRole('heading', { name: 'Starred & recent' })).toBeInTheDocument();

  fireEvent.click(screen.getAllByRole('button', { name: 'March blood work' })[0]);
  fireEvent.click(await screen.findByRole('button', { name: 'Star' }));
  await waitFor(() => expect(calls.some((call) => call.url === '/api/medical/reports/10' && call.method !== 'GET'
    && JSON.parse(call.body).isPinned === true)).toBe(true));
});
