import Sidebar from './components/Sidebar/Sidebar'
import Viewer3D from './components/Viewer/Viewer3D'

export default function App() {
  return (
    <div className="flex h-screen w-screen overflow-hidden bg-gray-950">
      <Sidebar />
      <Viewer3D />
    </div>
  )
}
