// Pure helpers for Travel & Experiences: labels, formatting, coordinates,
// and the filtering/sorting used by the journal lists. Kept free of React so
// they are easy to test.
import { formatDate } from './dates';

// Choices mirror app/travel_common.py; the server validates them.
export const TRIP_TYPES = ['Vacation', 'Road Trip', 'Weekend Getaway', 'Business', 'Family Trip', 'Honeymoon',
  'Adventure', 'Pilgrimage', 'Visiting Family', 'Other'];
export const PLACE_CATEGORIES = ['Attraction', 'Viewpoint', 'Park', 'Temple', 'Historic Site', 'Shopping', 'Beach',
  'Museum', 'Activity', 'Adventure', 'Cafe', 'Nightlife', 'Transit', 'Other'];
export const RESTAURANT_CATEGORIES = ['Fine Dining', 'Casual Dining', 'Cafe', 'Fast Food', 'Buffet', 'Street Food',
  'Food Truck', 'Bakery & Desserts', 'Bar & Pub', 'Other'];
export const OCCASIONS = ['Casual Visit', 'Date Night', 'Birthday', 'Anniversary', 'Family Dinner', 'Friends',
  'Business', 'Celebration', 'Holiday', 'Other'];
export const WISHLIST_CATEGORIES = ['Destination', 'Attraction', 'Activity', 'Hotel', 'Other'];
export const TRANSPORTATION = ['Car', 'Flight', 'Train', 'Bus', 'Cruise', 'RV', 'Motorcycle', 'Bicycle', 'Walking', 'Mixed'];
export const PRICE_LABELS = { 1: '$', 2: '$$', 3: '$$$', 4: '$$$$' };
export const RATING_PARTS = [
  ['ratingFood', 'Food quality'],
  ['ratingTaste', 'Taste'],
  ['ratingPresentation', 'Presentation'],
  ['ratingService', 'Service'],
  ['ratingAmbience', 'Ambience'],
  ['ratingValue', 'Value for money'],
];

export const PLACE_ICONS = {
  Attraction: '🎡', Viewpoint: '🏔', Park: '🌳', Temple: '🛕', 'Historic Site': '🏛', Shopping: '🛍', Beach: '🏖',
  Museum: '🖼', Activity: '🎟', Adventure: '🧗', Cafe: '☕', Nightlife: '🌙', Transit: '🚉', Other: '📍',
};

export function stars(rating) {
  if (rating === null || rating === undefined || rating === '') return '';
  const rounded = Math.round(Number(rating));
  return '★'.repeat(rounded) + '☆'.repeat(Math.max(0, 5 - rounded));
}

export function ratingText(rating) {
  if (rating === null || rating === undefined) return 'Not rated';
  const value = Number(rating);
  return `${Number.isInteger(value) ? value : value.toFixed(1)} out of 5`;
}

export function locationText(item, { withAddress = false } = {}) {
  if (!item) return '';
  const parts = [item.city, item.state, item.country].filter(Boolean);
  if (withAddress && item.address) parts.unshift(item.address);
  return parts.join(', ');
}

export function shortDate(value) {
  return value ? formatDate(value) : '';
}

export function dateRange(start, end) {
  if (!start) return '';
  if (!end || end === start) return formatDate(start);
  const [startYear, startMonth] = start.split('-');
  const [endYear, endMonth] = end.split('-');
  const startDate = new Date(`${start}T00:00:00Z`);
  const endDate = new Date(`${end}T00:00:00Z`);
  const month = (date) => date.toLocaleString('en', { month: 'short', timeZone: 'UTC' });
  if (startYear === endYear && startMonth === endMonth) {
    return `${month(startDate)} ${startDate.getUTCDate()}–${endDate.getUTCDate()}, ${startYear}`;
  }
  if (startYear === endYear) {
    return `${month(startDate)} ${startDate.getUTCDate()} – ${month(endDate)} ${endDate.getUTCDate()}, ${startYear}`;
  }
  return `${formatDate(start)} – ${formatDate(end)}`;
}

