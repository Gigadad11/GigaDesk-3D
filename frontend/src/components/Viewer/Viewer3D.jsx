import { useEffect, useRef, useCallback } from 'react'
import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { useStore } from '../../store/useStore'
import { api } from '../../api/client'
import ToggleBar from '../UI/ToggleBar'

// Zoom levels: ELEV_ZOOM is max AWS Terrarium supports (15).
// SAT_ZOOM drives Esri World Imagery resolution (~1.25 m/px at 17).
// 3×3 grid at ELEV_ZOOM=15 covers ~2.6 km × 2.6 km — project-scale, not city-scale.
const ELEV_ZOOM = 15
const SAT_ZOOM = 17
const SAT_SCALE = Math.pow(2, SAT_ZOOM - ELEV_ZOOM) // = 4 sub-tiles per axis

// --- Tile math ---
function latLonToTile(lat, lon, zoom) {
  const n = Math.pow(2, zoom)
  const x = Math.floor((lon + 180) / 360 * n)
  const y = Math.floor((1 - Math.log(Math.tan(lat * Math.PI / 180) + 1 / Math.cos(lat * Math.PI / 180)) / Math.PI) / 2 * n)
  return { x, y }
}

function tileOriginLatLon(tx, ty, zoom) {
  const n = Math.pow(2, zoom)
  const lon = tx / n * 360 - 180
  const latRad = Math.atan(Math.sinh(Math.PI * (1 - 2 * ty / n)))
  return { lat: latRad * 180 / Math.PI, lon }
}

function tileMetersWide(lat, zoom) {
  const earthCircumference = 40075016.686
  return earthCircumference * Math.cos(lat * Math.PI / 180) / Math.pow(2, zoom)
}

function decodeTerrariumPixel(r, g, b) {
  return (r * 256 + g + b / 256) - 32768
}

async function loadImagePixels(url) {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => {
      const canvas = document.createElement('canvas')
      canvas.width = img.width
      canvas.height = img.height
      const ctx = canvas.getContext('2d')
      ctx.drawImage(img, 0, 0)
      resolve({ data: ctx.getImageData(0, 0, img.width, img.height).data, width: img.width, height: img.height })
    }
    img.onerror = reject
    img.src = url
  })
}

// Stitch SAT_SCALE×SAT_SCALE Esri zoom-SAT_ZOOM tiles into one 1024×1024 canvas texture
// for a single elevation tile at (elevTx, elevTy, ELEV_ZOOM).
async function buildSatTexture(elevTx, elevTy) {
  const satStartX = elevTx * SAT_SCALE
  const satStartY = elevTy * SAT_SCALE
  const TILE_PX = 256
  const canvasSize = TILE_PX * SAT_SCALE // 1024

  const canvas = document.createElement('canvas')
  canvas.width = canvasSize
  canvas.height = canvasSize
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = '#2d4a2d'
  ctx.fillRect(0, 0, canvasSize, canvasSize)

  const promises = []
  for (let dy = 0; dy < SAT_SCALE; dy++) {
    for (let dx = 0; dx < SAT_SCALE; dx++) {
      const tx = satStartX + dx
      const ty = satStartY + dy
      const drawX = dx * TILE_PX
      const drawY = dy * TILE_PX
      promises.push(new Promise((resolve) => {
        const img = new Image()
        img.crossOrigin = 'anonymous'
        img.onload = () => { ctx.drawImage(img, drawX, drawY, TILE_PX, TILE_PX); resolve() }
        img.onerror = resolve
        img.src = api.satelliteTileUrl(SAT_ZOOM, tx, ty)
      }))
    }
  }

  await Promise.all(promises)
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  return texture
}

// --- Scene builder ---
function createScene(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFSoftShadowMap
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.2

  const scene = new THREE.Scene()
  scene.background = new THREE.Color(0x0a1628)
  scene.fog = new THREE.Fog(0x0a1628, 2000, 8000)

  const camera = new THREE.PerspectiveCamera(55, canvas.clientWidth / canvas.clientHeight, 0.5, 20000)
  camera.position.set(0, 300, 600)
  camera.lookAt(0, 0, 0)

  const controls = new OrbitControls(camera, canvas)
  controls.enableDamping = true
  controls.dampingFactor = 0.07
  controls.maxPolarAngle = Math.PI / 2.05
  controls.minDistance = 5
  controls.maxDistance = 8000
  controls.target.set(0, 0, 0)

  // Lighting
  const ambient = new THREE.AmbientLight(0xffffff, 0.6)
  scene.add(ambient)
  const sun = new THREE.DirectionalLight(0xfff5e0, 2.0)
  sun.position.set(300, 800, 400)
  sun.castShadow = true
  sun.shadow.mapSize.set(2048, 2048)
  sun.shadow.camera.near = 1
  sun.shadow.camera.far = 3000
  sun.shadow.camera.left = sun.shadow.camera.bottom = -1500
  sun.shadow.camera.right = sun.shadow.camera.top = 1500
  scene.add(sun)
  const fill = new THREE.DirectionalLight(0xc0d8ff, 0.4)
  fill.position.set(-200, 200, -300)
  scene.add(fill)

  // Grid
  const grid = new THREE.GridHelper(2000, 40, 0x1a2a3a, 0x1a2a3a)
  grid.position.y = -0.5
  scene.add(grid)

  return { renderer, scene, camera, controls, grid }
}

