import { createRef } from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import TravelExperiences from './TravelExperiences';
import { AiResult } from './TravelAI';

function respond(data, status = 200) {
  return Promise.resolve({
    ok: status < 400, status, text: () => Promise.resolve(JSON.stringify(data)), json: () => Promise.resolve(data),
  });
}

const EMPTY_ANALYTICS = {
  year: null, years: [], recent: [], insights: [],
  summary: { trips: 0, countries: 0, cities: 0, restaurants: 0, attractions: 0, hotels: 0, photos: 0, journalEntries: 0, wishlist: 0 },
  travel: { tripCount: 0, totalDays: 0, averageDuration: null, byYear: [], byMonth: [], countries: [], states: [], cities: [],
    topDestinations: [], homeCountry: '', domesticInternational: null, memorableTrips: [], expenses: [], budgets: [],
    tripTypes: [], transportation: [] },
  restaurants: { restaurantCount: 0, visitCount: 0, averageRating: null, ratedVisitCount: 0, topRated: [], mostVisited: [],
    mostRecommended: [], cuisines: [], spending: [], ratingsByCity: [], bestByCategory: [], lovedDishes: [],
    vegetarianFriendlyCount: 0, favoriteCount: 0 },
};

const RESTAURANT = {
  id: 5, name: 'Pasta House', city: 'Asheville', state: 'North Carolina', country: 'United States', address: '',
  latitude: null, longitude: null, website: '', cuisine: 'Italian', priceRange: 2, category: 'Casual Dining',
  isVegetarianFriendly: true, isFavorite: false, isWishlist: false, notes: '', coverPhotoId: null, visitCount: 2,
  firstVisit: '2025-06-01', lastVisit: '2026-11-26', averageRating: 4.5,
  averageRatings: { ratingOverall: 4.5, ratingFood: 5, ratingTaste: null, ratingPresentation: null, ratingService: 4, ratingAmbience: null, ratingValue: null },
  recommendCount: 1, favoriteDishes: ['Lasagna'], dishCount: 2, latestReview: 'Cozy and delicious',
  isPrivate: true, access: 'edit', isOwner: true,
};

function visit(id, date, number, rating) {
  return {
    id, restaurantId: 5, tripId: null, tripName: '', dayId: null, visitDate: date, visitTime: null, visitNumber: number,
    isFirstVisit: number === 1, occasion: 'Family Dinner', companions: [], ratingOverall: rating, ratingFood: 5,
    ratingTaste: null, ratingPresentation: null, ratingService: 4, ratingAmbience: null, ratingValue: null,
    wouldRecommend: true, review: '', amountSpent: null, currency: '', dishes: [{ id: id * 10, name: 'Lasagna', rating: 5, isFavorite: true, notes: '' }], photos: [],
  };
}

// `routes(url, method, body)` may answer a request; everything else gets the
// empty defaults. Returns the list of calls made.
function mockApi(routes = () => undefined) {
  const calls = [];
  global.fetch = jest.fn((url, options = {}) => {
    const method = options.method || 'GET';
    const body = options.body ? JSON.parse(options.body) : null;
    calls.push({ url, method, body });
    const answer = routes(url, method, body);
    if (answer) return respond(answer.data, answer.status);
    if (['/api/travel/trips', '/api/travel/restaurants', '/api/travel/wishlist', '/api/travel/photos'].includes(url)) return respond([]);
    if (url.startsWith('/api/travel/analytics')) return respond(EMPTY_ANALYTICS);
    if (url === '/api/travel/ai/status') return respond({ enabled: false, model: null });
    return respond({ error: `Unexpected ${url}` }, 404);
  });
  return calls;
}

beforeEach(() => {
  window.localStorage.clear();
  window.scrollTo = jest.fn();
});
afterEach(() => jest.resetAllMocks());

test('a new family sees a welcome with ways to start', async () => {
  mockApi();
  render(<TravelExperiences />);
  expect(await screen.findByRole('heading', { name: 'Your family’s memory book for travel and food' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: /Add a restaurant visit/ })).toBeInTheDocument();
});

