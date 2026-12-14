import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import RestaurantsPage from './RestaurantsPage';

import { RESTAURANT, mockApi, visit } from './travelTestFixtures';

jest.mock('./Sharing', () => ({ __esModule: true, default: ({ module, item, title }) => (
  <div role="dialog" aria-label={title}>{module}:{item.id}</div>
) }));

const NC = { id: 3, name: 'NC', canManage: true, isOwner: true, access: 'edit', ownerName: null, shareCount: 0 };
const BEAN = { ...RESTAURANT, id: 6, name: 'Bean There', cuisine: 'Cafe', folderId: 3, tags: ['coffee'] };
const DINER = { ...RESTAURANT, id: 7, name: 'Night Diner', cuisine: 'American', folderId: null, tags: ['late night', 'Coffee'] };

// The restaurants above, NC as the only folder, plus any extra `routes`.
function mockRestaurants(routes = () => undefined) {
  return mockApi((url, method, body) => routes(url, method, body)
    || (url === '/api/travel/restaurants' && method === 'GET' ? { data: [RESTAURANT, BEAN, DINER] } : undefined)
    || (url === '/api/travel/restaurant-folders' && method === 'GET' ? { data: [NC] } : undefined));
}

const viewBar = () => within(screen.getByRole('navigation', { name: 'Restaurant views' }));
// The folder cards (each card's open button is named "NC, 2 restaurants").
const folderBar = () => within(screen.getByRole('list', { name: 'Restaurant folders' }));
const viewBarFind = async (name) => within(await screen.findByRole('navigation', { name: 'Restaurant views' })).findByRole('button', { name });
const cardNames = () => screen.queryAllByRole('heading', { level: 3 }).map((heading) => heading.textContent);

beforeEach(() => {
  window.localStorage.clear();
  window.scrollTo = jest.fn();
});
afterEach(() => jest.resetAllMocks());

test('a repeat visit starts from the card and offers the dishes loved last time', async () => {
  const calls = mockApi((url, method) => {
    if (url === '/api/travel/restaurants' && method === 'GET') return { data: [RESTAURANT] };
    if (url === '/api/travel/restaurants/5/visits' && method === 'POST') {
      return { data: { ...RESTAURANT, visits: [visit(3, '2026-12-02', 3, 5)], photos: [] }, status: 201 };
    }
    if (url === '/api/travel/restaurants/5') return { data: { ...RESTAURANT, visits: [], photos: [] } };
    return undefined;
  });
  render(<RestaurantsPage />);
  fireEvent.click(await screen.findByRole('button', { name: /Visited again/ }));
  const dialog = await screen.findByRole('dialog', { name: 'New visit to Pasta House' });
  expect(within(dialog).getByRole('note')).toHaveTextContent('Last time: Nov 26, 2026');
  fireEvent.click(within(dialog).getByRole('button', { name: /Lasagna/ }));
  expect(within(dialog).getByRole('button', { name: /Lasagna/ })).toBeDisabled();
  fireEvent.click(within(dialog).getByRole('button', { name: 'Save visit' }));
  await waitFor(() => expect(calls.some((call) => call.method === 'POST')).toBe(true));
  expect(calls.find((call) => call.method === 'POST').body.dishes).toEqual([{ name: 'Lasagna', rating: null, isFavorite: false, notes: '' }]);
});


test('restaurant page shows visit history and compares repeat visits', async () => {
  const detail = { ...RESTAURANT, visits: [visit(2, '2026-11-26', 2, 5), visit(1, '2025-06-01', 1, 4)], photos: [] };
  mockApi((url) => (url === '/api/travel/restaurants/5' ? { data: detail }
    : url === '/api/travel/restaurants' ? { data: [RESTAURANT] } : undefined));

  render(<RestaurantsPage />);
  fireEvent.click(await screen.findByRole('button', { name: 'Pasta House' }));
  expect(await screen.findByRole('heading', { name: 'Compare visits' })).toBeInTheDocument();
  const table = screen.getByRole('table');
  expect(within(table).getByRole('row', { name: /Overall 4 5 ▲1/ })).toBeInTheDocument();
  expect(screen.getByText('First visit')).toBeInTheDocument();
  expect(screen.getByText('Visit #2')).toBeInTheDocument();
});

test('folders show their restaurants, with counts and an unfiled view', async () => {
  mockRestaurants();
  render(<RestaurantsPage />);
  expect(await screen.findByRole('button', { name: 'Bean There' })).toBeInTheDocument();
  expect(viewBar().getByRole('button', { name: /All restaurants \(3\)/ })).toHaveAttribute('aria-pressed', 'true');

  fireEvent.click(within(await screen.findByRole('list', { name: 'Restaurant folders' })).getByRole('button', { name: /^NC, 1 restaurant/ }));
  expect(cardNames()).toEqual(['Bean There']);
  expect(screen.getByText('1 restaurant in NC · only you')).toBeInTheDocument();

  fireEvent.click(viewBar().getByRole('button', { name: /Not in a folder \(2\)/ }));
  expect(cardNames().sort()).toEqual(['Night Diner', 'Pasta House']);
});

