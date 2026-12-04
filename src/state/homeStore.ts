import { create } from 'zustand'
import {
  removeRecentFile,
  upsertRecentFile,
  type NewDocumentSpec,
  type RecentFile,
  type RecentFileId,
} from '@/domain'
import { useDrawingStore } from './drawingStore'

export type AppView = 'home' | 'drawing'

type HomeState = {
  view: AppView
  recentFiles: RecentFile[]
  recentFilesHydrated: boolean
  selectedFileId: RecentFileId | null
  openedFileId: RecentFileId | null
  lastNewDocument: NewDocumentSpec | null
  newDocDialogOpen: boolean
  homeNotice: string | null
}

type HomeActions = {
  selectFile: (id: RecentFileId | null) => void
  selectAdjacentFile: (direction: 'previous' | 'next') => void
  setRecentFiles: (files: RecentFile[]) => void
  recordRecentFile: (entry: RecentFile) => void
  removeRecentFileEntry: (id: RecentFileId) => void
  setLastNewDocument: (spec: NewDocumentSpec | null) => void
  openNewDocumentDialog: () => void
  closeNewDocumentDialog: () => void
  createDocumentFromSpec: (spec?: Partial<NewDocumentSpec>) => void
  openNewDocument: () => void
  openRecoveredDocument: () => void
  openSelectedFile: () => void
  openFile: (id: RecentFileId) => void
  setHomeNotice: (notice: string | null) => void
  goHome: () => void
}

export type HomeStore = HomeState & HomeActions

export const useHomeStore = create<HomeStore>()((set, get) => ({
  view: 'home',
  recentFiles: [],
  recentFilesHydrated: false,
  selectedFileId: null,
  openedFileId: null,
  lastNewDocument: null,
  newDocDialogOpen: false,
  homeNotice: null,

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

  setRecentFiles: (files) =>
    set({
      recentFiles: files,
      recentFilesHydrated: true,
      selectedFileId: files[0]?.id ?? null,
    }),

  recordRecentFile: (entry) =>
    set((state) => ({
      recentFiles: upsertRecentFile(state.recentFiles, entry),
      selectedFileId: entry.id,
      homeNotice: null,
    })),

  removeRecentFileEntry: (id) =>
    set((state) => {
      const next = removeRecentFile(state.recentFiles, id)
      return {
        recentFiles: next,
        selectedFileId:
          state.selectedFileId === id ? (next[0]?.id ?? null) : state.selectedFileId,
      }
    }),

  setLastNewDocument: (spec) => set({ lastNewDocument: spec }),

  openNewDocumentDialog: () => set({ newDocDialogOpen: true, homeNotice: null }),

  closeNewDocumentDialog: () => set({ newDocDialogOpen: false }),

  createDocumentFromSpec: (spec) => {
    useDrawingStore.getState().reset(spec)
    const savedSpec: NewDocumentSpec = {
      width: useDrawingStore.getState().documentWidth,
      height: useDrawingStore.getState().documentHeight,
      dpi: useDrawingStore.getState().documentDpi,
      bitDepth: useDrawingStore.getState().documentBitDepth,
    }
    set({
      view: 'drawing',
      openedFileId: null,
      newDocDialogOpen: false,
      lastNewDocument: savedSpec,
      homeNotice: null,
    })
  },

  openNewDocument: () => {
    useDrawingStore.getState().reset()
    set({ view: 'drawing', openedFileId: null, newDocDialogOpen: false, homeNotice: null })
  },

  openRecoveredDocument: () =>
    set({ view: 'drawing', openedFileId: null, newDocDialogOpen: false, homeNotice: null }),

  openSelectedFile: () => {
    const { selectedFileId } = get()
    if (!selectedFileId) return
    get().openFile(selectedFileId)
  },

  openFile: (id) => set({ view: 'drawing', openedFileId: id, newDocDialogOpen: false }),

  setHomeNotice: (notice) => set({ homeNotice: notice }),

  goHome: () => set({ view: 'home', openedFileId: null }),
}))
