import { create } from 'zustand'
import { PLACEHOLDER_RECENT_FILES, type RecentFile, type RecentFileId } from '@/domain'

export type AppView = 'home' | 'new-document' | 'drawing'

const MAX_RECENT_FILES = 8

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
  openSelectedFile: () => void
  openFile: (id: RecentFileId) => void
  goHome: () => void
}

export type HomeStore = HomeState & HomeActions

export const useHomeStore = create<HomeStore>()((set, get) => ({
  view: 'home',
  recentFiles: PLACEHOLDER_RECENT_FILES.slice(0, MAX_RECENT_FILES),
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

  openNewDocument: () => set({ view: 'new-document' }),

  openSelectedFile: () => {
    const { selectedFileId } = get()
    if (!selectedFileId) return
    get().openFile(selectedFileId)
  },

  openFile: (id) => set({ view: 'drawing', openedFileId: id }),

  goHome: () => set({ view: 'home', openedFileId: null }),
}))
