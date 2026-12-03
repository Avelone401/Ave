import { useHomeStore } from '@/state'
import { useHomeKeyboardShortcuts } from '@/hooks/useHomeKeyboardShortcuts'
import { DrawingView, HomeScreen, TitleBar } from '@/components'
import styles from '@/styles/global.module.css'

export default function App() {
  const view = useHomeStore((state) => state.view)

  useHomeKeyboardShortcuts()

  return (
    <div className={styles.root}>
      <TitleBar />
      <div className={styles.content}>
        {view === 'home' && <HomeScreen />}
        {view === 'drawing' && <DrawingView />}
      </div>
    </div>
  )
}
