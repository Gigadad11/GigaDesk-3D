import { useState } from 'react'
import { useStore } from '../../store/useStore'

export default function NewProjectModal({ onClose }) {
  const createProject = useStore((s) => s.createProject)
  const [form, setForm] = useState({ name: '', description: '', location_lat: '', location_lon: '' })
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)

  const handle = (e) => setForm({ ...form, [e.target.name]: e.target.value })

  const submit = async (e) => {
    e.preventDefault()
    if (!form.name.trim()) return
    setSaving(true)
    setError(null)
    try {
      await createProject({
        name: form.name.trim(),
        description: form.description.trim() || null,
        location_lat: form.location_lat ? parseFloat(form.location_lat) : null,
        location_lon: form.location_lon ? parseFloat(form.location_lon) : null,
      })
      onClose()
    } catch (e) {
      setError(e.message)
      setSaving(false)
    }
  }

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50" onClick={onClose}>
      <div className="glass rounded-xl p-6 w-full max-w-md mx-4" onClick={(e) => e.stopPropagation()}>
        <h2 className="text-lg font-semibold mb-4 text-white">New Project</h2>
        <form onSubmit={submit} className="space-y-3">
          <div>
            <label className="text-xs text-gray-400 uppercase tracking-wider">Project Name *</label>
            <input
              name="name" value={form.name} onChange={handle} required
              placeholder="e.g. Highway 20 Interchange"
              className="w-full mt-1 bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-sm text-white placeholder-gray-500 focus:outline-none focus:border-blue-500"
            />
          </div>
          <div>
            <label className="text-xs text-gray-400 uppercase tracking-wider">Description</label>
            <textarea
              name="description" value={form.description} onChange={handle}
              placeholder="Project scope, phase, notes..."
              rows={2}
              className="w-full mt-1 bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-sm text-white placeholder-gray-500 focus:outline-none focus:border-blue-500 resize-none"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs text-gray-400 uppercase tracking-wider">Latitude</label>
              <input
                name="location_lat" value={form.location_lat} onChange={handle}
                placeholder="43.6150"
                type="number" step="any"
                className="w-full mt-1 bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-sm text-white placeholder-gray-500 focus:outline-none focus:border-blue-500"
              />
            </div>
            <div>
              <label className="text-xs text-gray-400 uppercase tracking-wider">Longitude</label>
              <input
                name="location_lon" value={form.location_lon} onChange={handle}
                placeholder="-116.2023"
                type="number" step="any"
                className="w-full mt-1 bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-sm text-white placeholder-gray-500 focus:outline-none focus:border-blue-500"
              />
            </div>
          </div>
          <p className="text-xs text-gray-500">Lat/lon used for terrain and satellite imagery context</p>
          {error && <p className="text-red-400 text-sm">{error}</p>}
          <div className="flex gap-2 pt-1">
            <button type="button" onClick={onClose}
              className="flex-1 bg-gray-800 hover:bg-gray-700 text-gray-300 rounded-lg py-2 text-sm transition-colors">
              Cancel
            </button>
            <button type="submit" disabled={saving}
              className="flex-1 bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white rounded-lg py-2 text-sm font-medium transition-colors">
              {saving ? 'Creating...' : 'Create Project'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
