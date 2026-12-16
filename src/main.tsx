import {createRoot} from 'react-dom/client';
import './fonts.css';
import App from './App.tsx';
import './index.css';
import {installNasApiInterceptor} from './lib/nasClient';
import {applyDeviceDisplayCssVars} from './lib/deviceDisplay';
import {applyEarlyThemeCacheAtBoot} from './lib/themeDesign4';
import {applyDesign5EarlyThemeCacheAtBoot} from './lib/themeDesign5';
import {AppErrorBoundary} from './components/AppErrorBoundary';

installNasApiInterceptor();
applyDeviceDisplayCssVars();
applyEarlyThemeCacheAtBoot();
applyDesign5EarlyThemeCacheAtBoot();

createRoot(document.getElementById('root')!).render(
  <AppErrorBoundary>
    <App />
  </AppErrorBoundary>
);
