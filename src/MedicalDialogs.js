// Dialogs for the Medical reports section: upload, manual entry, report
// details, categories and confirmations. They collect input and hand it to the
// page; saving happens in MedicalReports.js.
import { useState } from 'react';
import FormDialog from './FormDialog';
import { localDateString } from './dates';
import { ACCEPTED_FILE_TYPES, fileProblem, formatFileSize } from './medicalReadings';

function PersonField({ value, onChange, familyMembers }) {
  if (!familyMembers.length) return null;
  return <label>Whose report?
    <select value={value} onChange={(event) => onChange(event.target.value)}>
      <option value="">Me (my own records)</option>
      {familyMembers.map((member) => <option key={member.id} value={member.id}>{member.name}</option>)}
    </select>
    <span className="med-help">Choose “Me” for your own reports — even if you also appear in the family tree.
      A family member’s reports are kept in their own records.</span>
  </label>;
}

function CategoryField({ value, onChange, categories, optional = true }) {
  return <label>Category {optional && <span className="med-help">(optional)</span>}
    <select value={value} onChange={(event) => onChange(event.target.value)}>
      <option value="">{optional ? 'Decide later' : 'No category'}</option>
      {categories.map((name) => <option key={name} value={name}>{name}</option>)}
    </select>
  </label>;
}

function splitTags(text) {
  return [...new Set(text.split(',').map((tag) => tag.trim()).filter(Boolean))];
}