test('a tag shows every restaurant with it, ignoring case', async () => {
  mockRestaurants();
  render(<RestaurantsPage />);
  const tags = within(await screen.findByRole('group', { name: 'Filter by tag' }));
  fireEvent.click(tags.getByRole('button', { name: /#coffee/ }));
  expect(cardNames().sort()).toEqual(['Bean There', 'Night Diner']);
  expect(tags.getByRole('button', { name: /#coffee/ })).toHaveAttribute('aria-pressed', 'true');

  fireEvent.click(tags.getByRole('button', { name: 'Clear tag' }));
  expect(cardNames()).toHaveLength(3);

  // A tag on a card filters too.
  fireEvent.click(screen.getByRole('button', { name: 'Show restaurants tagged late night' }));
  expect(cardNames()).toEqual(['Night Diner']);
});

test('creating a folder saves it and opens it, empty', async () => {
  const MADE = { ...NC, id: 8, name: 'Goa' };
  let folders = [NC];
  const calls = mockRestaurants((url, method) => {
    if (url === '/api/travel/restaurant-folders' && method === 'POST') { folders = [NC, MADE]; return { data: MADE, status: 201 }; }
    if (url === '/api/travel/restaurant-folders') return { data: folders };
    return undefined;
  });
  render(<RestaurantsPage />);
  fireEvent.click(await screen.findByRole('button', { name: 'New folder' }));
  const dialog = await screen.findByRole('dialog', { name: 'New restaurant folder' });
  fireEvent.change(within(dialog).getByLabelText(/Folder name/), { target: { value: 'Goa' } });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Create folder' }));

  await waitFor(() => expect(calls.some((call) => call.method === 'POST')).toBe(true));
  expect(calls.find((call) => call.method === 'POST').body).toEqual({ name: 'Goa', parentFolderId: null });
  // The new folder opens: the path ends at it.
  expect(within(await screen.findByRole('navigation', { name: 'Folder path' })).getByText('Goa')).toHaveAttribute('aria-current', 'page');
  expect(viewBar().queryByRole('button', { name: /Goa/ })).not.toBeInTheDocument();
  expect(screen.getByText('Nothing in Goa yet')).toBeInTheDocument();
});

test('a restaurant added while a folder is open is saved in that folder, with its tags', async () => {
  const created = { ...BEAN, id: 9, name: 'Daily Grind', visits: [visit(90, '2026-12-01', 1, 4)], photos: [] };
  const calls = mockRestaurants((url, method) => {
    if (url === '/api/travel/restaurants' && method === 'POST') return { data: created, status: 201 };
    if (url === '/api/travel/restaurants/9') return { data: created };
    return undefined;
  });
  render(<RestaurantsPage />);
  fireEvent.click(within(await screen.findByRole('list', { name: 'Restaurant folders' })).getByRole('button', { name: /^NC,/ }));
  fireEvent.click(screen.getByRole('button', { name: 'Restaurant' }));
  const dialog = await screen.findByRole('dialog', { name: 'Add a restaurant visit' });
  expect(await within(dialog).findByRole('option', { name: 'NC' })).toBeInTheDocument();
  expect(within(dialog).getByRole('combobox', { name: /^Folder/ })).toHaveValue('3');
  fireEvent.change(within(dialog).getByPlaceholderText(/^Restaurant name/), { target: { value: 'Daily Grind' } });
  const tagInput = within(dialog).getByPlaceholderText(/Type a tag/);
  fireEvent.change(tagInput, { target: { value: 'coffee' } });
  fireEvent.keyDown(tagInput, { key: 'Enter' });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Save visit' }));

  await waitFor(() => expect(calls.some((call) => call.method === 'POST')).toBe(true));
  expect(calls.find((call) => call.method === 'POST').body).toMatchObject({ name: 'Daily Grind', folderId: 3, tags: ['coffee'] });
});

test('deleting a folder asks first and keeps its restaurants', async () => {
  const calls = mockRestaurants((url, method) => (url === '/api/travel/restaurant-folders/3' && method === 'DELETE'
    ? { data: { id: 3 } } : undefined));
  render(<RestaurantsPage />);
  fireEvent.click(within(await screen.findByRole('list', { name: 'Restaurant folders' })).getByRole('button', { name: /^NC,/ }));
  fireEvent.click(screen.getByRole('button', { name: 'Delete NC' }));
  const dialog = await screen.findByRole('dialog', { name: 'Delete the NC folder?' });
  expect(dialog).toHaveTextContent('The restaurants in it are kept');
  fireEvent.click(within(dialog).getByRole('button', { name: 'Delete folder' }));
  await waitFor(() => expect(calls.some((call) => call.method === 'DELETE')).toBe(true));
  expect(await screen.findByText('Deleted the “NC” folder.')).toBeInTheDocument();
});

test('a new folder goes inside the open folder, which then lists it with the path to it', async () => {
  const RALEIGH = { ...NC, id: 9, name: 'Raleigh', parentFolderId: 3 };
  const CAFE = { ...RESTAURANT, id: 11, name: 'Oak Cafe', folderId: 9 };
  let folders = [NC, { ...NC, id: 4, name: 'Goa' }];
  const calls = mockRestaurants((url, method) => {
    if (url === '/api/travel/restaurant-folders' && method === 'POST') { folders = [...folders, RALEIGH]; return { data: RALEIGH, status: 201 }; }
    if (url === '/api/travel/restaurant-folders') return { data: folders };
    if (url === '/api/travel/restaurants') return { data: [RESTAURANT, BEAN, DINER, CAFE] };
    return undefined;
  });
  render(<RestaurantsPage />);
  fireEvent.click(within(await screen.findByRole('list', { name: 'Restaurant folders' })).getByRole('button', { name: /^NC, 1 restaurant/ }));
  fireEvent.click(screen.getByRole('button', { name: 'New folder' }));
  const dialog = await screen.findByRole('dialog', { name: 'New folder in NC' });
  expect(dialog).toHaveTextContent('It goes inside NC, and people who see NC see it too.');
  fireEvent.change(within(dialog).getByLabelText(/Folder name/), { target: { value: 'Raleigh' } });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Create folder' }));

  await waitFor(() => expect(calls.some((call) => call.method === 'POST')).toBe(true));
  expect(calls.find((call) => call.method === 'POST').body).toEqual({ name: 'Raleigh', parentFolderId: 3 });
  // Inside Raleigh: the path back, Raleigh beside the other folders in NC, and only its restaurants.
  const path = within(await screen.findByRole('navigation', { name: 'Folder path' }));
  expect(path.getByText('Raleigh')).toHaveAttribute('aria-current', 'page');
  // Raleigh has no folders inside, so no folder cards show.
  expect(screen.queryByRole('list', { name: 'Restaurant folders' })).not.toBeInTheDocument();
  expect(cardNames()).toEqual(['Oak Cafe']);

  // Back in NC, Raleigh is listed among the folders inside it, not at the top level.
  fireEvent.click(path.getByRole('button', { name: 'NC' }));
  expect(screen.getByRole('heading', { name: 'Folders in NC 1' })).toBeInTheDocument();
  expect(folderBar().getByRole('button', { name: 'Raleigh, 1 restaurant' })).toBeInTheDocument();
  expect(folderBar().queryByRole('button', { name: /^Goa,/ })).not.toBeInTheDocument();
  // Back at the top, NC and Goa are the folder cards; Raleigh is inside NC.
  fireEvent.click(within(screen.getByRole('navigation', { name: 'Folder path' })).getByRole('button', { name: 'All restaurants' }));
  expect(folderBar().getByRole('button', { name: 'NC, 2 restaurants · 1 folder' })).toBeInTheDocument();
  expect(folderBar().getByRole('button', { name: 'Goa, Empty' })).toBeInTheDocument();
  expect(folderBar().queryByRole('button', { name: /^Raleigh,/ })).not.toBeInTheDocument();
  expect(screen.queryByRole('navigation', { name: 'Folder path' })).not.toBeInTheDocument();
});

test('a folder counts and shows the restaurants in the folders inside it', async () => {
  const RALEIGH = { ...NC, id: 9, name: 'Raleigh', parentFolderId: 3 };
  const CAFE = { ...RESTAURANT, id: 11, name: 'Oak Cafe', folderId: 9 };
  mockRestaurants((url) => (url === '/api/travel/restaurant-folders' ? { data: [NC, RALEIGH] }
    : url === '/api/travel/restaurants' ? { data: [RESTAURANT, BEAN, DINER, CAFE] } : undefined));
  render(<RestaurantsPage />);
  fireEvent.click(within(await screen.findByRole('list', { name: 'Restaurant folders' })).getByRole('button', { name: /^NC, 2 restaurants/ }));
  expect(cardNames().sort()).toEqual(['Bean There', 'Oak Cafe']);
  expect(screen.getByText(/2 restaurants in NC/)).toBeInTheDocument();
});

test('a restaurant moves to another folder from its card', async () => {
  const RALEIGH = { ...NC, id: 9, name: 'Raleigh', parentFolderId: 3 };
  const calls = mockRestaurants((url, method, body) => {
    if (url === '/api/travel/restaurant-folders') return { data: [NC, RALEIGH] };
    if (url === '/api/travel/restaurants/6' && method === 'PUT') return { data: { ...BEAN, ...body } };
    return undefined;
  });
  render(<RestaurantsPage />);
  fireEvent.click(await screen.findByRole('button', { name: 'Move Bean There to a folder' }));
  const dialog = await screen.findByRole('dialog', { name: 'Move Bean There' });
  const select = within(dialog).getByLabelText('Folder');
  expect(select).toHaveValue('3');
  expect(within(select).getAllByRole('option').map((option) => option.textContent))
    .toEqual(['Not in a folder', 'NC', 'NC › Raleigh']);
  fireEvent.change(select, { target: { value: '9' } });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Move' }));
  expect(await screen.findByText('Moved “Bean There” to NC › Raleigh.')).toBeInTheDocument();
  expect(calls.find((call) => call.method === 'PUT').body).toEqual({ folderId: 9 });
});

test('the Starred tab lists starred restaurants from every folder', async () => {
  mockRestaurants((url) => (url === '/api/travel/restaurants'
    ? { data: [RESTAURANT, { ...BEAN, isFavorite: true }, { ...DINER, isFavorite: true }] } : undefined));
  render(<RestaurantsPage />);
  fireEvent.click(await viewBarFind(/Starred \(2\)/));
  expect(cardNames().sort()).toEqual(['Bean There', 'Night Diner']);
  expect(screen.getByRole('button', { name: 'Remove Bean There from favorite restaurants' })).toHaveTextContent('★');
});

test('the owner stars a folder from its buttons', async () => {
  let folders = [NC];
  const calls = mockRestaurants((url, method, body) => {
    if (url === '/api/travel/restaurant-folders/3/favorite') { folders = [{ ...NC, isFavorite: body.isFavorite }]; return { data: folders[0] }; }
    if (url === '/api/travel/restaurant-folders') return { data: folders };
    return undefined;
  });
  render(<RestaurantsPage />);
  fireEvent.click(within(await screen.findByRole('list', { name: 'Restaurant folders' })).getByRole('button', { name: /^NC,/ }));
  const star = screen.getByRole('button', { name: 'Star NC' });
  expect(star).toHaveAttribute('aria-pressed', 'false');
  fireEvent.click(star);
  expect(await screen.findByRole('button', { name: 'Unstar NC' })).toHaveAttribute('aria-pressed', 'true');
  expect(calls.find((call) => call.url.endsWith('/favorite')).body).toEqual({ isFavorite: true });
  expect(await viewBarFind(/Starred \(1\)/)).toBeInTheDocument();
});

test('the Starred tab shows only starred folders, and starred folders come first elsewhere', async () => {
  const GOA = { ...NC, id: 4, name: 'Goa' };
  const PUNE = { ...NC, id: 5, name: 'Pune', isFavorite: true };
  mockRestaurants((url) => (url === '/api/travel/restaurant-folders' ? { data: [GOA, NC, PUNE] } : undefined));
  render(<RestaurantsPage />);
  const folderNames = () => within(screen.getByRole('list', { name: 'Restaurant folders' }))
    .getAllByRole('listitem').map((card) => card.querySelector('strong').textContent);
  await screen.findByRole('list', { name: 'Restaurant folders' });
  expect(folderNames()).toEqual(['Pune', 'Goa', 'NC']);

  fireEvent.click(await viewBarFind(/Starred \(1\)/));
  expect(screen.getByRole('heading', { name: 'Starred folders 1' })).toBeInTheDocument();
  expect(folderNames()).toEqual(['Pune']);
  // A starred folder opens like any other.
  fireEvent.click(within(screen.getByRole('list', { name: 'Restaurant folders' })).getByRole('button', { name: /^Pune,/ }));
  expect(screen.getByText('Nothing in Pune yet')).toBeInTheDocument();
});

test('folder cards show what is inside and who it is shared with, with their own buttons', async () => {
  let folders = [{ ...NC, shareCount: 2 }];
  const calls = mockRestaurants((url, method, body) => {
    if (url === '/api/travel/restaurant-folders/3/favorite') { folders = [{ ...folders[0], isFavorite: body.isFavorite }]; return { data: folders[0] }; }
    if (url === '/api/travel/restaurant-folders') return { data: folders };
    return undefined;
  });
  render(<RestaurantsPage />);
  const card = within((await screen.findByRole('button', { name: 'NC, 1 restaurant' })).closest('li'));
  expect(card.getByText('Shared')).toBeInTheDocument();
  fireEvent.click(card.getByRole('button', { name: 'Star folder NC' }));
  expect(await screen.findByRole('button', { name: 'Unstar folder NC' })).toHaveAttribute('aria-pressed', 'true');
  expect(calls.find((call) => call.url.endsWith('/favorite')).body).toEqual({ isFavorite: true });
  fireEvent.click(screen.getByRole('button', { name: 'Rename folder NC' }));
  expect(await screen.findByRole('dialog', { name: 'Rename NC' })).toBeInTheDocument();
});

test('a folder shared with you cannot be starred', async () => {
  mockApi((url) => (url === '/api/travel/restaurant-folders'
    ? { data: [{ ...NC, canManage: false, isOwner: false, access: 'edit', ownerName: 'Asha' }] } : undefined));
  render(<RestaurantsPage />);
  fireEvent.click(within(await screen.findByRole('list', { name: 'Restaurant folders' })).getByRole('button', { name: /^NC \(Asha\),/ }));
  expect(screen.queryByRole('button', { name: 'Star NC' })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /Star folder/ })).not.toBeInTheDocument();
});

test('with nothing starred, the Starred tab says how to star a restaurant', async () => {
  mockRestaurants();
  render(<RestaurantsPage />);
  fireEvent.click(await viewBarFind(/Starred \(0\)/));
  expect(screen.getByText('No starred restaurants yet')).toBeInTheDocument();
});

test('a restaurant shared with you for viewing has no move button', async () => {
  mockRestaurants((url) => (url === '/api/travel/restaurants'
    ? { data: [{ ...RESTAURANT, access: 'view', isOwner: false }] } : undefined));
  render(<RestaurantsPage />);
  expect(await screen.findByRole('button', { name: 'Pasta House' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /Move Pasta House/ })).not.toBeInTheDocument();
});

test('a folder moves into another of your folders, never into itself or one inside it', async () => {
  const RALEIGH = { ...NC, id: 9, name: 'Raleigh', parentFolderId: 3 };
  const GOA = { ...NC, id: 4, name: 'Goa' };
  const SHARED = { ...NC, id: 5, name: 'Pune', isOwner: false, canManage: false, access: 'edit', ownerName: 'Asha' };
  const calls = mockRestaurants((url, method) => {
    if (url === '/api/travel/restaurant-folders/3/move') return { data: { ...NC, parentFolderId: 4 } };
    if (url === '/api/travel/restaurant-folders') return { data: [NC, GOA, SHARED, RALEIGH] };
    return undefined;
  });
  render(<RestaurantsPage />);
  fireEvent.click(within(await screen.findByRole('list', { name: 'Restaurant folders' })).getByRole('button', { name: /^NC,/ }));
  fireEvent.click(screen.getByRole('button', { name: 'Move NC' }));
  const dialog = await screen.findByRole('dialog', { name: 'Move NC' });
  const select = within(dialog).getByLabelText('Put it in');
  expect(within(select).getAllByRole('option').map((option) => option.textContent)).toEqual(['Top level (no folder)', 'Goa']);
  fireEvent.change(select, { target: { value: '4' } });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Move' }));
  expect(await screen.findByText('Moved “NC” into Goa.')).toBeInTheDocument();
  expect(calls.find((call) => call.url.endsWith('/move')).body).toEqual({ parentFolderId: 4 });
});

test('a search with no match in a folder offers to search every restaurant', async () => {
  mockRestaurants();
  render(<RestaurantsPage />);
  fireEvent.click(within(await screen.findByRole('list', { name: 'Restaurant folders' })).getByRole('button', { name: /^NC,/ }));
  fireEvent.change(screen.getByRole('searchbox', { name: 'Search restaurants' }), { target: { value: 'diner' } });
  expect(await screen.findByText('No restaurants match')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Search all restaurants' }));
  expect(cardNames()).toEqual(['Night Diner']);
  expect(screen.getByRole('searchbox', { name: 'Search restaurants' })).toHaveValue('diner');
  expect(viewBar().getByRole('button', { name: /All restaurants/ })).toHaveAttribute('aria-pressed', 'true');
});

test('restaurants can be sorted by how often the family went', async () => {
  mockRestaurants((url) => (url === '/api/travel/restaurants' ? { data: [
    { ...RESTAURANT, visitCount: 2 }, { ...BEAN, visitCount: 7 }, { ...DINER, visitCount: 4 }] } : undefined));
  render(<RestaurantsPage />);
  await screen.findByRole('button', { name: 'Pasta House' });
  fireEvent.change(screen.getByRole('combobox', { name: 'Sort' }), { target: { value: 'visits' } });
  expect(cardNames()).toEqual(['Bean There', 'Night Diner', 'Pasta House']);
  expect(screen.getByRole('combobox', { name: 'Sort' })).toHaveValue('visits');
});

test('in a folder someone shared with you, a new folder goes at the top level', async () => {
  const shared = { ...NC, canManage: false, isOwner: false, access: 'edit', ownerName: 'Asha' };
  const calls = mockApi((url, method) => {
    if (url === '/api/travel/restaurant-folders' && method === 'POST') return { data: { ...NC, id: 8, name: 'Mine' }, status: 201 };
    if (url === '/api/travel/restaurant-folders') return { data: [shared] };
    return undefined;
  });
  render(<RestaurantsPage />);
  fireEvent.click(within(await screen.findByRole('list', { name: 'Restaurant folders' })).getByRole('button', { name: /^NC \(Asha\),/ }));
  fireEvent.click(screen.getByRole('button', { name: 'New folder' }));
  const dialog = await screen.findByRole('dialog', { name: 'New restaurant folder' });
  expect(dialog).toHaveTextContent('Only Asha can add folders inside NC, so this one goes at the top level.');
  fireEvent.change(within(dialog).getByLabelText(/Folder name/), { target: { value: 'Mine' } });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Create folder' }));
  await waitFor(() => expect(calls.some((call) => call.method === 'POST')).toBe(true));
  expect(calls.find((call) => call.method === 'POST').body).toEqual({ name: 'Mine', parentFolderId: null });
});

test('deleting a folder with folders inside says where they go', async () => {
  const RALEIGH = { ...NC, id: 9, name: 'Raleigh', parentFolderId: 3 };
  mockRestaurants((url) => (url === '/api/travel/restaurant-folders' ? { data: [NC, RALEIGH] } : undefined));
  render(<RestaurantsPage />);
  fireEvent.click(within(await screen.findByRole('list', { name: 'Restaurant folders' })).getByRole('button', { name: /^NC,/ }));
  fireEvent.click(screen.getByRole('button', { name: 'Delete NC' }));
  expect(await screen.findByRole('dialog', { name: 'Delete the NC folder?' }))
    .toHaveTextContent('The folders inside it are kept and move to the top level.');
});

test('a folder shared with you shows its owner and cannot be shared, renamed or deleted', async () => {
  const shared = { ...NC, canManage: false, isOwner: false, access: 'view', ownerName: 'Asha' };
  mockApi((url) => (url === '/api/travel/restaurant-folders' ? { data: [shared] } : undefined));
  render(<RestaurantsPage />);
  fireEvent.click(within(await screen.findByRole('list', { name: 'Restaurant folders' }))
    .getByRole('button', { name: /^NC \(Asha\),/ }));
  expect(screen.getByText(/shared by Asha \(view only\)/)).toBeInTheDocument();
  ['Share NC', 'Rename NC', 'Delete NC'].forEach((name) =>
    expect(screen.queryByRole('button', { name })).not.toBeInTheDocument());
});

test('a visit’s trip opens in Travel', async () => {
  const onOpenTrip = jest.fn();
  const detail = { ...RESTAURANT, visits: [{ ...visit(2, '2026-11-26', 1, 5), tripId: 4, tripName: 'Smokies' }], photos: [] };
  mockRestaurants((url) => (url === '/api/travel/restaurants/5' ? { data: detail } : undefined));
  render(<RestaurantsPage onOpenTrip={onOpenTrip} />);
  fireEvent.click(await screen.findByRole('button', { name: 'Pasta House' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Smokies' }));
  expect(onOpenTrip).toHaveBeenCalledWith(4);
});

test('a load failure is shown with a retry', async () => {
  mockApi((url) => (url === '/api/travel/restaurants' ? { data: { error: 'Database is down.' }, status: 503 } : undefined));
  render(<RestaurantsPage />);
  expect(await screen.findByRole('alert')).toHaveTextContent('Could not load your restaurants. Database is down.');
  expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument();
});

test('the folder row is hidden until the family has a folder', async () => {
  mockRestaurants((url) => (url === '/api/travel/restaurant-folders' ? { data: [] } : undefined));
  render(<RestaurantsPage />);
  // "New folder" is a toolbar button, as in Documents, not a tab.
  expect(await screen.findByRole('button', { name: 'New folder' })).toBeInTheDocument();
  expect(viewBar().queryByRole('button', { name: 'New folder' })).toBeNull();
  expect(screen.queryByRole('list', { name: 'Restaurant folders' })).not.toBeInTheDocument();
});

test('a type of restaurant saved before tags shows as a tag, and is saved as one on the next edit', async () => {
  const detail = { ...RESTAURANT, category: 'Cafe', tags: ['coffee'], visits: [], photos: [] };
  const calls = mockApi((url, method) => {
    if (url === '/api/travel/restaurants' && method === 'GET') return { data: [{ ...RESTAURANT, category: 'Cafe', tags: ['coffee'] }] };
    if (url === '/api/travel/restaurants/5') return { data: detail };
    return undefined;
  });
  render(<RestaurantsPage />);
  const tagFilter = within(await screen.findByRole('group', { name: 'Filter by tag' }));
  expect(tagFilter.getByRole('button', { name: /#cafe/ })).toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: 'Pasta House' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Edit details' }));
  const dialog = await screen.findByRole('dialog', { name: 'Edit Pasta House' });
  expect(within(dialog).queryByRole('combobox', { name: /Type of restaurant/ })).not.toBeInTheDocument();
  fireEvent.click(within(dialog).getByRole('button', { name: 'Save changes' }));

  await waitFor(() => expect(calls.some((call) => call.method === 'PUT')).toBe(true));
  expect(calls.find((call) => call.method === 'PUT').body).toMatchObject({ category: '', tags: ['coffee', 'cafe'] });
});

test('the owner shares a folder with chosen people from the folder bar', async () => {
  mockApi((url) => (url === '/api/travel/restaurant-folders' ? { data: [{ ...NC, shareCount: 2 }] } : undefined));
  render(<RestaurantsPage />);
  fireEvent.click(within(await screen.findByRole('list', { name: 'Restaurant folders' })).getByRole('button', { name: /^NC,/ }));
  expect(screen.getByText(/shared with 2 people/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Share NC' }));
  expect(await screen.findByRole('dialog', { name: 'Share NC' })).toHaveTextContent('restaurant_folder:3');
});

test('restaurants can be filed only in your folders or ones shared with you for editing', async () => {
  const folders = [NC, { ...NC, id: 4, name: 'Goa', isOwner: false, canManage: false, access: 'edit', ownerName: 'Asha' },
    { ...NC, id: 5, name: 'Pune', isOwner: false, canManage: false, access: 'view', ownerName: 'Ravi' }];
  mockApi((url) => (url === '/api/travel/restaurant-folders' ? { data: folders } : undefined));
  render(<RestaurantsPage />);
  fireEvent.click(await screen.findByRole('button', { name: 'Restaurant' }));
  const dialog = await screen.findByRole('dialog', { name: 'Add a restaurant visit' });
  expect(await within(dialog).findByRole('option', { name: 'Goa (Asha)' })).toBeInTheDocument();
  expect(within(dialog).getByRole('option', { name: 'NC' })).toBeInTheDocument();
  expect(within(dialog).queryByRole('option', { name: /Pune/ })).not.toBeInTheDocument();
});

test('a folder holding only restaurants to try points to Want to try instead of looking empty', async () => {
  const toTry = { ...RESTAURANT, id: 11, name: 'Taco Spot', isWishlist: true, visitCount: 0, folderId: null };
  mockApi((url) => (url === '/api/travel/restaurants' ? { data: [toTry] } : undefined));
  render(<RestaurantsPage />);
  fireEvent.click(await screen.findByRole('button', { name: /Not in a folder \(1\)/ }));
  expect(await screen.findByText('1 restaurant here is on your Want to try list.')).toBeInTheDocument();
  expect(screen.queryByText('Start your restaurant journal')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Show Want to try (1)' }));
  expect(await screen.findByRole('heading', { name: 'Taco Spot' })).toBeInTheDocument();
});

test('restaurants can be shown as a list or as cards, and the choice is remembered', async () => {
  mockRestaurants();
  const { unmount } = render(<RestaurantsPage />);
  await screen.findByRole('heading', { name: 'Bean There' });
  expect(screen.getByRole('button', { name: 'Card view' })).toHaveAttribute('aria-pressed', 'true');
  expect(screen.queryByRole('list', { name: 'Restaurants' })).toBeNull();

  fireEvent.click(screen.getByRole('button', { name: 'List view' }));
  const list = within(screen.getByRole('list', { name: 'Restaurants' }));
  expect(list.getAllByRole('listitem').filter((row) => row.classList.contains('rf-row'))).toHaveLength(3);
  // Each row still opens the restaurant and shows its tags.
  expect(list.getByRole('button', { name: 'Open Bean There' })).toBeInTheDocument();
  expect(list.getByRole('button', { name: 'Show restaurants tagged coffee' })).toBeInTheDocument();

  unmount();
  render(<RestaurantsPage />);
  await screen.findByRole('heading', { name: 'Bean There' });
  expect(screen.getByRole('button', { name: 'List view' })).toHaveAttribute('aria-pressed', 'true');
  expect(screen.getByRole('list', { name: 'Restaurants' })).toBeInTheDocument();
});

test('restaurants can be sorted by how long since the last visit, places never visited last', async () => {
  mockRestaurants((url) => (url === '/api/travel/restaurants' ? { data: [
    { ...RESTAURANT, lastVisit: '2026-11-26' }, { ...BEAN, lastVisit: '2024-02-01' },
    { ...DINER, visitCount: 0, isWishlist: false, lastVisit: null, firstVisit: null }] } : undefined));
  render(<RestaurantsPage />);
  await screen.findByRole('button', { name: 'Pasta House' });
  fireEvent.change(screen.getByRole('combobox', { name: 'Sort' }), { target: { value: 'longest' } });
  expect(cardNames()).toEqual(['Bean There', 'Pasta House', 'Night Diner']);
});

test('a cuisine chip filters in one tap, and tapping it again shows everything', async () => {
  mockRestaurants();
  render(<RestaurantsPage />);
  const cuisines = within(await screen.findByRole('group', { name: 'Filter by cuisine' }));
  // Every restaurant is in Asheville, so there is no city row to choose from.
  expect(screen.queryByRole('group', { name: 'Filter by city' })).toBeNull();
  fireEvent.click(cuisines.getByRole('button', { name: /^Cafe/ }));
  expect(cardNames()).toEqual(['Bean There']);
  expect(cuisines.getByRole('button', { name: /^Cafe/ })).toHaveAttribute('aria-pressed', 'true');
  expect(screen.getByRole('button', { name: 'Filters (1)' })).toBeInTheDocument();
  fireEvent.click(cuisines.getByRole('button', { name: /^Cafe/ }));
  expect(cardNames()).toHaveLength(3);
});

test('a restaurant to try can be marked as visited from its row in the list layout', async () => {
  const toTry = { ...DINER, visitCount: 0, isWishlist: true, lastVisit: null, firstVisit: null, averageRating: null };
  mockRestaurants((url) => (url === '/api/travel/restaurants' ? { data: [RESTAURANT, toTry] } : undefined));
  render(<RestaurantsPage />);
  await screen.findByRole('button', { name: 'Pasta House' });
  fireEvent.click(screen.getByRole('button', { name: 'List view' }));
  fireEvent.click(screen.getByRole('button', { name: /^Want to try/ }));
  fireEvent.click(screen.getByRole('button', { name: 'We went! — add a visit to Night Diner' }));
  expect(await screen.findByRole('dialog', { name: 'New visit to Night Diner' })).toBeInTheDocument();
});

test('several restaurants can be starred, moved and deleted together, with Undo', async () => {
  const calls = mockRestaurants((url, method) => {
    if (method === 'PUT' && url.startsWith('/api/travel/restaurants/')) return { data: { ...RESTAURANT, folderId: 3 } };
    if (method === 'DELETE') return { data: { message: 'Deleted.' } };
    if (method === 'POST' && url.endsWith('/restore')) return { data: RESTAURANT };
    return undefined;
  });
  render(<RestaurantsPage />);
  await screen.findByRole('button', { name: 'Pasta House' });
  fireEvent.click(screen.getByRole('button', { name: 'Select' }));
  const bar = () => within(screen.getByRole('toolbar', { name: 'Selected items' }));
  expect(bar().getByText('Pick the items to change')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('checkbox', { name: 'Select Pasta House' }));
  fireEvent.click(screen.getByRole('checkbox', { name: 'Select Night Diner' }));
  expect(bar().getByText('2 selected')).toBeInTheDocument();

  fireEvent.click(bar().getByRole('button', { name: /Star/ }));
  await waitFor(() => expect(calls.filter((call) => call.method === 'PUT').map((call) => [call.url, call.body]).sort())
    .toEqual([['/api/travel/restaurants/5', { isFavorite: true }], ['/api/travel/restaurants/7', { isFavorite: true }]]));
  await waitFor(() => expect(screen.queryByRole('toolbar', { name: 'Selected items' })).toBeNull());

  fireEvent.click(screen.getByRole('button', { name: 'Select' }));
  fireEvent.click(bar().getByRole('button', { name: 'Select all 3' }));
  fireEvent.click(bar().getByRole('button', { name: 'Move' }));
  const dialog = within(await screen.findByRole('dialog', { name: 'Move 3 restaurants' }));
  fireEvent.change(dialog.getByLabelText('Folder'), { target: { value: '3' } });
  fireEvent.click(dialog.getByRole('button', { name: 'Move' }));
  expect(await screen.findByText('Moved 3 restaurants to NC.')).toBeInTheDocument();
  expect(calls.filter((call) => call.method === 'PUT' && call.body.folderId === 3)).toHaveLength(3);
  expect(screen.queryByRole('toolbar', { name: 'Selected items' })).toBeNull();

  fireEvent.click(screen.getByRole('button', { name: 'Select' }));
  fireEvent.click(screen.getByRole('checkbox', { name: 'Select Bean There' }));
  fireEvent.click(screen.getByRole('checkbox', { name: 'Select Night Diner' }));
  fireEvent.click(bar().getByRole('button', { name: 'Delete' }));
  expect(await screen.findByText('Deleted 2 restaurants.')).toBeInTheDocument();
  expect(calls.filter((call) => call.method === 'DELETE').map((call) => call.url).sort())
    .toEqual(['/api/travel/restaurants/6', '/api/travel/restaurants/7']);
  fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
  await waitFor(() => expect(calls.filter((call) => call.url.endsWith('/restore')).map((call) => call.url).sort())
    .toEqual(['/api/travel/restaurants/6/restore', '/api/travel/restaurants/7/restore']));
});

test('only restaurants you can change can be picked, and only your own deleted', async () => {
  const shared = { ...BEAN, isOwner: false, access: 'edit', ownerName: 'Asha' };
  const viewOnly = { ...DINER, isOwner: false, access: 'view', ownerName: 'Asha' };
  mockRestaurants((url) => (url === '/api/travel/restaurants' ? { data: [RESTAURANT, shared, viewOnly] } : undefined));
  render(<RestaurantsPage />);
  await screen.findByRole('button', { name: 'Pasta House' });
  fireEvent.click(screen.getByRole('button', { name: 'Select' }));
  expect(screen.queryByRole('checkbox', { name: 'Select Night Diner' })).toBeNull();
  const bar = within(screen.getByRole('toolbar', { name: 'Selected items' }));
  fireEvent.click(screen.getByRole('checkbox', { name: 'Select Pasta House' }));
  expect(bar.getByRole('button', { name: 'Delete' })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('checkbox', { name: 'Select Bean There' }));
  expect(bar.queryByRole('button', { name: 'Delete' })).toBeNull();
  expect(bar.getByRole('button', { name: 'Move' })).toBeInTheDocument();
});

test('when some picked restaurants cannot be starred, it says so and keeps them picked', async () => {
  mockRestaurants((url, method) => {
    if (method === 'PUT' && url === '/api/travel/restaurants/7') return { data: { error: 'You can only view this restaurant.' }, status: 403 };
    if (method === 'PUT') return { data: RESTAURANT };
    return undefined;
  });
  render(<RestaurantsPage />);
  await screen.findByRole('button', { name: 'Pasta House' });
  fireEvent.click(screen.getByRole('button', { name: 'Select' }));
  fireEvent.click(screen.getByRole('checkbox', { name: 'Select Pasta House' }));
  fireEvent.click(screen.getByRole('checkbox', { name: 'Select Night Diner' }));
  fireEvent.click(within(screen.getByRole('toolbar', { name: 'Selected items' })).getByRole('button', { name: /Star/ }));
  expect(await screen.findByText('Could not star 1 of 2 restaurants: You can only view this restaurant.')).toBeInTheDocument();
  expect(screen.getByRole('toolbar', { name: 'Selected items' })).toBeInTheDocument();
});

test('restaurants you open show under Recently opened, which can be cleared', async () => {
  mockRestaurants((url) => (url === '/api/travel/restaurants/6' ? { data: { ...BEAN, visits: [], photos: [] } } : undefined));
  render(<RestaurantsPage />);
  await screen.findByRole('button', { name: 'Pasta House' });
  expect(screen.queryByRole('heading', { name: 'Recently opened' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Bean There' }));
  fireEvent.click(await screen.findByRole('button', { name: '← Restaurants' }));

  const recent = within(screen.getByRole('heading', { name: 'Recently opened' }).closest('section'));
  fireEvent.click(recent.getByRole('button', { name: /Bean There/ }));
  expect(await screen.findByRole('button', { name: '← Restaurants' })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: '← Restaurants' }));
  fireEvent.click(within(screen.getByRole('heading', { name: 'Recently opened' }).closest('section')).getByRole('button', { name: 'Clear' }));
  expect(screen.queryByRole('heading', { name: 'Recently opened' })).toBeNull();
});
