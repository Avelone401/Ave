import { create } from 'zustand'
import type { WorkspaceState } from '@/domain'

type WorkspaceStore = WorkspaceState

export const useWorkspaceStore = create<WorkspaceStore>()(() => ({
  panels: [],
}))
