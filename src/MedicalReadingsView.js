// Health readings: every test from every report in one table, with the
// latest and previous result, history, and a trend chart per test.
import { useEffect, useMemo, useState } from 'react';
import EmptyState from './EmptyState';
import {
  eventsForSeries,
  formatDelta,
  formatReadingDate,
  groupReadings,
  panelTrends,
  inDateRange,
  readingValue,
  rangePosition,
  testPanel,
} from './medicalReadings';
import { localDateString } from './dates';
import { ShareIcon } from './icons';
import { TrendsTable } from './MedicalReportTrends';
import { CompareChart, COMPARE_SLOTS, TrendChart } from './MedicalCharts';

export { TrendChart };

function ReadingBadges({ reading }) {
  return <>
    {reading.flag && <span className="med-badge med-badge-flag" title="Flag printed on the report">{reading.flag}</span>}
    {reading.source === 'manual' && <span className="med-badge" title="Entered by hand">Manual</span>}
    {!reading.isVerified && <span className="med-badge med-badge-warn"
      title="Read automatically and not yet checked against the report">Unverified</span>}
  </>;
}


// A dated note on the timeline ("Started vitamin D"), for adding or editing.
// Adds a note to the charts, or edits `event` when given.
export function EventForm({ series, event: existing = null, onSave, onCancel }) {
  const [date, setDate] = useState(existing?.date || localDateString());
  const [text, setText] = useState(existing?.text || '');
  const [onlyThisTest, setOnlyThisTest] = useState(existing ? Boolean(existing.testKey) : Boolean(series));
  const [error, setError] = useState('');
  return <form className="med-form med-event-form" onSubmit={async (event) => {
    event.preventDefault();
    if (!text.trim()) return setError('Write the note.');
    try {
      await onSave({ date, text: text.trim(), testKey: onlyThisTest ? existing?.testKey || series?.testKey || null : null });
    } catch (saveError) {
      setError(saveError.message);
    }
  }}>
    <div className="med-form-row">
      <label>Date<input type="date" value={date} onChange={(event) => setDate(event.target.value)} required /></label>
      <label className="med-event-text">Note<input value={text} maxLength={200} autoFocus
        placeholder="For example: Started vitamin D 2000 IU, changed diet, new medicine"
        onChange={(event) => setText(event.target.value)} /></label>
    </div>
    {series && <label className="med-check"><input type="checkbox" checked={onlyThisTest}
      onChange={(event) => setOnlyThisTest(event.target.checked)} /> Only on the {series.testName} chart
      <span className="med-help"> (otherwise it shows on every chart)</span></label>}
    {error && <p className="med-error" role="alert">{error}</p>}
    <div className="med-form-actions">
      <button type="button" className="cancel-button" onClick={onCancel}>Cancel</button>
      <button type="submit" className="primary-button">{existing ? 'Save note' : 'Add note'}</button>
    </div>
  </form>;
}


function SeriesDetail({
  series, onOpenReport, canShare, onShareTest, events, canAddNote, onAddEvent, onUpdateEvent, onDeleteEvent,
}) {
  const [view, setView] = useState('chart');
  const [isAddingNote, setIsAddingNote] = useState(false);
  const [editingEvent, setEditingEvent] = useState(null);
  return <div className="med-series-detail">
    {series.otherUnits.length > 0 && <p className="med-note" role="note">
      This test is also recorded in {series.otherUnits.join(', ')}. Those results are listed separately
      because values in different units cannot be compared directly.
    </p>}
    {series.otherNames.length > 0 && <p className="med-help">
      Also recorded as {series.otherNames.join(', ')} — these names mean the same test, so their results are shown together.
    </p>}
    <div className="med-segmented" role="group" aria-label={`${series.testName} view`}>
      <button type="button" aria-pressed={view === 'chart'} onClick={() => setView('chart')}>Chart</button>
      <button type="button" aria-pressed={view === 'table'} onClick={() => setView('table')}>Table</button>
      {canShare && <button type="button" className="med-segmented-action" title="Share this test" aria-label="Share this test"
        onClick={() => onShareTest(series.testKeys)}><ShareIcon /></button>}
    </div>
    {view === 'chart' ? <>
      <TrendChart series={series} onOpenReport={onOpenReport} events={eventsForSeries(events, series)} onDeleteEvent={onDeleteEvent}
        onEditEvent={onUpdateEvent ? (event) => { setIsAddingNote(false); setEditingEvent(event); } : undefined} />
      {editingEvent && <EventForm key={editingEvent.id} series={series} event={editingEvent} onCancel={() => setEditingEvent(null)}
        onSave={async (changes) => { await onUpdateEvent(editingEvent.id, changes); setEditingEvent(null); }} />}
      {canAddNote && !editingEvent && (isAddingNote
        ? <EventForm series={series} onCancel={() => setIsAddingNote(false)}
          onSave={async (event) => { await onAddEvent(event); setIsAddingNote(false); }} />
        : <button type="button" className="med-link-button" onClick={() => setIsAddingNote(true)}>
          + Add a note to this chart</button>)}
    </>
      : <table className="med-table med-history-table">
        <caption className="visually-hidden">{series.testName} history</caption>
        <thead><tr><th scope="col">Date</th><th scope="col">Result</th><th scope="col">Reference range</th><th scope="col">Source</th></tr></thead>
        <tbody>{series.readings.map((reading) => <tr key={reading.id}>
          <td>{formatReadingDate(reading.date)}</td>
          <td>{readingValue(reading)} <ReadingBadges reading={reading} /></td>
          <td>{reading.referenceRange || '—'}</td>
          <td>{reading.reportId
            ? <button type="button" className="med-link-button" onClick={() => onOpenReport(reading.reportId)}>{reading.reportTitle}</button>
            : <span className="med-help">{reading.provider || 'Shared reading'}</span>}
            {reading.copies?.length > 0 && <span className="med-help med-row-meta"
              title={reading.copies.map((copy) => copy.reportTitle).filter(Boolean).join(', ')}>
              Also in {reading.copies.length} other report{reading.copies.length === 1 ? '' : 's'}</span>}</td>
        </tr>)}</tbody>
      </table>}
  </div>;
}

