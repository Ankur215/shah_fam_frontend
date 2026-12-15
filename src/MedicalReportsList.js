// The Reports tab (search, filters, compare, Trash) and the Timeline tab.
import { useEffect, useMemo, useState } from 'react';
import EmptyState from './EmptyState';
import FormDialog from './FormDialog';
import { ActionIconButton } from './icons';
import { formatDate } from './dates';
import {
  REPORT_STATUSES,
  categoryIcon,
  compareReports,
  formatDelta,
  formatReadingDate,
  inDateRange,
  isFileNameTitle,
  readingValue,
  reportDate,
  reportSearchText,
  suggestTitle,
  timelineGroups,
} from './medicalReadings';
import useConfirm from './useConfirm';

export function StatusBadge({ status }) {
  const info = REPORT_STATUSES[status] || REPORT_STATUSES.uploaded;
  return <span className={`med-status med-status-${info.tone}`}>{info.label}</span>;
}

export function ReportCard({ report, onOpen, selectable, selected, onSelect, actions }) {
  const date = report.reportDate ? formatDate(report.reportDate) : 'No report date';
  return <article className={`med-report-card${selected ? ' med-report-card-selected' : ''}`}>
    {selectable && <input type="checkbox" className="med-report-select" checked={selected}
      aria-label={`Select ${report.title} to compare`} onChange={() => onSelect(report.id)} />}
    <span className="med-report-icon" aria-hidden="true">{categoryIcon(report.category)}</span>
    <div className="med-report-body">
      <div className="med-report-top">
        <h3>
          <button type="button" className="med-report-title" onClick={() => onOpen(report.id)}>{report.title}</button>
          {report.isPinned && <span className="med-star" title="Starred" aria-label="Starred">★</span>}
        </h3>
        <StatusBadge status={report.status} />
      </div>
      <p className="med-report-meta">
        <time dateTime={report.reportDate || undefined}>{date}</time>
        {report.provider && <> · {report.provider}</>}
        {report.category ? <> · {report.category}</> : <> · <span className="med-help">Uncategorized</span></>}
        {report.sourceType === 'manual' && <> · <span className="med-badge">Entered by hand</span></>}
      </p>
      <p className="med-report-meta">
        {report.readingCount > 0 ? `${report.readingCount} reading${report.readingCount === 1 ? '' : 's'}` : 'No readings'}
        {report.unverifiedCount > 0 && <> · <span className="med-text-warn">{report.unverifiedCount} to review</span></>}
        {report.shareCount > 0 && <> · Shared with {report.shareCount}</>}
        {(report.tags || []).map((tag) => <span key={tag} className="med-tag">#{tag}</span>)}
      </p>
    </div>
    {actions}
  </article>;
}

function CompareDialog({ reports, readings, onClose }) {
  const [first, second] = [...reports].sort((a, b) => (reportDate(a) || '').localeCompare(reportDate(b) || ''));
  const rows = compareReports(
    readings.filter((reading) => reading.reportId === first.id),
    readings.filter((reading) => reading.reportId === second.id),
  );
  return <FormDialog title="Compare reports" description="Tests are matched only when the name and unit are the same. Differences are calculated, later minus earlier." onClose={onClose}>
    {rows.length === 0 ? <p className="med-help">Neither report has readings to compare.</p> : <div className="med-table-wrap">
      <table className="med-table">
        <thead><tr>
          <th scope="col">Test</th>
          <th scope="col">{first.title}<span className="med-help med-row-meta">{formatReadingDate(first.reportDate)}</span></th>
          <th scope="col">{second.title}<span className="med-help med-row-meta">{formatReadingDate(second.reportDate)}</span></th>
          <th scope="col">Difference</th>
        </tr></thead>
        <tbody>{rows.map((row) => <tr key={row.key}>
          <th scope="row">{row.testName}</th>
          <td>{row.first ? <>{readingValue(row.first)}{row.first.referenceRange && <span className="med-help med-row-meta">Range {row.first.referenceRange}</span>}</> : '—'}</td>
          <td>{row.second ? <>{readingValue(row.second)}{row.second.referenceRange && <span className="med-help med-row-meta">Range {row.second.referenceRange}</span>}</> : '—'}</td>
          <td>{formatDelta(row.comparison, (row.second || row.first).unit) || <span className="med-help">{row.comparison.reason || '—'}</span>}</td>
        </tr>)}</tbody>
      </table>
    </div>}
  </FormDialog>;
}

export default function MedicalReportsList({
  reports, trashReports, readings, categories, isOwn, hidden, initialCategory, onOpen, onRestore, onDeleteForever,
  onShowTrash, showTrash, onTidy, searchRequest = null,
}) {
  const [confirm, confirmDialog] = useConfirm();
  const [search, setSearch] = useState('');
  useEffect(() => {
    if (typeof searchRequest?.query !== 'string') return;
    setSearch(searchRequest.query);
    setCategory('');
    setTag('');
    setFrom('');
    setTo('');
    setCompareMode(false);
    setSelected([]);
  }, [searchRequest]);
  const [category, setCategory] = useState(initialCategory || '');
  const [tag, setTag] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [compareMode, setCompareMode] = useState(false);
  const [selected, setSelected] = useState([]);
  const [isComparing, setIsComparing] = useState(false);
  const [lastInitial, setLastInitial] = useState(initialCategory);
  if (initialCategory !== lastInitial) {
    setLastInitial(initialCategory);
    setCategory(initialCategory || '');
  }

  const readingsByReport = useMemo(() => {
    const map = new Map();
    for (const reading of readings) {
      if (!reading.reportId) continue;
      if (!map.has(reading.reportId)) map.set(reading.reportId, []);
      map.get(reading.reportId).push(reading);
    }
    return map;
  }, [readings]);
  const tags = [...new Set(reports.flatMap((report) => report.tags || []))].sort();
  const query = search.trim().toLowerCase();
  const visible = reports.filter((report) =>
    (!category || (category === '__none' ? !report.category : report.category === category))
    && (!tag || (report.tags || []).includes(tag))
    && inDateRange(reportDate(report), from, to)
    && (!query || reportSearchText(report, readingsByReport.get(report.id)).includes(query)))
    .sort((first, second) => Number(second.isPinned) - Number(first.isPinned));
  // Reports still titled from their file name, or without a category, that
  // can be tidied from what was read in them.
  const tidyChanges = isOwn ? reports.map((report) => {
    const changes = {};
    const own = readingsByReport.get(report.id) || [];
    const title = isFileNameTitle(report) ? suggestTitle(report, own) : null;
    if (title && title !== report.title) changes.title = title;
    if (!report.category && report.suggestedCategory) changes.category = report.suggestedCategory;
    return Object.keys(changes).length ? { report, changes } : null;
  }).filter(Boolean) : [];
  const toggle = (id) => setSelected((current) => (current.includes(id)
    ? current.filter((item) => item !== id) : [...current, id].slice(-2)));

  if (showTrash) {
    return <section className="med-panel" aria-labelledby="med-trash-heading" hidden={hidden}>
      <div className="panel-heading">
        <div><h2 id="med-trash-heading">Trash</h2><p>Deleted reports and their readings can be restored from here.</p></div>
        <button type="button" className="secondary-button" onClick={() => onShowTrash(false)}>Back to reports</button>
      </div>
      {trashReports.length === 0 ? <EmptyState compact icon="🗑" title="Trash is empty" /> : <div className="med-report-list">
        {trashReports.map((report) => <ReportCard key={report.id} report={report} onOpen={() => {}} actions={
          <div className="med-card-actions">
            <button type="button" className="secondary-button" onClick={() => onRestore(report)}>Restore</button>
            <ActionIconButton action="delete" label={`Delete ${report.title} forever`} onClick={() => onDeleteForever(report)} />
          </div>} />)}
      </div>}
    </section>;
  }

  return <section className="med-panel" aria-labelledby="med-reports-heading" hidden={hidden}>
    <div className="panel-heading">
      <div><h2 id="med-reports-heading">Reports</h2><p>Search covers titles, providers, tags, dates and test names.</p></div>
      <div className="med-heading-actions">
        {reports.length > 1 && <button type="button" className="secondary-button" aria-pressed={compareMode}
          onClick={() => { setCompareMode(!compareMode); setSelected([]); }}>{compareMode ? 'Done comparing' : 'Compare'}</button>}
        {isOwn && <button type="button" className="med-link-button" onClick={() => onShowTrash(true)}>Trash</button>}
      </div>
    </div>
    <div className="med-filters">
      <label className="search-box">
        <span className="search-icon" aria-hidden="true">⌕</span>
        <input type="search" aria-label="Search reports" placeholder="Search reports and tests" value={search}
          onChange={(event) => setSearch(event.target.value)} />
      </label>
      <select aria-label="Report category" value={category} onChange={(event) => setCategory(event.target.value)}>
        <option value="">All categories</option>
        {categories.map((item) => <option key={item}>{item}</option>)}
        <option value="__none">Uncategorized</option>
      </select>
      {tags.length > 0 && <select aria-label="Tag" value={tag} onChange={(event) => setTag(event.target.value)}>
        <option value="">All tags</option>
        {tags.map((item) => <option key={item} value={item}>#{item}</option>)}
      </select>}
      <label className="med-date-filter">From<input type="date" value={from} onChange={(event) => setFrom(event.target.value)} /></label>
      <label className="med-date-filter">To<input type="date" value={to} onChange={(event) => setTo(event.target.value)} /></label>
      <span className="item-count">{visible.length} {visible.length === 1 ? 'report' : 'reports'}</span>
    </div>
    {tidyChanges.length > 0 && onTidy && <p className="med-note">
      {tidyChanges.length} report{tidyChanges.length === 1 ? ' is' : 's are'} titled from the file name or have no category.{' '}
      <button type="button" className="secondary-button" onClick={async () => {
        const changeList = <ul>{tidyChanges.map(({ report, changes }) => <li key={report.id}>
          {changes.title ? `“${report.title}” → “${changes.title}”` : report.title}
          {changes.category ? ` (category: ${changes.category})` : ''}
        </li>)}</ul>;
        if (await confirm({ title: 'Rename and categorize from the results read in each report?', message: changeList,
          confirmLabel: 'Tidy reports', danger: false })) onTidy(tidyChanges);
      }}>Tidy titles & categories</button>
    </p>}
    {compareMode && <div className="med-compare-bar" role="status">
      {selected.length < 2 ? `Select two reports to compare (${selected.length} of 2).`
        : <>Two reports selected. <button type="button" className="primary-button" onClick={() => setIsComparing(true)}>Compare now</button></>}
    </div>}
    {reports.length === 0 ? <EmptyState icon="✚" color="red" title="No reports yet">
      {isOwn ? 'Upload your first report or add readings by hand to get started.' : 'Nothing has been shared with you here yet.'}
    </EmptyState> : visible.length === 0 ? <EmptyState compact icon="⌕" title="No reports match these filters" />
      : <div className="med-report-list">
        {visible.map((report) => <ReportCard key={report.id} report={report} onOpen={onOpen}
          selectable={compareMode} selected={selected.includes(report.id)} onSelect={toggle} />)}
      </div>}
    {isComparing && selected.length === 2 && <CompareDialog
      reports={reports.filter((report) => selected.includes(report.id))} readings={readings}
      onClose={() => setIsComparing(false)} />}
    {confirmDialog}
  </section>;
}

export function MedicalTimeline({ reports, readings, onOpen, hidden, events = [] }) {
  const counts = useMemo(() => {
    const map = new Map();
    for (const reading of readings) if (reading.reportId) map.set(reading.reportId, (map.get(reading.reportId) || 0) + 1);
    return map;
  }, [readings]);
  // Notes ("Started vitamin D") sit on the timeline beside the reports.
  const groups = timelineGroups([...reports, ...events.map((event) => ({
    id: `note-${event.id}`, isNote: true, reportDate: event.date, title: event.text,
  }))]);
  return <section className="med-panel" aria-labelledby="med-timeline-heading" hidden={hidden}>
    <div className="panel-heading">
      <div><h2 id="med-timeline-heading">Health timeline</h2><p>Reports, tests, visits and procedures in date order, newest first.</p></div>
    </div>
    {groups.length === 0 ? <EmptyState compact icon="◷" title="Nothing on the timeline yet" /> : groups.map((group) =>
      <section key={group.year} className="med-timeline-year" aria-label={group.year}>
        <h3>{group.year}</h3>
        <ol className="med-timeline">
          {group.reports.map((report) => report.isNote ? <li key={report.id} className="med-timeline-note">
            <span className="med-timeline-dot" aria-hidden="true">✎</span>
            <div>
              <time dateTime={report.reportDate}>{formatDate(report.reportDate)}</time>
              <p className="med-report-title">{report.title}</p>
              <p className="med-report-meta">Note</p>
            </div>
          </li> : <li key={report.id}>
            <span className="med-timeline-dot" aria-hidden="true">{categoryIcon(report.category)}</span>
            <div>
              <time dateTime={reportDate(report) || undefined}>
                {report.reportDate ? formatDate(report.reportDate) : `Uploaded ${formatDate(reportDate(report))}`}
              </time>
              <button type="button" className="med-report-title" onClick={() => onOpen(report.id)}>{report.title}</button>
              <p className="med-report-meta">
                {report.category || 'Uncategorized'}{report.provider && ` · ${report.provider}`}
                {counts.get(report.id) ? ` · ${counts.get(report.id)} reading${counts.get(report.id) === 1 ? '' : 's'}` : ''}
              </p>
            </div>
          </li>)}
        </ol>
      </section>)}
  </section>;
}
