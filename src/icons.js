// Small inline icons shared across the app. They use the text color of the
// button they sit in and are hidden from screen readers (the label says it all).
export function AddIcon() {
  return <svg className="button-icon" viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" focusable="false">
    <path d="M8 2.5v11M2.5 8h11" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
  </svg>;
}

export function BellIcon() {
  return <svg className="button-icon" viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" focusable="false">
    <path d="M4 11.5V7a4 4 0 0 1 8 0v4.5l1.2 1.2H2.8L4 11.5Z" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
    <path d="M6.6 14.2a1.5 1.5 0 0 0 2.8 0" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
  </svg>;
}

export function SettingsIcon() {
  return <svg className="button-icon" viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" focusable="false">
    <path d="M13.16 6.40 L15.10 6.78 L15.10 9.22 L13.16 9.60 L12.78 10.52 L13.88 12.16 L12.16 13.88 L10.52 12.78 L9.60 13.16 L9.22 15.10 L6.78 15.10 L6.40 13.16 L5.48 12.78 L3.84 13.88 L2.12 12.16 L3.22 10.52 L2.84 9.60 L0.90 9.22 L0.90 6.78 L2.84 6.40 L3.22 5.48 L2.12 3.84 L3.84 2.12 L5.48 3.22 L6.40 2.84 L6.78 0.90 L9.22 0.90 L9.60 2.84 L10.52 3.22 L12.16 2.12 L13.88 3.84 L12.78 5.48 Z"
      fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" />
    <circle cx="8" cy="8" r="2.1" fill="none" stroke="currentColor" strokeWidth="1.4" />
  </svg>;
}

export function DownloadIcon() {
  return <svg className="button-icon" viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" focusable="false">
    <path d="M8 2v8M4.5 6.8 8 10.3l3.5-3.5M2.5 13.5h11" fill="none" stroke="currentColor" strokeWidth="1.8"
      strokeLinecap="round" strokeLinejoin="round" />
  </svg>;
}

function LineIcon({ children }) {
  return <svg className="button-icon" viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" focusable="false"
    fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">{children}</svg>;
}

export function UploadIcon() {
  return <LineIcon><path d="M8 11V3M4.5 6.2 8 2.7l3.5 3.5M2.5 13.5h11" /></LineIcon>;
}

export function EditIcon() {
  return <LineIcon><path d="M10.8 2.7a1.6 1.6 0 0 1 2.3 2.3L5.6 12.5l-3 .8.8-3 7.4-7.6Z" /><path d="M9.6 3.9l2.3 2.3" /></LineIcon>;
}

export function TagIcon() {
  return <LineIcon><path d="M2.5 2.5h5l6 6-5 5-6-6v-5Z" /><circle cx="5.3" cy="5.3" r="1" /></LineIcon>;
}

export function DocumentIcon() {
  return <LineIcon><path d="M4 1.8h5.2L12.5 5v9.2H4V1.8Z" /><path d="M9 1.8V5h3.5M6 8h4.5M6 10.8h4.5" /></LineIcon>;
}

export function PrintIcon() {
  return <LineIcon><path d="M4.5 6V2h7v4M4.5 11.5H2.8V6.5h10.4v5h-1.7" /><path d="M4.5 9.5h7v4.5h-7z" /></LineIcon>;
}

export function ShareIcon() {
  return <LineIcon><circle cx="4" cy="8" r="1.8" /><circle cx="12" cy="3.8" r="1.8" /><circle cx="12" cy="12.2" r="1.8" />
    <path d="M5.6 7.1 10.4 4.7M5.6 8.9l4.8 2.4" /></LineIcon>;
}

export function FilterIcon() {
  return <LineIcon><path d="M2 3h12L9.5 8.5V13l-3-1.5v-3L2 3Z" /></LineIcon>;
}

export function MapIcon() {
  return <LineIcon><path d="M1.8 3.5 6 2l4 1.5 4.2-1.5v10.5L10 14l-4-1.5-4.2 1.5V3.5Z" /><path d="M6 2v10.5M10 3.5V14" /></LineIcon>;
}

