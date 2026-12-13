// Results-over-time tables: one row per test, one column per date. Used for
// one report ("Result trends": the report beside every other result for its
// tests), for each panel in Health readings, and in the visit summary.
import { Fragment, useMemo, useState } from 'react';
import { formatDate } from './dates';
import { eventsForSeries, formatDelta, rangeChanged, rangeFlag, reportTrends } from './medicalReadings';
import { RangeGauge, Sparkline, TrendChart } from './MedicalCharts';

export function FlagBadge({ reading }) {
  const flag = rangeFlag(reading);
  if (!flag) return null;
  return <span className={`med-badge med-flag-${flag.tone}`}
    title={flag.printed ? 'Flag printed on the report' : `Calculated from the range on that report (${reading.referenceRange})`}>
    {flag.label}{flag.printed ? '' : '*'}
  </span>;
}

// rows: [{ id, series, reading, cells: Map(date → reading), previous, comparison }]
// columns: [{ date, isThisReport }]
export function TrendsTable({
  rows, columns, caption, currentReportId = null, onOpenReport, events = [], canAddNote, onAddNote, onEditNote, onDeleteNote,
  compact = false,
}) {
  const [openRow, setOpenRow] = useState(null);
  const notes = { calculated: false, rangeChange: false };
  const body = rows.map((row) => {
    const isOpen = openRow === row.id;
    const delta = formatDelta(row.comparison, row.series.unit);
    let earlier = null;
    const cells = columns.map((column) => {
      const item = row.cells.get(column.date);
      const changed = item && rangeChanged(item, earlier);
      if (item) earlier = item;
      if (item && rangeFlag(item)?.printed === false) notes.calculated = true;
      if (changed) notes.rangeChange = true;
      return <td key={column.date || 'undated'} className={column.isThisReport ? 'med-trends-current' : ''}>
        {item ? <div className="med-trends-cell">
          <span>{item.value}{changed && <abbr className="med-range-change"
            title={`Range on this report: ${item.referenceRange} — different from the result before`}>†</abbr>}</span>
          <FlagBadge reading={item} />
          {!compact && item.reportId && item.reportId !== currentReportId && onOpenReport && <button type="button"
            className="med-link-button med-trends-source" title={item.reportTitle || 'Open report'}
            onClick={() => onOpenReport(item.reportId)}>report</button>}
        </div> : <span className="med-help" aria-label="Not tested">—</span>}
      </td>;
    });
    return <Fragment key={row.id}>
      <tr className={isOpen ? 'med-row-open' : ''}>
        <th scope="row">
          {compact ? <span className="med-row-name">{row.reading.testName}</span>
            : <button type="button" className="med-row-toggle" aria-expanded={isOpen}
              onClick={() => setOpenRow(isOpen ? null : row.id)}>
              <span aria-hidden="true">{isOpen ? '▾' : '▸'}</span> {row.reading.testName}
            </button>}
          <span className="med-help med-row-meta">
            {row.reading.referenceRange ? `Normal range: ${row.reading.referenceRange}` : 'No range given'}
            {row.series.unit && ` · ${row.series.unit}`}
          </span>
        </th>
        {cells}
        {!compact && <td className="med-trend-cell">
          <Sparkline series={row.series} />
          <RangeGauge reading={row.reading} />
        </td>}
        <td>{delta || (row.previous
          ? <span className="med-help">{row.comparison.reason}</span>
          : <span className="med-help">First result</span>)}</td>
      </tr>
      {isOpen && <tr className="med-detail-row"><td colSpan={columns.length + (compact ? 2 : 3)}>
        {row.series.otherNames.length > 0 && <p className="med-help">Also recorded as {row.series.otherNames.join(', ')}.</p>}
        <TrendChart series={row.series} onOpenReport={onOpenReport} events={eventsForSeries(events, row.series)}
          onEditEvent={onEditNote && ((event) => onEditNote(row.series, event))} onDeleteEvent={onDeleteNote} />
        {canAddNote && <button type="button" className="med-link-button" onClick={() => onAddNote(row.series)}>
          + Add a note to this chart</button>}
      </td></tr>}
    </Fragment>;
  });

  return <>
    <div className="med-table-wrap">
      <table className="med-table med-trends-table">
        <caption className="visually-hidden">{caption}</caption>
        <thead><tr>
          <th scope="col">Test</th>
          {columns.map((column) => <th scope="col" key={column.date || 'undated'}
            className={column.isThisReport ? 'med-trends-current' : ''}>
            {column.date ? formatDate(column.date) : 'No date'}
            {column.isThisReport && <span className="med-trends-tag">This report</span>}
          </th>)}
          {!compact && <th scope="col">Trend <span className="med-help">· latest in range</span></th>}
          <th scope="col">Change <span className="med-help">(since previous)</span></th>
        </tr></thead>
        <tbody>{body}</tbody>
      </table>
    </div>
    {(notes.calculated || notes.rangeChange) && <p className="med-footnote">
      {notes.calculated && '* High/Low worked out from the range printed on that report (no flag was printed). '}
      {notes.rangeChange && '† This lab printed a different normal range from the result before — usually a different '
        + 'lab or method, so a change in flag may not mean a change in you.'}
    </p>}
  </>;
}

export default function MedicalReportTrends({ report, personReadings, isLoading, onOpenReport, events }) {
  const trends = useMemo(() => reportTrends(report.readings, personReadings, report.id, report.reportDate),
    [report.readings, report.reportDate, personReadings, report.id]);
  const { rows, columns, pastCount } = trends;
  if (!rows.length) return null;
  const dated = columns.filter((column) => column.date);
  const span = dated.length > 1 ? `, ${formatDate(dated[0].date)} – ${formatDate(dated[dated.length - 1].date)}` : '';

  return <section className="med-trends" aria-labelledby="med-trends-heading">
    <div className="med-side-heading">
      <div>
        <h3 id="med-trends-heading">Result trends</h3>
        <p className="med-help">
          {isLoading ? 'Loading earlier results…'
            : pastCount === 0 ? 'No other results for these tests yet — they will line up here as more reports are added.'
              : `This report beside ${pastCount} other result${pastCount === 1 ? '' : 's'} for the same tests${span}.`}
          {' '}Select a test to see its chart.
        </p>
      </div>
    </div>
    <TrendsTable rows={rows} columns={columns} currentReportId={report.id} onOpenReport={onOpenReport} events={events}
      caption="Results in this report compared with earlier and later results" />
    <p className="med-footnote">Results are matched by test and unit; common names for the same test are matched together.
      Ranges are set by each laboratory and can differ between reports.</p>
  </section>;
}