test('a search request opens its results and resetting the section clears the search', async () => {
  mockApi();
  const ref = createRef();
  render(<TravelExperiences ref={ref} startOnFirstTab searchRequest={{ query: 'mountain' }} />);
  const search = screen.getByRole('searchbox', { name: 'Search all travel and restaurant memories' });
  expect(search).toHaveValue('mountain');
  act(() => ref.current.openFirstTab());
  expect(search).toHaveValue('');
  expect(within(screen.getByRole('navigation', { name: 'Travel sections' })).getByRole('button', { name: 'Overview' }))
    .toHaveAttribute('aria-pressed', 'true');
  await screen.findByRole('heading', { name: 'Your family’s memory book for travel and food' });
});

test('adding a restaurant visit needs only a name and date, and saves the visit with the restaurant', async () => {
  const created = { ...RESTAURANT, id: 9, name: 'Curry Leaf', visitCount: 1, visits: [visit(90, '2026-12-01', 1, 4)], photos: [] };
  const calls = mockApi((url, method) => {
    if (url === '/api/travel/restaurants' && method === 'POST') return { data: created, status: 201 };
    if (url === '/api/travel/restaurants/9') return { data: created };
    return undefined;
  });

  render(<TravelExperiences />);
  fireEvent.click(await screen.findByText('Add experience'));
  fireEvent.click(screen.getByRole('menuitem', { name: /Restaurant visit/ }));
  const dialog = await screen.findByRole('dialog', { name: 'Add a restaurant visit' });
  fireEvent.change(within(dialog).getByPlaceholderText(/^Restaurant name/), { target: { value: 'Curry Leaf' } });
  fireEvent.change(within(dialog).getByLabelText('Visit date'), { target: { value: '2026-12-01' } });
  fireEvent.click(within(dialog).getByRole('radio', { name: '4 stars' }));
  fireEvent.click(within(dialog).getByRole('button', { name: 'Save visit' }));

  await waitFor(() => expect(calls.some((call) => call.method === 'POST')).toBe(true));
  const post = calls.find((call) => call.method === 'POST');
  expect(post.body).toMatchObject({ name: 'Curry Leaf', isWishlist: false, visit: { visitDate: '2026-12-01', ratingOverall: 4, dishes: [] } });
  expect(await screen.findByRole('heading', { name: /Curry Leaf/ })).toBeInTheDocument();
});

test('a repeat visit starts from the card and offers the dishes loved last time', async () => {
  const calls = mockApi((url, method) => {
    if (url === '/api/travel/restaurants' && method === 'GET') return { data: [RESTAURANT] };
    if (url === '/api/travel/restaurants/5/visits' && method === 'POST') {
      return { data: { ...RESTAURANT, visits: [visit(3, '2026-12-02', 3, 5)], photos: [] }, status: 201 };
    }
    if (url === '/api/travel/restaurants/5') return { data: { ...RESTAURANT, visits: [], photos: [] } };
    return undefined;
  });
  window.localStorage.setItem('shahFamily.travel.tab', JSON.stringify('restaurants'));
  render(<TravelExperiences />);
  fireEvent.click(await screen.findByRole('button', { name: /Visited again/ }));
  const dialog = await screen.findByRole('dialog', { name: 'New visit to Pasta House' });
  expect(within(dialog).getByRole('note')).toHaveTextContent('Last time: Nov 26, 2026');
  fireEvent.click(within(dialog).getByRole('button', { name: /Lasagna/ }));
  expect(within(dialog).getByRole('button', { name: /Lasagna/ })).toBeDisabled();
  fireEvent.click(within(dialog).getByRole('button', { name: 'Save visit' }));
  await waitFor(() => expect(calls.some((call) => call.method === 'POST')).toBe(true));
  expect(calls.find((call) => call.method === 'POST').body.dishes).toEqual([{ name: 'Lasagna', rating: null, isFavorite: false, notes: '' }]);
});

test('an unsaved trip comes back as a draft after closing the dialog', async () => {
  mockApi();
  render(<TravelExperiences />);
  fireEvent.click(await screen.findByText('Add experience'));
  fireEvent.click(screen.getByRole('menuitem', { name: /Trip/ }));
  let dialog = await screen.findByRole('dialog', { name: 'Add a trip' });
  fireEvent.change(within(dialog).getByLabelText('Trip name'), { target: { value: 'Lake weekend' } });
  await waitFor(() => expect(window.localStorage.getItem('shahFamily.travel.draft.trip-new')).toContain('Lake weekend'));
  fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));

  fireEvent.click(screen.getByText('Add experience'));
  fireEvent.click(screen.getByRole('menuitem', { name: /Trip/ }));
  dialog = await screen.findByRole('dialog', { name: 'Add a trip' });
  expect(within(dialog).getByLabelText('Trip name')).toHaveValue('Lake weekend');
  fireEvent.click(within(dialog).getByRole('button', { name: 'Start over' }));
  expect(within(dialog).getByLabelText('Trip name')).toHaveValue('');
});

