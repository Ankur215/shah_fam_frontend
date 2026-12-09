// The family sections of the app, in display order. The sidebar and the
// introduction page both read this list, so they always show the same
// sections, grouped the same way, with the same icon and color.
//
//   accessPages – the account access pages that open this section (any one is
//                 enough; Gifts & Giving covers both "gifts" and "charity")
//   pages       – the app pages that belong to it (used to highlight the
//                 sidebar item while one of them is open)
//   shortLabel  – the name under the icon in the phone navigation bar
//   standalone  – a self-contained module registered in modules.js; Your access
//                 and User accounts list it automatically
//   items       – separate sidebar entries for one section's tabs (Notes,
//                 Reminders and Habits share a page but each gets an entry)
export const REMINDERS_ICON_COLOR = 'amber';
export const ACCOUNTS_ICON_COLOR = 'slate';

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
  },
  {
    id: 'milestones',
    label: 'Household',
    shortLabel: 'Household',
    title: 'Household',
    description: 'Keep milestones, the phone numbers your home relies on and the subscriptions you pay for, and share them with family.',
    icon: '⚑',
    color: 'purple',
    accessPages: ['milestones'],
    pages: ['milestones'],
  },
  {
    id: 'notes',
    label: 'Notes, Reminders, Habits',
    shortLabel: 'Notes',
    title: 'Notes, Reminders, Habits',
    description: 'Write notes, keep reminder lists, and track daily habits.',
    icon: '✎',
    color: 'blue',
    accessPages: ['notes'],
    pages: ['notes'],
    items: [
      { view: 'Notes', label: 'Notes', icon: '✎', color: 'blue' },
      { view: 'Reminders', label: 'Reminders', icon: '◷', color: REMINDERS_ICON_COLOR },
      { view: 'Habits', label: 'Habits', icon: '✓', color: 'green' },
    ],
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
  },
  {
    id: 'giving',
    label: 'Gifts & Giving',
    shortLabel: 'Gifts',
    title: 'Gifts & Giving',
    description: 'Record gifts given to or received from family and friends, and keep track of charity and contributions.',
    icon: '🎁',
    color: 'orange',
    accessPages: ['gifts', 'charity'],
    pages: ['gifts', 'charity'],
  },
  {
    id: 'travel',
    label: 'Travel & Experiences',
    shortLabel: 'Travel',
    title: 'Travel & Experiences',
    description: 'Keep a journal of trips, restaurants, dishes and favorite places, with a map and insights.',
    icon: '✈',
    color: 'indigo',
    accessPages: ['travel'],
    pages: ['travel'],
  },
  {
    id: 'expenses',
    label: 'Expenses',
    shortLabel: 'Expenses',
    title: 'Expenses',
    description: 'Track earnings, savings and expenses, personal or shared, with categories, receipts and a monthly overview.',
    icon: '💳',
    color: 'yellow',
    accessPages: ['expenses'],
    pages: ['expenses'],
    standalone: true,
  },
];

export function hasSectionAccess(section, accessPages) {
  return section.accessPages.some((page) => accessPages.includes(page));
}
