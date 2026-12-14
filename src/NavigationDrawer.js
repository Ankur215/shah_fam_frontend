// The phone menu (☰): every section the account can open, favorites first,
// then the account links (Your access, Sharing, Help, Sign out) that do not fit
// in the phone's top row and bottom bar. Picking anything closes the drawer.
import { useId, useRef } from 'react';
import { BadgeGlyph } from './icons';
import useModalFocus from './useModalFocus';

function DrawerItem({ icon, color, label, isCurrent = false, onClick }) {
  return <li>
    <button type="button" className={`nav-drawer-item${isCurrent ? ' nav-drawer-item-active' : ''}`}
      aria-current={isCurrent ? 'page' : undefined} onClick={onClick}>
      {icon && <span className={`nav-drawer-icon icon-badge icon-badge-${color}`} aria-hidden="true"><BadgeGlyph glyph={icon} /></span>}
      <span>{label}</span>
    </button>
  </li>;
}

export default function NavigationDrawer({
  favorites, others, activePage, adminItem = null, account, onOpenSection, onOpenAccess, onOpenSharing, onOpenHelp,
  onSignOut, onClose, returnFocus = null,
}) {
  const headingId = useId();
  const panelRef = useRef(null);
  useModalFocus(panelRef, onClose, { initialFocus: (panel) => panel.querySelector('.nav-drawer-close'), returnFocus });
  // Close first, so focus returns to the ☰ button before the next page or dialog takes it.
  const pick = (action) => () => {
    onClose();
    action();
  };
  const sectionItem = (section) => <DrawerItem key={section.id} icon={section.icon} color={section.color} label={section.label}
    isCurrent={section.pages.includes(activePage)} onClick={pick(() => onOpenSection(section))} />;

  return <div className="nav-drawer-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <section ref={panelRef} className="nav-drawer" role="dialog" aria-modal="true" aria-labelledby={headingId} tabIndex={-1}>
      <header className="nav-drawer-head">
        <h2 id={headingId}>Menu</h2>
        <button type="button" className="nav-drawer-close" aria-label="Close menu" onClick={onClose}>×</button>
      </header>
      {favorites.length > 0 && <nav aria-label="Favorite sections">
        <h3 className="nav-drawer-label">Favorites</h3>
        <ul>{favorites.map(sectionItem)}</ul>
      </nav>}
      {others.length > 0 && <nav aria-label={favorites.length ? 'Other sections' : 'Sections'}>
        <h3 className="nav-drawer-label">{favorites.length ? 'Other sections' : 'Sections'}</h3>
        <ul>{others.map(sectionItem)}</ul>
      </nav>}
      {adminItem && <nav aria-label="Admin">
        <h3 className="nav-drawer-label">Admin</h3>
        <ul><DrawerItem icon={adminItem.icon} color={adminItem.color} label={adminItem.label}
          isCurrent={activePage === adminItem.page} onClick={pick(adminItem.open)} /></ul>
      </nav>}
      <section className="nav-drawer-account" aria-label="Account">
        <h3 className="nav-drawer-label">Account</h3>
        <p className="nav-drawer-who"><span className="nav-drawer-email">{account.email}</span> <span>{account.roleLabel}</span></p>
        <ul>
          <DrawerItem label="Your access" onClick={pick(onOpenAccess)} />
          <DrawerItem label="Sharing" onClick={pick(onOpenSharing)} />
          <DrawerItem label="Help" isCurrent={activePage === 'help'} onClick={pick(onOpenHelp)} />
          <DrawerItem label="Sign out" onClick={pick(onSignOut)} />
        </ul>
      </section>
    </section>
  </div>;
}
