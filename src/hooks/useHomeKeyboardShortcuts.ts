import { useEffect } from 'react'
import { useHomeStore } from '@/state'

export function useHomeKeyboardShortcuts() {
  const view = useHomeStore((state) => state.view)
  const recentFiles = useHomeStore((state) => state.recentFiles)
  const openNewDocument = useHomeStore((state) => state.openNewDocument)
  const openSelectedFile = useHomeStore((state) => state.openSelectedFile)
  const selectAdjacentFile = useHomeStore((state) => state.selectAdjacentFile)
  const goHome = useHomeStore((state) => state.goHome)

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        if (view !== 'home') {
          event.preventDefault()
          goHome()
        }
        return
      }

      if (view !== 'home') return

      if (event.ctrlKey && event.key.toLowerCase() === 'n') {
        event.preventDefault()
        openNewDocument()
        return
      }

      if (event.key === 'Enter') {
        event.preventDefault()
        openSelectedFile()
        return
      }

      if (recentFiles.length === 0) return

      if (event.key === 'ArrowRight') {
        event.preventDefault()
        selectAdjacentFile('next')
        return
      }

      if (event.key === 'ArrowLeft') {
        event.preventDefault()
        selectAdjacentFile('previous')
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [
    view,
    recentFiles.length,
    openNewDocument,
    openSelectedFile,
    selectAdjacentFile,
    goHome,
  ])
}
