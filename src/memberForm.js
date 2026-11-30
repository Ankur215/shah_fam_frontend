// Family member form constants and validation shared by App and MemberFormDialog.
import { localDateString as getLocalDateString } from './dates';
export const PHONE_CHARACTERS_PATTERN = /^[\d\s().-]+$/;
export const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const DEFAULT_COUNTRY = 'IN';
export const GUJARATI_BIRTHDAY_MONTHS = [
  'Kartak',
  'Magshar',
  'Posh',
  'Maha',
  'Fagan',
  'Chaitra',
  'Vaishakh',
  'Jeth',
  'Ashadh',
  'Shravan',
  'Bhadarvo',
  'Aaso',
];
export const GUJARATI_TITHI_NAMES = [
  'Ekam',
  'Bij',
  'Trij',
  'Choth',
  'Pancham',
  'Chhath',
  'Satam',
  'Atham',
  'Nom',
  'Dasham',
  'Agiyaras',
  'Baras',
  'Teras',
  'Chaudas',
];
export const COUNTRIES = [
  { value: 'IN', name: 'India', dialingCode: '+91' },
  { value: 'US', name: 'United States', dialingCode: '+1' },
  { value: 'CA', name: 'Canada', dialingCode: '+1' },
  { value: 'GB', name: 'United Kingdom', dialingCode: '+44' },
  { value: 'AU', name: 'Australia', dialingCode: '+61' },
  { value: 'NZ', name: 'New Zealand', dialingCode: '+64' },
  { value: 'PK', name: 'Pakistan', dialingCode: '+92' },
  { value: 'NP', name: 'Nepal', dialingCode: '+977' },
  { value: 'BD', name: 'Bangladesh', dialingCode: '+880' },
  { value: 'LK', name: 'Sri Lanka', dialingCode: '+94' },
  { value: 'AE', name: 'United Arab Emirates', dialingCode: '+971' },
  { value: 'SG', name: 'Singapore', dialingCode: '+65' },
  { value: 'MY', name: 'Malaysia', dialingCode: '+60' },
  { value: 'CN', name: 'China', dialingCode: '+86' },
  { value: 'JP', name: 'Japan', dialingCode: '+81' },
  { value: 'DE', name: 'Germany', dialingCode: '+49' },
  { value: 'FR', name: 'France', dialingCode: '+33' },
  { value: 'IE', name: 'Ireland', dialingCode: '+353' },
  { value: 'SA', name: 'Saudi Arabia', dialingCode: '+966' },
  { value: 'QA', name: 'Qatar', dialingCode: '+974' },
  { value: 'ZA', name: 'South Africa', dialingCode: '+27' },
];

export function getPhoneParts(phone = '') {
  const normalizedPhone = typeof phone === 'string' ? phone : '';
  const country = COUNTRIES.find(({ dialingCode }) =>
    normalizedPhone.startsWith(dialingCode)
  );
  return country
    ? {
        country: country.value,
        countryCode: country.dialingCode,
        phoneNumber: normalizedPhone.slice(country.dialingCode.length).trim(),
      }
    : { country: '', countryCode: '', phoneNumber: normalizedPhone };
}

