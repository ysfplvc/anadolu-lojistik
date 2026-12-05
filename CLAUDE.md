# ANADOLU LOJİSTİK — Geliştirme Rehberi

- **Tek kaynak:** Tasarım kararları `docs/GDD.md` içindedir. Kod ile belge çelişirse önce belge güncellenir.
- **Simülasyon saflığı:** `src/sim/` altında `window`, `document`, `localStorage` veya Canvas API kullanılamaz. Node.js ortamında grafiksiz çalışmalıdır.
- **Düz veri kuralı:** `GameState` yalnızca JSON'a serileştirilebilir düz veriden oluşur. Nesne referansı tutulmaz; tüm ilişkiler ID (`cityId`, `truckId`, `trailerId`, `driverId`, `tripId`, `loanId`) ile kurulur.
- **Determinizm:** Simülasyon içinde `Math.random()` yasaktır; yalnızca `src/sim/rng.ts` içindeki tohumlu RNG kullanılır.
- **Fiziksel konum:** Çekici, dorse ve şoför aynı `cityId` içinde olmadan eşleşemez ve sefere çıkamaz.
- **Dil ayrımı:** Arayüz metinleri koda gömülmez, `src/i18n/tr.ts` üzerinden okunur.
- **Tema ve responsive:** Tüm renkler `src/ui/theme.css` CSS değişkenlerinden gelir (`[data-theme="light"]` ve `[data-theme="dark"]`). Ekran kırılımı `900px`'dir.
