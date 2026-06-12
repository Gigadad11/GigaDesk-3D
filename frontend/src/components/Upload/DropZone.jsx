import { useState, useCallback } from 'react'
import { useDropzone } from 'react-dropzone'
import { useStore } from '../../store/useStore'

const ACCEPT = {
  'application/octet-stream': ['.dxf', '.ifc', '.dwg', '.glb', '.gltf'],
  'application/xml': ['.xml'],
  'text/xml': ['.xml'],
  'application/pdf': ['.pdf'],
  'model/gltf-binary': ['.glb'],
  'model/gltf+json': ['.gltf'],
}

const EXT_LABELS = {
  dxf: 'AutoCAD/Civil 3D',
  ifc: 'IFC (BIM)',
  xml: 'LandXML',
  glb: 'GLTF Binary',
  gltf: 'GLTF',
  pdf: 'PDF Document',
  dwg: 'DWG (export as DXF)',
}

export default function DropZone({ onClose }) {
  const uploadFile = useStore((s) => s.uploadFile)
  const refreshFiles = useStore((s) => s.refreshFiles)
  const [category, setCategory] = useState('proposed')
  const [queue, setQueue] = useState([])
  const [uploading, setUploading] = useState(false)

  const onDrop = useCallback((accepted) => {
    setQueue((q) => [
      ...q,
      ...accepted.map((f) => ({ file: f, status: 'queued', error: null })),
    ])
  }, [])

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop,
    accept: ACCEPT,
    maxFiles: 20,
  })

  const removeFromQueue = (idx) => setQueue((q) => q.filter((_, i) => i !== idx))

  const upload = async () => {
    setUploading(true)
    for (let i = 0; i < queue.length; i++) {
      const item = queue[i]
      if (item.status !== 'queued') continue
      setQueue((q) => q.map((x, idx) => (idx === i ? { ...x, status: 'uploading' } : x)))
      try {
        await uploadFile(item.file, category)
        setQueue((q) => q.map((x, idx) => (idx === i ? { ...x, status: 'done' } : x)))
      } catch (e) {
        setQueue((q) => q.map((x, idx) => (idx === i ? { ...x, status: 'error', error: e.message } : x)))
      }
    }
    setUploading(false)
    await refreshFiles()
  }

  const allDone = queue.length > 0 && queue.every((f) => f.status === 'done')
  const hasQueued = queue.some((f) => f.status === 'queued')

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50" onClick={onClose}>
      <div className="glass rounded-xl p-6 w-full max-w-lg mx-4" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-semibold">Upload Files</h2>
          <button onClick={onClose} className="text-gray-400 hover:text-white text-xl leading-none">×</button>
        </div>

        {/* Category selector */}
        <div className="flex gap-2 mb-4">
          {['existing', 'proposed', 'document'].map((c) => (
            <button
              key={c}
              onClick={() => setCategory(c)}
              className={`flex-1 py-2 rounded-lg text-sm font-medium capitalize transition-colors ${
                category === c ? 'bg-blue-600 text-white' : 'bg-gray-800 text-gray-400 hover:text-white'
              }`}
            >
              {c === 'existing' ? '🏔️ Existing' : c === 'proposed' ? '🏗️ Proposed' : '📄 Document'}
            </button>
          ))}
        </div>

        {/* Drop zone */}
        <div
          {...getRootProps()}
          className={`border-2 border-dashed rounded-xl p-8 text-center cursor-pointer transition-colors ${
            isDragActive ? 'border-blue-500 bg-blue-950/30' : 'border-gray-700 hover:border-gray-600'
          }`}
        >
          <input {...getInputProps()} />
          <p className="text-3xl mb-2">📂</p>
          <p className="text-sm text-gray-300">Drop files here or click to browse</p>
          <p className="text-xs text-gray-500 mt-1">DXF · IFC · LandXML · GLTF/GLB · PDF</p>
        </div>

        {/* Queue */}
        {queue.length > 0 && (
          <div className="mt-3 space-y-1 max-h-40 overflow-y-auto">
            {queue.map((item, i) => {
              const ext = item.file.name.split('.').pop().toLowerCase()
              return (
                <div key={i} className="flex items-center gap-2 bg-gray-800 rounded-lg px-3 py-2 text-sm">
                  <span className="flex-1 truncate text-gray-300">{item.file.name}</span>
                  <span className="text-xs text-gray-500">{EXT_LABELS[ext] || ext}</span>
                  {item.status === 'queued' && (
                    <button onClick={() => removeFromQueue(i)} className="text-gray-500 hover:text-red-400">×</button>
                  )}
                  {item.status === 'uploading' && <span className="text-blue-400 text-xs">Uploading…</span>}
                  {item.status === 'done' && <span className="text-green-400 text-xs">✓</span>}
                  {item.status === 'error' && <span className="text-red-400 text-xs" title={item.error}>✗</span>}
                </div>
              )
            })}
          </div>
        )}

        <div className="flex gap-2 mt-4">
          <button
            onClick={allDone ? onClose : onClose}
            className="flex-1 bg-gray-800 hover:bg-gray-700 text-gray-300 rounded-lg py-2 text-sm transition-colors"
          >
            {allDone ? 'Done' : 'Cancel'}
          </button>
          {hasQueued && (
            <button
              onClick={upload}
              disabled={uploading}
              className="flex-1 bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white rounded-lg py-2 text-sm font-medium transition-colors"
            >
              {uploading ? 'Uploading…' : `Upload ${queue.filter((f) => f.status === 'queued').length} file(s)`}
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
