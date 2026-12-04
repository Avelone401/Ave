import { useEffect } from 'react'
import styles from './InfoDialog.module.css'

export type InfoDialogKind = 'about' | 'shortcuts'

type InfoDialogProps = {
  kind: InfoDialogKind | null
  onClose: () => void
}

const SHORTCUTS: Array<[string, string]> = [
  ['B / E / G / I / S / W', 'Fırça / Silgi / Kova / Damlalık / Seçim / Benzer Seç'],
  ['[ / ]', 'Boyutu küçült / büyüt'],
  ['Ctrl + Z / Y', 'Geri Al / İleri Al'],
  ['Ctrl + X / C / V', 'Seçimi Kes / Kopyala / Yapıştır'],
  ['Delete / Ctrl + D / Enter', 'Seçimi Sil / Kaldır / Uygula'],
  ['Ctrl + Shift + I', 'Seçimi ters çevir'],
  ['Ctrl + Shift + F', "Efekt Stüdyosu (G'MIC)"],
  ['Shift / Alt + Seçim', 'Seçime ekle / Seçimden çıkar'],
  ['Space + Sürükle / Orta Tuş', 'Tuvali kaydır'],
  ['Tekerlek / Ctrl + + / -', 'Yakınlaştır / Uzaklaştır'],
  ['Ctrl + 0', 'Gerçek boyut (%100)'],
  ['Ctrl + 1', 'Tuvali pencereye sığdır'],
  ['Tab', 'Odak Modu (tüm arayüzü gizle / geri getir)'],
  ['C / L / F / Q', 'Renk / Katmanlar / Fırçalar / Hızlı Menü'],
  ['Alt + Katman Önizlemesi', 'Katmanı izole et / geri dön'],
  ['Ctrl + Shift + N', 'Yeni katman'],
  ['Ctrl + N / O / I', 'Yeni çizim / Aç / Görsel içe aktar'],
  ['Ctrl + O', 'Dosya aç (.ora / .png / .jpg)'],
  ['Ctrl + S / Ctrl + Shift + S', 'Kaydet / Farklı Kaydet (.ora)'],
  ['Ctrl + E / Ctrl + Shift + E', 'PNG / JPG dışa aktar'],
]

/** Neutral-grey modal dialog for About and Shortcuts menu items. */
export function InfoDialog({ kind, onClose }: InfoDialogProps) {
  useEffect(() => {
    if (!kind) return
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.stopPropagation()
        onClose()
      }
    }
    window.addEventListener('keydown', handleKeyDown, true)
    return () => window.removeEventListener('keydown', handleKeyDown, true)
  }, [kind, onClose])

  if (!kind) return null

  const title = kind === 'about' ? 'Ave Hakkında' : 'Klavye ve Fare Kısayolları'

  return (
    <div
      className={styles.backdrop}
      role="presentation"
      onPointerDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div className={styles.dialog} role="dialog" aria-modal="true" aria-label={title}>
        <header className={styles.header}>
          <span className={styles.title}>{title}</span>
        </header>

        <div className={styles.body}>
          {kind === 'about' ? (
            <div className={styles.aboutContent}>
              <p className={styles.aboutName}>Ave v1.7</p>
              <p className={styles.aboutText}>
                Hızlı günlük eskizler için tasarlanmış hafif, dikkat dağıtmayan masaüstü çizim
                uygulaması.
              </p>
              <p className={styles.aboutMeta}>Çevrimdışı · Hesapsız · Telemetrisiz</p>
            </div>
          ) : (
            <div className={styles.shortcutList}>
              {SHORTCUTS.map(([keys, label]) => (
                <div key={keys} className={styles.shortcutRow}>
                  <span className={styles.shortcutLabel}>{label}</span>
                  <kbd className={styles.kbd}>{keys}</kbd>
                </div>
              ))}
            </div>
          )}
        </div>

        <footer className={styles.footer}>
          <button type="button" className={styles.closeButton} onClick={onClose}>
            Kapat
          </button>
        </footer>
      </div>
    </div>
  )
}