export function UploadDialog({ categories, familyMembers, defaultMemberId = '', onStart, onClose }) {
  const [files, setFiles] = useState([]);
  const [isDragging, setIsDragging] = useState(false);
  const [memberId, setMemberId] = useState(defaultMemberId);
  const [category, setCategory] = useState('');
  const [title, setTitle] = useState('');
  const [reportDate, setReportDate] = useState('');
  const [provider, setProvider] = useState('');
  const [tags, setTags] = useState('');
  const [error, setError] = useState('');

  function addFiles(list) {
    const next = [...files];
    for (const file of list) {
      if (!next.some((item) => item.name === file.name && item.size === file.size)) next.push(file);
    }
    setFiles(next.slice(0, 20));
    setError('');
  }

  function submit(event) {
    event.preventDefault();
    const usable = files.filter((file) => !fileProblem(file));
    if (!usable.length) {
      setError('Choose at least one PDF, JPG or PNG file.');
      return;
    }
    onStart(usable, {
      familyMemberId: memberId, category, reportDate, provider: provider.trim(),
      tags: splitTags(tags).join(','), title: usable.length === 1 ? title.trim() : '',
    });
  }

  return <FormDialog title="Upload reports" description="Add lab results, scans, prescriptions or visit summaries. The original file is kept unchanged." onClose={onClose}>
    <form className="med-form" onSubmit={submit}>
      <label className={`med-dropzone${isDragging ? ' med-dropzone-active' : ''}`}
        onDragOver={(event) => { event.preventDefault(); setIsDragging(true); }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={(event) => { event.preventDefault(); setIsDragging(false); addFiles(event.dataTransfer.files); }}>
        <span className="med-dropzone-icon" aria-hidden="true">⇪</span>
        <strong>Choose files or drop them here</strong>
        <span className="med-help">PDF, JPG or PNG · up to 15 MB each · several at once is fine</span>
        <input type="file" multiple accept={ACCEPTED_FILE_TYPES} aria-label="Report files"
          onChange={(event) => { addFiles(event.target.files); event.target.value = ''; }} />
      </label>
      {files.length > 0 && <ul className="med-file-list" aria-label="Files to upload">
        {files.map((file) => {
          const problem = fileProblem(file);
          return <li key={`${file.name}-${file.size}`} className={problem ? 'med-file-problem' : ''}>
            <span className="med-file-name">{file.name}</span>
            <span className="med-help">{problem || formatFileSize(file.size)}</span>
            <button type="button" className="med-link-button" aria-label={`Remove ${file.name}`}
              onClick={() => setFiles(files.filter((item) => item !== file))}>Remove</button>
          </li>;
        })}
      </ul>}
      <p className="med-help">Text in PDFs is read on this server to find test results — nothing is sent to an outside service.
        Photos and scanned PDFs are read the same way with OCR; check those readings closely, as scans can be misread.</p>
      <div className="med-form-row">
        <PersonField value={memberId} onChange={setMemberId} familyMembers={familyMembers} />
        <CategoryField value={category} onChange={setCategory} categories={categories} />
      </div>
      {files.length <= 1 && <label>Title <span className="med-help">(optional — the file name is used otherwise)</span>
        <input value={title} maxLength={255} onChange={(event) => setTitle(event.target.value)} />
      </label>}
      <div className="med-form-row">
        <label>Report date <span className="med-help">(optional)</span>
          <input type="date" value={reportDate} max={localDateString()} onChange={(event) => setReportDate(event.target.value)} />
        </label>
        <label>Provider or laboratory <span className="med-help">(optional)</span>
          <input value={provider} maxLength={150} onChange={(event) => setProvider(event.target.value)} />
        </label>
      </div>
      <label>Tags <span className="med-help">(optional, separated by commas)</span>
        <input value={tags} onChange={(event) => setTags(event.target.value)} placeholder="annual check-up, fasting" />
      </label>
      {error && <p className="med-error" role="alert">{error}</p>}
      <div className="med-form-actions">
        <button type="button" className="cancel-button" onClick={onClose}>Cancel</button>
        <button type="submit" className="primary-button">
          Upload {files.filter((file) => !fileProblem(file)).length || ''} {files.length === 1 ? 'file' : 'files'}
        </button>
      </div>
    </form>
  </FormDialog>;
}

const EMPTY_ROW = { testName: '', value: '', unit: '', referenceRange: '', notes: '' };

export function ManualEntryDialog({ categories, familyMembers, defaultMemberId = '', onSave, onClose }) {
  const [memberId, setMemberId] = useState(defaultMemberId);
  const [title, setTitle] = useState('');
  const [reportDate, setReportDate] = useState(localDateString());
  const [provider, setProvider] = useState('');
  const [category, setCategory] = useState('');
  const [rows, setRows] = useState([{ ...EMPTY_ROW }]);
  const [attachment, setAttachment] = useState(null);
  const [error, setError] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  function updateRow(index, field, value) {
    setRows(rows.map((row, rowIndex) => (rowIndex === index ? { ...row, [field]: value } : row)));
  }

  async function submit(event) {
    event.preventDefault();
    const filled = rows.filter((row) => row.testName.trim() || row.value.trim());
    if (!filled.length) return setError('Add at least one test with its result.');
    const incomplete = filled.findIndex((row) => !row.testName.trim() || !row.value.trim());
    if (incomplete >= 0) return setError(`Reading ${incomplete + 1}: enter both the test name and the result.`);
    if (attachment && fileProblem(attachment)) return setError(fileProblem(attachment));
    setError('');
    setIsSaving(true);
    try {
      await onSave({
        title: title.trim() || `Manual entry${filled.length === 1 ? ` — ${filled[0].testName.trim()}` : ''}`,
        reportDate, provider: provider.trim(), category,
        familyMemberId: memberId ? Number(memberId) : null,
        readings: filled.map((row) => ({ ...row, testDate: reportDate })),
      }, attachment);
    } catch (saveError) {
      setError(saveError.message);
      setIsSaving(false);
    }
  }

  return <FormDialog title="Add readings by hand" description="For results you have on paper or from a home device. They are marked as entered by hand." onClose={onClose} isBusy={isSaving}>
    <form className="med-form" onSubmit={submit}>
      <div className="med-form-row">
        <PersonField value={memberId} onChange={setMemberId} familyMembers={familyMembers} />
        <label>Date of test
          <input type="date" value={reportDate} max={localDateString()} onChange={(event) => setReportDate(event.target.value)} />
        </label>
      </div>
      <fieldset className="med-reading-rows">
        <legend>Readings</legend>
        {rows.map((row, index) => <div className="med-reading-row" key={index} role="group" aria-label={`Reading ${index + 1}`}>
          <label>Test name<input value={row.testName} maxLength={150} placeholder="e.g. Hemoglobin"
            onChange={(event) => updateRow(index, 'testName', event.target.value)} /></label>
          <label>Result<input value={row.value} maxLength={60} placeholder="e.g. 13.5"
            onChange={(event) => updateRow(index, 'value', event.target.value)} /></label>
          <label>Unit<input value={row.unit} maxLength={40} placeholder="e.g. g/dL"
            onChange={(event) => updateRow(index, 'unit', event.target.value)} /></label>
          <label>Reference range <span className="med-help">(if shown)</span><input value={row.referenceRange} maxLength={80} placeholder="e.g. 13.0 - 17.0"
            onChange={(event) => updateRow(index, 'referenceRange', event.target.value)} /></label>
          <label className="med-reading-notes">Notes <span className="med-help">(optional)</span><input value={row.notes} maxLength={2000}
            onChange={(event) => updateRow(index, 'notes', event.target.value)} /></label>
          {rows.length > 1 && <button type="button" className="med-link-button" aria-label={`Remove reading ${index + 1}`}
            onClick={() => setRows(rows.filter((_, rowIndex) => rowIndex !== index))}>Remove</button>}
        </div>)}
        <button type="button" className="secondary-button med-add-row" onClick={() => setRows([...rows, { ...EMPTY_ROW }])}>+ Another reading</button>
      </fieldset>
      <details className="med-more">
        <summary>More details</summary>
        <label>Title <span className="med-help">(optional)</span>
          <input value={title} maxLength={255} onChange={(event) => setTitle(event.target.value)} /></label>
        <div className="med-form-row">
          <label>Laboratory or provider <span className="med-help">(optional)</span>
            <input value={provider} maxLength={150} onChange={(event) => setProvider(event.target.value)} /></label>
          <CategoryField value={category} onChange={setCategory} categories={categories} />
        </div>
        <label>Original report <span className="med-help">(optional PDF, JPG or PNG)</span>
          <input type="file" accept={ACCEPTED_FILE_TYPES} onChange={(event) => setAttachment(event.target.files[0] || null)} /></label>
      </details>
      {error && <p className="med-error" role="alert">{error}</p>}
      <div className="med-form-actions">
        <button type="button" className="cancel-button" onClick={onClose} disabled={isSaving}>Cancel</button>
        <button type="submit" className="primary-button" disabled={isSaving}>{isSaving ? 'Saving…' : 'Save readings'}</button>
      </div>
    </form>
  </FormDialog>;
}

export function ReportDetailsDialog({ report, categories, familyMembers, onSave, onClose }) {
  const [form, setForm] = useState({
    title: report.title,
    category: report.category || '',
    reportDate: report.reportDate || '',
    provider: report.provider || '',
    tags: (report.tags || []).join(', '),
    familyMemberId: report.familyMemberId ? String(report.familyMemberId) : '',
  });
  const [error, setError] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const set = (field) => (event) => setForm({ ...form, [field]: event.target.value });
  const categoryOptions = form.category && !categories.includes(form.category) ? [...categories, form.category] : categories;

  async function submit(event) {
    event.preventDefault();
    if (!form.title.trim()) return setError('Enter a title.');
    setIsSaving(true);
    try {
      await onSave({
        title: form.title.trim(), category: form.category || null, reportDate: form.reportDate || null,
        provider: form.provider.trim(), tags: splitTags(form.tags),
        familyMemberId: form.familyMemberId ? Number(form.familyMemberId) : null,
      });
    } catch (saveError) {
      setError(saveError.message);
      setIsSaving(false);
    }
  }

  return <FormDialog title="Edit report details" description="Changes the details shown in the app. The original file is not changed." onClose={onClose} isBusy={isSaving}>
    <form className="med-form" onSubmit={submit}>
      <label>Title<input value={form.title} maxLength={255} onChange={set('title')} /></label>
      <div className="med-form-row">
        <CategoryField value={form.category} onChange={(value) => setForm({ ...form, category: value })} categories={categoryOptions} optional={false} />
        <label>Report date<input type="date" value={form.reportDate} onChange={set('reportDate')} /></label>
      </div>
      <label>Provider or laboratory<input value={form.provider} maxLength={150} onChange={set('provider')} /></label>
      <label>Tags <span className="med-help">(separated by commas)</span><input value={form.tags} onChange={set('tags')} /></label>
      <PersonField value={form.familyMemberId} onChange={(value) => setForm({ ...form, familyMemberId: value })} familyMembers={familyMembers} />
      {error && <p className="med-error" role="alert">{error}</p>}
      <div className="med-form-actions">
        <button type="button" className="cancel-button" onClick={onClose} disabled={isSaving}>Cancel</button>
        <button type="submit" className="primary-button" disabled={isSaving}>Save details</button>
      </div>
    </form>
  </FormDialog>;
}

export function CategoriesDialog({ defaults, custom, onCreate, onRename, onDelete, onClose }) {
  const [name, setName] = useState('');
  const [editing, setEditing] = useState(null);
  const [error, setError] = useState('');

  async function run(action) {
    setError('');
    try {
      await action();
      return true;
    } catch (actionError) {
      setError(actionError.message);
      return false;
    }
  }

  return <FormDialog title="Report categories" description="The built-in categories are always available. Add your own to organize reports your way." onClose={onClose}>
    <div className="med-form">
      <ul className="med-category-list" aria-label="Built-in categories">
        {defaults.map((item) => <li key={item}><span>{item}</span><span className="med-help">Built in</span></li>)}
      </ul>
      {custom.length > 0 && <ul className="med-category-list" aria-label="Your categories">
        {custom.map((item) => <li key={item.id}>
          {editing?.id === item.id
            ? <form className="med-inline-form" onSubmit={async (event) => {
              event.preventDefault();
              if (await run(() => onRename(item.id, editing.name.trim()))) setEditing(null);
            }}>
              <input aria-label={`New name for ${item.name}`} value={editing.name} maxLength={60}
                onChange={(event) => setEditing({ ...editing, name: event.target.value })} />
              <button type="submit" className="secondary-button">Save</button>
              <button type="button" className="cancel-button" onClick={() => setEditing(null)}>Cancel</button>
            </form>
            : <>
              <span>{item.name}</span>
              <span>
                <button type="button" className="med-link-button" onClick={() => setEditing({ id: item.id, name: item.name })}>Rename</button>
                <button type="button" className="med-link-button med-danger-link" aria-label={`Delete ${item.name}`}
                  onClick={() => window.confirm(`Delete “${item.name}”? Reports in it stay, without a category.`) && run(() => onDelete(item.id))}>Delete</button>
              </span>
            </>}
        </li>)}
      </ul>}
      <form className="med-inline-form" onSubmit={async (event) => {
        event.preventDefault();
        if (await run(() => onCreate(name.trim()))) setName('');
      }}>
        <input aria-label="New category name" placeholder="New category, e.g. Dental" value={name} maxLength={60}
          onChange={(event) => setName(event.target.value)} />
        <button type="submit" className="primary-button" disabled={!name.trim()}>Add category</button>
      </form>
      {error && <p className="med-error" role="alert">{error}</p>}
    </div>
  </FormDialog>;
}

export function ConfirmDialog({ title, children, confirmLabel, danger = false, onConfirm, onClose }) {
  const [isBusy, setIsBusy] = useState(false);
  const [error, setError] = useState('');
  return <FormDialog title={title} onClose={onClose} isBusy={isBusy}>
    <div className="med-form">
      <div className="med-confirm-text">{children}</div>
      {error && <p className="med-error" role="alert">{error}</p>}
      <div className="med-form-actions">
        <button type="button" className="cancel-button" onClick={onClose} disabled={isBusy}>Cancel</button>
        <button type="button" className={`primary-button${danger ? ' med-danger-button' : ''}`} disabled={isBusy}
          onClick={async () => {
            setIsBusy(true);
            try {
              await onConfirm();
            } catch (confirmError) {
              setError(confirmError.message);
              setIsBusy(false);
            }
          }}>{confirmLabel}</button>
      </div>
    </div>
  </FormDialog>;
}