test('on this day shows trips from the same date in earlier years', async () => {
  mockApi((url) => {
    if (url.startsWith('/api/travel/analytics')) {
      return { data: { ...EMPTY_ANALYTICS, summary: { ...EMPTY_ANALYTICS.summary, trips: 1 },
        recent: [{ type: 'trip', id: 1, tripId: 1, title: 'Smokies', subtitle: '', date: '2025-11-26', rating: null, photoId: null }] } };
    }
    if (url.startsWith('/api/travel/on-this-day')) {
      return { data: { date: '2026-11-27', items: [{ type: 'trip', id: 1, tripId: 1, title: 'Smokies', subtitle: 'Day 2 of 4',
        date: '2025-11-27', yearsAgo: 1, rating: 5, photoId: null }] } };
    }
    return undefined;
  });
  render(<TravelExperiences />);
  const panel = await screen.findByRole('region', { name: /On this day/ });
  expect(panel).toHaveTextContent('1 year ago');
  expect(panel).toHaveTextContent('Day 2 of 4');
});

test('restaurant page shows visit history and compares repeat visits', async () => {
  const detail = { ...RESTAURANT, visits: [visit(2, '2026-11-26', 2, 5), visit(1, '2025-06-01', 1, 4)], photos: [] };
  mockApi((url) => (url === '/api/travel/restaurants/5' ? { data: detail }
    : url === '/api/travel/restaurants' ? { data: [RESTAURANT] } : undefined));
  window.localStorage.setItem('shahFamily.travel.tab', JSON.stringify('restaurants'));

  render(<TravelExperiences />);
  fireEvent.click(await screen.findByRole('button', { name: 'Pasta House' }));
  expect(await screen.findByRole('heading', { name: 'Compare visits' })).toBeInTheDocument();
  const table = screen.getByRole('table');
  expect(within(table).getByRole('row', { name: /Overall 4 5 ▲1/ })).toBeInTheDocument();
  expect(screen.getByText('First visit')).toBeInTheDocument();
  expect(screen.getByText('Visit #2')).toBeInTheDocument();
});

test('global search shows matches from every part of the journal', async () => {
  mockApi((url) => (url.startsWith('/api/travel/search') ? { data: [
    { type: 'journal', id: 3, tripId: 1, title: 'Day 2', subtitle: 'Smoky Mountains', date: '2026-11-27', rating: null,
      matched: 'Journal', snippet: 'We saw a black bear near Cades Cove' },
  ] } : undefined));
  render(<TravelExperiences />);
  fireEvent.change(await screen.findByRole('searchbox', { name: 'Search all travel and restaurant memories' }), { target: { value: 'bear' } });
  expect(await screen.findByText(/We saw a black bear/)).toBeInTheDocument();
  expect(screen.getByRole('status')).toHaveTextContent('1 result for “bear”');
});

test('AI insights explain how to turn them on when not configured', async () => {
  mockApi();
  window.localStorage.setItem('shahFamily.travel.tab', JSON.stringify('insights'));
  render(<TravelExperiences />);
  expect(await screen.findByText(/AI features are not turned on/)).toBeInTheDocument();
});

test('AI answers keep memories and outside suggestions apart', () => {
  const onOpen = jest.fn();
  render(<AiResult onOpenRecord={onOpen} result={{
    answer: 'Pasta House was your best Italian meal.', model: 'claude-opus-5-5',
    fromRecords: [{ text: 'Rated 5★ on Nov 26, 2026', refs: [{ type: 'restaurant', id: 5, name: 'Pasta House' }] }],
    suggestions: ['Try a trattoria in Charleston.'],
  }} />);
  expect(within(screen.getByRole('region', { name: 'From your memories' })).getByText(/Rated 5★/)).toBeInTheDocument();
  expect(within(screen.getByRole('region', { name: /not from your records/ })).getByText(/Charleston/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: /Pasta House/ }));
  expect(onOpen).toHaveBeenCalledWith({ type: 'restaurant', id: 5, name: 'Pasta House' });
});