export function TrashIcon() {
  return <LineIcon><path d="M2.5 4h11M6 4V2.5h4V4M3.8 4l.7 9.5h7l.7-9.5M6.5 6.5v4.5M9.5 6.5v4.5" /></LineIcon>;
}

export function CalendarIcon() {
  return <LineIcon><path d="M3 4h10v9H3zM5.5 2.5v3M10.5 2.5v3M3 6.5h10M5.5 9h1M9.5 9h1" /></LineIcon>;
}

export function HomeIcon() {
  return <LineIcon><path d="M2.5 7.5 8 2.8l5.5 4.7" /><path d="M4 6.4v7.1h8V6.4" /><path d="M6.6 13.5V10h2.8v3.5" /></LineIcon>;
}

export function GiftIcon() {
  return <LineIcon><path d="M2.5 6h11v2.6h-11zM3.5 8.6h9v5h-9zM8 6v7.6" />
    <path d="M8 6C6.8 3.4 4.4 3.3 4.5 4.8 4.6 6 6.6 6 8 6ZM8 6c1.2-2.6 3.6-2.7 3.5-1.2C11.4 6 9.4 6 8 6Z" /></LineIcon>;
}

// FinTrack: a wallet, its flap and the clasp pocket on the side.
export function WalletIcon() {
  return <LineIcon><path d="M2.5 5.5h10.3c.4 0 .7.3.7.7v6.6c0 .4-.3.7-.7.7H3.2c-.4 0-.7-.3-.7-.7V5.5Z" />
    <path d="M2.5 5.5 9.6 2.6c.5-.2 1 .2 1 .7v2.2" /><path d="M13.5 8h-2.7a1.2 1.2 0 0 0 0 2.4h2.7" /></LineIcon>;
}

// A planner page: binder rings, a header rule and a ticked line.
export function PlannerIcon() {
  return <LineIcon><path d="M3 3.5h10v10H3zM5.5 2v3M10.5 2v3M3 6.5h10" /><path d="m5.5 10 1.6 1.6 3.4-3.4" /></LineIcon>;
}

export function CharityIcon() {
  return <LineIcon><path d="M8 5.1C7.1 3.7 5 4 5.2 5.6 5.4 6.9 8 8.6 8 8.6s2.6-1.7 2.8-3C11 4 8.9 3.7 8 5.1Z" />
    <path d="M1.8 10.3h2.4l2.4 2.3h4.3c.8 0 1.4-.4 1.8-1.1l1.5-2.4M6.2 10.3h3.2" /></LineIcon>;
}

export function FamilyTreeIcon() {
  return <LineIcon><circle cx="8" cy="3.5" r="1.8" /><circle cx="3.5" cy="12.2" r="1.8" /><circle cx="12.5" cy="12.2" r="1.8" />
    <path d="M8 5.3v2.5M3.5 10.4V7.8h9v2.6" /></LineIcon>;
}

export function FolderIcon() {
  return <LineIcon><path d="M2 4.2c0-.7.5-1.2 1.2-1.2h3l1.5 1.6h5.1c.7 0 1.2.5 1.2 1.2v6.7c0 .7-.5 1.2-1.2 1.2H3.2c-.7 0-1.2-.5-1.2-1.2V4.2Z" /></LineIcon>;
}

// A folder with an arrow: move to another folder.
export function MoveIcon() {
  return <LineIcon><path d="M2 4.2c0-.7.5-1.2 1.2-1.2h3l1.5 1.6h5.1c.7 0 1.2.5 1.2 1.2v6.7c0 .7-.5 1.2-1.2 1.2H3.2c-.7 0-1.2-.5-1.2-1.2V4.2Z" />
    <path d="M5.5 9h5M8.8 7.3 10.5 9l-1.7 1.7" /></LineIcon>;
}

export function GridIcon() {
  return <LineIcon><path d="M2.5 2.5h4.5V7H2.5zM9 2.5h4.5V7H9zM2.5 9h4.5v4.5H2.5zM9 9h4.5v4.5H9z" /></LineIcon>;
}