// Tests that can go on the compare chart: plotted results with a range that
// has an upper limit.
function comparable(series) {
  return series.readings.some((reading) => reading.date && rangePosition(reading) !== null);
}

function ComparePanel({ series, events, initial }) {
  const candidates = useMemo(() => series.filter(comparable), [series]);
  const [picked, setPicked] = useState(() => initial || []);  // [{ id, slot }]
  const [query, setQuery] = useState('');
  const byId = new Map(candidates.map((item) => [item.id, item]));
  const items = picked.filter((entry) => byId.has(entry.id)).map((entry) => ({ series: byId.get(entry.id), slot: entry.slot }));
  const toggle = (id) => setPicked((current) => {
    if (current.some((entry) => entry.id === id)) return current.filter((entry) => entry.id !== id);
    if (current.length >= COMPARE_SLOTS.length) return current;
    const slot = [0, 1, 2, 3].find((index) => !current.some((entry) => entry.slot === index));
    return [...current, { id, slot }];
  });
  const presets = useMemo(() => {
    const groups = new Map();
    for (const item of candidates) {
      const panel = testPanel(item.testKey || item.testName);
      if (!groups.has(panel.id)) groups.set(panel.id, { panel, items: [] });
      groups.get(panel.id).items.push(item);
    }
    return [...groups.values()].filter((group) => group.items.length >= 2);
  }, [candidates]);
  const shownChips = candidates.filter((item) => !query.trim() || item.testName.toLowerCase().includes(query.trim().toLowerCase()));

  return <div className="med-compare-panel">
    <p className="med-help">Pick up to four tests to see them on one chart. Quick picks:
      {presets.map(({ panel, items: group }) => <button type="button" key={panel.id} className="med-chip"
        onClick={() => setPicked(group.slice(0, 4).map((item, index) => ({ id: item.id, slot: index })))}>{panel.name}</button>)}
    </p>
    <div className="med-compare-picker">
      <label className="search-box med-compare-search">
        <span className="search-icon" aria-hidden="true">⌕</span>
        <input type="search" aria-label="Find a test to compare" placeholder="Find a test" value={query}
          onChange={(event) => setQuery(event.target.value)} />
      </label>
      <div className="med-chip-row" role="group" aria-label="Tests to compare">
        {shownChips.map((item) => {
          const entry = picked.find((pick) => pick.id === item.id);
          const isFull = !entry && picked.length >= COMPARE_SLOTS.length;
          return <button type="button" key={item.id} className="med-chip" aria-pressed={Boolean(entry)} disabled={isFull}
            title={isFull ? 'Up to four tests at a time — remove one first' : undefined} onClick={() => toggle(item.id)}>
            {entry && <span className="med-chip-swatch" style={{ background: COMPARE_SLOTS[entry.slot].color }} aria-hidden="true" />}
            {item.testName}{item.unit && <span className="med-help"> · {item.unit}</span>}
          </button>;
        })}
      </div>
    </div>
    {items.length === 0 ? <p className="med-help med-compare-empty">Choose tests above, or a quick pick, to draw them together.</p>
      : <CompareChart items={items} events={events.filter((event) => !event.testKey)} />}
  </div>;
}

