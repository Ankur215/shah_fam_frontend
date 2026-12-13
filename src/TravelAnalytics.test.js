import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import TravelAnalytics from './TravelAnalytics';
import { EMPTY_ANALYTICS, mockApi } from './travelTestFixtures';

const YEARS = [2026, 2025, 2024, 2023, 2022, 2021, 2019];
const WITH_DATA = {
  ...EMPTY_ANALYTICS, years: YEARS,
  summary: { ...EMPTY_ANALYTICS.summary, trips: 2 },
  travel: { ...EMPTY_ANALYTICS.travel, tripCount: 2 },
};
const YEAR_2025 = {
  ...WITH_DATA, year: 2025,
  firsts: { countries: ['Portugal'], cities: ['Lisbon', 'Porto'], restaurants: 3 },
};

function mockAnalytics() {
  return mockApi((url) => {
    if (url === '/api/travel/analytics?year=2025') return { data: YEAR_2025 };
    if (url.startsWith('/api/travel/analytics?year=')) {
      return { data: { ...WITH_DATA, year: Number(url.split('=')[1]), firsts: { countries: [], cities: [], restaurants: 0 } } };
    }
    if (url === '/api/travel/analytics') return { data: WITH_DATA };
    return undefined;
  });
}

const yearButtons = () => within(screen.getByRole('group', { name: 'Year' }));

afterEach(() => jest.restoreAllMocks());

test('insights show all time first, with the latest years as buttons and older ones in a menu', async () => {
  mockAnalytics();
  render(<TravelAnalytics refreshKey={0} onOpenTrip={jest.fn()} onOpenRestaurant={jest.fn()} />);
  expect(await screen.findByRole('button', { name: 'All time' })).toHaveAttribute('aria-pressed', 'true');
  expect(yearButtons().getAllByRole('button').map((button) => button.textContent))
    .toEqual(['All time', '2026', '2025', '2024', '2023', '2022']);
  expect(within(screen.getByRole('combobox', { name: 'Earlier' })).getAllByRole('option').map((option) => option.textContent))
    .toEqual(['Choose…', '2021', '2019']);
  // Printing is for one year's keepsake.
  expect(screen.queryByRole('button', { name: /Print/ })).not.toBeInTheDocument();
  expect(screen.queryByRole('heading', { name: /New in/ })).not.toBeInTheDocument();
});

test('picking a year shows what was new that year and can be printed', async () => {
  const calls = mockAnalytics();
  const print = jest.spyOn(window, 'print').mockImplementation(() => {});
  render(<TravelAnalytics refreshKey={0} onOpenTrip={jest.fn()} onOpenRestaurant={jest.fn()} />);
  fireEvent.click(await screen.findByRole('button', { name: '2025' }));

  const panel = within((await screen.findByRole('heading', { name: 'New in 2025' })).closest('section'));
  expect(panel.getByText('First time in 1 country')).toBeInTheDocument();
  expect(panel.getByText('Portugal')).toBeInTheDocument();
  expect(panel.getByText('2 new cities')).toBeInTheDocument();
  expect(panel.getByText('3 restaurants')).toBeInTheDocument();
  expect(calls.some((call) => call.url === '/api/travel/analytics?year=2025')).toBe(true);
  expect(yearButtons().getByRole('button', { name: '2025' })).toHaveAttribute('aria-pressed', 'true');

  fireEvent.click(screen.getByRole('button', { name: 'Print / Save as PDF' }));
  expect(print).toHaveBeenCalled();

  // An older year from the menu; a year with nothing new shows no panel.
  fireEvent.change(screen.getByRole('combobox', { name: 'Earlier' }), { target: { value: '2019' } });
  // While 2019 loads, 2025's firsts are not shown under a 2019 heading.
  expect(screen.queryByRole('heading', { name: /New in/ })).not.toBeInTheDocument();
  await waitFor(() => expect(calls.some((call) => call.url === '/api/travel/analytics?year=2019')).toBe(true));
  expect(await screen.findByText(/in 2019\./)).toBeInTheDocument();
  expect(screen.queryByRole('heading', { name: /New in/ })).not.toBeInTheDocument();
});
