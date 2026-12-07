# ANADOLU LOJİSTİK — Oyun Tasarım Belgesi (GDD)

> **Sürüm:** v1.3.0 (M0–M8 + 2026 Gerçekçi Ekonomi + Harita Merkezli Mobil/Masaüstü Arayüz) · **Platform:** Web / Mobil Kurulabilir PWA · **Dil:** Türkçe

> **Temel Tasarım Vizyonu:** Anadolu Lojistik, Türkiye karayolu taşımacılığı coğrafyasında geçen, 2026 yılı gerçek piyasa maliyet ve navlun ölçeğine dayalı uzun soluklu bir lojistik işletme simülasyonudur. Oyun, hızlı zenginleşmeye dayalı arcade döngüler yerine; serbest şoförlükten başlayıp 1–2 oyun yılında 2–4 tırlık küçük bir filo kurmaya, 3–5 yılda ise şube müdürleri ve devlet ihaleleriyle ulusal bir ağ yönetmeye odaklanır.

---

## 1. Çekirdek Oyun Döngüsü ve Kariyer Basamakları

Oyuncu tek bir kimlikle başlar: şirket kurucusu ve aynı zamanda sahada direksiyon sallayabilen ana şoför. Her karar doğrudan nakit akışı, zaman yönetimi, şoför yorgunluğu ve firma itibarı üzerinde ölçülebilir sonuç üretir.

- **Aşama 1 — Serbest Şoförlük (1–5. Ay):** Oyuncu kendi aracı olmadan başka firmaların tırlarıyla sefer yapar, navlunun yaklaşık %36'sını kazanır, peşinat ve ilk kredi için gereken itibarı biriktirir.
- **Aşama 2 — Tek Tırlı İşletme (6–12. Ay):** Şirket kurulur, ticari kredi ve birikimle ilk 2. el çekici alınır. Önce müşteri dorsesi çekilerek (dorsesiz çalışma) taksitler döndürülür, ardından ilk dorse edinilir.
- **Aşama 3 — Küçük Lojistik Firması (1–2. Yıl):** 2–4 çekici, farklı dorse tipleri, maaş + sefer primiyle çalışan şoförler ve 1–2 şube ile bölgesel ağ kurulur.
- **Aşama 4 — Ulusal Filo ve Otomasyon (3–5. Yıl):** Son model çekiciler, seviye 2–3 garajlara atanan şube müdürleri, çok seferli firma kontratları ve büyük devlet/sanayi ihaleleriyle pazar liderliği hedeflenir.

---

## 2. Oyun Modları ve Zaman Mimarisi

Simülasyon gerçek zamanlı saat adımlarıyla akar; 1 oyun saati kesintisiz akışta yaklaşık 1 gerçek saniyeye karşılık gelir. Oyuncu duraklatma dahil 6 farklı hız kademesi (**Duraklat, 1x, 2x, 4x, 16x, 32x**) arasında anlık geçiş yapabilir.

| Oyun Modu | Başlangıç Nakdi | Başlangıç İtibarı | Tasarım Amacı |
| :--- | :--- | :--- | :--- |
| **Normal Kariyer** | 150.000 ₺ | 0 | Gerçekçi 2026 ekonomisinde sıfırdan tırmanış, kredi disiplini ve kademeli filo büyümesi. |
| **Test Modu** | 5.000.000 ₺ | 25 | Araç alımı, şube otomasyonu, büyük ihaleler ve geç oyun dengesini hızlı test etme. |

---

## 3. Türkiye Haritası, Karayolu Ağı ve Dinamik Hava/Geçit Sistemi

Harita 41 il ve lojistik düğüm noktasını, Türkiye kıyı poligonu ve gerçek koridor kavislerini izleyen bölünmüş yol ile otoyol bağlantıları üzerinden modellemektedir. En kısa/ekonomik rota **Dijkstra** algoritmasıyla dinamik hesaplanır.

- **Kış Geçidi Kapanmaları:** Bolu Dağı, Zigana-Kop, Sertavul ve Pozantı geçitlerinde kış aylarında önce 24 saatlik meteoroloji ön uyarısı verilir; ardından yoğun tipi (%50 hız düşüşü) veya tam kapanma yaşanır. Kapanma durumunda rota motoru seferleri otomatik olarak açık alternatif koridorlardan dolaştırır.
- **Sınır Kapısı Düğümleri:** Kapıkule, Sarp, Gürbulak ve Habur düğümleri uluslararası koridor genişlemesi için yapısal olarak tanımlıdır.
- **Harita Görselliği:** Yakınlaştırma seviyesine göre tırların üzerinde şoför isimleri görünür; çekici kabinleri modeline göre, dorseler tipine göre özgün renk ve gövde biçimleriyle çizilir. Merkez üs, şubeler, boştaki ana şoför ve boştaki işçiler ayrı ikonlarla izlenir.

