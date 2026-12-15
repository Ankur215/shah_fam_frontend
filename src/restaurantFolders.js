// Restaurant folders (such as "NC", with folders inside, such as "Raleigh") and restaurant tags.
import { useCallback, useEffect, useState } from 'react';
import { travelApi } from './travelApi';

// Folder filter values besides a folder id.
export const ALL_FOLDERS = 'all';
export const UNFILED = 'unfiled';
// The restaurants you starred (marked as a favorite).
export const STARRED = 'starred';

// Loads the family's restaurant folders. `reload` fetches them again.
export function useRestaurantFolders() {
  const [folders, setFolders] = useState([]);
  const [error, setError] = useState('');
  // isCurrent is false once the component using the folders closed.
  const reload = useCallback(async (isCurrent = () => true) => {
    try {
      const nextFolders = await travelApi.restaurantFolders();
      if (!isCurrent()) return;
      setFolders(nextFolders);
      setError('');
    } catch (loadError) {
      if (isCurrent()) setError(loadError.message);
    }
  }, []);
  useEffect(() => {
    let isActive = true;
    reload(() => isActive);
    return () => { isActive = false; };
  }, [reload]);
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

// Restaurants in a folder (an id, ALL_FOLDERS, UNFILED or STARRED) that carry `tag` (when given).
export function restaurantsIn(restaurants, folder, tag = '') {
  return restaurants.filter((restaurant) => (
    (folder === ALL_FOLDERS || (folder === STARRED ? restaurant.isFavorite
      : folder === UNFILED ? !restaurant.folderId : restaurant.folderId === folder))
    && (!tag || hasTag(restaurant, tag))
  ));
}

// The id of the folder this one sits in, or null at the top level (also when
// you cannot open the folder it sits in).
export function parentOf(folder, folders) {
  const parentId = folder.parentFolderId;
  return parentId != null && folders.some((item) => item.id === parentId) ? parentId : null;
}

// The folders inside `parentId` (null: the top-level folders).
export function foldersIn(folders, parentId) {
  return folders.filter((folder) => parentOf(folder, folders) === parentId);
}

// The ids of a folder and every folder inside it, at any depth.
export function folderAndInside(folders, folderId) {
  const ids = new Set();
  const waiting = [folderId];
  while (waiting.length) {
    const id = waiting.pop();
    if (!ids.has(id)) {
      ids.add(id);
      waiting.push(...foldersIn(folders, id).map((folder) => folder.id));
    }
  }
  return ids;
}

// The restaurants in a folder or in any folder inside it.
export function restaurantsUnder(restaurants, folders, folderId) {
  const ids = folderAndInside(folders, folderId);
  return restaurants.filter((restaurant) => ids.has(restaurant.folderId));
}

// A folder and the folders it sits in, outermost first.
export function folderPath(folder, folders) {
  const path = [];
  const seen = new Set();
  for (let current = folder; current && !seen.has(current.id);
    current = folders.find((item) => item.id === parentOf(current, folders))) {
    seen.add(current.id);
    path.unshift(current);
  }
  return path;
}

// A folder's name, with its owner's when someone shared it with you. Given
// every folder, it names the folders it sits in too, such as "NC › Raleigh".
export function folderLabel(folder, folders) {
  const name = folders ? folderPath(folder, folders).map((item) => item.name).join(' › ') : folder.name;
  return folder.ownerName ? `${name} (${folder.ownerName})` : name;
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
