// API calls for Travel & Experiences. Photos are served by the API only to
// people who can see the trip or restaurant they belong to.
import { API_URL, apiJson, apiJsonMutation } from './api';
import { uploadWithProgress } from './uploads';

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
  restaurantFolders: () => apiJson(`${BASE}/restaurant-folders`),
  createRestaurantFolder: (name, parentFolderId = null) => apiJsonMutation(`${BASE}/restaurant-folders`, 'POST', { name, parentFolderId }),
  renameRestaurantFolder: (id, name) => apiJsonMutation(`${BASE}/restaurant-folders/${id}`, 'PUT', { name }),
  moveRestaurantFolder: (id, parentFolderId) => apiJsonMutation(`${BASE}/restaurant-folders/${id}/move`, 'POST', { parentFolderId }),
  starRestaurantFolder: (id, isFavorite) => apiJsonMutation(`${BASE}/restaurant-folders/${id}/favorite`, 'PUT', { isFavorite }),
  deleteRestaurantFolder: (id) => apiJson(`${BASE}/restaurant-folders/${id}`, { method: 'DELETE' }),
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
export function uploadPhoto(file, target, targetId, caption = '', onProgress = () => {}, options = {}) {
  return uploadWithProgress(`${BASE}/photos`, { file, target, targetId: String(targetId), caption }, onProgress, options);
}
