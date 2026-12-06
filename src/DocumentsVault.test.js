import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import DocumentsVault from './DocumentsVault';
import * as api from './documentsApi';

jest.mock('./documentsApi');
jest.mock('./Sharing', () => ({ __esModule: true, default: ({ module, item, title, onClose }) => (
  <div role="dialog" aria-label={title}>{module}:{item.id}<button type="button" onClick={onClose}>Close sharing</button></div>
) }));

const existingDocument = {
  id: 1, name: 'Passport', category: 'Personal', folderId: null,
  mimeType: 'application/pdf', documentType: 'pdf', createdAt: '2026-01-01T10:00:00Z',
};

beforeEach(() => {
  jest.resetAllMocks();
  api.fetchDocuments.mockResolvedValue({ documents: [existingDocument], pagination: { pages: 1 } });
  api.fetchFolders.mockResolvedValue({ folders: [] });
  api.createFolder.mockResolvedValue({ id: 2, name: 'Personal', parentFolderId: null });
  api.updateDocument.mockResolvedValue({ id: 1, folderId: 2 });
  api.createDocument.mockResolvedValue({
    ...existingDocument, id: 3, name: 'New file', folderId: 2,
  });
  api.downloadDocument.mockResolvedValue(new Blob(['%PDF-'], { type: 'application/pdf' }));
  global.URL.createObjectURL = jest.fn(() => 'blob:document');
  global.URL.revokeObjectURL = jest.fn();
});

