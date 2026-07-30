import { useHomeStore } from '@/state'
import { EmptyRecentState } from './EmptyRecentState'
import { RecentFileCard } from './RecentFileCard'
import styles from './RecentFilesSection.module.css'

export function RecentFilesSection() {
  const recentFiles = useHomeStore((state) => state.recentFiles)
  const selectedFileId = useHomeStore((state) => state.selectedFileId)
  const selectFile = useHomeStore((state) => state.selectFile)
  const openFile = useHomeStore((state) => state.openFile)

  return (
    <section className={styles.section} aria-label="Recent Files">
      <div className={styles.headerRow}>
        <h2 className={styles.heading}>Recent Files</h2>
        <div className={styles.futureHook} aria-hidden="true" />
      </div>

      {recentFiles.length === 0 ? (
        <EmptyRecentState />
      ) : (
        <div className={styles.scrollArea}>
          <div className={styles.list}>
            {recentFiles.map((file) => (
              <RecentFileCard
                key={file.id}
                file={file}
                isSelected={selectedFileId === file.id}
                onSelect={() => selectFile(file.id)}
                onOpen={() => openFile(file.id)}
              />
            ))}
          </div>
        </div>
      )}
    </section>
  )
}
