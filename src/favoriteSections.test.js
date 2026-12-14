import { isFavoritesByUser, splitFavorites, toggleFavorite } from './favoriteSections';

const SECTIONS = [{ id: 'family' }, { id: 'notes' }, { id: 'travel' }, { id: 'medical' }];

test('favorites come first in the order they were starred, the rest keep their order', () => {
  const { favorites, others } = splitFavorites(SECTIONS, ['travel', 'family']);
  expect(favorites.map((section) => section.id)).toEqual(['travel', 'family']);
  expect(others.map((section) => section.id)).toEqual(['notes', 'medical']);
});

test('a starred section the person can no longer open is skipped', () => {
  const { favorites, others } = splitFavorites(SECTIONS.filter((section) => section.id !== 'medical'), ['medical', 'notes']);
  expect(favorites.map((section) => section.id)).toEqual(['notes']);
  expect(others.map((section) => section.id)).toEqual(['family', 'travel']);
});

test('toggling stars a section at the end and unstars it again', () => {
  expect(toggleFavorite(['family'], 'travel')).toEqual(['family', 'travel']);
  expect(toggleFavorite(['family', 'travel'], 'family')).toEqual(['travel']);
});

test('only a map of account ids to section id lists is accepted from storage', () => {
  expect(isFavoritesByUser({ 1: ['family'], 2: [] })).toBe(true);
  expect(isFavoritesByUser(['family'])).toBe(false);
  expect(isFavoritesByUser({ 1: 'family' })).toBe(false);
  expect(isFavoritesByUser({ 1: [3] })).toBe(false);
  expect(isFavoritesByUser(null)).toBe(false);
});
