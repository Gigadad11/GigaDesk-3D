import { useStore } from '../../store/useStore'

const modes = [
  { id: 'existing', label: 'Existing Site', icon: '🏔️' },
  { id: 'compare', label: 'Compare', icon: '⟷' },
  { id: 'proposed', label: 'Proposed Design', icon: '🏗️' },
]

export default function ToggleBar() {
  const viewMode = useStore((s) => s.viewMode)
  const setViewMode = useStore((s) => s.setViewMode)
  const showTerrain = useStore((s) => s.showTerrain)
  const setShowTerrain = useStore((s) => s.setShowTerrain)
  const showSatellite = useStore((s) => s.showSatellite)
  const setShowSatellite = useStore((s) => s.setShowSatellite)

  return (
    <div className="absolute bottom-6 left-1/2 -translate-x-1/2 flex flex-col items-center gap-2 z-20">
      {/* Main toggle */}
      <div className="glass rounded-full p-1 flex gap-1 shadow-xl">
        {modes.map((m) => (
          <button
            key={m.id}
            onClick={() => setViewMode(m.id)}
            className={`px-4 py-2 rounded-full text-sm font-medium transition-all duration-200 ${
              viewMode === m.id
                ? 'bg-blue-600 text-white shadow-md'
                : 'text-gray-400 hover:text-white hover:bg-gray-800'
            }`}
          >
            <span className="mr-1.5">{m.icon}</span>
            {m.label}
          </button>
        ))}
      </div>

      {/* Layer toggles */}
      <div className="glass rounded-full px-4 py-1.5 flex gap-4 text-xs">
        <button
          onClick={() => setShowTerrain(!showTerrain)}
          className={`flex items-center gap-1.5 transition-colors ${showTerrain ? 'text-green-400' : 'text-gray-500'}`}
        >
          <span className={`w-2 h-2 rounded-full ${showTerrain ? 'bg-green-400' : 'bg-gray-600'}`} />
          Terrain
        </button>
        <button
          onClick={() => setShowSatellite(!showSatellite)}
          className={`flex items-center gap-1.5 transition-colors ${showSatellite ? 'text-blue-400' : 'text-gray-500'}`}
        >
          <span className={`w-2 h-2 rounded-full ${showSatellite ? 'bg-blue-400' : 'bg-gray-600'}`} />
          Satellite
        </button>
      </div>
    </div>
  )
}
