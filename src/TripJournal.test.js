import { act, fireEvent, render, screen, within } from '@testing-library/react';
import TripJournal, { TripDetail } from './TripJournal';
import { TRIP, mockApi, respond } from './travelTestFixtures';

const TRIPS = [
  { ...TRIP, counts: { ...TRIP.counts, places: 3, restaurants: 2 } },
  { ...TRIP, id: 2, name: 'Goa beaches', destination: 'Goa', startDate: '2025-01-10', endDate: '2025-01-14', durationDays: 5,
    rating: 5, isOwner: false, access: 'view' },
];

function renderJournal(props = {}) {
  const handlers = { onOpen: jest.fn(), onAdd: jest.fn(), onToggleFavorite: jest.fn() };
  return { ...render(<TripJournal trips={TRIPS} isLoading={false} {...handlers} {...props} />), ...handlers };
}

beforeEach(() => window.localStorage.clear());

test('trips are listed under a Trips heading with the add button beside the search', () => {
  const { onAdd } = renderJournal();
  expect(screen.getByRole('heading', { name: 'Trips 2' })).toBeInTheDocument();
  expect(screen.getByRole('status')).toHaveTextContent('2 trips');
  fireEvent.click(screen.getByRole('button', { name: 'Trip' }));
  expect(onAdd).toHaveBeenCalled();

  fireEvent.change(screen.getByRole('searchbox', { name: 'Search trips' }), { target: { value: 'goa' } });
  expect(screen.getByRole('heading', { name: 'Trips 1' })).toBeInTheDocument();
});

test('trips switch between cards and a list, and the choice is remembered', () => {
  const { unmount, onOpen } = renderJournal();
  expect(screen.getByRole('button', { name: 'Card view' })).toHaveAttribute('aria-pressed', 'true');
  expect(screen.queryByRole('list', { name: 'Trips' })).toBeNull();

  fireEvent.click(screen.getByRole('button', { name: 'List view' }));
  const list = within(screen.getByRole('list', { name: 'Trips' }));
  expect(list.getAllByRole('listitem')).toHaveLength(2);
  expect(list.getByText('3 places · 2 meals')).toBeInTheDocument();
  expect(list.getByText('Shared with you')).toBeInTheDocument();
  // Only a trip you can edit can be marked as a favorite.
  // Favorites are marked with a star (a heart means the wishlist).
  expect(list.getByRole('button', { name: 'Mark Asheville weekend as a favorite' })).toHaveTextContent('★');
  expect(list.queryByRole('button', { name: 'Mark Goa beaches as a favorite' })).toBeNull();
  fireEvent.click(list.getByRole('button', { name: 'Open Goa beaches' }));
  expect(onOpen).toHaveBeenCalledWith(2);

  unmount();
  renderJournal();
  expect(screen.getByRole('button', { name: 'List view' })).toHaveAttribute('aria-pressed', 'true');
});

test('a slow answer for the previous trip does not replace the trip now open', async () => {
  const tripDetail = (trip) => ({ ...trip, days: [], places: [], hotels: [], restaurants: [] });
  mockApi((url) => (url === '/api/travel/trips/2' ? { data: tripDetail(TRIPS[1]) } : undefined));
  // The first trip answers only when the test says so, after the second one.
  let answerFirstTrip;
  const routedFetch = global.fetch;
  global.fetch = jest.fn((url, options) => (url === '/api/travel/trips/1'
    ? new Promise((resolve) => { answerFirstTrip = () => resolve(respond(tripDetail(TRIP))); })
    : routedFetch(url, options)));
  const props = { trips: TRIPS, restaurants: [], companions: [], onBack: jest.fn(), onChanged: jest.fn(),
    onDeleted: jest.fn(), onOpenRestaurant: jest.fn(), notify: jest.fn() };

  const { rerender } = render(<TripDetail tripId={1} {...props} />);
  rerender(<TripDetail tripId={2} {...props} />);
  expect(await screen.findByRole('heading', { name: 'Goa beaches' })).toBeInTheDocument();

  await act(async () => { answerFirstTrip(); });
  expect(screen.getByRole('heading', { name: 'Goa beaches' })).toBeInTheDocument();
  expect(screen.queryByRole('heading', { name: TRIP.name })).toBeNull();
});