test('create a folder, move a document, and upload directly into that folder', async () => {
  render(<DocumentsVault />);
  fireEvent.click(await screen.findByRole('button', { name: 'Documents' }));
  fireEvent.click(screen.getByRole('button', { name: 'New folder' }));
  fireEvent.change(screen.getByLabelText('New folder name'), { target: { value: 'Personal' } });
  fireEvent.click(screen.getByRole('button', { name: 'Create folder' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  fireEvent.click(screen.getByRole('button', { name: 'Documents' }));
  expect(await screen.findByRole('button', { name: 'Personal' })).toBeVisible();
  expect(api.createFolder).toHaveBeenCalledWith({ name: 'Personal', parentFolderId: null });

  fireEvent.click(screen.getByRole('button', { name: 'Documents' }));
  fireEvent.change(screen.getByLabelText('Move Passport to folder'), { target: { value: '2' } });
  await waitFor(() => expect(api.updateDocument).toHaveBeenCalledWith(1, { folder_id: 2 }));

  fireEvent.click(screen.getByRole('button', { name: 'Documents' }));
  fireEvent.click(screen.getByRole('button', { name: 'Personal' }));
  expect(screen.getByRole('button', { name: 'Passport' })).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Upload Document' }));
  expect(screen.getByLabelText('Folder')).toHaveValue('2');
  fireEvent.change(screen.getByLabelText('Document Name *'), { target: { value: 'New file' } });
  const file = new File(['%PDF-'], 'new.pdf', { type: 'application/pdf' });
  fireEvent.change(screen.getByLabelText('Choose files'), { target: { files: [file] } });
  fireEvent.click(screen.getByRole('button', { name: 'Upload', exact: true }));
  await waitFor(() => expect(api.createDocument).toHaveBeenCalledWith(expect.objectContaining({
    name: 'New file', file, folder_id: 2,
  }), expect.any(Function), { signal: expect.any(AbortSignal) }));
  expect(await screen.findByRole('button', { name: 'New file' })).toBeVisible();
});

test('upload suggests a name from the file and refuses unsupported files before sending', async () => {
  render(<DocumentsVault />);
  fireEvent.click(await screen.findByRole('button', { name: 'Upload Document' }));
  const exe = new File(['MZ'], 'setup.exe', { type: 'application/octet-stream' });
  fireEvent.change(screen.getByLabelText('Choose files'), { target: { files: [exe] } });
  expect(screen.getByText(/Only PDF, JPG, PNG, HEIC, Word and Excel files/)).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Upload', exact: true }));
  expect(await screen.findByRole('alert')).toHaveTextContent(/Only PDF/);
  expect(api.createDocument).not.toHaveBeenCalled();

  fireEvent.click(screen.getByRole('button', { name: 'Remove setup.exe' }));
  const pdf = new File(['%PDF-'], 'car_insurance-2026.pdf', { type: 'application/pdf' });
  fireEvent.change(screen.getByLabelText('Choose files'), { target: { files: [pdf] } });
  expect(screen.getByLabelText('Document Name *')).toHaveValue('car insurance 2026');
  expect(screen.queryByRole('alert')).toBeNull();
});

test('several files upload one by one, named from their files, and failures stay to retry', async () => {
  let nextId = 10;
  api.createDocument.mockImplementation(async (data) => {
    if (data.file.name === 'broken.pdf') throw new Error('Unsupported file or file contents.');
    nextId += 1;
    return { ...existingDocument, id: nextId, name: data.name };
  });
  render(<DocumentsVault />);
  fireEvent.click(await screen.findByRole('button', { name: 'Upload Document' }));
  const files = ['bank_statement.pdf', 'broken.pdf', 'lease-2026.pdf']
    .map((name) => new File(['%PDF-'], name, { type: 'application/pdf' }));
  fireEvent.change(screen.getByLabelText('Choose files'), { target: { files } });
  expect(screen.queryByLabelText('Document Name *')).toBeNull();
  fireEvent.change(screen.getByLabelText('Description'), { target: { value: 'From the bank' } });
  fireEvent.click(screen.getByRole('button', { name: /Upload 3 files/ }));

  expect(await screen.findByRole('alert')).toHaveTextContent('2 uploaded; 1 could not be uploaded');
  expect(api.createDocument.mock.calls.map(([data]) => [data.name, data.description])).toEqual([
    ['bank statement', 'From the bank'], ['broken', 'From the bank'], ['lease 2026', 'From the bank'],
  ]);
  const list = within(screen.getByRole('list', { name: 'Files to upload' }));
  expect(list.getAllByRole('listitem')).toHaveLength(1);
  expect(list.getByText('Unsupported file or file contents.')).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  fireEvent.click(screen.getByRole('button', { name: 'Documents' }));
  expect(await screen.findByRole('button', { name: 'lease 2026' })).toBeVisible();
});

test('the file of a document can be replaced from its preview', async () => {
  api.replaceDocumentFile.mockResolvedValue({ id: 1, version: 2, fileSize: 9, mimeType: 'application/pdf', documentType: 'pdf' });
  render(<DocumentsVault />);
  fireEvent.click(await screen.findByRole('button', { name: 'Documents' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Passport' }));
  const dialog = within(screen.getByRole('dialog', { name: 'Preview Passport' }));
  fireEvent.click(dialog.getByRole('button', { name: 'Replace file' }));
  const renewed = new File(['%PDF-new'], 'renewed.pdf', { type: 'application/pdf' });
  fireEvent.change(dialog.getByLabelText('New file'), { target: { files: [renewed] } });
  fireEvent.click(dialog.getByRole('button', { name: 'Replace file' }));
  await waitFor(() => expect(api.replaceDocumentFile).toHaveBeenCalledWith(1, renewed, expect.any(Function), { signal: expect.any(AbortSignal) }));
  expect(await dialog.findByText('Version 2')).toBeVisible();
  await waitFor(() => expect(api.downloadDocument).toHaveBeenCalledTimes(2));
});

test('people with view access cannot replace a shared document file', async () => {
  api.fetchDocuments.mockResolvedValue({ documents: [{ ...existingDocument, isOwner: false, access: 'view', ownerName: 'Asha' }], pagination: { pages: 1 } });
  render(<DocumentsVault />);
  fireEvent.click(await screen.findByRole('button', { name: 'Documents' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Passport' }));
  expect(within(screen.getByRole('dialog', { name: 'Preview Passport' })).queryByRole('button', { name: 'Replace file' })).toBeNull();
});

test('an upload can be cancelled, keeping the files that did not go up', async () => {
  api.createDocument.mockImplementation((data, onProgress, { signal }) => new Promise((resolve, reject) => {
    signal.addEventListener('abort', () => reject(Object.assign(new Error('Upload cancelled.'), { cancelled: true })));
  }));
  render(<DocumentsVault />);
  fireEvent.click(await screen.findByRole('button', { name: 'Upload Document' }));
  const files = ['one.pdf', 'two.pdf'].map((name) => new File(['%PDF-'], name, { type: 'application/pdf' }));
  fireEvent.change(screen.getByLabelText('Choose files'), { target: { files } });
  fireEvent.click(screen.getByRole('button', { name: 'Upload 2 files' }));
  expect(await screen.findByText(/Uploading 1 of 2: one.pdf/)).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Cancel upload' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Upload cancelled; 2 not uploaded.');
  expect(api.createDocument).toHaveBeenCalledTimes(1);
  expect(within(screen.getByRole('list', { name: 'Files to upload' })).getAllByRole('listitem')).toHaveLength(2);
});

test('a duplicate upload offers to open the document that already has the file', async () => {
  api.createDocument.mockRejectedValue(Object.assign(new Error('This file is already in Documents as “Passport”.'), {
    status: 409, data: { existingDocumentId: 1, existingName: 'Passport' },
  }));
  render(<DocumentsVault />);
  fireEvent.click(await screen.findByRole('button', { name: 'Upload Document' }));
  const copy = new File(['%PDF-'], 'passport-copy.pdf', { type: 'application/pdf' });
  fireEvent.change(screen.getByLabelText('Choose files'), { target: { files: [copy] } });
  fireEvent.click(screen.getByRole('button', { name: 'Upload', exact: true }));
  expect(await screen.findByRole('alert')).toHaveTextContent('already in Documents as “Passport”');
  fireEvent.click(screen.getByRole('button', { name: 'Open “Passport”' }));
  expect(await screen.findByRole('dialog', { name: 'Preview Passport' })).toBeVisible();
  expect(screen.queryByRole('dialog', { name: 'Upload Documents' })).toBeNull();
});

test('preview loads through the authenticated API and offers download', async () => {
  render(<DocumentsVault />);
  fireEvent.click(await screen.findByRole('button', { name: 'Documents' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Passport' }));
  const dialog = screen.getByRole('dialog', { name: 'Preview Passport' });
  expect(await within(dialog).findByTitle('Preview Passport')).toHaveAttribute('src', 'blob:document');
  expect(within(dialog).getByRole('link', { name: 'Download' })).toHaveAttribute('download', 'Passport.pdf');
  fireEvent.click(within(dialog).getByRole('button', { name: 'Close' }));
  expect(global.URL.revokeObjectURL).toHaveBeenCalledWith('blob:document');
});

test('shows move errors without changing the selected folder', async () => {
  api.fetchFolders.mockResolvedValue({ folders: [{ id: 2, name: 'Personal', parentFolderId: null }] });
  api.updateDocument.mockRejectedValue(new Error('Folder not found.'));
  render(<DocumentsVault />);
  fireEvent.click(await screen.findByRole('button', { name: 'Documents' }));
  fireEvent.change(await screen.findByLabelText('Move Passport to folder'), { target: { value: '2' } });
  expect(await screen.findByRole('alert')).toHaveTextContent('Folder not found.');
  expect(screen.getByLabelText('Move Passport to folder')).toHaveValue('');
});

test('section navigation and folder breadcrumbs show the current location', async () => {
  api.fetchFolders.mockResolvedValue({ folders: [
    { id: 2, name: 'Personal', parentFolderId: null },
    { id: 3, name: 'Passports', parentFolderId: 2 },
  ] });
  render(<DocumentsVault />);
  const tabs = screen.getByRole('navigation', { name: 'Documents sections' });
  expect(within(tabs).getByRole('button', { name: 'Overview' })).toHaveAttribute('aria-pressed', 'true');
  fireEvent.click(within(tabs).getByRole('button', { name: 'Documents' }));
  expect(within(tabs).getByRole('button', { name: 'Documents' })).toHaveAttribute('aria-pressed', 'true');
  fireEvent.click(await screen.findByRole('button', { name: 'Personal' }));
  fireEvent.click(screen.getByRole('button', { name: 'Passports' }));
  const breadcrumbs = screen.getByRole('navigation', { name: 'Folder path' });
  expect(within(breadcrumbs).getByText('Passports')).toHaveAttribute('aria-current', 'page');
  fireEvent.click(within(breadcrumbs).getByRole('button', { name: 'Personal' }));
  expect(within(breadcrumbs).getByText('Personal')).toHaveAttribute('aria-current', 'page');
});

test('the search bar filters folders and the page has a single hidden heading', async () => {
  api.fetchFolders.mockResolvedValue({ folders: [
    { id: 2, name: 'Personal', parentFolderId: null },
    { id: 3, name: 'Medical', parentFolderId: null },
  ] });
  render(<DocumentsVault />);
  fireEvent.click(await screen.findByRole('button', { name: 'Documents' }));
  fireEvent.change(screen.getByLabelText('Search documents and folders'), { target: { value: 'med' } });
  expect(screen.getByRole('button', { name: 'Medical' })).toBeVisible();
  expect(screen.queryByRole('button', { name: 'Personal' })).toBeNull();
  expect(screen.getByRole('heading', { level: 1, name: 'Documents Vault' })).toHaveClass('visually-hidden');
});

test('a search request from Search everything opens the library filtered to it', async () => {
  api.fetchDocuments.mockResolvedValue({ documents: [
    existingDocument, { ...existingDocument, id: 5, name: 'Lease' },
  ], pagination: { pages: 1 } });
  render(<DocumentsVault searchRequest={{ section: 'documents', query: 'Lease', at: 1 }} />);
  expect(await screen.findByRole('button', { name: 'Lease' })).toBeVisible();
  expect(screen.queryByText('Category')).toBeNull();
  expect(screen.queryByRole('button', { name: 'Passport' })).toBeNull();
  expect(screen.getByLabelText('Search documents and folders')).toHaveValue('Lease');
});

test('the Starred card opens the library with only starred documents', async () => {
  api.fetchDocuments.mockResolvedValue({ documents: [
    { ...existingDocument, isStarred: true }, { ...existingDocument, id: 5, name: 'Lease' },
  ], pagination: { pages: 1 } });
  render(<DocumentsVault />);
  expect(screen.queryByText('Total Documents')).toBeNull();
  expect(screen.queryByText('Expiring Soon')).toBeNull();
  fireEvent.click(await screen.findByText('Starred'));
  expect(screen.getByRole('button', { name: 'Passport' })).toBeVisible();
  expect(screen.queryByRole('button', { name: 'Lease' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: /Starred files/ }));
  expect(screen.getByRole('button', { name: 'Lease' })).toBeVisible();
});

test('a folder can be starred and unstarred', async () => {
  api.fetchFolders.mockResolvedValue({ folders: [{ id: 2, name: 'Personal', parentFolderId: null, isFavorite: false }] });
  api.updateFolder.mockResolvedValue({ id: 2, isFavorite: true });
  render(<DocumentsVault />);
  fireEvent.click(await screen.findByRole('button', { name: 'Documents' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Star folder Personal' }));
  await waitFor(() => expect(api.updateFolder).toHaveBeenCalledWith(2, { isFavorite: true }));
  expect(await screen.findByRole('button', { name: 'Unstar folder Personal' })).toBeVisible();
});

test('owned documents and folders can be shared, shared-with-me items are read-only in the UI', async () => {
  api.fetchDocuments.mockResolvedValue({ documents: [
    existingDocument,
    { ...existingDocument, id: 5, name: 'Lease', isOwner: false, ownerName: 'Asha', access: 'view' },
  ], pagination: { pages: 1 } });
  api.fetchFolders.mockResolvedValue({ folders: [{ id: 2, name: 'Home', parentFolderId: null }] });
  render(<DocumentsVault />);
  fireEvent.click(await screen.findByRole('button', { name: 'Documents' }));
  expect(await screen.findByText(/Shared by Asha/)).toBeVisible();
  expect(screen.queryByRole('button', { name: 'Share Lease' })).toBeNull();
  expect(screen.queryByLabelText('Move Lease to folder')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Share Passport' }));
  expect(await screen.findByRole('dialog', { name: 'Share Passport' })).toHaveTextContent('document:1');
  fireEvent.click(screen.getByRole('button', { name: 'Close sharing' }));
  fireEvent.click(screen.getByRole('button', { name: 'Documents' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Share folder Home' }));
  expect(await screen.findByRole('dialog', { name: 'Share Home' })).toHaveTextContent('document_folder:2');
});