export function ListIcon() {
  return <LineIcon><path d="M6.5 4h7M6.5 8h7M6.5 12h7M2.5 4h.5M2.5 8h.5M2.5 12h.5" /></LineIcon>;
}

export function ArchiveIcon() {
  return <LineIcon><path d="M2.5 3h11v3h-11zM3.5 6v7h9V6M6.5 8.5h3" /></LineIcon>;
}

export function OverviewIcon() {
  return <LineIcon><circle cx="8" cy="8" r="5.5" /><circle cx="8" cy="8" r="2.5" /></LineIcon>;
}

export function TrendIcon() {
  return <LineIcon><path d="M3 13 13 3M6.5 3H13v6.5" /></LineIcon>;
}

export function ClockIcon() {
  return <LineIcon><circle cx="8" cy="8" r="5.5" /><path d="M8 4.5V8h3" /></LineIcon>;
}

export function RestaurantIcon() {
  return <LineIcon><path d="M3.5 2.5v3a2 2 0 0 0 4 0v-3M5.5 2.5v11M12.5 13.5v-11c-2 0-3 2-3 5h3" /></LineIcon>;
}

export function PlaneIcon() {
  return <LineIcon><path d="M8 2v4l5.5 3v1.5L8 9v3l1.5 1v1L8 13l-1.5 1v-1L8 12V9l-5.5 1.5V9L8 6V2Z" /></LineIcon>;
}

export function SparkleIcon() {
  return <LineIcon><path d="M8 2.5c.6 3.2 2.3 4.9 5.5 5.5-3.2.6-4.9 2.3-5.5 5.5C7.4 10.3 5.7 8.6 2.5 8 5.7 7.4 7.4 5.7 8 2.5Z" /></LineIcon>;
}

export function StarIcon() {
  return <LineIcon><path d="m8 2 1.8 3.8 4.2.6-3 2.9.7 4.2L8 11.5l-3.7 2 .7-4.2-3-2.9 4.2-.6L8 2Z" /></LineIcon>;
}

// Documents Vault: two papers, one behind the other.
export function VaultIcon() {
  return <LineIcon><path d="M5.5 3.8V1.8h5l3 3V12h-2" /><path d="M2.5 4h5.8l2.7 2.7v7.5H2.5z" />
    <path d="M4.5 9h4.5M4.5 11.5h4.5" /></LineIcon>;
}

export function HeartIcon() {
  return <LineIcon><path d="M8 13.2S2.3 9.8 2.3 5.9C2.3 4 3.7 2.8 5.3 2.8c1.2 0 2.2.7 2.7 1.7.5-1 1.5-1.7 2.7-1.7 1.6 0 3 1.2 3 3.1 0 3.9-5.7 7.3-5.7 7.3Z" /></LineIcon>;
}

export function BoxIcon() {
  return <LineIcon><path d="M2.5 5 8 2.5 13.5 5v6L8 13.5 2.5 11V5Z" /><path d="M2.5 5 8 7.5 13.5 5M8 7.5v6M5.2 3.8l5.5 2.5" /></LineIcon>;
}

// Volunteering: two people side by side.
export function PeopleIcon() {
  return <LineIcon><circle cx="5.5" cy="5" r="2" /><circle cx="11" cy="5.5" r="1.7" />
    <path d="M1.8 13c.3-2.4 1.8-3.8 3.7-3.8s3.4 1.4 3.7 3.8M9.8 9.4c.4-.1.8-.2 1.2-.2 1.7 0 3 1.3 3.2 3.4" /></LineIcon>;
}

export function MegaphoneIcon() {
  return <LineIcon><path d="M2.5 6.5h2.5l6-3.5v10l-6-3.5H2.5z" /><path d="M5 9.5 6 13h1.8l-.8-3.5M13 6.5v3" /></LineIcon>;
}

export function SuitcaseIcon() {
  return <LineIcon><path d="M2.5 5.5h11v7.5h-11zM6 5.5V3.5h4v2M5.5 5.5V13M10.5 5.5V13" /></LineIcon>;
}

