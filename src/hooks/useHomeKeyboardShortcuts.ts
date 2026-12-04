import { useEffect } from 'react'
import { useHomeStore } from '@/state'
import { openDocumentWithDialog, openRecentFileByPath } from './useDocumentActions'

export function useHomeKeyboardShortcuts() {
  const view = useHomeStore((state) => state.view)
  const newDocDialogOpen = useHomeStore((state) => state.newDocDialogOpen)
  const recentFiles = useHomeStore((state) => state.recentFiles)
  const selectedFileId = useHomeStore((state) => state.selectedFileId)
  const openNewDocumentDialog = useHomeStore((state) => state.openNewDocumentDialog)
  const selectAdjacentFile = useHomeStore((state) => state.selectAdjacentFile)

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (view !== 'home' || newDocDialogOpen) return

      const lower = event.key.toLowerCase()
      if ((event.ctrlKey || event.metaKey) && lower === 'n') {
        event.preventDefault()
        openNewDocumentDialog()
        return
      }

      if ((event.ctrlKey || event.metaKey) && lower === 'o') {
        event.preventDefault()
        void openDocumentWithDialog().catch((err) => {
          console.error('Dosya açma hatası:', err)
        })
        return
      }

      if (event.key === 'Enter') {
        const selected = recentFiles.find((f) => f.id === selectedFileId)
        if (!selected) return
        event.preventDefault()
        void openRecentFileByPath(selected)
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
    newDocDialogOpen,
    recentFiles,
    selectedFileId,
    openNewDocumentDialog,
    selectAdjacentFile,
  ])
}
