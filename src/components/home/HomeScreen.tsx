import { openDocumentWithDialog } from '@/hooks/useDocumentActions'
import { useHomeStore } from '@/state'
import { TitleBar } from '../window/TitleBar'
import { NewDrawingCard } from './NewDrawingCard'
import { RecentFilesSection } from './RecentFilesSection'
import { VersionFooter } from './VersionFooter'
import styles from './HomeScreen.module.css'

export function HomeScreen() {
  const openNewDocumentDialog = useHomeStore((state) => state.openNewDocumentDialog)
  const homeNotice = useHomeStore((state) => state.homeNotice)
  const setHomeNotice = useHomeStore((state) => state.setHomeNotice)

  return (
    <div className={styles.screen}>
      <TitleBar />

      <main className={styles.main}>
        <div className={styles.content}>
          {homeNotice && (
            <div className={styles.notice} role="status">
              <span>{homeNotice}</span>
              <button
                type="button"
                className={styles.noticeClose}
                aria-label="Uyarıyı kapat"
                onClick={() => setHomeNotice(null)}
              >
                ×
              </button>
            </div>
          )}

          <div className={styles.actionRow}>
            <NewDrawingCard onClick={openNewDocumentDialog} />

            <button
              type="button"
              className={styles.openCard}
              onClick={() => {
                void openDocumentWithDialog().catch((err) => {
                  console.error('Dosya açma hatası:', err)
                })
              }}
              aria-label="Dosya Aç. Kayıtlı çizim veya görsel seç."
            >
              <span className={styles.openIcon} aria-hidden="true">
                □
              </span>
              <span className={styles.openTitle}>Dosya Aç</span>
              <span className={styles.openSubtitle}>.ora, .png veya .jpg çizim aç</span>
            </button>
          </div>

          <RecentFilesSection />
        </div>
      </main>

      <VersionFooter />
    </div>
  )
}
