import { computeRelationships, defaultPerspectiveId, relationshipText } from './kinship';

// A three-generation family around "Me" (id 1):
//   Grandpa(10)+Grandma(11)
//      ├── Dad(2)+Mom(3)                  ├── Uncle(20)+AuntInLaw(21)
//      │     ├── Me(1)+Wife(4)            │     └── Cousin(22)+CousinWife(23)
//      │     │     └── Son(5)+DIL(6)      │            └── CousinKid(24)
//      │     │           └── GrandD(7)
//      │     └── Sister(8)+BIL(9)
//      │           └── Niece(12)
//   WifeFather(30)+WifeMother(31) → Wife(4), WifeBrother(32)+WifeBrotherWife(33)
const person = (id, gender, parentIds = [], spouseIds = [], extra = {}) => ({
  id, firstName: `P${id}`, gender, parentIds, spouseIds, ...extra,
});
const family = [
  person(10, 'Male', [], [11]), person(11, 'Female', [], [10]),
  person(2, 'Male', [10, 11], [3]), person(3, 'Female', [], [2]),
  person(20, 'Male', [10, 11], [21]), person(21, 'Female', [], [20]),
  person(22, 'Male', [20, 21], [23]), person(23, 'Female', [], [22]),
  person(24, 'Female', [22, 23]),
  person(1, 'Male', [2, 3], [4], { relationship: 'Self' }),
  person(4, 'Female', [30, 31], [1]),
  person(5, 'Male', [1, 4], [6]), person(6, 'Female', [], [5]),
  person(7, 'Female', [5, 6]),
  person(8, 'Female', [2, 3], [9]), person(9, 'Male', [], [8]),
  person(12, 'Female', [8, 9]),
  person(30, 'Male', [], [31]), person(31, 'Female', [], [30]),
  person(32, 'Male', [30, 31], [33]), person(33, 'Female', [], [32]),
];

test('names blood relatives, spouses, and in-laws from the tree links', () => {
  const labels = computeRelationships(family, 1);
  expect(Object.fromEntries(labels)).toEqual({
    1: 'You',
    2: 'Father', 3: 'Mother', 10: 'Grandfather', 11: 'Grandmother',
    20: 'Uncle', 21: 'Aunt', 22: 'Cousin', 23: "Cousin's wife", 24: 'Cousin once removed',
    4: 'Wife', 5: 'Son', 6: 'Daughter-in-law', 7: 'Granddaughter',
    8: 'Sister', 9: 'Brother-in-law', 12: 'Niece',
    30: 'Father-in-law', 31: 'Mother-in-law', 32: 'Brother-in-law',
    33: "Wife's brother's wife",
  });
});

test('labels change with the point of view', () => {
  const labels = computeRelationships(family, 7);
  expect(labels.get(1)).toBe('Grandfather');
  expect(labels.get(10)).toBe('Great-great-grandfather');
  expect(labels.get(8)).toBe('Great-aunt');
  expect(labels.get(4)).toBe('Grandmother');
  expect(computeRelationships(family, 12).get(7)).toBe('Cousin once removed');
  expect(computeRelationships(family, 24).get(7)).toBe('Second cousin once removed');
});

test('uses neutral words without a gender and handles step, half, and great relatives', () => {
  const members = [
    person(1, '', [2, 3]),
    person(2, '', [], [3, 4]), person(3, 'Female', [], [2]), person(4, 'Female', [], [2]),
    person(5, 'Male', [2, 4]),
    person(6, '', [4]),
    person(7, 'Non-binary', [1]), person(8, 'Male', [7]), person(9, 'Female', [8]),
  ];
  const labels = computeRelationships(members, 1);
  expect(labels.get(2)).toBe('Parent');
  expect(labels.get(4)).toBe('Stepmother');
  expect(labels.get(5)).toBe('Half-brother');
  expect(labels.get(7)).toBe('Child');
  expect(labels.get(8)).toBe('Grandson');
  expect(labels.get(9)).toBe('Great-granddaughter');
  // Stepmother's child from elsewhere: only reachable through links.
  expect(labels.get(6)).toBe("Parent's wife's child");
});

test('leaves unconnected people out and falls back to saved labels', () => {
  const members = [person(1, 'Male', [], [], { relationship: 'Self' }), person(2, 'Female', [], [], { relationship: 'Cousin' })];
  const labels = computeRelationships(members, 1);
  expect(labels.has(2)).toBe(false);
  expect(relationshipText(members[1], labels)).toBe('Cousin');
  expect(relationshipText(person(3, ''), labels)).toBe('Family member');
  expect(defaultPerspectiveId(members)).toBe(1);
  expect(computeRelationships(members, null).size).toBe(0);
});

test('ignores links to missing people and cycles without crashing', () => {
  const members = [person(1, 'Male', [2, 99]), person(2, 'Male', [1], [1, 98])];
  const labels = computeRelationships(members, 1);
  expect(labels.get(1)).toBe('You');
  expect(labels.has(2)).toBe(true);
});

test('lists direct relatives and a person’s whole line', () => {
  const { buildFamilyIndex, directRelatives, lineageIds } = require('./kinship');
  const index = buildFamilyIndex(family);
  const mine = directRelatives(index, 1);
  expect(mine.parents.sort()).toEqual([2, 3]);
  expect(mine.spouses).toEqual([4]);
  expect(mine.children).toEqual([5]);
  expect(mine.siblings).toEqual([8]);
  const line = lineageIds(index, 1);
  // Self, wife, ancestors, descendants and their spouses...
  [1, 4, 2, 3, 10, 11, 5, 6, 7].forEach((id) => expect(line.has(id)).toBe(true));
  // ...but not side branches such as a sister, uncle, or in-laws.
  [8, 20, 22, 30, 32].forEach((id) => expect(line.has(id)).toBe(false));
});

test('"you" is the member with your email, never someone else\'s Self member', () => {
  const members = [
    { id: 1, firstName: 'Asha', relationship: 'Self', email: 'asha@example.com', parentIds: [], spouseIds: [] },
    { id: 2, firstName: 'Ravi', email: 'ravi@example.com', parentIds: [], spouseIds: [] },
  ];
  expect(defaultPerspectiveId(members, 'ASHA@example.com')).toBe(1);
  expect(defaultPerspectiveId(members, 'ravi@example.com')).toBe(2);
  // Asha's Self member is not the point of view for an account with no member.
  expect(defaultPerspectiveId(members, 'other@example.com')).toBeNull();
});
