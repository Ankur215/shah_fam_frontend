// "Sharing": share everything you add in a section with the people you
// choose, in one place, and see what others share with you. A section with
// tabs (FinTrack…) is shared whole in one step or tab by tab. Folders, lists
// and single items are shared from each section (the Share button on a
// folder, note, trip, gift…).
// With `sectionId` it shows only that sidebar section: the top bar's Share
// button opens it for the section you are in.
// Sections are grouped and ordered as in the sidebar (sections.js `shares`);
// any the sidebar does not list come last, under "Other".
import { useCallback, useEffect, useState } from 'react';
import { API_URL, apiJson } from './api';
import FormDialog from './FormDialog';
import ShareDialog, { sectionShareApi, wholeSectionShareApi } from './Sharing';
import { ActionIconButton, BadgeGlyph } from './icons';
import { SECTIONS } from './sections';
import { plannerSharing } from './plannerTabs';

const PERMISSION_TEXT = { view: 'can view', edit: 'can edit' };

// Extra words in the share dialog for sections that work differently.
const SECTION_NOTICES = {
  milestones: 'Only you can delete or share your milestones. Existing individual shares and previous family visibility are unaffected when you stop sharing the section.',
  medical: 'They can view the reports and readings of everyone you keep records for, never change or download them. To share only one person, report or test, or to allow downloads, use the Sharing tab in Medical.',
  restaurants: 'They see every restaurant and folder you have, including ones you add later. To share only some, share a folder from Restaurants.',
};

// The sidebar section a sharing section belongs to, and its place in the sidebar.
const sidebarSection = (id) => SECTIONS.find((section) => section.shares?.includes(id));
const sidebarOrder = (id) => {
  const section = sidebarSection(id);
  return section ? SECTIONS.indexOf(section) * 100 + section.shares.indexOf(id) : SECTIONS.length * 100;
};

