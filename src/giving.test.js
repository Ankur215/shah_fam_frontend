import { toCsv } from './csv';
import { occasionIcon, workType, yearsOf } from './giving';
import { formatMoney, formatTotals } from './money';

test('picks an occasion icon from common words', () => {
  expect(occasionIcon('Birthday')).toBe('🎂');
  expect(occasionIcon('', 'Bday cake')).toBe('🎂');
  expect(occasionIcon('Wedding reception')).toBe('💍');
  expect(occasionIcon('25th anniversary')).toBe('🥂');
  expect(occasionIcon('Housewarming')).toBe('🏡');
  expect(occasionIcon('Baby shower')).toBe('👶');
  expect(occasionIcon('Just because')).toBe('🎁');
  expect(workType('Volunteering').icon).toBe('🤝');
  expect(workType('Something new').value).toBe('Other');
});

test('formats money per currency and totals mixed currencies', () => {
  expect(formatMoney('1250', 'USD')).toBe('$1,250.00');
  expect(formatMoney('10000', 'INR')).toBe('₹10,000.00');
  expect(formatMoney('12.5', 'XYZ')).toMatch(/12\.50/);
  expect(formatMoney('7', '')).toBe('7.00');
  expect(formatMoney('abc', 'USD')).toBe('');
  expect(formatTotals([
    { amount: '10', currency: 'USD' }, { amount: '5.5', currency: 'usd' }, { amount: '100', currency: 'INR' },
    { amount: '', currency: 'USD' },
  ])).toBe('₹100.00 · $15.50');
  expect(formatTotals([{ amount: '' }])).toBe('');
});

test('lists years newest first and builds CSV safely', () => {
  expect(yearsOf([{ d: '2024-01-01' }, { d: '2026-05-01' }, { d: '2024-12-01' }, { d: '' }], 'd'))
    .toEqual(['2026', '2024']);
  expect(toCsv(['Name', 'Note'], [['Asha', 'Said "hi", then left'], ['Ravi', 'Line1\nLine2'], ['Mira', null]]))
    .toBe('Name,Note\r\nAsha,"Said ""hi"", then left"\r\nRavi,"Line1\nLine2"\r\nMira,');
});
