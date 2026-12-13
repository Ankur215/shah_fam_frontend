// Restaurant folders (family-wide, such as "NC") and restaurant tags.
import { useCallback, useEffect, useState } from 'react';
import { travelApi } from './travelApi';

// Folder filter values besides a folder id.
export const ALL_FOLDERS = 'all';
export const UNFILED = 'unfiled';

// Loads the family's restaurant folders. `reload` fetches them again.
export function useRestaurantFolders() {
  const [folders, setFolders] = useState([]);
  const [error, setError] = useState('');
  const reload = useCallback(async () => {
    try {
      setFolders(await travelApi.restaurantFolders());
      setError('');
    } catch (err) {
      setError(err.message);
    }
  }, []);
  useEffect(() => { reload(); }, [reload]);
  return { folders, error, reload };
}

// A restaurant's tags. "Type of restaurant" (such as Cafe) was replaced by
// tags: a type saved before then shows as a tag until the restaurant is next
// saved, which stores it as a real one.
export function tagsOf(restaurant) {
  const tags = restaurant.tags || [];
  const type = (restaurant.category || '').trim().toLowerCase();
  return type && !tags.some((tag) => tag.toLowerCase() === type) ? [...tags, type] : tags;
}

// Every tag in use, most used first, then A–Z: [{ tag, count }].
export function restaurantTags(restaurants) {
  const counts = new Map();
  restaurants.forEach((restaurant) => tagsOf(restaurant).forEach((tag) => {
    const key = tag.toLowerCase();
    const entry = counts.get(key) || { tag, count: 0 };
    entry.count += 1;
    counts.set(key, entry);
  }));
  return [...counts.values()].sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag));
}

export function hasTag(restaurant, tag) {
  return tagsOf(restaurant).some((item) => item.toLowerCase() === tag.toLowerCase());
}

// Restaurants in a folder (an id, ALL_FOLDERS or UNFILED) that carry `tag` (when given).
export function restaurantsIn(restaurants, folder, tag = '') {
  return restaurants.filter((restaurant) => (
    (folder === ALL_FOLDERS || (folder === UNFILED ? !restaurant.folderId : restaurant.folderId === folder))
    && (!tag || hasTag(restaurant, tag))
  ));
}

// A folder's name, with its owner's when someone shared it with you.
export function folderLabel(folder) {
  return folder.ownerName ? `${folder.name} (${folder.ownerName})` : folder.name;
}

// Folders you can file things in: your own, and ones shared with you for editing.
export function fileableFolders(folders) {
  return folders.filter((folder) => folder.isOwner || folder.access === 'edit');
}

// The folder whose name matches a trip's destination, city or state, if any.
export function suggestedFolder(folders, trip) {
  const places = [trip.destination, trip.city, trip.state].filter(Boolean).map((value) => value.trim().toLowerCase());
  return fileableFolders(folders).find((folder) => places.includes(folder.name.toLowerCase())) || null;
}
