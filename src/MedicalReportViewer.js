// One report: the original file beside its readings (side by side on wide
// screens, switchable on phones), with review and correction of readings,
// details, personal notes, reminders and file versions.
import { useEffect, useMemo, useState } from 'react';
import { API_URL, apiJson } from './api';
import { formatDate, localDateString } from './dates';
import { downloadDocument, fetchDocument, medicalApi, uploadFile } from './medicalApi';
import {
  ACCEPTED_FILE_TYPES, fileProblem, formatDelta, formatFileSize, isFileNameTitle, readingValue, reportTrends, suggestTitle,
} from './medicalReadings';
import MedicalReportTrends, { FlagBadge } from './MedicalReportTrends';
import { StatusBadge } from './MedicalReportsList';
import { ReportDetailsDialog } from './MedicalDialogs';
import { ActionIconButton, AddIcon, BellIcon, DownloadIcon } from './icons';
import ReminderListPicker from './ReminderListPicker';
import useConfirm from './useConfirm';

function DocumentPreview({ document }) {
  const [url, setUrl] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    if (!document) return undefined;
    let objectUrl = null;
    let isCurrent = true;
    setUrl(null);
    setError('');
    fetchDocument(document.id).then((blob) => {
      if (!isCurrent) return;
      objectUrl = URL.createObjectURL(blob);
      setUrl(objectUrl);
    }).catch((loadError) => isCurrent && setError(loadError.message));
    return () => {
      isCurrent = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [document]);

  if (!document) return <div className="med-doc-empty">No file — these readings were entered by hand.</div>;
  if (error) return <div className="med-doc-empty" role="alert">{error}</div>;
  if (!url) return <div className="med-doc-empty">Opening the file…</div>;
  return document.contentType === 'application/pdf'
    ? <iframe className="med-doc-frame" src={url} title={`Original file: ${document.filename}`} />
    : <img className="med-doc-image" src={url} alt={`Original file: ${document.filename}`} />;
}

function ReadingEditor({ reading, onSave, onCancel }) {
  const [form, setForm] = useState({
    testName: reading?.testName || '', value: reading?.value || '', unit: reading?.unit || '',
    referenceRange: reading?.referenceRange || '', flag: reading?.flag || '', testDate: reading?.testDate || '',
    notes: reading?.notes || '',
  });
  const [error, setError] = useState('');
  const set = (field) => (event) => setForm({ ...form, [field]: event.target.value });
  return <form className="med-form med-reading-editor" onSubmit={async (event) => {
    event.preventDefault();
    if (!form.testName.trim() || !form.value.trim()) return setError('Enter the test name and result.');
    try {
      await onSave(form);
    } catch (saveError) {
      setError(saveError.message);
    }
  }}>
    <div className="med-form-row">
      <label>Test name<input value={form.testName} maxLength={150} onChange={set('testName')} /></label>
      <label>Result<input value={form.value} maxLength={60} onChange={set('value')} /></label>
      <label>Unit<input value={form.unit} maxLength={40} onChange={set('unit')} /></label>
    </div>
    <div className="med-form-row">
      <label>Reference range<input value={form.referenceRange} maxLength={80} onChange={set('referenceRange')} /></label>
      <label>Flag <span className="med-help">(as printed)</span><input value={form.flag} maxLength={20} onChange={set('flag')} /></label>
      <label>Test date <span className="med-help">(if not the report date)</span><input type="date" value={form.testDate} onChange={set('testDate')} /></label>
    </div>
    <label>Notes<input value={form.notes} maxLength={2000} onChange={set('notes')} /></label>
    {error && <p className="med-error" role="alert">{error}</p>}
    <div className="med-form-actions">
      <button type="button" className="cancel-button" onClick={onCancel}>Cancel</button>
      <button type="submit" className="primary-button">{reading ? 'Save correction' : 'Add reading'}</button>
    </div>
  </form>;
}

