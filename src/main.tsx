import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import {installNasApiInterceptor} from './lib/nasClient';

installNasApiInterceptor();

createRoot(document.getElementById('root')!).render(<App />);
