import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { installKordaMobileBridgeIfNeeded } from './mobile/kordaAndroidBridge';
import './index.css';

installKordaMobileBridgeIfNeeded();

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
