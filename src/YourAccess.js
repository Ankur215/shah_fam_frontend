// "Your access": every section of the family space, in two groups — the ones
// this account can open, and the ones to ask the super admin for. Opened from
// the signed-in account at the foot of the sidebar, so every account can
// reach it.
import FormDialog from './FormDialog';
import { REMINDERS_ICON_COLOR, SECTIONS } from './sections';
import { BadgeGlyph } from './icons';

// One entry per place in the sidebar. `access` is the account permission that
// opens it: Notes, Reminders and Habits share one permission; Gifts and
// Charity have one each. Sorted into the sidebar's section order.
const sectionIndex = (item) => SECTIONS.findIndex((section) => section.accessPages.includes(item.access));
const ACCESS_ITEMS = [
  { id: 'family', access: 'family', title: 'Family members & tree', icon: '⌂', color: 'teal',
    description: 'Family profiles, relationships and the family hierarchy.' },
  { id: 'milestones', access: 'milestones', title: 'Household', icon: '⚑', color: 'purple',
    description: 'Keep milestones, the phone numbers your home relies on and the subscriptions you pay for, and share them with family.' },
  { id: 'notes', access: 'notes', title: 'Notes', icon: '✎', color: 'blue',
    description: 'Write and keep notes, recipes, plans and family information.' },
  { id: 'reminders', access: 'notes', title: 'Reminders', icon: '◷', color: REMINDERS_ICON_COLOR,
    description: 'Reminder lists with due dates and repeats. Comes with Notes access.' },
  { id: 'habits', access: 'notes', title: 'Habits', icon: '✓', color: 'green',
    description: 'Track daily routines and streaks. Comes with Notes access.' },
  { id: 'gifts', access: 'gifts', title: 'Gifts', icon: '🎁', color: 'orange',
    description: 'Gifts given to and received from family and friends.' },
  { id: 'charity', access: 'charity', title: 'Charity', icon: '🤲', color: 'rose',
    description: 'Donations, volunteering and other contributions.' },
  { id: 'medical', access: 'medical', title: 'Medical reports', icon: '✚', color: 'red',
    description: 'Family health information, medical reports and readings.' },
  { id: 'travel', access: 'travel', title: 'Travel & Experiences', icon: '✈', color: 'indigo',
    description: 'Trips, restaurants, dishes and favorite places, with a map and insights.' },
  ...SECTIONS.filter((section) => section.standalone).map((section) => ({
    id: section.id, access: section.accessPages[0], title: section.title, icon: section.icon,
    color: section.color, description: section.description,
  })),
].sort((a, b) => sectionIndex(a) - sectionIndex(b));

function AccessGroup({ heading, label, items, status, enabled }) {
  if (!items.length) return null;
  return <section className="your-access-group" aria-label={label}>
    <h3 className="your-access-heading">{heading} <span className="your-access-count">{items.length}</span></h3>
    <div className="introduction-module-column">
      {items.map((item) => <article key={item.id}
        className={`introduction-module ${enabled ? 'introduction-module-enabled' : 'introduction-module-locked'}`}>
        <span className={`introduction-module-icon icon-badge icon-badge-${enabled ? item.color : 'gray'}`} aria-hidden="true">
          <BadgeGlyph glyph={item.icon} />
        </span>
        <div>
          <div className="introduction-module-title">
            <h4>{item.title}</h4>
            <span className={`introduction-access-status${enabled ? '' : ' your-access-status-locked'}`}>{status}</span>
          </div>
          <p>{item.description}</p>
        </div>
      </article>)}
    </div>
  </section>;
}

export default function YourAccess({ role, accessPages, onClose, onOpenSharing, onOpenHelp }) {
  const isSuperAdmin = role === 'super_admin';
  const available = ACCESS_ITEMS.filter((item) => accessPages.includes(item.access));
  const missing = ACCESS_ITEMS.filter((item) => !accessPages.includes(item.access));
  return <FormDialog title="Your access" onClose={onClose}
    description={`This account can open ${available.length} of the ${ACCESS_ITEMS.length} sections of your family space.`}>
    <div className="your-access-modules">
      <AccessGroup heading="You can open" label="Available sections" items={available} status="Available" enabled />
      <AccessGroup heading={isSuperAdmin ? 'Not turned on' : 'Ask your super admin'}
        label={isSuperAdmin ? 'Sections to manage' : 'Sections to request'} items={missing}
        status={isSuperAdmin ? 'Manage in User accounts' : 'Ask your super admin'} enabled={false} />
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
      <p className="nr-help">Want family members to see what you add? Share whole sections or single items.</p>
      <button type="button" className="secondary-button" onClick={onOpenSharing}>Manage sharing</button>
    </div>}
    {onOpenHelp && <div className="your-access-sharing">
      <p className="nr-help">New here? Learn how the site works and who sees what.</p>
      <button type="button" className="secondary-button" onClick={onOpenHelp}>How this site works</button>
    </div>}
  </FormDialog>;
}
