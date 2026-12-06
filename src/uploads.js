// File upload helpers shared by Documents, Medical and Travel.
import { API_URL } from './api';

// Posts a file (and any other fields) as a form, reporting progress 0–100.
// fetch cannot report upload progress, so this uses XMLHttpRequest. Empty
// fields are left out. A failed upload rejects with an Error that carries the
// HTTP `status` and the parsed response `data`. Pass an AbortSignal as
// `signal` to let the person cancel; a cancelled upload rejects with an error
// for which isCancelled() is true.
export function uploadWithProgress(url, fields = {}, onProgress = () => {}, { signal } = {}) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(cancelledError());
      return;
    }
    const form = new FormData();
    Object.entries(fields).forEach(([key, value]) => {
      if (value !== undefined && value !== null && value !== '') form.append(key, value);
    });
    const request = new XMLHttpRequest();
    request.open('POST', url);
    if (API_URL) request.withCredentials = true;
    request.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress(Math.round((event.loaded / event.total) * 100));
    };
    request.onload = () => {
      let data = null;
      try { data = JSON.parse(request.responseText); } catch { data = null; }
      if (request.status === 401) window.dispatchEvent(new Event('shah-family-session-expired'));
      if (request.status >= 200 && request.status < 300 && data) {
        resolve(data);
      } else {
        const error = new Error(data?.error || `Upload failed (HTTP ${request.status}).`);
        error.status = request.status;
        error.data = data;
        reject(error);
      }
    };
    request.onerror = () => reject(new Error('The upload was interrupted. Check your connection and try again.'));
    request.onabort = () => reject(cancelledError());
    const abort = () => request.abort();
    signal?.addEventListener('abort', abort, { once: true });
    request.onloadend = () => signal?.removeEventListener('abort', abort);
    request.send(form);
  });
}

function cancelledError() {
  const error = new Error('Upload cancelled.');
  error.cancelled = true;
  return error;
}

export function isCancelled(error) {
  return Boolean(error?.cancelled);
}

export function formatFileSize(bytes) {
  if (!bytes && bytes !== 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

// Builds a check for one kind of upload. The returned function gives a short
// reason a file cannot be added, or null when it is fine.
//   extensions: ['pdf', 'jpg'] (lowercase, no dot); omit to allow any name
//   imagesOnly: accept any image/* file instead of checking extensions
//   typeText:   how the allowed types are described, e.g. 'PDF, JPG and PNG'
export function fileRules({ extensions, imagesOnly = false, maxBytes, typeText }) {
  const pattern = extensions ? new RegExp(`\\.(${extensions.join('|')})$`, 'i') : null;
  return function fileProblem(file) {
    if (imagesOnly && !(file.type || '').startsWith('image/')) return 'Only photos can be added.';
    if (pattern && !pattern.test(file.name)) return `Only ${typeText} files can be added.`;
    if (file.size === 0) return 'The file is empty.';
    if (maxBytes && file.size > maxBytes) return `Files can be up to ${formatFileSize(maxBytes).replace('.0 ', ' ')}.`;
    return null;
  };
}

// Turns "scan_passport-2024.pdf" into "scan passport 2024", for a default name.
export function nameFromFile(filename) {
  return filename.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
}
