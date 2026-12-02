import { memberFullName } from './members';

test('joins first and last name', () => {
  expect(memberFullName({ firstName: 'Asha', lastName: 'Shah' })).toBe('Asha Shah');
});

test('omits a missing or empty last name without trailing spaces', () => {
  expect(memberFullName({ firstName: 'Asha', lastName: '' })).toBe('Asha');
  expect(memberFullName({ firstName: 'Asha', lastName: null })).toBe('Asha');
  expect(memberFullName({ firstName: 'Asha' })).toBe('Asha');
});

test('describes life years and the next birthday', () => {
  const { memberYears, daysUntilBirthday, memberInitials } = require('./members');
  expect(memberYears({ dateOfBirth: '1950-03-04', dateOfDeath: '2020-01-02', isDeceased: true })).toBe('1950 – 2020');
  expect(memberYears({ dateOfBirth: '1990-05-06' })).toBe('Born 1990');
  expect(memberYears({ isDeceased: true })).toBe('In memory');
  expect(memberYears({})).toBe('');
  expect(memberInitials({ firstName: 'asha', lastName: 'shah' })).toBe('AS');
  const today = new Date(2026, 11, 2);
  expect(daysUntilBirthday({ dateOfBirth: '1990-12-02' }, today)).toBe(0);
  expect(daysUntilBirthday({ dateOfBirth: '1990-12-12' }, today)).toBe(10);
  expect(daysUntilBirthday({ dateOfBirth: '1990-01-01' }, today)).toBe(30);
  expect(daysUntilBirthday({ dateOfBirth: '1990-12-12', isDeceased: true }, today)).toBeNull();
  expect(daysUntilBirthday({}, today)).toBeNull();
});
