import { createRoot } from 'react-dom/client';
import { StoreProvider } from './store.tsx';
import { App } from './App.tsx';
import './styles.css';

createRoot(document.getElementById('root')!).render(<StoreProvider><App /></StoreProvider>);
