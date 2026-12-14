// Search across every section the person can open: family members, notes,
// reminders, habits, gifts, charity, medical reports, travel and every standalone module. Results are
// grouped by section; choosing one opens that section with its own search
// filled in, so the item is right there.
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { API_URL, apiJson } from './api';
import { medicalApi } from './medicalApi';
import { STANDALONE_MODULES } from './modules';
import { REMINDERS_ICON_COLOR, SECTIONS } from './sections';
import { BadgeGlyph } from './icons';
import { plannerTabOn } from './plannerTabs';
import { noteListText } from './noteDocument';

const GROUP_LIMIT = 5;
const EMPTY_TRAVEL = { query: '', results: [], loading: false, error: false };

// Sections, in sidebar order, with how to load and read their records.
const SOURCES = [
  { id: 'members', label: 'Family members', icon: '⌂', color: 'teal', access: 'family' },
  { id: 'milestones', label: 'Milestones', icon: '⚑', color: 'purple', access: 'milestones', url: '/api/important-dates' },
  { id: 'contacts', label: 'Go-to Contacts', icon: '☎', color: 'cyan', access: 'milestones', url: '/api/household-contacts' },
  { id: 'subscriptions', label: 'Subscriptions', icon: '↻', color: 'slate', access: 'milestones', url: '/api/subscriptions' },
  { id: 'notebook', label: 'Notebooks', icon: '❏', color: 'indigo', access: 'notes', url: '/api/notebooks' },
  { id: 'notes', label: 'Notes', icon: '✎', color: 'blue', access: 'notes', url: '/api/notes', tab: 'Notes' },
  { id: 'reminders', label: 'Reminders', icon: '◷', color: REMINDERS_ICON_COLOR, access: 'notes', url: '/api/reminders', tab: 'Reminders' },
  { id: 'habits', label: 'Habits', icon: '✓', color: 'green', access: 'notes', url: '/api/habits' },
  { id: 'gifts', label: 'Gifts', icon: '🎁', color: 'fuchsia', access: 'gifts', url: '/api/gifts' },
  { id: 'charity', label: 'Charity', icon: '🤲', color: 'rose', access: 'charity', url: '/api/charity-records' },
  { id: 'medical', label: 'Medical reports', icon: '✚', color: 'red', access: 'medical', url: '/api/medical/reports' },
  { id: 'travel', label: 'Travel & Experiences', icon: '✈', color: 'indigo', access: 'travel' },
];

// Standalone modules join the search from their registry entry (modules.js); no edit here.
const MODULE_SOURCES = STANDALONE_MODULES.filter((module) => module.search).map((module) => {
  const section = SECTIONS.find((item) => item.pages.includes(module.page));
  return {
    id: module.page, label: section.label, icon: section.icon, color: section.color, access: module.page,
    url: module.search.url, listKey: module.search.listKey, describe: module.search.describe,
  };
});
const ALL_SOURCES = [...SOURCES, ...MODULE_SOURCES];

function plainText(html) {
  return String(html || '').replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
}

// The searchable text, the title and a short detail line for each kind of record.
function describe(sourceId, item) {
  switch (sourceId) {
    case 'members': {
      const name = `${item.firstName || ''} ${item.lastName || ''}`.trim();
      return { title: name, detail: item.relationship || '', text: [name, item.relationship, item.email, item.phone] };
    }
    case 'notebook':
      return { title: item.title || 'Untitled notebook', detail: '', text: [item.title, plainText(noteListText(item.content))] };
    case 'notes':
      // A locked note's text is encrypted, so only its title is searched. Rich
      // notes are stored as a document, so only their words are searched.
      return { title: item.title || 'Untitled note', detail: [item.group_name, ...(item.tags || [])].filter(Boolean).join(' · '),
        text: item.is_locked ? [item.title]
          : [item.title, plainText(noteListText(item.content)), item.group_name, ...(item.tags || [])] };
    case 'milestones':
      return { title: item.title, detail: [item.memberName, item.date].filter(Boolean).join(' · '),
        text: [item.title, item.memberName, item.date] };
    case 'contacts':
      return { title: item.name, detail: [item.category, item.phone].filter(Boolean).join(' · '),
        text: [item.name, item.category, item.phone, item.alternatePhone, item.notes], query: item.name };
    case 'subscriptions':
      return { title: item.name, detail: [item.category, item.plan].filter(Boolean).join(' · '),
        text: [item.name, item.category, item.plan, item.login, item.notes], query: item.name };
    case 'reminders':
      return { title: item.title, detail: [item.due_date, item.is_completed ? 'Completed' : ''].filter(Boolean).join(' · '),
        text: [item.title, item.description, ...(item.tags || [])] };
    case 'habits':
      return { title: item.name, detail: item.group_name || '', text: [item.name, item.description, item.group_name] };
    case 'gifts':
      return { title: `${item.giftName} — ${item.recipientName}`, detail: [item.direction, item.occasion, item.dateGiven].filter(Boolean).join(' · '),
        text: [item.giftName, item.recipientName, item.occasion, item.notes], query: item.recipientName };
    case 'charity':
      return { title: item.organization, detail: [item.activity, item.datePerformed].filter(Boolean).join(' · '),
        text: [item.organization, item.activity, item.workType, item.notes], query: item.organization };
    case 'medical':
      return { title: item.title, detail: [item.category, item.reportDate, item.provider].filter(Boolean).join(' · '),
        text: [item.title, item.category, item.provider, ...(item.tags || [])] };
    default:
      return { title: '', detail: '', text: [] };
  }
}

