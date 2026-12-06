import { uploadAll, uploadSummary } from './TravelPhotos';
import { uploadPhoto } from './travelApi';

jest.mock('./travelApi', () => ({ ...jest.requireActual('./travelApi'), uploadPhoto: jest.fn() }));

const photo = (name) => new File(['x'], name, { type: 'image/jpeg' });

test('cancelling stops the remaining photos and the summary says so', async () => {
  const controller = new AbortController();
  uploadPhoto.mockImplementation(async (file) => {
    if (file.name === 'b.jpg') {
      controller.abort();
      throw Object.assign(new Error('Upload cancelled.'), { cancelled: true });
    }
    return { id: 1 };
  });
  const files = [photo('a.jpg'), new File(['x'], 'notes.pdf', { type: 'application/pdf' }), photo('b.jpg'), photo('c.jpg')];
  const result = await uploadAll(files, 'trip', 5, () => {}, controller.signal);
  expect(result).toEqual({ uploaded: 1, failed: [{ name: 'notes.pdf', error: 'Only photos can be added.' }], cancelled: 2 });
  expect(uploadPhoto).toHaveBeenCalledTimes(2);
  expect(uploadSummary(result)).toBe(
    '1 photo added; 1 could not be added (notes.pdf: Only photos can be added.); upload cancelled, so 2 photos not added.');
  expect(uploadSummary({ uploaded: 3, failed: [] })).toBe('3 photos added.');
});
