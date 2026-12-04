// A one-page summary to take to an appointment: what needs attention, each
// panel's recent results, the person's own notes, and room for questions.
// Printing opens just the summary in its own window, so the app around it
// is not printed.
import { useMemo, useRef } from 'react';
import { formatDate, localDateString } from './dates';
import { formatAge, formatDelta, healthInsights, panelTrends, readingValue } from './medicalReadings';
import { TrendsTable } from './MedicalReportTrends';
import { PrintIcon } from './icons';

const RECENT_DATES = 4;

const PRINT_STYLES = `
  body { font: 12px/1.45 -apple-system, "Segoe UI", Roboto, Arial, sans-serif; color: #1d2a20; margin: 24px; }
  h1 { font-size: 20px; margin: 0 0 4px; } h2 { font-size: 15px; margin: 18px 0 6px; } h3 { font-size: 13px; margin: 14px 0 4px; }
  p, li { margin: 2px 0; } ul { padding-left: 18px; }
  table { width: 100%; border-collapse: collapse; margin: 4px 0 8px; page-break-inside: avoid; }
  th, td { border: 1px solid #c9d1cb; padding: 4px 6px; text-align: left; vertical-align: top; }
  td { text-align: center; } tbody th { font-weight: 600; } thead th { background: #f1f4f1; }
  .med-help, .med-row-meta { color: #5b675e; font-size: 11px; display: block; font-weight: normal; }
  .med-badge { display: inline-block; border: 1px solid #888; border-radius: 8px; padding: 0 5px; font-size: 10px; margin-left: 3px; }
  .med-trends-cell { display: block; } .visually-hidden, .med-no-print { display: none !important; }
  .med-summary-lines div { border-bottom: 1px solid #bbb; height: 22px; }
  .med-footnote { color: #5b675e; font-size: 10px; }
`;

export default function MedicalSummary({ profileName, reports, series, events, onClose }) {
  const contentRef = useRef(null);
  const today = localDateString();
  const insights = useMemo(() => healthInsights(series, today), [series, today]);
  const panels = useMemo(() => panelTrends(series).map((group) => ({
    ...group, columns: group.columns.filter((column) => column.date).slice(-RECENT_DATES),
  })), [series]);
  const dates = reports.map((report) => report.reportDate).filter(Boolean).sort();

  function print() {
    const win = window.open('', '_blank', 'width=900,height=1000');
    if (!win) { window.print(); return; }
    win.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>Health summary</title>`
      + `<style>${PRINT_STYLES}</style></head><body>${contentRef.current.innerHTML}</body></html>`);
    win.document.close();
    win.focus();
    win.print();
  }

  return <section className="med-panel med-summary" aria-labelledby="med-summary-heading">
    <div className="med-toolbar med-no-print">
      <button type="button" className="med-back" onClick={onClose}>← Back</button>
      <button type="button" className="primary-button" onClick={print}><PrintIcon />Print or save as PDF</button>
    </div>
    <div ref={contentRef}>
      <h1 id="med-summary-heading">Health summary — {profileName}</h1>
      <p className="med-help">Prepared {formatDate(today)}
        {dates.length > 0 && ` · ${reports.length} report${reports.length === 1 ? '' : 's'} from ${formatDate(dates[0])} to ${formatDate(dates[dates.length - 1])}`}
        {' '}· Results as printed by each laboratory; ranges differ between labs.</p>

      <h2>Needs attention</h2>
      {insights.length === 0 ? <p>No latest results outside their printed range, and no steady trends.</p>
        : <ul>{insights.map((insight) => <li key={insight.id}>
          <strong>{insight.series.testName}: {readingValue(insight.latest)}</strong> on {formatDate(insight.latest.date)}
          {insight.flag && <> — {insight.flag.tone === 'high' ? 'above' : 'below'} range
            {insight.latest.referenceRange ? ` (${insight.latest.referenceRange})` : ''}, last tested {formatAge(insight.months)}</>}
          {insight.trend && <>{insight.flag ? '; ' : ' — '}{insight.trend.direction} at each of the last {insight.trend.count} results
            {formatDelta(insight.trend.comparison, insight.series.unit) && ` (${formatDelta(insight.trend.comparison, insight.series.unit)} since ${formatDate(insight.trend.from.date)})`}</>}
        </li>)}</ul>}

      {events.length > 0 && <>
        <h2>My notes</h2>
        <ul>{[...events].sort((first, second) => first.date.localeCompare(second.date)).map((event) =>
          <li key={event.id}>{formatDate(event.date)} — {event.text}</li>)}</ul>
      </>}

      <h2>Recent results</h2>
      <p className="med-help">The last {RECENT_DATES} test dates for each panel.</p>
      {panels.map(({ panel, rows, columns }) => columns.length > 0 && <section key={panel.id}>
        <h3>{panel.name}</h3>
        <TrendsTable compact rows={rows.filter((row) => columns.some((column) => row.cells.has(column.date)))}
          columns={columns} caption={`${panel.name}: recent results`} />
      </section>)}

      <h2>Questions for my doctor</h2>
      <div className="med-summary-lines" aria-hidden="true"><div /><div /><div /><div /></div>
      <p className="med-footnote">For keeping records organized — not medical advice. High/Low marks are the lab’s own
        flags, or worked out from the range on that report (marked *).</p>
    </div>
  </section>;
}
