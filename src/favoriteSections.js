// Favorites: sections a person stars to keep at the top of the sidebar (and of the
// phone navigation bar). They are a display preference, remembered in this
// browser for each account: { [userId]: [sectionId, ...] }.

export const isFavoritesByUser = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value)
  && Object.values(value).every((ids) => Array.isArray(ids) && ids.every((id) => typeof id === 'string'));

// Splits the sections the person can open into their favorites (in the order
// they were starred) and the rest (in the usual order). A starred section the
// person can no longer open is skipped.
export function splitFavorites(sections, favoriteIds) {
  const favorites = favoriteIds.map((id) => sections.find((section) => section.id === id)).filter(Boolean);
  return { favorites, others: sections.filter((section) => !favorites.includes(section)) };
}

export function toggleFavorite(favoriteIds, sectionId) {
  return favoriteIds.includes(sectionId)
    ? favoriteIds.filter((id) => id !== sectionId)
    : [...favoriteIds, sectionId];
}
