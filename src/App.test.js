import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import App from './App';
import UpcomingCelebration from './UpcomingCelebration';
import { answerConfirmation } from './confirmTestHelpers';

// The Today page loads data from every section as soon as the app opens; it
// has its own tests (TodayPage.test.js). Here a stand-in keeps each test's
// planned API responses for the page it is testing.
jest.mock('./TodayPage', () => {
  const { createElement: h } = require('react');
  return function TodayPageStandIn({ onOpenAccess }) {
    return h('section', { className: 'page-content today-page', 'aria-labelledby': 'today-heading' },
      h('header', { className: 'section-header introduction-hero today-hero' },
        h('h1', { id: 'today-heading' }, 'Today'),
        h('div', { className: 'welcome-art', 'aria-hidden': 'true' })),
      h('button', { type: 'button', onClick: onOpenAccess }, 'Your access'));
  };
});

const mainNav = () => within(screen.getByRole('navigation', { name: 'Main navigation' }));
const sidebarButton = (name) => mainNav().getByRole('button', { name, exact: true });
const familyTab = (name) => within(screen.getByRole('navigation', { name: 'Family sections' }))
  .getByRole('button', { name, exact: true });
async function openMedicalPage(button = sidebarButton('Medical')) {
  fireEvent.click(button);
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}
// "Your access" opens from the signed-in account at the foot of the sidebar.
const openYourAccess = async () => {
  fireEvent.click(within(await screen.findByRole('region', { name: 'Signed in' })).getByRole('button', { name: /your access/i }));
  return within(await screen.findByRole('dialog', { name: 'Your access' }));
};
const findSidebarButton = async (name) => within(await screen.findByRole('navigation', { name: 'Main navigation' }))
  .findByRole('button', { name, exact: true });


const savedMember = {
  id: 1,
  firstName: 'Asha',
  lastName: 'Shah',
  relationship: 'Self',
  gender: '',
  dateOfBirth: '',
  isDeceased: false,
  dateOfDeath: '',
  gujaratiBirthdayMonth: '',
  gujaratiBirthdayPaksha: '',
  gujaratiBirthdayTithi: '',
  gujaratiDeathMonth: '',
  gujaratiDeathPaksha: '',
  gujaratiDeathTithi: '',
  anniversaryDate: '',
  gujaratiAnniversaryMonth: '',
  gujaratiAnniversaryPaksha: '',
  gujaratiAnniversaryTithi: '',
  phone: '',
  email: '',
  address: '',
  parentIds: [],
  spouseIds: [],
};

function apiResponse(data, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    text: async () => JSON.stringify(data),
  };
}

function authenticatedResponse() {
  return apiResponse({ user: { id: 1, email: 'admin@example.com', role: 'super_admin' } });
}

function dateFromToday(days) {
  const date = new Date();
  date.setHours(12, 0, 0, 0);
  date.setDate(date.getDate() + days);
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0'),
  ].join('-');
}

beforeEach(() => {
  window.localStorage.clear();
  global.fetch = jest.fn((url) =>
    Promise.resolve(
      url === '/api/auth/me' ? authenticatedResponse() : apiResponse([])
    )
  );
});

afterEach(() => {
  jest.resetAllMocks();
});

// Main tab inside the Daily Planner (the Notes section also has a "Notes" sub-tab).
// A tab of Expenses. Gifts and Charity are sub-tabs of its Expenses tab (or
// main tabs for an account without the Expenses list); this opens that row.
function expensesTab(name) {
  const main = within(screen.getByRole('navigation', { name: 'FinTrack sections' }));
  const tab = main.queryByRole('button', { name, exact: true });
  if (tab) return tab;
  if (!screen.queryByRole('navigation', { name: 'Expense types' })) {
    fireEvent.click(main.getByRole('button', { name: 'Expenses', exact: true }));
  }
  return within(screen.getByRole('navigation', { name: 'Expense types' })).getByRole('button', { name, exact: true });
}
async function openExpensesTab(name) {
  fireEvent.click(await findSidebarButton('FinTrack'));
  fireEvent.click(expensesTab(name));
}

async function findNotesMainTab(name) {
  return within(await screen.findByRole('navigation', { name: 'Notes and reminders navigation' }))
    .getByRole('button', { name });
}

// Family opens on Generations; this opens its Members tab.
function openFamilyMembersTab() {
  fireEvent.click(within(screen.getByRole('navigation', { name: 'Family sections' })).getByRole('button', { name: 'Members' }));
}

async function renderOnFamilyMembers() {
  const view = render(<App />);
  fireEvent.click(await screen.findByRole('button', { name: 'Family', exact: true }));
  openFamilyMembersTab();
  return view;
}

test('shows the family illustration on the logo introduction, not the family page', async () => {
  const { container } = render(<App />);
  await screen.findByRole('heading', { name: 'Today', level: 1 });
  expect(container.querySelector('.introduction-hero .welcome-art')).toBeInTheDocument();
  fireEvent.click(sidebarButton('Family'));
  expect(container.querySelector('.welcome-art')).not.toBeInTheDocument();
  fireEvent.click(screen.getByLabelText('Family Tree introduction'));
  expect(container.querySelector('.introduction-hero .welcome-art')).toBeInTheDocument();
});

test('orders the main sections consistently in navigation and introduction', async () => {
  render(<App />);
  const nav = await screen.findByRole('navigation', { name: 'Main navigation' });
  const buttons = within(nav).getAllByRole('button');
  ['Family', 'Daily Planner', 'Documents Vault', 'Medical', 'FinTrack', 'Travel & Experiences', 'Restaurants',
    'User accounts'].forEach((name, index) => expect(buttons[index]).toHaveAccessibleName(name));
  expect(buttons).toHaveLength(8);

  await openYourAccess();
  const sections = within(screen.getByRole('dialog', { name: 'Your access' })).getByLabelText('Available sections');
  expect(within(sections).getAllByRole('heading', { level: 4 }).map((heading) => heading.textContent))
    .toEqual(['Family', 'Daily Planner', 'Documents Vault', 'Medical', 'FinTrack', 'Travel & Experiences',
      'Restaurants']);
  // FinTrack's parts each have their own access.
  expect(within(sections).getByRole('list', { name: 'FinTrack parts' }).textContent)
    .toBe('✓ Earnings, Savings & Expenses: available✓ Gifts: available✓ Charity: available');
  // Family lists its tabs the same way: members and hierarchy, then the household tabs.
  expect(within(sections).getByRole('list', { name: 'Family parts' }).textContent)
    .toBe('✓ Generations: available✓ Members: available'
      + '✓ Milestones: available✓ Go-to Contacts: available✓ Subscriptions: available');
  expect(within(sections).getByRole('list', { name: 'Travel & Experiences parts' }).textContent)
    .toBe('✓ Overview: available✓ Trips: available✓ Map: available'
      + '✓ Wishlist: available');
  // Restaurants opens with Travel access, and says so.
  expect(within(sections).getByText('Comes with Travel & Experiences access.')).toBeInTheDocument();
});

test('preserves section order for accounts with limited access', async () => {
  const user = { id: 2, role: 'user', email: 'family@example.com', accessPages: ['medical', 'charity', 'notes'] };
  global.fetch = jest.fn((url) => Promise.resolve(
    url === '/api/auth/me' ? apiResponse({ user }) : apiResponse([])
  ));
  render(<App />);
  const nav = await screen.findByRole('navigation', { name: 'Main navigation' });
  const buttons = within(nav).getAllByRole('button');
  expect(buttons).toHaveLength(4);
  // Charity access alone opens Expenses (its Charity tab).
  ['Family', 'Daily Planner', 'Medical', 'FinTrack']
    .forEach((name, index) => expect(buttons[index]).toHaveAccessibleName(name));
});

test('accounts without other section access can add milestones', async () => {
  const user = { id: 2, role: 'user', email: 'family@example.com', accessPages: [] };
  global.fetch = jest.fn((url) => Promise.resolve(
    url === '/api/auth/me' ? apiResponse({ user }) : apiResponse([])
  ));
  render(<App />);
  fireEvent.click(await screen.findByRole('button', { name: 'Family', exact: true }));
  // Without Family access, Family opens at Milestones and offers only the household tabs.
  await screen.findByText('No milestones yet');
  expect(within(screen.getByRole('navigation', { name: 'Family sections' })).getAllByRole('button')
    .map((button) => button.textContent)).toEqual(['Milestones', 'Go-to Contacts', 'Subscriptions']);
  expect(familyTab('Milestones')).toHaveAttribute('aria-pressed', 'true');
  expect(global.fetch).not.toHaveBeenCalledWith('/api/family-members');
  fireEvent.click(screen.getByRole('button', { name: 'Add milestone' }));
  expect(screen.getByRole('dialog', { name: 'Add milestone' })).toBeInTheDocument();
});

test('modules keep accessible page titles without repeated banners', async () => {
  const { container } = render(<App />);
  await screen.findByRole('heading', { name: 'Today', level: 1 });
  for (const [button, heading] of [
    ['Family', 'Family'],
    ['Medical', 'Medical reports'],
    ['FinTrack', 'FinTrack'],
    ['User accounts', 'User accounts'],
    ['Daily Planner', 'Daily Planner'],
  ]) {
    if (button === 'Medical') await openMedicalPage(sidebarButton(button));
    else fireEvent.click(screen.getByRole('button', { name: button, exact: true }));
    expect(await screen.findByRole('heading', { name: heading, level: 1 })).toHaveClass('visually-hidden');
    expect(container.querySelector('.page-content .section-header')).not.toBeInTheDocument();
  }
});

test('keeps Family navigation and breadcrumb without a repeated banner', async () => {
  const { container } = await renderOnFamilyMembers();
  expect(sidebarButton('Family')).toHaveAttribute('aria-current', 'page');
  expect(screen.getByRole('heading', { name: 'Family', level: 1 })).toHaveClass('visually-hidden');
  const crumbs = () => [...container.querySelectorAll('.breadcrumb li')].map((item) => item.textContent);
  expect(crumbs()).toEqual(['Home', 'Family', 'Members']);
  expect(within(screen.getByRole('navigation', { name: 'You are here' })).getByText('Members'))
    .toHaveAttribute('aria-current', 'page');
  expect(container.querySelector('#members .section-header')).not.toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: 'Generations' }));
  expect(crumbs()).toEqual(['Home', 'Family', 'Generations']);
  fireEvent.click(familyTab('Milestones'));
  expect(crumbs()).toEqual(['Home', 'Family', 'Milestones']);
  expect(familyTab('Milestones')).toHaveAttribute('aria-pressed', 'true');
  fireEvent.click(familyTab('Go-to Contacts'));
  expect(crumbs()).toEqual(['Home', 'Family', 'Go-to Contacts']);
  expect(familyTab('Go-to Contacts')).toHaveAttribute('aria-pressed', 'true');
  expect(await screen.findByRole('region', { name: 'Go-to Contacts' })).toBeInTheDocument();
  fireEvent.click(familyTab('Subscriptions'));
  expect(crumbs()).toEqual(['Home', 'Family', 'Subscriptions']);
  fireEvent.click(familyTab('Milestones'));
  expect(sidebarButton('Family')).toHaveAttribute('aria-current', 'page');
  await screen.findByText('No milestones yet');
  // The sidebar opens Family at its first tab, Generations.
  fireEvent.click(sidebarButton('Family'));
  expect(crumbs()).toEqual(['Home', 'Family', 'Generations']);
  await openMedicalPage();
  expect(screen.getByRole('heading', { name: 'Medical reports', level: 1 }))
    .toHaveClass('visually-hidden');
});

test('switches between family members, family graph, and milestones', async () => {
  global.fetch = jest.fn((url) => Promise.resolve(
    url === '/api/auth/me' ? authenticatedResponse() :
      url === '/api/family-members' ? apiResponse([{ ...savedMember, dateOfBirth: '2000-02-29' }]) :
        apiResponse([])
  ));
  await renderOnFamilyMembers();
  fireEvent.click(screen.getByRole('button', { name: 'Generations' }));
  expect(screen.getByRole('button', { name: 'Generations' })).toHaveAttribute('aria-pressed', 'true');
  expect(screen.getByRole('region', { name: 'Generations' })).toBeInTheDocument();
  fireEvent.click(familyTab('Milestones'));
  expect(await within(screen.getByRole('region', { name: 'Milestones' }))
    .findByText('No milestones yet')).toBeInTheDocument();
  expect(screen.queryByText("Asha Shah's birthday")).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: /add milestone/i })).toBeInTheDocument();
  fireEvent.click(sidebarButton('Family'));
  expect(screen.getByRole('region', { name: 'Generations' })).toBeInTheDocument();
  openFamilyMembersTab();
  expect(screen.getByRole('heading', { name: 'Your people' })).toBeInTheDocument();
  expect(screen.getByText('Feb 29, 2000')).toBeInTheDocument();
});

test('keeps the family count in the members list alongside the upcoming event', async () => {
  global.fetch = jest.fn((url) => Promise.resolve(
    url === '/api/auth/me' ? authenticatedResponse() :
      url === '/api/family-members'
        ? apiResponse([savedMember, { ...savedMember, id: 2, firstName: 'Rohan' }])
        : apiResponse([])
  ));
  await renderOnFamilyMembers();
  const people = await screen.findByRole('region', { name: 'Your people' });
  await within(people).findByText('2 people');
  expect(screen.queryByRole('region', { name: 'Family member count' })).not.toBeInTheDocument();
  expect(screen.getByRole('region', { name: 'Upcoming event' })).toBeInTheDocument();
  fireEvent.change(within(people).getByRole('searchbox'), { target: { value: 'Rohan' } });
  expect(within(people).getByText('1 person')).toBeInTheDocument();
});