export function ChartIcon() {
  return <LineIcon><path d="M2.5 13.5h11M4.5 13.5V9M8 13.5V4M11.5 13.5V7" /></LineIcon>;
}

// A sofa: Household (the home's milestones, contacts and subscriptions).
export function SofaIcon() {
  return <LineIcon><path d="M3.6 8.4V5.6A1.6 1.6 0 0 1 5.2 4h5.6a1.6 1.6 0 0 1 1.6 1.6v2.8" />
    <path d="M1.9 8.6a1.3 1.3 0 0 1 2.6 0V10h7V8.6a1.3 1.3 0 0 1 2.6 0v3.6H1.9Z" /><path d="M3.3 12.2v1.6M12.7 12.2v1.6" /></LineIcon>;
}

export function FlagIcon() {
  return <LineIcon><path d="M4.2 14V2.4" /><path d="M4.2 3h8l-2 2.7 2 2.7h-8" /></LineIcon>;
}

export function LockIcon() {
  return <LineIcon><path d="M3.5 7h9v6.5h-9zM5.3 7V5a2.7 2.7 0 0 1 5.4 0v2M8 9.5v1.5" /></LineIcon>;
}

export function ActionIconButton({ action, label, status, className = '', ...props }) {
  const Icon = { edit: EditIcon, delete: TrashIcon, share: ShareIcon, move: MoveIcon, star: StarIcon }[action];
  if (!Icon) throw new Error(`Unknown icon action: ${action}`);
  return <button type="button" className={`action-icon-button action-icon-${action} ${className}`}
    aria-label={label} title={label} {...props}>
    <Icon />{status && <span role="status">{status}</span>}
  </button>;
}

// Round colored badge with a white glyph, for section tab bars (the same look
// as the Notes, Reminders and Habits tabs).
// Some glyphs draw small (clock, pawn, gear), so they get a larger size.
const LARGE_GLYPHS = new Set(['◷', '♙', '⚙\uFE0E']);
// `icon` (a line icon such as TrashIcon) can stand in for a text glyph.
export function TabIcon({ glyph, color, icon }) {
  // Glyphs that are drawn as SVG (see BadgeGlyph) are drawn in tabs too.
  const Icon = icon || DRAWN_GLYPHS[glyph];
  if (Icon) return <span className={`tab-icon tab-icon-svg icon-badge icon-badge-${color}`} aria-hidden="true"><Icon /></span>;
  // The glyph is drawn with CSS (data-icon), so it never becomes part of the tab's text.
  return <span className={`tab-icon icon-badge icon-badge-${color}${LARGE_GLYPHS.has(glyph) ? ' tab-icon-large' : ''}`}
    data-icon={glyph} aria-hidden="true" />;
}

// A text glyph for a round icon badge. Glyphs that sit off-centre in some
// fonts are drawn as SVG instead, so they line up in every badge.
// '🎁' is only a key for the gift drawing; the emoji itself is never shown.
// '🤲' is only a key for the charity drawing (♡ stays the "coming up" heart).
// '🗓' is only a key for the Daily Planner drawing; '👛' for the FinTrack wallet.
// The emoji below are keys too: a colour emoji on a colored badge clashes,
// so each is drawn as a white line icon like the rest.
const DRAWN_GLYPHS = {
  '⌂': HomeIcon, '🎁': GiftIcon, '🤲': CharityIcon, '🗓': PlannerIcon, '👛': WalletIcon,
  '📚': VaultIcon, '🍽': RestaurantIcon, 'Ψ': RestaurantIcon, '📄': DocumentIcon, '📁': FolderIcon,
  '📅': CalendarIcon, '📊': ChartIcon, '🧳': SuitcaseIcon, '🗺': MapIcon, '🔒': LockIcon,
  '💝': HeartIcon, '📦': BoxIcon, '🤝': PeopleIcon, '📣': MegaphoneIcon, '✨': SparkleIcon,
  '🛋': SofaIcon, '⚑': FlagIcon,
};
export function BadgeGlyph({ glyph }) {
  const Drawn = DRAWN_GLYPHS[glyph];
  return Drawn ? <Drawn /> : glyph;
}
