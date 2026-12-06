// A place to choose files or drop them, with the chosen files listed below.
// Files that cannot be added stay in the list with the reason shown, so the
// person sees what was skipped; the caller uploads only the usable ones.
import { useState } from 'react';
import { formatFileSize } from './uploads';

export default function FileDropzone({
  files,
  onChange,
  accept,
  multiple = true,
  maxFiles = 20,
  fileProblem = () => null,
  title,
  hint,
  inputLabel = 'Files',
  listLabel = 'Files to upload',
  disabled = false,
}) {
  const [isDragging, setIsDragging] = useState(false);

  function addFiles(list) {
    const chosen = [...list];
    if (!chosen.length) return;
    if (!multiple) {
      onChange([chosen[0]]);
      return;
    }
    const next = [...files];
    for (const file of chosen) {
      if (!next.some((item) => item.name === file.name && item.size === file.size)) next.push(file);
    }
    onChange(next.slice(0, maxFiles));
  }

  return <div className="file-dropzone-group">
    <label className={`file-dropzone${isDragging ? ' file-dropzone-active' : ''}${disabled ? ' file-dropzone-disabled' : ''}`}
      onDragOver={(event) => { event.preventDefault(); if (!disabled) setIsDragging(true); }}
      onDragLeave={() => setIsDragging(false)}
      onDrop={(event) => { event.preventDefault(); setIsDragging(false); if (!disabled) addFiles(event.dataTransfer.files); }}>
      <span className="file-dropzone-icon" aria-hidden="true">⇪</span>
      <strong>{title || (multiple ? 'Choose files or drop them here' : 'Choose a file or drop it here')}</strong>
      {hint && <span className="file-dropzone-hint">{hint}</span>}
      <input type="file" multiple={multiple} accept={accept} aria-label={inputLabel} disabled={disabled}
        onChange={(event) => { addFiles(event.target.files); event.target.value = ''; }} />
    </label>
    {files.length > 0 && <ul className="file-dropzone-list" aria-label={listLabel}>
      {files.map((file) => {
        const problem = fileProblem(file);
        return <li key={`${file.name}-${file.size}`} className={problem ? 'file-dropzone-problem' : ''}>
          <span className="file-dropzone-name">{file.name}</span>
          <span className="file-dropzone-hint">{problem || formatFileSize(file.size)}</span>
          <button type="button" className="file-dropzone-remove" aria-label={`Remove ${file.name}`} disabled={disabled}
            onClick={() => onChange(files.filter((item) => item !== file))}>Remove</button>
        </li>;
      })}
    </ul>}
  </div>;
}
