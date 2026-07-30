import styles from './EmptyRecentState.module.css'

export function EmptyRecentState() {
  return (
    <div className={styles.empty}>
      <p className={styles.title}>No drawings yet.</p>
      <p className={styles.subtitle}>Create your first drawing.</p>
    </div>
  )
}
