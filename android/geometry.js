// Local B-rep geometry. No user code, scripts or file paths are executed.
import * as cad from 'replicad'
import { pockets } from '../src/design.js'
import { validate } from './design.js'
import { advancedBase, applyOperations, checkSolid } from './operations.js'

function polygon(points) {
  const pen = cad.draw(points[0])
  for (const p of points.slice(1)) pen.lineTo(p)
  return pen.close()
}
function profile(s) {
  if (s.shape === 'disc') return cad.drawCircle(s.width / 2)
  if (s.shape === 'profile') return polygon(s.outline.map(([x, y]) => [x * s.width, y * s.depth]))
  if (s.shape === 'square') {
    const w = s.width,
      t = s.wall + 4,
      r = s.relief,
      m = s.wall,
      end = w + 2 - m
    const centered = (pts) => polygon(pts.map(([x, y]) => [x - w / 2, y - w / 2]))
    const outer = centered([
      [r, 0],
      [w, 0],
      [w, t],
      [t, w],
      [0, w],
      [0, r]
    ]).fillet(2)
    return outer.cut(
      centered([
        [m, m],
        [end, m],
        [m, end]
      ]).fillet(5)
    )
  }
  return cad.drawRoundedRectangle(s.width, s.depth, s.radius || 0)
}
function solid(s, x, y, z, h) {
  return profile(s).sketchOnPlane('XY', [x, y, z]).extrude(h)
}
export function model(input, base) {
  const d = validate(input)
  const advanced = base ? undefined : advancedBase(d)
  if (advanced) checkSolid(advanced)
  let shape = base ?? advanced ?? solid(d, 0, 0, 0, d.height)
  const tray = d.shape === 'tray',
    floor = tray ? d.wall : d.height
  if (tray)
    for (const [x, y, width, depth] of pockets(d)) {
      const radius = Math.min(d.radius * 0.68, width * 0.4, depth * 0.4)
      shape = shape.cut(solid({ width, depth, radius }, x, y, floor, d.height))
    }
  for (const f of d.features) {
    const { x, y, op, height: h } = f
    const before = cad.measureVolume(shape)
    if (op === 'cut') shape = shape.cut(solid(f, x, y, -1, d.height + 2002))
    if (op === 'pocket') shape = shape.cut(solid(f, x, y, floor - h, h + 0.2))
    if (op === 'join') shape = shape.fuse(solid(f, x, y, floor - 0.1, h + 0.1))
    if (op === 'cup') {
      const outer = solid({ ...f, width: f.width + 2 * f.wall }, x, y, floor - 0.1, h + 0.1)
      shape = shape.fuse(outer).cut(solid(f, x, y, floor, h + 0.2))
    }
    if (Math.abs(cad.measureVolume(shape) - before) < 1e-7)
      throw Error('That mark misses the solid. Move it onto the part.')
  }
  shape = applyOperations(shape, d.ops)
  const volume_mm3 = cad.measureVolume(shape)
  if (shape.solids.length !== 1 || !Number.isFinite(volume_mm3) || !(volume_mm3 > 0))
    throw Error('Keep one connected solid. Check where the marks meet the part.')
  const [min, max] = shape.boundingBox.bounds
  const faces = shape.faces,
    edges = shape.edges
  const body = { name: 'Part', volume_mm3, bbox: { min, max }, faces: faces.length }
  function topology() {
    const options = { tolerance: 0.08, angularTolerance: 0.15 }
    const mesh = shape.mesh(options)
    const positions = [],
      vertices = []
    for (let i = 0; i < mesh.vertices.length; i += 3) positions.push(mesh.vertices.slice(i, i + 3))
    const surfaces = mesh.faceGroups.map(({ start, count, faceId }) => {
      const index = faces.findIndex((f) => f.hashCode === faceId)
      const triangles = []
      for (let i = start; i < start + count; i += 3) triangles.push(mesh.triangles.slice(i, i + 3))
      return { index, name: 'Surface ' + (index + 1), triangles }
    })
    const { lines, edgeGroups } = shape.meshEdges(options)
    const paths = edgeGroups
      .map(({ start, count, edgeId }) => {
        const index = edges.findIndex((e) => e.hashCode === edgeId)
        const path = []
        for (let i = start; i < start + count; i++) {
          path.push(positions.length)
          positions.push(lines.slice(i * 3, i * 3 + 3))
        }
        if (index >= 0 && !edges[index].isClosed)
          vertices.push(edges[index].startPoint.toTuple(), edges[index].endPoint.toTuple())
        return { index, path }
      })
      .filter((e) => e.index >= 0)
    return [{ name: body.name, positions, vertices, faces: surfaces, edges: paths }]
  }
  function measure(group) {
    const items = group.map(({ type, index, point }) => {
      if (type === 'face') return { type, shape: faces[index], area_mm2: cad.measureArea(faces[index]) }
      if (type === 'vertex') return { type, shape: cad.makeVertex(point), position: point }
      const edge = edges[index]
      const length_mm = edge.length
      return {
        type,
        shape: edge,
        length_mm,
        diameter: edge.isClosed && edge.geomType === 'CIRCLE' ? length_mm / Math.PI : null
      }
    })
    const result = { items: items.map(({ shape, ...info }) => info) }
    if (items.length === 2) {
      const tool = new cad.DistanceTool()
      try {
        result.distance_mm = tool.distanceBetween(items[0].shape, items[1].shape)
        const coords = (p) => {
          const v = [p.X(), p.Y(), p.Z()]
          p.delete()
          return v
        }
        result.from = coords(tool.wrapped.PointOnShape1(1))
        result.to = coords(tool.wrapped.PointOnShape2(1))
      } finally {
        tool.delete()
      }
    }
    return result
  }
  return {
    body,
    topology,
    measure,
    step: () => shape.blobSTEP(),
    stl: () => shape.blobSTL({ binary: true, tolerance: 0.03, angularTolerance: 0.12 })
  }
}

