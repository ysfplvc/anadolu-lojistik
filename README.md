# Anadolu Lojistik (v1.0.0)

Türkiye karayolu koridorlarında geçen, serbest şoförlükten ulusal lojistik ağına uzanan gerçek zamanlı 2D lojistik ve filo yönetimi simülasyonu.

## Geliştirme Komutları

```bash
npm install        # Bağımlılıkları kur
npm run dev        # Yerel geliştirme sunucusu (http://localhost:5173)
npm test           # Birim testlerini çalıştır (Vitest)
npm run balance    # 5 yıllık grafiksiz ekonomi/denge bot koşucusu
npm run build      # Üretim derlemesi (dist/ klasörüne çıkar)
npm run preview    # Üretim derlemesini yerel olarak önizle
```

## Ücretsiz Yayınlama (GitHub Pages veya Cloudflare Pages)

1. `npm run build` komutunu çalıştır. Çıktı `dist/` klasöründe statik site olarak oluşur.
2. **Cloudflare Pages (En Hızlı):** `dist/` klasörünü Cloudflare Pages arayüzüne sürükle-bırak ile yükle; saniyeler içinde HTTPS bağlantısı ve PWA desteği aktif olur.
3. **GitHub Pages:** Depoyu GitHub'a yükleyip Settings → Pages üzerinden `dist/` çıktısını yayınlayabilirsin (`vite.config.ts` içinde `base: './'` hazır ayarlıdır).

## Telefona Uygulama Gibi Kurma (PWA)

Siteyi HTTPS üzerinden telefondan açtığında:
- **Android (Chrome):** Üst çubuktaki **📲** butonuna veya tarayıcı menüsünden **"Uygulamayı yükle / Ana ekrana ekle"** seçeneğine dokun.
- **iOS (Safari):** Paylaş düğmesi → **"Ana Ekrana Ekle"**.