// Sharing sections under their sidebar sections, each with its own heading
// so it is clear where one ends and the next begins.
function groupBySidebar(ids) {
  const groups = SECTIONS.map((section) => ({
    id: section.id, label: section.label, icon: section.icon, color: section.color,
    ids: (section.shares || []).filter((id) => ids.includes(id)),
    // Shared as one piece (Documents, Travel…): the row names what it shares.
    single: section.shares?.length === 1,
  })).filter((group) => group.ids.length);
  const other = ids.filter((id) => !sidebarSection(id));
  if (other.length) groups.push({ id: 'other', label: 'Other', icon: '•', color: 'slate', ids: other });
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

const EVERYTHING_NOTICE = (labels) => `People you add get every tab they can open (${labels}), including what you add later. Remove someone here to stop sharing all of it with them.`;

export default function SectionSharing({ onClose, sectionId, onShowAll }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  // { tab: id } for one tab, or { group } for a whole sidebar section.
  const [sharing, setSharing] = useState(null);

  // isCurrent is false once the dialog closed, so a late answer is ignored.
  const load = useCallback(async (isCurrent = () => true) => {
    try {
      const result = await apiJson(`${API_URL}/api/section-shares`);
      if (!isCurrent()) return;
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
      setData(plannerSharing(result));
      setError('');
    } catch (loadError) {
      if (isCurrent()) setError(`Could not load sharing. ${loadError.message}`);
    }
  }, []);
  useEffect(() => {
    let isActive = true;
    load(() => isActive);
    return () => { isActive = false; };
  }, [load]);

  const closeShare = () => { setSharing(null); load(); };
  if (sharing?.group) {
    const { group } = sharing;
    const labels = group.ids.map((id) => data.sectionInfo[id].label).join(', ');
    return <ShareDialog api={wholeSectionShareApi(group.ids)} title={`Share everything in ${group.label}`}
      privateText={`Not shared as a whole. Tabs you share on their own are listed in Sharing.`}
      notice={EVERYTHING_NOTICE(labels)}
      onClose={closeShare} />;
  }
  if (sharing) {
    const section = data.sectionInfo[sharing.tab];
    return <ShareDialog api={sectionShareApi(sharing.tab)} title={`Share all your ${section.label}`}
      privateText={sharing.tab === 'milestones'
        ? 'No whole-section sharing yet; individual shares and previous family visibility may still apply.'
        : `Only you can see your ${section.noun}, unless you share single items.`}
      notice={SECTION_NOTICES[sharing.tab]}
      viewOnly={section.viewOnly}
      onClose={closeShare} />;
  }

  const scope = sectionId ? SECTIONS.find((section) => section.id === sectionId) : null;
  const inScope = (id) => !scope || scope.shares?.includes(id);
  return <FormDialog title={scope ? `Share ${scope.label}` : 'Sharing'} onClose={onClose}
    description={scope
      ? 'Share all of it, or one tab, with the people you choose, including what you add later. To share a single item, use its Share button.'
      : 'Nothing you add is shared until you share it. Share a whole section, or one of its tabs, with the people you choose, including what you add later. From each section you can also share one folder or list (with everything in it) or a single item.'}>
    <div className="section-sharing">
      {error && <p className="error-message" role="alert">{error}</p>}
      {!data && !error && <p className="help-text" role="status">Loading…</p>}
      {data && <>
        <section aria-label="Your sections">
          <h3 className="section-sharing-heading">Your sections</h3>
          {!data.sections.some(inScope) && <p className="help-text">There is nothing here you can share.</p>}
          {groupBySidebar(data.sections.filter(inScope)).map((group) => {
            const { single } = group;
            return <div key={group.id} className="section-sharing-group" role="group" aria-label={group.label}>
              <h4 className="section-sharing-group-heading">
                <span className={`section-sharing-group-icon icon-badge icon-badge-${group.color}`} aria-hidden="true">
                  <BadgeGlyph glyph={group.icon} /></span>{group.label}</h4>
              <ul className="section-sharing-list">
                {group.ids.length > 1 && <li className="section-sharing-everything">
                  <span className={`section-sharing-icon icon-badge icon-badge-${group.color}`} aria-hidden="true"><BadgeGlyph glyph={group.icon} /></span>
                  <span className="section-sharing-text">
                    <strong>Everything in {group.label}</strong>
                    <small>Every tab at once, including what you add later</small>
                  </span>
                  <ActionIconButton action="share" onClick={() => setSharing({ group })}
                    label={`Share everything in ${group.label}`} />
                </li>}
                {group.ids.map((id) => {
                  const section = data.sectionInfo[id];
                  const shares = data.given.filter((share) => share.section === id);
                  return <li key={id}>
                    <span className={`section-sharing-icon icon-badge icon-badge-${section.color}`} aria-hidden="true"><BadgeGlyph glyph={section.icon} /></span>
                    <span className="section-sharing-text">
                      <strong>{single ? `All your ${section.noun}` : section.label}</strong>
                      <small>{single ? '' : coverage(section)}{shares.length ? `Shared with ${listPeople(shares)}` : 'Not shared'}</small>
                    </span>
                    <ActionIconButton action="share" onClick={() => setSharing({ tab: id })}
                      label={`${shares.length ? 'Manage sharing for' : 'Share'} all your ${section.label}`} />
                  </li>;
                })}
              </ul>
            </div>;
          })}
        </section>
        <section aria-label="Shared with you">
          <h3 className="section-sharing-heading">Shared with you</h3>
          {data.received.filter((share) => inScope(share.section)).length === 0
            ? <p className="help-text">No one has shared a whole section with you yet.</p>
            : <ul className="section-sharing-list">
              {data.received.filter((share) => inScope(share.section)).sort((a, b) => sidebarOrder(a.section) - sidebarOrder(b.section)).map((share) => {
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
        {scope && onShowAll && <button type="button" className="form-button" onClick={onShowAll}>
          See all your sharing</button>}
      </>}
    </div>
  </FormDialog>;
}
