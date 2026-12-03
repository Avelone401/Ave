# Ave'yi Çalıştırma

Ave artık tarayıcıda açılan bir sayfa değil, kendi penceresinde çalışan bağımsız bir Windows masaüstü uygulamasıdır. Siyah terminal penceresi veya `.bat` dosyası yoktur.

---

## 1. Günlük kullanım — Masaüstü kısayolu

Masaüstündeki **Ave** kısayoluna (veya doğrudan `src-tauri\target\release\ave.exe` dosyasına) çift tıklayın.

- Ave kendi penceresinde açılır; adres çubuğu veya tarayıcı sekmesi yoktur.
- Üst başlık çubuğundan sürükleyerek pencereyi taşıyabilir, çift tıklayarak ekranı kaplayabilirsiniz.
- Pencere boyutu, konumu ve ekranı kaplama durumu kapanışta hatırlanır.
- **PNG Dışa Aktar** gerçek Windows dosya kaydetme penceresini açar.

---

## 2. Geliştirme modu (kod değişikliği yaparken)

Proje klasöründe (`Ave`) terminal açıp aşağıdaki komutu çalıştırın:

```bash
npm run tauri dev
```

Bu komut Vite geliştirme sunucusunu başlatır ve Ave'i geliştirme penceresinde açar. DevTools yalnızca bu geliştirme derlemesinde etkindir.

---

## 3. Release `.exe` ve kurulum paketi üretme

Tek çalıştırılabilir dosya (`src-tauri\target\release\ave.exe`) ve NSIS kurulum dosyası üretmek için:

```bash
npm run tauri build
```

> **Gereksinimler (Windows):** Node.js, Rust (`rustup` / `cargo`), Visual Studio C++ Build Tools (MSVC) ve Windows 10/11 üzerinde kurulu Microsoft Edge WebView2.
