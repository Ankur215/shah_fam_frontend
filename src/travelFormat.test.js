import {
  buildTimeline, dateRange, filterRestaurants, filterTrips, knownCompanions, parseCoordinates, parsePlaceLink, routeStops, sortItems, stars,
} from './travelFormat';

describe('parseCoordinates', () => {
  test.each([
    ['35.7117, -83.5105', { latitude: 35.7117, longitude: -83.5105 }],
    ['https://www.google.com/maps/place/Newfound+Gap/@35.6111,-83.4252,15z/data=!4m6', { latitude: 35.6111, longitude: -83.4252 }],
    ['https://www.google.com/maps/place/X/data=!3d35.611!4d-83.425', { latitude: 35.611, longitude: -83.425 }],
    ['https://maps.google.com/?q=48.8584,2.2945', { latitude: 48.8584, longitude: 2.2945 }],
    ['https://maps.apple.com/?ll=35.0,135.7&q=Kyoto', { latitude: 35, longitude: 135.7 }],
    ['https://www.openstreetmap.org/#map=15/51.5007/-0.1246', { latitude: 51.5007, longitude: -0.1246 }],
  ])('reads %s', (text, expected) => {
    expect(parseCoordinates(text)).toEqual(expected);
  });

  test('rejects text without valid coordinates', () => {
    expect(parseCoordinates('Gatlinburg, TN')).toBeNull();
    expect(parseCoordinates('95, 10')).toBeNull();
    expect(parseCoordinates('')).toBeNull();
  });
});

test('dateRange keeps short ranges compact', () => {
  expect(dateRange('2026-11-26', '2026-11-29')).toBe('Nov 26–29, 2026');
  expect(dateRange('2026-11-29', '2026-12-02')).toBe('Nov 29 – Dec 2, 2026');
  expect(dateRange('2026-12-30', '2027-01-02')).toBe('Dec 30, 2026 – Jan 2, 2027');
  expect(dateRange('2026-11-26', null)).toBe('Nov 26, 2026');
});

test('stars rounds to whole stars', () => {
  expect(stars(4.4)).toBe('★★★★☆');
  expect(stars(null)).toBe('');
});

const RESTAURANTS = [
  { id: 1, name: 'Pasta House', city: 'Asheville', state: 'NC', country: 'USA', cuisine: 'Italian', priceRange: 2,
    averageRating: 4.5, isFavorite: true, isVegetarianFriendly: true, isWishlist: false, visitCount: 3,
    firstVisit: '2024-01-01', lastVisit: '2026-05-01', favoriteDishes: ['Lasagna'], latestReview: 'Cozy' },
  { id: 2, name: 'Curry Leaf', city: 'Atlanta', state: 'GA', country: 'USA', cuisine: 'Indian', priceRange: 1,
    averageRating: 3, isFavorite: false, isVegetarianFriendly: false, isWishlist: false, visitCount: 1,
    firstVisit: '2025-02-01', lastVisit: '2025-02-01', favoriteDishes: [], latestReview: '' },
  { id: 3, name: 'Someday Sushi', city: 'Atlanta', cuisine: 'Japanese', averageRating: null, isFavorite: false,
    isWishlist: true, visitCount: 0, firstVisit: null, lastVisit: null, favoriteDishes: [], latestReview: '' },
];

describe('filterRestaurants', () => {
  const ids = (filters) => filterRestaurants(RESTAURANTS, filters).map((item) => item.id);

  test('separates the journal from restaurants still to try', () => {
    expect(ids({})).toEqual([1, 2]);
    expect(ids({ view: 'wishlist' })).toEqual([3]);
  });

  test('filters by place, cuisine, rating, price, favorites, vegetarian, dates and text', () => {
    expect(ids({ city: 'atlanta' })).toEqual([2]);
    expect(ids({ cuisine: 'Italian' })).toEqual([1]);
    expect(ids({ minRating: '4' })).toEqual([1]);
    expect(ids({ price: '1' })).toEqual([2]);
    expect(ids({ favorites: true })).toEqual([1]);
    expect(ids({ vegetarian: true })).toEqual([1]);
    expect(ids({ from: '2026-01-01' })).toEqual([1]);
    expect(ids({ to: '2024-06-01' })).toEqual([1]);
    expect(ids({ query: 'lasagna' })).toEqual([1]);
  });
});

test('sortItems puts unrated items last and sorts by date or name', () => {
  const pick = (item) => ({ name: item.name, rating: item.averageRating, date: item.lastVisit });
  expect(sortItems(RESTAURANTS, 'highest', pick).map((item) => item.id)).toEqual([1, 2, 3]);
  expect(sortItems(RESTAURANTS, 'lowest', pick).map((item) => item.id)).toEqual([2, 1, 3]);
  expect(sortItems(RESTAURANTS, 'recent', pick).map((item) => item.id)).toEqual([1, 2, 3]);
  expect(sortItems(RESTAURANTS, 'oldest', pick).map((item) => item.id)).toEqual([2, 1, 3]);
  expect(sortItems(RESTAURANTS, 'name', pick).map((item) => item.id)).toEqual([2, 1, 3]);
});

