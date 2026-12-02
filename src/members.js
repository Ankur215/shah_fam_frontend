// Display name for a family member, e.g. "Asha Shah" or "Asha" without a last name.
export function memberFullName(member) {
  return `${member.firstName} ${member.lastName || ''}`.trim();
}

export function memberInitials(member) {
  return `${member.firstName?.[0] || ''}${member.lastName?.[0] || ''}`.toUpperCase();
}

// "1950 – 2020", "Born 1990", "In memory", or '' when nothing is known.
export function memberYears(member) {
  const born = member.dateOfBirth?.slice(0, 4);
  const died = member.dateOfDeath?.slice(0, 4);
  if (member.isDeceased || died) {
    if (born && died) return `${born} – ${died}`;
    if (died) return `Died ${died}`;
    return born ? `${born} – ` : 'In memory';
  }
  return born ? `Born ${born}` : '';
}

// Days until the next birthday (0 = today), or null without a birth date or
// for someone who has passed away. `today` is a local Date.
export function daysUntilBirthday(member, today = new Date()) {
  if (!member.dateOfBirth || member.isDeceased || member.dateOfDeath) return null;
  const [, month, day] = member.dateOfBirth.split('-').map(Number);
  if (!month || !day) return null;
  const start = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  let next = new Date(start.getFullYear(), month - 1, day);
  if (next < start) next = new Date(start.getFullYear() + 1, month - 1, day);
  return Math.round((next - start) / 86400000);
}
