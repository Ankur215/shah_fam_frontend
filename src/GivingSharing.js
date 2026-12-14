export function VisibilityTag({ record }) {
  if (!record.isOwner) return <span className="fin-visibility-tag">Shared with you</span>;
  return <span className="fin-visibility-tag">{record.isPrivate ? 'Private' : 'Family visibility'}</span>;
}
