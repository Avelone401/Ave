import { useHomeStore } from '@/state'
import { useHomeKeyboardShortcuts } from '@/hooks/useHomeKeyboardShortcuts'
import { DrawingView, HomeScreen, NewDocumentPlaceholder } from '@/components'
import styles from '@/styles/global.module.css'

export default function App() {
  const view = useHomeStore((state) => state.view)

  useHomeKeyboardShortcuts()

  return (
    <div className={styles.root}>
      {view === 'home' && <HomeScreen />}
      {view === 'new-document' && <NewDocumentPlaceholder />}
      {view === 'drawing' && <DrawingView />}
    </div>
  )
}
