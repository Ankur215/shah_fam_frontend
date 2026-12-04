import { apiJsonMutation } from './api';

afterEach(() => {
  delete global.fetch;
});

test('sends mutation payloads as JSON with the shared request headers', async () => {
  global.fetch = jest.fn().mockResolvedValue({
    ok: true,
    status: 201,
    text: async () => JSON.stringify({ id: 12 }),
  });

  await expect(apiJsonMutation('/api/medical/categories', 'POST', { name: 'Tests' }))
    .resolves.toEqual({ id: 12 });

  expect(global.fetch).toHaveBeenCalledWith('/api/medical/categories', expect.objectContaining({
    method: 'POST',
    body: JSON.stringify({ name: 'Tests' }),
    headers: { 'Content-Type': 'application/json' },
  }));
});
