const DATE_FORMATTER = new Intl.DateTimeFormat('en', {
  month: 'short',
  day: 'numeric',
  year: 'numeric',
  timeZone: 'UTC',
});

export function localDateString(date = new Date()) {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

export function formatDate(date) {
  return DATE_FORMATTER.format(new Date(`${date}T00:00:00Z`));
}

// The next time a YYYY-MM-DD date comes round on or after `today`: the date
// itself if it does not repeat or is still ahead, otherwise this year's or next
// year's anniversary. A 29 February falls on the 28th in other years.
export function nextDate(date, yearly, today = localDateString(new Date())) {
  if (!yearly || date > today) return date;
  const [, month, day] = date.split('-').map(Number);
  const occurrence = (year) => {
    const lastDay = new Date(year, month, 0).getDate();
    return `${year}-${String(month).padStart(2, '0')}-${String(Math.min(day, lastDay)).padStart(2, '0')}`;
  };
  const year = Number(today.slice(0, 4));
  const thisYear = occurrence(year);
  return thisYear < today ? occurrence(year + 1) : thisYear;
}
