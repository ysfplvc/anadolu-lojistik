const params = new URLSearchParams(window.location.search);
const useClassic = params.get('ui') === 'classic';
const root = document.getElementById('app')!;

async function bootstrap(): Promise<void> {
  if (useClassic) {
    await import('./ui/theme.css');
    const { mountApp } = await import('./ui/app');
    mountApp(root);
  } else {
    await import('./ui/modern.css');
    const { mountModernApp } = await import('./ui/modernApp');
    mountModernApp(root);
  }
}

void bootstrap();

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {
      // Çevrimdışı önbellek kaydı desteklenmiyorsa sessiz geç
    });
  });
}
