// Health readings: every test from every report in one table, with the
// latest and previous result, history, and a trend chart per test.
import { useMemo, useState } from 'react';
import EmptyState from './EmptyState';
import {
  eventsForSeries,
  formatDelta,
  formatReadingDate,
  groupReadings,
  panelTrends,
  inDateRange,
  readingValue,
  sharedReferenceRange,
  trendPoints,
} from './medicalReadings';
import { formatDate, localDateString } from './dates';
import { TrendsTable } from './MedicalReportTrends';

function ReadingBadges({ reading }) {
  return <>
    {reading.flag && <span className="med-badge med-badge-flag" title="Flag printed on the report">{reading.flag}</span>}
    {reading.source === 'manual' && <span className="med-badge" title="Entered by hand">Manual</span>}
    {!reading.isVerified && <span className="med-badge med-badge-warn"
      title="Read automatically and not yet checked against the report">Unverified</span>}
  </>;
}

const CHART = { width: 640, height: 230, left: 52, right: 18, top: 16, bottom: 34 };

// A dated note on the timeline ("Started vitamin D"), for adding or editing.
export function EventForm({ series, onSave, onCancel }) {
  const [date, setDate] = useState(localDateString());
  const [text, setText] = useState('');
  const [onlyThisTest, setOnlyThisTest] = useState(Boolean(series));
  const [error, setError] = useState('');
  return <form className="med-form med-event-form" onSubmit={async (event) => {
    event.preventDefault();
    if (!text.trim()) return setError('Write the note.');
    try {
      await onSave({ date, text: text.trim(), testKey: onlyThisTest && series ? series.testKey : null });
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
      <button type="submit" className="primary-button">Add note</button>
    </div>
  </form>;
}

export function TrendChart({ series, onOpenReport, events = [], onDeleteEvent }) {
  const { points, skipped } = trendPoints(series);
  const [selectedId, setSelectedId] = useState(null);
  if (points.length < 2) {
    return <p className="med-help">{points.length === 1
      ? 'Only one dated result so far — a trend appears once there are two.'
      : 'No dated numeric results to chart.'}</p>;
  }
  const band = sharedReferenceRange(points);
  const values = points.map((point) => point.value);
  let min = Math.min(...values, band?.low ?? Infinity);
  let max = Math.max(...values, band?.high ?? -Infinity);
  if (min === max) { min -= 1; max += 1; }
  const pad = (max - min) * 0.12;
  min -= pad; max += pad;
  const firstTime = points[0].time;
  const lastTime = points[points.length - 1].time;
  const span = Math.max(lastTime - firstTime, 1);
  const plotWidth = CHART.width - CHART.left - CHART.right;
  const plotHeight = CHART.height - CHART.top - CHART.bottom;
  const x = (time) => CHART.left + ((time - firstTime) / span) * plotWidth;
  const y = (value) => CHART.top + (1 - (value - min) / (max - min)) * plotHeight;
  const ticks = [0, 0.5, 1].map((fraction) => min + (max - min) * fraction);
  const selected = points.find((point) => point.reading.id === selectedId) || points[points.length - 1];
  const unit = series.unit ? ` ${series.unit}` : '';
  const sortedEvents = [...events].sort((first, second) => first.date.localeCompare(second.date));
  const markers = sortedEvents.map((event, index) => ({ event, number: index + 1, time: Date.parse(`${event.date}T00:00:00Z`) }))
    .filter((marker) => marker.time >= firstTime && marker.time <= lastTime);

  return <figure className="med-chart">
    <svg viewBox={`0 0 ${CHART.width} ${CHART.height}`} role="img"
      aria-label={`${series.testName} results over time, in ${series.unit || 'no unit'}`}>
      {band && <rect className="med-chart-band" x={CHART.left} width={plotWidth}
        y={y(band.high ?? max)} height={Math.max(0, y(band.low ?? min) - y(band.high ?? max))} />}
      {ticks.map((tick) => <g key={tick}>
        <line className="med-chart-grid" x1={CHART.left} x2={CHART.width - CHART.right} y1={y(tick)} y2={y(tick)} />
        <text className="med-chart-label" x={CHART.left - 8} y={y(tick) + 4} textAnchor="end">{Number(tick.toPrecision(3))}</text>
      </g>)}
      <text className="med-chart-label" x={CHART.left} y={CHART.height - 10}>{formatDate(points[0].date)}</text>
      <text className="med-chart-label" x={CHART.width - CHART.right} y={CHART.height - 10} textAnchor="end">
        {formatDate(points[points.length - 1].date)}</text>
      {markers.map((marker) => <g key={marker.event.id} className="med-chart-event">
        <line x1={x(marker.time)} x2={x(marker.time)} y1={CHART.top} y2={CHART.height - CHART.bottom} />
        <text x={x(marker.time) + 4} y={CHART.top + 10}>{marker.number}</text>
      </g>)}
      <polyline className="med-chart-line" points={points.map((point) => `${x(point.time)},${y(point.value)}`).join(' ')} />
      {points.map((point) => <circle key={point.reading.id} tabIndex={0} role="button"
        className={`med-chart-point${point === selected ? ' med-chart-point-selected' : ''}`}
        cx={x(point.time)} cy={y(point.value)} r={point === selected ? 7 : 5}
        aria-label={`${point.reading.value}${unit} on ${formatDate(point.date)}`}
        onClick={() => setSelectedId(point.reading.id)} onFocus={() => setSelectedId(point.reading.id)}
        onKeyDown={(event) => { if (event.key === 'Enter') setSelectedId(point.reading.id); }} />)}
    </svg>
    <figcaption>
      <p className="med-chart-selected" aria-live="polite">
        <strong>{readingValue(selected.reading)}</strong> on {formatDate(selected.date)}
        {selected.reading.referenceRange && <> · range on that report: {selected.reading.referenceRange}</>}
        {selected.reading.reportId && onOpenReport && <> · <button type="button" className="med-link-button"
          onClick={() => onOpenReport(selected.reading.reportId)}>{selected.reading.reportTitle || 'Open report'}</button></>}
      </p>
      <p className="med-help">
        Points are spaced by date; gaps between tests are left as they are.
        {band ? ' The shaded band is the reference range printed on these reports.' : ' No shaded band: the reports give different or no reference ranges.'}
        {skipped > 0 && ` ${skipped} result${skipped === 1 ? '' : 's'} without a date or plain number ${skipped === 1 ? 'is' : 'are'} listed below but not plotted.`}
      </p>
      {sortedEvents.length > 0 && <ol className="med-event-list" aria-label="Notes on this chart">
        {sortedEvents.map((event) => <li key={event.id}>
          <span className="med-help">{formatDate(event.date)}</span> {event.text}
          {!event.testKey && <span className="med-help"> · all tests</span>}
          {event.isOwner && onDeleteEvent && <button type="button" className="med-link-button med-danger-link"
            aria-label={`Remove note: ${event.text}`}
            onClick={() => window.confirm('Remove this note?') && onDeleteEvent(event.id)}>Remove</button>}
        </li>)}
      </ol>}
    </figcaption>
  </figure>;
}

function SeriesDetail({ series, onOpenReport, canShare, onShareTest, events, canAddNote, onAddEvent, onDeleteEvent }) {
  const [view, setView] = useState('chart');
  const [isAddingNote, setIsAddingNote] = useState(false);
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
      {canShare && <button type="button" className="med-segmented-action" onClick={() => onShareTest(series.testKeys)}>Share this test</button>}
    </div>
    {view === 'chart' ? <>
      <TrendChart series={series} onOpenReport={onOpenReport} events={eventsForSeries(events, series)} onDeleteEvent={onDeleteEvent} />
      {canAddNote && (isAddingNote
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

function PanelsView({ series, onOpenReport, events, canAddNote, onAddEvent }) {
  const panels = useMemo(() => panelTrends(series), [series]);
  const [noteFor, setNoteFor] = useState(null);
  return <div className="med-panels">{panels.map(({ panel, rows, columns }) => <section key={panel.id}
    className="med-panel-group" aria-labelledby={`med-panel-${panel.id}`}>
    <h3 id={`med-panel-${panel.id}`}>{panel.name} <span className="med-help">· {rows.length} test{rows.length === 1 ? '' : 's'}</span></h3>
    {noteFor && rows.some((row) => row.series.id === noteFor.id) && <EventForm series={noteFor}
      onCancel={() => setNoteFor(null)} onSave={async (event) => { await onAddEvent(event); setNoteFor(null); }} />}
    <TrendsTable rows={rows} columns={columns} onOpenReport={onOpenReport} events={events}
      canAddNote={canAddNote} onAddNote={setNoteFor} caption={`${panel.name}: results over time`} />
  </section>)}</div>;
}

export default function MedicalReadingsView({
  readings, onOpenReport, canShare, onShareTest, hidden, events = [], canAddNote, onAddEvent, onDeleteEvent,
}) {
  const [layout, setLayout] = useState('panels');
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
      : layout === 'panels' ? <PanelsView series={series} onOpenReport={onOpenReport} events={events}
        canAddNote={canAddNote} onAddEvent={onAddEvent} />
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
                  events={events} canAddNote={canAddNote} onAddEvent={onAddEvent} onDeleteEvent={onDeleteEvent} />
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
