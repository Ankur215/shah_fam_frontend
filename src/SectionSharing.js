// "Sharing": share everything you add in a section with family members, in
// one place, and see what others share with you. Single items can still be
// shared from each section (the Share button on a note, trip, gift…).
import { useCallback, useEffect, useState } from 'react';
import { API_URL, apiJson } from './api';
import FormDialog from './FormDialog';
import ShareDialog, { sectionShareApi } from './Sharing';

const SECTIONS = {
  notes: { label: 'Notes', icon: '✎', color: 'blue', noun: 'notes' },
  reminders: { label: 'Reminders', icon: '◷', color: 'purple', noun: 'reminders and reminder lists' },
  habits: { label: 'Habits', icon: '✓', color: 'green', noun: 'habits' },
  gifts: { label: 'Gifts', icon: '▤', color: 'orange', noun: 'gifts' },
  charity: { label: 'Charity', icon: '♡', color: 'rose', noun: 'charity records' },
  travel: { label: 'Travel & Experiences', icon: '✈', color: 'indigo', noun: 'trips, restaurants and wishlist' },
};
const PERMISSION_TEXT = { view: 'can view', edit: 'can edit' };

function listPeople(shares) {
  return shares.map((share) => `${share.name} (${PERMISSION_TEXT[share.permission]})`).join(', ');
}

export default function SectionSharing({ hasMedical, onOpenMedicalSharing, onClose }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [sharing, setSharing] = useState(null);

  const load = useCallback(async () => {
    try {
      setData(await apiJson(`${API_URL}/api/section-shares`));
      setError('');
    } catch (err) {
      setError(`Could not load sharing. ${err.message}`);
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  if (sharing) {
    const section = SECTIONS[sharing];
    return <ShareDialog api={sectionShareApi(sharing)} title={`Share all your ${section.label}`}
      privateText={`Only you can see your ${section.noun}, unless you share single items.`}
      onClose={() => { setSharing(null); load(); }} />;
  }

  return <FormDialog title="Sharing" onClose={onClose}
    description="Share everything you add in a section with family members, including what you add later. You can also share single items from each section.">
    <div className="section-sharing">
      {error && <p className="error-message" role="alert">{error}</p>}
      {!data && !error && <p className="nr-help" role="status">Loading…</p>}
      {data && <>
        <section aria-label="Your sections">
          <h3 className="section-sharing-heading">Your sections</h3>
          <ul className="section-sharing-list">
            {data.sections.map((id) => {
              const section = SECTIONS[id];
              const shares = data.given.filter((share) => share.section === id);
              return <li key={id}>
                <span className={`section-sharing-icon icon-badge icon-badge-${section.color}`} aria-hidden="true">{section.icon}</span>
                <span className="section-sharing-text">
                  <strong>{section.label}</strong>
                  <small>{shares.length ? `Shared with ${listPeople(shares)}` : 'Not shared'}</small>
                </span>
                <button type="button" className="secondary-button" onClick={() => setSharing(id)}
                  aria-label={`${shares.length ? 'Manage sharing for' : 'Share'} all your ${section.label}`}>
                  {shares.length ? 'Manage' : 'Share'}
                </button>
              </li>;
            })}
            {hasMedical && <li>
              <span className="section-sharing-icon icon-badge icon-badge-red" aria-hidden="true">✚</span>
              <span className="section-sharing-text">
                <strong>Medical reports</strong>
                <small>Has its own sharing: everything about a person, one report, or one test.</small>
              </span>
              <button type="button" className="secondary-button" onClick={onOpenMedicalSharing}>Open</button>
            </li>}
          </ul>
        </section>
        <section aria-label="Shared with you">
          <h3 className="section-sharing-heading">Shared with you</h3>
          {data.received.length === 0
            ? <p className="nr-help">No one has shared a whole section with you yet.</p>
            : <ul className="section-sharing-list">
              {data.received.map((share) => {
                const section = SECTIONS[share.section];
                return <li key={share.id}>
                  <span className={`section-sharing-icon icon-badge icon-badge-${section.color}`} aria-hidden="true">{section.icon}</span>
                  <span className="section-sharing-text">
                    <strong>{share.name}’s {section.label}</strong>
                    <small>You {PERMISSION_TEXT[share.permission]} everything they add.</small>
                  </span>
                </li>;
              })}
            </ul>}
        </section>
      </>}
    </div>
  </FormDialog>;
}
