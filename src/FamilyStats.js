// Summary cards for the Family members tab, in the same style as the Gifts,
// Medical and Travel summary cards: a round colored icon, a small label and
// a serif number. Counts come only from the members' saved dates.
function monthOf(value) {
  return value ? Number(String(value).slice(5, 7)) : null;
}

function firstNames(list) {
  const names = list.map((member) => member.firstName).filter(Boolean);
  if (!names.length) return '';
  return names.length > 3 ? `${names.slice(0, 3).join(', ')} +${names.length - 3}` : names.join(', ');
}

export default function FamilyStats({ members, today = new Date() }) {
  const month = today.getMonth() + 1;
  const monthName = today.toLocaleDateString(undefined, { month: 'short' });
  const living = members.filter((member) => !member.isDeceased);
  const birthdays = living.filter((member) => monthOf(member.dateOfBirth) === month);
  const anniversaries = living.filter((member) => monthOf(member.anniversaryDate) === month);
  const cards = [
    { label: 'People', icon: '⌂', color: 'teal', value: members.length,
      caption: members.length === living.length ? 'in your family' : `${living.length} living` },
    { label: `Birthdays · ${monthName}`, icon: '✦', color: 'orange', value: birthdays.length,
      caption: firstNames(birthdays) || 'none this month' },
    { label: `Anniversaries · ${monthName}`, icon: '♡', color: 'rose', value: anniversaries.length,
      caption: firstNames(anniversaries) || 'none this month' },
  ];
  return <>
    {cards.map((card) => <div className="gift-stat-card family-stat-card" key={card.label}>
      <span className={`gift-stat-icon icon-badge icon-badge-${card.color}`} aria-hidden="true">{card.icon}</span>
      <div>
        <span className="summary-label">{card.label}</span>
        <strong>{card.value}</strong>
        <small>{card.caption}</small>
      </div>
    </div>)}
  </>;
}
