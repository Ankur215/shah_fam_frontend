# Run the frontend

Start the Flask API first, then run:

```sh
npm install
npm start
```

The development server proxies `/api` requests to `http://localhost:5001`.
For a separately hosted API, set `REACT_APP_API_URL` to its origin before
building the frontend.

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
