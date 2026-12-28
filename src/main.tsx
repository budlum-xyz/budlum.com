import React from 'react';
import { createRoot, hydrateRoot } from 'react-dom/client';
import '@fontsource/bricolage-grotesque/400.css';
import '@fontsource/bricolage-grotesque/500.css';
import './look/look.css';
import './styles.css';
import './look/parts.css';
import './look/pointer.css';
// The styles of a page come with it, after those of all of them.
import { App } from './App';

const container = document.getElementById('root');
if (!container) throw new Error('The application root is missing.');
const application = <React.StrictMode><App /></React.StrictMode>;
if (container.hasChildNodes()) hydrateRoot(container, application);
else createRoot(container).render(application);