function PanelsView({ series, onOpenReport, events, canAddNote, onAddEvent, onUpdateEvent, onDeleteEvent, highlight }) {
  const panels = useMemo(() => panelTrends(series), [series]);
  const [noteFor, setNoteFor] = useState(null);
  // { series, event } while a note is being edited.
  const [editing, setEditing] = useState(null);
  return <div className="med-panels">{panels.map(({ panel, rows, columns }) => <section key={panel.id}
    id={`med-panel-section-${panel.id}`}
    className={`med-panel-group${highlight === panel.id ? ' med-panel-group-focus' : ''}`} aria-labelledby={`med-panel-${panel.id}`}>
    <h3 id={`med-panel-${panel.id}`}>{panel.name} <span className="med-help">· {rows.length} test{rows.length === 1 ? '' : 's'}</span></h3>
    {noteFor && rows.some((row) => row.series.id === noteFor.id) && <EventForm series={noteFor}
      onCancel={() => setNoteFor(null)} onSave={async (event) => { await onAddEvent(event); setNoteFor(null); }} />}
    {editing && rows.some((row) => row.series.id === editing.series.id) && <EventForm key={editing.event.id}
      series={editing.series} event={editing.event} onCancel={() => setEditing(null)}
      onSave={async (changes) => { await onUpdateEvent(editing.event.id, changes); setEditing(null); }} />}
    <TrendsTable rows={rows} columns={columns} onOpenReport={onOpenReport} events={events}
      canAddNote={canAddNote} onAddNote={(item) => { setEditing(null); setNoteFor(item); }}
      onEditNote={onUpdateEvent && ((item, event) => { setNoteFor(null); setEditing({ series: item, event }); })}
      onDeleteNote={onDeleteEvent} caption={`${panel.name}: results over time`} />
  </section>)}</div>;
}