---

## 4. Üçlü İş Modeli, Yük Pazarı ve Taşımacılık Kuralları

Şehir büyüklüğüne göre (büyük metropollerde 13 ilana kadar, orta merkezlerde 6–9, küçük şehirlerde 3–4 ilan; toplam 340 ilan havuzu) yenilenen iş pazarı üç çalışma biçimi sunar:

| Çalışma Modeli | Gereksinim | Navlun Payı | Operasyonel Rolü |
| :--- | :--- | :--- | :--- |
| **Serbest İşler** | Araçsız ve boşta ana şoför | ~%36 | İlk sermaye birikimi ve şirket öncesi kariyer basamağı. |
| **Çekici İşi (Müşteri Dorseli)** | Çekici + şoför (dorsesiz) | ~%78 | Dorse maliyeti olmadan kendi çekicisiyle hızlı nakit akışı sağlama. |
| **Tam Filo (Çekici + Dorse)** | Çekici + uyumlu dorse + şoför | %100 | Dorse çarpanı ve hub bonuslarıyla en yüksek gelir modeli. |

Her yüklü seferin başında yük tipine göre **3 ila 5,5 saat** zorunlu yükleme ve evrak beklemesi uygulanır; bu mekanizma tırların gerçekçi aylık kilometre (~11.000–14.000 km) bandında kalmasını sağlar.

---

## 5. 2026 Gerçekçi Türkiye Lojistik Ekonomisi

Ekonomik parametreler 2026 yılı yurt içi komple tır taşımacılığı maliyet ve navlun yapısına göre kalibre edilmiştir:

| Ekonomik Kalem | Değer / Aralık | Açıklama |
| :--- | :--- | :--- |
| **Taban Navlun & Çarpanlar** | 41 ₺/km (taban) | Dorse tipine (1,00x–1,34x), mevsim talebine ve Sv.3 Hub (+%12) bonusuna göre artar. |
| **Motorin & Tüketim** | 48–66 ₺/L (ort. 56 ₺) | Haftalık trendle dalgalanır; çekiciye göre 30–37 L/100 km tüketim hesaplanır. |
| **Otoyol (HGS) & Bakım** | 1,6 ₺/km + 5,4 ₺/km | Otoyol geçişleri yalnızca otoyol kesimlerinden, lastik/bakım toplam mesafeden düşülür. |
| **Tır Başına Sabit Gider** | 28.000 ₺/ay | Zorunlu trafik sigortası, kasko, MTV ve muayene gideri her ay başında tahsil edilir. |
| **Şoför Ücret Sistemi** | 28.000 ₺/ay + 2–4 bin ₺ | Asgari ücret taban maaş + tamamlanan her yüklü seferde mesafeye oranlı sefer primi. |
| **Şube Müdürü Maaşı** | 95.000 ₺/ay (75 bin ₺ alım) | Komisyon almaz; sabit yüksek maaşı nedeniyle 3–4+ tırlık şubelerde verimli hale gelir. |

---

## 6. Filo, Dorse ve Garaj Envanteri

| Varlık / Model | Kategori | Fiyat | Teknik Özellik ve Kullanım |
| :--- | :--- | :--- | :--- |
| **Anadolu 1840 (2. El)** | Giriş Çekici | 1.850.000 ₺ | 78 km/s hız, 35 L/100 km tüketim; kariyer başı ilk çekici yatırımı. |
| **Anadolu 1844 (Sıfır)** | Standart Çekici | 4.200.000 ₺ | 84 km/s hız, 32 L/100 km tüketim; dengeli uzun yol iş gücü. |
| **Toros 1848 Eco (Sıfır)** | Ekonomik Çekici | 5.600.000 ₺ | 86 km/s hız, 30 L/100 km en düşük yakıt tüketimi. |
| **Kuzey 540 Heavy (Sıfır)** | Ağır Hizmet Çekici | 7.000.000 ₺ | 88 km/s hız, 37 L/100 km tüketim; Lowbed ve yüksek tonaj hatları. |
| **Tenteli (2. El / Sıfır)** | Genel Kargo Dorse | 750 bin / 1,5M ₺ | 1,00x navlun çarpanı; belge şartı olmadan tüm genel yükler. |
| **Damperli Dorse (Sıfır)** | İnşaat / Dökme | 1.650.000 ₺ | 1,10x navlun çarpanı; altyapı, maden ve hafriyat yükleri. |
| **Frigorifik Dorse (Sıfır)** | Soğuk Zincir | 1.850.000 ₺ | 1,18x navlun çarpanı; **Frigo Belgesi** gerektirir. |
| **Tanker & Lowbed (Sıfır)** | ADR / Ağır Nakliye | 1,95M / 2,00M ₺ | 1,26x ve 1,34x çarpan; **ADR** veya **Ağır Nakliye Belgesi** zorunludur. |

