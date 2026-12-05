// Search across every section the person can open: family members, notes,
// reminders, habits, gifts, charity, medical reports and travel. Results are
// grouped by section; choosing one opens that section with its own search
// filled in, so the item is right there.
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { API_URL, apiJson } from './api';
import { REMINDERS_ICON_COLOR } from './sections';

const GROUP_LIMIT = 5;

// Sections, in sidebar order, with how to load and read their records.
const SOURCES = [
  { id: 'members', label: 'Family members', icon: '⌂', color: 'teal', access: 'family' },
  { id: 'milestones', label: 'Milestones', icon: '⚑', color: 'purple', access: 'milestones', url: '/api/important-dates' },
  { id: 'notes', label: 'Notes', icon: '✎', color: 'blue', access: 'notes', url: '/api/notes' },
  { id: 'reminders', label: 'Reminders', icon: '◷', color: REMINDERS_ICON_COLOR, access: 'notes', url: '/api/reminders' },
  { id: 'habits', label: 'Habits', icon: '✓', color: 'green', access: 'notes', url: '/api/habits' },
  { id: 'gifts', label: 'Gifts', icon: '▤', color: 'orange', access: 'gifts', url: '/api/gifts' },
  { id: 'charity', label: 'Charity', icon: '♡', color: 'rose', access: 'charity', url: '/api/charity-records' },
  { id: 'medical', label: 'Medical reports', icon: '✚', color: 'red', access: 'medical', url: '/api/medical/reports' },
  { id: 'travel', label: 'Travel & Experiences', icon: '✈', color: 'indigo', access: 'travel' },
];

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
    case 'notes':
      // A locked note's text is encrypted, so only its title is searched.
      return { title: item.title || 'Untitled note', detail: [item.group_name, ...(item.tags || [])].filter(Boolean).join(' · '),
        text: item.is_locked ? [item.title] : [item.title, plainText(item.content), item.group_name, ...(item.tags || [])] };
    case 'milestones':
      return { title: item.title, detail: [item.memberName, item.date].filter(Boolean).join(' · '),
        text: [item.title, item.memberName, item.date] };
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

export default function GlobalSearch({ access, members, onOpen }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [data, setData] = useState({});
  const [failed, setFailed] = useState([]);
  const [loading, setLoading] = useState(false);
  const [travel, setTravel] = useState({ query: '', results: [] });
  const input = useRef(null);
  const trigger = useRef(null);
  const titleId = useId();
  const sources = SOURCES.filter((source) => access[source.access]);

  // Load each section's records when the panel opens (fresh each time).
  useEffect(() => {
    if (!open) return undefined;
    let current = true;
    setLoading(true);
    const remote = sources.filter((source) => source.url);
    Promise.allSettled(remote.map((source) => apiJson(`${API_URL}${source.url}`))).then((results) => {
      if (!current) return;
      const next = {};
      const errors = [];
      results.forEach((result, index) => {
        if (result.status === 'fulfilled' && Array.isArray(result.value)) next[remote[index].id] = result.value;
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
    const timer = setTimeout(() => {
      apiJson(`${API_URL}/api/travel/search?q=${encodeURIComponent(text)}`)
        .then((results) => current && setTravel({ query: text, results: Array.isArray(results) ? results : [] }))
        .catch(() => current && setTravel({ query: text, results: [] }));
    }, 250);
    return () => { current = false; clearTimeout(timer); };
  }, [open, access.travel, text]);

  useEffect(() => {
    if (open) input.current?.focus();
  }, [open]);

  const groups = useMemo(() => {
    const words = text.toLowerCase().split(/\s+/).filter(Boolean);
    if (!words.length || text.length < 2) return [];
    return sources.map((source) => {
      let items = [];
      if (source.id === 'travel') {
        items = travel.query === text ? travel.results.map((item) => ({
          key: `${item.type}-${item.id}`, title: item.title,
          detail: [item.subtitle, item.date].filter(Boolean).join(' · '), query: text,
        })) : [];
      } else {
        const records = source.id === 'members' ? members : data[source.id] || [];
        items = records.map((item) => ({ item, ...describe(source.id, item) }))
          .filter((entry) => entry.title && matches(entry.text, words))
          .map((entry) => ({ key: entry.item.id, title: entry.title, detail: entry.detail, query: entry.query || entry.title }));
      }
      return { ...source, items };
    }).filter((group) => group.items.length);
  }, [sources, text, travel, data, members]);

  function close() {
    setOpen(false);
    setQuery('');
    trigger.current?.focus();
  }

  function choose(group, item) {
    setOpen(false);
    setQuery('');
    onOpen({ section: group.id, query: item.query });
  }

  const total = groups.reduce((sum, group) => sum + group.items.length, 0);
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
            : loading && !total ? <p className="global-search-hint" role="status">Searching…</p>
              : !total ? <p className="global-search-hint">Nothing matches “{text}”.</p>
                : <p className="visually-hidden" role="status">{total} {total === 1 ? 'result' : 'results'}</p>}
          {groups.map((group) => <section key={group.id} className="global-search-group" aria-label={group.label}>
            <h3><span className={`icon-badge icon-badge-${group.color} global-search-group-icon`} aria-hidden="true">{group.icon}</span>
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
          {failed.length > 0 && text.length >= 2 && <p className="global-search-hint">Could not search {failed.join(', ')} right now.</p>}
        </div>
      </section>
    </div>}
  </>;
}
