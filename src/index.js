import React from 'react';
import ReactDOM from 'react-dom/client';
import './index.css';
// Styles of shared components used by several lazily loaded pages. Loading
// them with the shell keeps their order the same in every page's bundle.
import './FolderCards.css';
import './ModuleToolbar.css';
import App from './App';

const root = ReactDOM.createRoot(document.getElementById('root'));
root.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
