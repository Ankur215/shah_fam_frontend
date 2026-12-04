import { useEffect, useState } from 'react';
import FormDialog from './FormDialog';
import { API_URL, apiJson } from './api';
import UpcomingEventCard, { useCurrentTime } from './UpcomingEventCard';
import { formatElapsedYears } from './elapsedYears';
import { memberFullName } from './members';
import { formatDate as displayDate, localDateString } from './dates';
import { AddIcon } from './icons';
import EmptyState from './EmptyState';
import ShareDialog from './Sharing';

const endpoint = `${API_URL}/api/important-dates`;

export function nextDate(date, yearly, today = localDateString(new Date())) {
  if (!yearly || date > today) return date;
  const [, month, day] = date.split('-').map(Number);
  const occurrence = (year) => {
    const lastDay = new Date(year, month, 0).getDate();
    return `${year}-${String(month).padStart(2, '0')}-${String(Math.min(day, lastDay)).padStart(2, '0')}`;
  };
  const year = Number(today.slice(0, 4));
  const thisYear = occurrence(year);
  return thisYear < today ? occurrence(year + 1) : thisYear;
}

function ImportantDates({ members, membersLoading, membersError, onRetryMembers, canEdit, searchRequest }) {
  const [dates, setDates] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [editing, setEditing] = useState(null);
  const [sharing, setSharing] = useState(null);
  const [search, setSearch] = useState('');
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState('');
  const now = useCurrentTime();

  useEffect(() => {
    if (searchRequest) setSearch(searchRequest.query);
  }, [searchRequest]);

  useEffect(() => {
    let current = true;
    setLoading(true);
    setLoadError(false);
    setError('');
    async function load() {
      try {
        const data = await apiJson(endpoint);
        if (!Array.isArray(data)) throw new Error('Unexpected response from the server.');
        if (current) setDates(data);
      } catch (loadError) {
        if (current) {
          setLoadError(true);
          setError(`Could not load milestones. ${loadError.message}`);
        }
      } finally {
        if (current) setLoading(false);
      }
    }
    load();
    return () => { current = false; };
  }, [attempt]);

  async function save(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const title = form.get('title').trim();
    if (!title) {
      setFormError('Enter a title.');
      return;
    }
    setBusy(true);
    setFormError('');
    try {
      const saved = await apiJson(
        editing.id ? `${endpoint}/${editing.id}` : endpoint,
        {
          method: editing.id ? 'PUT' : 'POST',
          body: JSON.stringify({
            title,
            date: form.get('date'),
            repeatYearly: form.get('repeatYearly') === 'yearly',
            familyMemberId: form.get('familyMemberId') ? Number(form.get('familyMemberId')) : null,
            ...(editing.legacyVisibility ? { legacyVisibility: form.get('legacyVisibility') === 'on' } : {}),
          }),
        }
      );
      setDates((previous) => editing.id
        ? previous.map((item) => item.id === saved.id ? saved : item)
        : [...previous, saved]);
      setEditing(null);
    } catch (saveError) {
      setFormError(`Could not save milestone. ${saveError.message}`);
    } finally {
      setBusy(false);
    }
  }

  async function remove(item) {
    if (!window.confirm(`Delete "${item.title}"?`)) return;
    setBusy(true);
    setError('');
    try {
      await apiJson(`${endpoint}/${item.id}`, { method: 'DELETE' });
      setDates((previous) => previous.filter((date) => date.id !== item.id));
    } catch (deleteError) {
      setError(`Could not delete milestone. ${deleteError.message}`);
    } finally {
      setBusy(false);
    }
  }

  async function moveDate(index, offset) {
    const destination = index + offset;
    if (busy || search.trim() || destination < 0 || destination >= ownedEvents.length) return;
    const reordered = [...ownedEvents];
    [reordered[index], reordered[destination]] = [reordered[destination], reordered[index]];
    const previousDates = dates;
    const optimistic = new Map(reordered.map((item, sortOrder) => [item.id, { ...item, sortOrder }]));
    setDates((previous) => previous.map((item) => optimistic.get(item.id) || item));
    setBusy(true);
    setError('');
    try {
      const saved = await apiJson(`${endpoint}/order`, {
        method: 'PUT',
        body: JSON.stringify({ dateIds: reordered.map((item) => item.id) }),
      });
      if (!Array.isArray(saved)) throw new Error('Unexpected response from the server.');
      const savedById = new Map(saved.map((item) => [item.id, item]));
      setDates((previous) => previous.map((item) => savedById.get(item.id) || item));
    } catch (reorderError) {
      setDates(previousDates);
      setError(`Could not reorder milestones. ${reorderError.message}`);
    } finally {
      setBusy(false);
    }
  }

  const today = localDateString(new Date(now));
  const chronologicalEvents = dates
    .map((item) => ({ ...item, next: nextDate(item.date, item.repeatYearly, today) }))
    .sort((a, b) => {
      const aPast = a.next < today;
      const bPast = b.next < today;
      return Number(aPast) - Number(bPast) ||
        (aPast ? b.next.localeCompare(a.next) : a.next.localeCompare(b.next)) ||
        a.title.localeCompare(b.title);
    });
  const events = [...chronologicalEvents].sort((a, b) => {
    if (a.sortOrder == null && b.sortOrder == null) return 0;
    if (a.sortOrder == null) return 1;
    if (b.sortOrder == null) return -1;
    return a.sortOrder - b.sortOrder;
  });
  const ownedEvents = events.filter((item) => item.isOwner);
  const upcoming = chronologicalEvents.find((item) => item.next >= today);
  const query = search.trim().toLowerCase();
  const filteredEvents = query ? events.filter((item) => {
    const member = members.find((person) => person.id === item.familyMemberId);
    return [
      item.title, member?.firstName, member?.lastName, item.memberName, item.date, displayDate(item.date),
    ].filter(Boolean).join(' ').toLowerCase().includes(query);
  }) : events;

  return (
    <>
    <div className="summary-row important-dates-summary">
      <UpcomingEventCard
        date={!loading && !loadError ? upcoming?.next : undefined}
        description={upcoming && chronologicalEvents.filter((item) => item.next === upcoming.next)
          .map((item) => item.title).join(' · ')}
        now={now}
        emptyMessage={loading ? 'Loading upcoming events…'
          : loadError ? 'Upcoming events are unavailable.'
            : 'No upcoming milestones'}
      />
    </div>
    <section className="family-list-section important-dates" aria-labelledby="important-dates-heading">
      <h2 id="important-dates-heading" className="visually-hidden">Milestones</h2>
      <div className="members-panel nr-search-panel family-list-toolbar">
        <div className="member-toolbar nr-search-toolbar">
          <label className="search-box">
            <span className="search-icon" aria-hidden="true">⌕</span>
            <span className="visually-hidden">Search milestones</span>
            <input
              type="search"
              placeholder="Search by title, member, or date..."
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </label>
          <div className="nr-search-actions">
            <span className="member-count">
              {filteredEvents.length} {filteredEvents.length === 1 ? 'milestone' : 'milestones'}
            </span>
            {canEdit && <button aria-label="Add milestone" className="primary-button" type="button" disabled={busy} onClick={() => {
              setFormError('');
              setEditing({});
            }}><AddIcon />Milestone</button>}
          </div>
        </div>
      </div>
      <div className="members-panel">
      {!canEdit && <p className="family-readonly-note">Milestones are read-only.</p>}
      {error && <div className="error-message" role="alert">
        <span>{error}</span>
        <button className="retry-button" type="button" onClick={() => setAttempt((value) => value + 1)}>Reload</button>
      </div>}
      {membersError && <div className="error-message" role="alert">
        <span>Could not load family member choices.</span>
        <button className="retry-button" type="button" onClick={onRetryMembers}>Retry</button>
      </div>}
      {loading || membersLoading ? <div role="status"><EmptyState icon="⚑" color="purple" title="Loading milestones…" /></div>
        : filteredEvents.length ? <div className="important-date-list">
          {filteredEvents.map((item) => {
            const member = members.find((person) => person.id === item.familyMemberId);
            const memberName = item.memberName || (member && memberFullName(member));
            const ownerIndex = ownedEvents.findIndex((date) => date.id === item.id);
            const elapsed = formatElapsedYears(item.date, 'ago', new Date(now));
            return <article className="important-date-row" key={item.id}>
              <span className="important-date-icon icon-badge icon-badge-purple" aria-hidden="true">⚑</span>
              <div className="important-date-details">
                <div className="important-date-label">
                  <strong className="important-date-title">{item.title}</strong>
                  <span>{item.repeatYearly ? 'Yearly' : 'One-time'}
                    {memberName && ` · ${memberName}${item.memberArchived ? ' (archived)' : ''}`}
                    {!item.isOwner && ' · Shared with you'}
                  </span>
                  {item.legacyVisibility && item.isOwner && <span>Existing family visibility</span>}
                </div>
                <div className="important-date-when">
                  <strong>{displayDate(item.date)}</strong>
                  {elapsed && <span className="elapsed-years">{elapsed}</span>}
                </div>
              </div>
              {canEdit && item.isOwner && <div className="member-actions">
                <button className="member-move-button" type="button" disabled={busy || loadError || Boolean(query) || ownerIndex === 0} title={query ? 'Clear search to reorder your milestones' : 'Move up'} aria-label={`Move ${item.title} up`} onClick={() => moveDate(ownerIndex, -1)}>↑</button>
                <button className="member-move-button" type="button" disabled={busy || loadError || Boolean(query) || ownerIndex === ownedEvents.length - 1} title={query ? 'Clear search to reorder your milestones' : 'Move down'} aria-label={`Move ${item.title} down`} onClick={() => moveDate(ownerIndex, 1)}>↓</button>
                <button className="member-edit-button" type="button" disabled={busy} aria-label={`Share ${item.title}`} onClick={() => setSharing(item)}>Share</button>
                <button className="member-edit-button" type="button" disabled={busy} aria-label={`Edit ${item.title}`} onClick={() => { setFormError(''); setEditing(item); }}>Edit</button>
                <button className="member-edit-button member-delete-button" type="button" disabled={busy} aria-label={`Delete ${item.title}`} onClick={() => remove(item)}>Delete</button>
              </div>}
            </article>;
          })}
        </div> : !error && !membersError && <EmptyState icon={query ? '⌕' : '⚑'} color={query ? 'gray' : 'purple'}
          title={query ? 'No milestones found' : 'No milestones yet'}>
          {query ? 'Try another title, member, or date.' : 'Add a moment like moving into your home or buying your first car.'}
        </EmptyState>}
      <p className="storage-note">Yearly milestones on February 29 are observed on February 28 in non-leap years.</p>
      </div>
      {editing && <FormDialog title={editing.id ? 'Edit milestone' : 'Add milestone'} onClose={() => setEditing(null)} isBusy={busy}>
        <form onSubmit={save}>
          <div className="form-grid">
            <label>Title<input name="title" defaultValue={editing.title || ''} maxLength={255} required placeholder="e.g. Bought our first home" /></label>
            <label>Date<input name="date" type="date" defaultValue={editing.date || ''} required /></label>
            <label>Repeats<select name="repeatYearly" defaultValue={editing.repeatYearly ? 'yearly' : 'once'}>
              <option value="once">One-time</option><option value="yearly">Yearly</option>
            </select></label>
            <label>Family member (optional)<select name="familyMemberId" defaultValue={editing.familyMemberId || ''}>
              <option value="">No family member</option>
              {editing.familyMemberId && !members.some((member) => member.id === editing.familyMemberId) &&
                <option value={editing.familyMemberId}>{editing.memberName || 'Family member'}{editing.memberArchived ? ' (archived)' : ''}</option>}
              {members.map((member) => <option key={member.id} value={member.id}>{memberFullName(member)}</option>)}
            </select></label>
          </div>
          {editing.legacyVisibility && <label>
            <input name="legacyVisibility" type="checkbox" defaultChecked />
            Keep the previous family visibility for this milestone
            <small>Uncheck to make it private except for people you explicitly share with. This cannot be undone.</small>
          </label>}
          {formError && <p className="error-message" role="alert">{formError}</p>}
          <div className="form-actions">
            <button type="button" className="secondary-button" disabled={busy} onClick={() => setEditing(null)}>Cancel</button>
            <button type="submit" className="primary-button" disabled={busy}>{busy ? 'Saving…' : 'Save milestone'}</button>
          </div>
        </form>
      </FormDialog>}
      {sharing && <ShareDialog module="milestone" itemType="item" item={sharing}
        title={`Share ${sharing.title}`} viewOnly onClose={() => setSharing(null)}
        privateText={sharing.legacyVisibility ? 'No additional people selected.' : 'Only you can see this.'}
        notice={sharing.legacyVisibility ? 'Previous family visibility still applies until changed in Edit.' : undefined} />}
    </section>
    </>
  );
}

export default ImportantDates;
