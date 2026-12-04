import styles from './EmptyRecentState.module.css'

export function EmptyRecentState() {
  return (
    <div className={styles.empty}>
      <p className={styles.title}>Henüz kayıtlı çizim yok.</p>
      <p className={styles.subtitle}>İlk çizimini oluştur veya kayıtlı bir dosya aç.</p>
    </div>
  )
}
