import React from 'react';
import { createRoot } from 'react-dom/client';
import { ThemeProvider } from './components/theme/ThemeProvider';
import App from './App';
import { installNotificationHistory } from './lib/notifyHistory';
import './styles/globals.css';
import './components/theme/tokens.css';

// Record every toast into the notification history before React mounts.
installNotificationHistory();

const container = document.getElementById('root');
if (container) {
  const root = createRoot(container);
  root.render(
    <React.StrictMode>
      <ThemeProvider>
        <App />
      </ThemeProvider>
    </React.StrictMode>
  );
}
