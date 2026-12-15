import { lazy } from 'react';

// Loaded the first time the page is opened (App renders them inside Suspense).
const DocumentsVault = lazy(() => import('./DocumentsVault'));
const Expenses = lazy(() => import('./Expenses'));

// Self-contained modules: a page component that needs no props from App.
// To add one:
//   1. add its section (id, label, icon, accessPages, pages, standalone: true) to SECTIONS in sections.js
//   2. add { page, Component, search } below. `search` puts the module in "Search everything"
//      automatically: { url, listKey?, describe(record) -> { title, detail, text: [...searchable], query? } }
//   3. add its page name to API_ACCESS_PREFIXES (backend app/access.py) and the
//      account access-page list
// App.js then handles access checks, the first-page fallback, sidebar opening
// and rendering from this list, so it needs no other change.
// (Expenses is the exception: App renders it itself, to add the Gifts and
// Charity tabs.)
export const STANDALONE_MODULES = [
  {
    page: 'expenses',
    Component: Expenses,
    search: {
      // Transactions are paged (200 is the server cap) and returned as { transactions: [...] }.
      url: '/api/expenses?per_page=200',
      listKey: 'transactions',
      describe: (item) => ({
        title: item.title,
        detail: [{ income: 'Earning', saving: 'Saving' }[item.kind], item.category, item.date].filter(Boolean).join(' · '),
        text: [item.title, item.category, item.subcategory, item.merchant, item.paymentMethod, item.notes,
          item.description, ...(item.tags || [])],
        query: item.title,
      }),
    },
  },
  {
    page: 'documents',
    Component: DocumentsVault,
    search: {
      // The vault list is paged (100 is the server cap) and returned as { documents: [...] }.
      url: '/api/documents?per_page=100',
      listKey: 'documents',
      describe: (item) => ({
        title: item.name,
        detail: [item.category, item.description].filter(Boolean).join(' · '),
        text: [item.name, item.description, item.category, item.issuingOrganization, ...(item.tags || [])],
        query: item.name,
      }),
    },
  },
];

export const standaloneModule = (page) => STANDALONE_MODULES.find((module) => module.page === page);
