import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import DocumentsVault from './DocumentsVault';
import * as api from './documentsApi';
import { swipe } from './swipeTestHelpers';
import { answerConfirmation } from './confirmTestHelpers';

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
  expect(await screen.findByRole('button', { name: 'Passport' })).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'New folder' }));
  fireEvent.change(screen.getByLabelText('Folder name'), { target: { value: 'Personal' } });
  fireEvent.click(screen.getByRole('button', { name: 'Create folder' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(await screen.findByRole('button', { name: 'Personal' })).toBeVisible();
  expect(api.createFolder).toHaveBeenCalledWith({ name: 'Personal', parentFolderId: null });

  // Moving happens in a small dialog, not a dropdown on every row.
  fireEvent.click(screen.getByRole('button', { name: 'Move Passport' }));
  const move = within(screen.getByRole('dialog', { name: 'Move “Passport”' }));
  fireEvent.change(move.getByLabelText('Move Passport to folder'), { target: { value: '2' } });
  fireEvent.click(move.getByRole('button', { name: 'Move' }));
  await waitFor(() => expect(api.updateDocument).toHaveBeenCalledWith(1, { folder_id: 2 }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  // It now shows only inside its folder, not also on the main list.
  expect(screen.queryByRole('button', { name: 'Passport' })).toBeNull();
  expect(screen.getByRole('button', { name: 'Personal' })).toHaveTextContent('1 file');

  fireEvent.click(screen.getByRole('button', { name: 'Personal' }));
  expect(screen.getByRole('button', { name: 'Passport' })).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Upload documents' }));
  expect(screen.getByLabelText('Folder')).toHaveValue('2');
  fireEvent.change(screen.getByLabelText('Document name'), { target: { value: 'New file' } });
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
  fireEvent.click(await screen.findByRole('button', { name: 'Upload documents' }));
  const exe = new File(['MZ'], 'setup.exe', { type: 'application/octet-stream' });
  fireEvent.change(screen.getByLabelText('Choose files'), { target: { files: [exe] } });
  expect(screen.getByText(/Only PDF, JPG, PNG, HEIC, Word and Excel files/)).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Upload', exact: true }));
  expect(await screen.findByRole('alert')).toHaveTextContent(/Only PDF/);
  expect(api.createDocument).not.toHaveBeenCalled();

  fireEvent.click(screen.getByRole('button', { name: 'Remove setup.exe' }));
  const pdf = new File(['%PDF-'], 'car_insurance-2026.pdf', { type: 'application/pdf' });
  fireEvent.change(screen.getByLabelText('Choose files'), { target: { files: [pdf] } });
  expect(screen.getByLabelText('Document name')).toHaveValue('car insurance 2026');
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
  fireEvent.click(await screen.findByRole('button', { name: 'Upload documents' }));
  const files = ['bank_statement.pdf', 'broken.pdf', 'lease-2026.pdf']
    .map((name) => new File(['%PDF-'], name, { type: 'application/pdf' }));
  fireEvent.change(screen.getByLabelText('Choose files'), { target: { files } });
  expect(screen.queryByLabelText('Document name')).toBeNull();
  fireEvent.change(screen.getByLabelText('Notes (optional)'), { target: { value: 'From the bank' } });
  fireEvent.click(screen.getByRole('button', { name: /Upload 3 files/ }));

  expect(await screen.findByRole('alert')).toHaveTextContent('2 uploaded; 1 could not be uploaded');
  expect(api.createDocument.mock.calls.map(([data]) => [data.name, data.description])).toEqual([
    ['bank statement', 'From the bank'], ['broken', 'From the bank'], ['lease 2026', 'From the bank'],
  ]);
  const list = within(screen.getByRole('list', { name: 'Files to upload' }));
  expect(list.getAllByRole('listitem')).toHaveLength(1);
  expect(list.getByText('Unsupported file or file contents.')).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  expect(await screen.findByRole('button', { name: 'lease 2026' })).toBeVisible();
});

test('the file of a document can be replaced from its preview', async () => {
  api.replaceDocumentFile.mockResolvedValue({ id: 1, version: 2, fileSize: 9, mimeType: 'application/pdf', documentType: 'pdf' });
  render(<DocumentsVault />);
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
  fireEvent.click(await screen.findByRole('button', { name: 'Passport' }));
  expect(within(screen.getByRole('dialog', { name: 'Preview Passport' })).queryByRole('button', { name: 'Replace file' })).toBeNull();
});

test('an upload can be cancelled, keeping the files that did not go up', async () => {
  api.createDocument.mockImplementation((data, onProgress, { signal }) => new Promise((resolve, reject) => {
    signal.addEventListener('abort', () => reject(Object.assign(new Error('Upload cancelled.'), { cancelled: true })));
  }));
  render(<DocumentsVault />);
  fireEvent.click(await screen.findByRole('button', { name: 'Upload documents' }));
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
  fireEvent.click(await screen.findByRole('button', { name: 'Upload documents' }));
  const copy = new File(['%PDF-'], 'passport-copy.pdf', { type: 'application/pdf' });
  fireEvent.change(screen.getByLabelText('Choose files'), { target: { files: [copy] } });
  fireEvent.click(screen.getByRole('button', { name: 'Upload', exact: true }));
  expect(await screen.findByRole('alert')).toHaveTextContent('already in Documents as “Passport”');
  fireEvent.click(screen.getByRole('button', { name: 'Open “Passport”' }));
  expect(await screen.findByRole('dialog', { name: 'Preview Passport' })).toBeVisible();
  expect(screen.queryByRole('dialog', { name: 'Upload documents' })).toBeNull();
});

test('preview loads through the authenticated API and offers download', async () => {
  render(<DocumentsVault />);
  fireEvent.click(await screen.findByRole('button', { name: 'Passport' }));
  const dialog = screen.getByRole('dialog', { name: 'Preview Passport' });
  expect(await within(dialog).findByTitle('Preview Passport')).toHaveAttribute('src', 'blob:document');
  expect(within(dialog).getByRole('link', { name: 'Download' })).toHaveAttribute('download', 'Passport.pdf');
  fireEvent.click(within(dialog).getByRole('button', { name: 'Close' }));
  expect(global.URL.revokeObjectURL).toHaveBeenCalledWith('blob:document');
});

test('shows move errors in the dialog and leaves the document where it was', async () => {
  api.fetchFolders.mockResolvedValue({ folders: [{ id: 2, name: 'Personal', parentFolderId: null }] });
  api.updateDocument.mockRejectedValue(new Error('Folder not found.'));
  render(<DocumentsVault />);
  fireEvent.click(await screen.findByRole('button', { name: 'Move Passport' }));
  const move = within(screen.getByRole('dialog', { name: 'Move “Passport”' }));
  expect(move.getByRole('button', { name: 'Move' })).toBeDisabled();
  fireEvent.change(move.getByLabelText('Move Passport to folder'), { target: { value: '2' } });
  fireEvent.click(move.getByRole('button', { name: 'Move' }));
  expect(await move.findByRole('alert')).toHaveTextContent('Folder not found.');
  fireEvent.click(move.getByRole('button', { name: 'Cancel' }));
  expect(screen.getByRole('button', { name: 'Passport' })).toBeVisible();
});

test('the vault opens on the library, and folder breadcrumbs show the current location', async () => {
  api.fetchFolders.mockResolvedValue({ folders: [
    { id: 2, name: 'Personal', parentFolderId: null },
    { id: 3, name: 'Passports', parentFolderId: 2 },
  ] });
  render(<DocumentsVault />);
  expect(await screen.findByRole('heading', { name: /Folders/ })).toBeVisible();
  expect(screen.getByRole('heading', { name: /Files/ })).toBeVisible();
  expect(within(screen.getByRole('navigation', { name: 'Show' })).getByRole('button', { name: /^All/ })).toHaveAttribute('aria-pressed', 'true');
  expect(screen.queryByRole('navigation', { name: 'Folder path' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Personal' }));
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
  await screen.findByRole('button', { name: 'Personal' });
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

test('the Starred filter shows only starred documents, and All shows everything again', async () => {
  api.fetchDocuments.mockResolvedValue({ documents: [
    { ...existingDocument, isStarred: true }, { ...existingDocument, id: 5, name: 'Lease' },
  ], pagination: { pages: 1 } });
  render(<DocumentsVault />);
  await screen.findByRole('button', { name: 'Lease' });
  const starred = screen.getByRole('button', { name: /^Starred/ });
  expect(starred).toHaveTextContent('Starred(1)');
  fireEvent.click(starred);
  expect(starred).toHaveAttribute('aria-pressed', 'true');
  expect(screen.getByRole('button', { name: 'Passport' })).toBeVisible();
  expect(screen.queryByRole('button', { name: 'Lease' })).toBeNull();
  fireEvent.click(within(screen.getByRole('navigation', { name: 'Show' })).getByRole('button', { name: /^All/ }));
  expect(screen.getByRole('button', { name: 'Lease' })).toBeVisible();
});

test('each file shows its type, size and date, and Shared with me lists what others shared', async () => {
  api.fetchDocuments.mockResolvedValue({ documents: [
    { ...existingDocument, fileSize: 245760 },
    { ...existingDocument, id: 5, name: 'Lease', isOwner: false, ownerName: 'Asha', access: 'view',
      documentType: 'docx', mimeType: 'application/msword' },
  ], pagination: { pages: 1 } });
  render(<DocumentsVault />);
  await screen.findByRole('button', { name: 'Lease' });
  expect(screen.getByText(/^PDF · 240 KB · Added/)).toBeVisible();
  expect(screen.getByText(/^DOC · Added/)).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: /^Shared with me/ }));
  expect(screen.getByRole('button', { name: 'Lease' })).toBeVisible();
  expect(screen.queryByRole('button', { name: 'Passport' })).toBeNull();
});

test('an empty vault explains what it is for and offers an upload', async () => {
  api.fetchDocuments.mockResolvedValue({ documents: [], pagination: { pages: 1 } });
  render(<DocumentsVault />);
  expect(await screen.findByText('Keep important papers in one place')).toBeVisible();
  expect(screen.getAllByRole('button', { name: 'Upload documents' })).toHaveLength(2);
});

test('a folder can be starred and unstarred', async () => {
  api.fetchFolders.mockResolvedValue({ folders: [{ id: 2, name: 'Personal', parentFolderId: null, isFavorite: false }] });
  api.updateFolder.mockResolvedValue({ id: 2, isFavorite: true });
  render(<DocumentsVault />);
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
  expect(await screen.findByText(/Shared by Asha/)).toBeVisible();
  expect(screen.queryByRole('button', { name: 'Share Lease' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Move Lease' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Share Passport' }));
  expect(await screen.findByRole('dialog', { name: 'Share Passport' })).toHaveTextContent('document:1');
  fireEvent.click(screen.getByRole('button', { name: 'Close sharing' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Share folder Home' }));
  expect(await screen.findByRole('dialog', { name: 'Share Home' })).toHaveTextContent('document_folder:2');
});

test('a document’s name and notes can be edited, also by someone with edit access', async () => {
  api.fetchDocuments.mockResolvedValue({ documents: [
    existingDocument,
    { ...existingDocument, id: 5, name: 'Lease', isOwner: false, ownerName: 'Asha', access: 'edit' },
    { ...existingDocument, id: 6, name: 'Will', isOwner: false, ownerName: 'Asha', access: 'view' },
  ], pagination: { pages: 1 } });
  api.getDocument.mockResolvedValue({ ...existingDocument, description: 'Expires 2030' });
  api.updateDocument.mockResolvedValue({ id: 1 });
  render(<DocumentsVault />);
  expect(await screen.findByRole('button', { name: 'Edit Lease' })).toBeVisible();
  expect(screen.queryByRole('button', { name: 'Edit Will' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Delete Lease' })).toBeNull();

  fireEvent.click(screen.getByRole('button', { name: 'Edit Passport' }));
  const dialog = within(screen.getByRole('dialog', { name: 'Edit “Passport”' }));
  await waitFor(() => expect(dialog.getByLabelText(/Notes/)).toHaveValue('Expires 2030'));
  fireEvent.change(dialog.getByLabelText('Document name'), { target: { value: 'Passport (renewed)' } });
  fireEvent.click(dialog.getByRole('button', { name: 'Save' }));
  await waitFor(() => expect(api.updateDocument).toHaveBeenCalledWith(1, { name: 'Passport (renewed)', description: 'Expires 2030' }));
  expect(await screen.findByRole('button', { name: 'Passport (renewed)' })).toBeVisible();
});

test('a folder can be renamed, and deleting it keeps what was inside', async () => {
  api.fetchDocuments.mockResolvedValue({ documents: [{ ...existingDocument, folderId: 3 }], pagination: { pages: 1 } });
  api.fetchFolders.mockResolvedValue({ folders: [
    { id: 2, name: 'Home', parentFolderId: null },
    { id: 3, name: 'Old', parentFolderId: 2 },
    { id: 4, name: 'Receipts', parentFolderId: 3 },
  ] });
  api.updateFolder.mockResolvedValue({ id: 2, name: 'House' });
  api.deleteFolder.mockResolvedValue({ parentFolderId: 2 });
  render(<DocumentsVault />);

  fireEvent.click(await screen.findByRole('button', { name: 'Rename folder Home' }));
  const rename = within(screen.getByRole('dialog', { name: 'Rename “Home”' }));
  fireEvent.change(rename.getByLabelText('Folder name'), { target: { value: 'House' } });
  fireEvent.click(rename.getByRole('button', { name: 'Rename' }));
  await waitFor(() => expect(api.updateFolder).toHaveBeenCalledWith(2, { name: 'House' }));
  fireEvent.click(await screen.findByRole('button', { name: 'House' }));

  fireEvent.click(screen.getByRole('button', { name: 'Delete folder Old' }));
  const question = await answerConfirmation('Delete the folder “Old”?', 'Delete folder');
  expect(question).toHaveTextContent('Anything inside it moves to House.');
  await waitFor(() => expect(api.deleteFolder).toHaveBeenCalledWith(3));
  expect(await screen.findByRole('button', { name: 'Receipts' })).toBeVisible();
  expect(screen.getByRole('button', { name: 'Passport' })).toBeVisible();
  expect(screen.queryByRole('button', { name: 'Old' })).toBeNull();
});

test('a folder is not deleted when the confirmation is cancelled', async () => {
  api.fetchFolders.mockResolvedValue({ folders: [{ id: 2, name: 'Home', parentFolderId: null }] });
  render(<DocumentsVault />);
  fireEvent.click(await screen.findByRole('button', { name: 'Delete folder Home' }));
  await answerConfirmation('Delete the folder “Home”?', 'Cancel');
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(api.deleteFolder).not.toHaveBeenCalled();
  expect(screen.getByRole('button', { name: 'Home' })).toBeVisible();
});

test('a document shows only where it was put: in its folder, not also on the main list', async () => {
  api.fetchFolders.mockResolvedValue({ folders: [{ id: 2, name: 'Medical', parentFolderId: null }] });
  api.fetchDocuments.mockResolvedValue({ documents: [
    existingDocument, { ...existingDocument, id: 5, name: 'Lab report', folderId: 2 },
  ], pagination: { pages: 1 } });
  render(<DocumentsVault />);
  expect(await screen.findByRole('button', { name: 'Passport' })).toBeVisible();
  expect(screen.queryByRole('button', { name: 'Lab report' })).toBeNull();
  expect(screen.getByRole('button', { name: 'Medical' })).toHaveTextContent('1 file');
  expect(within(screen.getByRole('navigation', { name: 'Show' })).getByRole('button', { name: /^All/ })).toHaveTextContent('All(2)');

  // Inside a folder only that folder's documents show.
  fireEvent.click(screen.getByRole('button', { name: 'Medical' }));
  expect(screen.getByRole('button', { name: 'Lab report' })).toBeVisible();
  expect(screen.queryByRole('button', { name: 'Passport' })).toBeNull();

  // Searching still looks in every folder, and says where each one is.
  fireEvent.change(screen.getByRole('searchbox', { name: 'Search documents and folders' }), { target: { value: 'lab' } });
  expect(screen.getByRole('button', { name: 'Lab report' })).toBeVisible();
  expect(screen.getByText(/in Medical$/)).toBeVisible();
  fireEvent.change(screen.getByRole('searchbox', { name: 'Search documents and folders' }), { target: { value: '' } });

  fireEvent.click(within(screen.getByRole('navigation', { name: 'Show' })).getByRole('button', { name: /^All/ }));
  expect(screen.queryByRole('navigation', { name: 'Folder path' })).toBeNull();
  expect(screen.getByRole('button', { name: 'Passport' })).toBeVisible();
  expect(screen.queryByRole('button', { name: 'Lab report' })).toBeNull();
});

test('a document uploaded inside a folder shows only in that folder', async () => {
  api.fetchFolders.mockResolvedValue({ folders: [{ id: 2, name: 'Personal', parentFolderId: null }] });
  render(<DocumentsVault />);
  fireEvent.click(await screen.findByRole('button', { name: 'Personal' }));
  fireEvent.click(screen.getByRole('button', { name: 'Upload documents' }));
  fireEvent.change(screen.getByLabelText('Document name'), { target: { value: 'New file' } });
  fireEvent.change(screen.getByLabelText('Choose files'), { target: { files: [new File(['%PDF-'], 'new.pdf', { type: 'application/pdf' })] } });
  fireEvent.click(screen.getByRole('button', { name: 'Upload', exact: true }));
  await waitFor(() => expect(api.createDocument).toHaveBeenCalledWith(expect.objectContaining({ folder_id: 2 }), expect.anything(), expect.anything()));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(await screen.findByRole('button', { name: 'New file' })).toBeVisible();

  fireEvent.click(within(screen.getByRole('navigation', { name: 'Folder path' })).getByRole('button', { name: 'All documents' }));
  expect(screen.queryByRole('button', { name: 'New file' })).toBeNull();
  expect(screen.getByRole('button', { name: 'Passport' })).toBeVisible();
  expect(screen.getByRole('button', { name: 'Personal' })).toHaveTextContent('1 file');
});

const folder = (id, name, extra = {}) => ({ id, name, parentFolderId: null, isOwner: true, ...extra });
const rowOf = (name) => screen.getByRole('button', { name }).closest('li');

test('deleting a document asks nothing and offers Undo, which brings it back', async () => {
  api.deleteDocument.mockResolvedValue({});
  api.restoreDocument.mockResolvedValue({ folderId: null });
  render(<DocumentsVault />);
  fireEvent.click(await screen.findByRole('button', { name: 'Delete Passport' }));

  expect(await screen.findByText('Deleted “Passport”.')).toBeInTheDocument();
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Passport' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
  expect(await screen.findByRole('button', { name: 'Passport' })).toBeVisible();
  expect(api.restoreDocument).toHaveBeenCalledWith(1);
});

test('a failed delete or restore is shown and changes nothing', async () => {
  api.deleteDocument.mockRejectedValueOnce(new Error('Server down'));
  render(<DocumentsVault />);
  fireEvent.click(await screen.findByRole('button', { name: 'Delete Passport' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Could not delete the document: Server down');
  expect(screen.getByRole('button', { name: 'Passport' })).toBeVisible();

  api.deleteDocument.mockResolvedValue({});
  api.restoreDocument.mockRejectedValue(new Error('Document not found.'));
  fireEvent.click(screen.getByRole('button', { name: 'Delete Passport' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Undo' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Could not bring back the document: Document not found.');
  expect(screen.queryByRole('button', { name: 'Passport' })).toBeNull();
});

test('a folder can be moved into another of your folders, never into itself or someone else’s', async () => {
  api.fetchFolders.mockResolvedValue({ folders: [
    folder(1, 'Home'), folder(2, 'Bills'), folder(3, 'Old bills', { parentFolderId: 2 }),
    folder(4, 'Shared', { isOwner: false, ownerName: 'Asha', access: 'edit' }),
  ] });
  api.updateFolder.mockResolvedValue({ id: 2, parentFolderId: 1 });
  render(<DocumentsVault />);
  expect(screen.queryByRole('button', { name: 'Move folder Shared' })).toBeNull();
  fireEvent.click(await screen.findByRole('button', { name: 'Move folder Bills' }));
  const dialog = within(screen.getByRole('dialog', { name: 'Move “Bills”' }));
  const select = dialog.getByLabelText('Move folder Bills into');
  expect(within(select).getAllByRole('option').map((option) => option.textContent))
    .toEqual(['All documents (top level)', 'Home']);
  fireEvent.change(select, { target: { value: '1' } });
  fireEvent.click(dialog.getByRole('button', { name: 'Move' }));

  await waitFor(() => expect(api.updateFolder).toHaveBeenCalledWith(2, { parentFolderId: 1 }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(screen.queryByRole('button', { name: 'Bills' })).toBeNull();
  expect(screen.getByRole('button', { name: 'Home' })).toHaveTextContent('1 folder');
});

test('a folder that cannot be moved keeps its place and shows why', async () => {
  api.fetchFolders.mockResolvedValue({ folders: [folder(1, 'Home'), folder(2, 'Bills')] });
  api.updateFolder.mockRejectedValue(new Error('Parent folder not found.'));
  render(<DocumentsVault />);
  fireEvent.click(await screen.findByRole('button', { name: 'Move folder Bills' }));
  const dialog = within(screen.getByRole('dialog', { name: 'Move “Bills”' }));
  fireEvent.change(dialog.getByLabelText('Move folder Bills into'), { target: { value: '1' } });
  fireEvent.click(dialog.getByRole('button', { name: 'Move' }));
  expect(await dialog.findByRole('alert')).toHaveTextContent('Could not move the folder: Parent folder not found.');
  fireEvent.click(dialog.getByRole('button', { name: 'Cancel' }));
  expect(screen.getByRole('button', { name: 'Bills' })).toBeVisible();
});

test('a folder counts the files in its subfolders too', async () => {
  api.fetchFolders.mockResolvedValue({ folders: [folder(1, 'Home'), folder(2, 'Bills', { parentFolderId: 1 }), folder(3, 'Empty one')] });
  api.fetchDocuments.mockResolvedValue({ documents: [
    { ...existingDocument, folderId: 1 }, { ...existingDocument, id: 5, name: 'Water bill', folderId: 2 },
  ], pagination: { pages: 1 } });
  render(<DocumentsVault />);
  expect(await screen.findByRole('button', { name: 'Home' })).toHaveTextContent('2 files · 1 folder');
  expect(screen.getByRole('button', { name: 'Empty one' })).toHaveTextContent('Empty');
});

test('search also finds documents by their notes, category and tags', async () => {
  api.fetchDocuments.mockResolvedValue({ documents: [
    { ...existingDocument, description: 'Renew in March' },
    { ...existingDocument, id: 5, name: 'Policy', category: 'Insurance', tags: 'car,yearly' },
  ], pagination: { pages: 1 } });
  render(<DocumentsVault />);
  const search = await screen.findByRole('searchbox', { name: 'Search documents and folders' });
  const files = () => within(screen.getByRole('list', { name: 'Files' })).getAllByRole('listitem')
    .map((item) => within(item).getAllByRole('button')[0].textContent);
  fireEvent.change(search, { target: { value: 'renew' } });
  expect(files()).toEqual(['Passport']);
  fireEvent.change(search, { target: { value: 'insurance' } });
  expect(files()).toEqual(['Policy']);
  fireEvent.change(search, { target: { value: 'YEARLY' } });
  expect(files()).toEqual(['Policy']);
  fireEvent.change(search, { target: { value: 'nothing like this' } });
  expect(screen.getByText('Nothing matches “nothing like this”')).toBeInTheDocument();
});

test('files can be sorted, and the choice is remembered', async () => {
  window.localStorage.clear();
  api.fetchDocuments.mockResolvedValue({ documents: [
    { ...existingDocument, id: 1, name: 'Bravo', fileSize: 10, createdAt: '2026-03-01T10:00:00Z' },
    { ...existingDocument, id: 2, name: 'Alpha', fileSize: 30, createdAt: '2026-01-01T10:00:00Z' },
    { ...existingDocument, id: 3, name: 'Charlie', fileSize: 20, createdAt: '2026-02-01T10:00:00Z' },
  ], pagination: { pages: 1 } });
  const { unmount } = render(<DocumentsVault />);
  await screen.findByRole('button', { name: 'Alpha' });
  const names = () => within(screen.getByRole('list', { name: 'Files' })).getAllByRole('listitem')
    .map((item) => within(item).getAllByRole('button')[0].textContent);
  expect(names()).toEqual(['Bravo', 'Charlie', 'Alpha']);
  const sort = screen.getByRole('combobox', { name: 'Sort' });
  fireEvent.change(sort, { target: { value: 'oldest' } });
  expect(names()).toEqual(['Alpha', 'Charlie', 'Bravo']);
  fireEvent.change(sort, { target: { value: 'largest' } });
  expect(names()).toEqual(['Alpha', 'Charlie', 'Bravo']);
  fireEvent.change(sort, { target: { value: 'name' } });
  expect(names()).toEqual(['Alpha', 'Bravo', 'Charlie']);
  unmount();

  render(<DocumentsVault />);
  await screen.findByRole('button', { name: 'Alpha' });
  expect(screen.getByRole('combobox', { name: 'Sort' })).toHaveValue('name');
});

test('a file dragged onto a folder moves there, with Undo', async () => {
  api.fetchFolders.mockResolvedValue({ folders: [folder(1, 'Home')] });
  api.updateDocument.mockResolvedValue({ id: 1 });
  render(<DocumentsVault />);
  const file = await screen.findByRole('button', { name: 'Passport' });
  const home = rowOf('Home');
  fireEvent.dragStart(file.closest('li'), { dataTransfer: { setData: jest.fn() } });
  fireEvent.dragOver(home);
  expect(home).toHaveClass('folder-drop-target');
  fireEvent.drop(home);

  await waitFor(() => expect(api.updateDocument).toHaveBeenCalledWith(1, { folder_id: 1 }));
  expect(await screen.findByText('Moved “Passport” to Home.')).toBeInTheDocument();
  expect(home).not.toHaveClass('folder-drop-target');
  expect(screen.getByRole('button', { name: 'Home' })).toHaveTextContent('1 file');
  fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
  await waitFor(() => expect(api.updateDocument).toHaveBeenLastCalledWith(1, { folder_id: null }));
  await waitFor(() => expect(screen.getByRole('button', { name: 'Home' })).toHaveTextContent('Empty'));
});

test('a folder dragged onto another moves into it, but not into itself or someone else’s folder', async () => {
  api.fetchFolders.mockResolvedValue({ folders: [
    folder(1, 'Home'), folder(2, 'Bills'), folder(4, 'Shared', { isOwner: false, ownerName: 'Asha', access: 'edit' }),
  ] });
  api.updateFolder.mockResolvedValue({ id: 2, parentFolderId: 1 });
  render(<DocumentsVault />);
  const bills = (await screen.findByRole('button', { name: 'Bills' })).closest('li');
  expect(rowOf('Shared')).not.toHaveAttribute('draggable');

  fireEvent.dragStart(bills);
  fireEvent.drop(bills);
  fireEvent.dragStart(bills);
  fireEvent.drop(rowOf('Shared'));
  expect(api.updateFolder).not.toHaveBeenCalled();

  fireEvent.dragStart(bills);
  fireEvent.drop(rowOf('Home'));
  await waitFor(() => expect(api.updateFolder).toHaveBeenCalledWith(2, { parentFolderId: 1 }));
  expect(await screen.findByText('Moved “Bills” to Home.')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Bills' })).toBeNull();
});

test('a document can be moved only into your own folders', async () => {
  api.fetchFolders.mockResolvedValue({ folders: [
    folder(1, 'Home'), folder(4, 'Shared', { isOwner: false, ownerName: 'Asha', access: 'edit' }),
  ] });
  render(<DocumentsVault />);
  fireEvent.click(await screen.findByRole('button', { name: 'Move Passport' }));
  const select = within(screen.getByRole('dialog', { name: 'Move “Passport”' })).getByLabelText('Move Passport to folder');
  expect(within(select).getAllByRole('option').map((option) => option.textContent)).toEqual(['No folder', 'Home']);
});

const twoFiles = () => api.fetchDocuments.mockResolvedValue({ documents: [
  existingDocument, { ...existingDocument, id: 5, name: 'Visa' },
  { ...existingDocument, id: 6, name: 'Lease', isOwner: false, access: 'edit', ownerName: 'Asha' },
], pagination: { pages: 1 } });
const selectionBar = () => within(screen.getByRole('toolbar', { name: 'Selected items' }));

test('several of your files can be starred and moved together; files shared with you cannot be picked', async () => {
  twoFiles();
  api.fetchFolders.mockResolvedValue({ folders: [folder(1, 'Travel')] });
  api.toggleStarDocument.mockResolvedValue({ isStarred: true });
  api.updateDocument.mockResolvedValue({});
  render(<DocumentsVault />);
  fireEvent.click(await screen.findByRole('button', { name: 'Select' }));
  expect(screen.queryByRole('checkbox', { name: 'Select Lease' })).toBeNull();
  fireEvent.click(selectionBar().getByRole('button', { name: 'Select all 2' }));
  expect(selectionBar().getByText('2 selected')).toBeInTheDocument();

  fireEvent.click(selectionBar().getByRole('button', { name: /Star/ }));
  await waitFor(() => expect(api.toggleStarDocument.mock.calls.map(([id]) => id).sort()).toEqual([1, 5]));
  await waitFor(() => expect(screen.queryByRole('toolbar', { name: 'Selected items' })).toBeNull());
  expect(screen.getByRole('button', { name: 'Unstar Visa' })).toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: 'Select' }));
  fireEvent.click(screen.getByRole('checkbox', { name: 'Select Passport' }));
  fireEvent.click(screen.getByRole('checkbox', { name: 'Select Visa' }));
  fireEvent.click(selectionBar().getByRole('button', { name: /Move/ }));
  const dialog = within(screen.getByRole('dialog', { name: 'Move 2 files' }));
  fireEvent.change(dialog.getByLabelText('Move 2 files to folder'), { target: { value: '1' } });
  fireEvent.click(dialog.getByRole('button', { name: 'Move' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(api.updateDocument.mock.calls.map(([id, body]) => [id, body]).sort())
    .toEqual([[1, { folder_id: 1 }], [5, { folder_id: 1 }]]);
  expect(screen.getByRole('button', { name: 'Travel' })).toHaveTextContent('2 files');
  expect(screen.queryByRole('toolbar', { name: 'Selected items' })).toBeNull();
});

test('several files can be deleted together and brought back with Undo', async () => {
  twoFiles();
  api.deleteDocument.mockResolvedValue({});
  api.restoreDocument.mockResolvedValue({ folderId: null });
  render(<DocumentsVault />);
  fireEvent.click(await screen.findByRole('button', { name: 'Select' }));
  fireEvent.click(screen.getByRole('checkbox', { name: 'Select Passport' }));
  fireEvent.click(screen.getByRole('checkbox', { name: 'Select Visa' }));
  fireEvent.click(selectionBar().getByRole('button', { name: /Delete/ }));
  expect(await screen.findByText('Deleted 2 files.')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Passport' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Visa' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
  expect(await screen.findByRole('button', { name: 'Passport' })).toBeVisible();
  expect(screen.getByRole('button', { name: 'Visa' })).toBeVisible();
  expect(api.restoreDocument.mock.calls.map(([id]) => id).sort()).toEqual([1, 5]);
});

test('when some picked files cannot be deleted, the rest are and it says how many failed', async () => {
  twoFiles();
  api.deleteDocument.mockImplementation((id) => (id === 5 ? Promise.reject(new Error('Server down')) : Promise.resolve({})));
  render(<DocumentsVault />);
  fireEvent.click(await screen.findByRole('button', { name: 'Select' }));
  fireEvent.click(selectionBar().getByRole('button', { name: 'Select all 2' }));
  fireEvent.click(selectionBar().getByRole('button', { name: /Delete/ }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Could not delete 1 of 2 files: Server down');
  expect(screen.queryByRole('button', { name: 'Passport' })).toBeNull();
  expect(screen.getByRole('button', { name: 'Visa' })).toBeVisible();
  expect(selectionBar().getByText('1 selected')).toBeInTheDocument();
});

test('files you open show under Recently opened, which can be cleared', async () => {
  window.localStorage.clear();
  render(<DocumentsVault />);
  fireEvent.click(await screen.findByRole('button', { name: 'Passport' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Close preview' }));
  const recent = () => within(screen.getByRole('heading', { name: 'Recently opened' }).closest('section'));
  fireEvent.click(recent().getByRole('button', { name: /Passport/ }));
  expect(await screen.findByRole('button', { name: 'Close preview' })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Close preview' }));
  fireEvent.click(recent().getByRole('button', { name: 'Clear' }));
  expect(screen.queryByRole('heading', { name: 'Recently opened' })).toBeNull();
});

// Swiping on a touch screen.
const fileRow = (name) => screen.getByRole('button', { name }).closest('li');

test('swiping your file right stars it, and left deletes it with Undo like the Delete button', async () => {
  api.toggleStarDocument.mockResolvedValue({ isStarred: true });
  api.deleteDocument.mockResolvedValue({});
  api.restoreDocument.mockResolvedValue({ folderId: null });
  render(<DocumentsVault />);
  await screen.findByRole('button', { name: 'Delete Passport' });
  swipe(fileRow('Passport'), 100);
  expect(await screen.findByRole('button', { name: 'Unstar Passport' })).toBeInTheDocument();
  expect(api.toggleStarDocument).toHaveBeenCalledWith(1);

  swipe(fileRow('Passport'), -100);
  expect(await screen.findByText('Deleted “Passport”.')).toBeInTheDocument();
  expect(api.deleteDocument).toHaveBeenCalledWith(1);
  fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
  expect(await screen.findByRole('button', { name: 'Passport' })).toBeVisible();
});

test('a file shared with you, or any file while picking, does not swipe', async () => {
  api.fetchDocuments.mockResolvedValue({ documents: [
    existingDocument,
    { ...existingDocument, id: 5, name: 'Lease', isOwner: false, ownerName: 'Asha', access: 'edit' },
  ], pagination: { pages: 1 } });
  render(<DocumentsVault />);
  await screen.findByRole('button', { name: 'Edit Lease' });
  swipe(fileRow('Lease'), 100);
  swipe(fileRow('Lease'), -100);

  fireEvent.click(screen.getByRole('button', { name: 'Select' }));
  swipe(fileRow('Passport'), 100);
  swipe(fileRow('Passport'), -100);
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(api.toggleStarDocument).not.toHaveBeenCalled();
  expect(api.deleteDocument).not.toHaveBeenCalled();
});
