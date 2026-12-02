// Money display and the currency field shared by Gifts and Charity.
import { totalAmountsByCurrency } from './amounts';

export const COMMON_CURRENCIES = ['USD', 'EUR', 'GBP', 'INR', 'CAD', 'AUD', 'AED', 'SGD', 'JPY', 'CNY', 'NZD', 'CHF', 'ZAR', 'MXN', 'BRL'];
const LAST_CURRENCY_KEY = 'giving-last-currency';

// "$1,250.00" / "₹10,000.00"; falls back to "1,250.00 XYZ" or a plain number.
export function formatMoney(amount, currency) {
  const value = Number(amount);
  if (!Number.isFinite(value)) return '';
  const code = String(currency || '').trim().toUpperCase();
  if (code) {
    try {
      return new Intl.NumberFormat(undefined, { style: 'currency', currency: code }).format(value);
    } catch {
      return `${value.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${code}`;
    }
  }
  return value.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

// Totals per currency, e.g. "$550.00 · ₹10,000.00", or '' when nothing has an amount.
export function formatTotals(items) {
  return totalAmountsByCurrency(items).map(({ currency, amount }) => formatMoney(amount, currency)).join(' · ');
}

export function lastUsedCurrency() {
  try {
    return window.localStorage.getItem(LAST_CURRENCY_KEY) || 'USD';
  } catch {
    return 'USD';
  }
}

export function rememberCurrency(currency) {
  if (!currency) return;
  try {
    window.localStorage.setItem(LAST_CURRENCY_KEY, currency);
  } catch {
    // Storage unavailable: the default stays USD.
  }
}

// Three-letter code with suggestions; new entries start with the last code used.
export function CurrencyField({ id, defaultValue }) {
  const listId = `${id}-options`;
  return <label>
    <span>Currency</span>
    <input
      name="currency"
      maxLength="3"
      placeholder="USD"
      aria-label="Currency code"
      autoComplete="off"
      list={listId}
      defaultValue={defaultValue}
      onBlur={(event) => { event.target.value = event.target.value.trim().toUpperCase(); }}
    />
    <datalist id={listId}>
      {COMMON_CURRENCIES.map((code) => <option key={code} value={code} />)}
    </datalist>
  </label>;
}