function matches(values, words) {
  const haystack = values.filter(Boolean).join(' ').toLowerCase();
  return words.every((word) => haystack.includes(word));
}

async function loadMedicalReports() {
  const profiles = await medicalApi.profiles();
  if (!Array.isArray(profiles) || !profiles.every((profile) =>
    typeof profile.key === 'string' && typeof profile.name === 'string' &&
    Number.isInteger(profile.ownerUserId) && (profile.familyMemberId == null || Number.isInteger(profile.familyMemberId)))) {
    throw new Error('Invalid medical profiles.');
  }
  const results = await Promise.allSettled(profiles.map(async (profile) => {
    const reports = await medicalApi.reports(profile);
    if (!Array.isArray(reports)) throw new Error('Invalid medical reports.');
    return reports.map((report) => ({ ...report, searchProfile: profile }));
  }));
  return {
    records: results.flatMap((result) => result.status === 'fulfilled' ? result.value : []),
    incomplete: results.some((result) => result.status === 'rejected'),
  };
}

export default function GlobalSearch({ access, members, onOpen }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [data, setData] = useState({});
  const [failed, setFailed] = useState([]);
  const [loading, setLoading] = useState(false);
  const [travel, setTravel] = useState(EMPTY_TRAVEL);
  const input = useRef(null);
  const trigger = useRef(null);
  const titleId = useId();
  const sources = ALL_SOURCES.filter((source) => access[source.access] && (!source.tab || plannerTabOn(source.tab)));

  // Load each section's records when the panel opens (fresh each time).
  useEffect(() => {
    if (!open) return undefined;
    let current = true;
    setLoading(true);
    const remote = sources.filter((source) => source.url);
    Promise.allSettled(remote.map((source) => source.id === 'medical'
      ? loadMedicalReports() : apiJson(`${API_URL}${source.url}`))).then((results) => {
      if (!current) return;
      const next = {};
      const errors = [];
      results.forEach((result, index) => {
        if (result.status === 'fulfilled' && remote[index].id === 'medical') {
          next.medical = result.value.records;
          if (result.value.incomplete) errors.push(remote[index].label);
        } else if (result.status === 'fulfilled' && remote[index].listKey && Array.isArray(result.value?.[remote[index].listKey])) {
          next[remote[index].id] = result.value[remote[index].listKey];
        } else if (result.status === 'fulfilled' && Array.isArray(result.value)) next[remote[index].id] = result.value;
        else errors.push(remote[index].label);
      });
      setData(next);
      setFailed(errors);
      setLoading(false);
    });
    return () => { current = false; };
    // Sources only change with access, which reopening picks up.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // Travel has its own server search (it covers journals, places and dishes).
  const text = query.trim();
  useEffect(() => {
    if (!open || !access.travel || text.length < 2) return undefined;
    let current = true;
    setTravel({ query: text, results: [], loading: true, error: false });
    const timer = setTimeout(() => {
      apiJson(`${API_URL}/api/travel/search?q=${encodeURIComponent(text)}`)
        .then((results) => {
          if (!Array.isArray(results)) throw new Error('Invalid travel search results.');
          if (current) setTravel({ query: text, results, loading: false, error: false });
        })
        .catch(() => {
          if (current) setTravel({ query: text, results: [], loading: false, error: true });
        });
    }, 250);
    return () => { current = false; clearTimeout(timer); };
  }, [open, access.travel, text]);

  useEffect(() => {
    if (open) input.current?.focus();
  }, [open]);

  const groups = useMemo(() => {
    const words = text.toLowerCase().split(/\s+/).filter(Boolean);
    if (!words.length || text.length < 2) return [];
    return sources.flatMap((source) => {
      let items = [];
      if (source.id === 'travel') {
        items = travel.query === text ? travel.results.map((item) => ({
          key: `${item.type}-${item.id}`, title: item.title,
          detail: [item.subtitle, item.date].filter(Boolean).join(' · '), query: text,
        })) : [];
      } else {
        const records = source.id === 'members' ? members : data[source.id] || [];
        items = records.map((item) => ({ item, ...(source.describe || ((record) => describe(source.id, record)))(item) }))
          .filter((entry) => entry.title && matches(entry.text, words))
          .map((entry) => ({
            key: source.id === 'medical' ? `${entry.item.searchProfile.key}:${entry.item.id}` : entry.item.id,
            title: entry.title, detail: entry.detail, query: entry.query || entry.title,
            profile: entry.item.searchProfile, habitId: entry.item.id, habitArchived: Boolean(entry.item.is_archived),
          }));
      }
      if (source.id === 'medical') {
        const profiles = [...new Map(items.map((item) => [item.profile.key, item.profile])).values()];
        return profiles.map((profile) => ({
          ...source, key: `${source.id}:${profile.key}`, label: `${source.label} · ${profile.name}`, profileKey: profile.key,
          items: items.filter((item) => item.profile.key === profile.key),
        }));
      }
      if (source.id === 'habits') {
        return [false, true].map((archived) => ({
          ...source, key: `${source.id}:${archived}`, label: archived ? 'Archived habits' : source.label,
          habitArchived: archived, items: items.filter((item) => item.habitArchived === archived),
        }));
      }
      return [{ ...source, key: source.id, items }];
    }).filter((group) => group.items.length);
  }, [sources, text, travel, data, members]);

  function close() {
    setOpen(false);
    setQuery('');
    setTravel(EMPTY_TRAVEL);
    trigger.current?.focus();
  }

  function choose(group, item) {
    setOpen(false);
    setQuery('');
    setTravel(EMPTY_TRAVEL);
    onOpen({
      section: group.id, query: item.query,
      ...(group.id === 'medical' ? { profileKey: group.profileKey } : {}),
      ...(group.id === 'habits' ? { habitArchived: group.habitArchived, ...(item.habitId != null ? { habitId: item.habitId } : {}) } : {}),
    });
  }

  const total = groups.reduce((sum, group) => sum + group.items.length, 0);
  const travelPending = access.travel && text.length >= 2 && (travel.query !== text || travel.loading);
  const failedSections = [...failed, ...(travel.query === text && travel.error ? ['Travel & Experiences'] : [])];
  return <>
    <button ref={trigger} type="button" className="global-search-trigger" onClick={() => setOpen(true)}
      aria-haspopup="dialog" title="Search everything">
      <span className="search-icon" aria-hidden="true">⌕</span>
      <span className="global-search-trigger-text">Search everything…</span>
    </button>
    {open && <div className="global-search-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) close(); }}>
      <section className="global-search-panel" role="dialog" aria-modal="true" aria-labelledby={titleId}
        onKeyDown={(event) => { if (event.key === 'Escape') { event.preventDefault(); close(); } }}>
        <h2 id={titleId} className="visually-hidden">Search everything</h2>
        <div className="global-search-input">
          <span className="search-icon" aria-hidden="true">⌕</span>
          <input ref={input} type="search" value={query} onChange={(event) => setQuery(event.target.value)}
            aria-label="Search everything" placeholder="Search people, notes, reminders, gifts, reports, trips…" />
          <button type="button" className="global-search-close" onClick={close}>Close</button>
        </div>
        <div className="global-search-results" aria-live="polite">
          {text.length < 2 ? <p className="global-search-hint">
            Type at least two letters to search {sources.map((source) => source.label.toLowerCase()).join(', ')}.</p>
            : (loading || travelPending) && !total ? <p className="global-search-hint" role="status">Searching…</p>
              : !total && !failedSections.length ? <p className="global-search-hint">Nothing matches “{text}”.</p>
                : !total ? null
                : <p className="visually-hidden" role="status">{total} {total === 1 ? 'result' : 'results'}</p>}
          {groups.map((group) => <section key={group.key} className="global-search-group" aria-label={group.label}>
            <h3><span className={`icon-badge icon-badge-${group.color} global-search-group-icon`} aria-hidden="true"><BadgeGlyph glyph={group.icon} /></span>
              {group.label}<span className="global-search-count">{group.items.length}</span></h3>
            <ul>
              {group.items.slice(0, GROUP_LIMIT).map((item) => <li key={item.key}>
                <button type="button" onClick={() => choose(group, item)}>
                  <strong>{item.title}</strong>
                  {item.detail && <span>{item.detail}</span>}
                </button>
              </li>)}
            </ul>
            {group.items.length > GROUP_LIMIT && <button type="button" className="global-search-more"
              onClick={() => choose(group, { query: text })}>See all {group.items.length} in {group.label} →</button>}
          </section>)}
          {failedSections.length > 0 && text.length >= 2 && <p className="global-search-hint" role="alert">Could not search {failedSections.join(', ')} right now.</p>}
        </div>
      </section>
    </div>}
  </>;
}
