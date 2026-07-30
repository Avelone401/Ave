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
      aria-label="New Drawing. Create a blank canvas."
    >
      <span className={styles.icon} aria-hidden="true">
        +
      </span>
      <span className={styles.title}>New Drawing</span>
      <span className={styles.subtitle}>Create a blank canvas</span>
    </button>
  )
}