---

## 7. Personel, Takograf ve Uzmanlık Belgeleri

- **Takograf Kuralı:** Tüm şoförler (ana şoför dahil) aralıksız en fazla **9 saat** sürüş yapabilir; süre dolduğunda bulundukları noktada **7 saat** zorunlu dinlenme molasına girerler.
- **Uzmanlık Belgeleri:** Şoförlere eğitim bütçesiyle *Frigo*, *ADR (Tehlikeli Madde)*, *Ağır Nakliye* ve *Ekonomik Sürüş (%8 yakıt tasarrufu)* sertifikaları kazandırılabilir.
- **Ana Şoför Hareketliliği:** Araçsız ve boştaki ana şoför, şehirlerarası otobüs bileti satın alarak herhangi bir şehre transfer olabilir; çift aşamalı *Ben* butonuyla haritada konumu ortalanır ve profil ekranı açılır.

---

## 8. Otomasyon, Rekabet ve Büyük İhaleler

- **Şube ve Garaj Kademeleri:** Sv.1 Garaj (3 tır), Sv.2 Bölge Terminali (6 tır, %10 yakıt/bakım indirimi, Şube Müdürü kilidi), Sv.3 Lojistik Üssü (12 tır, %18 indirim ve +12% hub gelir bonusu).
- **Akıllı Müdür Otomasyonu:** Sv.2+ şubelere atanan müdürler önce aktif *Büyük İhale* ve *Düzenli Kontrat* seferlerini doldurur; tır başka şehirdeyse uygun yükle veya boş nakille ilgili çıkış şehrine yönlendirir, şehirde iş kalmadığında en yakın uygun şehri tarayarak tıkanmayı önler.
- **Pazar Payı ve İhaleler:** 7 yapay zekâ rakip firmayla aylık pazar payı sıralaması (#1–#8) hesaplanır. İtibar ve filo şartlarını karşılayan oyuncular 6 kademeli büyük sanayi/devlet ihalelerine girer; zamanında teslimat büyük prim ve +15 itibar verirken, başarısızlık ceza ve itibar kaybına yol açar.

---

## 9. Teknik Mimari ve Sürüm Geçmişi

Proje sıfır harici oyun motoru bağımlılığıyla **TypeScript + Vite + HTML5 Canvas + Web Audio API** üzerinde geliştirilmiş, çevrimdışı çalışabilen ve mobil ana ekrana kurulabilen bir Progressive Web App (PWA) olarak paketlenmiştir. Kayıt sistemi eski sürümleri otomatik yükselten v8 şemasına, ekonomi ise 17 birim testi ve 5 yıllık otomatik simülasyon denge koşucusuna bağlıdır.

| Aşama | Kapsam ve Kazanımlar |
| :--- | :--- |
| **M0 – M2** | Türkiye 41 şehir haritası, Dijkstra rota motoru, serbest şoförlük, ilk çekici/dorse ve kayıt sistemi. |
| **M3 – M4** | Çok şubeli garaj yükseltmeleri, banka kredileri, aylık nakit akışı grafikleri ve filo genişlemesi. |
| **M5 – M5.5** | 9s/7s takograf, şoför belgeleri, kış geçidi kapanmaları, mazot trendi, firma kontratları, dorsesiz çalışma ve otobüs transferi. |
| **M6 – M8** | Şube müdürü otomasyonu, 7 rakip firma, büyük ihaleler, 12 başarım, Web Audio sesler ve GitHub Pages PWA yayını. |
| **v1.1 – v1.2.1** | 32x hız, ayrı Sefer sekmesi, 2026 gerçekçi Türkiye fiyatları, asgari ücret + sefer primi, 2. el pazar ve Test Modu. |
| **v1.3.0** | Tam ekran harita merkezli yeni arayüz: yüzen üst HUD, 5'li alt navigasyon, şehir/tır bağlamsal mini kartları (tonaj, oyun süresi, hız, şoför durumu, kamera takibi), sefer onay penceresi, hızlı aydınlık/karanlık tema geçişi ve `?ui=classic` yedek görünümü. |
