import { create } from 'zustand'
import { api } from '../api/client'

export const useStore = create((set, get) => ({
  projects: [],
  activeProject: null,
  files: [],
  viewMode: 'proposed', // 'existing' | 'proposed' | 'compare'
  showTerrain: true,
  showSatellite: true,
  loading: false,
  error: null,

  setViewMode: (mode) => set({ viewMode: mode }),
  setShowTerrain: (v) => set({ showTerrain: v }),
  setShowSatellite: (v) => set({ showSatellite: v }),

  loadProjects: async () => {
    set({ loading: true, error: null })
    try {
      const projects = await api.listProjects()
      set({ projects, loading: false })
    } catch (e) {
      set({ error: e.message, loading: false })
    }
  },

  selectProject: async (project) => {
    set({ activeProject: project, files: [] })
    if (project) {
      try {
        const files = await api.listFiles(project.id)
        set({ files })
      } catch (e) {
        set({ error: e.message })
      }
    }
  },

  createProject: async (data) => {
    const project = await api.createProject(data)
    set((s) => ({ projects: [project, ...s.projects], activeProject: project, files: [] }))
    return project
  },

  deleteProject: async (id) => {
    await api.deleteProject(id)
    const { activeProject } = get()
    set((s) => ({
      projects: s.projects.filter((p) => p.id !== id),
      activeProject: activeProject?.id === id ? null : activeProject,
      files: activeProject?.id === id ? [] : s.files,
    }))
  },

  uploadFile: async (file, category) => {
    const { activeProject } = get()
    if (!activeProject) throw new Error('No project selected')
    const fileInfo = await api.uploadFile(activeProject.id, file, category)
    set((s) => ({ files: [fileInfo, ...s.files] }))
    return fileInfo
  },

  refreshFiles: async () => {
    const { activeProject } = get()
    if (!activeProject) return
    const files = await api.listFiles(activeProject.id)
    set({ files })
  },

  deleteFile: async (id) => {
    await api.deleteFile(id)
    set((s) => ({ files: s.files.filter((f) => f.id !== id) }))
  },

  patchFile: async (id, data) => {
    const updated = await api.patchFile(id, data)
    set((s) => ({ files: s.files.map((f) => (f.id === id ? updated : f)) }))
  },
}))
