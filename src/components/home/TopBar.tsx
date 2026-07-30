import styles from './TopBar.module.css'

export function TopBar() {
  return (
    <header className={styles.bar}>
      <div className={styles.leading}>
        <div className={styles.logo} aria-hidden="true" />
        <span className={styles.projectName}>Ave</span>
      </div>

      <div className={styles.controls} aria-hidden="true">
        <span className={styles.control} />
        <span className={styles.control} />
        <span className={`${styles.control} ${styles.controlClose}`} />
      </div>
    </header>
  )
}
