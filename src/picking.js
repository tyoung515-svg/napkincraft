import * as T from 'three'

// A parallel mesh preserves the link between pick triangles and native face numbers.
export function selectable(bodies) {
  const faces = [],
    edges = [],
    corners = [],
    triangles = [],
    positions = [],
    indices = []
  for (const b of bodies) {
    const offset = positions.length / 3
    for (const p of b.positions) positions.push(...p)
    for (const f of b.faces) {
      const face = { type: 'face', body: b.name, index: f.index, points: b.positions, triangles: f.triangles }
      faces.push(face)
      for (const t of f.triangles) {
        indices.push(offset + t[0], offset + t[1], offset + t[2])
        triangles.push(face)
      }
    }
    for (const e of b.edges)
      edges.push({ type: 'edge', body: b.name, index: e.index, path: e.path.map((i) => b.positions[i]) })
    for (const point of b.vertices) corners.push({ type: 'vertex', body: b.name, point })
  }
  const geom = new T.BufferGeometry()
  geom.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  geom.setIndex(indices)
  const mesh = new T.Mesh(geom, new T.MeshBasicMaterial({ side: T.DoubleSide }))
  const ray = new T.Raycaster()
  function pick(x, y, camera, w, h, mode, radius) {
    const px = (camera.right - camera.left) / (camera.zoom * w)
    const hitAt = (a, b) => {
      ray.setFromCamera(new T.Vector2((a * 2) / w - 1, 1 - (b * 2) / h), camera)
      return ray.intersectObject(mesh)[0]
    }
    const hit = hitAt(x, y)
    const screen = (p) => {
      const v = new T.Vector3(...p).project(camera)
      return [((1 + v.x) * w) / 2, ((1 - v.y) * h) / 2, v.z]
    }
    const near = []
    function consider(item, p, s) {
      const d = Math.hypot(s[0] - x, s[1] - y)
      if (d <= radius) near.push({ item, p, s, d })
    }
    if (mode === 'auto' || mode === 'vertex') for (const c of corners) consider(c, c.point, screen(c.point))
    if (mode === 'auto' || mode === 'edge')
      for (const edge of edges) {
        let u = screen(edge.path[0])
        for (let i = 1; i < edge.path.length; i++) {
          const v = screen(edge.path[i]),
            dx = v[0] - u[0],
            dy = v[1] - u[1]
          const t = Math.min(1, Math.max(0, ((x - u[0]) * dx + (y - u[1]) * dy) / (dx * dx + dy * dy || 1)))
          const a = u[0] + dx * t,
            b = u[1] + dy * t
          if (Math.abs(x - a) <= radius && Math.abs(y - b) <= radius) {
            const p = edge.path[i - 1].map((n, k) => n + (edge.path[i][k] - n) * t)
            consider(edge, p, [a, b, u[2] + (v[2] - u[2]) * t])
          }
          u = v
        }
      }
    // Prefer visible corners. Reject boundaries behind a nearer surface.
    near.sort(
      (a, b) =>
        (a.item.type === 'vertex' ? 0 : 1) - (b.item.type === 'vertex' ? 0 : 1) ||
        Math.round(a.d * 10) - Math.round(b.d * 10) ||
        a.s[2] - b.s[2]
    )
    for (const { item, p, s } of near) {
      const front = hitAt(s[0], s[1])
      if (!front || new T.Vector3(...p).sub(front.point).dot(ray.ray.direction) < px * 0.6 + 0.001)
        return { ...item, anchor: p }
    }
    if (!hit || mode === 'edge') return null
    const face = triangles[hit.faceIndex],
      anchor = hit.point.toArray()
    return mode === 'vertex'
      ? { type: 'vertex', body: face.body, point: anchor, anchor, free: true }
      : { ...face, anchor }
  }
  return {
    faces,
    pick,
    dispose() {
      mesh.geometry.dispose()
      mesh.material.dispose()
    }
  }
}

// Locate opposing contact planes from the model. Never use the requested stock thickness as a reading.
export function boardGaps(faces) {
  return ['XPad', 'YPad'].map((pad, k) => {
    const planes = []
    for (const face of faces) {
      if (![pad, 'CornerClamp'].includes(face.body) || !face.triangles.length) continue
      const points = face.triangles.flatMap((t) => t.map((i) => face.points[i]))
      const coord = points[0][k]
      if (!points.every((p) => Math.abs(p[k] - coord) < 1e-5)) continue
      const axis = 1 - k
      if (!points.some((p) => p[axis] < -10) || !points.some((p) => p[axis] > -10)) continue
      planes.push({ face, coord })
    }
    const outer = planes.filter((p) => p.face.body === pad).sort((a, b) => b.coord - a.coord)[0]
    const inner = planes
      .filter((p) => p.face.body === 'CornerClamp' && p.coord > outer?.coord)
      .sort((a, b) => a.coord - b.coord)[0]
    if (!outer || !inner) throw Error('Could not find the contact faces.')
    return [inner.face, outer.face]
  })
}