function ReadingItem({ reading, trend, isOwner, onUpdate, onDelete }) {
  const [confirm, confirmDialog] = useConfirm();
  const [isEditing, setIsEditing] = useState(false);
  const [showSource, setShowSource] = useState(false);
  if (isEditing) {
    return <li className="med-reading-item"><ReadingEditor reading={reading} onCancel={() => setIsEditing(false)}
      onSave={async (form) => { await onUpdate(reading.id, form); setIsEditing(false); }} /></li>;
  }
  return <li className={`med-reading-item${reading.isVerified ? '' : ' med-reading-unverified'}`}>
    <div className="med-reading-main">
      <div>
        <strong>{reading.testName}</strong>
        {reading.section && <span className="med-help med-row-meta">{reading.section}</span>}
      </div>
      <div className="med-reading-value">
        {readingValue(reading)}
        <FlagBadge reading={reading} />
      </div>
    </div>
    {trend?.previous && <p className="med-report-meta med-previous">
      Previously {readingValue(trend.previous)} on {formatDate(trend.previous.date)}
      {formatDelta(trend.comparison, reading.unit) && <> · <strong>{formatDelta(trend.comparison, reading.unit)}</strong></>}
    </p>}
    <p className="med-report-meta">
      Range: {reading.referenceRange || 'not given'}
      {reading.testDate && <> · Tested {formatDate(reading.testDate)}</>}
      {' · '}{reading.source === 'manual' ? 'Entered by hand' : 'Read from the file'}
      {!reading.isVerified && <> · <span className="med-text-warn">{reading.confidence === 'low' ? 'Uncertain — please check' : 'Not yet checked'}</span></>}
    </p>
    {reading.original && <p className="med-report-meta med-original">
      Originally read as {reading.original.testName}: {[reading.original.value, reading.original.unit].filter(Boolean).join(' ')}
      {reading.original.referenceRange && ` (range ${reading.original.referenceRange})`}
    </p>}
    {reading.notes && <p className="med-report-meta">Note: {reading.notes}</p>}
    {showSource && reading.sourceLine && <p className="med-source-line">
      Page {reading.page || '?'}: <q>{reading.sourceLine}</q>
    </p>}
    <div className="med-card-actions">
      {reading.sourceLine && <button type="button" className="med-link-button" aria-expanded={showSource}
        onClick={() => setShowSource(!showSource)}>{showSource ? 'Hide source' : 'Show where it was found'}</button>}
      {isOwner && !reading.isVerified && <button type="button" className="secondary-button"
        aria-label={`Confirm ${reading.testName}`} onClick={() => onUpdate(reading.id, { isVerified: true })}>Looks right</button>}
      {isOwner && <button type="button" className="med-link-button" aria-label={`Correct ${reading.testName}`}
        onClick={() => setIsEditing(true)}>Correct</button>}
      {isOwner && <ActionIconButton action="delete" label={`Remove ${reading.testName}`}
        onClick={async () => {
          if (await confirm({ title: `Remove the ${reading.testName} reading from this report?`,
            message: 'The file is not changed.', confirmLabel: 'Remove' })) onDelete(reading.id);
        }} />}
    </div>
    {confirmDialog}
  </li>;
}

const REMINDER_TYPES = ['Follow-up appointment', 'Repeat lab test', 'Review report with doctor'];

function ReportReminders({ report, onLink }) {
  const [reminders, setReminders] = useState([]);
  const [type, setType] = useState(REMINDER_TYPES[0]);
  const [dueDate, setDueDate] = useState('');
  const [listId, setListId] = useState('');
  const [error, setError] = useState('');
  const ids = report.reminderIds || [];
  const idKey = ids.join(',');
  useEffect(() => {
    if (!idKey) { setReminders([]); return undefined; }
    let isCurrent = true;
    apiJson(`${API_URL}/api/reminders`).then((items) => {
      const wanted = idKey.split(',').map(Number);
      if (isCurrent) setReminders(items.filter((item) => wanted.includes(item.id)));
    }).catch(() => isCurrent && setReminders([]));
    return () => { isCurrent = false; };
  }, [idKey]);

  return <section className="med-side-section" aria-labelledby="med-reminders-heading">
    <h3 id="med-reminders-heading">Reminders</h3>
    {reminders.length > 0 && <ul className="med-plain-list">
      {reminders.map((item) => <li key={item.id}>{item.is_completed ? '✓ ' : ''}{item.title}{item.due_date && ` · ${formatDate(item.due_date)}`}</li>)}
    </ul>}
    <form className="med-inline-form" onSubmit={async (event) => {
      event.preventDefault();
      setError('');
      try {
        // The reminder title is kept general on purpose: reminders can appear in
        // notifications, which should not show medical details.
        const created = await apiJson(`${API_URL}/api/reminders`, {
          method: 'POST',
          body: JSON.stringify({ title: type, list_id: Number(listId), due_date: dueDate || null, description: 'Linked to a report in Medical reports.' }),
        });
        await onLink([...ids, created.id]);
        setDueDate('');
      } catch (saveError) {
        setError(saveError.message);
      }
    }}>
      <select aria-label="Reminder type" value={type} onChange={(event) => setType(event.target.value)}>
        {REMINDER_TYPES.map((item) => <option key={item}>{item}</option>)}
      </select>
      <input type="date" aria-label="Reminder date" value={dueDate} min={localDateString()} onChange={(event) => setDueDate(event.target.value)} />
      <ReminderListPicker value={listId} onChange={setListId} />
      <button type="submit" className="secondary-button" disabled={!listId}><BellIcon />Add reminder</button>
    </form>
    <p className="med-help">Added to your Reminders. The reminder title doesn’t include the report’s name, so notifications stay private.</p>
    {error && <p className="med-error" role="alert">{error}</p>}
  </section>;
}

