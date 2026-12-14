// "Your access": every section of the family space, as the sidebar shows
// them (same order, names, icons and colors), in two groups: the ones this
// account can open, and the ones to ask the super admin for. A section whose
// parts have their own access (FinTrack: earnings, savings and expenses,
// Gifts, Charity) lists each part with whether this account has it. Opened
// from the signed-in account at the foot of the sidebar, so every account can
// reach it.
import FormDialog from './FormDialog';
import { SECTIONS } from './sections';
import { BadgeGlyph } from './icons';

function AccessGroup({ heading, label, sections, status, enabled, accessPages, missingText }) {
  if (!sections.length) return null;
  return <section className="your-access-group" aria-label={label}>
    <h3 className="your-access-heading">{heading} <span className="your-access-count">{sections.length}</span></h3>
    <div className="introduction-module-column">
      {sections.map((section) => <article key={section.id}
        className={`introduction-module ${enabled ? 'introduction-module-enabled' : 'introduction-module-locked'}`}>
        <span className={`introduction-module-icon icon-badge icon-badge-${enabled ? section.color : 'gray'}`} aria-hidden="true">
          <BadgeGlyph glyph={section.icon} />
        </span>
        <div>
          <div className="introduction-module-title">
            <h4>{section.label}</h4>
            <span className={`introduction-access-status${enabled ? '' : ' your-access-status-locked'}`}>{status}</span>
          </div>
          <p>{section.description}</p>
          {section.accessFrom && <p className="your-access-included">
            Comes with {SECTIONS.find((item) => item.id === section.accessFrom)?.label} access.</p>}
          {section.parts && <ul className="your-access-parts" aria-label={`${section.label} parts`}>
            {section.parts.map((part) => {
              const has = accessPages.includes(part.access);
              return <li key={part.label} className={has ? 'your-access-part-on' : 'your-access-part-off'}>
                <span aria-hidden="true">{has ? '✓' : '–'}</span> {part.label}
                <span className="visually-hidden">{has ? ': available' : `: ${missingText}`}</span>
              </li>;
            })}
          </ul>}
        </div>
      </article>)}
    </div>
  </section>;
}

export default function YourAccess({ role, accessPages, onClose, onOpenSharing, onOpenHelp }) {
  const isSuperAdmin = role === 'super_admin';
  const missingText = isSuperAdmin ? 'Manage in User accounts' : 'Ask your super admin';
  // A section opens with any of its parts; the parts list shows which.
  const opens = (section) => section.accessPages.some((page) => accessPages.includes(page));
  const available = SECTIONS.filter(opens);
  const missing = SECTIONS.filter((section) => !opens(section));
  return <FormDialog title="Your access" onClose={onClose}
    description={`This account can open ${available.length} of the ${SECTIONS.length} sections of your family space.`}>
    <div className="your-access-modules">
      <AccessGroup heading="You can open" label="Available sections" sections={available} status="Available" enabled
        accessPages={accessPages} missingText={missingText} />
      <AccessGroup heading={isSuperAdmin ? 'Not turned on' : 'Ask your super admin'}
        label={isSuperAdmin ? 'Sections to manage' : 'Sections to request'} sections={missing}
        status={missingText} enabled={false} accessPages={accessPages} missingText={missingText} />
    </div>
    <aside className="introduction-permission-note your-access-note">
      <span className="introduction-permission-icon icon-badge icon-badge-indigo" aria-hidden="true">i</span>
      <div>
        <h3>Need another section?</h3>
        <p>
          {isSuperAdmin
            ? 'You manage section access for the accounts in your family tree, in User accounts.'
            : 'Ask your super admin to turn on the section you need for your account. Only your super admin can grant access to more sections.'}
        </p>
      </div>
    </aside>
    {onOpenSharing && <div className="your-access-sharing">
      <p className="help-text">Nothing you add is shared until you share it. Share a whole section, a folder or list, or a single item with the people you choose.</p>
      <button type="button" className="secondary-button" onClick={onOpenSharing}>Manage sharing</button>
    </div>}
    {onOpenHelp && <div className="your-access-sharing">
      <p className="help-text">New here? Learn how the site works and who sees what.</p>
      <button type="button" className="secondary-button" onClick={onOpenHelp}>How this site works</button>
    </div>}
  </FormDialog>;
}