test('sidebar opens the first tab of family, giving, accounts, and notes', async () => {
  await renderOnFamilyMembers();
  const sidebar = screen.getByRole('navigation', { name: 'Main navigation' });
  fireEvent.click(familyTab('Milestones'));
  await screen.findByText('No milestones yet');
  fireEvent.click(within(sidebar).getByRole('button', { name: 'Family', exact: true }));
  expect(screen.getByRole('button', { name: 'Generations' })).toHaveAttribute('aria-pressed', 'true');
  openFamilyMembersTab();
  await openMedicalPage(within(sidebar).getByRole('button', { name: 'Medical', exact: true }));
  fireEvent.click(within(sidebar).getByRole('button', { name: 'Family', exact: true }));
  expect(screen.getByRole('button', { name: 'Generations' })).toHaveAttribute('aria-pressed', 'true');

  fireEvent.click(within(sidebar).getByRole('button', { name: 'FinTrack' }));
  fireEvent.click(expensesTab('Charity'));
  expect(expensesTab('Charity')).toHaveAttribute('aria-pressed', 'true');
  fireEvent.click(within(sidebar).getByRole('button', { name: 'FinTrack' }));
  expect(expensesTab('Overview')).toHaveAttribute('aria-pressed', 'true');

  fireEvent.click(within(sidebar).getByRole('button', { name: 'User accounts' }));
  fireEvent.click(screen.getByRole('button', { name: 'Settings' }));
  fireEvent.click(within(sidebar).getByRole('button', { name: 'User accounts' }));
  expect(within(screen.getByRole('navigation', { name: 'Account management' }))
    .getByRole('button', { name: 'User accounts' })).toHaveAttribute('aria-pressed', 'true');

  fireEvent.click(within(sidebar).getByRole('button', { name: 'Daily Planner', exact: true }));
  fireEvent.click(await findNotesMainTab('Reminders'));
  fireEvent.click(within(sidebar).getByRole('button', { name: 'Daily Planner', exact: true }));
  await waitFor(() => expect(within(screen.getByRole('navigation', { name: 'Notes and reminders navigation' }))
    .getByRole('button', { name: 'Notebook' })).toHaveAttribute('aria-current', 'page'));
});

test('sidebar reset keeps unsaved note edits when saving fails', async () => {
  const note = { id: 1, title: 'Plans', content: 'Before', tags: [], is_pinned: true, updated_at: '2026-01-01' };
  global.fetch = jest.fn((url, options) => Promise.resolve(
    url === '/api/auth/me' ? authenticatedResponse()
      : options?.method === 'PUT' ? apiResponse({ error: 'Save failed' }, 503)
        : url === '/api/notes' ? apiResponse([note]) : apiResponse([])
  ));
  render(<App />);
  const sidebar = await screen.findByRole('navigation', { name: 'Main navigation' });
  fireEvent.click(within(sidebar).getByRole('button', { name: 'Daily Planner', exact: true }));
  await screen.findByText('Plans');
  fireEvent.click(await findNotesMainTab('Notes'));
  const content = await screen.findByRole('textbox', { name: 'Note content' });
  fireEvent.click(content);
  fireEvent.click(screen.getByText('Headings'));
  fireEvent.click(screen.getByRole('button', { name: 'Heading' }));
  fireEvent.click(within(sidebar).getByRole('button', { name: 'Family', exact: true }));
  expect(await screen.findByText('Failed to save note: Save failed')).toBeInTheDocument();
  expect(within(content).getByRole('heading', { name: 'Before' })).toBeInTheDocument();
  fireEvent.click(within(sidebar).getByRole('button', { name: 'Daily Planner', exact: true }));
  expect(await screen.findByText('Failed to save note: Save failed')).toBeInTheDocument();
  expect(within(content).getByRole('heading', { name: 'Before' })).toBeInTheDocument();
  expect(within(screen.getByRole('navigation', { name: 'Notes and reminders navigation' }))
    .getByRole('button', { name: 'Notes' })).toHaveAttribute('aria-current', 'page');
});

test('shows the family member empty state after loading members from the API', async () => {
  render(<App />);

  expect(
    await screen.findByRole('heading', { name: 'Today', level: 1 })
  ).toBeInTheDocument();
  fireEvent.click(sidebarButton('Family'));
  openFamilyMembersTab();
  expect(
    await screen.findByText(/your family story starts here/i)
  ).toBeInTheDocument();
  expect(screen.queryByLabelText('Select family workspace')).not.toBeInTheDocument();
  expect(screen.getByText('Super admin')).toBeInTheDocument();
  const userAccountsButton = screen.getByRole('button', { name: 'User accounts' });
  const familyMenuButton = sidebarButton('Family');
  // User accounts is an admin tool, listed after the family sections.
  expect(
    userAccountsButton.compareDocumentPosition(familyMenuButton) &
      Node.DOCUMENT_POSITION_PRECEDING
  ).toBeTruthy();
  const familyTabs = screen.getByRole('navigation', { name: 'Family sections' });
  expect(
    within(familyTabs).getByRole('button', { name: 'Members' })
  ).toBeInTheDocument();
  expect(
    within(familyTabs).getByRole('button', { name: 'Generations' })
  ).toBeInTheDocument();
  expect(within(familyTabs).getByRole('button', { name: 'Milestones' })).toBeInTheDocument();
  expect(
    screen.getByRole('button', { name: /add your first member/i })
  ).toBeInTheDocument();
  expect(global.fetch).toHaveBeenCalledWith('/api/family-members');
});

test.each([['Lavender', 'lavender'], ['Teal', 'teal'], ['Cobalt', 'cobalt']])('shows and updates the family name and %s theme from settings', async (label, theme) => {
  const user = {
    id: 1,
    email: 'admin@example.com',
    role: 'super_admin',
    workspaceId: 1,
    currentWorkspaceId: 1,
    familyName: 'Shah Family',
    theme: 'ocean',
  };
  global.fetch = jest.fn((url, options) => {
    if (url === '/api/auth/me') return Promise.resolve(apiResponse({ user }));
    if (url === '/api/super-admin/workspaces/1' && options?.method === 'PUT') {
      return Promise.resolve(apiResponse({
        id: 1,
        familyName: 'Another Family',
        theme,
      }));
    }
    return Promise.resolve(apiResponse([]));
  });

  render(<App />);

  expect(await screen.findByLabelText('Shah Family introduction')).toBeInTheDocument();
  expect(document.querySelector('.app-shell')).toHaveAttribute('data-theme', 'ocean');

  fireEvent.click(screen.getByRole('button', { name: 'User accounts' }));
  fireEvent.click(screen.getByRole('button', { name: 'Settings' }));
  fireEvent.change(screen.getByLabelText('Family name'), {
    target: { value: 'Another Family' },
  });
  expect(screen.getByText(label, { selector: '.account-theme-label' })).toBeVisible();
  fireEvent.click(screen.getByRole('radio', { name: label }));
  await waitFor(() => expect(document.querySelector('.app-shell')).toHaveAttribute('data-theme', theme));
  expect(screen.getByText('Previewing this theme. Save to apply it to your family.')).toBeVisible();
  expect(global.fetch).not.toHaveBeenCalledWith(
    '/api/super-admin/workspaces/1', expect.objectContaining({ method: 'PUT' })
  );
  fireEvent.click(screen.getByRole('button', { name: 'Save family appearance' }));
  expect(await screen.findByLabelText('Another Family introduction')).toBeInTheDocument();
  expect(document.querySelector('.app-shell')).toHaveAttribute('data-theme', theme);
  fireEvent.click(sidebarButton('Family'));
  expect(document.querySelector('.app-shell')).toHaveAttribute('data-theme', theme);
});

test('unsaved theme previews are limited to settings and do not survive leaving the page', async () => {
  const user = {
    id: 1, email: 'admin@example.com', role: 'super_admin', workspaceId: 1,
    currentWorkspaceId: 1, familyName: 'Family', theme: 'ocean',
  };
  global.fetch = jest.fn((url, options) => Promise.resolve(
    url === '/api/auth/me' ? apiResponse({ user })
      : options?.method === 'PUT' ? apiResponse({ error: 'Could not save appearance.' }, 503)
        : apiResponse([])
  ));
  render(<App />);
  fireEvent.click(await findSidebarButton('User accounts'));
  await waitFor(() => expect(screen.queryByText('Loading accounts…')).not.toBeInTheDocument());
  fireEvent.click(screen.getByRole('button', { name: 'Settings' }));
  fireEvent.click(screen.getByRole('radio', { name: 'Ruby' }));
  await waitFor(() => expect(document.querySelector('.app-shell')).toHaveAttribute('data-theme', 'ruby'));

  const tabs = within(screen.getByRole('navigation', { name: 'Account management' }));
  fireEvent.click(tabs.getByRole('button', { name: 'User accounts' }));
  await waitFor(() => expect(document.querySelector('.app-shell')).toHaveAttribute('data-theme', 'ocean'));
  fireEvent.click(tabs.getByRole('button', { name: 'Settings' }));
  await waitFor(() => expect(document.querySelector('.app-shell')).toHaveAttribute('data-theme', 'ruby'));
  fireEvent.click(screen.getByRole('button', { name: 'Save family appearance' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Could not save appearance.');
  expect(document.querySelector('.app-shell')).toHaveAttribute('data-theme', 'ruby');
  fireEvent.click(sidebarButton('Family'));
  await waitFor(() => expect(document.querySelector('.app-shell')).toHaveAttribute('data-theme', 'ocean'));
  fireEvent.click(sidebarButton('User accounts'));
  await waitFor(() => expect(screen.queryByText('Loading accounts…')).not.toBeInTheDocument());
  fireEvent.click(screen.getByRole('button', { name: 'Settings' }));
  expect(screen.getByRole('radio', { name: 'Ocean' })).toBeChecked();
  expect(document.querySelector('.app-shell')).toHaveAttribute('data-theme', 'ocean');
});

test('opens introduction from the logo and explains account module access', async () => {
  const user = {
    id: 2,
    email: 'family@example.com',
    role: 'user',
    familyName: 'Patel Family',
    accessPages: ['family'],
  };
  global.fetch = jest.fn((url) =>
    Promise.resolve(
      url === '/api/auth/me' ? apiResponse({ user }) : apiResponse([savedMember])
    )
  );
  render(<App />);

  fireEvent.click(await screen.findByLabelText('Patel Family introduction'));

  expect(
    await screen.findByRole('heading', { name: 'Today', level: 1 })
  ).toBeInTheDocument();
  // The home page points to "Your access", which lists every section.
  fireEvent.click(screen.getByRole('button', { name: 'Your access' }));
  const access = within(await screen.findByRole('dialog', { name: 'Your access' }));
  expect(access.getByRole('heading', { name: 'Family' }).parentElement)
    .toHaveTextContent('Available');
  expect(access.getByRole('heading', { name: 'Medical' }).parentElement)
    .toHaveTextContent('Ask your super admin');
  expect(access.getByRole('list', { name: 'FinTrack parts' }))
    .toHaveTextContent('Gifts: Ask your super admin');
  expect(access.getByRole('heading', { name: 'Family' }).closest('.your-access-group'))
    .toHaveAttribute('aria-label', 'Available sections');
  expect(access.getByRole('heading', { name: 'FinTrack' }).closest('.your-access-group'))
    .toHaveAttribute('aria-label', 'Sections to request');
  expect(access.getByRole('heading', { name: /You can open\s*1/ })).toBeInTheDocument();
  expect(access.getByRole('heading', { name: /Ask your super admin\s*6/ })).toBeInTheDocument();
  expect(access.getByText(/Ask your super admin to turn on the section you need/i))
    .toBeInTheDocument();
});

test('signed-in account actions open access, sharing, and help', async () => {
  global.fetch = jest.fn((url) => Promise.resolve(
    url === '/api/auth/me' ? authenticatedResponse()
      : url === '/api/section-shares' ? apiResponse({ sections: [], given: [], received: [], sectionInfo: {} })
        : apiResponse([])
  ));
  render(<App />);
  const account = within(await screen.findByRole('region', { name: 'Signed in' }));
  fireEvent.click(account.getByRole('button', { name: /your access/i }));
  fireEvent.click(within(await screen.findByRole('dialog', { name: 'Your access' })).getByRole('button', { name: 'Close form' }));
  fireEvent.click(account.getByRole('button', { name: /sharing/i }));
  fireEvent.click(within(await screen.findByRole('dialog', { name: 'Sharing' })).getByRole('button', { name: 'Close form' }));
  expect(account.getByRole('button', { name: 'Sign out' })).toBeInTheDocument();
  fireEvent.click(account.getByRole('button', { name: /help/i }));
  expect(await screen.findByRole('heading', { name: /how this site works/i, level: 1 })).toBeInTheDocument();
});

test('shows super admins that they manage module access themselves', async () => {
  const user = {
    id: 1,
    email: 'root@example.com',
    role: 'super_admin',
    accessPages: ['family', 'medical', 'gifts', 'charity'],
  };
  global.fetch = jest.fn((url) =>
    Promise.resolve(
      url === '/api/auth/me' ? apiResponse({ user }) : apiResponse([])
    )
  );
  render(<App />);

  const access = await openYourAccess();
  expect(access.getByText(/You manage section access for the accounts in your family tree/))
    .toBeInTheDocument();
  expect(access.queryByText('Ask for access')).not.toBeInTheDocument();
  expect(access.queryByText('Ask your super admin')).not.toBeInTheDocument();
});

test('lets admins view family information without edit controls', async () => {
  const adminUser = {
    id: 8,
    email: 'admin@example.com',
    role: 'admin',
    accessPages: ['family'],
  };
  global.fetch = jest.fn((url) =>
    Promise.resolve(
      url === '/api/auth/me'
        ? apiResponse({ user: adminUser })
        : url === '/api/family-members'
          ? apiResponse([savedMember])
          : apiResponse([])
    )
  );

  await renderOnFamilyMembers();

  expect(await screen.findByText('Asha Shah')).toBeInTheDocument();
  expect(screen.getByText('Only a super administrator can change family information.'))
    .toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /add family member/i })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Edit Asha Shah' })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Delete Asha Shah' })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Generations' }));
  fireEvent.click(screen.getByRole('button', { name: 'View family members' }));
  expect(screen.getByRole('heading', { name: 'Your people' })).toBeInTheDocument();
  fireEvent.click(familyTab('Milestones'));
  await screen.findByText('No milestones yet');
  expect(screen.getByRole('button', { name: /add milestone/i })).toBeInTheDocument();
});

