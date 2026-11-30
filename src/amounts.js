// Adds up the `amount` field of each item per currency. Items without a usable
// non-negative amount are skipped. Returns [{ currency, amount }] sorted by
// currency, where `amount` is a two-decimal string.
export function totalAmountsByCurrency(items) {
  const totalsByCurrency = new Map();

  items.forEach((item) => {
    if (item.amount === '' || item.amount === null || item.amount === undefined) return;
    const amount = Number(item.amount);
    if (!Number.isFinite(amount) || amount < 0) return;

    const currency = String(item.currency || '').trim().toUpperCase();
    const cents = Math.round(amount * 100);
    totalsByCurrency.set(currency, (totalsByCurrency.get(currency) || 0) + cents);
  });

  return [...totalsByCurrency.entries()]
    .sort(([firstCurrency], [secondCurrency]) => firstCurrency.localeCompare(secondCurrency))
    .map(([currency, cents]) => ({ currency, amount: (cents / 100).toFixed(2) }));
}
