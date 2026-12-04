// Who sees a gift or charity record: the same choices as notes and trips.
// A record is private to the person who added it until they share it with
// chosen family members (Share) or show it to the whole family.

// The "Who can see this" field in the add / edit form. Only the person who
// added a record can change it; others are told it was shared with them.
export function VisibilityField({ record, noun, className = '' }) {
  if (record && !record.isOwner) {
    return <p className={`giving-visibility-note ${className}`}>
      Shared with you. Only the person who added this {noun} can change who sees it.
    </p>;
  }
  return <label className={className}>
    <span>Who can see this</span>
    <select name="visibility" defaultValue={record && record.isPrivate === false ? 'family' : 'private'}>
      <option value="private">Only me (share with chosen people later)</option>
      <option value="family">Everyone in the family</option>
    </select>
  </label>;
}

// The value to send: isPrivate when the form has the field, else nothing.
export function visibilityFromForm(formData) {
  const value = formData.get('visibility');
  return value === null ? {} : { isPrivate: value !== 'family' };
}

export function VisibilityTag({ record }) {
  if (!record.isOwner) return <span className="giving-visibility-tag">Shared with you</span>;
  return <span className="giving-visibility-tag">{record.isPrivate ? 'Only you' : 'Whole family'}</span>;
}
