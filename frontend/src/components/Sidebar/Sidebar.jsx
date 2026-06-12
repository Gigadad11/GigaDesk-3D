import { useState, useEffect } from 'react'
import { useStore } from '../../store/useStore'
import { api } from '../../api/client'
import NewProjectModal from '../UI/NewProjectModal'
import DropZone from '../Upload/DropZone'

function StatusDot({ status }) {
  const colors = { pending: 'bg-gray-500', processing: 'bg-yellow-400 animate-pulse', complete: 'bg-green-400', error: 'bg-red-400' }
  return <span className={`inline-block w-2 h-2 rounded-full ${colors[status] || 'bg-gray-500'}`} />
}

function FileRow({ file, onDelete, onToggleCategory }) {
  const ext = file.original_name.split('.').pop().toUpperCase()
  const isDoc = file.category === 'document'
  const meta = JSON.parse(file.metadata || '{}')

  return (
    <div className="group flex items-start gap-2 p-2 rounded-lg hover:bg-gray-800 transition-colors">
      <StatusDot status={file.status} />
      <div className="flex-1 min-w-0">
        <p className="text-xs text-gray-200 truncate" title={file.original_name}>{file.original_name}</p>
        <div className="flex items-center gap-1.5 mt-0.5">
          <span className="text-xs text-gray-500">{ext}</span>
          {!isDoc && (
            <button
              onClick={() => onToggleCategory(file)}
              className={`text-xs px-1.5 py-0.5 rounded transition-colors ${
                file.category === 'existing'
                  ? 'bg-amber-900/50 text-amber-400 hover:bg-amber-800/50'
                  : 'bg-blue-900/50 text-blue-400 hover:bg-blue-800/50'
              }`}
            >
              {file.category === 'existing' ? '🏔️ Existing' : '🏗️ Proposed'}
            </button>
          )}
          {isDoc && meta.project_name && (
            <span className="text-xs text-gray-500 truncate">{meta.project_name}</span>
          )}
        </div>
        {file.status === 'error' && (
          <p className="text-xs text-red-400 mt-0.5 truncate" title={file.error_msg}>{file.error_msg}</p>
        )}
      </div>
      <button
        onClick={() => onDelete(file.id)}
        className="opacity-0 group-hover:opacity-100 text-gray-600 hover:text-red-400 text-sm transition-all"
      >×</button>
    </div>
  )
}

export default function Sidebar() {
  const { projects, activeProject, files, loadProjects, selectProject, deleteProject, deleteFile, patchFile, refreshFiles } = useStore()
  const [showNewProject, setShowNewProject] = useState(false)
  const [showUpload, setShowUpload] = useState(false)
  const [collapsed, setCollapsed] = useState(false)

  useEffect(() => { loadProjects() }, [])

  useEffect(() => {
    if (!activeProject) return
    const interval = setInterval(() => {
      if (files.some((f) => f.status === 'pending' || f.status === 'processing')) {
        refreshFiles()
      }
    }, 2500)
    return () => clearInterval(interval)
  }, [activeProject, files])

  const handleToggleCategory = async (file) => {
    const next = file.category === 'existing' ? 'proposed' : 'existing'
    await patchFile(file.id, { category: next })
  }

  const existing = files.filter((f) => f.category === 'existing')
  const proposed = files.filter((f) => f.category === 'proposed')
  const docs = files.filter((f) => f.category === 'document')

  if (collapsed) {
    return (
      <div className="w-10 h-full glass border-r border-white/5 flex flex-col items-center py-3 gap-3 z-10">
        <button onClick={() => setCollapsed(false)} className="text-gray-400 hover:text-white text-sm">☰</button>
      </div>
    )
  }

  return (
    <>
      <div className="w-72 h-full glass border-r border-white/5 flex flex-col z-10 overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-white/5">
          <span className="text-sm font-semibold text-white">GigaDesk 3D</span>
          <button onClick={() => setCollapsed(true)} className="text-gray-500 hover:text-white text-xs">◂</button>
        </div>

        {/* Project list */}
        <div className="p-3 border-b border-white/5">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs text-gray-400 uppercase tracking-wider">Projects</span>
            <button onClick={() => setShowNewProject(true)}
              className="text-xs bg-blue-600 hover:bg-blue-500 text-white px-2 py-0.5 rounded transition-colors">+ New</button>
          </div>
          <div className="space-y-1 max-h-36 overflow-y-auto">
            {projects.length === 0 && (
              <p className="text-xs text-gray-500 px-1">No projects yet</p>
            )}
            {projects.map((p) => (
              <div key={p.id}
                onClick={() => selectProject(p)}
                className={`group flex items-center justify-between px-2 py-1.5 rounded-lg cursor-pointer text-sm transition-colors ${
                  activeProject?.id === p.id ? 'bg-blue-600/20 text-blue-300' : 'hover:bg-gray-800 text-gray-300'
                }`}
              >
                <span className="truncate">{p.name}</span>
                <button
                  onClick={(e) => { e.stopPropagation(); deleteProject(p.id) }}
                  className="opacity-0 group-hover:opacity-100 text-gray-600 hover:text-red-400 text-xs ml-1"
                >×</button>
              </div>
            ))}
          </div>
        </div>

        {/* Files section */}
        {activeProject && (
          <div className="flex-1 overflow-y-auto p-3">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs text-gray-400 uppercase tracking-wider">Files</span>
              <button onClick={() => setShowUpload(true)}
                className="text-xs bg-gray-700 hover:bg-gray-600 text-gray-200 px-2 py-0.5 rounded transition-colors">Upload</button>
            </div>

            {files.length === 0 && (
              <div className="text-center py-6">
                <p className="text-gray-500 text-xs">No files yet</p>
                <button onClick={() => setShowUpload(true)}
                  className="mt-2 text-xs text-blue-400 hover:text-blue-300">Upload your first file →</button>
              </div>
            )}

            {existing.length > 0 && (
              <div className="mb-3">
                <p className="text-xs text-amber-500 mb-1">🏔️ Existing Site</p>
                {existing.map((f) => (
                  <FileRow key={f.id} file={f} onDelete={deleteFile} onToggleCategory={handleToggleCategory} />
                ))}
              </div>
            )}

            {proposed.length > 0 && (
              <div className="mb-3">
                <p className="text-xs text-blue-400 mb-1">🏗️ Proposed Design</p>
                {proposed.map((f) => (
                  <FileRow key={f.id} file={f} onDelete={deleteFile} onToggleCategory={handleToggleCategory} />
                ))}
              </div>
            )}

            {docs.length > 0 && (
              <div className="mb-3">
                <p className="text-xs text-gray-400 mb-1">📄 Documents</p>
                {docs.map((f) => (
                  <FileRow key={f.id} file={f} onDelete={deleteFile} onToggleCategory={handleToggleCategory} />
                ))}
              </div>
            )}
          </div>
        )}

        {/* Project location info */}
        {activeProject?.location_lat && (
          <div className="px-3 py-2 border-t border-white/5 text-xs text-gray-500">
            📍 {activeProject.location_lat.toFixed(4)}, {activeProject.location_lon.toFixed(4)}
          </div>
        )}
      </div>

      {showNewProject && <NewProjectModal onClose={() => setShowNewProject(false)} />}
      {showUpload && <DropZone onClose={() => setShowUpload(false)} />}
    </>
  )
}
