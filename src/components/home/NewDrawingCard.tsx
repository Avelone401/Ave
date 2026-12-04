import styles from './NewDrawingCard.module.css'

type NewDrawingCardProps = {
  onClick: () => void
}

export function NewDrawingCard({ onClick }: NewDrawingCardProps) {
  return (
    <button
      type="button"
      className={styles.card}
      onClick={onClick}
      aria-label="Yeni Çizim. Özel boyut veya şablonla tuval oluştur."
    >
      <span className={styles.icon} aria-hidden="true">
        +
      </span>
      <span className={styles.title}>Yeni Çizim</span>
      <span className={styles.subtitle}>Özel boyut veya şablonla tuval oluştur</span>
    </button>
  )
}
