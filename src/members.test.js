import { memberFullName } from './members';

test('joins first and last name', () => {
  expect(memberFullName({ firstName: 'Asha', lastName: 'Shah' })).toBe('Asha Shah');
});

test('omits a missing or empty last name without trailing spaces', () => {
  expect(memberFullName({ firstName: 'Asha', lastName: '' })).toBe('Asha');
  expect(memberFullName({ firstName: 'Asha', lastName: null })).toBe('Asha');
  expect(memberFullName({ firstName: 'Asha' })).toBe('Asha');
});