export function validateMember(member, countryCode, phoneNumber) {
  const errors = {};
  const firstName = member.firstName.trim();
  const lastName = member.lastName.trim();
  const email = member.email.trim();
  const today = getLocalDateString();

  if (phoneNumber && !countryCode) {
    errors.country = 'Choose a country to add its calling code.';
  }
  if (!firstName) {
    errors.firstName = 'First name is required.';
  } else if (firstName.length > 100) {
    errors.firstName = 'First name must be 100 characters or fewer.';
  }
  if (lastName.length > 100) {
    errors.lastName = 'Last name must be 100 characters or fewer.';
  }
  if (phoneNumber) {
    const digitCount = phoneNumber.replace(/\D/g, '').length;
    if (
      member.phone.length > 30 ||
      !PHONE_CHARACTERS_PATTERN.test(phoneNumber) ||
      digitCount < 7 ||
      digitCount > 15
    ) {
      errors.phone = 'Enter a phone number with 7–15 digits and no more than 30 characters.';
    }
  }
  if (email && (email.length > 255 || !EMAIL_PATTERN.test(email))) {
    errors.email = 'Enter a valid email address (up to 255 characters).';
  }
  if (member.dateOfBirth && member.dateOfBirth > today) {
    errors.dateOfBirth = 'Birthday cannot be in the future.';
  }
  if (member.dateOfDeath && member.dateOfDeath > today) {
    errors.dateOfDeath = 'Death date cannot be in the future.';
  }
  if (
    member.dateOfBirth &&
    member.dateOfDeath &&
    member.dateOfDeath < member.dateOfBirth
  ) {
    errors.dateOfDeath = 'Death date cannot be before the birthday.';
  }
  const hasGujaratiBirthday =
    member.gujaratiBirthdayMonth ||
    member.gujaratiBirthdayPaksha ||
    member.gujaratiBirthdayTithi;
  if (hasGujaratiBirthday && !member.gujaratiBirthdayMonth) {
    errors.gujaratiBirthdayMonth = 'Choose a month for the Gujarati birthday.';
  }
  if (hasGujaratiBirthday && !member.gujaratiBirthdayPaksha) {
    errors.gujaratiBirthdayPaksha = 'Choose Sud or Vad for the Gujarati birthday.';
  }
  if (hasGujaratiBirthday && !member.gujaratiBirthdayTithi) {
    errors.gujaratiBirthdayTithi = 'Choose a tithi for the Gujarati birthday.';
  }
  if (
    (member.gujaratiBirthdayPaksha === 'Sud' && member.gujaratiBirthdayTithi === 'Amas') ||
    (member.gujaratiBirthdayPaksha === 'Vad' && member.gujaratiBirthdayTithi === 'Poonam')
  ) {
    errors.gujaratiBirthdayTithi = 'Choose a tithi that matches the selected paksha.';
  }
  const hasGujaratiDeathTithi =
    member.gujaratiDeathMonth ||
    member.gujaratiDeathPaksha ||
    member.gujaratiDeathTithi;
  if (hasGujaratiDeathTithi && !member.gujaratiDeathMonth) {
    errors.gujaratiDeathMonth = 'Choose a month for the Gujarati death tithi.';
  }
  if (hasGujaratiDeathTithi && !member.gujaratiDeathPaksha) {
    errors.gujaratiDeathPaksha = 'Choose Sud or Vad for the Gujarati death tithi.';
  }
  if (hasGujaratiDeathTithi && !member.gujaratiDeathTithi) {
    errors.gujaratiDeathTithi = 'Choose a tithi for the Gujarati death date.';
  }
  if (
    (member.gujaratiDeathPaksha === 'Sud' && member.gujaratiDeathTithi === 'Amas') ||
    (member.gujaratiDeathPaksha === 'Vad' && member.gujaratiDeathTithi === 'Poonam')
  ) {
    errors.gujaratiDeathTithi = 'Choose a tithi that matches the selected paksha.';
  }
  const hasGujaratiAnniversaryTithi =
    member.gujaratiAnniversaryMonth ||
    member.gujaratiAnniversaryPaksha ||
    member.gujaratiAnniversaryTithi;
  if (hasGujaratiAnniversaryTithi && !member.gujaratiAnniversaryMonth) {
    errors.gujaratiAnniversaryMonth =
      'Choose a month for the Gujarati wedding anniversary.';
  }
  if (hasGujaratiAnniversaryTithi && !member.gujaratiAnniversaryPaksha) {
    errors.gujaratiAnniversaryPaksha =
      'Choose Sud or Vad for the Gujarati wedding anniversary.';
  }
  if (hasGujaratiAnniversaryTithi && !member.gujaratiAnniversaryTithi) {
    errors.gujaratiAnniversaryTithi =
      'Choose a tithi for the Gujarati wedding anniversary.';
  }
  if (
    (member.gujaratiAnniversaryPaksha === 'Sud' &&
      member.gujaratiAnniversaryTithi === 'Amas') ||
    (member.gujaratiAnniversaryPaksha === 'Vad' &&
      member.gujaratiAnniversaryTithi === 'Poonam')
  ) {
    errors.gujaratiAnniversaryTithi =
      'Choose a tithi that matches the selected paksha.';
  }
  if (member.relationship.length > 50) {
    errors.relationship = 'Relationship must be 50 characters or fewer.';
  }
  if (member.gender.length > 50) {
    errors.gender = 'Gender must be 50 characters or fewer.';
  }
  if (member.address.trim().length > 255) {
    errors.address = 'Address must be 255 characters or fewer.';
  }

  return errors;
}
