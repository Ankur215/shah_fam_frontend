// "Sharing": share everything you add in a section with the people you
// choose, in one place, and see what others share with you. Folders, lists
// and single items are shared from each section (the Share button on a
// folder, note, trip, gift…).
// Sections are grouped and ordered as in the sidebar (sections.js `shares`);
// any the sidebar does not list come last, under "Other".
import { useCallback, useEffect, useState } from 'react';
import { API_URL, apiJson } from './api';
import FormDialog from './FormDialog';
import ShareDialog, { sectionShareApi } from './Sharing';
import { ActionIconButton, BadgeGlyph } from './icons';
import { SECTIONS } from './sections';

const PERMISSION_TEXT = { view: 'can view', edit: 'can edit' };

// The sidebar section a sharing section belongs to, and its place in the sidebar.
const sidebarSection = (id) => SECTIONS.find((section) => section.shares?.includes(id));
const sidebarOrder = (id) => {
  const section = sidebarSection(id);
  return section ? SECTIONS.indexOf(section) * 100 + section.shares.indexOf(id) : SECTIONS.length * 100;
};

// Sharing sections under their sidebar sections; a sidebar section with only
// one (Documents Vault, Travel) needs no heading of its own.
function groupBySidebar(ids, hasMedical) {
  const groups = SECTIONS.map((section) => ({
    id: section.id, label: section.label, icon: section.icon, color: section.color,
    ids: (section.shares || []).filter((id) => ids.includes(id)),
    medical: Boolean(section.ownSharing && hasMedical),
    // Restaurants: covered by Travel's sharing, shown so people know.
    includedIn: ids.includes(section.includedIn) ? section.includedIn : null,
  })).filter((group) => group.ids.length || group.medical || group.includedIn);
  const other = ids.filter((id) => !sidebarSection(id));
  if (other.length) groups.push({ id: 'other', label: 'Other', icon: '•', color: 'slate', ids: other, medical: false });
  return groups;
}

function listPeople(shares) {
  return shares.map((share) => `${share.name} (${PERMISSION_TEXT[share.permission]})`).join(', ');
}

// What a section share covers ("Trips, restaurants and wishlist"), when the
// name alone does not say it.
function coverage(section) {
  const plain = (text) => text.toLowerCase().replace(/&/g, 'and');
  if (plain(section.noun) === plain(section.label)) return '';
  return `${section.noun[0].toUpperCase()}${section.noun.slice(1)} · `;
}

