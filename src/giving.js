// Small shared rules for the Gifts and Charity pages: icons, colors, years,
// and search text.

// An icon for a gift's occasion, matched on common words; 🎁 otherwise.
const OCCASION_ICONS = [
  [/birth ?day|bday/i, '🎂'],
  [/anniversary/i, '🥂'],
  [/wedding|marriage|engage/i, '💍'],
  [/baby|shower|born|naming/i, '👶'],
  [/graduat|school|exam|degree/i, '🎓'],
  [/house|home|move/i, '🏡'],
  [/christmas|xmas|holiday/i, '🎄'],
  [/valentine/i, '💝'],
  [/thank/i, '🙏'],
  [/retire|promotion|job/i, '🏆'],
  [/get well|hospital|recover/i, '💐'],
  [/festival|diwali|eid|hanukkah|new year|party|celebrat/i, '🎉'],
];

export function occasionIcon(...texts) {
  const text = texts.filter(Boolean).join(' ');
  return OCCASION_ICONS.find(([pattern]) => pattern.test(text))?.[1] || '🎁';
}

export const RECIPIENT_TYPES = [
  { value: 'Family', color: 'teal', plural: 'Family' },
  { value: 'Friend', color: 'rose', plural: 'Friends' },
  { value: 'Other', color: 'indigo', plural: 'Others' },
];

export function recipientColor(type) {
  return RECIPIENT_TYPES.find((item) => item.value === type)?.color || 'gray';
}

export const WORK_TYPES = [
  { value: 'Donation', icon: '💝', color: 'rose' },
  { value: 'Goods donation', icon: '📦', color: 'amber' },
  { value: 'Volunteering', icon: '🤝', color: 'blue' },
  { value: 'Fundraising', icon: '📣', color: 'purple' },
  { value: 'Other', icon: '✨', color: 'gray' },
];

export function workType(value) {
  return WORK_TYPES.find((item) => item.value === value) || WORK_TYPES[WORK_TYPES.length - 1];
}

// Years present in `items` (newest first) from a "YYYY-MM-DD" field.
export function yearsOf(items, field) {
  return [...new Set(items.map((item) => String(item[field] || '').slice(0, 4)).filter(Boolean))]
    .sort((first, second) => second.localeCompare(first));
}

export function currentYear() {
  return String(new Date().getFullYear());
}

// Lower-cased text of the given fields, for simple "includes" searches.
export function searchText(...values) {
  return values.filter(Boolean).join(' ').toLocaleLowerCase();
}
