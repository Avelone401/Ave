import { useWorkspaceStore } from '@/state'
import styles from './FocusModeRestoreButton.module.css'

/** Fixed top-right restore control shown only while Focus Mode is active. */
export function FocusModeRestoreButton() {
  const setFocusMode = useWorkspaceStore((state) => state.setFocusMode)

  return (
    <button
      type="button"
      className={styles.restoreButton}
      onClick={() => setFocusMode(false)}
      aria-label="Odak Modundan Çık"
      title="Odak Modundan Çık (Tab)"
    >
      <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
        <path
          d="M4 6L8 10L12 6"
          stroke="currentColor"
          strokeWidth="1.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </button>
  )
}
