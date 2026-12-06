// A friendly empty state: an icon badge, a short title, optional help text,
// and an optional action. Used wherever a list or view has nothing to show.
import { BadgeGlyph } from './icons';

export default function EmptyState({ icon, color = 'gray', title, children, action, compact = false }) {
  return <div className={`empty-panel${compact ? ' empty-panel-compact' : ''}`}>
    <span className={`empty-panel-icon icon-badge icon-badge-${color}`} aria-hidden="true"><BadgeGlyph glyph={icon} /></span>
    <p className="empty-panel-title">{title}</p>
    {children && <p className="empty-panel-text">{children}</p>}
    {action}
  </div>;
}