// The STL reader returns disconnected faces. Sew them into one closed shell
// before making a solid, including when the file came from our own exporter.
function readSTL(bytes) {
  const count = bytes.length >= 84 ? new DataView(bytes.buffer).getUint32(80, true) : 0
  let triangles = count
  if (bytes.length !== 84 + count * 50) {
    const ascii = new TextDecoder().decode(bytes)
    if (!/^\s*solid\b/i.test(ascii) || ascii.includes('\0')) throw Error()
    triangles = (ascii.match(/\bfacet\s+normal\b/gi) || []).length
  }
  if (triangles < 4) throw Error()
  if (triangles > 5000) throw Error('Use a simpler STL (up to 5,000 triangles) or choose STEP.')
  const oc = cad.getOC()
  const reader = new oc.StlAPI_Reader()
  const parts = new oc.TopoDS_Shape()
  oc.FS.writeFile('/import.stl', bytes)
  try {
    if (!reader.Read(parts, 'import.stl')) throw Error()
    const faces = cad.cast(parts).faces
    if (faces.length !== triangles) throw Error()
    const shell = cad.weldShellsAndFaces(faces)
    if (!shell.wrapped.Closed()) throw Error()
    return cad.makeSolid([shell]).simplify()
  } finally {
    oc.FS.unlink('/import.stl')
    reader.delete()
    parts.delete()
  }
}

export async function fromFile({ source, design }) {
  let shape
  try {
    if (source.format === 'stl') shape = readSTL(new Uint8Array(await source.blob.arrayBuffer()))
    else {
      if (!(await source.blob.slice(0, 128).text()).includes('ISO-10303-21')) throw Error()
      shape = await cad.importSTEP(source.blob)
    }
    const solids = shape.solids
    if (solids.length !== 1 || solids[0].faces.length !== shape.faces.length) throw Error()
    shape = solids[0]
    if (!shape.faces.length || shape.faces.length > 5000) throw Error()
  } catch (e) {
    if (e?.message?.startsWith('Use a simpler STL')) throw e
    throw Error('Choose a STEP or STL with one closed solid. Check for open edges or separate parts.')
  }
  const [min, max] = shape.boundingBox.bounds
  const [width, depth, height] = max.map((v, i) => v - min[i])
  const bounds = validate({ shape: 'box', width, depth, height, features: [] })
  const d = design ? validate(design) : bounds
  if (['shape', 'radius', 'width', 'depth', 'height'].some((k) => d[k] !== bounds[k]))
    throw Error('The imported base has fixed dimensions. Add a hole or a raised feature instead.')
  const base = shape.translate([-(max[0] + min[0]) / 2, -(max[1] + min[1]) / 2, -min[2]])
  return { design: d, part: model(d, base) }
}
