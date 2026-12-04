// "Needs attention" on the Medical overview: latest results outside their
// printed range (with how long ago they were tested and a retest reminder),
// and tests whose recent results have all moved the same way.
import { useMemo, useState } from 'react';
import { API_URL, apiJson } from './api';
import { formatDate, localDateString } from './dates';
import { medicalApi } from './medicalApi';
import { formatAge, formatDelta, healthInsights, readingValue } from './medicalReadings';
import { FlagBadge } from './MedicalReportTrends';
import { BellIcon } from './icons';
import ReminderListPicker from './ReminderListPicker';

function inTwoWeeks() {
  const date = new Date();
  date.setDate(date.getDate() + 14);
  return localDateString(date);
}

function RetestReminder({ insight, reports, onDone }) {
  const [isOpen, setIsOpen] = useState(false);
  const [dueDate, setDueDate] = useState(inTwoWeeks);
  const [listId, setListId] = useState('');
  const [error, setError] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  if (!isOpen) {
    return <button type="button" className="secondary-button" onClick={() => setIsOpen(true)}><BellIcon />Set a retest reminder</button>;
  }
  return <form className="med-inline-form" onSubmit={async (event) => {
    event.preventDefault();
    setIsSaving(true);
    setError('');
    try {
      // The title stays general: reminders can show in notifications, which
      // should not reveal medical details.
      const created = await apiJson(`${API_URL}/api/reminders`, {
        method: 'POST',
        body: JSON.stringify({ title: 'Repeat lab test', list_id: Number(listId), due_date: dueDate || null, description: 'Linked to a report in Medical reports.' }),
      });
      const report = reports.find((item) => item.id === insight.latest.reportId);
      if (report?.isOwner) {
        await medicalApi.updateReport(report.id, { reminderIds: [...(report.reminderIds || []), created.id] });
      }
      onDone(`Reminder added${dueDate ? ` for ${formatDate(dueDate)}` : ''}.`);
      setIsOpen(false);
    } catch (saveError) {
      setError(saveError.message);
    } finally {
      setIsSaving(false);
    }
  }}>
    <input type="date" aria-label={`Retest date for ${insight.series.testName}`} value={dueDate}
      min={localDateString()} onChange={(event) => setDueDate(event.target.value)} />
    <ReminderListPicker value={listId} onChange={setListId} />
    <button type="submit" className="primary-button" disabled={isSaving || !listId}>Add reminder</button>
    <button type="button" className="med-link-button" onClick={() => setIsOpen(false)}>Cancel</button>
    {error && <p className="med-error" role="alert">{error}</p>}
  </form>;
}

export default function MedicalInsights({ series, reports, isOwn, canUseReminders, onOpen, onNotice }) {
  const [showAll, setShowAll] = useState(false);
  const insights = useMemo(() => healthInsights(series, localDateString()), [series]);
  if (!insights.length) return null;
  const shown = showAll ? insights : insights.slice(0, 5);

  return <section className="med-panel med-insights" aria-labelledby="med-insights-heading">
    <div className="panel-heading">
      <div>
        <h2 id="med-insights-heading">Needs attention</h2>
        <p>Latest results outside the range printed on their report, and tests whose recent results all moved the same way.</p>
      </div>
    </div>
    <ul className="med-insight-list">{shown.map((insight) => {
      const { latest, trend, flag } = insight;
      const unit = insight.series.unit;
      return <li key={insight.id} className={`med-insight${flag ? ` med-insight-${flag.tone}` : ''}`}>
        <div className="med-insight-main">
          <strong>{insight.series.testName}</strong>
          <span className="med-insight-value">{readingValue(latest)} <FlagBadge reading={latest} /></span>
        </div>
        <ul className="med-insight-facts">
          {flag && <li>
            {flag.tone === 'high' ? 'Above' : 'Below'} the range{latest.referenceRange ? ` (${latest.referenceRange})` : ''} on
            {' '}{formatDate(latest.date)} — last tested {formatAge(insight.months)}.
            {insight.retestDue && <strong className="med-text-warn"> Not retested since.</strong>}
          </li>}
          {trend && <li>
            {trend.direction === 'rising' ? 'Rising' : 'Falling'} at each of the last {trend.count} results
            {formatDelta(trend.comparison, unit) && <>: {formatDelta(trend.comparison, unit)} since {formatDate(trend.from.date)}</>}
            {' '}({trend.from.reading.value} → {latest.value}).
          </li>}
        </ul>
        <div className="med-card-actions">
          {latest.reportId && <button type="button" className="med-link-button" onClick={() => onOpen(latest.reportId)}>
            Open latest report</button>}
          {isOwn && canUseReminders && flag && <RetestReminder insight={insight} reports={reports} onDone={onNotice} />}
        </div>
      </li>;
    })}</ul>
    {insights.length > shown.length && <button type="button" className="med-link-button" onClick={() => setShowAll(true)}>
      Show all {insights.length}</button>}
    <p className="med-footnote">
      Based on the ranges printed by each laboratory, which differ between labs. Talk to your doctor about what
      these results mean for you.
    </p>
  </section>;
}
