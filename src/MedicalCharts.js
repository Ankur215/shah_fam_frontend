// Interactive charts for Medical reports: the trend chart for one test, small
// sparklines and range gauges for tables, the overview's health map, and the
// compare chart that overlays several tests as "% of normal range".
//
// Every chart answers hover and keyboard focus the same way (a tooltip with
// the value, date, range and source), has a text alternative, and never uses
// color alone: High/Low marks carry a label, compared tests a marker shape.
import { useMemo, useRef, useState } from 'react';
import { ActionIconButton } from './icons';
import { formatDate } from './dates';
import {
  compareLines,
  formatAge,
  pointsInWindow,
  rangeFlag,
  rangePosition,
  readingValue,
  sharedReferenceRange,
  trendPoints,
} from './medicalReadings';
import useConfirm from './useConfirm';

const DAY = 24 * 3600 * 1000;
const WINDOWS = [{ id: 1, label: '1 yr' }, { id: 3, label: '3 yrs' }, { id: 5, label: '5 yrs' }, { id: 'all', label: 'All' }];

function flagTone(reading) {
  const tone = rangeFlag(reading)?.tone;
  return tone === 'high' || tone === 'low' ? tone : null;
}

function niceTicks(min, max, count = 4) {
  const step = (max - min) / count;
  return Array.from({ length: count + 1 }, (_, index) => min + step * index);
}

function shortNumber(value) {
  return Number(value.toPrecision(3)).toString();
}

// Year marks along the bottom when the chart spans years; else end dates.
function timeTicks(firstTime, lastTime) {
  const firstYear = new Date(firstTime).getUTCFullYear();
  const lastYear = new Date(lastTime).getUTCFullYear();
  if (lastYear - firstYear < 2) return null;
  const step = Math.ceil((lastYear - firstYear) / 6);
  const ticks = [];
  for (let year = firstYear + 1; year <= lastYear; year += step) ticks.push({ time: Date.UTC(year, 0, 1), label: String(year) });
  return ticks;
}

/* ------------------------------------------------------------------ */
/* Trend chart for one test                                            */
/* ------------------------------------------------------------------ */

const CHART = { width: 640, height: 250, left: 52, right: 22, top: 18, bottom: 34 };

