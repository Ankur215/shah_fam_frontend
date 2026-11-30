// Display name for a family member, e.g. "Asha Shah" or "Asha" without a last name.
export function memberFullName(member) {
  return `${member.firstName} ${member.lastName || ''}`.trim();
}
