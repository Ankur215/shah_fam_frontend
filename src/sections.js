// The family sections of the app, in display order. The sidebar and the
// introduction page both read this list, so they always show the same
// sections, grouped the same way, with the same icon and color.
//
//   accessPages – the account access pages that open this section (any one is
//                 enough; Gifts & Giving covers both "gifts" and "charity")
//   pages       – the app pages that belong to it (used to highlight the
//                 sidebar item while one of them is open)
export const SECTIONS = [
  {
    id: 'family',
    label: 'Family',
    title: 'Family members & tree',
    description: 'View family profiles, family relationships, and milestones.',
    icon: '⌂',
    color: 'teal',
    accessPages: ['family'],
    pages: ['members'],
  },
  {
    id: 'notes',
    label: 'Notes, Reminders, Habits',
    title: 'Notes, Reminders, Habits',
    description: 'Write notes, keep reminder lists, and track daily habits.',
    icon: '✎',
    color: 'blue',
    accessPages: ['notes'],
    pages: ['notes'],
  },
  {
    id: 'giving',
    label: 'Gifts & Giving',
    title: 'Gifts & Giving',
    description: 'Record gifts given to or received from family and friends, and keep track of charity and contributions.',
    icon: '▤',
    color: 'orange',
    accessPages: ['gifts', 'charity'],
    pages: ['gifts', 'charity'],
  },
  {
    id: 'medical',
    label: 'Medical reports',
    title: 'Medical reports',
    description: 'Keep track of family health information and medical reports.',
    icon: '✚',
    color: 'red',
    accessPages: ['medical'],
    pages: ['medical'],
  },
  {
    id: 'travel',
    label: 'Travel & Experiences',
    title: 'Travel & Experiences',
    description: 'Keep a journal of trips, restaurants, dishes and favorite places, with a map and insights.',
    icon: '✈',
    color: 'indigo',
    accessPages: ['travel'],
    pages: ['travel'],
  },
];

export function hasSectionAccess(section, accessPages) {
  return section.accessPages.some((page) => accessPages.includes(page));
}