test('filterTrips by year, country and text', () => {
  const trips = [
    { id: 1, name: 'Smokies', startDate: '2026-11-26', endDate: '2026-11-29', country: 'USA', companions: ['Asha'] },
    { id: 2, name: 'Paris', startDate: '2024-05-01', endDate: '2024-05-07', country: 'France', companions: [] },
  ];
  expect(filterTrips(trips, { year: '2024' }).map((trip) => trip.id)).toEqual([2]);
  expect(filterTrips(trips, { country: 'usa' }).map((trip) => trip.id)).toEqual([1]);
  expect(filterTrips(trips, { query: 'asha' }).map((trip) => trip.id)).toEqual([1]);
  expect(filterTrips(trips, { from: '2025-01-01' }).map((trip) => trip.id)).toEqual([1]);
});

test('buildTimeline groups places and meals under their day, by time', () => {
  const trip = {
    days: [{ id: 1, dayDate: '2026-11-26', title: 'Arrival' }, { id: 2, dayDate: '2026-11-27', title: 'Smokies' }],
    places: [
      { id: 10, dayId: 2, name: 'Kuwohi', category: 'Viewpoint', visitDate: '2026-11-27', visitTime: '14:00' },
      { id: 11, dayId: null, name: 'Newfound Gap', category: 'Viewpoint', visitDate: '2026-11-27', visitTime: '09:00' },
      { id: 12, dayId: null, name: 'Souvenirs', category: 'Shopping', visitDate: null },
    ],
    restaurantVisits: [{ id: 20, dayId: 1, visitDate: '2026-11-26', visitTime: '19:00', restaurant: { name: 'Pasta House' }, dishes: [] }],
    hotels: [{ id: 30, name: 'Lodge', checkIn: '2026-11-26' }],
  };
  const { days, loose } = buildTimeline(trip);
  expect(days[0].items.map((item) => item.title)).toEqual(['Pasta House', 'Check in: Lodge']);
  expect(days[1].items.map((item) => item.title)).toEqual(['Newfound Gap', 'Kuwohi']);
  expect(loose.map((item) => item.title)).toEqual(['Souvenirs']);
});

test('knownCompanions lists names most used first, ignoring case', () => {
  expect(knownCompanions([{ companions: ['Ravi', 'Asha'] }, { companions: ['asha'] }])).toEqual(['Asha', 'Ravi']);
});

describe('parsePlaceLink', () => {
  test('reads the name, address and pin from a Google Maps place link', () => {
    expect(parsePlaceLink('https://www.google.com/maps/place/Pasta+House,+12+Main+St,+Asheville,+NC+28801/@35.5951,-82.5515,17z'))
      .toEqual({ name: 'Pasta House', address: '12 Main St, Asheville, NC 28801', latitude: 35.5951, longitude: -82.5515 });
  });
  test('reads Apple Maps name and address', () => {
    expect(parsePlaceLink('https://maps.apple.com/?q=Curry%20Leaf&address=5%20Peachtree%20St,%20Atlanta&ll=33.75,-84.39'))
      .toEqual({ name: 'Curry Leaf', address: '5 Peachtree St, Atlanta', latitude: 33.75, longitude: -84.39 });
  });
  test('ignores plain text and links with only coordinates as a name', () => {
    expect(parsePlaceLink('Pasta House')).toBeNull();
    expect(parsePlaceLink('https://www.google.com/maps/place/35.5951,-82.5515/@35.5951,-82.5515,17z'))
      .toEqual({ name: '', address: '', latitude: 35.5951, longitude: -82.5515 });
  });
  test('does not throw on a stray percent sign', () => {
    expect(parseCoordinates('100% sure')).toBeNull();
  });
});

test('routeStops numbers pinned stops in timeline order and skips repeats of the same pin', () => {
  const timeline = buildTimeline({
    days: [{ id: 1, dayDate: '2026-11-26' }, { id: 2, dayDate: '2026-11-27' }],
    places: [
      { id: 10, dayId: 2, name: 'Kuwohi', visitDate: '2026-11-27', visitTime: '14:00', latitude: 35.56, longitude: -83.5 },
      { id: 11, dayId: 2, name: 'No pin', visitDate: '2026-11-27', latitude: null, longitude: null },
    ],
    restaurantVisits: [{ id: 20, dayId: 1, visitDate: '2026-11-26', visitTime: '19:00', dishes: [],
      restaurant: { name: 'Pasta House', latitude: 35.7, longitude: -83.5 } }],
    hotels: [{ id: 30, name: 'Lodge', checkIn: '2026-11-26', latitude: 35.7, longitude: -83.5 }],
  });
  expect(routeStops(timeline).map((stop) => [stop.number, stop.title, stop.dayNumber])).toEqual([
    [1, 'Pasta House', 1], [2, 'Kuwohi', 2],
  ]);
});

test('country names written different ways match the world map', () => {
  // eslint-disable-next-line global-require
  const { normalizeCountry } = require('./TravelCountriesMap');
  expect(normalizeCountry('USA')).toBe(normalizeCountry('United States of America'));
  expect(normalizeCountry('England')).toBe('united kingdom');
  expect(normalizeCountry('Côte d’Ivoire')).toBe(normalizeCountry("Côte d'Ivoire"));
  expect(normalizeCountry('Bosnia & Herzegovina')).toBe(normalizeCountry('Bosnia and Herz.'));
  expect(normalizeCountry('  The Netherlands ')).toBe('netherlands');
});
