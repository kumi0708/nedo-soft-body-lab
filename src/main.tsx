import { createRoot } from 'react-dom/client';
import { App } from './app/App.tsx';
import './styles.css';

// StrictMode は開発時に effect を二重実行し WebGPU デバイスを二重初期化するため使用しない。
createRoot(document.getElementById('root')!).render(<App />);
