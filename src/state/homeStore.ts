import { create } from 'zustand'
import type { RecentFile, RecentFileId } from '@/domain'
import { useDrawingStore } from './drawingStore'

export type AppView = 'home' | 'drawing'

type HomeState = {
  view: AppView
  recentFiles: RecentFile[]
  selectedFileId: RecentFileId | null
  openedFileId: RecentFileId | null
}

type HomeActions = {
  selectFile: (id: RecentFileId | null) => void
  selectAdjacentFile: (direction: 'previous' | 'next') => void
  openNewDocument: () => void
  openRecoveredDocument: () => void
  openSelectedFile: () => void
  openFile: (id: RecentFileId) => void
  goHome: () => void
}

export type HomeStore = HomeState & HomeActions

export const useHomeStore = create<HomeStore>()((set, get) => ({
  view: 'home',
  recentFiles: [],
  selectedFileId: null,
  openedFileId: null,

  selectFile: (id) => set({ selectedFileId: id }),

  selectAdjacentFile: (direction) => {
    const { recentFiles, selectedFileId } = get()
    if (recentFiles.length === 0) return

    const currentIndex = selectedFileId
      ? recentFiles.findIndex((file) => file.id === selectedFileId)
      : -1

    const nextIndex =
      direction === 'next'
        ? Math.min(currentIndex + 1, recentFiles.length - 1)
        : Math.max(currentIndex - 1, 0)

    set({ selectedFileId: recentFiles[nextIndex]?.id ?? null })
  },

  openNewDocument: () => {
    useDrawingStore.getState().reset()
    set({ view: 'drawing', openedFileId: null })
  },

  openRecoveredDocument: () => set({ view: 'drawing', openedFileId: null }),

  openSelectedFile: () => {
    const { selectedFileId } = get()
    if (!selectedFileId) return
    get().openFile(selectedFileId)
  },

  openFile: (id) => set({ view: 'drawing', openedFileId: id }),

  goHome: () => set({ view: 'home', openedFileId: null }),
}))
