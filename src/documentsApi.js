/**
 * Documents Vault API client
 * Handles all API communication for documents, folders, categories, and tags
 */

import { API_URL, apiJson, apiJsonMutation, apiFetch, readApiResponse } from './api';

const DOCUMENTS_API = `${API_URL}/api/documents`;
const FOLDERS_API = `${API_URL}/api/document-folders`;
const CATEGORIES_API = `${API_URL}/api/document-categories`;
const TAGS_API = `${API_URL}/api/document-tags`;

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

export async function createDocument(data) {
  const formData = new FormData();
  Object.entries(data).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') {
      formData.append(key, value);
    }
  });

  const response = await apiFetch(DOCUMENTS_API, {
    method: 'POST',
    body: formData,
  });

  return readApiResponse(response);
}

export async function updateDocument(documentId, data) {
  return apiJsonMutation(`${DOCUMENTS_API}/${documentId}`, 'PUT', data);
}

export async function deleteDocument(documentId) {
  return apiJsonMutation(`${DOCUMENTS_API}/${documentId}`, 'DELETE', {});
}

export async function toggleStarDocument(documentId) {
  return apiJsonMutation(`${DOCUMENTS_API}/${documentId}/star`, 'POST', {});
}

export async function uploadDocument(documentId, file) {
  const formData = new FormData();
  formData.append('file', file);
  
  const response = await apiFetch(`${DOCUMENTS_API}/${documentId}/upload`, {
    method: 'POST',
    body: formData,
  });
  
  return readApiResponse(response);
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

// --- Tag Operations ---

export async function fetchTags() {
  return apiJson(TAGS_API);
}

export async function createTag(data) {
  return apiJsonMutation(TAGS_API, 'POST', data);
}
