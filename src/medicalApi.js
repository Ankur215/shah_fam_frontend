// API calls for the Medical reports section. Files are fetched with the
// signed-in session and shown from in-memory blob URLs, so no report is ever
// reachable through a public or guessable link.
import { API_URL, apiFetch, apiJson } from './api';

const BASE = `${API_URL}/api/medical`;

function profileQuery(profile) {
  if (!profile) return '';
  const params = new URLSearchParams({ owner: String(profile.ownerUserId), member: profile.familyMemberId ? String(profile.familyMemberId) : 'self' });
  return params.toString();
}

export const medicalApi = {
  profiles: () => apiJson(`${BASE}/profiles`),
  familyMembers: () => apiJson(`${BASE}/family-members`),
  sharePeople: () => apiJson(`${BASE}/share-people`),
  categories: () => apiJson(`${BASE}/categories`),
  createCategory: (name) => apiJson(`${BASE}/categories`, { method: 'POST', body: JSON.stringify({ name }) }),
  renameCategory: (id, name) => apiJson(`${BASE}/categories/${id}`, { method: 'PUT', body: JSON.stringify({ name }) }),
  deleteCategory: (id) => apiJson(`${BASE}/categories/${id}`, { method: 'DELETE' }),
  reports: (profile, trash = false) => apiJson(`${BASE}/reports?${profileQuery(profile)}${trash ? '&trash=true' : ''}`),
  report: (id) => apiJson(`${BASE}/reports/${id}`),
  readings: (profile) => apiJson(`${BASE}/readings?${profileQuery(profile)}`),
  events: (profile) => apiJson(`${BASE}/events?${profileQuery(profile)}`),
  createEvent: (event) => apiJson(`${BASE}/events`, { method: 'POST', body: JSON.stringify(event) }),
  updateEvent: (id, event) => apiJson(`${BASE}/events/${id}`, { method: 'PUT', body: JSON.stringify(event) }),
  deleteEvent: (id) => apiJson(`${BASE}/events/${id}`, { method: 'DELETE' }),
  updateReport: (id, changes) => apiJson(`${BASE}/reports/${id}`, { method: 'PUT', body: JSON.stringify(changes) }),
  processReport: (id, replace = false) => apiJson(`${BASE}/reports/${id}/process${replace ? '?replace=1' : ''}`, { method: 'POST' }),
  createManual: (payload) => apiJson(`${BASE}/reports/manual`, { method: 'POST', body: JSON.stringify(payload) }),
  trashReport: (id) => apiJson(`${BASE}/reports/${id}`, { method: 'DELETE' }),
  restoreReport: (id) => apiJson(`${BASE}/reports/${id}/restore`, { method: 'POST' }),
  deleteForever: (id) => apiJson(`${BASE}/reports/${id}/permanent`, { method: 'DELETE' }),
  addReading: (reportId, reading) => apiJson(`${BASE}/reports/${reportId}/readings`, { method: 'POST', body: JSON.stringify(reading) }),
  updateReading: (id, changes) => apiJson(`${BASE}/readings/${id}`, { method: 'PUT', body: JSON.stringify(changes) }),
  deleteReading: (id) => apiJson(`${BASE}/readings/${id}`, { method: 'DELETE' }),
  shares: () => apiJson(`${BASE}/shares`),
  createShare: (payload) => apiJson(`${BASE}/shares`, { method: 'POST', body: JSON.stringify(payload) }),
  updateShare: (id, allowDownload) => apiJson(`${BASE}/shares/${id}`, { method: 'PUT', body: JSON.stringify({ allowDownload }) }),
  deleteShare: (id) => apiJson(`${BASE}/shares/${id}`, { method: 'DELETE' }),
  stopSharingWith: (userId) => apiJson(`${BASE}/shares?userId=${encodeURIComponent(userId)}`, { method: 'DELETE' }),
};

// Fetches a stored file as a blob. The caller revokes the object URL.
export async function fetchDocument(documentId, download = false) {
  const response = await apiFetch(`${BASE}/documents/${documentId}${download ? '?download=1' : ''}`);
  if (!response.ok) {
    let message = 'Could not open the file.';
    try { message = (await response.json()).error || message; } catch { /* keep the default */ }
    throw new Error(message);
  }
  return response.blob();
}

export async function downloadDocument(document) {
  const blob = await fetchDocument(document.id, true);
  const url = URL.createObjectURL(blob);
  const link = window.document.createElement('a');
  link.href = url;
  link.download = document.filename || 'report';
  window.document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// Uploads one file with progress (fetch cannot report upload progress).
// `fields` are report details; `onProgress` gets 0–100. `path` defaults to a
// new report; pass `/reports/<id>/document` to replace a report's file.
export function uploadFile(file, fields = {}, onProgress = () => {}, path = '/reports') {
  return new Promise((resolve, reject) => {
    const form = new FormData();
    form.append('file', file);
    Object.entries(fields).forEach(([key, value]) => {
      if (value !== undefined && value !== null && value !== '') form.append(key, value);
    });
    const request = new XMLHttpRequest();
    request.open('POST', `${BASE}${path}`);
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
    request.send(form);
  });
}
