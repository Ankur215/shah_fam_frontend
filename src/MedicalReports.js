// Medical reports: a personal health records dashboard. Shows one person's
// records at a time (yours, a family member's you keep, or ones shared with
// you), never mixed. Uploading and reading files runs in the background so the
// rest of the page stays usable.
import { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import './MedicalReports.css';
import EmptyState from './EmptyState';
import UndoToast from './UndoToast';
import usePersistentState from './persistentState';
import { ClockIcon, DocumentIcon, EditIcon, OverviewIcon, ShareIcon, TabIcon, TagIcon, TrendIcon, UploadIcon, BadgeGlyph } from './icons';
import { formatDate, localDateString } from './dates';
import { medicalApi, uploadFile } from './medicalApi';
import { isCancelled } from './uploads';
import {
  categoryIcon, formatDelta, formatReadingDate, groupReadings, panelSummaries, readingValue,
} from './medicalReadings';
import MedicalReadingsView from './MedicalReadingsView';
import MedicalInsights from './MedicalInsights';
import MedicalSummary from './MedicalSummary';
import { HealthMap } from './MedicalCharts';
import { FlagBadge } from './MedicalReportTrends';
import MedicalReportsList, { MedicalTimeline, ReportCard } from './MedicalReportsList';
import MedicalReportViewer from './MedicalReportViewer';
import MedicalSharing, { ShareDialog } from './MedicalSharing';
import { CategoriesDialog, ManualEntryDialog, UploadDialog } from './MedicalDialogs';
import ConfirmDialog from './ConfirmDialog';

const TABS = [
  { id: 'overview', label: 'Overview', icon: OverviewIcon, color: 'red' },
  { id: 'readings', label: 'Health readings', icon: TrendIcon, color: 'teal' },
  { id: 'reports', label: 'Reports', icon: DocumentIcon, color: 'blue' },
  { id: 'timeline', label: 'Timeline', icon: ClockIcon, color: 'purple' },
  { id: 'sharing', label: 'Sharing', icon: ShareIcon, color: 'rose', ownOnly: true },
];

// Summary card in the same style as the other sections (Gifts, Notes):
// round colored icon, small label, serif number.
function StatCard({ icon, color, label, value, onClick }) {
  return <button type="button" role="listitem" className="med-stat" onClick={onClick}>
    <span className={`med-stat-icon icon-badge icon-badge-${color}`} aria-hidden="true"><BadgeGlyph glyph={icon} /></span>
    <span className="med-stat-text">
      <span className="med-stat-label">{label}</span>
      <strong className="med-stat-value">{value}</strong>
    </span>
  </button>;
}

function Overview({
  reports, readings, shares, isOwn, canUseReminders, onOpen, onTab, onFilterCategory, onNotice, onOpenPanel,
}) {
  const series = useMemo(() => groupReadings(readings), [readings]);
  const summaries = useMemo(() => panelSummaries(series), [series]);
  const latest = [...series].sort((a, b) => (b.latest.date || '').localeCompare(a.latest.date || '')).slice(0, 6);
  const needsReview = reports.filter((report) => ['review_required', 'failed', 'uploaded'].includes(report.status));
  const starred = reports.filter((report) => report.isPinned);
  const recent = [...reports].sort((a, b) => (b.uploadedAt || '').localeCompare(a.uploadedAt || '')).slice(0, 4);
  const categoryCounts = reports.reduce((counts, report) => {
    const key = report.category || 'Uncategorized';
    counts[key] = (counts[key] || 0) + 1;
    return counts;
  }, {});
  const sharedPeople = new Set(shares.map((share) => share.userId)).size;

  if (!reports.length && !readings.length) {
    return <EmptyState icon="✚" color="red" title={isOwn ? 'Start your health record' : 'Nothing shared yet'}>
      {isOwn ? 'Upload lab reports, scans, prescriptions or visit summaries — or type in readings — and see your results together over time.'
        : 'When records are shared with you, they appear here.'}
    </EmptyState>;
  }

  return <div className="med-overview">
    <div className="med-stats" role="list" aria-label="Summary">
      <StatCard icon="▤" color="blue" label={reports.length === 1 ? 'Report' : 'Reports'} value={reports.length} onClick={() => onTab('reports')} />
      <StatCard icon="↗" color="teal" label="Tests tracked" value={series.length} onClick={() => onTab('readings')} />
      {isOwn && <StatCard icon="✎" color="amber" label="To review" value={needsReview.length} onClick={() => onTab('reports')} />}
      {isOwn && <StatCard icon="◉" color="rose" label={sharedPeople === 1 ? 'Person with access' : 'People with access'}
        value={sharedPeople} onClick={() => onTab('sharing')} />}
    </div>
    {isOwn && needsReview.length > 0 && <section className="med-panel" aria-labelledby="med-review-heading">
      <div className="panel-heading"><div><h2 id="med-review-heading">Needs your review</h2>
        <p>Check automatically read results against the original before relying on them.</p></div></div>
      <div className="med-report-list">{needsReview.slice(0, 4).map((report) => <ReportCard key={report.id} report={report} onOpen={onOpen} />)}</div>
    </section>}

    <HealthMap summaries={summaries} today={localDateString()} onOpenPanel={onOpenPanel} />

    <MedicalInsights series={series} reports={reports} isOwn={isOwn} canUseReminders={canUseReminders}
      onOpen={onOpen} onNotice={onNotice} />

    <div className="med-overview-grid">
      <section className="med-panel" aria-labelledby="med-latest-heading">
        <div className="panel-heading">
          <div><h2 id="med-latest-heading">Latest readings</h2><p>The most recent result for each test.</p></div>
          {series.length > latest.length && <button type="button" className="med-link-button" onClick={() => onTab('readings')}>All {series.length} tests →</button>}
        </div>
        {latest.length === 0 ? <p className="med-help">No readings yet.</p> : <ul className="med-latest-list">
          {latest.map((item) => {
            const delta = formatDelta(item.comparison, item.unit);
            return <li key={item.id}>
              <span className="med-latest-name">{item.testName}</span>
              <span className="med-latest-value">{readingValue(item.latest)}
                <FlagBadge reading={item.latest} />
                {!item.latest.isVerified && <span className="med-badge med-badge-warn">Unverified</span>}</span>
              <span className="med-help">{formatReadingDate(item.latest.date)}
                {item.previous && delta && <> · {delta} since {formatReadingDate(item.previous.date)}</>}</span>
            </li>;
          })}
        </ul>}
      </section>

      <section className="med-panel" aria-labelledby="med-recent-heading">
        <div className="panel-heading"><div><h2 id="med-recent-heading">{starred.length ? 'Starred & recent' : 'Recently added'}</h2>
          <p>Open a report to see the original next to its readings.</p></div></div>
        <ul className="med-plain-list med-recent-list">
          {[...starred, ...recent.filter((report) => !report.isPinned)].slice(0, 6).map((report) => <li key={report.id}>
            <span aria-hidden="true">{report.isPinned ? '★' : categoryIcon(report.category)}</span>
            <button type="button" className="med-link-button" onClick={() => onOpen(report.id)}>{report.title}</button>
            <span className="med-help">{report.reportDate ? formatDate(report.reportDate) : 'No date'}</span>
          </li>)}
        </ul>
        {Object.keys(categoryCounts).length > 0 && <div className="med-category-chips" aria-label="Categories">
          {Object.entries(categoryCounts).map(([name, count]) => <button type="button" key={name} className="med-chip"
            onClick={() => onFilterCategory(name === 'Uncategorized' ? '__none' : name)}>{name} · {count}</button>)}
        </div>}
      </section>
    </div>
  </div>;
}

const MedicalReports = forwardRef(function MedicalReports({ canUseReminders = false, searchRequest = null, startOnFirstTab = false }, ref) {
  const [profiles, setProfiles] = useState([]);
  const [profileKey, setProfileKey] = usePersistentState('medical.profile', '', (value) => typeof value === 'string');
  const [tab, setTab] = usePersistentState('medical.tab', 'overview', (value) => TABS.some((item) => item.id === value), startOnFirstTab);
  const [reports, setReports] = useState([]);
  const [trashReports, setTrashReports] = useState([]);
  const [readings, setReadings] = useState([]);
  const [events, setEvents] = useState([]);
  const [showSummary, setShowSummary] = useState(false);
  const [panelFocus, setPanelFocus] = useState(null);
  const [shares, setShares] = useState([]);
  const [categoryData, setCategoryData] = useState({ defaults: [], custom: [] });
  const [familyMembers, setFamilyMembers] = useState([]);
  const [people, setPeople] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [openReportId, setOpenReportId] = useState(null);
  // Opened from the search across sections: the Reports tab, searched.
  useEffect(() => {
    if (!searchRequest) return;
    setTab(searchRequest.tab || 'reports');
    if (searchRequest.profileKey) setProfileKey(searchRequest.profileKey);
    setShowTrash(false);
    setOpenReportId(null);
    setShowSummary(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchRequest]);
  const [showTrash, setShowTrash] = useState(false);
  const [categoryFilter, setCategoryFilter] = useState('');
  const [dialog, setDialog] = useState(null);
  const [uploads, setUploads] = useState([]);
  const uploadControllers = useRef(new Map());
  const cancelledUploads = useRef(new Set());
  // Leaving the section stops an upload in progress.
  useEffect(() => () => uploadControllers.current.forEach((controller) => controller.abort()), []);
  const [notice, setNotice] = useState(null);
  const scrollRef = useRef(0);

  function showTab(id) {
    setTab(id);
    setShowTrash(false);
    setOpenReportId(null);
    setShowSummary(false);
  }
  useImperativeHandle(ref, () => ({ openFirstTab: () => showTab('overview') }));

  const profile = profiles.find((item) => item.key === profileKey) || profiles[0] || null;
  const isOwn = Boolean(profile?.isOwn);
  const categories = [...categoryData.defaults, ...categoryData.custom.map((item) => item.name)];
  const say = (message) => setNotice({ id: Date.now(), message });

  const loadProfileData = useCallback(async (target, isCurrent = () => true) => {
    if (!target) return;
    const [reportRows, readingRows, trashRows, eventRows] = await Promise.all([
      medicalApi.reports(target), medicalApi.readings(target),
      target.isOwn ? medicalApi.reports(target, true) : Promise.resolve([]),
      // Notes are extra context: the records still show if they cannot load.
      medicalApi.events(target).catch(() => []),
    ]);
    if (!isCurrent()) return;
    setReports(reportRows);
    setReadings(readingRows);
    setTrashReports(trashRows);
    setEvents(Array.isArray(eventRows) ? eventRows : []);
  }, []);

  const loadShared = useCallback(async () => {
    const [shareRows, peopleRows] = await Promise.all([medicalApi.shares(), medicalApi.sharePeople()]);
    setShares(shareRows);
    setPeople(peopleRows);
  }, []);

  // First load: who can be shown, categories and family members.
  useEffect(() => {
    let isCurrent = true;
    (async () => {
      try {
        const [profileRows, categoryRows, memberRows] = await Promise.all([
          medicalApi.profiles(), medicalApi.categories(), medicalApi.familyMembers(),
        ]);
        if (!isCurrent) return;
        setProfiles(Array.isArray(profileRows) ? profileRows : []);
        setCategoryData({ defaults: categoryRows?.defaults || [], custom: categoryRows?.custom || [] });
        setFamilyMembers(Array.isArray(memberRows) ? memberRows : []);
        if (!profileRows?.length) setIsLoading(false);
        await loadShared();
      } catch (error) {
        if (isCurrent) {
          setLoadError(error.message);
          setIsLoading(false);
        }
      }
    })();
    return () => { isCurrent = false; };
  }, [loadShared]);

  const currentKey = profile?.key;
  useEffect(() => {
    if (!currentKey) return undefined;
    let isCurrent = true;
    setIsLoading(true);
    setLoadError('');
    const target = profiles.find((item) => item.key === currentKey);
    loadProfileData(target, () => isCurrent).catch((error) => isCurrent && setLoadError(error.message))
      .finally(() => isCurrent && setIsLoading(false));
    return () => { isCurrent = false; };
    // Reload when the person changes, not when the profile list is refreshed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentKey, loadProfileData]);

  // Records saved for a person go to that person's profile: "<my id>:self" for
  // me, "<my id>:<member id>" for a family member.
  const myUserId = profiles.find((item) => item.isOwn && !item.familyMemberId)?.ownerUserId;
  function ownProfileKey(memberId) {
    return `${myUserId}:${memberId ? String(memberId) : 'self'}`;
  }
  function personLabel(memberId) {
    if (!memberId) return 'your own records';
    const member = familyMembers.find((item) => String(item.id) === String(memberId));
    return `${member ? member.name : 'a family member'}’s records`;
  }

  async function refreshAll(targetKey = profile?.key) {
    try {
      const profileRows = await medicalApi.profiles();
      setProfiles(profileRows);
      await Promise.all([loadProfileData(profileRows.find((item) => item.key === targetKey) || profileRows[0]), loadShared()]);
    } catch (error) {
      setLoadError(error.message);
    }
  }

  function showProfile(key) {
    setProfileKey(key);
    setShowTrash(false);
  }

  function openReport(id) {
    scrollRef.current = window.scrollY;
    setOpenReportId(id);
    window.scrollTo?.(0, 0);
  }

  function closeReport() {
    setOpenReportId(null);
    // Back where the person was, with the same filters (the lists stay mounted).
    requestAnimationFrame(() => window.scrollTo?.(0, scrollRef.current));
  }

  // Stops a file that is uploading, or one still waiting its turn. A file
  // already being read has been saved, so it cannot be cancelled.
  function cancelUpload(item) {
    cancelledUploads.current.add(item.id);
    uploadControllers.current.get(item.id)?.abort();
    if (item.status === 'queued') patchUpload(item.id, { status: 'cancelled' });
  }

  function patchUpload(id, changes) {
    setUploads((items) => items.map((item) => (item.id === id ? { ...item, ...changes } : item)));
  }

  // Uploads and reads one file. A retry after a successful upload only reads
  // the file again, so it never creates a second report.
  async function runUpload(item, fields) {
    let reportId = item.reportId;
    try {
      if (!reportId) {
        const controller = new AbortController();
        uploadControllers.current.set(item.id, controller);
        patchUpload(item.id, { status: 'uploading', progress: 0, error: '' });
        let created;
        try {
          created = await uploadFile(item.file, fields, (progress) => patchUpload(item.id, { progress }),
            undefined, { signal: controller.signal });
        } finally {
          uploadControllers.current.delete(item.id);
        }
        reportId = created.id;
        patchUpload(item.id, { reportId });
        // Show the person the file was saved for, so its results are on screen.
        await refreshAll(item.targetKey);
        showProfile(item.targetKey);
      }
      patchUpload(item.id, { status: 'processing', error: '' });
      const processed = await medicalApi.processReport(reportId);
      patchUpload(item.id, { status: processed.status, message: processed.statusMessage });
      await refreshAll(item.targetKey);
    } catch (error) {
      if (isCancelled(error)) {
        patchUpload(item.id, { status: 'cancelled', error: '' });
        return;
      }
      patchUpload(item.id, {
        status: error.status === 409 ? 'duplicate' : 'failed', error: error.message,
        existingReportId: error.data?.existingReportId, existingIsTrash: error.data?.existingIsTrash,
      });
    }
  }

  async function startUploads(files, fields) {
    setDialog(null);
    const targetKey = ownProfileKey(fields.familyMemberId);
    const savedTo = personLabel(fields.familyMemberId);
    const items = files.map((file, index) => ({
      id: `${Date.now()}-${index}`, file, name: file.name, status: 'queued', progress: 0, fields, targetKey, savedTo,
    }));
    setUploads((current) => [...items, ...current.filter((item) => !['ready', 'review_required'].includes(item.status))]);
    for (const item of items) {
      // Skipped if cancelled while it was waiting its turn.
      if (cancelledUploads.current.has(item.id)) continue;
      // One at a time keeps progress readable and the server load small.
      // eslint-disable-next-line no-await-in-loop
      await runUpload(item, fields);
    }
  }

  async function saveManual(payload, attachment) {
    const created = await medicalApi.createManual(payload);
    if (attachment) {
      try {
        await uploadFile(attachment, {}, () => {}, `/reports/${created.id}/document`);
      } catch (error) {
        say(`Readings saved, but the file could not be attached: ${error.message}`);
      }
    }
    setDialog(null);
    const targetKey = ownProfileKey(payload.familyMemberId);
    await refreshAll(targetKey);
    showProfile(targetKey);
    if (!attachment) say(`Readings saved to ${personLabel(payload.familyMemberId)}.`);
  }

  async function shareRecords(payloads) {
    for (const payload of payloads) {
      // eslint-disable-next-line no-await-in-loop
      await medicalApi.createShare(payload);
    }
    setDialog(null);
    await refreshAll();
    say('Shared. They can now see what you selected.');
  }

  const profileMemberId = profile?.isOwn && profile.familyMemberId ? String(profile.familyMemberId) : '';
  const visibleTabs = TABS.filter((item) => !item.ownOnly || isOwn);
  const activeTab = visibleTabs.some((item) => item.id === tab) ? tab : 'overview';
  const openShare = (preset) => setDialog({ type: 'share', preset });
  const summarySeries = useMemo(() => groupReadings(readings), [readings]);

  async function addEvent(event) {
    await medicalApi.createEvent({ ...event, familyMemberId: profile?.familyMemberId || null });
    setEvents(await medicalApi.events(profile));
    say('Note added.');
  }

  // Errors reach the note form, which shows them.
  async function updateEvent(id, changes) {
    await medicalApi.updateEvent(id, changes);
    setEvents(await medicalApi.events(profile));
    say('Note saved.');
  }

  async function deleteEvent(id) {
    try {
      await medicalApi.deleteEvent(id);
      setEvents(await medicalApi.events(profile));
    } catch (error) {
      say(error.message);
    }
  }

  async function tidyReports(items) {
    let done = 0;
    for (const { report, changes } of items) {
      try {
        await medicalApi.updateReport(report.id, changes);
        done += 1;
      } catch {
        // Keep going; the count below says how many were changed.
      }
    }
    await refreshAll();
    say(`Tidied ${done} of ${items.length} report${items.length === 1 ? '' : 's'}.`);
  }

  return <section className="page-content medical-reports-page" aria-labelledby="medical-reports-heading">
    <h1 id="medical-reports-heading" className="visually-hidden">Medical reports</h1>

    <nav className="section-tabs" aria-label="Medical report sections">
      {visibleTabs.map((item) => <button type="button" key={item.id}
        className={activeTab === item.id && !openReportId && !showSummary ? 'active' : ''}
        aria-pressed={activeTab === item.id && !openReportId && !showSummary}
        onClick={() => showTab(item.id)}>
        <TabIcon icon={item.icon} color={item.color} />{item.label}</button>)}
    </nav>

    <div className="med-toolbar-panel">
      <div className="med-profile-picker">
        <label htmlFor="med-profile">Showing records for</label>
        <select id="med-profile" value={profile?.key || ''} onChange={(event) => {
          setProfileKey(event.target.value); setOpenReportId(null); setShowTrash(false); setShowSummary(false);
        }}>
          {profiles.filter((item) => item.isOwn).length > 0 && <optgroup label="Your records">
            {profiles.filter((item) => item.isOwn).map((item) => <option key={item.key} value={item.key}>{item.name}</option>)}
          </optgroup>}
          {profiles.some((item) => !item.isOwn) && <optgroup label="Shared with you">
            {profiles.filter((item) => !item.isOwn).map((item) => <option key={item.key} value={item.key}>{item.name}</option>)}
          </optgroup>}
        </select>
      </div>
      {(isOwn || readings.length > 0) && <div className="med-header-actions">
        {readings.length > 0 && <button type="button" className="secondary-button"
          onClick={() => { setOpenReportId(null); setShowSummary(true); }}><DocumentIcon />Visit summary</button>}
        {isOwn && <>
          <button type="button" className="secondary-button" onClick={() => setDialog({ type: 'categories' })}><TagIcon />Categories</button>
          <button type="button" className="secondary-button" onClick={() => setDialog({ type: 'manual' })}><EditIcon />Manual readings</button>
          <button type="button" className="primary-button" onClick={() => setDialog({ type: 'upload' })}><UploadIcon />Upload reports</button>
        </>}
      </div>}
    </div>
    {profile && !isOwn && <p className="shared-banner" role="note">
      You’re viewing <strong>{profile.name}</strong>{profile.sharedBy ? <>, shared with you by <strong>{profile.sharedBy}</strong></> : null}.
      You can see only what was shared, and can’t change it.
    </p>}

    {uploads.length > 0 && <section className="med-uploads" aria-label="Uploads">
      <div className="med-side-heading">
        <h2>Uploads</h2>
        {uploads.every((item) => !['queued', 'uploading', 'processing'].includes(item.status))
          && <button type="button" className="med-link-button" onClick={() => setUploads([])}>Clear</button>}
      </div>
      <ul>{uploads.map((item) => <li key={item.id} className={`med-upload med-upload-${item.status}`}>
        <span className="med-file-name">{item.name}</span>
        {item.status === 'uploading' && <progress max="100" value={item.progress} aria-label={`Uploading ${item.name}`}>{item.progress}%</progress>}
        <span className="med-help" role="status">
          {{ queued: 'Waiting…', uploading: `Uploading ${item.progress}%`, processing: 'Reading results…',
            review_required: 'Ready to review', ready: 'Done', uploaded: 'Uploaded', cancelled: 'Cancelled' }[item.status] || item.error}
        </span>
        {item.reportId && <span className="med-help">Saved to {item.savedTo}</span>}
        {item.reportId && !['uploading', 'processing', 'queued'].includes(item.status)
          && <button type="button" className="med-link-button" onClick={() => openReport(item.reportId)}>Open</button>}
        {item.status === 'duplicate' && item.existingReportId && !item.existingIsTrash
          && <button type="button" className="med-link-button" onClick={() => openReport(item.existingReportId)}>Open existing</button>}
        {['queued', 'uploading'].includes(item.status) && <button type="button" className="med-link-button"
          aria-label={`Cancel upload of ${item.name}`} onClick={() => cancelUpload(item)}>Cancel</button>}
        {['failed', 'cancelled'].includes(item.status) && <button type="button" className="med-link-button" onClick={() => {
          cancelledUploads.current.delete(item.id);
          runUpload(item, item.fields);
        }}>Retry</button>}
      </li>)}</ul>
    </section>}

    {loadError && <p className="error-message" role="alert">{loadError}
      <button type="button" className="retry-button" onClick={refreshAll}>Retry</button></p>}

    {openReportId && <MedicalReportViewer key={openReportId} reportId={openReportId} categories={categories}
      familyMembers={familyMembers} canUseReminders={canUseReminders}
      onBack={closeReport} onChanged={() => refreshAll()} onShare={(report) => openShare({ scope: 'report', reportId: report.id })}
      onTrash={(report) => setDialog({ type: 'trash', report })}
      onOpenReadings={() => { closeReport(); setTab('readings'); }} onOpenReport={openReport} events={events} />}

    {showSummary && !openReportId && <MedicalSummary profileName={profile?.name || 'Me'} reports={reports}
      series={summarySeries} events={events} onClose={() => setShowSummary(false)} />}

    <div hidden={Boolean(openReportId) || showSummary} className="med-tab-content">
      {isLoading && !reports.length ? <p className="med-help" role="status">Loading medical records…</p> : <>
        {activeTab === 'overview' && <Overview reports={reports} readings={readings} shares={shares} isOwn={isOwn}
          canUseReminders={canUseReminders} onNotice={(message) => { say(message); refreshAll(); }}
          onOpenPanel={(panelId) => { setTab('readings'); setPanelFocus({ panelId, at: Date.now() }); }}
          onOpen={openReport} onTab={setTab} onFilterCategory={(name) => { setCategoryFilter(name); setTab('reports'); }} />}
        <MedicalReadingsView hidden={activeTab !== 'readings'} readings={readings} onOpenReport={openReport}
          canShare={isOwn} onShareTest={(testKey) => openShare({ scope: 'test', testKey })}
          events={events} canAddNote={isOwn} onAddEvent={addEvent} onUpdateEvent={updateEvent} onDeleteEvent={deleteEvent}
          focus={panelFocus} />
        <MedicalReportsList hidden={activeTab !== 'reports'} searchRequest={searchRequest} reports={reports} trashReports={trashReports} readings={readings}
          categories={categories} isOwn={isOwn} initialCategory={categoryFilter} onOpen={openReport}
          showTrash={showTrash} onShowTrash={setShowTrash} onTidy={tidyReports}
          onRestore={async (report) => {
            try { await medicalApi.restoreReport(report.id); await refreshAll(); say(`Restored “${report.title}”.`); } catch (error) { say(error.message); }
          }}
          onDeleteForever={(report) => setDialog({ type: 'delete', report })} />
        <MedicalTimeline hidden={activeTab !== 'timeline'} reports={reports} readings={readings} onOpen={openReport}
          events={events} />
        {isOwn && <MedicalSharing hidden={activeTab !== 'sharing'} shares={shares} onShare={() => openShare(null)}
          onToggleDownload={async (share, allow) => {
            try { await medicalApi.updateShare(share.id, allow); await loadShared(); } catch (error) { say(error.message); }
          }}
          onRemove={async (share) => {
            try { await medicalApi.deleteShare(share.id); await loadShared(); say(`${share.name} can no longer see ${share.label}.`); } catch (error) { say(error.message); }
          }}
          onStopSharing={(userId, name) => setDialog({ type: 'stop', userId, name })} />}
      </>}
    </div>

    {dialog?.type === 'upload' && <UploadDialog categories={categories} familyMembers={familyMembers}
      defaultMemberId={profileMemberId} onStart={startUploads} onClose={() => setDialog(null)} />}
    {dialog?.type === 'manual' && <ManualEntryDialog categories={categories} familyMembers={familyMembers}
      defaultMemberId={profileMemberId} onSave={saveManual} onClose={() => setDialog(null)} />}
    {dialog?.type === 'categories' && <CategoriesDialog defaults={categoryData.defaults} custom={categoryData.custom}
      onClose={() => setDialog(null)}
      onCreate={async (name) => { await medicalApi.createCategory(name); setCategoryData(await medicalApi.categories()); }}
      onRename={async (id, name) => { await medicalApi.renameCategory(id, name); setCategoryData(await medicalApi.categories()); await refreshAll(); }}
      onDelete={async (id) => { await medicalApi.deleteCategory(id); setCategoryData(await medicalApi.categories()); await refreshAll(); }} />}
    {dialog?.type === 'share' && profile && <ShareDialog people={people} profile={profile} reports={reports} readings={readings}
      preset={dialog.preset} onShare={shareRecords} onClose={() => setDialog(null)} />}
    {dialog?.type === 'trash' && <ConfirmDialog title="Delete this report?" confirmLabel="Move to Trash" danger
      onClose={() => setDialog(null)} onConfirm={async () => {
        await medicalApi.trashReport(dialog.report.id);
        setDialog(null);
        closeReport();
        await refreshAll();
        say(`Moved “${dialog.report.title}” to Trash.`);
      }}>
      <p>“{dialog.report.title}” and its {dialog.report.readingCount || 0} reading{dialog.report.readingCount === 1 ? '' : 's'} will
        disappear from your dashboard, trends and anyone you shared it with. You can restore it from Trash.</p>
    </ConfirmDialog>}
    {dialog?.type === 'delete' && <ConfirmDialog title="Delete forever?" confirmLabel="Delete forever" danger
      onClose={() => setDialog(null)} onConfirm={async () => {
        await medicalApi.deleteForever(dialog.report.id);
        setDialog(null);
        await refreshAll();
        say('Report deleted.');
      }}>
      <p>This permanently deletes “{dialog.report.title}”: its original file and every earlier version, its
        {` ${dialog.report.readingCount || 0}`} reading{dialog.report.readingCount === 1 ? '' : 's'} (they will no longer appear in your
        history or trends), and any sharing of it. This cannot be undone.</p>
    </ConfirmDialog>}
    {dialog?.type === 'stop' && <ConfirmDialog title={`Stop sharing with ${dialog.name}?`} confirmLabel="Stop sharing" danger
      onClose={() => setDialog(null)} onConfirm={async () => {
        await medicalApi.stopSharingWith(dialog.userId);
        setDialog(null);
        await loadShared();
        say(`${dialog.name} can no longer see any of your medical records.`);
      }}>
      <p>{dialog.name} will immediately lose access to everything you shared with them.</p>
    </ConfirmDialog>}

    <p className="med-page-note" role="note">
      <span className="storage-note-icon icon-badge icon-badge-indigo" aria-hidden="true">i</span>
      For keeping your records organized — not medical advice. Results are shown as reported; ask a qualified clinician what they mean for you.
    </p>

    {notice && <UndoToast key={notice.id} message={notice.message} onDismiss={() => setNotice(null)} />}
  </section>;
});

export default MedicalReports;
