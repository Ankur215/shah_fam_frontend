// Shared test data and a fetch mock for the Travel and Restaurants tests.
export function respond(data, status = 200) {
  return Promise.resolve({
    ok: status < 400, status, text: () => Promise.resolve(JSON.stringify(data)), json: () => Promise.resolve(data),
  });
}

export const EMPTY_ANALYTICS = {
  year: null, years: [], recent: [], insights: [],
  summary: { trips: 0, countries: 0, cities: 0, restaurants: 0, attractions: 0, hotels: 0, photos: 0, journalEntries: 0, wishlist: 0 },
  travel: { tripCount: 0, totalDays: 0, averageDuration: null, byYear: [], byMonth: [], countries: [], states: [], cities: [],
    topDestinations: [], homeCountry: '', domesticInternational: null, memorableTrips: [], expenses: [], budgets: [],
    tripTypes: [], transportation: [] },
  restaurants: { restaurantCount: 0, visitCount: 0, averageRating: null, ratedVisitCount: 0, topRated: [], mostVisited: [],
    mostRecommended: [], cuisines: [], spending: [], ratingsByCity: [], bestByCategory: [], lovedDishes: [],
    vegetarianFriendlyCount: 0, favoriteCount: 0 },
};

export const RESTAURANT = {
  id: 5, name: 'Pasta House', city: 'Asheville', state: 'North Carolina', country: 'United States', address: '',
  latitude: null, longitude: null, website: '', cuisine: 'Italian', priceRange: 2, category: 'Casual Dining',
  isVegetarianFriendly: true, isFavorite: false, isWishlist: false, notes: '', coverPhotoId: null, visitCount: 2,
  firstVisit: '2025-06-01', lastVisit: '2026-11-26', averageRating: 4.5, folderId: null, tags: [],
  averageRatings: { ratingOverall: 4.5, ratingFood: 5, ratingTaste: null, ratingPresentation: null, ratingService: 4, ratingAmbience: null, ratingValue: null },
  recommendCount: 1, favoriteDishes: ['Lasagna'], dishCount: 2, latestReview: 'Cozy and delicious',
  isPrivate: true, access: 'edit', isOwner: true,
};

export function visit(id, date, number, rating) {
  return {
    id, restaurantId: 5, tripId: null, tripName: '', dayId: null, visitDate: date, visitTime: null, visitNumber: number,
    isFirstVisit: number === 1, occasion: 'Family Dinner', companions: [], ratingOverall: rating, ratingFood: 5,
    ratingTaste: null, ratingPresentation: null, ratingService: 4, ratingAmbience: null, ratingValue: null,
    wouldRecommend: true, review: '', amountSpent: null, currency: '', dishes: [{ id: id * 10, name: 'Lasagna', rating: 5, isFavorite: true, notes: '' }], photos: [],
  };
}

export const TRIP = {
  id: 1, name: 'Asheville weekend', destination: 'Asheville', address: '', city: 'Asheville', state: 'North Carolina',
  country: 'United States', latitude: null, longitude: null, startDate: '2026-10-02', endDate: '2026-10-04', durationDays: 3,
  tripType: '', transportation: '', travelerCount: null, companions: [], budget: null, actualCost: null, currency: '',
  summary: '', highlights: '', memories: '', couldBeBetter: '', notes: '', rating: null, wouldRecommend: null,
  wouldVisitAgain: null, isFavorite: false, restaurantFolderId: null, coverPhotoId: null,
  counts: { days: 0, places: 0, hotels: 0, restaurants: 0, photos: 0 }, isPrivate: true, access: 'edit', isOwner: true,
  days: [], places: [], hotels: [], restaurantVisits: [], photos: [],
};

// `routes(url, method, body)` may answer a request; everything else gets the
// empty defaults. Returns the list of calls made.
export function mockApi(routes = () => undefined) {
  const calls = [];
  global.fetch = jest.fn((url, options = {}) => {
    const method = options.method || 'GET';
    const body = options.body ? JSON.parse(options.body) : null;
    calls.push({ url, method, body });
    const answer = routes(url, method, body);
    if (answer) return respond(answer.data, answer.status);
    if (['/api/travel/trips', '/api/travel/restaurants', '/api/travel/wishlist', '/api/travel/photos',
      '/api/travel/restaurant-folders'].includes(url)) return respond([]);
    if (url.startsWith('/api/travel/analytics')) return respond(EMPTY_ANALYTICS);
    if (url === '/api/travel/ai/status') return respond({ enabled: false, model: null });
    return respond({ error: `Unexpected ${url}` }, 404);
  });
  return calls;
}
