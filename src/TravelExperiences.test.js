import { createRef } from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import TravelExperiences from './TravelExperiences';
import { AiResult } from './TravelAI';
import { EMPTY_ANALYTICS, RESTAURANT, TRIP, mockApi, visit } from './travelTestFixtures';

beforeEach(() => {
  window.localStorage.clear();
  window.scrollTo = jest.fn();
});
afterEach(() => jest.resetAllMocks());

test('a new family sees a welcome with ways to start', async () => {
  mockApi();
  render(<TravelExperiences />);
  expect(await screen.findByRole('heading', { name: 'Your family’s memory book for travel and food' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Restaurant visit' })).toBeInTheDocument();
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
  fireEvent.click(await screen.findByText('Experience'));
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

test('an unsaved trip comes back as a draft after closing the dialog', async () => {
  mockApi();
  render(<TravelExperiences />);
  fireEvent.click(await screen.findByText('Experience'));
  fireEvent.click(screen.getByRole('menuitem', { name: /Trip/ }));
  let dialog = await screen.findByRole('dialog', { name: 'Add a trip' });
  fireEvent.change(within(dialog).getByLabelText('Trip name'), { target: { value: 'Lake weekend' } });
  await waitFor(() => expect(window.localStorage.getItem('shahFamily.travel.draft.trip-new')).toContain('Lake weekend'));
  fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));

  fireEvent.click(screen.getByText('Experience'));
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

const SOME_ANALYTICS = { ...EMPTY_ANALYTICS, years: [2026], summary: { ...EMPTY_ANALYTICS.summary, trips: 1 },
  travel: { ...EMPTY_ANALYTICS.travel, tripCount: 1 } };

test('the overview has the insights too, with no AI panel until AI is turned on on the server', async () => {
  mockApi((url) => (url.startsWith('/api/travel/analytics') ? { data: SOME_ANALYTICS } : undefined));
  render(<TravelExperiences />);
  expect(await screen.findByRole('heading', { name: 'Recent experiences' })).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: /^Insights/ })).toBeInTheDocument();
  expect(within(screen.getByRole('group', { name: 'Year' })).getByRole('button', { name: 'All time' }))
    .toHaveAttribute('aria-pressed', 'true');
  expect(within(screen.getByRole('navigation', { name: 'Travel sections' })).getAllByRole('button').map((tab) => tab.textContent))
    .toEqual(['Overview', 'Trips', 'Map', 'Wishlist']);
  // The wishlist tab has a heart; stars are for favorites and ratings.
  const wishlistTab = within(screen.getByRole('navigation', { name: 'Travel sections' })).getByRole('button', { name: 'Wishlist' });
  expect(wishlistTab.querySelector('svg path').getAttribute('d')).toMatch(/^M8 13\.?/);
  expect(screen.queryByText(/AI features are not turned on/)).not.toBeInTheDocument();
  expect(screen.queryByRole('heading', { name: /Ask your memories/ })).not.toBeInTheDocument();
});

test('with AI turned on, the overview offers to ask your memories', async () => {
  mockApi((url) => (url === '/api/travel/ai/status' ? { data: { enabled: true, model: 'claude-opus-5-5' } }
    : url.startsWith('/api/travel/analytics') ? { data: SOME_ANALYTICS } : undefined));
  render(<TravelExperiences />);
  expect(await screen.findByRole('heading', { name: /Ask your memories/ })).toBeInTheDocument();
  expect(screen.getByRole('textbox', { name: 'Ask a question about your travels' })).toBeInTheDocument();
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

test('restaurants have their own page: the overview tile opens it instead of a Travel tab', async () => {
  mockApi((url) => (url.startsWith('/api/travel/analytics')
    ? { data: { ...EMPTY_ANALYTICS, summary: { ...EMPTY_ANALYTICS.summary, trips: 1, restaurants: 2 } } } : undefined));
  const onOpenRestaurants = jest.fn();
  render(<TravelExperiences onOpenRestaurants={onOpenRestaurants} />);
  const tabs = within(screen.getByRole('navigation', { name: 'Travel sections' }));
  expect(tabs.queryByRole('button', { name: 'Restaurants' })).not.toBeInTheDocument();
  fireEvent.click(within(await screen.findByRole('list', { name: 'Summary' })).getByText('Restaurants'));
  expect(onOpenRestaurants).toHaveBeenCalled();
});

test('a trip suggests the restaurant folder named after its destination', async () => {
  const calls = mockApi((url, method) => {
    if (url === '/api/travel/restaurant-folders') return { data: [{ id: 3, name: 'Asheville', canManage: true, isOwner: true, access: 'edit' }] };
    if (url === '/api/travel/trips' && method === 'POST') return { data: { ...TRIP, restaurantFolderId: 3 }, status: 201 };
    if (url === '/api/travel/trips/1') return { data: { ...TRIP, restaurantFolderId: 3 } };
    return undefined;
  });
  render(<TravelExperiences />);
  fireEvent.click(await screen.findByText('Experience'));
  fireEvent.click(screen.getByRole('menuitem', { name: /Trip/ }));
  const dialog = await screen.findByRole('dialog', { name: 'Add a trip' });
  fireEvent.change(within(dialog).getByLabelText(/Trip name/), { target: { value: 'Asheville weekend' } });
  fireEvent.change(within(dialog).getByLabelText(/Main destination/), { target: { value: 'asheville' } });
  fireEvent.change(within(dialog).getByLabelText(/Start date/), { target: { value: '2026-10-02' } });
  fireEvent.click(await within(dialog).findByRole('button', { name: 'Use the “Asheville” folder' }));
  expect(within(dialog).getByRole('combobox', { name: /^Restaurant folder/ })).toHaveValue('3');
  fireEvent.click(within(dialog).getByRole('button', { name: 'Create trip' }));

  await waitFor(() => expect(calls.some((call) => call.method === 'POST')).toBe(true));
  expect(calls.find((call) => call.method === 'POST').body).toMatchObject({ destination: 'asheville', restaurantFolderId: 3 });
});

test('a trip page lists the restaurants saved in its folder', async () => {
  const filed = { ...RESTAURANT, id: 6, name: 'Bean There', folderId: 3, tags: ['coffee'] };
  mockApi((url) => {
    if (url === '/api/travel/restaurant-folders') return { data: [{ id: 3, name: 'NC', canManage: true, isOwner: true, access: 'edit' }] };
    if (url === '/api/travel/trips') return { data: [{ ...TRIP, restaurantFolderId: 3 }] };
    if (url === '/api/travel/restaurants') return { data: [RESTAURANT, filed] };
    if (url === '/api/travel/trips/1') return { data: { ...TRIP, restaurantFolderId: 3 } };
    return undefined;
  });
  render(<TravelExperiences searchRequest={{ section: 'travel', tripId: 1 }} />);
  const panel = await screen.findByRole('region', { name: 'Restaurants in NC' });
  expect(within(panel).getByRole('button', { name: 'Bean There' })).toBeInTheDocument();
  expect(within(panel).queryByRole('button', { name: 'Pasta House' })).not.toBeInTheDocument();
  expect(panel).toHaveTextContent('#coffee');
});

test('a trip counts travelers from its companions and shows older highlights with favorite moments', async () => {
  const trip = { ...TRIP, companions: ['Asha', 'Ravi'], highlights: 'Sunrise hike', memories: 'Pancakes at the cabin' };
  mockApi((url) => (url === '/api/travel/trips/1' ? { data: trip } : undefined));
  render(<TravelExperiences searchRequest={{ section: 'travel', tripId: 1 }} />);
  expect(await screen.findByText('3 travelers: Asha, Ravi')).toBeInTheDocument();
  const memories = screen.getByRole('region', { name: 'Trip memories' });
  expect(within(memories).getByRole('heading', { name: 'Highlights & favorite moments' })).toBeInTheDocument();
  expect(within(memories).queryByRole('heading', { name: 'Highlights' })).not.toBeInTheDocument();
});

test('editing an older trip moves its highlights into favorite moments and keeps its traveler count', async () => {
  const trip = { ...TRIP, travelerCount: 4, highlights: 'Sunrise hike', memories: 'Pancakes at the cabin' };
  const calls = mockApi((url) => (url === '/api/travel/trips/1' ? { data: trip } : undefined));
  render(<TravelExperiences searchRequest={{ section: 'travel', tripId: 1 }} />);
  fireEvent.click(await screen.findByRole('button', { name: 'Edit trip' }));
  const dialog = await screen.findByRole('dialog', { name: /Edit/ });
  expect(within(dialog).getByLabelText(/Highlights & favorite moments/)).toHaveValue('Sunrise hike\n\nPancakes at the cabin');
  expect(within(dialog).getByLabelText(/Number of travelers/)).toHaveValue(4);
  fireEvent.click(within(dialog).getByRole('button', { name: 'Save changes' }));

  await waitFor(() => expect(calls.some((call) => call.method === 'PUT')).toBe(true));
  expect(calls.find((call) => call.method === 'PUT').body).toMatchObject({
    highlights: '', memories: 'Sunrise hike\n\nPancakes at the cabin', travelerCount: 4,
  });
});

test('a new trip asks for companions, not a number of travelers', async () => {
  mockApi();
  render(<TravelExperiences />);
  fireEvent.click(await screen.findByText('Experience'));
  fireEvent.click(screen.getByRole('menuitem', { name: /Trip/ }));
  const dialog = await screen.findByRole('dialog', { name: 'Add a trip' });
  fireEvent.click(within(dialog).getByRole('button', { name: /More details/ }));
  expect(within(dialog).getByText('Travel companions')).toBeInTheDocument();
  expect(within(dialog).queryByLabelText(/Number of travelers/)).not.toBeInTheDocument();
  expect(within(dialog).queryByLabelText(/^Highlights$/)).not.toBeInTheDocument();
});

test('a hotel stay does not ask for a booking reference unless it already has one', async () => {
  const hotel = { id: 4, name: 'Mountain Inn', checkIn: '2026-10-02', checkOut: '2026-10-04', roomType: '', rating: null,
    bookingReference: 'ABC123', cost: null, currency: '', review: '', address: '', city: '', state: '', country: '',
    latitude: null, longitude: null };
  mockApi((url) => (url === '/api/travel/trips/1' ? { data: { ...TRIP, hotels: [hotel] } } : undefined));
  render(<TravelExperiences searchRequest={{ section: 'travel', tripId: 1 }} />);
  fireEvent.click(await screen.findByRole('button', { name: /^Stay$/ }));
  const add = await screen.findByRole('dialog', { name: 'Add a hotel stay' });
  expect(within(add).queryByLabelText(/Booking reference/)).not.toBeInTheDocument();
  fireEvent.click(within(add).getByRole('button', { name: 'Cancel' }));

  fireEvent.click(screen.getByRole('button', { name: 'Edit stay Mountain Inn' }));
  const edit = await screen.findByRole('dialog', { name: 'Edit Mountain Inn' });
  expect(within(edit).getByLabelText(/Booking reference/)).toHaveValue('ABC123');
});


test('the trip list has one search bar: its own, with the Trip button', async () => {
  mockApi((url) => (url === '/api/travel/trips' ? { data: [TRIP] } : undefined));
  render(<TravelExperiences />);
  expect(await screen.findByRole('searchbox', { name: 'Search all travel and restaurant memories' })).toBeInTheDocument();
  fireEvent.click(within(screen.getByRole('navigation', { name: 'Travel sections' })).getByRole('button', { name: 'Trips' }));
  expect(await screen.findByRole('heading', { name: 'Trips 1' })).toBeInTheDocument();
  expect(screen.getAllByRole('searchbox').map((box) => box.getAttribute('aria-label'))).toEqual(['Search trips']);
  expect(screen.getByRole('button', { name: 'Trip' })).toBeInTheDocument();
  // Opening a trip brings the Travel bar back.
  fireEvent.click(screen.getByRole('button', { name: 'Asheville weekend' }));
  expect(await screen.findByRole('searchbox', { name: 'Search all travel and restaurant memories' })).toBeInTheDocument();
});

test('the Travel wishlist keeps places to go and points to Restaurants for restaurants to try', async () => {
  const onOpenRestaurants = jest.fn();
  mockApi((url) => (url === '/api/travel/restaurants' ? { data: [{ ...RESTAURANT, isWishlist: true, visitCount: 0 }] } : undefined));
  window.localStorage.setItem('shahFamily.travel.tab', JSON.stringify('wishlist'));
  render(<TravelExperiences onOpenRestaurants={onOpenRestaurants} />);
  expect(await screen.findByRole('heading', { name: /Places to go/ })).toBeInTheDocument();
  expect(screen.queryByRole('heading', { name: /Restaurants to try/ })).not.toBeInTheDocument();
  expect(screen.queryByText('Pasta House')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Open Restaurants ›' }));
  expect(onOpenRestaurants).toHaveBeenCalled();
  // The Experience menu no longer adds restaurants to try; that is on the Restaurants page.
  expect(screen.queryByRole('menuitem', { name: /Restaurant to try/, hidden: true })).not.toBeInTheDocument();
});