test('requires a login before opening the family space', async () => {
  const user = { id: 2, email: 'family@example.com', role: 'user' };
  global.fetch = jest.fn((url) =>
    Promise.resolve(
      url === '/api/auth/me'
        ? apiResponse({ error: 'Authentication is required.' }, 401)
        : url === '/api/auth/login'
          ? apiResponse({ user })
          : apiResponse([])
    )
  );

  render(<App />);
  fireEvent.change(await screen.findByLabelText('Email address'), {
    target: { value: 'family@example.com' },
  });
  fireEvent.change(screen.getByLabelText('Password'), {
    target: { value: 'a-secure-family-password' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));

  expect(
    await screen.findByRole('button', { name: 'Family', exact: true })
  ).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'User accounts' })).not.toBeInTheDocument();
});

test('returns to sign in when the backend session expires', async () => {
  const user = { id: 2, email: 'family@example.com', role: 'user' };
  global.fetch = jest.fn((url) =>
    Promise.resolve(
      url === '/api/auth/me'
        ? apiResponse({ user })
        : apiResponse({ error: 'Authentication is required.' }, 401)
    )
  );

  render(<App />);

  expect(
    await screen.findByRole('heading', { name: 'Today', level: 1 })
  ).toBeInTheDocument();
  act(() => {
    window.dispatchEvent(new Event('shah-family-session-expired'));
  });
  expect(screen.getByRole('button', { name: 'Sign in' })).toBeInTheDocument();
});

test('shows only pages granted to a regular user', async () => {
  const user = {
    id: 2,
    email: 'family@example.com',
    role: 'user',
    accessPages: ['medical'],
  };
  global.fetch = jest.fn((url) =>
    Promise.resolve(
      url === '/api/auth/me' ? apiResponse({ user }) : apiResponse([])
    )
  );

  render(<App />);

  expect(
    await screen.findByRole('heading', { name: 'Today', level: 1 })
  ).toBeInTheDocument();
  await openMedicalPage();
  expect(await screen.findByRole('heading', { name: 'Medical reports' })).toBeInTheDocument();
  await waitFor(() => expect(screen.queryByText('Loading medical records…')).not.toBeInTheDocument());
  // Family is offered for its household tabs, without the family members.
  fireEvent.click(sidebarButton('Family'));
  await screen.findByText('No milestones yet');
  expect(screen.queryByRole('button', { name: 'Members' })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'FinTrack' })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Habits' })).not.toBeInTheDocument();
  expect(global.fetch).not.toHaveBeenCalledWith('/api/family-members');
});

test('opens notes for a super admin and loads its data', async () => {
  global.fetch = jest.fn((url) =>
    Promise.resolve(
      url === '/api/auth/me'
        ? authenticatedResponse()
        : url === '/api/notes'
          ? apiResponse([{ id: 1, title: 'Family plans', content: 'Hello', tags: [], is_pinned: false, updated_at: '2026-01-01' }])
          : apiResponse([])
    )
  );
  render(<App />);

  fireEvent.click(await findSidebarButton('Daily Planner'));
  fireEvent.click(await findNotesMainTab('Notes'));
  expect(await screen.findByRole('button', { name: /^Family plans/ })).toBeInTheDocument();
});

test('shows notes navigation only when granted and opens it for a notes-only user', async () => {
  const user = { id: 2, email: 'family@example.com', role: 'user', accessPages: ['notes'] };
  global.fetch = jest.fn((url) =>
    Promise.resolve(url === '/api/auth/me' ? apiResponse({ user }) : apiResponse([]))
  );
  render(<App />);

  fireEvent.click(await findSidebarButton('Daily Planner'));
  expect(await screen.findByRole('heading', { name: 'Daily Planner' })).toBeInTheDocument();
  expect(sidebarButton('Daily Planner')).toHaveAttribute('aria-current', 'page');
  fireEvent.click(await findNotesMainTab('Notes'));
  expect(await screen.findByText('No notes yet. Create one to get started!')).toBeInTheDocument();
});

test('reports a failed note save instead of closing the form', async () => {
  global.fetch = jest.fn((url, options) =>
    Promise.resolve(
      url === '/api/auth/me' ? authenticatedResponse()
        : url === '/api/notes' && options?.method === 'POST'
          ? apiResponse({ error: 'Could not save note.' }, 503)
          : apiResponse([])
    )
  );
  render(<App />);
  fireEvent.click(await findSidebarButton('Daily Planner'));
  fireEvent.click(await findNotesMainTab('Notes'));
  await screen.findByText('No notes yet. Create one to get started!');
  fireEvent.click(screen.getByRole('button', { name: 'Note' }));
  fireEvent.change(await screen.findByPlaceholderText('Note title'), { target: { value: 'Plans' } });
  expect((await screen.findAllByText('Failed to save note: Could not save note.', {}, { timeout: 3000 })).length)
    .toBeGreaterThan(0);
  expect(screen.getByPlaceholderText('Note title')).toHaveValue('Plans');
  expect(global.fetch).toHaveBeenCalledWith('/api/notes', expect.objectContaining({
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
  }));
});

test('keeps unsaved note edits when navigating away fails', async () => {
  const note = { id: 1, title: 'Plans', content: 'Before', tags: [], is_pinned: false, updated_at: '2026-01-01' };
  global.fetch = jest.fn((url, options) => Promise.resolve(
    url === '/api/auth/me' ? authenticatedResponse()
      : url === '/api/notes/1' && options?.method === 'PUT'
        ? apiResponse({ error: 'Could not save note.' }, 503)
        : url === '/api/notes' ? apiResponse([note]) : apiResponse([])
  ));
  render(<App />);
  fireEvent.click(await findSidebarButton('Daily Planner'));
  fireEvent.click(await findNotesMainTab('Notes'));
  await screen.findByRole('button', { name: /^Plans/ });
  const content = await screen.findByRole('textbox', { name: 'Note content' });
  fireEvent.click(content);
  fireEvent.click(screen.getByText('Headings'));
  fireEvent.click(screen.getByRole('button', { name: 'Heading' }));
  fireEvent.click(sidebarButton('Family'));
  expect(await screen.findByText('Failed to save note: Could not save note.')).toBeInTheDocument();
  expect(within(content).getByRole('heading', { name: 'Before' })).toBeInTheDocument();
});