export function TrendChart({ series, onOpenReport, events = [], onEditEvent, onDeleteEvent }) {
  const [confirm, confirmDialog] = useConfirm();
  const all = useMemo(() => trendPoints(series), [series]);
  const spanYears = all.points.length > 1
    ? (all.points[all.points.length - 1].time - all.points[0].time) / (365.25 * DAY) : 0;
  const [windowYears, setWindowYears] = useState('all');
  const [selectedId, setSelectedId] = useState(null);
  const [hover, setHover] = useState(null);
  const pointRefs = useRef([]);
  const svgRef = useRef(null);

  const points = pointsInWindow(all.points, windowYears);
  const skipped = all.skipped;
  if (all.points.length < 2) {
    return <p className="med-help">{all.points.length === 1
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
  const x = (time) => (points.length === 1 ? CHART.left + plotWidth / 2 : CHART.left + ((time - firstTime) / span) * plotWidth);
  const y = (value) => CHART.top + (1 - (value - min) / (max - min)) * plotHeight;
  const ticks = niceTicks(min, max, 3);
  const years = timeTicks(firstTime, lastTime);
  const selected = points.find((point) => point.reading.id === selectedId) || points[points.length - 1];
  const active = hover !== null ? points[hover] : null;
  const unit = series.unit ? ` ${series.unit}` : '';
  const sortedEvents = [...events].sort((first, second) => first.date.localeCompare(second.date));
  const markers = sortedEvents.map((event, index) => ({ event, number: index + 1, time: Date.parse(`${event.date}T00:00:00Z`) }))
    .filter((marker) => marker.time >= firstTime && marker.time <= lastTime);

  function nearestIndex(clientX) {
    const box = svgRef.current.getBoundingClientRect();
    const svgX = ((clientX - box.left) / box.width) * CHART.width;
    let best = 0;
    points.forEach((point, index) => {
      if (Math.abs(x(point.time) - svgX) < Math.abs(x(points[best].time) - svgX)) best = index;
    });
    return best;
  }

  function moveFocus(index) {
    const next = Math.max(0, Math.min(points.length - 1, index));
    setSelectedId(points[next].reading.id);
    setHover(next);
    pointRefs.current[next]?.focus();
  }

  const tip = active || null;
  const tipLeft = tip ? (x(tip.time) / CHART.width) * 100 : 0;
  const tipTop = tip ? (y(tip.value) / CHART.height) * 100 : 0;

  return <figure className="med-chart">
    {spanYears > 1.2 && <div className="med-chip-row" role="group" aria-label="Time range">
      {WINDOWS.filter((item) => item.id === 'all' || item.id < spanYears).map((item) => <button type="button" key={item.id}
        className="med-chip" aria-pressed={windowYears === item.id}
        onClick={() => { setWindowYears(item.id); setHover(null); }}>{item.label}</button>)}
      <span className="med-help">measured back from the latest result</span>
    </div>}
    <div className="med-chart-stage">
      <svg ref={svgRef} viewBox={`0 0 ${CHART.width} ${CHART.height}`} role="img"
        aria-label={`${series.testName} results over time, in ${series.unit || 'no unit'}`}
        onPointerMove={(event) => setHover(nearestIndex(event.clientX))} onPointerLeave={() => setHover(null)}>
        {band && <rect className="med-chart-band" x={CHART.left} width={plotWidth}
          y={y(band.high ?? max)} height={Math.max(0, y(band.low ?? min) - y(band.high ?? max))} />}
        {ticks.map((tick) => <g key={tick}>
          <line className="med-chart-grid" x1={CHART.left} x2={CHART.width - CHART.right} y1={y(tick)} y2={y(tick)} />
          <text className="med-chart-label" x={CHART.left - 8} y={y(tick) + 4} textAnchor="end">{shortNumber(tick)}</text>
        </g>)}
        {years ? years.filter((tick) => tick.time > firstTime && tick.time < lastTime).map((tick) =>
          <text key={tick.label} className="med-chart-label" x={x(tick.time)} y={CHART.height - 10} textAnchor="middle">{tick.label}</text>)
          : <>
            <text className="med-chart-label" x={CHART.left} y={CHART.height - 10}>{formatDate(points[0].date)}</text>
            <text className="med-chart-label" x={CHART.width - CHART.right} y={CHART.height - 10} textAnchor="end">
              {formatDate(points[points.length - 1].date)}</text>
          </>}
        {markers.map((marker) => <g key={marker.event.id} className="med-chart-event">
          <title>{`${formatDate(marker.event.date)}: ${marker.event.text}`}</title>
          <line x1={x(marker.time)} x2={x(marker.time)} y1={CHART.top} y2={CHART.height - CHART.bottom} />
          <circle cx={x(marker.time)} cy={CHART.top + 6} r={8} />
          <text x={x(marker.time)} y={CHART.top + 10} textAnchor="middle">{marker.number}</text>
        </g>)}
        {active && <line className="med-chart-crosshair" x1={x(active.time)} x2={x(active.time)}
          y1={CHART.top} y2={CHART.height - CHART.bottom} />}
        <polyline className="med-chart-line" points={points.map((point) => `${x(point.time)},${y(point.value)}`).join(' ')} />
        {points.map((point, index) => {
          const tone = flagTone(point.reading);
          const isSelected = point === selected;
          return <circle key={point.reading.id} ref={(element) => { pointRefs.current[index] = element; }}
            tabIndex={isSelected ? 0 : -1} role="button"
            className={`med-chart-point${tone ? ` med-chart-point-${tone}` : ''}${isSelected ? ' med-chart-point-selected' : ''}`}
            cx={x(point.time)} cy={y(point.value)} r={isSelected || hover === index ? 7 : 5}
            aria-label={`${point.reading.value}${unit} on ${formatDate(point.date)}`}
            onClick={() => setSelectedId(point.reading.id)}
            onFocus={() => { setSelectedId(point.reading.id); setHover(index); }}
            onBlur={() => setHover(null)}
            onKeyDown={(event) => {
              if (event.key === 'ArrowRight') { event.preventDefault(); moveFocus(index + 1); }
              if (event.key === 'ArrowLeft') { event.preventDefault(); moveFocus(index - 1); }
              if (event.key === 'Home') { event.preventDefault(); moveFocus(0); }
              if (event.key === 'End') { event.preventDefault(); moveFocus(points.length - 1); }
              if (event.key === 'Enter') setSelectedId(point.reading.id);
            }} />;
        })}
      </svg>
      {tip && <div className="med-tooltip" role="presentation"
        style={{ left: `${tipLeft}%`, top: `${tipTop}%` }}>
        <strong>{readingValue(tip.reading)}</strong>
        {flagTone(tip.reading) && <span className={`med-badge med-flag-${flagTone(tip.reading)}`}>{rangeFlag(tip.reading).label}</span>}
        <span>{formatDate(tip.date)}</span>
        {tip.reading.referenceRange && <span className="med-help">Range {tip.reading.referenceRange}</span>}
        {tip.reading.reportTitle && <span className="med-help">{tip.reading.reportTitle}</span>}
      </div>}
    </div>
    <figcaption>
      <p className="med-chart-selected" aria-live="polite">
        <strong>{readingValue(selected.reading)}</strong> on {formatDate(selected.date)}
        {selected.reading.referenceRange && <> · range on that report: {selected.reading.referenceRange}</>}
        {selected.reading.reportId && onOpenReport && <> · <button type="button" className="med-link-button"
          onClick={() => onOpenReport(selected.reading.reportId)}>{selected.reading.reportTitle || 'Open report'}</button></>}
      </p>
      <p className="med-help">
        Hover or use the arrow keys to read each result. Points are spaced by date.
        {band ? ' The shaded band is the normal range printed on these reports.' : ' No shaded band: the reports give different or no normal ranges.'}
        {' '}Red points are above their report’s range, blue below.
        {skipped > 0 && ` ${skipped} result${skipped === 1 ? '' : 's'} without a date or plain number ${skipped === 1 ? 'is' : 'are'} listed in the table but not plotted.`}
      </p>
      {sortedEvents.length > 0 && <ol className="med-event-list" aria-label="Notes on this chart">
        {sortedEvents.map((event) => <li key={event.id}>
          <span className="med-help">{formatDate(event.date)}</span> {event.text}
          {!event.testKey && <span className="med-help"> · all tests</span>}
          {event.isOwner && onEditEvent && <ActionIconButton action="edit" label={`Edit note: ${event.text}`}
            onClick={() => onEditEvent(event)} />}
          {event.isOwner && onDeleteEvent && <ActionIconButton action="delete" label={`Remove note: ${event.text}`}
            onClick={async () => {
              if (await confirm({ title: 'Remove this note?', confirmLabel: 'Remove' })) onDeleteEvent(event.id);
            }} />}
        </li>)}
      </ol>}
    </figcaption>
    {confirmDialog}
  </figure>;
}

/* ------------------------------------------------------------------ */
/* Sparkline and range gauge                                           */
/* ------------------------------------------------------------------ */

export function Sparkline({ series, width = 104, height = 30, label }) {
  const { points } = trendPoints(series);
  const [hover, setHover] = useState(null);
  if (points.length < 2) return <span className="med-help med-spark-empty">{points.length ? 'one result' : '—'}</span>;
  const values = points.map((point) => point.value);
  let min = Math.min(...values);
  let max = Math.max(...values);
  if (min === max) { min -= 1; max += 1; }
  const first = points[0].time;
  const span = Math.max(points[points.length - 1].time - first, 1);
  const x = (time) => 4 + ((time - first) / span) * (width - 8);
  const y = (value) => 4 + (1 - (value - min) / (max - min)) * (height - 8);
  const latest = points[points.length - 1];
  const shown = hover !== null ? points[hover] : null;
  const summary = `${label || series.testName}: ${points.length} results from ${formatDate(points[0].date)} `
    + `(${points[0].reading.value}) to ${formatDate(latest.date)} (${latest.reading.value})`;
  return <span className="med-spark" title={shown ? `${readingValue(shown.reading)} · ${formatDate(shown.date)}` : summary}>
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} role="img" aria-label={summary}
      onPointerLeave={() => setHover(null)}>
      <polyline className="med-spark-line" points={points.map((point) => `${x(point.time)},${y(point.value)}`).join(' ')} />
      {points.map((point, index) => {
        const tone = flagTone(point.reading);
        const isLast = index === points.length - 1;
        return <g key={point.reading.id} onPointerEnter={() => setHover(index)}>
          <circle className="med-spark-hit" cx={x(point.time)} cy={y(point.value)} r={7} />
          {(isLast || tone || hover === index) && <circle
            className={`med-spark-dot${tone ? ` med-spark-${tone}` : ''}`} cx={x(point.time)} cy={y(point.value)}
            r={hover === index ? 3.5 : 2.5} />}
        </g>;
      })}
    </svg>
    {shown && <span className="med-spark-readout" aria-hidden="true">{shown.reading.value}</span>}
  </span>;
}

// Where the latest result sits in its normal range: a track with the normal
// zone marked and a pin for the value (an arrow when it is off the scale).
export function RangeGauge({ reading }) {
  const position = rangePosition(reading);
  if (position === null) return null;
  const tone = flagTone(reading);
  // The track shows 40% beyond each end of the range.
  const scaled = (position + 0.4) / 1.8;
  const clamped = Math.max(0, Math.min(1, scaled));
  const where = position > 1 ? 'above' : position < 0 ? 'below' : 'within';
  return <span className={`med-gauge${tone ? ` med-gauge-${tone}` : ''}`} role="img"
    aria-label={`${readingValue(reading)} is ${where} the range ${reading.referenceRange || ''}`}
    title={`${readingValue(reading)} — ${where} the range ${reading.referenceRange || ''}`}>
    <span className="med-gauge-zone" style={{ left: `${(0.4 / 1.8) * 100}%`, width: `${(1 / 1.8) * 100}%` }} />
    <span className={`med-gauge-pin${clamped !== scaled ? ' med-gauge-off' : ''}`} style={{ left: `${clamped * 100}%` }} />
  </span>;
}

/* ------------------------------------------------------------------ */
/* Health map: one tile per panel                                      */
/* ------------------------------------------------------------------ */

export function HealthMap({ summaries, today, onOpenPanel }) {
  if (!summaries.length) return null;
  return <section className="med-panel" aria-labelledby="med-map-heading">
    <div className="panel-heading">
      <div><h2 id="med-map-heading">Health map</h2>
        <p>Each group of tests at a glance. Select one to see every result side by side.</p></div>
    </div>
    <ul className="med-map">{summaries.map((summary) => {
      const outside = summary.high + summary.low;
      const months = summary.lastDate ? monthsSince(summary.lastDate, today) : null;
      return <li key={summary.panel.id}>
        <button type="button" className={`med-map-tile${outside ? ' med-map-tile-flagged' : ''}`}
          onClick={() => onOpenPanel(summary.panel.id)}>
          <span className="med-map-name">{summary.panel.name}</span>
          <span className={`med-map-status${outside ? ' med-map-status-flagged' : ''}`}>
            <span aria-hidden="true">{summary.high ? '▲' : summary.low ? '▼' : '✓'}</span>{' '}
            {outside ? [summary.high && `${summary.high} above range`, summary.low && `${summary.low} below range`].filter(Boolean).join(' · ')
              : 'All latest results in range'}
          </span>
          {summary.headline ? <span className="med-map-spark">
            <Sparkline series={summary.headline} width={150} height={34} />
            <span className="med-help">{summary.headline.testName}</span>
          </span> : summary.single && <span className="med-map-single">
            {summary.single.testName}: <strong>{readingValue(summary.single.latest)}</strong>
          </span>}
          <span className="med-help">{summary.testCount} test{summary.testCount === 1 ? '' : 's'}
            {summary.lastDate && ` · last tested ${formatAge(months)}`}</span>
        </button>
      </li>;
    })}</ul>
  </section>;
}

function monthsSince(date, today) {
  const [fy, fm, fd] = date.split('-').map(Number);
  const [ty, tm, td] = today.split('-').map(Number);
  return (ty - fy) * 12 + (tm - fm) - (td < fd ? 1 : 0);
}

/* ------------------------------------------------------------------ */
/* Compare chart: several tests as % of their normal range             */
/* ------------------------------------------------------------------ */

// Categorical slots 1–4 (validated for color-vision differences on white),
// each with its own marker shape so identity never rests on color alone.
export const COMPARE_SLOTS = [
  { color: '#257de0', shape: 'circle' },
  { color: '#f47230', shape: 'square' },
  { color: '#00b894', shape: 'diamond' },
  { color: '#f2a600', shape: 'triangle' },
];

function Marker({ shape, x, y, size = 5, color, className }) {
  if (shape === 'square') return <rect className={className} x={x - size} y={y - size} width={size * 2} height={size * 2} rx={1.5} fill={color} />;
  if (shape === 'diamond') return <path className={className} d={`M${x} ${y - size * 1.25}L${x + size * 1.25} ${y}L${x} ${y + size * 1.25}L${x - size * 1.25} ${y}Z`} fill={color} />;
  if (shape === 'triangle') return <path className={className} d={`M${x} ${y - size * 1.2}L${x + size * 1.2} ${y + size}L${x - size * 1.2} ${y + size}Z`} fill={color} />;
  return <circle className={className} cx={x} cy={y} r={size} fill={color} />;
}

const COMPARE = { width: 720, height: 300, left: 64, right: 120, top: 18, bottom: 34 };

// items: [{ series, slot }] — each test keeps its slot (color and shape)
// while others are added or removed.
export function CompareChart({ items, events = [] }) {
  const seriesList = useMemo(() => items.map((item) => item.series), [items]);
  const lines = useMemo(() => compareLines(seriesList), [seriesList]);
  const [hidden, setHidden] = useState([]);
  const [hoverTime, setHoverTime] = useState(null);
  const [asTable, setAsTable] = useState(false);
  const svgRef = useRef(null);
  const drawable = lines.map((line, index) => ({ ...line, slot: COMPARE_SLOTS[items[index].slot] }))
    .filter((line) => line.points.length > 0);
  const unplaceable = lines.filter((line) => line.points.length === 0).map((line) => line.series.testName);
  const shown = drawable.filter((line) => !hidden.includes(line.series.id));
  const allPoints = shown.flatMap((line) => line.points);

  if (!drawable.length) {
    return <p className="med-help">None of these tests has a normal range with an upper limit on its reports, so they
      can’t be placed on a shared scale.</p>;
  }
  const times = [...new Set(allPoints.map((point) => point.time))].sort((a, b) => a - b);
  const percents = allPoints.map((point) => point.percent);
  const min = Math.min(-20, ...percents) - 10;
  const max = Math.max(120, ...percents) + 10;
  const firstTime = times[0] ?? 0;
  const lastTime = times[times.length - 1] ?? 1;
  const span = Math.max(lastTime - firstTime, 1);
  const plotWidth = COMPARE.width - COMPARE.left - COMPARE.right;
  const plotHeight = COMPARE.height - COMPARE.top - COMPARE.bottom;
  const x = (time) => (times.length <= 1 ? COMPARE.left + plotWidth / 2 : COMPARE.left + ((time - firstTime) / span) * plotWidth);
  const y = (percent) => COMPARE.top + (1 - (percent - min) / (max - min)) * plotHeight;
  const years = times.length ? timeTicks(firstTime, lastTime) : null;

  // Direct labels at each line's last point, nudged apart so they never overlap.
  const labels = shown.map((line) => {
    const last = line.points[line.points.length - 1];
    return { line, y: y(last.percent), last };
  }).sort((a, b) => a.y - b.y);
  for (let index = 1; index < labels.length; index += 1) {
    if (labels[index].y - labels[index - 1].y < 15) labels[index].y = labels[index - 1].y + 15;
  }

  function onMove(event) {
    if (!times.length) return;
    const box = svgRef.current.getBoundingClientRect();
    const svgX = ((event.clientX - box.left) / box.width) * COMPARE.width;
    setHoverTime(times.reduce((best, time) => (Math.abs(x(time) - svgX) < Math.abs(x(best) - svgX) ? time : best), times[0]));
  }

  const hoverRows = hoverTime === null ? [] : shown.map((line) => ({
    line, point: line.points.find((point) => point.time === hoverTime) || null,
  }));
  const tipLeft = hoverTime === null ? 0 : (x(hoverTime) / COMPARE.width) * 100;

  return <figure className="med-chart med-compare">
    <div className="med-compare-legend" role="group" aria-label="Show or hide tests">
      {drawable.map((line) => {
        const isHidden = hidden.includes(line.series.id);
        return <button type="button" key={line.series.id} className="med-legend-item" aria-pressed={!isHidden}
          onClick={() => setHidden(isHidden ? hidden.filter((id) => id !== line.series.id) : [...hidden, line.series.id])}>
          <svg width="16" height="16" aria-hidden="true"><Marker shape={line.slot.shape} x={8} y={8} size={5}
            color={isHidden ? '#c5ccc6' : line.slot.color} /></svg>
          {line.series.testName}
        </button>;
      })}
      <button type="button" className="med-link-button" aria-pressed={asTable} onClick={() => setAsTable(!asTable)}>
        {asTable ? 'Show chart' : 'Show as table'}</button>
    </div>
    {asTable ? <div className="med-table-wrap"><table className="med-table">
      <caption className="visually-hidden">Results as a percentage of each report’s normal range</caption>
      <thead><tr><th scope="col">Date</th>{shown.map((line) => <th scope="col" key={line.series.id}>{line.series.testName}</th>)}</tr></thead>
      <tbody>{times.map((time) => <tr key={time}>
        <th scope="row">{formatDate(new Date(time).toISOString().slice(0, 10))}</th>
        {shown.map((line) => {
          const point = line.points.find((item) => item.time === time);
          return <td key={line.series.id}>{point ? <>{readingValue(point.reading)} <span className="med-help">
            {Math.round(point.percent)}% of range</span></> : '—'}</td>;
        })}
      </tr>)}</tbody>
    </table></div> : <div className="med-chart-stage">
      <svg ref={svgRef} viewBox={`0 0 ${COMPARE.width} ${COMPARE.height}`} role="img"
        aria-label={`${shown.map((line) => line.series.testName).join(', ')} as a percentage of each report’s normal range`}
        onPointerMove={onMove} onPointerLeave={() => setHoverTime(null)}>
        <rect className="med-chart-band" x={COMPARE.left} width={plotWidth} y={y(100)} height={y(0) - y(100)} />
        {[0, 100].map((tick) => <g key={tick}>
          <line className="med-chart-grid" x1={COMPARE.left} x2={COMPARE.width - COMPARE.right} y1={y(tick)} y2={y(tick)} />
          <text className="med-chart-label" x={COMPARE.left - 8} y={y(tick) + 4} textAnchor="end">
            {tick === 0 ? 'Range low' : 'Range high'}</text>
        </g>)}
        {years ? years.filter((tick) => tick.time > firstTime && tick.time < lastTime).map((tick) =>
          <text key={tick.label} className="med-chart-label" x={x(tick.time)} y={COMPARE.height - 10} textAnchor="middle">{tick.label}</text>)
          : times.length > 0 && <>
            <text className="med-chart-label" x={COMPARE.left} y={COMPARE.height - 10}>{formatDate(new Date(firstTime).toISOString().slice(0, 10))}</text>
            <text className="med-chart-label" x={COMPARE.width - COMPARE.right} y={COMPARE.height - 10} textAnchor="end">
              {formatDate(new Date(lastTime).toISOString().slice(0, 10))}</text>
          </>}
        {events.map((event) => {
          const time = Date.parse(`${event.date}T00:00:00Z`);
          if (time < firstTime || time > lastTime) return null;
          return <g key={event.id} className="med-chart-event"><title>{`${formatDate(event.date)}: ${event.text}`}</title>
            <line x1={x(time)} x2={x(time)} y1={COMPARE.top} y2={COMPARE.height - COMPARE.bottom} /></g>;
        })}
        {hoverTime !== null && <line className="med-chart-crosshair" x1={x(hoverTime)} x2={x(hoverTime)}
          y1={COMPARE.top} y2={COMPARE.height - COMPARE.bottom} />}
        {shown.map((line) => <g key={line.series.id}>
          <polyline className="med-compare-line" stroke={line.slot.color}
            points={line.points.map((point) => `${x(point.time)},${y(point.percent)}`).join(' ')} />
          {line.points.map((point) => <Marker key={point.reading.id} shape={line.slot.shape} color={line.slot.color}
            className="med-compare-marker" x={x(point.time)} y={y(point.percent)} size={point.time === hoverTime ? 6 : 4.5} />)}
        </g>)}
        {labels.map(({ line, y: labelY, last }) => <text key={line.series.id} className="med-compare-label"
          x={x(last.time) + 10} y={labelY + 4}>{line.series.testName}</text>)}
      </svg>
      {hoverTime !== null && <div className="med-tooltip med-tooltip-wide" role="presentation"
        style={{ left: `${tipLeft}%`, top: '8%' }}>
        <strong>{formatDate(new Date(hoverTime).toISOString().slice(0, 10))}</strong>
        {hoverRows.map(({ line, point }) => <span key={line.series.id} className="med-tooltip-row">
          <svg width="12" height="12" aria-hidden="true"><Marker shape={line.slot.shape} x={6} y={6} size={4} color={line.slot.color} /></svg>
          {line.series.testName}: {point ? <>{readingValue(point.reading)} <span className="med-help">({Math.round(point.percent)}% of range)</span></>
            : <span className="med-help">not tested</span>}
        </span>)}
      </div>}
    </div>}
    <figcaption className="med-help">
      Each result is placed within the normal range printed on its own report: 0% is the bottom of the range, 100% the top.
      This lets tests in different units share one scale, and allows for labs with different ranges.
      {unplaceable.length > 0 && ` Not shown: ${unplaceable.join(', ')} — no upper limit on the range (for example “>39”).`}
    </figcaption>
  </figure>;
}
