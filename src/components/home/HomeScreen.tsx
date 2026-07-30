import { useHomeStore } from '@/state'
import { NewDrawingCard } from './NewDrawingCard'
import { RecentFilesSection } from './RecentFilesSection'
import { TopBar } from './TopBar'
import { VersionFooter } from './VersionFooter'
import styles from './HomeScreen.module.css'

export function HomeScreen() {
  const openNewDocument = useHomeStore((state) => state.openNewDocument)

  return (
    <div className={styles.screen}>
      <TopBar />

      <main className={styles.main}>
        <div className={styles.content}>
          <NewDrawingCard onClick={openNewDocument} />
          <RecentFilesSection />
        </div>
      </main>

      <VersionFooter />
    </div>
  )
}
