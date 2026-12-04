# Ave — Yol Haritası

Bu dosya proje sahibi için yazıldı, geliştirici için değil.
Teknik ayrıntı `Docs/PRD/AVE_PRD_v1.2.md` içinde.

Son güncelleme: 31 Temmuz 2026 — **Windows artık ürün**

---

## Değişen ne?

Önceki plan Windows'u iPad için atılacak bir deneme olarak görüyordu.
Artık öyle değil.

**Windows ürünün kendisi. v1.0 bir Windows uygulaması olarak çıkacak.**
iPad rafa kaldırıldı — iptal değil, ertelendi.

Bunun üç sonucu var:

1. **Kod artık çöp değil.** Yazdığımız her şey ürüne gidiyor. Kalite çıtası yükseliyor.
2. **Ave gerçek bir uygulama olacak.** Tarayıcı sekmesi değil: çift tıklayınca açılan, kendi penceresi olan, `.exe` bir program. Adres çubuğu yok, siyah pencere yok, `.bat` yok.
3. **Tasarım dili belirlendi.** Modern retro — Krita'nın nötr gri disiplini, üstüne biraz Apple inceliği.

---

## Tasarım dili — "modern retro"

Bu, uygulamanın atmosferi. Bir kez tanımlandı, her şey ondan besleniyor.

**Nötr gri.** Her yüzey tamamen doygunluktan arındırılmış — ne mavi, ne sıcak ton. Bu nostalji değil: renkli bir arayüz, tuvaldeki renklerin nasıl göründüğünü değiştirir. Ciddi çizim programlarının hepsinin gri olmasının sebebi bu.

**Derinlik ince çizgiden gelir, kabartmadan değil.** Tek bir 1 piksellik kenar. Windows 95'in beyaz/gri 3B kabartmaları bilinçli olarak terk edildi — o yön eskiydi.

**Tek gölge, tek yer.** Sadece havada duran paneller gölge alır, tuvalden kalksın diye. Butonlar, çubuklar, sabit yüzeyler gölgesiz.

**Küçük yuvarlaklıklar.** Butonlarda 4 px, panellerde 6, pencerelerde 10. Modern hissettirecek kadar var, oyuncak gibi görünecek kadar değil. Apple tarafı burada.

**Tek renk.** Mavi aksan yalnızca üç şeyi işaretler: aktif araç, seçili katman, odak halkası. Başka hiçbir yerde görünmez. Tek renk kullanan bir arayüzde o renk anlam taşır.

Gradyan yok. Doku yok. Renkli ikon yok.

---

## Şu an neredeyiz

