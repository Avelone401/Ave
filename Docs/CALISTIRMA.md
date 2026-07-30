# Ave'yi Çalıştırma

Kod bilmene gerek yok. Aşağıdaki yollardan biri yeter.

---

## 1. En kolay yol — çift tıkla

Ave klasöründeki **`AVE Baslat.bat`** dosyasına çift tıkla.

Olacaklar:

1. Siyah bir pencere açılır (bu normal — kapatma)
2. Birkaç saniye sonra tarayıcın kendiliğinden açılır
3. Ave ekrana gelir

**Kapatmak için:** siyah pencereyi kapat. Uygulama durur.

> İlk çalıştırmada birkaç dakika sürebilir — gerekli paketleri kuruyor.
> Sonraki açılışlar birkaç saniye.

### Windows uyarı verirse

"Windows bilgisayarınızı korudu" penceresi çıkarsa:
**Ek bilgi** → **Yine de çalıştır**.

Bu, imzalanmamış her `.bat` dosyasında çıkar. Dosyanın içinde iki satır var,
istersen sağ tık → Düzenle ile bakabilirsin.

---

## 2. Cursor'dan

Cursor'da Ave klasörü açıkken:

- Üst menü → **Terminal** → **New Terminal**
- Açılan alana şunu yaz ve Enter:

```
npm run dev
```

- Çıkan `http://localhost:5173` yazısına **Ctrl basılı tutarak tıkla**

Durdurmak için terminale tıklayıp **Ctrl + C**.

---

## 3. Claude Code'dan

Sohbete şunu yaz:

```
start the dev server
```

Kendisi başlatır ve adresi verir.

---

## 4. PowerShell'den (elle)

Başlat menüsüne `PowerShell` yaz, aç, sonra:

```powershell
cd "C:\Users\Yiit\Desktop\Ave"
npm run dev
```

---

# iPad'de açmak

Ave'yi gerçek Apple Pencil ile denemenin yolu bu. Uygulama bilgisayarında
çalışır, iPad sadece ekran olarak bağlanır.

### Şart

iPad ve bilgisayar **aynı Wi-Fi ağında** olmalı.

### Adımlar

**1.** Bilgisayarda `AVE Baslat.bat`'a çift tıkla.

**2.** Açılan siyah pencerede şuna benzer iki satır göreceksin:

```
  ➜  Local:   http://localhost:5173/
  ➜  Network: http://192.168.1.34:5173/
```

**`Network`** yazan satırdaki adresi not al. Sendeki sayılar farklı olacak.

**3.** iPad'de Safari'yi aç, o adresi adres çubuğuna yaz, git.

**4.** Ave açılır. Apple Pencil ile çizebilirsin.

### Ana ekrana uygulama gibi ekle

Safari'de Ave açıkken:

**Paylaş** düğmesi → **Ana Ekrana Ekle**

Artık ana ekranda simgesi olur, tam ekran açılır, Safari çubuğu görünmez.
Gerçek bir uygulama gibi durur.

> Not: bu şekilde açıldığında bile bilgisayardaki sunucunun çalışıyor olması
> gerekir. Tamamen bağımsız çalışması yol haritasındaki "PWA" adımıyla gelir.

### Bağlanmıyorsa

**Windows Güvenlik Duvarı** engelliyor olabilir. İlk seferde bir izin penceresi
çıkar — **Özel ağlar**a izin ver.

Çıkmadıysa: Başlat → `Windows Güvenlik Duvarı` → *Bir uygulamaya izin ver* →
listede **Node.js**'i bul → *Özel* kutusunu işaretle.

---

# Sık karşılaşılanlar

**Siyah pencerede kırmızı yazılar var**
Hata mesajıdır. Pencereyi kapatma, ekran görüntüsü al ve sohbete at.

**Tarayıcı "site erişilemiyor" diyor**
Sunucu daha başlamamıştır. Birkaç saniye bekleyip sayfayı yenile.

**Port 5173 kullanımda**
Ave zaten açık. Eski siyah pencereyi bul ve kapat.

**Değişiklik yaptım ama görünmüyor**
Tarayıcıda **Ctrl + Shift + R** ile sert yenile.

**"npm tanınmıyor"**
Node.js kurulu değil ya da PATH'te yok. Kur: https://nodejs.org (LTS sürümü),
sonra bilgisayarı yeniden başlat.
