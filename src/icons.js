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
