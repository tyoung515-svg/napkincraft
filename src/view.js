import { request, phone } from './platform.js'
import { faceColor } from './colors.js'
import { ruler } from './measure.js'
import * as T from 'three'
import { STLLoader } from 'three/addons/loaders/STLLoader.js'
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'

// Depth-based contact shading for the recesses of the actual CAD mesh.
const fragment = `
uniform sampler2D picture, depths;
uniform vec2 pixel;
uniform float range;
varying vec2 uv0;
void main(){
  vec4 color=texture2D(picture,uv0);
  float z=texture2D(depths,uv0).r;
  vec2 dz=vec2(dFdx(z),dFdy(z))*range;
  if(color.a<.01) discard;
  float seed=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.005837))))*6.283;
  if(length(dz)>6.)dz=vec2(0.);float shade=0.;
  for(int i=0;i<40;i++){
    float q=(float(i)+.5)/40.;
    float angle=seed+float(i)*2.39996;
    vec2 dir=vec2(cos(angle),sin(angle))*(1.+q*q*128.);
    float h=(z-texture2D(depths,uv0+dir*pixel).r)*range;
    float dist=length(vec3(dir,h));
    shade+=clamp((h+dot(dz,dir)-.45)/dist,0.,1.)*(1.-smoothstep(18.,195.,dist));
  }
  gl_FragColor=vec4(color.rgb*max(.4,1.-shade*.055),color.a);
  #include <colorspace_fragment>
}`
export function viewport(canvas, onMove, addText) {
  const renderer = new T.WebGLRenderer({ canvas, alpha: true, antialias: true, preserveDrawingBuffer: true })
  const scene = new T.Scene(),
    camera = new T.OrthographicCamera()
  camera.up.set(0, 0, 1)
  const hidden = new Set()
  const visible = (body) => !hidden.has(body.name)
  const measure = ruler(canvas, camera, addText, visible)
  const controls = new OrbitControls(camera, canvas)
  controls.enablePan = false
  controls.minZoom = 0.35
  controls.maxZoom = 6
  const hemi = new T.HemisphereLight(0xfffaff, 0xaca7ed, 1.65)
  hemi.position.set(0, 0, 1)
  scene.add(hemi)
  for (const [position, intensity, color] of [
    [[-3, -4, 7], 2.05, 0xfff9f3],
    [[2, 4, 3], 1.6, 0xe3edff],
    [[3, -1, 0.2], 0.38, 0xe8deff]
  ]) {
    const light = new T.DirectionalLight(color, intensity)
    light.position.set(...position)
    scene.add(light)
  }
  const target = new T.WebGLRenderTarget(1, 1, { depthTexture: new T.DepthTexture(1, 1), samples: 4 })
  const post = new T.Scene(),
    screen = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1)
  const uniforms = {
    picture: { value: target.texture },
    depths: { value: target.depthTexture },
    pixel: { value: new T.Vector2() },
    range: { value: 1 }
  }
  post.add(
    new T.Mesh(
      new T.PlaneGeometry(2, 2),
      new T.ShaderMaterial({
        uniforms,
        vertexShader: 'varying vec2 uv0;void main(){uv0=uv;gl_Position=vec4(position.xy,0.,1.);}',
        fragmentShader: fragment
      })
    )
  )
  let model,
    span = 1,
    w,
    h,
    face = 'Isometric',
    drag = false
  function render() {
    if (!model) return
    if (drag || phone) renderer.render(scene, camera)
    else {
      renderer.setRenderTarget(target)
      renderer.render(scene, camera)
      renderer.setRenderTarget(null)
      uniforms.range.value = (camera.far * canvas.height * camera.zoom) / (camera.top * 2)
      renderer.render(post, screen)
    }
    measure.paint()
    onMove(camera.zoom, face)
  }
  function resize() {
    w = canvas.clientWidth
    h = canvas.clientHeight
    if (!w || !h) return
    const ratio = Math.min(phone ? 1.75 : 2, 1550 / Math.max(w, h))
    renderer.setPixelRatio(ratio)
    renderer.setSize(w, h, false)
    target.setSize(canvas.width, canvas.height)
    uniforms.pixel.value.set(1 / canvas.width, 1 / canvas.height)
    const scale = span / Math.min(w * 0.77, h * 0.86)
    Object.assign(camera, {
      left: (-w * scale) / 2,
      right: (w * scale) / 2,
      top: (h * scale) / 2,
      bottom: (-h * scale) / 2,
      near: 0.01,
      far: span * 8
    })
    camera.updateProjectionMatrix()
    render()
  }
  const angles = {
    Isometric: [0.62, -1, 1.02],
    Top: [0, 0, 1],
    Front: [0, -1, 0],
    Right: [1, 0, 0],
    Back: [0, 1, 0],
    Left: [-1, 0, 0],
    Bottom: [0, 0, -1]
  }
  function orient(name) {
    face = name
    camera.position
      .set(...angles[name])
      .normalize()
      .multiplyScalar(span * 3)
      .add(controls.target)
    camera.zoom = 1
    controls.update()
    resize()
  }
  controls.addEventListener('start', () => {
    drag = true
  })
  controls.addEventListener('change', () => {
    if (drag) face = 'Custom'
    render()
  })
  controls.addEventListener('end', () => {
    drag = false
    render()
  })
  new ResizeObserver(resize).observe(canvas)
  const ray = new T.Raycaster()
  function cast([u, v]) {
    ray.setFromCamera(new T.Vector2(u * 2 - 1, 1 - v * 2), camera)
    return ray.ray
  }
  function project(uv) {
    const info = {
      position: camera.position.toArray(),
      target: controls.target.toArray(),
      up: camera.up.toArray(),
      width: (camera.right * 2) / camera.zoom,
      height: (camera.top * 2) / camera.zoom
    }
    const xy = uv.map(([u, v]) => [u, v])
    if (!model) return { points: xy.map(([u, v]) => [u * w, -v * h]) }
    const center = [0, 1].map((k) => {
      const a = uv.map((p) => p[k])
      return (Math.min(...a) + Math.max(...a)) / 2
    })
    cast(center)
    const intersection = ray.intersectObject(model)[0]
    const hit = intersection?.point
    let surface
    if (hit && intersection.face) {
      const normal = intersection.face.normal.clone().transformDirection(model.matrixWorld)
      const tangent = new T.Plane().setFromNormalAndCoplanarPoint(normal, hit)
      const surfacePoints = []
      const step = Math.max(1, Math.ceil(xy.length / 40))
      for (let i = 0; i < xy.length; i += step) {
        const r = cast(xy[i])
        if (Math.abs(normal.dot(r.direction)) < 0.05) continue
        const point = r.intersectPlane(tangent, new T.Vector3())
        if (point) surfacePoints.push(point.toArray().map((v) => Math.round(v * 100) / 100))
      }
      surface = { normal: normal.toArray().map((v) => Math.round(v * 10000) / 10000), surfacePoints }
    }
    const plane = new T.Plane(new T.Vector3(0, 0, 1), -(hit?.z ?? controls.target.z))
    const points = xy.map((p) => {
      const r = cast(p)
      if (Math.abs(r.direction.z) < 0.02) return [0, 0]
      const a = r.intersectPlane(plane, new T.Vector3())
      return a ? [a.x, a.y] : [0, 0]
    })
    return { points, hit: hit?.toArray(), camera: info, surface }
  }
  let ranges = []
  function tint(colors) {
    if (!model || !ranges.length) return
    const attr = model.geometry.attributes.color
    for (const { start, end, body, face } of ranges) {
      const c = new T.Color(faceColor(colors, body, face))
      for (let i = start; i < end; i++) attr.setXYZ(i, c.r, c.g, c.b)
    }
    attr.needsUpdate = true
    render()
  }
  async function preparePaint(id, colors) {
    if (!model) return
    if (!ranges.length) {
      const original = model
      const response = await request('/topology/' + id)
      if (!response.ok) throw Error('Geometry unavailable.')
      const bodies = await response.json()
      if (!model || model !== original || ranges.length) return
      const xyz = [],
        sections = []
      for (const b of bodies)
        for (const f of b.faces) {
          const start = xyz.length / 3
          for (const tri of f.triangles) for (const i of tri) xyz.push(...b.positions[i])
          sections.push({ start, end: xyz.length / 3, body: b.name, face: f.name, index: f.index })
        }
      const raw = new T.BufferGeometry()
      raw.setAttribute('position', new T.Float32BufferAttribute(xyz, 3))
      raw.setAttribute('color', new T.BufferAttribute(new Float32Array(xyz.length), 3))
      const geom = toCreasedNormals(raw, Math.PI / 5)
      geom.computeBoundingBox()
      model.geometry.dispose()
      model.geometry = geom
      model.material.vertexColors = true
      model.material.color.set(0xffffff)
      model.material.needsUpdate = true
      ranges = sections
    }
    tint(colors)
  }
  // Keep the original vertex offsets for face colors and markup raycasts.
  // Only the draw index changes. CAD geometry and exports stay complete.
  function showParts(exclude) {
    if (!model || !ranges.length) return
    const geometry = model.geometry
    hidden.clear()
    for (const name of exclude) hidden.add(name)
    if (hidden.size) {
      if (!geometry.index)
        geometry.setIndex(new T.BufferAttribute(new Uint32Array(geometry.attributes.position.count), 1))
      let count = 0
      for (const { start, end, body } of ranges) {
        if (hidden.has(body)) continue
        for (let i = start; i < end; i++) geometry.index.array[count++] = i
      }
      geometry.index.needsUpdate = true
      geometry.setDrawRange(0, count)
    } else if (geometry.index) {
      for (let i = 0; i < geometry.index.count; i++) geometry.index.array[i] = i
      geometry.index.needsUpdate = true
      geometry.setDrawRange(0, geometry.index.count)
    }
    render()
  }
  function surface(x, y) {
    const rect = canvas.getBoundingClientRect()
    cast([(x - rect.left) / rect.width, (y - rect.top) / rect.height])
    const hit = ray.intersectObject(model)[0]
    return hit && ranges.find((r) => r.start <= hit.face.a && r.end > hit.face.a)
  }
  return {
    measure,
    preparePaint,
    visible,
    showParts,
    tint,
    surface,
    orient,
    project,
    enable: (yes) => {
      controls.enabled = yes
    },
    zoom: (factor) => {
      camera.zoom = T.MathUtils.clamp(camera.zoom * factor, 0.35, 6)
      camera.updateProjectionMatrix()
      render()
    },
    load(data, orientation = 'Isometric') {
      canvas.style.visibility = data ? 'visible' : 'hidden'
      measure.close()
      ranges = []
      hidden.clear()
      if (model) {
        scene.remove(model)
        model.geometry.dispose()
        model.material.dispose()
        model = null
      }
      if (!data) {
        renderer.clear()
        return
      }
      const raw = new STLLoader().parse(data)
      const geom = toCreasedNormals(raw, Math.PI / 5)
      raw.dispose()
      geom.computeBoundingBox()
      const size = geom.boundingBox.getSize(new T.Vector3())
      geom.boundingBox.getCenter(controls.target)
      span = size.length()
      model = new T.Mesh(
        geom,
        new T.MeshStandardMaterial({ color: 0x9d95eb, roughness: 0.48, metalness: 0.045 })
      )
      // A little extra skylight reaches the upper surfaces.
      const height = Math.max(size.z, 0.001)
      model.material.onBeforeCompile = (shader) => {
        shader.vertexShader =
          'varying float lift;\n' +
          shader.vertexShader.replace(
            '#include <begin_vertex>',
            '#include <begin_vertex>\n lift=(position.z-(' +
              geom.boundingBox.min.z.toFixed(6) +
              '))/' +
              height.toFixed(6) +
              ';'
          )
        shader.fragmentShader =
          'varying float lift;\n' +
          shader.fragmentShader.replace(
            '#include <color_fragment>',
            '#include <color_fragment>\n diffuseColor.rgb*=mix(.82,1.16,lift);'
          )
      }
      scene.add(model)
      orient(orientation)
    }
  }
}
