import { plannerDescription, plannerTabOn } from './plannerTabs';

// The family sections of the app, in display order. The sidebar and the
// introduction page both read this list, so they always show the same
// sections, grouped the same way, with the same icon and color.
//
//   accessPages – the account access pages that open this section (any one is
//                 enough; Expenses also covers "gifts" and "charity")
//   pages       – the app pages that belong to it (used to highlight the
//                 sidebar item while one of them is open)
//   shortLabel  – the name under the icon in the phone navigation bar
//   standalone  – a self-contained module registered in modules.js; Your access
//                 and User accounts list it automatically
//   parts       – the section's tabs as Your access lists them: each one's
//                 name and access page (FinTrack's have their own access;
//                 the others share their section's)
//   shares      – the server's sharing sections (SECTION_CONFIG) that belong to
//                 it, in the order Sharing lists them under the section
//   accessFrom  – the section whose access opens it (Restaurants comes with
//                 Travel); Your access says so
export const REMINDERS_ICON_COLOR = 'amber';
export const ACCOUNTS_ICON_COLOR = 'slate';
// Tabs of the Household page besides Milestones. Kept here, not in their page
// files, so the app shell can draw the tabs without loading those pages.
export const CONTACTS_TAB = { label: 'Go-to Contacts', icon: '☎', color: 'cyan' };
export const SUBSCRIPTIONS_TAB = { label: 'Subscriptions', icon: '↻', color: 'slate' };

export const SECTIONS = [
  {
    id: 'family',
    label: 'Family',
    shortLabel: 'Family',
    title: 'Family members & tree',
    description: 'View family profiles and family relationships.',
    icon: '⌂',
    color: 'teal',
    accessPages: ['family'],
    pages: ['members'],
    parts: [
      { access: 'family', label: 'Family members' },
      { access: 'family', label: 'Family hierarchy' },
    ],
  },
  {
    id: 'milestones',
    label: 'Household',
    shortLabel: 'Household',
    title: 'Household',
    description: 'Keep milestones, the phone numbers your home relies on and the subscriptions you pay for, and share them with the people you choose.',
    icon: '🛋',
    color: 'purple',
    accessPages: ['milestones'],
    pages: ['milestones'],
    parts: [
      { access: 'milestones', label: 'Milestones' },
      { access: 'milestones', label: 'Go-to Contacts' },
      { access: 'milestones', label: 'Subscriptions' },
    ],
    shares: ['milestones', 'contacts', 'subscriptions'],
  },
  {
    id: 'notes',
    label: 'Daily Planner',
    shortLabel: 'Planner',
    title: 'Daily Planner',
    // Getters: they follow the Notes and Reminders switch (plannerTabs.js).
    get description() { return plannerDescription(); },
    icon: '🗓',
    color: 'blue',
    accessPages: ['notes'],
    pages: ['notes'],
    get parts() {
      return ['Notebook', 'Notes', 'Reminders', 'Habits'].filter(plannerTabOn).map((label) => ({ access: 'notes', label }));
    },
    shares: ['notebooks', 'notes', 'reminders', 'habits'],
  },
  {
    id: 'documents',
    label: 'Documents Vault',
    shortLabel: 'Documents',
    title: 'Documents Vault',
    description: 'Store, organize, and share important family documents securely.',
    icon: '📚',
    color: 'brown',
    accessPages: ['documents'],
    pages: ['documents'],
    shares: ['documents'],
    standalone: true,
  },
  {
    id: 'medical',
    label: 'Medical',
    shortLabel: 'Medical',
    title: 'Medical reports',
    description: 'Keep track of family health information and medical reports.',
    icon: '✚',
    color: 'red',
    accessPages: ['medical'],
    pages: ['medical'],
    parts: [
      { access: 'medical', label: 'Overview' },
      { access: 'medical', label: 'Health readings' },
      { access: 'medical', label: 'Reports' },
      { access: 'medical', label: 'Timeline' },
    ],
    shares: ['medical'],
  },
  {
    id: 'expenses',
    label: 'FinTrack',
    shortLabel: 'FinTrack',
    title: 'FinTrack',
    description: 'Track earnings, savings and expenses with categories, receipts and a monthly overview, plus gifts given and received and charity.',
    icon: '👛',
    color: 'yellow',
    // Gifts and Charity are tabs of Expenses, each with its own access.
    accessPages: ['expenses', 'gifts', 'charity'],
    pages: ['expenses', 'gifts', 'charity'],
    parts: [
      { access: 'expenses', label: 'Earnings, Savings & Expenses' },
      { access: 'gifts', label: 'Gifts' },
      { access: 'charity', label: 'Charity' },
    ],
    shares: ['expenses', 'gifts', 'charity'],
    standalone: true,
  },
  {
    id: 'travel',
    label: 'Travel & Experiences',
    shortLabel: 'Travel',
    title: 'Travel & Experiences',
    description: 'Keep a journal of trips and favorite places, with an overview and insights for any year, a map and a wishlist of places to go.',
    icon: '✈',
    color: 'indigo',
    accessPages: ['travel'],
    pages: ['travel'],
    parts: [
      { access: 'travel', label: 'Overview' },
      { access: 'travel', label: 'Trips' },
      { access: 'travel', label: 'Map' },
      { access: 'travel', label: 'Wishlist' },
    ],
    shares: ['travel'],
  },
  {
    id: 'restaurants',
    label: 'Restaurants',
    shortLabel: 'Food',
    title: 'Restaurants',
    description: 'Save restaurants in folders such as “NC”, tag them (coffee, brunch…), keep every visit and dish, and share a folder with the people you choose.',
    icon: '🍽',
    color: 'orange',
    // Opens with Travel's access, but is shared on its own.
    accessPages: ['travel'],
    pages: ['restaurants'],
    shares: ['restaurants'],
    accessFrom: 'travel',
  },
];

export function hasSectionAccess(section, accessPages) {
  return section.accessPages.some((page) => accessPages.includes(page));
}