async function buildTerrain(scene, lat, lon, showSatellite, refs) {
  if (refs.terrainGroup) {
    scene.remove(refs.terrainGroup)
    refs.terrainGroup.traverse((obj) => {
      if (obj.geometry) obj.geometry.dispose()
      if (obj.material) {
        if (obj.material.map) obj.material.map.dispose()
        obj.material.dispose()
      }
    })
  }

  const { x: tx, y: ty } = latLonToTile(lat, lon, ELEV_ZOOM)

  // 3×3 grid at ELEV_ZOOM=15 → ~2.6 km × 2.6 km at Boise latitude
  const group = new THREE.Group()
  const tileSize = tileMetersWide(lat, ELEV_ZOOM)

  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const ttx = tx + dx
      const tty = ty + dy

      const origin = tileOriginLatLon(ttx, tty, ELEV_ZOOM)
      const offsetX = (origin.lon - lon) * Math.PI / 180 * 6371000 * Math.cos(lat * Math.PI / 180)
      const offsetZ = -(origin.lat - lat) * Math.PI / 180 * 6371000

      const segments = 63
      const geometry = new THREE.PlaneGeometry(tileSize, tileSize, segments, segments)
      geometry.rotateX(-Math.PI / 2)

      let material
      if (showSatellite) {
        // Each terrain tile gets a stitched SAT_SCALE×SAT_SCALE canvas of zoom-SAT_ZOOM
        // satellite tiles → 1024×1024 px at ~1.25 m/px for site-level clarity.
        const texture = await buildSatTexture(ttx, tty)
        material = new THREE.MeshLambertMaterial({ map: texture })
      } else {
        material = new THREE.MeshLambertMaterial({ color: 0x5a7a4a, wireframe: false })
      }

      try {
        const elevUrl = api.elevationTileUrl(ELEV_ZOOM, ttx, tty)
        const { data, width, height } = await loadImagePixels(elevUrl)
        const positions = geometry.attributes.position.array

        const numVerts = (segments + 1) * (segments + 1)
        for (let i = 0; i < numVerts; i++) {
          const col = i % (segments + 1)
          const row = Math.floor(i / (segments + 1))
          const px = Math.min(Math.floor(col * width / (segments + 1)), width - 1)
          const py = Math.min(Math.floor(row * height / (segments + 1)), height - 1)
          const pidx = (py * width + px) * 4
          const elev = decodeTerrariumPixel(data[pidx], data[pidx + 1], data[pidx + 2])
          positions[i * 3 + 1] = elev
        }
        geometry.attributes.position.needsUpdate = true
        geometry.computeVertexNormals()
      } catch (_) {
        // Elevation unavailable — flat tile
      }

      const mesh = new THREE.Mesh(geometry, material)
      mesh.position.set(offsetX + tileSize / 2, 0, offsetZ + tileSize / 2)
      mesh.receiveShadow = true
      group.add(mesh)
    }
  }

  scene.add(group)
  refs.terrainGroup = group
}

