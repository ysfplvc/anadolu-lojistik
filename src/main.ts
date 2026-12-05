import './ui/theme.css';
import { mountApp } from './ui/app';

mountApp(document.getElementById('app')!);

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {
      // Çevrimdışı önbellek kaydı desteklenmiyorsa sessiz geç
    });
  });
}
