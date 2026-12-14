# Run the frontend

Start the Flask API first, then run:

```sh
npm install
npm start
```

The development server proxies `/api` requests to `http://localhost:5001`.
For a separately hosted API, set `REACT_APP_API_URL` to its origin before
building the frontend.

## Using the family space

Open **Help** from the account menu for an in-app guide to navigation, sections,
sharing, reminders, locked notes, and family appearance. **Your access** shows
which sections your account can open.

## Daily Planner tabs

The Daily Planner opens on **Notebook**: notebooks made of foldable sections,
some for text and some for reminders (with due dates, repeats and
notifications). It opens on **Today**: the reminders due or overdue in every
notebook, grouped by notebook, with the next 7 days folded below. A new
notebook starts with a Notes and a Reminders section, or from a template
(person, trip, project). Clicking a reminder notification opens its tab. Notebooks can be pinned (the **Pinned** tab), duplicated, shared
with chosen people (their reminders are shared with them) and restored from
**Trash**.

The separate **Notes** and **Reminders** tabs are switched off. Your notes,
reminders and shares are kept. To show the tabs again, add this line to
`.env.local` (or the build environment) and restart `npm start` or rebuild:

```sh
REACT_APP_NOTES_AND_REMINDERS=on
```

While they are off, reminders in lists do not notify; reminders in notebooks do.
The switch lives in `src/plannerTabs.js`.

## Run the tests and lint

```sh
CI=true npm test -- --watchAll=false
npx eslint src
```

Without `CI=true`, `npm test` starts in interactive watch mode.

Test files (`*.test.js`) turn off the `testing-library/no-node-access` and
`testing-library/no-container` lint rules (see `eslintConfig` in
`package.json`). Several tests deliberately check page structure that has no
accessible equivalent, such as element order inside a record, CSS state
classes, and text nodes the rich-text editor needs for selection. Prefer
Testing Library queries (`getByRole`, `getByLabelText`, …) in new tests.
