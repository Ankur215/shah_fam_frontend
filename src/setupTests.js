// jest-dom adds custom jest matchers for asserting on DOM nodes.
// allows you to do things like:
// expect(element).toHaveTextContent(/react/i)
// learn more: https://github.com/testing-library/jest-dom
import '@testing-library/jest-dom';

// ProseMirror uses layout APIs that jsdom does not implement.
Range.prototype.getClientRects = () => [];
Range.prototype.getBoundingClientRect = () => ({ left: 0, right: 0, top: 0, bottom: 0, width: 0, height: 0 });

// Components remember display choices in localStorage; start every test fresh.
afterEach(() => {
  window.localStorage.clear();
});

// Note locks use Web Crypto, which jsdom does not provide; use Node's.
const { webcrypto } = require('crypto');
const { TextEncoder: NodeTextEncoder, TextDecoder: NodeTextDecoder } = require('util');
if (!global.TextEncoder) global.TextEncoder = NodeTextEncoder;
if (!global.TextDecoder) global.TextDecoder = NodeTextDecoder;
if (!window.crypto?.subtle) {
  Object.defineProperty(window, 'crypto', { configurable: true, value: webcrypto });
}

// The Notes and Reminders tabs are switched off in the app (plannerTabs.js); most
// tests cover them, so they are on unless a test turns them off. Set before the
// app's modules load, and again before each test.
process.env.REACT_APP_NOTES_AND_REMINDERS = 'on';
beforeEach(() => {
  process.env.REACT_APP_NOTES_AND_REMINDERS = 'on';
});
