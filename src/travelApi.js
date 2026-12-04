// API calls for Travel & Experiences. Photos are served by the API only to
// people who can see the trip or restaurant they belong to.
import { API_URL, apiJson, apiJsonMutation } from './api';

const BASE = `${API_URL}/api/travel`;

export const travelApi = {
  trips: () => apiJson(`${BASE}/trips`),
  trip: (id) => apiJson(`${BASE}/trips/${id}`),
  createTrip: (trip) => apiJsonMutation(`${BASE}/trips`, 'POST', trip),
  updateTrip: (id, changes) => apiJsonMutation(`${BASE}/trips/${id}`, 'PUT', changes),
  deleteTrip: (id) => apiJson(`${BASE}/trips/${id}`, { method: 'DELETE' }),
  restoreTrip: (id) => apiJson(`${BASE}/trips/${id}/restore`, { method: 'POST' }),
  // kind: "days" | "places" | "hotels"
  createPart: (tripId, kind, values) => apiJsonMutation(`${BASE}/trips/${tripId}/${kind}`, 'POST', values),
  updatePart: (kind, id, values) => apiJsonMutation(`${BASE}/${kind}/${id}`, 'PUT', values),
  deletePart: (kind, id) => apiJson(`${BASE}/${kind}/${id}`, { method: 'DELETE' }),

  restaurants: () => apiJson(`${BASE}/restaurants`),
  restaurant: (id) => apiJson(`${BASE}/restaurants/${id}`),
  createRestaurant: (restaurant) => apiJsonMutation(`${BASE}/restaurants`, 'POST', restaurant),
  updateRestaurant: (id, changes) => apiJsonMutation(`${BASE}/restaurants/${id}`, 'PUT', changes),
  deleteRestaurant: (id) => apiJson(`${BASE}/restaurants/${id}`, { method: 'DELETE' }),
  restoreRestaurant: (id) => apiJson(`${BASE}/restaurants/${id}/restore`, { method: 'POST' }),
  createVisit: (restaurantId, visit) => apiJsonMutation(`${BASE}/restaurants/${restaurantId}/visits`, 'POST', visit),
  updateVisit: (id, visit) => apiJsonMutation(`${BASE}/visits/${id}`, 'PUT', visit),
  deleteVisit: (id) => apiJson(`${BASE}/visits/${id}`, { method: 'DELETE' }),

  wishlist: () => apiJson(`${BASE}/wishlist`),
  createWishlist: (item) => apiJsonMutation(`${BASE}/wishlist`, 'POST', item),
  updateWishlist: (id, item) => apiJsonMutation(`${BASE}/wishlist/${id}`, 'PUT', item),
  deleteWishlist: (id) => apiJson(`${BASE}/wishlist/${id}`, { method: 'DELETE' }),

  photos: () => apiJson(`${BASE}/photos`),
  updatePhoto: (id, changes) => apiJsonMutation(`${BASE}/photos/${id}`, 'PUT', changes),
  deletePhoto: (id) => apiJson(`${BASE}/photos/${id}`, { method: 'DELETE' }),

  analytics: (year) => apiJson(`${BASE}/analytics${year ? `?year=${year}` : ''}`),
  map: () => apiJson(`${BASE}/map`),
  onThisDay: (date) => apiJson(`${BASE}/on-this-day?date=${encodeURIComponent(date)}`),
  search: (query) => apiJson(`${BASE}/search?q=${encodeURIComponent(query)}`),
  settings: () => apiJson(`${BASE}/settings`),
  updateSettings: (settings) => apiJsonMutation(`${BASE}/settings`, 'PUT', settings),
  exportData: () => apiJson(`${BASE}/export`),
  importData: (backup) => apiJsonMutation(`${BASE}/import`, 'POST', backup),

  aiStatus: () => apiJson(`${BASE}/ai/status`),
  aiAsk: (question) => apiJsonMutation(`${BASE}/ai/ask`, 'POST', { question }),
  aiTripSummary: (tripId) => apiJson(`${BASE}/ai/trips/${tripId}/summary`, { method: 'POST' }),
  aiRestaurantInsights: () => apiJson(`${BASE}/ai/restaurant-insights`, { method: 'POST' }),
  aiRecommendations: () => apiJson(`${BASE}/ai/recommendations`, { method: 'POST' }),
};

export function photoUrl(id, thumb = false) {
  return `${BASE}/photos/${id}${thumb ? '?size=thumb' : ''}`;
}

// Uploads one photo with progress. `target` is what it belongs to:
// "trip" | "day" | "place" | "hotel" | "restaurant" | "visit".
export function uploadPhoto(file, target, targetId, caption = '', onProgress = () => {}) {
  return new Promise((resolve, reject) => {
    const form = new FormData();
    form.append('file', file);
    form.append('target', target);
    form.append('targetId', String(targetId));
    if (caption) form.append('caption', caption);
    const request = new XMLHttpRequest();
    request.open('POST', `${BASE}/photos`);
    if (API_URL) request.withCredentials = true;
    request.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress(Math.round((event.loaded / event.total) * 100));
    };
    request.onload = () => {
      let data = null;
      try { data = JSON.parse(request.responseText); } catch { data = null; }
      if (request.status === 401) window.dispatchEvent(new Event('shah-family-session-expired'));
      if (request.status >= 200 && request.status < 300 && data) resolve(data);
      else reject(new Error(data?.error || `Upload failed (HTTP ${request.status}).`));
    };
    request.onerror = () => reject(new Error('The upload was interrupted. Check your connection and try again.'));
    request.send(form);
  });
}