export default function MedicalReadingsView({
  readings, onOpenReport, canShare, onShareTest, hidden, events = [], canAddNote, onAddEvent, onUpdateEvent, onDeleteEvent, focus,
}) {
  const [layout, setLayout] = useState('panels');
  const [highlight, setHighlight] = useState(null);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('');
  const [provider, setProvider] = useState('');
  const [source, setSource] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [expanded, setExpanded] = useState(null);

  const filteredReadings = useMemo(() => readings.filter((reading) =>
    inDateRange(reading.date, from, to)
    && (!provider || reading.provider === provider)
    && (!source || reading.source === source)), [readings, from, to, provider, source]);
  const allSeries = useMemo(() => groupReadings(filteredReadings), [filteredReadings]);
  const series = allSeries.filter((item) =>
    (!category || item.category === category)
    && (!search.trim() || item.testName.toLowerCase().includes(search.trim().toLowerCase())));
  const categories = [...new Set(groupReadings(readings).map((item) => item.category))].sort();
  const providers = [...new Set(readings.map((reading) => reading.provider).filter(Boolean))].sort();
  const filtersActive = Boolean(search || category || provider || source || from || to);

  // Opening a panel from the overview's health map: show all panels, then
  // bring that one into view and mark it briefly.
  useEffect(() => {
    if (!focus?.panelId) return undefined;
    setLayout('panels');
    setSearch(''); setCategory(''); setProvider(''); setSource(''); setFrom(''); setTo('');
    setHighlight(focus.panelId);
    const scroll = window.setTimeout(() => {
      document.getElementById(`med-panel-section-${focus.panelId}`)?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
    }, 50);
    const clear = window.setTimeout(() => setHighlight(null), 2500);
    return () => { window.clearTimeout(scroll); window.clearTimeout(clear); };
  }, [focus]);

  return <section className="med-panel" aria-labelledby="med-readings-heading" hidden={hidden}>
    <div className="panel-heading">
      <div>
        <h2 id="med-readings-heading">Health readings</h2>
        <p>Every test from your reports in one place — grouped into panels with every date side by side, or as one
          list with the latest and previous result.</p>
      </div>
      <div className="med-segmented" role="group" aria-label="Arrange tests">
        <button type="button" aria-pressed={layout === 'panels'} onClick={() => setLayout('panels')}>By panel</button>
        <button type="button" aria-pressed={layout === 'list'} onClick={() => setLayout('list')}>A–Z list</button>
        <button type="button" aria-pressed={layout === 'compare'} onClick={() => setLayout('compare')}>Compare tests</button>
      </div>
    </div>
    <div className="med-filters">
      <label className="search-box">
        <span className="search-icon" aria-hidden="true">⌕</span>
        <input type="search" aria-label="Search tests" placeholder="Search tests" value={search}
          onChange={(event) => setSearch(event.target.value)} />
      </label>
      <select aria-label="Test category" value={category} onChange={(event) => setCategory(event.target.value)}>
        <option value="">All categories</option>
        {categories.map((item) => <option key={item}>{item}</option>)}
      </select>
      <select aria-label="Provider or laboratory" value={provider} onChange={(event) => setProvider(event.target.value)}>
        <option value="">All providers</option>
        {providers.map((item) => <option key={item}>{item}</option>)}
      </select>
      <select aria-label="Source" value={source} onChange={(event) => setSource(event.target.value)}>
        <option value="">From reports and by hand</option>
        <option value="extracted">Read from reports</option>
        <option value="manual">Entered by hand</option>
      </select>
      <label className="med-date-filter">From<input type="date" value={from} onChange={(event) => setFrom(event.target.value)} /></label>
      <label className="med-date-filter">To<input type="date" value={to} onChange={(event) => setTo(event.target.value)} /></label>
      {filtersActive && <button type="button" className="med-link-button" onClick={() => {
        setSearch(''); setCategory(''); setProvider(''); setSource(''); setFrom(''); setTo('');
      }}>Clear filters</button>}
    </div>
    {readings.length === 0 ? <EmptyState icon="∿" color="red" title="No readings yet">
      Upload a lab report or add readings by hand, and the results will be gathered here.
    </EmptyState> : series.length === 0 ? <EmptyState compact icon="⌕" title="No tests match these filters" />
      : layout === 'compare' ? <ComparePanel series={series} events={events} />
      : layout === 'panels' ? <PanelsView series={series} onOpenReport={onOpenReport} events={events}
        canAddNote={canAddNote} onAddEvent={onAddEvent} onUpdateEvent={onUpdateEvent} onDeleteEvent={onDeleteEvent}
        highlight={highlight} />
      : <div className="med-table-wrap">
        <table className="med-table med-readings-table">
          <caption className="visually-hidden">Latest health readings</caption>
          <thead><tr>
            <th scope="col">Test</th><th scope="col">Latest result</th><th scope="col">Previous result</th>
            <th scope="col">Change <span className="med-help">(calculated)</span></th>
            <th scope="col">Test date</th><th scope="col">Reference range</th>
          </tr></thead>
          <tbody>{series.map((item) => {
            const isOpen = expanded === item.id;
            const delta = formatDelta(item.comparison, item.unit);
            return [
              <tr key={item.id} className={isOpen ? 'med-row-open' : ''}>
                <th scope="row">
                  <button type="button" className="med-row-toggle" aria-expanded={isOpen}
                    onClick={() => setExpanded(isOpen ? null : item.id)}>
                    <span aria-hidden="true">{isOpen ? '▾' : '▸'}</span> {item.testName}
                  </button>
                  <span className="med-help med-row-meta">{item.readings.length} result{item.readings.length === 1 ? '' : 's'}</span>
                </th>
                <td data-label="Latest">{readingValue(item.latest)} <ReadingBadges reading={item.latest} /></td>
                <td data-label="Previous">{item.previous ? <>{readingValue(item.previous)}<span className="med-help med-row-meta">{formatReadingDate(item.previous.date)}</span></> : '—'}</td>
                <td data-label="Change">{delta || (item.comparison.reason ? <span className="med-help">{item.comparison.reason}</span> : '—')}</td>
                <td data-label="Date">{formatReadingDate(item.latest.date)}</td>
                <td data-label="Range">{item.latest.referenceRange || '—'}
                  {item.latest.reportId && <button type="button" className="med-link-button med-row-meta"
                    onClick={() => onOpenReport(item.latest.reportId)}>View report</button>}</td>
              </tr>,
              isOpen && <tr key={`${item.id}-detail`} className="med-detail-row"><td colSpan={6}>
                <SeriesDetail series={item} onOpenReport={onOpenReport} canShare={canShare} onShareTest={onShareTest}
                  events={events} canAddNote={canAddNote} onAddEvent={onAddEvent} onUpdateEvent={onUpdateEvent}
                  onDeleteEvent={onDeleteEvent} />
              </td></tr>,
            ];
          })}</tbody>
        </table>
      </div>}
    <p className="med-footnote">
      Common names for the same test (for example “LDL, Calculation” and “LDL Cholesterol”) are matched together;
      other differently named results are kept apart, as are results in different units. Reference ranges are set by each laboratory and are not universal limits.
      Changes are plain differences, not a judgement of whether a result is better or worse.
    </p>
  </section>;
}
