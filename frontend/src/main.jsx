import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles/tokens.css';
import './styles/global.css';
import './styles/marketing.css';
import './styles/workspace.css';
import App from './App.jsx';
import { initPerfMonitoring } from './lib/perfVitals';

initPerfMonitoring();

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>
);
