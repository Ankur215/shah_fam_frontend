// Family sharing for medical records: who can see what, and a dialog to share.
// Nothing is shared unless the owner chooses it here; removing access takes
// effect on the other person's next request.
import { useMemo, useState } from 'react';
import EmptyState from './EmptyState';
import FormDialog from './FormDialog';
import { groupReadings } from './medicalReadings';
import { ShareIcon } from './icons';

const SCOPE_LABELS = { profile: 'All records', report: 'Report', test: 'Test results' };

export function ShareDialog({ people, profile, reports, readings, preset, onShare, onClose }) {
  const [userId, setUserId] = useState(people[0] ? String(people[0].id) : '');
  const [scope, setScope] = useState(preset?.scope || 'report');
  const [reportIds, setReportIds] = useState(preset?.reportId ? [preset.reportId] : []);
  const [testKeys, setTestKeys] = useState(preset?.testKey ? [preset.testKey] : []);
  const [allowDownload, setAllowDownload] = useState(false);
  const [error, setError] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const tests = useMemo(() => {
    const seen = new Map();
    for (const series of groupReadings(readings)) if (!seen.has(series.testKeys)) seen.set(series.testKeys, series.testName);
    return [...seen.entries()];
  }, [readings]);
  const toggle = (list, setList, value) => setList(list.includes(value) ? list.filter((item) => item !== value) : [...list, value]);
  const whose = profile.familyMemberId ? `${profile.name}’s` : 'your';

  async function submit(event) {
    event.preventDefault();
    if (!userId) return setError('Choose who to share with.');
    const base = { userId: Number(userId), familyMemberId: profile.familyMemberId || null, allowDownload };
    const payloads = scope === 'profile' ? [{ ...base, scope }]
      : scope === 'report' ? reportIds.map((reportId) => ({ ...base, scope, reportId }))
        : [...new Set(testKeys.flatMap((group) => group.split('\n')))].map((testKey) => ({ ...base, scope, testKey, allowDownload: false }));
    if (!payloads.length) return setError(scope === 'report' ? 'Choose at least one report.' : 'Choose at least one test.');
    setIsSaving(true);
    setError('');
    try {
      await onShare(payloads);
    } catch (shareError) {
      setError(shareError.message);
      setIsSaving(false);
    }
  }

  return <FormDialog title="Share medical records" description="Only the people you choose can see what you select. They can view it but not change it." onClose={onClose} isBusy={isSaving}>
    {people.length === 0 ? <div className="med-form">
      <p className="med-help">No one can be shared with yet. Sharing works with family members who have their own login
        with access to Medical reports — your family’s admin can set that up in User accounts.</p>
    </div> : <form className="med-form" onSubmit={submit}>
      <label>Share with
        <select value={userId} onChange={(event) => setUserId(event.target.value)}>
          {people.map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}
        </select>
      </label>
      <fieldset className="med-choice-group">
        <legend>What to share</legend>
        <label><input type="radio" name="scope" checked={scope === 'report'} onChange={() => setScope('report')} /> Selected reports</label>
        <label><input type="radio" name="scope" checked={scope === 'test'} onChange={() => setScope('test')} /> Selected test results only <span className="med-help">(without the reports they came from)</span></label>
        <label><input type="radio" name="scope" checked={scope === 'profile'} onChange={() => setScope('profile')} /> All of {whose} records, including future ones</label>
      </fieldset>
      {scope === 'report' && <fieldset className="med-checklist">
        <legend className="visually-hidden">Reports to share</legend>
        {reports.length === 0 ? <p className="med-help">No reports yet.</p> : reports.map((report) => <label key={report.id}>
          <input type="checkbox" checked={reportIds.includes(report.id)} onChange={() => toggle(reportIds, setReportIds, report.id)} />
          {report.title}
        </label>)}
      </fieldset>}
      {scope === 'test' && <fieldset className="med-checklist">
        <legend className="visually-hidden">Tests to share</legend>
        {tests.length === 0 ? <p className="med-help">No readings yet.</p> : tests.map(([key, name]) => <label key={key}>
          <input type="checkbox" checked={testKeys.includes(key)} onChange={() => toggle(testKeys, setTestKeys, key)} />
          {name}
        </label>)}
      </fieldset>}
      {scope !== 'test' && <label className="med-check"><input type="checkbox" checked={allowDownload}
        onChange={(event) => setAllowDownload(event.target.checked)} /> Also allow downloading the original files</label>}
      {scope === 'profile' && <p className="med-note">This includes every report and reading for {profile.familyMemberId ? profile.name : 'you'} — also ones you add later — until you stop sharing.</p>}
      {error && <p className="med-error" role="alert">{error}</p>}
      <div className="med-form-actions">
        <button type="button" className="cancel-button" onClick={onClose} disabled={isSaving}>Cancel</button>
        <button type="submit" className="primary-button" disabled={isSaving}>Share</button>
      </div>
    </form>}
  </FormDialog>;
}

export default function MedicalSharing({ shares, error, onShare, onToggleDownload, onRemove, onStopSharing, hidden }) {
  const byPerson = new Map();
  for (const share of shares) {
    if (!byPerson.has(share.userId)) byPerson.set(share.userId, { name: share.name, items: [] });
    byPerson.get(share.userId).items.push(share);
  }
  return <section className="med-panel" aria-labelledby="med-sharing-heading" hidden={hidden}>
    <div className="panel-heading">
      <div><h2 id="med-sharing-heading">Sharing</h2><p>Everyone who can see part of your medical records, and what they can see.</p></div>
      <button type="button" className="primary-button" onClick={onShare}><ShareIcon />Share records</button>
    </div>
    {error && <p className="error-message" role="alert">{error}</p>}
    {byPerson.size === 0 ? <EmptyState icon="🔒" color="indigo" title="Your records are private">
      Nobody else can see your medical reports — not even family admins. Share selected reports or tests when you want to.
    </EmptyState> : [...byPerson.entries()].map(([userId, person]) => <article key={userId} className="med-share-person">
      <div className="med-side-heading">
        <h3>{person.name}</h3>
        <button type="button" className="med-link-button med-danger-link" onClick={() => onStopSharing(userId, person.name)}>Stop sharing with {person.name}</button>
      </div>
      <ul className="med-share-list">
        {person.items.map((share) => <li key={share.id}>
          <span><strong>{SCOPE_LABELS[share.scope]}:</strong> {share.label} <span className="med-help">· {share.profileName === 'Me' ? 'your records' : share.profileName}</span></span>
          <span className="med-card-actions">
            {share.scope !== 'test' && <label className="med-check"><input type="checkbox" checked={share.allowDownload}
              onChange={(event) => onToggleDownload(share, event.target.checked)} /> Can download</label>}
            <button type="button" className="med-link-button med-danger-link" aria-label={`Remove access to ${share.label} for ${person.name}`}
              onClick={() => onRemove(share)}>Remove</button>
          </span>
        </li>)}
      </ul>
    </article>)}
    <p className="med-footnote">People with view access can still take screenshots of what they see, so share only what you are comfortable with.</p>
  </section>;
}
