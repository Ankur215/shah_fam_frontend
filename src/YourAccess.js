// "Your access": every section of the family space, marked Available or, for
// sections this account cannot open, who to ask. Opened from the signed-in
// account at the foot of the sidebar, so every account can reach it.
import FormDialog from './FormDialog';
import { SECTIONS, hasSectionAccess } from './sections';

export default function YourAccess({ role, accessPages, onClose }) {
  const isSuperAdmin = role === 'super_admin';
  return <FormDialog title="Your access" onClose={onClose}
    description="The sections of your family space, and which ones this account can open.">
    <div className="introduction-modules your-access-modules">
      {[true, false].map((hasAccess) => (
        <div
          className="introduction-module-column"
          key={String(hasAccess)}
          aria-label={hasAccess ? 'Available sections' : isSuperAdmin ? 'Sections to manage' : 'Sections to request'}
        >
          {SECTIONS.filter((section) => hasSectionAccess(section, accessPages) === hasAccess).map((module) => (
            <article
              className={`introduction-module ${hasAccess ? 'introduction-module-enabled' : 'introduction-module-locked'}`}
              key={module.id}
            >
              <span className={`introduction-module-icon icon-badge icon-badge-${hasAccess ? module.color : 'gray'}`} aria-hidden="true">
                {module.icon}
              </span>
              <div>
                <div className="introduction-module-title">
                  <h3>{module.title}</h3>
                  <span className="introduction-access-status">
                    {hasAccess ? 'Available' : isSuperAdmin ? 'Manage access' : 'Ask your super admin'}
                  </span>
                </div>
                <p>{module.description}</p>
              </div>
            </article>
          ))}
        </div>
      ))}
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
  </FormDialog>;
}