export default function SectionSharing({ hasMedical, onOpenMedicalSharing, onOpenSection, onClose }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [sharing, setSharing] = useState(null);

  const load = useCallback(async () => {
    try {
      const result = await apiJson(`${API_URL}/api/section-shares`);
      if (!Array.isArray(result.sections) || !Array.isArray(result.given) ||
          !Array.isArray(result.received) || !result.sectionInfo ||
          ![...result.sections, ...result.given.map((share) => share.section),
            ...result.received.map((share) => share.section)].every((id) => {
            const info = result.sectionInfo[id];
            return info && ['label', 'icon', 'color', 'noun'].every((field) => typeof info[field] === 'string') &&
              typeof info.viewOnly === 'boolean';
          })) {
        throw new Error('The server returned unsupported sharing sections.');
      }
      setData(result);
      setError('');
    } catch (err) {
      setError(`Could not load sharing. ${err.message}`);
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  if (sharing) {
    const section = data.sectionInfo[sharing];
    return <ShareDialog api={sectionShareApi(sharing)} title={`Share all your ${section.label}`}
      privateText={sharing === 'milestones'
        ? 'No whole-section sharing yet; individual shares and previous family visibility may still apply.'
        : `Only you can see your ${section.noun}, unless you share single items.`}
      notice={sharing === 'milestones' ? 'Only you can delete or share your milestones. Existing individual shares and previous family visibility are unaffected when you stop sharing the section.' : undefined}
      viewOnly={section.viewOnly}
      onClose={() => { setSharing(null); load(); }} />;
  }

  return <FormDialog title="Sharing" onClose={onClose}
    description="Nothing you add is shared until you share it. Share a whole section with the people you choose, including what you add later. From each section you can also share one folder or list (with everything in it) or a single item.">
    <div className="section-sharing">
      {error && <p className="error-message" role="alert">{error}</p>}
      {!data && !error && <p className="nr-help" role="status">Loading…</p>}
      {data && <>
        <section aria-label="Your sections">
          <h3 className="section-sharing-heading">Your sections</h3>
          {groupBySidebar(data.sections, hasMedical).map((group) => {
            const titled = group.ids.length + (group.medical ? 1 : 0) + (group.includedIn ? 1 : 0) > 1;
            return <div key={group.id} className="section-sharing-group" role="group" aria-label={group.label}>
              {titled && <h4 className="section-sharing-group-heading">
                <span className={`section-sharing-group-icon icon-badge icon-badge-${group.color}`} aria-hidden="true">
                  <BadgeGlyph glyph={group.icon} /></span>{group.label}</h4>}
              <ul className="section-sharing-list">
                {group.ids.map((id) => {
                  const section = data.sectionInfo[id];
                  const shares = data.given.filter((share) => share.section === id);
                  return <li key={id}>
                    <span className={`section-sharing-icon icon-badge icon-badge-${section.color}`} aria-hidden="true"><BadgeGlyph glyph={section.icon} /></span>
                    <span className="section-sharing-text">
                      <strong>{section.label}</strong>
                      <small>{coverage(section)}{shares.length ? `Shared with ${listPeople(shares)}` : 'Not shared'}</small>
                    </span>
                    <ActionIconButton action="share" onClick={() => setSharing(id)}
                      label={`${shares.length ? 'Manage sharing for' : 'Share'} all your ${section.label}`} />
                  </li>;
                })}
                {group.includedIn && (() => {
                  const parent = data.sectionInfo[group.includedIn];
                  const shares = data.given.filter((share) => share.section === group.includedIn);
                  return <li>
                    <span className={`section-sharing-icon icon-badge icon-badge-${group.color}`} aria-hidden="true"><BadgeGlyph glyph={group.icon} /></span>
                    <span className="section-sharing-text">
                      <strong>{group.label}</strong>
                      <small>{shares.length
                        ? `Shared with ${listPeople(shares)} as part of ${parent.label}.`
                        : `Shared when you share ${parent.label}.`} To share only some, share a folder from {group.label}.</small>
                    </span>
                    {onOpenSection && <button type="button" className="secondary-button"
                      aria-label={`Open ${group.label}`} onClick={() => onOpenSection(group.id)}>Open</button>}
                  </li>;
                })()}
                {group.medical && <li>
                  <span className="section-sharing-icon icon-badge icon-badge-red" aria-hidden="true">✚</span>
                  <span className="section-sharing-text">
                    <strong>Medical reports</strong>
                    <small>Has its own sharing: everything about a person, one report, or one test.</small>
                  </span>
                  <button type="button" className="secondary-button" onClick={onOpenMedicalSharing}>Open</button>
                </li>}
              </ul>
            </div>;
          })}
        </section>
        <section aria-label="Shared with you">
          <h3 className="section-sharing-heading">Shared with you</h3>
          {data.received.length === 0
            ? <p className="nr-help">No one has shared a whole section with you yet.</p>
            : <ul className="section-sharing-list">
              {[...data.received].sort((a, b) => sidebarOrder(a.section) - sidebarOrder(b.section)).map((share) => {
                const section = data.sectionInfo[share.section];
                const place = sidebarSection(share.section);
                const within = place && place.shares.length > 1 ? `In ${place.label}. ` : '';
                return <li key={share.id}>
                  <span className={`section-sharing-icon icon-badge icon-badge-${section.color}`} aria-hidden="true"><BadgeGlyph glyph={section.icon} /></span>
                  <span className="section-sharing-text">
                    <strong>{share.name}’s {section.label}</strong>
                    <small>{within}You {PERMISSION_TEXT[share.permission]} everything they add.</small>
                  </span>
                </li>;
              })}
            </ul>}
        </section>
      </>}
    </div>
  </FormDialog>;
}
