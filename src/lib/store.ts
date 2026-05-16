import { create } from 'zustand'

export type View = 'dashboard' | 'veille' | 'analyse' | 'alertes' | 'favoris'

interface AppState {
  activeView: View
  setActiveView: (view: View) => void
  selectedTenderId: string | null
  setSelectedTenderId: (id: string | null) => void
  showTenderDetail: boolean
  setShowTenderDetail: (show: boolean) => void
  searchQuery: string
  setSearchQuery: (q: string) => void
  statusFilter: string
  setStatusFilter: (s: string) => void
  categoryFilter: string
  setCategoryFilter: (c: string) => void
  regionFilter: string
  setRegionFilter: (r: string) => void
}

export const useAppStore = create<AppState>((set) => ({
  activeView: 'dashboard',
  setActiveView: (view) => set({ activeView: view }),
  selectedTenderId: null,
  setSelectedTenderId: (id) => set({ selectedTenderId: id }),
  showTenderDetail: false,
  setShowTenderDetail: (show) => set({ showTenderDetail: show }),
  searchQuery: '',
  setSearchQuery: (q) => set({ searchQuery: q }),
  statusFilter: 'all',
  setStatusFilter: (s) => set({ statusFilter: s }),
  categoryFilter: 'all',
  setCategoryFilter: (c) => set({ categoryFilter: c }),
  regionFilter: 'all',
  setRegionFilter: (r) => set({ regionFilter: r }),
}))
