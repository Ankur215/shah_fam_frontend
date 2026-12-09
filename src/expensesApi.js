// API calls and shared constants for the Expenses module (see Expenses.js).
import { API_URL, apiJson, apiJsonMutation } from './api';
import { localDateString } from './dates';

export const EXPENSES_URL = `${API_URL}/api/expenses`;
export const CATEGORIES_URL = `${API_URL}/api/expense-categories`;
// A key for the drawn wallet (see BadgeGlyph in icons.js).
export const EXPENSES_ICON = '👛';
export const EXPENSES_COLOR = 'yellow';

// The three kinds of transaction, each with its own tab. Earnings are stored
// as kind "income". Savings are money set aside: never counted as spending.
export const KIND_ORDER = ['income', 'saving', 'expense'];
export const KINDS = {
  income: {
    label: 'Earning', plural: 'Earnings', title: 'What it was', placeholder: 'e.g. March salary',
    missingTitle: 'Enter what the earning was.', date: 'Received on', by: 'Received by', source: 'Source',
    method: 'Paid into', done: 'Received', total: 'Earned', sign: '+',
  },
  saving: {
    label: 'Saving', plural: 'Savings', title: 'What for', placeholder: 'e.g. Emergency fund top-up',
    missingTitle: 'Enter what the saving was for.', date: 'Date', by: 'Saved by', source: 'Saved in',
    method: 'Paid from', done: 'Saved', total: 'Saved', sign: '',
  },
  expense: {
    label: 'Expense', plural: 'Expenses', title: 'What for', placeholder: 'e.g. Weekly groceries',
    missingTitle: 'Enter what it was for.', date: 'Date', by: 'Paid by', source: 'Merchant / vendor',
    method: 'Payment method', done: 'Paid', total: 'Spent', sign: '',
  },
};

export const PAYMENT_METHODS = ['Cash', 'Credit Card', 'Debit Card', 'Bank Transfer', 'Digital Wallet', 'Check', 'Other'];
export const SCOPE_LABELS = { personal: 'Just me', family: 'Whole family', members: 'Selected members' };
export const STATUS_LABELS = { paid: 'Paid', pending: 'Pending' };
export const REIMBURSEMENT_LABELS = { none: 'Not reimbursable', pending: 'Awaiting reimbursement', reimbursed: 'Reimbursed' };
export const SORT_LABELS = {
  newest: 'Newest first', oldest: 'Oldest first', amount_desc: 'Highest amount', amount_asc: 'Lowest amount',
  category: 'Category', merchant: 'Merchant',
};
// Fixed colors for earnings, savings and expenses, validated together for
// color-vision deficiencies (savings/expenses sit in the 6-8 CVD band, so the
// chart also keeps a fixed bar order, legend, tooltip and table). They do not
// follow the family theme, so they never clash with it.
export const SERIES_COLORS = { income: '#2a7db8', saving: '#2b7a4b', expense: '#d1702a' };

// Query-string from a filter object, leaving out empty values.
export function queryString(params) {
  const search = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '' && value !== false) search.set(key, value);
  });
  const text = search.toString();
  return text ? `?${text}` : '';
}

export const fetchTransactions = (params) => apiJson(`${EXPENSES_URL}${queryString(params)}`);
export const fetchSummary = (params) => apiJson(`${EXPENSES_URL}/summary${queryString(params)}`);
export const fetchTransaction = (id) => apiJson(`${EXPENSES_URL}/${id}`);
export const fetchCategories = () => apiJson(CATEGORIES_URL);
export const saveTransaction = (id, payload) => apiJsonMutation(id ? `${EXPENSES_URL}/${id}` : EXPENSES_URL,
  id ? 'PUT' : 'POST', payload);
export const patchTransaction = (id, payload) => apiJsonMutation(`${EXPENSES_URL}/${id}`, 'PATCH', payload);
// A copy dated today, or on `date` (YYYY-MM-DD) when given.
export const duplicateTransaction = (id, date) => (date
  ? apiJsonMutation(`${EXPENSES_URL}/${id}/duplicate`, 'POST', { date })
  : apiJson(`${EXPENSES_URL}/${id}/duplicate`, { method: 'POST' }));
export const deleteTransaction = (id) => apiJson(`${EXPENSES_URL}/${id}`, { method: 'DELETE' });
export const removeReceipt = (id) => apiJson(`${EXPENSES_URL}/${id}/receipt`, { method: 'DELETE' });
export const receiptUrl = (id, download = false) => `${EXPENSES_URL}/${id}/receipt${download ? '?download=1' : ''}`;

// Month helpers on "YYYY-MM" strings, so time zones never shift a month.
export const monthOf = (date) => date.slice(0, 7);
export const thisMonth = () => monthOf(localDateString());
export function shiftMonth(month, by) {
  const [year, number] = month.split('-').map(Number);
  const index = year * 12 + number - 1 + by;
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, '0')}`;
}
export function monthRange(month) {
  const [year, number] = month.split('-').map(Number);
  const last = new Date(Date.UTC(year, number, 0)).getUTCDate();
  return { from: `${month}-01`, to: `${month}-${String(last).padStart(2, '0')}` };
}
export function monthLabel(month, style = 'long') {
  const [year, number] = month.split('-').map(Number);
  return new Intl.DateTimeFormat('en', { month: style, year: style === 'long' ? 'numeric' : undefined, timeZone: 'UTC' })
    .format(new Date(Date.UTC(year, number - 1, 1)));
}

// Every category and subcategory by id, for labels and pickers.
export function flattenCategories(tree) {
  const byId = new Map();
  KIND_ORDER.forEach((kind) => (tree?.[kind] || []).forEach((category) => {
    byId.set(category.id, category);
    (category.subcategories || []).forEach((sub) => byId.set(sub.id, { ...sub, parent: category }));
  }));
  return byId;
}
