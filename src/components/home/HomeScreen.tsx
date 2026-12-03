import { useHomeStore } from '@/state'
import { TitleBar } from '../window/TitleBar'
import { NewDrawingCard } from './NewDrawingCard'
import { RecentFilesSection } from './RecentFilesSection'
import { VersionFooter } from './VersionFooter'
import styles from './HomeScreen.module.css'

export function HomeScreen() {
  const openNewDocument = useHomeStore((state) => state.openNewDocument)

  return (
    <div className={styles.screen}>
      <TitleBar />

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