test('shows only the gifts and charity modules granted to a regular user', async () => {
  const user = {
    id: 2,
    email: 'family@example.com',
    role: 'user',
    accessPages: ['gifts'],
  };
  global.fetch = jest.fn((url) =>
    Promise.resolve(
      url === '/api/auth/me' ? apiResponse({ user }) : apiResponse([])
    )
  );

  render(<App />);

  // Gifts access alone shows Expenses with only its Gifts tab.
  fireEvent.click(await findSidebarButton('FinTrack'));
  expect(expensesTab('Gifts')).toHaveAttribute('aria-pressed', 'true');
  expect(screen.queryByRole('button', { name: 'Overview' })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Charity' })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /record charity/i })).not.toBeInTheDocument();
  expect(await screen.findByRole('region', { name: 'Gifts' })).toBeInTheDocument();
  expect(global.fetch).not.toHaveBeenCalledWith('/api/charity-records');
  expect(global.fetch).not.toHaveBeenCalledWith('/api/family-members');
});

test('opens charity directly when it is the only giving section granted', async () => {
  const user = { id: 2, email: 'family@example.com', role: 'user', accessPages: ['charity'] };
  global.fetch = jest.fn((url) => Promise.resolve(
    url === '/api/auth/me' ? apiResponse({ user }) : apiResponse([])
  ));
  render(<App />);
  fireEvent.click(await findSidebarButton('FinTrack'));
  expect(await screen.findByRole('region', { name: 'Charity' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Charity' })).toHaveAttribute('aria-pressed', 'true');
  expect(screen.queryByRole('button', { name: 'Gifts', exact: true })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /record a gift/i })).not.toBeInTheDocument();
  expect(global.fetch).not.toHaveBeenCalledWith('/api/gifts');
  fireEvent.click(sidebarButton('FinTrack'));
  expect(screen.getByRole('button', { name: 'Charity' })).toHaveAttribute('aria-pressed', 'true');
});

test('shows the next upcoming birthday or wedding anniversary', async () => {
  const tomorrow = dateFromToday(1);
  const members = [
      {
        ...savedMember,
        firstName: 'Rohan',
        dateOfBirth: tomorrow,
        anniversaryDate: tomorrow,
      },
      {
        ...savedMember,
        id: 2,
        firstName: 'Asha',
        dateOfBirth: tomorrow,
      },
    ];
  global.fetch = jest.fn((url) =>
    Promise.resolve(
      url === '/api/auth/me' ? authenticatedResponse() : apiResponse(members)
    )
  );

  await renderOnFamilyMembers();

  await screen.findByText(
    'Birthday: Asha Shah & Rohan Shah · Wedding anniversary: Rohan Shah'
  );
  const upcomingCelebration = screen.getByRole('region', {
    name: 'Upcoming event',
  });
  const formattedDate = new Intl.DateTimeFormat('en', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${tomorrow}T00:00:00Z`));
  expect(upcomingCelebration).toHaveTextContent(formattedDate);
  expect(upcomingCelebration).toHaveTextContent(/\d+d \d+h \d+m \d{2}s/);
  expect(upcomingCelebration).toHaveTextContent(
    'Birthday: Asha Shah & Rohan Shah · Wedding anniversary: Rohan Shah'
  );
});

test('updates the upcoming event countdown every second', () => {
  jest.useFakeTimers();
  jest.setSystemTime(new Date(2026, 0, 1, 0, 0, 0));

  try {
    render(
      <UpcomingCelebration
        members={[{ ...savedMember, dateOfBirth: '2026-01-02' }]}
      />
    );

    const upcomingEvent = screen.getByRole('region', { name: 'Upcoming event' });
    expect(upcomingEvent).toHaveTextContent('1d 0h 0m 00s');

    act(() => {
      jest.advanceTimersByTime(1000);
    });

    expect(upcomingEvent).toHaveTextContent('0d 23h 59m 59s');
  } finally {
    jest.useRealTimers();
  }
});

test('labels move buttons without extra spaces when a member has no last name', async () => {
  const firstMember = { ...savedMember, id: 1, firstName: 'Asha', lastName: '' };
  const secondMember = { ...savedMember, id: 2, firstName: 'Rohan', lastName: '' };
  global.fetch = jest.fn()
    .mockResolvedValueOnce(authenticatedResponse())
    .mockResolvedValueOnce(apiResponse([firstMember, secondMember]));

  await renderOnFamilyMembers();
  const moveUp = await screen.findByRole('button', { name: 'Move Rohan up' });
  expect(moveUp).toHaveAttribute('aria-label', 'Move Rohan up');
  expect(screen.getByRole('button', { name: 'Move Asha down' }))
    .toHaveAttribute('aria-label', 'Move Asha down');
});

test('moves a family member and saves the reordered sequence', async () => {
  const firstMember = { ...savedMember, id: 1, firstName: 'Asha' };
  const secondMember = { ...savedMember, id: 2, firstName: 'Rohan' };
  global.fetch = jest.fn()
    .mockResolvedValueOnce(authenticatedResponse())
    .mockResolvedValueOnce(apiResponse([firstMember, secondMember]))
    .mockResolvedValueOnce(apiResponse([secondMember, firstMember]));

  const { container } = await renderOnFamilyMembers();
  fireEvent.click(await screen.findByRole('button', { name: 'Move Rohan Shah up' }));

  await waitFor(() =>
    expect(global.fetch).toHaveBeenLastCalledWith('/api/family-members/order', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ memberIds: [2, 1] }),
    })
  );
  await waitFor(() => {
    const names = [...container.querySelectorAll('.member-name strong')].map(
      (memberName) => memberName.textContent
    );
    expect(names).toEqual(['Rohan Shah', 'Asha Shah']);
  });
});

test('opens gifts from the Expenses tabs', async () => {
  render(<App />);

  await openExpensesTab('Gifts');

  expect(
    await screen.findByRole('heading', { name: 'Gifts by person' })
  ).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Gifts', exact: true })).toHaveAttribute('aria-pressed', 'true');
  expect(global.fetch).toHaveBeenCalledWith('/api/gifts');
});

test('does not leave or duplicate giving sections when navigating between family and gifts', async () => {
  const gift = {
    id: 8, recipientName: 'Maya Patel', recipientType: 'Friend',
    direction: 'Given', giftName: 'Photo album', occasion: '',
    dateGiven: '2025-11-12', amount: '', currency: '', notes: '',
  };
  global.fetch = jest.fn((url) => Promise.resolve(
    url === '/api/auth/me'
      ? apiResponse({ user: { id: 1, email: 'admin@example.com', role: 'super_admin', workspaceId: 1 } })
      : url === '/api/gifts' ? apiResponse([gift]) : apiResponse([])
  ));
  await renderOnFamilyMembers();
  const sidebar = screen.getByRole('navigation', { name: 'Main navigation' });
  for (let i = 0; i < 2; i += 1) {
    await openExpensesTab('Gifts');
    expect(await screen.findAllByRole('heading', { name: 'Gifts by person' })).toHaveLength(1);
    expect(await screen.findAllByRole('button', { name: /Maya Patel/ })).toHaveLength(1);
    fireEvent.click(within(sidebar).getByRole('button', { name: 'Family', exact: true }));
    openFamilyMembersTab();
    expect(screen.getByRole('heading', { name: 'Your people' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Gifts by person', hidden: true })).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'All charity records', hidden: true })).not.toBeInTheDocument();
  }
});

test('opens the charity tab from Expenses', async () => {
  render(<App />);

  await openExpensesTab('Charity');

  expect(
    await screen.findByRole('heading', { name: 'All charity records' })
  ).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Charity' })).toHaveAttribute('aria-pressed', 'true');
  expect(global.fetch).toHaveBeenCalledWith('/api/charity-records');
  fireEvent.click(screen.getByRole('button', { name: 'Gifts', exact: true }));
  expect(await screen.findByRole('heading', { name: 'Gifts by person' })).toBeInTheDocument();
});

test('records gifts and charity from their respective panels', async () => {
  render(<App />);
  await openExpensesTab('Gifts');
  await screen.findByText('No gifts logged yet');
  await waitFor(() => expect(global.fetch).toHaveBeenCalledWith('/api/charity-records'));
  expect(screen.getByRole('heading', { name: 'FinTrack', level: 1 })).toHaveClass('visually-hidden');
  const giftPanel = screen.getByRole('region', { name: 'Gifts by person' });
  const giftButton = within(giftPanel).getByRole('button', { name: /record a gift/i });
  expect(screen.queryByRole('button', { name: /record charity/i })).not.toBeInTheDocument();

  giftButton.focus();
  fireEvent.click(giftButton);
  expect(screen.getByRole('dialog', { name: 'Record a gift' })).toBeInTheDocument();
  fireEvent.keyDown(document, { key: 'Escape' });
  expect(giftButton).toHaveFocus();

  fireEvent.click(screen.getByRole('button', { name: 'Charity', exact: true }));
  expect(screen.getByRole('button', { name: 'Charity', exact: true })).toHaveAttribute('aria-pressed', 'true');
  expect(screen.queryByRole('button', { name: /record a gift/i })).not.toBeInTheDocument();
  const charityPanel = screen.getByRole('region', { name: 'All charity records' });
  const charityButton = within(charityPanel).getByRole('button', { name: /record charity/i });
  charityButton.focus();
  fireEvent.click(charityButton);
  expect(screen.getByRole('dialog', { name: 'Record charity' })).toBeInTheDocument();
  fireEvent.keyDown(document, { key: 'Escape' });
  expect(charityButton).toHaveFocus();

  fireEvent.click(screen.getByRole('button', { name: 'Gifts', exact: true }));
  expect(screen.getByRole('button', { name: 'Gifts', exact: true })).toHaveAttribute('aria-pressed', 'true');
  fireEvent.click(within(screen.getByRole('region', { name: 'Gifts by person' }))
    .getByRole('button', { name: /record a gift/i }));
  expect(screen.getByRole('dialog', { name: 'Record a gift' })).toBeInTheDocument();
});

test('opens the medical reports dashboard without any sample health data', async () => {
  render(<App />);

  await openMedicalPage(await findSidebarButton('Medical'));

  expect(
    await screen.findByRole('heading', { name: 'Medical reports' })
  ).toBeInTheDocument();
  expect(screen.getByLabelText('Showing records for')).toBeInTheDocument();
  expect(screen.getByText(/not medical advice/i)).toBeInTheDocument();
  await waitFor(() => expect(screen.queryByText('Loading medical records…')).not.toBeInTheDocument());
  expect(screen.queryByText(/spirometry|bronchodilator/i)).not.toBeInTheDocument();
});

test.each([
  ['Medical', 'Medical report sections', 'medical.tab', 'timeline', 'Timeline'],
  ['Travel & Experiences', 'Travel sections', 'travel.tab', 'trips', 'Trips'],
])('%s opens Overview on every sidebar click', async (section, navigation, storageKey, savedTab, otherTab) => {
  window.localStorage.setItem(`shahFamily.${storageKey}`, JSON.stringify(savedTab));
  global.fetch = jest.fn((url) => Promise.resolve(
    url === '/api/auth/me' ? authenticatedResponse()
      : url.startsWith('/api/travel/analytics') ? apiResponse({ summary: { trips: 0, restaurants: 0 }, recent: [] })
        : url === '/api/medical/categories' ? apiResponse({ defaults: [], custom: [] })
          : apiResponse([])
  ));
  render(<App />);
  fireEvent.click(await findSidebarButton(section));
  let tabs = within(await screen.findByRole('navigation', { name: navigation }));
  expect(tabs.getByRole('button', { name: 'Overview' })).toHaveAttribute('aria-pressed', 'true');

  fireEvent.click(tabs.getByRole('button', { name: otherTab }));
  expect(tabs.getByRole('button', { name: otherTab })).toHaveAttribute('aria-pressed', 'true');
  fireEvent.click(sidebarButton(section));
  expect(tabs.getByRole('button', { name: 'Overview' })).toHaveAttribute('aria-pressed', 'true');

  fireEvent.click(tabs.getByRole('button', { name: otherTab }));
  fireEvent.click(sidebarButton('Family'));
  fireEvent.click(sidebarButton(section));
  tabs = within(await screen.findByRole('navigation', { name: navigation }));
  expect(tabs.getByRole('button', { name: 'Overview' })).toHaveAttribute('aria-pressed', 'true');
});

test('medical search opens the matching profile and Reports, but a later sidebar click opens Overview', async () => {
  global.fetch = jest.fn((url) => Promise.resolve(
    url === '/api/auth/me' ? authenticatedResponse()
      : url === '/api/medical/profiles' ? apiResponse([
        { key: '1:self', ownerUserId: 1, familyMemberId: null, name: 'Me', isOwn: true },
        { key: '2:self', ownerUserId: 2, familyMemberId: null, name: 'Shared', isOwn: false },
      ])
        : url === '/api/medical/reports?owner=2&member=self' ? apiResponse([{ id: 1, title: 'Blood report', reportDate: '2026-01-02', tags: [] }])
        : url === '/api/medical/categories' ? apiResponse({ defaults: [], custom: [] })
          : apiResponse([])
  ));
  render(<App />);
  fireEvent.click(await screen.findByRole('button', { name: 'Search everything…' }));
  const search = within(screen.getByRole('dialog', { name: 'Search everything' }));
  fireEvent.change(search.getByRole('searchbox'), { target: { value: 'Blood' } });
  fireEvent.click(await search.findByRole('button', { name: /Blood report/ }));
  let tabs = within(await screen.findByRole('navigation', { name: 'Medical report sections' }));
  await waitFor(() => expect(tabs.getByRole('button', { name: 'Reports' })).toHaveAttribute('aria-pressed', 'true'));
  await waitFor(() => expect(screen.getByLabelText('Showing records for')).toHaveValue('2:self'));
  expect(await screen.findByRole('button', { name: 'Blood report' })).toBeInTheDocument();

  fireEvent.click(sidebarButton('Family'));
  fireEvent.click(sidebarButton('Medical'));
  tabs = within(await screen.findByRole('navigation', { name: 'Medical report sections' }));
  expect(tabs.getByRole('button', { name: 'Overview' })).toHaveAttribute('aria-pressed', 'true');
});

test.each([
  {
    inTrash: false,
    expectHabitShown: async () => {
      expect(await screen.findByRole('textbox', { name: 'Habit Drink water' })).toBeVisible();
      expect(screen.getByRole('list', { name: 'Health habits' })).toBeInTheDocument();
    },
  },
  {
    inTrash: true,
    expectHabitShown: async () => {
      expect(await screen.findByText('Drink water')).toBeInTheDocument();
    },
  },
])('habit search opens the matching view (finished: $inTrash) and does not hijack later Daily Planner navigation', async ({ inTrash, expectHabitShown }) => {
  const habit = {
    id: 7, name: 'Drink water', description: '', group_name: 'Health', schedule_type: 'daily',
    schedule_days: [], start_date: '2020-01-01', is_archived: inTrash, completed_dates: [dateFromToday(0)],
  };
  window.localStorage.setItem('shahFamily.habits.showCompleted', JSON.stringify(false));
  window.localStorage.setItem('shahFamily.habits.selectedList', JSON.stringify('Personal'));
  global.fetch = jest.fn((url) => Promise.resolve(
    url === '/api/auth/me' ? authenticatedResponse()
      : url === '/api/habits' ? apiResponse([habit])
        : url === '/api/medical/categories' ? apiResponse({ defaults: [], custom: [] })
          : apiResponse([])
  ));
  render(<App />);
  fireEvent.click(await screen.findByRole('button', { name: 'Search everything…' }));
  const dialog = within(screen.getByRole('dialog', { name: 'Search everything' }));
  fireEvent.change(dialog.getByRole('searchbox'), { target: { value: 'water' } });
  fireEvent.click(await dialog.findByRole('button', { name: /Drink water/ }));
  const tabs = within(await screen.findByRole('navigation', { name: 'Habits sections' }));
  expect(tabs.getByRole('button', { name: inTrash ? 'Finished' : 'All Habits' })).toHaveAttribute('aria-current', 'page');
  expect(await screen.findByLabelText('Search habits')).toHaveValue('Drink water');
  await expectHabitShown();
  fireEvent.click(sidebarButton('Family'));
  fireEvent.click(sidebarButton('Daily Planner'));
  expect(await findNotesMainTab('Notebook')).toHaveAttribute('aria-current', 'page');
  expect(screen.queryByRole('navigation', { name: 'Habits sections' })).not.toBeInTheDocument();
});

test('a cleared milestone search does not reappear after leaving and returning', async () => {
  global.fetch = jest.fn((url) => Promise.resolve(
    url === '/api/auth/me' ? authenticatedResponse()
      : url === '/api/important-dates' ? apiResponse([{ id: 8, title: 'Family reunion', date: '2024-01-02' }])
        : url === '/api/medical/categories' ? apiResponse({ defaults: [], custom: [] })
          : apiResponse([])
  ));
  render(<App />);
  fireEvent.click(await screen.findByRole('button', { name: 'Search everything…' }));
  const dialog = within(screen.getByRole('dialog', { name: 'Search everything' }));
  fireEvent.change(dialog.getByRole('searchbox'), { target: { value: 'reunion' } });
  fireEvent.click(await dialog.findByRole('button', { name: /Family reunion/ }));
  const search = await screen.findByPlaceholderText('Search by title, member, or date...');
  expect(search).toHaveValue('Family reunion');
  fireEvent.change(search, { target: { value: '' } });
  fireEvent.click(familyTab('Members'));
  fireEvent.click(familyTab('Milestones'));
  expect(await screen.findByPlaceholderText('Search by title, member, or date...')).toHaveValue('');
});

test('shows connected family members by generation in the family graph', async () => {
  const spouse = {
    ...savedMember,
    id: 2,
    firstName: 'Rohan',
    gender: 'Male',
    relationship: 'Spouse',
    spouseIds: [1],
  };
  const child = {
    ...savedMember,
    id: 3,
    firstName: 'Mira',
    gender: 'Female',
    relationship: 'Daughter',
    parentIds: [1, 2],
  };
  const sibling = {
    ...savedMember,
    id: 4,
    firstName: 'Akhil',
    gender: 'Male',
    relationship: 'Brother',
    parentIds: [1, 2],
  };
  global.fetch.mockResolvedValueOnce(authenticatedResponse());
  global.fetch.mockResolvedValueOnce(
    apiResponse([{ ...savedMember, spouseIds: [2] }, spouse, child, sibling])
  );

  const { container } = await renderOnFamilyMembers();
  fireEvent.click(await screen.findByRole('button', { name: /^generations$/i }));

  const graph = await screen.findByRole('group', { name: 'Family members arranged by generation' });
  expect(screen.getByRole('heading', { name: 'Generation 1' })).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'Generation 2' })).toBeInTheDocument();
  // Labels are worked out from the links, seen from the member marked "Self" (Asha),
  // so Akhil is her son even though his saved label says "Brother".
  const labelOf = (name) => within(graph).getByText(name).closest('[data-member-id]').querySelector('.family-graph-node-label').textContent;
  expect(labelOf('Asha Shah')).toBe('You');
  expect(labelOf('Rohan Shah')).toBe('Husband');
  expect(labelOf('Mira Shah')).toBe('Daughter');
  expect(labelOf('Akhil Shah')).toBe('Son');

  fireEvent.change(screen.getByRole('combobox', { name: 'Point of view' }), { target: { value: '3' } });
  expect(labelOf('Mira Shah')).toBe('You');
  expect(labelOf('Asha Shah')).toBe('Parent');
  expect(labelOf('Rohan Shah')).toBe('Father');
  expect(labelOf('Akhil Shah')).toBe('Brother');

  fireEvent.change(screen.getByRole('combobox', { name: 'Point of view' }), { target: { value: '' } });
  expect(labelOf('Akhil Shah')).toBe('Brother');
  expect(labelOf('Asha Shah')).toBe('Self');
  expect(screen.getByRole('img', { name: 'Parent, child, and spouse connections' }))
    .toBeInTheDocument();
  expect(container.querySelectorAll('.family-graph-parent-edge')).toHaveLength(1);
  expect(container.querySelectorAll('.family-graph-spouse-edge')).toHaveLength(1);
});

describe('interactive family graph', () => {
  const asha = { ...savedMember, gender: 'Female' };
  const rohan = { ...savedMember, id: 2, firstName: 'Rohan', gender: 'Male', relationship: '' };
  const mira = { ...savedMember, id: 3, firstName: 'Mira', gender: 'Female', relationship: '' };
  const married = [
    { ...asha, spouseIds: [2] }, { ...rohan, spouseIds: [1] }, mira,
  ];
  const spouseLink = { type: 'spouse', memberId: 1, relatedId: 2 };

  function mockApi(handlers) {
    global.fetch = jest.fn((url, options = {}) => {
      if (url === '/api/auth/me') return Promise.resolve(authenticatedResponse());
      const key = `${options.method || 'GET'} ${url.replace(/^.*\/api/, '/api')}`;
      const handler = handlers[key];
      if (!handler) return Promise.resolve(apiResponse([]));
      return Promise.resolve(typeof handler === 'function' ? handler(options) : handler);
    });
  }

  function linkCalls(method) {
    return global.fetch.mock.calls
      .filter(([url, options]) => url.endsWith('/api/family-members/links') && options?.method === method)
      .map(([, options]) => JSON.parse(options.body));
  }

  async function openGraph() {
    await renderOnFamilyMembers();
    fireEvent.click(await screen.findByRole('button', { name: /^generations$/i }));
    return screen.findByRole('region', { name: 'Family relationships' });
  }

  const card = (graph, name) => [...graph.querySelectorAll('[data-member-id]')]
    .find((node) => node.querySelector('strong').textContent === name);

  test('connects two people with Connect to… and undoes it', async () => {
    mockApi({
      'GET /api/family-members': apiResponse([asha, rohan, mira]),
      'POST /api/family-members/links': apiResponse({ members: married, links: [spouseLink] }, 201),
      'DELETE /api/family-members/links': apiResponse({ members: [asha, rohan, mira], links: [spouseLink] }),
    });
    const graph = await openGraph();
    // Nobody is linked yet, so everyone waits in the tray and there is no tree.
    const tray = screen.getByRole('region', { name: 'Not connected yet' });
    expect(within(tray).getAllByRole('button')).toHaveLength(3);
    expect(screen.queryByRole('group', { name: 'Family members arranged by generation' })).not.toBeInTheDocument();

    fireEvent.click(card(graph, 'Asha Shah'));
    const panel = screen.getByRole('complementary', { name: 'Asha Shah details' });
    expect(within(panel).getByText('You')).toBeInTheDocument();
    fireEvent.click(within(panel).getByRole('button', { name: 'Connect to…' }));
    expect(screen.getByRole('status')).toHaveTextContent('Choose who to connect with Asha Shah.');

    fireEvent.click(card(graph, 'Rohan Shah'));
    const dialog = screen.getByRole('dialog', { name: 'How are they related?' });
    fireEvent.click(within(dialog).getByRole('button', { name: /^Spouse/ }));

    expect(await screen.findByText('Asha Shah and Rohan Shah are now connected as spouses.')).toBeInTheDocument();
    expect(linkCalls('POST')).toEqual([spouseLink]);
    expect(screen.queryByRole('dialog', { name: 'How are they related?' })).not.toBeInTheDocument();
    expect(within(panel).getByRole('button', { name: 'Rohan Shah' })).toBeInTheDocument();
    expect(card(graph, 'Rohan Shah').querySelector('.family-graph-node-label')).toHaveTextContent('Husband');
    // Linked people move from the tray into the tree.
    const tree = screen.getByRole('group', { name: 'Family members arranged by generation' });
    expect(within(tree).getByText('Asha Shah')).toBeInTheDocument();
    expect(within(screen.getByRole('region', { name: 'Not connected yet' })).getAllByRole('button')).toHaveLength(1);

    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    await waitFor(() => expect(linkCalls('DELETE')).toEqual([spouseLink]));
    await waitFor(() => expect(within(panel).queryByRole('button', { name: 'Rohan Shah' })).not.toBeInTheDocument());
  });

  test('drags one person onto another and shows server errors in the dialog', async () => {
    mockApi({
      'GET /api/family-members': apiResponse([asha, rohan, mira]),
      'POST /api/family-members/links': apiResponse({ error: 'A person can have at most 2 parents.' }, 400),
    });
    const graph = await openGraph();
    const source = card(graph, 'Asha Shah');
    const target = card(graph, 'Mira Shah');
    const original = document.elementFromPoint;
    document.elementFromPoint = () => target;
    try {
      fireEvent.pointerDown(source, { clientX: 10, clientY: 10, button: 0 });
      fireEvent.pointerMove(source, { clientX: 80, clientY: 90 });
      expect(target).toHaveClass('family-graph-member-drop');
      fireEvent.pointerUp(source, { clientX: 80, clientY: 90 });
    } finally {
      document.elementFromPoint = original;
    }
    const dialog = screen.getByRole('dialog', { name: 'How are they related?' });
    expect(within(dialog).getByText('Asha Shah is Mira Shah’s parent')).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: /^Parent/ }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('A person can have at most 2 parents.');
    expect(linkCalls('POST')).toEqual([{ type: 'parent', memberId: 1, relatedId: 3 }]);
  });

  test('removes a link from the side panel with undo', async () => {
    mockApi({
      'GET /api/family-members': apiResponse(married),
      'DELETE /api/family-members/links': apiResponse({ members: [asha, rohan, mira], links: [spouseLink] }),
      'POST /api/family-members/links': apiResponse({ members: married, links: [spouseLink] }, 201),
    });
    const graph = await openGraph();
    fireEvent.click(card(graph, 'Asha Shah'));
    fireEvent.click(screen.getByRole('button', { name: 'Remove the spouse link between Asha Shah and Rohan Shah' }));
    expect(await screen.findByText('Removed the spouse link between Asha Shah and Rohan Shah.')).toBeInTheDocument();
    expect(linkCalls('DELETE')).toEqual([spouseLink]);
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    await waitFor(() => expect(linkCalls('POST')).toEqual([spouseLink]));
  });

  test('adds a child already linked to both parents', async () => {
    mockApi({ 'GET /api/family-members': apiResponse(married) });
    const graph = await openGraph();
    fireEvent.click(card(graph, 'Asha Shah'));
    fireEvent.click(screen.getByRole('button', { name: 'Add a child of Asha Shah' }));
    const form = screen.getByRole('dialog', { name: 'Add a family member' });
    expect(within(form).getByText(/Adding a child of Asha Shah/)).toBeInTheDocument();
    const parents = within(form).getByRole('group', { name: 'Parents' });
    expect(within(parents).getByRole('button', { name: 'Remove Asha Shah from parents' })).toBeInTheDocument();
    expect(within(parents).getByRole('button', { name: 'Remove Rohan Shah from parents' })).toBeInTheDocument();
    expect(within(parents).queryByRole('button', { name: 'Remove Mira Shah from parents' })).not.toBeInTheDocument();
    // Two parents is the limit, so the add menu is disabled.
    expect(within(parents).getByRole('combobox', { name: 'Add a parent' })).toBeDisabled();
  });

  test('opens a member in the graph from the members list', async () => {
    mockApi({ 'GET /api/family-members': apiResponse(married) });
    await renderOnFamilyMembers();
    fireEvent.click(await screen.findByRole('button', { name: 'Show Rohan Shah in the tree' }));
    expect(await screen.findByRole('complementary', { name: 'Rohan Shah details' })).toBeInTheDocument();
    // Opening the graph tab by hand later does not reselect him.
    fireEvent.click(screen.getByRole('button', { name: 'Members' }));
    fireEvent.click(screen.getByRole('button', { name: /^generations$/i }));
    expect(screen.queryByRole('complementary', { name: 'Rohan Shah details' })).not.toBeInTheDocument();
  });

  test('shows the tree relationship in the edit form and keeps Gujarati dates optional', async () => {
    mockApi({
      'GET /api/family-members': apiResponse([
        married[0],
        { ...married[1], gujaratiBirthdayMonth: 'Kartak', gujaratiBirthdayPaksha: 'Sud', gujaratiBirthdayTithi: 'Poonam' },
        mira,
      ]),
      'PUT /api/family-members/2': (options) => apiResponse({ ...rohan, ...JSON.parse(options.body), id: 2, spouseIds: [1] }),
    });
    await renderOnFamilyMembers();
    fireEvent.click(await screen.findByRole('button', { name: 'Edit Rohan Shah' }));
    const form = screen.getByRole('dialog', { name: 'Edit family member' });
    expect(within(form).getByText('Husband')).toBeInTheDocument();
    expect(within(form).getByText('Worked out from the family tree')).toBeInTheDocument();
    expect(within(form).queryByRole('combobox', { name: /relationship/i })).not.toBeInTheDocument();

    const toggle = within(form).getByLabelText('Add Gujarati calendar (tithi) dates');
    expect(toggle).toBeChecked();
    expect(within(form).getByLabelText('Gujarati birthday month')).toHaveValue('Kartak');
    fireEvent.click(toggle);
    expect(within(form).queryByLabelText('Gujarati birthday month')).not.toBeInTheDocument();
    expect(within(form).getByText(/Gujarati dates will be removed/)).toBeInTheDocument();
    fireEvent.click(within(form).getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(global.fetch.mock.calls.some(([url, options]) =>
      url.endsWith('/api/family-members/2') && options?.method === 'PUT')).toBe(true));
    const [, options] = global.fetch.mock.calls.find(([url, request]) =>
      url.endsWith('/api/family-members/2') && request?.method === 'PUT');
    const body = JSON.parse(options.body);
    expect(body.gujaratiBirthdayMonth).toBe('');
    expect(body.gujaratiBirthdayTithi).toBe('');
    expect(body.spouseIds).toEqual([1]);
  });

  test('lists people with no links in the tray, apart from the tree', async () => {
    mockApi({ 'GET /api/family-members': apiResponse([...married, { ...savedMember, id: 5, firstName: 'Neel', relationship: '' }]) });
    const graph = await openGraph();
    const tray = screen.getByRole('region', { name: 'Not connected yet' });
    expect(within(tray).getAllByRole('button').map((node) => node.querySelector('strong').textContent))
      .toEqual(['Mira Shah', 'Neel Shah']);
    const tree = screen.getByRole('group', { name: 'Family members arranged by generation' });
    expect(within(tree).queryByText('Neel Shah')).not.toBeInTheDocument();
    fireEvent.click(card(graph, 'Neel Shah'));
    expect(screen.getByRole('complementary', { name: 'Neel Shah details' })).toHaveTextContent('Not connected to anyone yet');
  });

  test('finds a person, highlights their line, and zooms', async () => {
    mockApi({ 'GET /api/family-members': apiResponse([...married.slice(0, 2), { ...mira, parentIds: [1, 2] },
      { ...savedMember, id: 4, firstName: 'Neel', relationship: '' }]) });
    const graph = await openGraph();
    fireEvent.change(screen.getByRole('searchbox', { name: 'Find a person in the hierarchy' }), { target: { value: 'mira' } });
    expect(screen.getByText('1 found')).toBeInTheDocument();
    expect(card(graph, 'Mira Shah')).toHaveClass('family-graph-member-match');
    fireEvent.submit(screen.getByRole('search'));
    expect(card(graph, 'Mira Shah')).toHaveAttribute('aria-pressed', 'true');
    expect(card(graph, 'Asha Shah')).not.toHaveClass('family-graph-member-dimmed');
    expect(card(graph, 'Neel Shah')).toHaveClass('family-graph-member-dimmed');
    const panel = screen.getByRole('complementary', { name: 'Mira Shah details' });
    expect(within(panel).getByRole('button', { name: 'Asha Shah' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Zoom in' }));
    expect(screen.getByRole('button', { name: 'Reset zoom to 100%' })).toHaveTextContent('125%');
    fireEvent.click(screen.getByRole('button', { name: 'Zoom out' }));
    fireEvent.click(screen.getByRole('button', { name: 'Zoom out' }));
    expect(screen.getByRole('button', { name: 'Reset zoom to 100%' })).toHaveTextContent('80%');

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('complementary', { name: 'Mira Shah details' })).not.toBeInTheDocument();
  });
});

test('orders family graph branches and members as Binal, Ankur, Palak, Akhil', async () => {
  const members = [
    { ...savedMember, id: 4, firstName: 'Mother', parentIds: [] },
    {
      ...savedMember,
      id: 6,
      firstName: 'Father-in-law',
      parentIds: [],
      spouseIds: [7],
    },
    {
      ...savedMember,
      id: 7,
      firstName: 'Mother-in-law',
      parentIds: [],
      spouseIds: [6],
    },
    {
      ...savedMember,
      id: 8,
      firstName: 'Binal',
      relationship: 'Sister-in-law',
      parentIds: [6, 7],
    },
    {
      ...savedMember,
      id: 1,
      firstName: 'Ankur',
      relationship: 'Spouse',
      parentIds: [6, 7],
      spouseIds: [3],
    },
    {
      ...savedMember,
      id: 3,
      firstName: 'Palak',
      parentIds: [4],
      spouseIds: [1],
    },
    {
      ...savedMember,
      id: 2,
      firstName: 'Akhil',
      relationship: 'Brother',
      parentIds: [4],
    },
  ];
  global.fetch.mockResolvedValueOnce(authenticatedResponse());
  global.fetch.mockResolvedValueOnce(apiResponse(members));

  const { container } = await renderOnFamilyMembers();
  fireEvent.click(await screen.findByRole('button', { name: /^generations$/i }));

  const childGeneration = container.querySelectorAll('.family-graph-generation')[1];
  const names = within(childGeneration)
    .getAllByRole('button')
    .map((card) => card.querySelector('strong').textContent);
  expect(names).toEqual(['Binal Shah', 'Ankur Shah', 'Palak Shah', 'Akhil Shah']);
  const parentEdges = [...container.querySelectorAll('.family-graph-parent-edge')];
  const spouseEdges = [...container.querySelectorAll('.family-graph-spouse-edge')];
  const graphContent = container.querySelector('.family-graph-content');
  const edgesSvg = container.querySelector('.family-graph-edges');
  expect(parentEdges).toHaveLength(2);
  expect(spouseEdges).toHaveLength(2);
  expect(spouseEdges.map((edge) => edge.getAttribute('d'))).toEqual(
    expect.arrayContaining(['M 118 86 H 134', 'M 244 258 H 260'])
  );
  expect(parentEdges[0].getAttribute('d')).toContain('M 126 132 V ');
  expect(parentEdges[0].getAttribute('d')).toContain('H 63 H 189');
  expect(parentEdges[1].getAttribute('d')).toContain('M 378 132 V ');
  expect(parentEdges[1].getAttribute('d')).toContain('H 315 H 441');
  expect(edgesSvg).toHaveAttribute('width', graphContent.style.width.replace('px', ''));
  expect(edgesSvg).toHaveAttribute('height', graphContent.style.height.replace('px', ''));
});

test('keeps spouse pairs adjacent and aligns parents above their children', async () => {
  const members = [
    { ...savedMember, id: 4, firstName: 'Panna', parentIds: [], spouseIds: [5] },
    { ...savedMember, id: 5, firstName: 'Parmanand', parentIds: [], spouseIds: [4] },
    {
      ...savedMember,
      id: 6,
      firstName: 'Jagruti',
      parentIds: [],
      spouseIds: [7],
    },
    {
      ...savedMember,
      id: 7,
      firstName: 'Satish',
      parentIds: [],
      spouseIds: [6],
    },
    {
      ...savedMember,
      id: 8,
      firstName: 'Binal',
      relationship: 'Sister-in-law',
      parentIds: [6, 7],
      spouseIds: [10],
    },
    {
      ...savedMember,
      id: 9,
      firstName: 'Niki',
      relationship: 'Sister-in-law',
      parentIds: [6, 7],
      spouseIds: [11],
    },
    {
      ...savedMember,
      id: 1,
      firstName: 'Ankur',
      relationship: 'Spouse',
      parentIds: [6, 7],
      spouseIds: [3],
    },
    {
      ...savedMember,
      id: 3,
      firstName: 'Palak',
      parentIds: [4, 5],
      spouseIds: [1],
    },
    {
      ...savedMember,
      id: 2,
      firstName: 'Akhil',
      relationship: 'Brother',
      parentIds: [4, 5],
    },
    {
      ...savedMember,
      id: 10,
      firstName: 'Arpan',
      relationship: 'Brother-in-law',
      parentIds: [],
      spouseIds: [8],
    },
    {
      ...savedMember,
      id: 11,
      firstName: 'Saurabh',
      relationship: 'Brother-in-law',
      parentIds: [],
      spouseIds: [9],
    },
  ];
  global.fetch.mockResolvedValueOnce(authenticatedResponse());
  global.fetch.mockResolvedValueOnce(apiResponse(members));

  const { container } = await renderOnFamilyMembers();
  fireEvent.click(await screen.findByRole('button', { name: /^generations$/i }));

  const generationTwo = container.querySelectorAll('.family-graph-generation')[1];
  const names = within(generationTwo)
    .getAllByRole('button')
    .map((card) => card.querySelector('strong').textContent);
  expect(names).toEqual([
    'Binal Shah',
    'Arpan Shah',
    'Niki Shah',
    'Saurabh Shah',
    'Ankur Shah',
    'Palak Shah',
    'Akhil Shah',
  ]);
  const spousePaths = [...container.querySelectorAll('.family-graph-spouse-edge')].map(
    (edge) => edge.getAttribute('d')
  );
  expect(spousePaths).toEqual(
    expect.arrayContaining([
      'M 118 258 H 134',
      'M 370 258 H 386',
      'M 622 258 H 638',
    ])
  );
  const parentEdges = [...container.querySelectorAll('.family-graph-parent-edge')];
  expect(parentEdges[1].getAttribute('d')).toContain('M 756 132 V ');
  expect(parentEdges[1].getAttribute('d')).toContain('H 693 H 819');
});

test('saves selected parents and spouses as member connections', async () => {
  const spouse = {
    ...savedMember,
    id: 2,
    firstName: 'Rohan',
    lastName: 'Patel',
    relationship: 'Spouse',
  };
  global.fetch
    .mockResolvedValueOnce(authenticatedResponse())
    .mockResolvedValueOnce(apiResponse([savedMember, spouse]))
    .mockResolvedValueOnce(apiResponse({
      ...savedMember,
      id: 3,
      firstName: 'Mira',
      relationship: 'Daughter',
      parentIds: [savedMember.id],
      spouseIds: [spouse.id],
    }));

  await renderOnFamilyMembers();
  fireEvent.click(await screen.findByRole('button', { name: /add family member/i }));
  fireEvent.change(screen.getByLabelText(/first name/i), {
    target: { value: 'Mira' },
  });
  fireEvent.change(screen.getByLabelText(/relationship/i), {
    target: { value: 'Daughter' },
  });
  const parents = screen.getByRole('group', { name: 'Parents' });
  expect(within(parents).getByText('None chosen')).toBeInTheDocument();
  fireEvent.change(within(parents).getByRole('combobox', { name: 'Add a parent' }), { target: { value: '1' } });
  expect(within(parents).getByRole('button', { name: 'Remove Asha Shah from parents' })).toBeInTheDocument();
  // A person already chosen is not offered again.
  expect(within(parents).queryByRole('option', { name: 'Asha Shah' })).not.toBeInTheDocument();
  const spouses = screen.getByRole('group', { name: 'Spouses' });
  fireEvent.change(within(spouses).getByRole('combobox', { name: 'Add a spouse' }), { target: { value: '2' } });
  fireEvent.click(screen.getByRole('button', { name: /save family member/i }));

  await waitFor(() => expect(global.fetch).toHaveBeenCalledTimes(3));
  expect(global.fetch).toHaveBeenLastCalledWith('/api/family-members', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: expect.stringContaining('"parentIds":[1],"spouseIds":[2]'),
  });
});

test('offers specific sibling, in-law, and extended-family relationships', async () => {
  await renderOnFamilyMembers();
  fireEvent.click(
    await screen.findByRole('button', { name: /add your first member/i })
  );

  for (const relationship of [
    'Brother',
    'Sister',
    'Brother-in-law',
    'Sister-in-law',
    'Father-in-law',
    'Mother-in-law',
    'Son-in-law',
    'Daughter-in-law',
    'Niece',
    'Nephew',
  ]) {
    expect(screen.getByRole('option', { name: relationship })).toBeInTheDocument();
  }
});

test('posts a family member to the API and displays the saved record', async () => {
  global.fetch
    .mockResolvedValueOnce(authenticatedResponse())
    .mockResolvedValueOnce(apiResponse([]))
    .mockResolvedValueOnce(
      apiResponse({
        ...savedMember,
        phone: '+1 555-0100',
        dateOfBirth: '1980-04-23',
        gujaratiBirthdayMonth: 'Kartak',
        gujaratiBirthdayPaksha: 'Sud',
        gujaratiBirthdayTithi: 'Poonam',
        isDeceased: true,
        dateOfDeath: '2000-02-20',
        gujaratiDeathMonth: 'Vaishakh',
        gujaratiDeathPaksha: 'Vad',
        gujaratiDeathTithi: 'Amas',
        anniversaryDate: '2005-05-15',
        gujaratiAnniversaryMonth: 'Vaishakh',
        gujaratiAnniversaryPaksha: 'Sud',
        gujaratiAnniversaryTithi: 'Poonam',
      })
    );

  await renderOnFamilyMembers();

  fireEvent.click(
    await screen.findByRole('button', { name: /add your first member/i })
  );
  fireEvent.change(screen.getByLabelText(/first name/i), {
    target: { value: 'Asha' },
  });
  fireEvent.change(screen.getByLabelText(/last name/i), {
    target: { value: 'Shah' },
  });
  fireEvent.change(screen.getByLabelText(/relationship/i), {
    target: { value: 'Self' },
  });
  fireEvent.change(screen.getByLabelText('Birthday', { exact: true }), {
    target: { value: '1980-04-23' },
  });
  expect(screen.queryByLabelText('Gujarati birthday month')).not.toBeInTheDocument();
  fireEvent.click(screen.getByLabelText('Add Gujarati calendar (tithi) dates'));
  fireEvent.change(screen.getByLabelText('Gujarati birthday month'), {
    target: { value: 'Kartak' },
  });
  fireEvent.change(screen.getByLabelText('Gujarati birthday paksha'), {
    target: { value: 'Sud' },
  });
  expect(screen.getByRole('option', { name: 'Poonam' })).toBeInTheDocument();
  expect(screen.queryByRole('option', { name: 'Amas' })).not.toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('Gujarati birthday tithi'), {
    target: { value: 'Poonam' },
  });
  fireEvent.change(screen.getByLabelText('Wedding Anniversary'), {
    target: { value: '2005-05-15' },
  });
  fireEvent.change(
    screen.getByLabelText('Gujarati wedding anniversary month'),
    { target: { value: 'Vaishakh' } }
  );
  fireEvent.change(
    screen.getByLabelText('Gujarati wedding anniversary paksha'),
    { target: { value: 'Sud' } }
  );
  fireEvent.change(
    screen.getByLabelText('Gujarati wedding anniversary tithi'),
    { target: { value: 'Poonam' } }
  );
  expect(screen.getByLabelText('Date of death')).not.toBeVisible();
  fireEvent.click(screen.getByRole('checkbox', {
    name: 'This person has passed away',
  }));
  expect(screen.getByLabelText('Date of death')).toBeVisible();
  fireEvent.change(screen.getByLabelText('Date of death'), {
    target: { value: '2000-02-20' },
  });
  fireEvent.change(screen.getByLabelText('Gujarati death month'), {
    target: { value: 'Vaishakh' },
  });
  fireEvent.change(screen.getByLabelText('Gujarati death paksha'), {
    target: { value: 'Vad' },
  });
  fireEvent.change(screen.getByLabelText('Gujarati death tithi'), {
    target: { value: 'Amas' },
  });
  expect(screen.getByLabelText('Country')).toHaveValue('IN');
  expect(screen.getByLabelText('Country code')).toHaveValue('+91');
  fireEvent.change(screen.getByLabelText('Country'), {
    target: { value: 'US' },
  });
  expect(screen.getByLabelText('Country code')).toHaveValue('+1');
  fireEvent.change(screen.getByLabelText(/phone number/i), {
    target: { value: '555-0100' },
  });
  fireEvent.click(screen.getByRole('button', { name: /save family member/i }));

  await waitFor(() => expect(global.fetch).toHaveBeenCalledTimes(3));
  expect(global.fetch).toHaveBeenLastCalledWith('/api/family-members', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      firstName: 'Asha',
      lastName: 'Shah',
      relationship: 'Self',
      parentIds: [],
      spouseIds: [],
      gender: '',
      dateOfBirth: '1980-04-23',
      gujaratiBirthdayMonth: 'Kartak',
      gujaratiBirthdayPaksha: 'Sud',
      gujaratiBirthdayTithi: 'Poonam',
      isDeceased: true,
      dateOfDeath: '2000-02-20',
      gujaratiDeathMonth: 'Vaishakh',
      gujaratiDeathPaksha: 'Vad',
      gujaratiDeathTithi: 'Amas',
      anniversaryDate: '2005-05-15',
      gujaratiAnniversaryMonth: 'Vaishakh',
      gujaratiAnniversaryPaksha: 'Sud',
      gujaratiAnniversaryTithi: 'Poonam',
      phone: '+1 555-0100',
      email: '',
      address: '',
    }),
  });
  expect(await screen.findByText('Asha Shah')).toBeInTheDocument();
  expect(screen.getByText('Kartak · Sud Poonam')).toBeInTheDocument();
  expect(screen.getByText('Vaishakh · Vad Amas')).toBeInTheDocument();
  expect(screen.getByText('Vaishakh · Sud Poonam')).toBeInTheDocument();
  const dateBlocks = screen
    .getByText('Asha Shah')
    .closest('.member-row')
    .querySelectorAll('.member-detail');
  expect(dateBlocks[0]).toHaveTextContent('BIRTHDAY');
  expect(dateBlocks[0]).toHaveTextContent(/\d+ years? old/);
  expect(dateBlocks[1]).toHaveTextContent('DEATH DATE');
  expect(dateBlocks[1]).toHaveTextContent(/\d+ years? ago/);
  expect(dateBlocks[2]).toHaveTextContent('WEDDING ANNIVERSARY');
  expect(dateBlocks[2]).toHaveTextContent(/\d+ years? married/);
  expect(dateBlocks[0].textContent.indexOf('Kartak')).toBeLessThan(
    dateBlocks[0].textContent.indexOf('Apr 23, 1980')
  );
  expect(dateBlocks[0].textContent.indexOf('Apr 23, 1980')).toBeLessThan(
    dateBlocks[0].textContent.indexOf('years old')
  );
  expect(dateBlocks[1].textContent.indexOf('Vaishakh')).toBeLessThan(
    dateBlocks[1].textContent.indexOf('Feb 20, 2000')
  );
  expect(dateBlocks[1].textContent.indexOf('Feb 20, 2000')).toBeLessThan(
    dateBlocks[1].textContent.indexOf('years ago')
  );
  expect(dateBlocks[2].textContent.indexOf('Vaishakh')).toBeLessThan(
    dateBlocks[2].textContent.indexOf('May 15, 2005')
  );
  expect(dateBlocks[2].textContent.indexOf('May 15, 2005')).toBeLessThan(
    dateBlocks[2].textContent.indexOf('years married')
  );
});

test('edits an existing family member through the API', async () => {
  const memberWithCountryCode = {
    ...savedMember,
    phone: '+44 20 1234 5678',
    gujaratiBirthdayMonth: 'Vaishakh',
    gujaratiBirthdayPaksha: 'Vad',
    gujaratiBirthdayTithi: 'Amas',
  };
  const updatedMember = { ...memberWithCountryCode, lastName: 'Patel' };
  global.fetch
    .mockResolvedValueOnce(authenticatedResponse())
    .mockResolvedValueOnce(apiResponse([memberWithCountryCode]))
    .mockResolvedValueOnce(apiResponse(updatedMember));

  await renderOnFamilyMembers();

  fireEvent.click(await screen.findByRole('button', { name: 'Edit Asha Shah' }));
  expect(screen.getByLabelText(/first name/i)).toHaveValue('Asha');
  expect(screen.getByLabelText(/last name/i)).toHaveValue('Shah');
  expect(screen.getByLabelText('Country')).toHaveValue('GB');
  expect(screen.getByLabelText('Country code')).toHaveValue('+44');
  expect(screen.getByLabelText(/phone number/i)).toHaveValue('20 1234 5678');
  expect(screen.getByLabelText('Gujarati birthday month')).toHaveValue('Vaishakh');
  expect(screen.getByLabelText('Gujarati birthday paksha')).toHaveValue('Vad');
  expect(screen.getByLabelText('Gujarati birthday tithi')).toHaveValue('Amas');
  fireEvent.change(screen.getByLabelText(/last name/i), {
    target: { value: 'Patel' },
  });
  fireEvent.click(screen.getByRole('button', { name: /save changes/i }));

  await waitFor(() => expect(global.fetch).toHaveBeenCalledTimes(3));
  expect(global.fetch).toHaveBeenLastCalledWith('/api/family-members/1', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      firstName: 'Asha',
      lastName: 'Patel',
      relationship: 'Self',
      parentIds: [],
      spouseIds: [],
      gender: '',
      dateOfBirth: '',
      gujaratiBirthdayMonth: 'Vaishakh',
      gujaratiBirthdayPaksha: 'Vad',
      gujaratiBirthdayTithi: 'Amas',
      isDeceased: false,
      dateOfDeath: '',
      gujaratiDeathMonth: '',
      gujaratiDeathPaksha: '',
      gujaratiDeathTithi: '',
      anniversaryDate: '',
      gujaratiAnniversaryMonth: '',
      gujaratiAnniversaryPaksha: '',
      gujaratiAnniversaryTithi: '',
      phone: '+44 20 1234 5678',
      email: '',
      address: '',
    }),
  });
  expect(await screen.findByText('Asha Patel')).toBeInTheDocument();
  expect(screen.queryByText('Asha Shah')).not.toBeInTheDocument();
  const dateBlocks = screen
    .getByText('Asha Patel')
    .closest('.member-row')
    .querySelectorAll('.member-detail');
  expect(dateBlocks[0]).toHaveTextContent('Vaishakh · Vad Amas');
  expect(dateBlocks[1]).toBeEmptyDOMElement();
  expect(dateBlocks[2]).toBeEmptyDOMElement();
});

test('moves a family member to Trash through the API after confirmation', async () => {
  const member = { ...savedMember };
  global.fetch
    .mockResolvedValueOnce(authenticatedResponse())
    .mockResolvedValueOnce(apiResponse([member]))
    .mockResolvedValueOnce(apiResponse({ id: member.id }));

  await renderOnFamilyMembers();
  fireEvent.click(await screen.findByRole('button', { name: 'Delete Asha Shah' }));
  const question = await answerConfirmation('Move Asha Shah to Trash?', 'Move to Trash');
  expect(question).toHaveTextContent('They will be removed from the family list.');

  expect(
    await screen.findByText(/your family story starts here/i)
  ).toBeInTheDocument();
  expect(screen.getByRole('status')).toHaveTextContent('Asha Shah was moved to Trash.');
  expect(global.fetch).toHaveBeenLastCalledWith('/api/family-members/1', {
    method: 'DELETE',
  });
});

test('opens an edit form when the API returns a null phone number', async () => {
  global.fetch.mockResolvedValueOnce(authenticatedResponse());
  global.fetch.mockResolvedValueOnce(
    apiResponse([{ ...savedMember, phone: null }])
  );

  await renderOnFamilyMembers();
  fireEvent.click(await screen.findByRole('button', { name: 'Edit Asha Shah' }));

  expect(screen.getByLabelText(/phone number/i)).toHaveValue('');
});

test('keeps the form open and displays an API error when saving fails', async () => {
  global.fetch
    .mockResolvedValueOnce(authenticatedResponse())
    .mockResolvedValueOnce(apiResponse([savedMember]))
    .mockResolvedValueOnce(
      apiResponse({ error: 'Could not save family member to the database.' }, 503)
    );

  await renderOnFamilyMembers();
  fireEvent.click(
    await screen.findByRole('button', { name: /add family member/i })
  );
  fireEvent.change(screen.getByLabelText(/first name/i), {
    target: { value: 'Asha' },
  });
  fireEvent.click(screen.getByRole('button', { name: /save family member/i }));

  expect(await screen.findByRole('alert')).toHaveTextContent(
    /could not save family member to the database/i
  );
  expect(screen.getByRole('dialog')).toBeInTheDocument();
  expect(screen.getByLabelText(/first name/i)).toHaveValue('Asha');
  expect(screen.getByRole('button', { name: 'Edit Asha Shah' })).toBeInTheDocument();
});

test('shows the HTTP status when the API returns an empty error response', async () => {
  global.fetch
    .mockResolvedValueOnce(authenticatedResponse())
    .mockResolvedValueOnce(apiResponse([]))
    .mockResolvedValueOnce({
      ok: false,
      status: 500,
      text: async () => '',
    });

  await renderOnFamilyMembers();
  fireEvent.click(
    await screen.findByRole('button', { name: /add your first member/i })
  );
  fireEvent.change(screen.getByLabelText(/first name/i), {
    target: { value: 'Asha' },
  });
  fireEvent.click(screen.getByRole('button', { name: /save family member/i }));

  expect(await screen.findByRole('alert')).toHaveTextContent(
    /server returned http 500 with an empty response/i
  );
  expect(screen.getByRole('dialog')).toBeInTheDocument();
});

test('validates required name, email, phone, and future birthday before saving', async () => {
  await renderOnFamilyMembers();
  fireEvent.click(
    await screen.findByRole('button', { name: /add your first member/i })
  );
  fireEvent.change(screen.getByLabelText(/first name/i), {
    target: { value: '   ' },
  });
  fireEvent.change(screen.getByLabelText(/email/i), {
    target: { value: 'not-an-email' },
  });
  fireEvent.change(screen.getByLabelText(/phone/i), {
    target: { value: '123-45' },
  });
  fireEvent.change(screen.getByLabelText('Birthday', { exact: true }), {
    target: { value: '2999-01-01' },
  });
  fireEvent.click(screen.getByRole('button', { name: /save family member/i }));

  expect(await screen.findByText('First name is required.')).toBeInTheDocument();
  expect(screen.getByText(/enter a valid email address/i)).toBeInTheDocument();
  expect(screen.getByText(/phone number with 7–15 digits/i)).toBeInTheDocument();
  expect(screen.getByText(/birthday cannot be in the future/i)).toBeInTheDocument();
  expect(global.fetch).toHaveBeenCalledTimes(2);
});

test('requires a country when a phone number is entered', async () => {
  await renderOnFamilyMembers();
  fireEvent.click(
    await screen.findByRole('button', { name: /add your first member/i })
  );
  fireEvent.change(screen.getByLabelText(/first name/i), {
    target: { value: 'Asha' },
  });
  fireEvent.change(screen.getByLabelText('Country'), {
    target: { value: '' },
  });
  fireEvent.change(screen.getByLabelText(/phone number/i), {
    target: { value: '555-0100' },
  });
  fireEvent.click(screen.getByRole('button', { name: /save family member/i }));

  expect(
    await screen.findByText(/choose a country to add its calling code/i)
  ).toBeInTheDocument();
  expect(global.fetch).toHaveBeenCalledTimes(2);
});

test('each side navigation item opens its first section', async () => {
  render(<App />);
  const nav = await screen.findByRole('navigation', { name: 'Main navigation' });
  const go = (name) => fireEvent.click(within(nav).getByRole('button', { name }));

  // Daily Planner: one entry for Notebook, Notes, Reminders and Habits. It opens its
  // first tab (Notebook), stays marked while any tab is open, and goes back to Notebook from Habits.
  go('Daily Planner');
  expect(await findNotesMainTab('Notebook')).toHaveAttribute('aria-current', 'page');
  fireEvent.click(await findNotesMainTab('Habits'));
  await waitFor(async () => expect(await findNotesMainTab('Habits')).toHaveAttribute('aria-current', 'page'));
  expect(within(nav).getByRole('button', { name: 'Daily Planner' })).toHaveAttribute('aria-current', 'page');
  go('Daily Planner');
  await waitFor(async () => expect(await findNotesMainTab('Notebook')).toHaveAttribute('aria-current', 'page'));

  // Family: Milestones, then back to its first tab, Generations.
  go('Family');
  await screen.findByRole('button', { name: 'Generations' });
  fireEvent.click(familyTab('Milestones'));
  await screen.findByText('No milestones yet');
  go('Family');
  expect(screen.getByRole('button', { name: 'Generations' })).toHaveAttribute('aria-pressed', 'true');

  // Expenses: Charity, then back to the overview.
  go('FinTrack');
  fireEvent.click(expensesTab('Charity'));
  expect(expensesTab('Charity')).toHaveAttribute('aria-pressed', 'true');
  go('FinTrack');
  expect(expensesTab('Overview')).toHaveAttribute('aria-pressed', 'true');
});

test('Your access lists every sidebar section, in the same order, icons and colors', async () => {
  render(<App />);
  const nav = await screen.findByRole('navigation', { name: 'Main navigation' });
  const signature = (element) => {
    const badge = element.querySelector('.icon-badge');
    return `${badge.textContent}|${[...badge.classList].find((name) => name.startsWith('icon-badge-'))}`;
  };
  const navButtons = within(nav).getAllByRole('button');
  const colors = navButtons.map((button) => [...button.querySelector('.icon-badge').classList]
    .find((name) => name.startsWith('icon-badge-')));
  expect(new Set(colors).size).toBe(navButtons.length);
  // User accounts is an admin tool, not a family section.
  const navItems = navButtons.filter((button) => button.title !== 'User accounts');
  await openYourAccess();
  const cards = within(within(screen.getByRole('dialog', { name: 'Your access' })).getByLabelText('Available sections'))
    .getAllByRole('article');
  expect(cards.map(signature)).toEqual(navItems.map(signature));
  expect(cards.map((card) => card.querySelector('h4').textContent)).toEqual(navItems.map((button) => button.title));
});

test('Notes, Reminders and Habits come together with Notes access', async () => {
  const user = { id: 2, role: 'user', email: 'notes@example.com', accessPages: ['notes'] };
  global.fetch = jest.fn((url) => Promise.resolve(url === '/api/auth/me' ? apiResponse({ user }) : apiResponse([])));
  render(<App />);
  const access = await openYourAccess();
  expect(within(access.getByLabelText('Available sections')).getAllByRole('heading', { level: 4 })
    .map((heading) => heading.textContent)).toEqual(['Family', 'Daily Planner']);
  expect(within(access.getByLabelText('Sections to request')).getAllByRole('heading', { level: 4 })
    .map((heading) => heading.textContent)).toEqual(['Documents Vault', 'Medical', 'FinTrack', 'Travel & Experiences',
    'Restaurants']);
  // Family opens for its household tabs; the members and the hierarchy need Family access.
  expect(access.getByRole('list', { name: 'Family parts' }).textContent)
    .toBe('– Generations: Ask your super admin– Members: Ask your super admin'
      + '✓ Milestones: available✓ Go-to Contacts: available✓ Subscriptions: available');
});

test('a charity-only account sees FinTrack in the sidebar and in Your access, with only Charity', async () => {
  const user = { id: 2, role: 'user', email: 'giver@example.com', accessPages: ['charity'] };
  global.fetch = jest.fn((url) => Promise.resolve(url === '/api/auth/me' ? apiResponse({ user }) : apiResponse([])));
  render(<App />);
  const nav = await screen.findByRole('navigation', { name: 'Main navigation' });
  expect(within(nav).getAllByRole('button').map((button) => button.title)).toEqual(['Family', 'FinTrack']);
  const access = await openYourAccess();
  expect(within(access.getByLabelText('Available sections')).getAllByRole('heading', { level: 4 })
    .map((heading) => heading.textContent)).toEqual(['Family', 'FinTrack']);
  expect(access.getByRole('list', { name: 'FinTrack parts' }).textContent)
    .toBe('– Earnings, Savings & Expenses: Ask your super admin– Gifts: Ask your super admin✓ Charity: available');
});

test('Gifts and Charity are sub-tabs of the Expenses tab', async () => {
  render(<App />);
  fireEvent.click(await findSidebarButton('FinTrack'));
  const main = within(screen.getByRole('navigation', { name: 'FinTrack sections' }));
  expect(main.queryByRole('button', { name: 'Gifts', exact: true })).toBeNull();
  expect(screen.queryByRole('navigation', { name: 'Expense types' })).toBeNull();
  fireEvent.click(main.getByRole('button', { name: 'Expenses', exact: true }));
  const types = within(screen.getByRole('navigation', { name: 'Expense types' }));
  expect(types.getAllByRole('button').map((button) => button.textContent)).toEqual(['Expenses', 'Gifts', 'Charity']);
  expect(types.getByRole('button', { name: 'Expenses' })).toHaveAttribute('aria-pressed', 'true');
  fireEvent.click(types.getByRole('button', { name: 'Gifts' }));
  expect(await screen.findByRole('heading', { name: 'Gifts by person' })).toBeInTheDocument();
  expect(main.getByRole('button', { name: 'Expenses', exact: true })).toHaveAttribute('aria-pressed', 'true');
});

describe('workspace shortcuts', () => {
  test('stars the open section to the top of the sidebar, per account, and unstars it', async () => {
    render(<App />);
    await screen.findByRole('heading', { name: 'Today', level: 1 });
    // Home is not a section, so it cannot be starred.
    expect(screen.queryByRole('button', { name: 'Favorite' })).not.toBeInTheDocument();
    fireEvent.click(sidebarButton('Daily Planner'));
    const star = await screen.findByRole('button', { name: 'Favorite', pressed: false });
    fireEvent.click(star);
    expect(star).toHaveAttribute('aria-pressed', 'true');
    expect(mainNav().getAllByRole('button')[0]).toHaveAccessibleName('Daily Planner');
    expect(mainNav().getByText('FAVORITES')).toBeInTheDocument();
    expect(JSON.parse(window.localStorage.getItem('shahFamily.favoriteSections'))).toEqual({ 1: ['notes'] });

    fireEvent.click(star);
    expect(star).toHaveAttribute('aria-pressed', 'false');
    expect(mainNav().queryByText('FAVORITES')).not.toBeInTheDocument();
    expect(mainNav().getAllByRole('button')[0]).toHaveAccessibleName('Family');
  });

  test('the top bar Share button opens sharing for the section you are in', async () => {
    render(<App />);
    await screen.findByRole('heading', { name: 'Today', level: 1 });
    // Home is not a section, so there is nothing to share from here.
    expect(screen.queryByRole('button', { name: /^Share / })).not.toBeInTheDocument();
    fireEvent.click(sidebarButton('Daily Planner'));
    fireEvent.click(await screen.findByRole('button', { name: 'Share Daily Planner' }));
    expect(await screen.findByRole('dialog', { name: 'Share Daily Planner' })).toBeInTheDocument();
  });

  test('another account on the same browser does not get someone else\'s favorites', async () => {
    window.localStorage.setItem('shahFamily.favoriteSections', JSON.stringify({ 7: ['notes'] }));
    render(<App />);
    await screen.findByRole('heading', { name: 'Today', level: 1 });
    expect(mainNav().queryByText('FAVORITES')).not.toBeInTheDocument();
    expect(mainNav().getAllByRole('button')[0]).toHaveAccessibleName('Family');
  });

  test('collapses the sidebar to icons, keeps the section names for screen readers, and remembers it', async () => {
    const { container, unmount } = render(<App />);
    await screen.findByRole('heading', { name: 'Today', level: 1 });
    const toggle = screen.getByRole('button', { name: 'Collapse sidebar', pressed: false });
    fireEvent.click(toggle);
    expect(container.querySelector('.app-shell')).toHaveClass('sidebar-collapsed');
    expect(toggle).toHaveAttribute('aria-pressed', 'true');
    expect(sidebarButton('Family')).toBeInTheDocument();
    unmount();

    const { container: again } = render(<App />);
    await screen.findByRole('heading', { name: 'Today', level: 1 });
    expect(again.querySelector('.app-shell')).toHaveClass('sidebar-collapsed');
  });

  test('Quick Add offers only what the account can create', async () => {
    const user = { id: 2, email: 'family@example.com', role: 'user', accessPages: ['medical'] };
    global.fetch = jest.fn((url) => Promise.resolve(url === '/api/auth/me' ? apiResponse({ user }) : apiResponse([])));
    render(<App />);
    await screen.findByRole('heading', { name: 'Today', level: 1 });
    expect(screen.queryByText('New', { selector: '.quick-add-text' })).not.toBeInTheDocument();
  });

  test('Quick Add opens a new note in the Daily Planner', async () => {
    render(<App />);
    await screen.findByRole('heading', { name: 'Today', level: 1 });
    fireEvent.click(screen.getByText('New', { selector: '.quick-add-text' }));
    const menu = within(screen.getByLabelText('Quick add'));
    expect(menu.getByRole('button', { name: 'New reminder or task' })).toBeInTheDocument();
    expect(menu.getByRole('button', { name: 'New expense' })).toBeInTheDocument();
    fireEvent.click(menu.getByRole('button', { name: 'New note' }));
    expect(await screen.findByRole('dialog', { name: 'Rename note' })).toBeInTheDocument();
    expect(sidebarButton('Daily Planner')).toHaveAttribute('aria-current', 'page');
  });

  test('Ctrl+K opens the command palette and goes to a page', async () => {
    render(<App />);
    await screen.findByRole('heading', { name: 'Today', level: 1 });
    fireEvent.keyDown(document.body, { key: 'k', ctrlKey: true });
    const palette = within(screen.getByRole('dialog', { name: 'Search everything' }));
    fireEvent.change(palette.getByRole('searchbox'), { target: { value: 'help' } });
    fireEvent.keyDown(palette.getByRole('searchbox'), { key: 'Enter' });
    expect(await screen.findByRole('heading', { name: /how this site works/i, level: 1 })).toBeInTheDocument();
  });

  test('signing out forgets recently viewed items but keeps layout preferences', async () => {
    window.localStorage.setItem('shahFamily.recentlyViewed.1.4', JSON.stringify([]));
    window.localStorage.setItem('shahFamily.sidebarCollapsed', 'true');
    render(<App />);
    fireEvent.click(within(await screen.findByRole('region', { name: 'Signed in' })).getByRole('button', { name: 'Sign out' }));
    await waitFor(() => expect(screen.queryByRole('navigation', { name: 'Main navigation' })).not.toBeInTheDocument());
    expect(window.localStorage.getItem('shahFamily.recentlyViewed.1.4')).toBeNull();
    expect(window.localStorage.getItem('shahFamily.sidebarCollapsed')).toBe('true');
  });
});

describe('☰ menu', () => {
  const openMenu = async (name = 'Menu') => {
    fireEvent.click(await screen.findByRole('button', { name, exact: true }));
    return within(screen.getByRole('dialog', { name: 'Menu' }));
  };

  test('lists every section and the account links, focuses Close, and closes with Escape', async () => {
    render(<App />);
    await screen.findByRole('heading', { name: 'Today', level: 1 });
    const trigger = screen.getByRole('button', { name: 'Menu', exact: true });
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    const menu = await openMenu();
    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    expect(menu.getByRole('button', { name: 'Close menu' })).toHaveFocus();
    const sections = within(menu.getByRole('navigation', { name: 'Sections' })).getAllByRole('button').map((button) => button.lastChild.textContent);
    expect(sections).toEqual(mainNav().getAllByRole('button').map((button) => button.getAttribute('title'))
      .filter((title) => title !== 'User accounts'));
    expect(within(menu.getByRole('navigation', { name: 'Admin' })).getByRole('button', { name: 'User accounts' })).toBeInTheDocument();
    const account = within(menu.getByRole('region', { name: 'Account' }));
    expect(account.getByText('admin@example.com')).toBeInTheDocument();
    ['Your access', 'Sharing', 'Help', 'Sign out'].forEach((name) => expect(account.getByRole('button', { name })).toBeInTheDocument());

    fireEvent.keyDown(document.activeElement, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: 'Menu' })).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });

  test('keeps Tab inside the menu', async () => {
    render(<App />);
    const menu = await openMenu();
    const close = menu.getByRole('button', { name: 'Close menu' });
    fireEvent.keyDown(close, { key: 'Tab', shiftKey: true });
    expect(menu.getByRole('button', { name: 'Sign out' })).toHaveFocus();
    fireEvent.keyDown(document.activeElement, { key: 'Tab' });
    expect(close).toHaveFocus();
  });

  test('opens a section, marks the open one, and closes', async () => {
    render(<App />);
    let menu = await openMenu('More');
    fireEvent.click(menu.getByRole('button', { name: 'Daily Planner' }));
    expect(screen.queryByRole('dialog', { name: 'Menu' })).not.toBeInTheDocument();
    expect(sidebarButton('Daily Planner')).toHaveAttribute('aria-current', 'page');
    menu = await openMenu();
    expect(menu.getByRole('button', { name: 'Daily Planner' })).toHaveAttribute('aria-current', 'page');
    fireEvent.click(menu.getByRole('button', { name: 'Help' }));
    expect(await screen.findByRole('heading', { name: /how this site works/i, level: 1 })).toBeInTheDocument();
  });

  test('opens Sharing from the account links', async () => {
    global.fetch = jest.fn((url) => Promise.resolve(
      url === '/api/auth/me' ? authenticatedResponse()
        : url === '/api/section-shares' ? apiResponse({ sections: [], given: [], received: [], sectionInfo: {} })
          : apiResponse([])
    ));
    render(<App />);
    const menu = await openMenu();
    fireEvent.click(menu.getByRole('button', { name: 'Sharing' }));
    expect(await screen.findByRole('dialog', { name: 'Sharing' })).toBeInTheDocument();
    expect(screen.queryByRole('dialog', { name: 'Menu' })).not.toBeInTheDocument();
  });

  test('shows favorites first, and only the sections the account can open', async () => {
    const user = { id: 2, email: 'family@example.com', role: 'user', accessPages: ['medical', 'notes'] };
    window.localStorage.setItem('shahFamily.favoriteSections', JSON.stringify({ 2: ['medical'] }));
    global.fetch = jest.fn((url) => Promise.resolve(url === '/api/auth/me' ? apiResponse({ user }) : apiResponse([])));
    render(<App />);
    const menu = await openMenu();
    expect(within(menu.getByRole('navigation', { name: 'Favorite sections' })).getAllByRole('button').map((b) => b.lastChild.textContent))
      .toEqual(['Medical']);
    expect(within(menu.getByRole('navigation', { name: 'Other sections' })).getAllByRole('button').map((b) => b.lastChild.textContent))
      .toEqual(['Family', 'Daily Planner']);
    expect(menu.queryByRole('navigation', { name: 'Admin' })).not.toBeInTheDocument();
    expect(menu.getByText('Normal user')).toBeInTheDocument();
  });

  test('the phone bar keeps the first sections (or favorites) and the open one; the rest are in the menu', async () => {
    render(<App />);
    await screen.findByRole('heading', { name: 'Today', level: 1 });
    const inBar = () => mainNav().getAllByRole('button')
      .filter((button) => !button.classList.contains('nav-item-overflow')).map((button) => button.getAttribute('title'));
    expect(inBar()).toEqual(['Family', 'Daily Planner', 'Documents Vault', 'Medical']);
    fireEvent.click(sidebarButton('Travel & Experiences'));
    expect(inBar()).toEqual(['Family', 'Daily Planner', 'Documents Vault', 'Medical', 'Travel & Experiences']);
    fireEvent.click(screen.getByRole('button', { name: 'Favorite' }));
    expect(inBar()).toEqual(['Travel & Experiences']);
  });
});

test('an old Household link opens the Milestones tab of Family', async () => {
  window.history.pushState({}, '', '/milestones');
  try {
    const { container } = render(<App />);
    await screen.findByText('No milestones yet');
    expect(sidebarButton('Family')).toHaveAttribute('aria-current', 'page');
    expect(familyTab('Milestones')).toHaveAttribute('aria-pressed', 'true');
    expect([...container.querySelectorAll('.breadcrumb li')].map((item) => item.textContent))
      .toEqual(['Home', 'Family', 'Milestones']);
  } finally {
    window.history.pushState({}, '', '/');
  }
});