export function money(amount, currency) {
  if (amount === null || amount === undefined || amount === '') return '';
  const value = Number(amount);
  if (!currency) return value.toLocaleString('en', { maximumFractionDigits: 2 });
  try {
    return value.toLocaleString('en', { style: 'currency', currency });
  } catch {
    return `${value.toLocaleString('en', { maximumFractionDigits: 2 })} ${currency}`;
  }
}

export function plural(count, word, many = `${word}s`) {
  return `${count} ${count === 1 ? word : many}`;
}

// "35.7, -83.5", or a Google / Apple / OpenStreetMap link -> { latitude, longitude }.
function safeDecode(text) {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
}

export function isShortMapLink(text) {
  return /^https?:\/\/(maps\.app\.goo\.gl|goo\.gl\/maps)\//i.test((text || '').trim());
}

// The place name and address in a pasted map link, plus its pin when the
// link has one. Google ".../maps/place/Name,+Street,+City/@lat,lng" and Apple
// "?q=Name&address=..." links carry them; short share links do not.
export function parsePlaceLink(text) {
  const value = (text || '').trim();
  if (!/^https?:\/\//i.test(value)) return null;
  let name = '';
  let address = '';
  const google = value.match(/\/maps\/place\/([^/@?#]+)/);
  if (google) {
    const parts = safeDecode(google[1].replace(/\+/g, ' ')).split(',').map((part) => part.trim()).filter(Boolean);
    if (parts.length && !parseCoordinates(parts.join(','))) {
      [name] = parts;
      address = parts.slice(1).join(', ');
    }
  } else {
    try {
      const url = new URL(value);
      if (/apple\.com$/i.test(url.hostname)) {
        name = url.searchParams.get('q') || '';
        address = url.searchParams.get('address') || '';
        if (parseCoordinates(name)) name = '';
      }
    } catch {
      return null;
    }
  }
  const pin = parseCoordinates(value);
  if (!name && !address && !pin) return null;
  return { name: name.slice(0, 150), address: address.slice(0, 255), ...(pin || {}) };
}

export function parseCoordinates(text) {
  if (!text || typeof text !== 'string') return null;
  const value = safeDecode(text.trim());
  const patterns = [
    /!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/, // Google place data
    /@(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)/, // Google map view
    /[?&](?:q|query|ll|sll|destination|daddr)=(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)/, // Google / Apple query
    /[#?&]map=\d+\/(-?\d+(?:\.\d+)?)\/(-?\d+(?:\.\d+)?)/, // OpenStreetMap
    /^(-?\d+(?:\.\d+)?)\s*[, ]\s*(-?\d+(?:\.\d+)?)$/, // Plain pair
  ];
  for (const pattern of patterns) {
    const match = value.match(pattern);
    if (match) {
      const latitude = Number(match[1]);
      const longitude = Number(match[2]);
      if (Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180) {
        return { latitude: Number(latitude.toFixed(6)), longitude: Number(longitude.toFixed(6)) };
      }
    }
  }
  return null;
}

export function mapsLink(item) {
  if (item?.latitude !== null && item?.latitude !== undefined) {
    return `https://www.google.com/maps/search/?api=1&query=${item.latitude},${item.longitude}`;
  }
  const query = [item?.name, item?.address, locationText(item)].filter(Boolean).join(', ');
  return query ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}` : '';
}

// Form values -> API payload: trims text, turns blank numbers into null.
export function toPayload(values, numberFields = []) {
  const payload = {};
  Object.entries(values).forEach(([key, value]) => {
    if (numberFields.includes(key)) {
      payload[key] = value === '' || value === null || value === undefined ? null : Number(value);
    } else if (typeof value === 'string') {
      payload[key] = value.trim();
    } else {
      payload[key] = value;
    }
  });
  return payload;
}

export function triState(value) {
  return value === true ? 'yes' : value === false ? 'no' : '';
}

export function fromTriState(value) {
  return value === 'yes' ? true : value === 'no' ? false : null;
}

// Companion names used before, most-used first, to suggest in forms.
export function knownCompanions(trips = [], restaurants = []) {
  const counts = new Map();
  const add = (name) => {
    const key = name.trim().toLowerCase();
    if (!key) return;
    const current = counts.get(key) || { name: name.trim(), count: 0 };
    current.count += 1;
    counts.set(key, current);
  };
  trips.forEach((trip) => (trip.companions || []).forEach(add));
  restaurants.forEach((restaurant) => (restaurant.visits || []).forEach((visit) => (visit.companions || []).forEach(add)));
  return [...counts.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)).map((item) => item.name);
}

// --- Filtering and sorting -------------------------------------------------------

export const SORTS = [
  { id: 'recent', label: 'Recently visited' },
  { id: 'oldest', label: 'Oldest visited' },
  { id: 'highest', label: 'Highest rated' },
  { id: 'lowest', label: 'Lowest rated' },
  { id: 'name', label: 'Alphabetical' },
];

function compare(sort, a, b) {
  const byName = a.name.localeCompare(b.name);
  if (sort === 'name') return byName;
  if (sort === 'highest' || sort === 'lowest') {
    // Unrated items go last either way.
    if (a.rating === null && b.rating === null) return byName;
    if (a.rating === null) return 1;
    if (b.rating === null) return -1;
    return (sort === 'highest' ? b.rating - a.rating : a.rating - b.rating) || byName;
  }
  const direction = sort === 'oldest' ? 1 : -1;
  if (!a.date && !b.date) return byName;
  if (!a.date) return 1;
  if (!b.date) return -1;
  return direction * a.date.localeCompare(b.date) || byName;
}

export function sortItems(items, sort, pick) {
  return [...items].sort((first, second) => compare(sort, pick(first), pick(second)));
}

const same = (a, b) => (a || '').trim().toLowerCase() === (b || '').trim().toLowerCase();

export function filterRestaurants(restaurants, filters) {
  const query = (filters.query || '').trim().toLowerCase();
  return restaurants.filter((restaurant) => {
    if (filters.view === 'wishlist' ? !(restaurant.isWishlist && !restaurant.visitCount) : (!restaurant.visitCount && restaurant.isWishlist)) {
      return false;
    }
    if (filters.city && !same(restaurant.city, filters.city)) return false;
    if (filters.state && !same(restaurant.state, filters.state)) return false;
    if (filters.country && !same(restaurant.country, filters.country)) return false;
    if (filters.cuisine && !same(restaurant.cuisine, filters.cuisine)) return false;
    if (filters.category && restaurant.category !== filters.category) return false;
    if (filters.price && String(restaurant.priceRange) !== String(filters.price)) return false;
    if (filters.minRating && !(restaurant.averageRating >= Number(filters.minRating))) return false;
    if (filters.favorites && !restaurant.isFavorite) return false;
    if (filters.vegetarian && !restaurant.isVegetarianFriendly) return false;
    if (filters.from && !(restaurant.lastVisit && restaurant.lastVisit >= filters.from)) return false;
    if (filters.to && !(restaurant.firstVisit && restaurant.firstVisit <= filters.to)) return false;
    if (filters.year && !(restaurant.firstVisit?.slice(0, 4) <= filters.year && restaurant.lastVisit?.slice(0, 4) >= filters.year)) return false;
    if (query) {
      const text = [restaurant.name, restaurant.cuisine, restaurant.category, locationText(restaurant),
        restaurant.notes, restaurant.latestReview, ...(restaurant.favoriteDishes || [])].join(' ').toLowerCase();
      if (!text.includes(query)) return false;
    }
    return true;
  });
}

export function filterTrips(trips, filters) {
  const query = (filters.query || '').trim().toLowerCase();
  return trips.filter((trip) => {
    if (filters.year && trip.startDate.slice(0, 4) !== String(filters.year)) return false;
    if (filters.country && !same(trip.country, filters.country)) return false;
    if (filters.state && !same(trip.state, filters.state)) return false;
    if (filters.tripType && trip.tripType !== filters.tripType) return false;
    if (filters.minRating && !(trip.rating >= Number(filters.minRating))) return false;
    if (filters.favorites && !trip.isFavorite) return false;
    if (filters.from && (trip.endDate || trip.startDate) < filters.from) return false;
    if (filters.to && trip.startDate > filters.to) return false;
    if (query) {
      const text = [trip.name, trip.destination, locationText(trip), trip.tripType, trip.summary, trip.highlights,
        trip.memories, trip.notes, ...(trip.companions || [])].join(' ').toLowerCase();
      if (!text.includes(query)) return false;
    }
    return true;
  });
}

export function uniqueValues(items, key) {
  const seen = new Map();
  items.forEach((item) => {
    const value = (item[key] || '').trim();
    if (value && !seen.has(value.toLowerCase())) seen.set(value.toLowerCase(), value);
  });
  return [...seen.values()].sort((a, b) => a.localeCompare(b));
}

// Groups a trip's places and meals under its days for the timeline. Items
// without a day go to the day with the same date, else to "Other moments".
export function buildTimeline(trip) {
  if (!trip) return { days: [], loose: [] };
  const days = (trip.days || []).map((day, index) => ({ ...day, number: index + 1, items: [] }));
  const byId = new Map(days.map((day) => [day.id, day]));
  const byDate = new Map(days.filter((day) => day.dayDate).map((day) => [day.dayDate, day]));
  const loose = [];
  const place = (item) => {
    const day = byId.get(item.dayId) || byDate.get(item.date);
    (day ? day.items : loose).push(item);
  };
  (trip.places || []).forEach((item) => place({ kind: 'place', id: item.id, dayId: item.dayId, date: item.visitDate,
    time: item.visitTime, title: item.name, icon: PLACE_ICONS[item.category] || '📍', detail: item }));
  (trip.restaurantVisits || []).forEach((item) => place({ kind: 'meal', id: item.id, dayId: item.dayId, date: item.visitDate,
    time: item.visitTime, title: item.restaurant?.name || 'Restaurant', icon: '🍽', detail: item }));
  (trip.hotels || []).forEach((item) => {
    if (item.checkIn) place({ kind: 'hotel', id: item.id, dayId: null, date: item.checkIn, time: null,
      title: `Check in: ${item.name}`, icon: '🏨', detail: item });
  });
  const order = (a, b) => (a.date || '').localeCompare(b.date || '') || (a.time || '99').localeCompare(b.time || '99');
  days.forEach((day) => day.items.sort(order));
  loose.sort(order);
  return { days, loose };
}

function pinOf(item) {
  const source = item.kind === 'meal' ? item.detail.restaurant : item.detail;
  const lat = source?.latitude;
  const lng = source?.longitude;
  return lat === null || lat === undefined || lng === null || lng === undefined ? null : [Number(lat), Number(lng)];
}

// The trip's pinned stops in the order they happened, numbered for the route
// map. A stop at the same pin as the one before it is not repeated.
export function routeStops(timeline) {
  const stops = [];
  const add = (item, dayNumber) => {
    const pin = pinOf(item);
    if (!pin) return;
    const last = stops[stops.length - 1];
    if (last && last.lat === pin[0] && last.lng === pin[1]) return;
    stops.push({ key: `${item.kind}-${item.id}`, number: stops.length + 1, title: item.title.replace(/^Check in: /, ''),
      icon: item.icon, kind: item.kind, dayNumber, lat: pin[0], lng: pin[1] });
  };
  timeline.days.forEach((day) => day.items.forEach((item) => add(item, day.number)));
  timeline.loose.forEach((item) => add(item, null));
  return stops;
}
