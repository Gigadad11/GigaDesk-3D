const BASE = `${import.meta.env.BASE_URL}api`

async function request(path, opts = {}) {
  const res = await fetch(`${BASE}${path}`, opts)
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: res.statusText }))
    throw new Error(err.detail || `HTTP ${res.status}`)
  }
  if (res.status === 204) return null
  return res.json()
}

export const api = {
  // Projects
  listProjects: () => request('/projects'),
  createProject: (data) => request('/projects', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) }),
  getProject: (id) => request(`/projects/${id}`),
  updateProject: (id, data) => request(`/projects/${id}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) }),
  deleteProject: (id) => request(`/projects/${id}`, { method: 'DELETE' }),

  // Files
  uploadFile: (projectId, file, category) => {
    const fd = new FormData()
    fd.append('file', file)
    fd.append('category', category)
    return request(`/projects/${projectId}/files`, { method: 'POST', body: fd })
  },
  listFiles: (projectId) => request(`/projects/${projectId}/files`),
  getFile: (id) => request(`/files/${id}`),
  patchFile: (id, data) => request(`/files/${id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) }),
  deleteFile: (id) => request(`/files/${id}`, { method: 'DELETE' }),
  modelUrl: (id) => `${BASE}/files/${id}/model`,

  // Terrain
  elevationTileUrl: (z, x, y) => `${BASE}/terrain/elevation/${z}/${x}/${y}`,
  satelliteTileUrl: (z, x, y) => `${BASE}/terrain/satellite/${z}/${x}/${y}`,
}
