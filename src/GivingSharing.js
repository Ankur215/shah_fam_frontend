export function VisibilityTag({ record }) {
  if (!record.isOwner) return <span className="giving-visibility-tag">Shared with you</span>;
  return <span className="giving-visibility-tag">{record.isPrivate ? 'Private' : 'Family visibility'}</span>;
}
