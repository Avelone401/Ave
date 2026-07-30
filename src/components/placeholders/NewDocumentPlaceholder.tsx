import { useHomeStore } from '@/state'
import styles from './NewDocumentPlaceholder.module.css'

export function NewDocumentPlaceholder() {
  const goHome = useHomeStore((state) => state.goHome)

  return (
    <div className={styles.screen}>
      <div className={styles.content}>
        <h1 className={styles.title}>New Document</h1>
        <p className={styles.hint}>Press Esc to return</p>
        <button type="button" className={styles.backButton} onClick={goHome}>
          Back to Home
        </button>
      </div>
    </div>
  )
}
