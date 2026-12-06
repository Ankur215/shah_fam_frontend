import { fileRules, formatFileSize, isCancelled, nameFromFile, uploadWithProgress } from './uploads';

test('file rules check type, emptiness and size', () => {
  const check = fileRules({ extensions: ['pdf', 'png'], maxBytes: 2 * 1024 * 1024, typeText: 'PDF and PNG' });
  expect(check({ name: 'a.docx', size: 10 })).toBe('Only PDF and PNG files can be added.');
  expect(check({ name: 'a.PDF', size: 0 })).toBe('The file is empty.');
  expect(check({ name: 'a.png', size: 3 * 1024 * 1024 })).toBe('Files can be up to 2 MB.');
  expect(check({ name: 'a.png', size: 100 })).toBeNull();

  const photos = fileRules({ imagesOnly: true });
  expect(photos({ name: 'x.heic', type: 'image/heic', size: 5 })).toBeNull();
  expect(photos({ name: 'x.pdf', type: 'application/pdf', size: 5 })).toBe('Only photos can be added.');
});

test('sizes and names read well', () => {
  expect(formatFileSize(512)).toBe('512 B');
  expect(formatFileSize(2048)).toBe('2 KB');
  expect(formatFileSize(1.5 * 1024 * 1024)).toBe('1.5 MB');
  expect(nameFromFile('scan_passport--2024.final.pdf')).toBe('scan passport 2024.final');
});

describe('uploadWithProgress', () => {
  let requests;
  beforeEach(() => {
    requests = [];
    global.XMLHttpRequest = jest.fn(function FakeRequest() {
      this.upload = {};
      this.open = jest.fn();
      this.send = jest.fn((form) => { this.form = form; });
      this.abort = jest.fn(() => { this.onabort(); this.onloadend?.(); });
      requests.push(this);
    });
  });

  test('sends the fields, reports progress and resolves with the response', async () => {
    const progress = jest.fn();
    const file = new File(['x'], 'a.pdf');
    const done = uploadWithProgress('/api/x', { file, note: '', id: 4 }, progress);
    const [request] = requests;
    expect([...request.form.keys()]).toEqual(['file', 'id']);
    request.upload.onprogress({ lengthComputable: true, loaded: 1, total: 4 });
    expect(progress).toHaveBeenCalledWith(25);
    Object.assign(request, { status: 201, responseText: '{"id":9}' });
    request.onload();
    await expect(done).resolves.toEqual({ id: 9 });
  });

  test('a duplicate carries the server details', async () => {
    const done = uploadWithProgress('/api/x', {});
    Object.assign(requests[0], { status: 409, responseText: '{"error":"Already there.","existingDocumentId":3}' });
    requests[0].onload();
    await expect(done).rejects.toMatchObject({ message: 'Already there.', status: 409, data: { existingDocumentId: 3 } });
  });

  test('cancelling aborts the request, and a cancelled signal sends nothing', async () => {
    const controller = new AbortController();
    const done = uploadWithProgress('/api/x', {}, () => {}, { signal: controller.signal });
    controller.abort();
    const error = await done.catch((caught) => caught);
    expect(requests[0].abort).toHaveBeenCalled();
    expect(isCancelled(error)).toBe(true);

    const again = uploadWithProgress('/api/x', {}, () => {}, { signal: controller.signal });
    expect(isCancelled(await again.catch((caught) => caught))).toBe(true);
    expect(requests).toHaveLength(1);
    expect(isCancelled(new Error('other'))).toBe(false);
  });
});
