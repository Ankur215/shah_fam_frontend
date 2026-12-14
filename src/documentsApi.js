/**
 * Documents Vault API client
 * Handles all API communication for documents, folders, categories, and tags
 */

import { API_URL, apiJson, apiJsonMutation, apiFetch, readApiResponse } from './api';
import { uploadWithProgress } from './uploads';

const DOCUMENTS_API = `${API_URL}/api/documents`;
const FOLDERS_API = `${API_URL}/api/document-folders`;
const CATEGORIES_API = `${API_URL}/api/document-categories`;

// --- Document Operations ---

export async function fetchDocuments(filters = {}) {
  const params = new URLSearchParams();
  if (filters.page) params.append('page', filters.page);
  if (filters.perPage) params.append('per_page', filters.perPage);
  if (filters.category) params.append('category', filters.category);
  if (filters.folderId) params.append('folder_id', filters.folderId);
  if (filters.starred !== undefined) params.append('starred', filters.starred);
  if (filters.expired !== undefined) params.append('expired', filters.expired);
  if (filters.search) params.append('search', filters.search);
  
  const url = params.toString() ? `${DOCUMENTS_API}?${params}` : DOCUMENTS_API;
  return apiJson(url);
}

export async function getDocument(documentId) {
  return apiJson(`${DOCUMENTS_API}/${documentId}`);
}

// Creates a document from a file, reporting upload progress 0–100.
export function createDocument(data, onProgress = () => {}, options = {}) {
  return uploadWithProgress(DOCUMENTS_API, data, onProgress, options);
}

// Replaces a document's file; the earlier file is kept as a previous version.
export function replaceDocumentFile(documentId, file, onProgress = () => {}, options = {}) {
  return uploadWithProgress(`${DOCUMENTS_API}/${documentId}/file`, { file }, onProgress, options);
}

export async function updateDocument(documentId, data) {
  return apiJsonMutation(`${DOCUMENTS_API}/${documentId}`, 'PUT', data);
}

export async function deleteDocument(documentId) {
  return apiJsonMutation(`${DOCUMENTS_API}/${documentId}`, 'DELETE', {});
}

// Brings back a document its owner just deleted (the Undo after a delete).
export async function restoreDocument(documentId) {
  return apiJsonMutation(`${DOCUMENTS_API}/${documentId}/restore`, 'POST', {});
}

export async function toggleStarDocument(documentId) {
  return apiJsonMutation(`${DOCUMENTS_API}/${documentId}/star`, 'POST', {});
}

export async function downloadDocument(documentId) {
  const response = await apiFetch(`${DOCUMENTS_API}/${documentId}/download`, {
    method: 'GET',
  });
  
  if (!response.ok) {
    await readApiResponse(response);
  }
  
  return response.blob();
}

// --- Folder Operations ---

export async function fetchFolders() {
  return apiJson(FOLDERS_API);
}

export async function createFolder(data) {
  return apiJsonMutation(FOLDERS_API, 'POST', data);
}

export async function updateFolder(folderId, data) {
  return apiJsonMutation(`${FOLDERS_API}/${folderId}`, 'PUT', data);
}

// Its documents and subfolders move up into its parent folder.
export async function deleteFolder(folderId) {
  return apiJsonMutation(`${FOLDERS_API}/${folderId}`, 'DELETE', {});
}

// --- Category Operations ---

export async function fetchCategories() {
  return apiJson(CATEGORIES_API);
}

export async function createCategory(data) {
  return apiJsonMutation(CATEGORIES_API, 'POST', data);
}