async function loadModels(scene, files, viewMode, refs) {
  // Remove old models
  if (refs.modelGroup) {
    scene.remove(refs.modelGroup)
    refs.modelGroup.traverse((obj) => { if (obj.geometry) obj.geometry.dispose(); if (obj.material) obj.material.dispose() })
  }

  const group = new THREE.Group()
  const loader = new GLTFLoader()

  const visibleFiles = files.filter((f) => {
    if (f.status !== 'complete' || !f.glb_path) return false
    if (f.category === 'document') return false
    if (viewMode === 'existing') return f.category === 'existing'
    if (viewMode === 'proposed') return f.category === 'proposed'
    return true // compare: show all
  })

  const loadPromises = visibleFiles.map((file) =>
    new Promise((resolve) => {
      loader.load(
        api.modelUrl(file.id),
        (gltf) => {
          const model = gltf.scene
          const opacity = viewMode === 'compare' ? 0.85 : 1.0

          model.traverse((obj) => {
            if (obj.isMesh) {
              obj.castShadow = true
              obj.receiveShadow = true
              if (viewMode === 'compare' && file.category === 'existing') {
                obj.material = obj.material.clone()
                obj.material.transparent = true
                obj.material.opacity = 0.55
              }
            }
          })

          // Center model on terrain
          const box = new THREE.Box3().setFromObject(model)
          const center = box.getCenter(new THREE.Vector3())
          model.position.sub(center)
          model.position.y = 0

          group.add(model)
          resolve()
        },
        undefined,
        () => resolve() // Silently skip failed loads
      )
    })
  )

  await Promise.all(loadPromises)
  scene.add(group)
  refs.modelGroup = group
}

// Main component
export default function Viewer3D() {
  const canvasRef = useRef(null)
  const sceneRef = useRef(null)
  const refsRef = useRef({ terrainGroup: null, modelGroup: null })
  const animFrameRef = useRef(null)

  const activeProject = useStore((s) => s.activeProject)
  const files = useStore((s) => s.files)
  const viewMode = useStore((s) => s.viewMode)
  const showTerrain = useStore((s) => s.showTerrain)
  const showSatellite = useStore((s) => s.showSatellite)

  // Init Three.js scene once
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return

    const s = createScene(canvas)
    sceneRef.current = s

    const onResize = () => {
      const { clientWidth: w, clientHeight: h } = canvas
      s.renderer.setSize(w, h, false)
      s.camera.aspect = w / h
      s.camera.updateProjectionMatrix()
    }

    const observer = new ResizeObserver(onResize)
    observer.observe(canvas)
    onResize()

    const animate = () => {
      animFrameRef.current = requestAnimationFrame(animate)
      s.controls.update()
      s.renderer.render(s.scene, s.camera)
    }
    animate()

    return () => {
      cancelAnimationFrame(animFrameRef.current)
      observer.disconnect()
      s.renderer.dispose()
    }
  }, [])

  // Load terrain when project or satellite toggle changes
  useEffect(() => {
    if (!sceneRef.current || !activeProject?.location_lat) return
    const { scene } = sceneRef.current
    if (!showTerrain) {
      if (refsRef.current.terrainGroup) {
        scene.remove(refsRef.current.terrainGroup)
        refsRef.current.terrainGroup = null
      }
      return
    }
    buildTerrain(scene, activeProject.location_lat, activeProject.location_lon, showSatellite, refsRef.current)
  }, [activeProject?.location_lat, activeProject?.location_lon, showTerrain, showSatellite])

  // Load models when files or viewMode changes
  useEffect(() => {
    if (!sceneRef.current) return
    const { scene } = sceneRef.current
    loadModels(scene, files, viewMode, refsRef.current)
  }, [files, viewMode])

  // Show placeholder when no project
  const hasProject = !!activeProject

  return (
    <div className="relative flex-1 h-full overflow-hidden">
      <canvas
        ref={canvasRef}
        className="w-full h-full block"
        style={{ display: 'block' }}
      />

      {!hasProject && (
        <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
          <div className="glass rounded-2xl px-10 py-8 text-center max-w-sm">
            <p className="text-5xl mb-4">🏗️</p>
            <h2 className="text-xl font-semibold text-white mb-2">GigaDesk 3D</h2>
            <p className="text-sm text-gray-400">Select or create a project in the sidebar, then upload Civil 3D files to view your digital twin.</p>
            <div className="mt-4 flex flex-wrap gap-1.5 justify-center">
              {['DXF', 'IFC', 'LandXML', 'GLTF', 'PDF'].map((f) => (
                <span key={f} className="text-xs bg-gray-800 text-gray-400 px-2 py-0.5 rounded">{f}</span>
              ))}
            </div>
          </div>
        </div>
      )}

      {hasProject && <ToggleBar />}

      {/* Compass */}
      <div className="absolute top-4 right-4 glass rounded-full w-10 h-10 flex items-center justify-center text-sm select-none">N</div>

      {/* View mode label */}
      {hasProject && (
        <div className="absolute top-4 left-1/2 -translate-x-1/2 glass rounded-full px-4 py-1.5 text-xs text-gray-300">
          {viewMode === 'existing' ? '🏔️ Existing Site Conditions'
            : viewMode === 'proposed' ? '🏗️ Proposed Design'
            : '⟷ Comparing Existing vs Proposed'}
        </div>
      )}
    </div>
  )
}