export default function MedicalReportViewer({
  reportId, categories, familyMembers, canUseReminders, onBack, onChanged, onShare, onTrash, onOpenReadings, onOpenReport,
  events = [],
}) {
  const [confirm, confirmDialog] = useConfirm();
  const [report, setReport] = useState(null);
  const [error, setError] = useState('');
  const [mobilePane, setMobilePane] = useState('readings');
  const [isAdding, setIsAdding] = useState(false);
  const [isEditingDetails, setIsEditingDetails] = useState(false);
  const [notes, setNotes] = useState('');
  const [notesStatus, setNotesStatus] = useState('');
  const [isBusy, setIsBusy] = useState(false);
  const [actionError, setActionError] = useState('');
  // Every reading this person has, from all reports, for comparing results.
  const [personReadings, setPersonReadings] = useState([]);
  const [historyLoading, setHistoryLoading] = useState(true);

  useEffect(() => {
    let isCurrent = true;
    medicalApi.report(reportId).then((data) => {
      if (!isCurrent) return;
      setReport(data);
      setNotes(data.personalNotes || '');
    }).catch((loadError) => isCurrent && setError(loadError.message));
    return () => { isCurrent = false; };
  }, [reportId]);

  const ownerUserId = report?.ownerUserId;
  const familyMemberId = report?.familyMemberId;
  useEffect(() => {
    if (!ownerUserId) return undefined;
    let isCurrent = true;
    setHistoryLoading(true);
    medicalApi.readings({ ownerUserId, familyMemberId }).then((rows) => {
      if (isCurrent) setPersonReadings(Array.isArray(rows) ? rows : []);
    }).catch(() => {
      // Without history the report still shows its own results.
      if (isCurrent) setPersonReadings([]);
    }).finally(() => isCurrent && setHistoryLoading(false));
    return () => { isCurrent = false; };
  }, [ownerUserId, familyMemberId]);

  const trendByReading = useMemo(() => {
    if (!report) return new Map();
    const { rows } = reportTrends(report.readings, personReadings, report.id, report.reportDate);
    // "Previously …" goes on the report's own result for each test only.
    return new Map(rows.map((row) => [row.reading.id, row]));
  }, [report, personReadings]);

  async function reload() {
    const data = await medicalApi.report(reportId);
    setReport(data);
    onChanged(data);
    return data;
  }

  async function run(action) {
    setActionError('');
    setIsBusy(true);
    try {
      await action();
      await reload();
    } catch (actionFailure) {
      setActionError(actionFailure.message);
    } finally {
      setIsBusy(false);
    }
  }

  if (error) {
    return <section className="med-panel"><button type="button" className="med-back" onClick={onBack}>← Back</button>
      <p className="error-message" role="alert">{error}</p></section>;
  }
  if (!report) return <section className="med-panel" aria-busy="true"><p className="med-help">Opening report…</p></section>;

  const isOwner = report.isOwner;
  const unverified = report.readings.filter((reading) => !reading.isVerified).length;
  const uncertain = report.readings.filter((reading) => !reading.isVerified && reading.confidence === 'low').length;
  const extractedCount = report.readings.filter((reading) => reading.source === 'extracted').length;

  return <section className="med-viewer" aria-labelledby="med-viewer-title">
    <header className="med-viewer-header">
      <button type="button" className="med-back" onClick={onBack}>← Back to {isOwner ? 'your records' : 'shared records'}</button>
      <div className="med-viewer-title-row">
        <div>
          <span className="eyebrow">{report.category || 'Uncategorized'} · {report.profileName}</span>
          <h2 id="med-viewer-title">{report.title}</h2>
          <p className="med-report-meta">
            {report.reportDate ? `Report date ${formatDate(report.reportDate)}` : 'No report date'}
            {report.provider && ` · ${report.provider}`}
            {` · Added ${formatDate(report.uploadedAt.slice(0, 10))}`}
            {report.sourceType === 'manual' && ' · Entered by hand'}
          </p>
          {(report.tags || []).length > 0 && <p className="med-report-meta">{report.tags.map((tag) => <span key={tag} className="med-tag">#{tag}</span>)}</p>}
        </div>
        <StatusBadge status={isBusy && report.status === 'processing' ? 'processing' : report.status} />
      </div>
      {report.statusMessage && <p className={`med-note${report.status === 'failed' ? ' med-note-error' : ''}`} role="status">{report.statusMessage}</p>}
      {isOwner && report.suggestedCategory && !report.category && <p className="med-note">
        Suggested category: <strong>{report.suggestedCategory}</strong>{' '}
        <button type="button" className="secondary-button" onClick={() => run(() => medicalApi.updateReport(report.id, { category: report.suggestedCategory }))}>Use it</button>
      </p>}
      {isOwner && isFileNameTitle(report) && (() => {
        const suggestion = suggestTitle(report, report.readings);
        return suggestion && suggestion !== report.title && <p className="med-note">
          Suggested title from the results: <strong>{suggestion}</strong>{' '}
          <button type="button" className="secondary-button" onClick={() => run(() => medicalApi.updateReport(report.id, { title: suggestion }))}>Use it</button>
        </p>;
      })()}
      {!isOwner && <p className="med-note">Shared with you to view. Only {report.profileName === 'Me' ? 'the owner' : 'the person who shared it'} can change it.</p>}
      <div className="med-toolbar">
        {isOwner && <ActionIconButton action="edit" label="Edit details" onClick={() => setIsEditingDetails(true)} />}
        {isOwner && <button type="button" className="secondary-button" aria-pressed={report.isPinned}
          onClick={() => run(() => medicalApi.updateReport(report.id, { isPinned: !report.isPinned }))}>{report.isPinned ? 'Unstar' : 'Star'}</button>}
        {isOwner && report.document && report.sourceType !== 'manual' && <button type="button" className="secondary-button" disabled={isBusy}
          onClick={async () => {
            // Reading again replaces what was read from the file before — also
            // confirmed readings, which would otherwise stay beside the new read
            // (the reader may have improved since). Typed-in readings are kept.
            const confirmed = report.readings.filter((item) => item.source === 'extracted' && item.isVerified).length;
            if (confirmed > 0 && !(await confirm({ title: 'Read the file again?',
              message: `This replaces all ${extractedCount} readings read from it before — including ${confirmed} you confirmed.`
                + ' Readings you typed in are kept.',
              confirmLabel: 'Read again' }))) return;
            run(async () => { setReport({ ...report, status: 'processing' }); await medicalApi.processReport(report.id, extractedCount > 0); });
          }}>
          {report.status === 'failed' ? 'Try reading again' : report.status === 'uploaded' ? 'Read results' : 'Read again'}</button>}
        {report.document && report.canDownload && <button type="button" className="secondary-button"
          onClick={() => downloadDocument(report.document).catch((failure) => setActionError(failure.message))}><DownloadIcon />Download</button>}
        {isOwner && <label className="secondary-button med-file-button">
          {report.document ? 'Replace file' : 'Attach file'}
          <input type="file" accept={ACCEPTED_FILE_TYPES} className="visually-hidden" onChange={(event) => {
            const file = event.target.files[0];
            event.target.value = '';
            if (!file) return;
            const problem = fileProblem(file);
            if (problem) { setActionError(problem); return; }
            run(() => uploadFile(file, {}, () => {}, `/reports/${report.id}/document`));
          }} />
        </label>}
        {isOwner && <ActionIconButton action="share" label="Share report" onClick={() => onShare(report)} />}
        {isOwner && <ActionIconButton action="delete" label="Delete report" onClick={() => onTrash(report)} />}
      </div>
      {actionError && <p className="error-message" role="alert">{actionError}</p>}
    </header>

    <MedicalReportTrends report={report} personReadings={personReadings} isLoading={historyLoading}
      onOpenReport={onOpenReport} events={events} />

    <div className="med-segmented med-mobile-switch" role="group" aria-label="Show">
      <button type="button" aria-pressed={mobilePane === 'document'} onClick={() => setMobilePane('document')}>Document</button>
      <button type="button" aria-pressed={mobilePane === 'readings'} onClick={() => setMobilePane('readings')}>Readings ({report.readings.length})</button>
    </div>

    <div className={`med-split med-split-show-${mobilePane}`}>
      <div className="med-split-doc">
        <DocumentPreview document={report.document} />
      </div>
      <div className="med-split-side">
        <section className="med-side-section" aria-labelledby="med-viewer-readings">
          <div className="med-side-heading">
            <h3 id="med-viewer-readings">Readings</h3>
            {isOwner && unverified > 0 && uncertain === 0 && <button type="button" className="primary-button" disabled={isBusy}
              onClick={async () => {
                if (await confirm({ title: `Have you compared all ${unverified} readings with the original report?`,
                  message: 'They will be marked as checked.', confirmLabel: 'Mark as checked', danger: false })) {
                  run(() => medicalApi.updateReport(report.id, { status: 'ready' }));
                }
              }}>Confirm all {unverified}</button>}
          </div>
          {unverified > 0 && <p className="med-help">Readings found automatically are unverified until you check them against the report.</p>}
          {isOwner && uncertain > 0 && <p className="med-help med-text-warn">{uncertain} uncertain reading{uncertain === 1 ? '' : 's'} must be
            checked one by one — use “Looks right” or “Correct” on each.</p>}
          {report.readings.length === 0 ? <p className="med-help">No readings for this report.</p>
            : <ul className="med-reading-list">{report.readings.map((reading) => <ReadingItem key={reading.id} reading={reading}
              trend={trendByReading.get(reading.id)} isOwner={isOwner} onUpdate={(id, changes) => run(() => medicalApi.updateReading(id, changes))}
              onDelete={(id) => run(() => medicalApi.deleteReading(id))} />)}</ul>}
          {isOwner && (isAdding
            ? <ReadingEditor onCancel={() => setIsAdding(false)} onSave={async (form) => {
              await medicalApi.addReading(report.id, form);
              setIsAdding(false);
              await reload();
            }} />
            : <button type="button" className="secondary-button" onClick={() => setIsAdding(true)}><AddIcon />Add a reading by hand</button>)}
          {isOwner && report.status === 'review_required' && report.readings.length === 0 && <button type="button" className="med-link-button"
            onClick={() => run(() => medicalApi.updateReport(report.id, { status: 'ready' }))}>This report has no readings — mark as reviewed</button>}
          {isOwner && extractedCount > 0 && report.document && <button type="button" className="med-link-button" disabled={isBusy}
            onClick={async () => {
              if (!(await confirm({
                title: `Discard all ${extractedCount} readings read from this file and read it again?`,
                message: 'This includes ones you confirmed or corrected. Readings you typed in are kept.',
                confirmLabel: 'Discard and read again',
              }))) return;
              run(async () => { setReport({ ...report, status: 'processing' }); await medicalApi.processReport(report.id, true); });
            }}>
            Readings look wrong? Discard them and read the file again</button>}
          {report.readings.length > 0 && <button type="button" className="med-link-button" onClick={onOpenReadings}>See these tests over time →</button>}
        </section>

        {isOwner && <section className="med-side-section" aria-labelledby="med-notes-heading">
          <h3 id="med-notes-heading">Personal notes</h3>
          <p className="med-help">Your own notes, kept separate from the report and its readings.</p>
          <textarea aria-labelledby="med-notes-heading" value={notes} maxLength={5000} rows={3}
            onChange={(event) => { setNotes(event.target.value); setNotesStatus(''); }} />
          <div className="med-card-actions">
            <button type="button" className="secondary-button" disabled={notes === (report.personalNotes || '')}
              onClick={async () => {
                try {
                  await medicalApi.updateReport(report.id, { personalNotes: notes });
                  await reload();
                  setNotesStatus('Saved');
                } catch (saveError) {
                  setNotesStatus(saveError.message);
                }
              }}>Save notes</button>
            {notesStatus && <span className="med-help" role="status">{notesStatus}</span>}
          </div>
        </section>}

        {isOwner && canUseReminders && <ReportReminders report={report}
          onLink={(reminderIds) => run(() => medicalApi.updateReport(report.id, { reminderIds }))} />}

        {isOwner && report.versions?.length > 1 && <section className="med-side-section" aria-labelledby="med-versions-heading">
          <h3 id="med-versions-heading">File versions</h3>
          <ul className="med-plain-list">{report.versions.map((version) => <li key={version.id}>
            {version.filename} · {formatFileSize(version.size)} · {formatDate(version.uploadedAt.slice(0, 10))}
            {version.isCurrent ? ' · current' : <> · <button type="button" className="med-link-button"
              onClick={() => downloadDocument(version).catch((failure) => setActionError(failure.message))}>Download</button></>}
          </li>)}</ul>
        </section>}
      </div>
    </div>
    {isEditingDetails && <ReportDetailsDialog report={report} categories={categories} familyMembers={familyMembers}
      onClose={() => setIsEditingDetails(false)}
      onSave={async (changes) => {
        await medicalApi.updateReport(report.id, changes);
        setIsEditingDetails(false);
        await reload();
      }} />}
    {confirmDialog}
  </section>;
}