| | |
|---|---|
| Biten | v0.1 → **v1.7.0** — tüm planlanmış `v1.x` sürümleri tamamlandı: tuval, monokrom tasarım dili, özel imleç seti, renk çemberi + damlalık (`I`), katman önizlemeleri, Fırça Motoru v2 (7 fırça + tek darbe offscreen/dithering + Stabilizer + Kubelka-Munk pigment karıştırma), Akıllı Seçim v2 (`Ton/OKLab/Düşük Kalite`, Saçak Temizleyici, Tek Tık Arka Plan Kaldırma), Affinity Katman İzolasyonu + Alfa Kilidi + Kırpma Maskesi + SVG vektör dışa aktarma, **442 efektli (`376` G'MIC + `66` yerel)** Efekt Stüdyosu (bölme sürükleme + kalıcı favori/son kullanılanlar), `900×600` pencereli duyarlı arayüz ve yerleşik çevrimdışı Upscale Stüdyosu (`2x/3x/4x` Lanczos-3 / Bicubic / Scale2x) |
| Sıradaki | **Ave v1.7.0 hazır** — Masaüstündeki **Ave** kısayolu (`3.79 MiB` `ave.exe`) veya `Ave_1.7.0_x64-setup.exe` (`13.40 MiB`) ile kullanılabilir |

> Masaüstündeki **Ave** kısayolu ile doğrudan açılabilir. Güncel sürüm: **Ave v1.7.0**.

---

## Sprint planı — v0.6'ya kadar

İstediğin dört şeyin hepsi v0.6'da elinde olacak: renk seçici, serbest seçim,
uygulamanın atmosferi ve son verdiğin geri bildirimler.

---

### v0.2 · Düzeltmeler ve tasarım dili

| Görev | İçerik |
|---|---|
| AVE-002.1 | Silgi canlı çalışsın · Yeni Çizim tuval açsın · çizgi keskinliği · **tasarım dilinin kurulması** |
| AVE-002.2 | Fırça ve silgi boyut ayarı (1-200, ayrı hatırlanır, `[` `]` tuşları) |

**Neden ilk:** bundan sonraki her ekran bu görsel sistemi miras alacak. Bir kez
doğru kurulursa hiçbir şey ikinci kez boyanmaz.

*2 oturum*

---

### v0.3 · Gerçek Windows uygulaması

| Görev | İçerik |
|---|---|
| AVE-003 | Tauri kabuğu · kendi penceresi · özel başlık çubuğu · Windows'un kendi dosya pencereleri |

Bu adımdan sonra Ave'i Başlat menüsünden açıyorsun. Tarayıcı yok, siyah pencere
yok. Kaydet/Aç dediğinde Windows'un gerçek dosya penceresi çıkıyor.

**Neden bu kadar erken:** dosya kaydetme mimarisi bir kez yazılıyor. Tarayıcı
mantığıyla yazıp sonra gerçek dosya sistemine çevirmek, baştan doğru yazmaktan
çok daha pahalı.

*2 oturum*

---

### v0.4 · Panel sistemi — atmosfer

| Görev | İçerik |
|---|---|
| AVE-004 | Taşınabilir paneller · üç seviye (Normal→Küçük→Gizli) · Focus Mode · menü çubuğu · sol araç paneli · hızlı menü |

Konuştuğumuz arayüz kararlarının tamamı burada hayata geçiyor. Uygulama ilk kez
mockup'lardaki gibi görünmeye başlıyor.

**Neden renk seçiciden önce:** renk seçici bir panel. Seçim menüsü de bir panel.
Panel çerçevesi önce kurulursa ikisi de bir kez, doğru yazılır.

*3-4 oturum*

---

### v0.5 · Renk seçici ve katmanlar

| Görev | İçerik |
|---|---|
| AVE-005 | **Renk seçici** — halka + üçgen + Original/Current + HSV slider'lar |
| AVE-006 | Katmanlar — yeni, sil, adlandır, gizle, kilitle, opaklık, sürükleyerek sırala, Normal + Çarpma |

Renk seçici projenin en özgün parçası. Original/Current davranışı PRD §7.4'te
kelimesi kelimesine yazılı: slider'la oynadığında ilk seçtiğin renk kaybolmuyor.
Krita'da seni sinir eden şeyin çözümü.

*3-4 oturum*

---

### v0.6 · Serbest seçim ◄ hedef

| Görev | İçerik |
|---|---|
| AVE-007 | Serbest seçim + bağlam menüsü (taşı, kes, kopyala, yapıştır, sil, katmandan ayır, yeni katman, boyutlandır, döndür, çevir) |

**Neden en sonda:** bağlam menüsünde "Katmandan Ayır" ve "Yeni Katman" var.
Katmanlar olmadan bu iki düğme çalışamaz, çalışmayan düğme koymak da Rule 004
ihlali. Bu yüzden katmanlardan sonra geliyor.

*2 oturum*

---

### v0.6'da elinde ne olacak

Kendi penceresinde açılan, gri ve düzgün görünen bir Windows uygulaması.
İçinde: fırça ve silgi (boyutları ayarlanabilir), katmanlar, tam renk seçici,
serbest seçim, taşınabilir paneller ve Focus Mode.

Yani **gerçekten çizim yapabileceğin bir program.**

*v0.2'den v0.6'ya toplam: yaklaşık 12-14 oturum.*

---

## v0.6'dan sonra

| Sürüm | İçerik |
|---|---|
| v0.7 | Fırça seti (kalem, keskin kalem, eskiz, mürekkep, marker, airbrush, pixel) + standart boyut eğrisi |
| v0.8 | `.ora` kaydet/aç + otomatik kayıt + kova + benzer seç + görsel içe aktarma |
| v0.9 | Yeni Belge penceresi (`64..6000`, 3 GB bütçe tahmini) + gerçek `Son Dosyalar` ana ekranı + Damlalık (`I`) |
| v0.10 | Efekt Stüdyosu ve canlı önizleme motoru (`376` G'MIC + `14` yerel efekt) + özel imleç seti |
| **v1.0.0** | Performans ve bellek ölçümü, resmi NSIS kurulum paketi (`Ave_1.0.0_x64-setup.exe`), tam doğrulama |

*v1.0'a kadar toplam: yaklaşık 22-26 oturum.*

---

## v1.1'den sonra (v1.x Yol Haritası)

| Sürüm | Durum | İçerik |
|---|---|---|
| **v1.1** | Tamamlandı | Yeni Belge preset vurgusu koruması, küçültülen panelleri çift tıkla / `+` ile büyütme, tüm kaydırıcılarda global tekerlek (scroll) kontrolü |
| **v1.2** | Tamamlandı | Efekt Stüdyosu düzeni ve G'MIC kategori sıkışması düzeltmesi, sürüklenebilir pencere/bölme boyutlandırma, kalıcı **Favoriler** (`★`) ve **Son Kullanılan Efektler** |
| **v1.3** | Tamamlandı | **Pencereli Kullanım & Responsive Arayüz Optimizasyonu**: `TitleBar`/`MenuBar` çakışma giderimi, `900×600` pencerede otomatik panel hizalama ve kaydırma, kompakt `Hızlı Menü` ve dar pencere `Efekt Stüdyosu` / `Yeni Belge` uyumu |
| **v1.4** | Tamamlandı | **Fırça Motoru v2**: Düşük opaklık kalitesi (tek darbe offscreen tampon + float32 dithering), Fırça Stabilizer (`smoothStrokePoints`), Kubelka-Munk gerçek pigment karıştırma |
| **v1.5** | Tamamlandı | **Akıllı Seçim v2**: Renk tonu (`Hue/Chroma`) ve `OKLab` modları, düşük kalite/JPEG kenar ayrımı, Halo / Saçak Temizleyici (`Defringe`), tek tık çevrimdışı `Arka Planı Kaldır` |
| **v1.6** | Tamamlandı | **Katman İzolasyonu ve Vektör**: Affinity tarzı `Alt+Tık` / `İzole Et` ayrı sekme düzenleme modu, Alfa Kilidi & Kırpma Maskesi, SVG vektör dışa aktarma |
| **v1.7** | Tamamlandı | **Yerleşik Çevrimdışı Upscale Stüdyosu**: `2x / 3x / 4x` büyütme (Çizim & İllüstrasyon Lanczos-3 + halo önleyici keskinlik, Fotoğraf Bicubic, Piksel Sanatı Scale2x) ve canlı `Öncesi / Sonrası` bölünmüş önizleme |

---

## Kurallar

**Rule 001 — Çizim önce gelir.** Bir özellik çizimi kolaylaştırmıyorsa girmez.

**Rule 002 — Bir şeyin tek yolu olur.** Basit/gelişmiş mod yok. Aynı işi yapan
iki giriş noktası yok.

**Rule 003 — Ölçmeden söz verme.** Sayısı olmayan performans iddiası yazılmaz.

**Rule 004 — Hiçbir düğme yalan söylemez.** Çalışmayan şey arayüzde görünmez.
Sahte veri, sahte dosya listesi, tıklanınca hiçbir şey yapmayan düğme yok.

---

## Verimli çalışmak için

**1. Her sürümü gerçekten kullan.** v0.5'ten sonra Ave'de gerçek bir eskiz yap.
Sinir olduğun her şeyi not al. En değerli geri bildirim bu ve başka kimse
veremez.

**2. Sıraya güven.** Her adım bir öncekinin üstüne kuruluyor. AVE-002.1'i atlamak
üstüne gelen her şeyi eğri temele oturtur — şu an tam olarak bu durumdayız.

**3. Karar vermeden özellik isteme.** Önce PRD'ye bak. Kararlar `D-xxx` olarak
yazılı. Yazılı değilse karar verilmemiş demektir: konuşup yazalım, sonra
kodlayalım. Tersi sırayla iki kez iş yapılır.

---

## Takvim

```
ŞİMDİ ──┬── v0.2  düzeltmeler + tasarım dili     2 oturum
        ├── v0.3  gerçek Windows uygulaması      2
        ├── v0.4  panel sistemi (atmosfer)       3-4
        ├── v0.5  renk seçici + katmanlar        3-4
        └── v0.6  serbest seçim         ◄ HEDEF  2
                                             ─────────
                                             12-14 oturum

        Sonra v0.7 → v1.0                    10-12 oturum
```
