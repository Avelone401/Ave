import { useHomeStore } from '@/state'
import styles from './DrawingPlaceholder.module.css'

export function DrawingPlaceholder() {
  const goHome = useHomeStore((state) => state.goHome)
  const openedFileId = useHomeStore((state) => state.openedFileId)
  const recentFiles = useHomeStore((state) => state.recentFiles)

  const openedFile = recentFiles.find((file) => file.id === openedFileId)

  return (
    <div className={styles.screen}>
      <div className={styles.content}>
        <h1 className={styles.title}>{openedFile?.filename ?? 'Drawing'}</h1>
        <p className={styles.hint}>Press Esc to return</p>
        <button type="button" className={styles.backButton} onClick={goHome}>
          Back to Home
        </button>
      </div>
    </div>
  )
}
