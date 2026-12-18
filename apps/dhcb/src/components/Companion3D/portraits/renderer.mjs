import {
  BufferAttribute,
  BufferGeometry,
  DoubleSide,
  DynamicDrawUsage,
  Group,
  Mesh,
  OrthographicCamera,
  Scene,
  ShaderMaterial,
  Texture,
  Vector2,
  Vector3,
  WebGLRenderer,
} from 'three'
import { bodyProfile, fitArm, fitBody } from './body.mjs'
import { buildArmor } from './armor'
import { armJoints } from './skeleton'

// Gốc chung của GLB và giáp tại cổ. Một mét của GLB bằng 3200 đơn vị dựng hình.
const vs = `
attribute vec4 aMetal;
varying vec4 vMetal;
varying vec3 vNormal;
varying vec2 vUv;
varying float vLuma;
void main(){
  vec3 n = normalize(normalMatrix * normal);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
  vMetal=aMetal;
  vNormal=n;
  vUv=uv;
  vLuma=1.+(n.x-normal.x)*.31+(n.y-normal.y)*.19;
}`
const fs = `
precision highp float;
uniform bool uArmor;
varying vec4 vMetal;
varying vec3 vNormal;
varying vec2 vUv;
varying float vLuma;
uniform sampler2D uAtlas;
uniform vec4 uColor;
uniform bool uBackdrop;
uniform bool uFull;
uniform float uAlloy;
uniform float uReflect;
uniform vec2 uLight;
// Phản xạ GGX trong không gian tuyến tính. Đèn chính phía trên và hai dải sáng
// hai bên giúp phân biệt cạnh giáp mà không cần tải bản đồ môi trường HDR.
vec3 studio(vec3 base,vec3 n,float roughness){
  n=n.z<0.?-n:n;
  vec3 albedo=sRGBTransferEOTF(vec4(base,1.)).rgb;
  vec3 key=normalize(vec3(-.55,.7,1.));
  vec3 h=normalize(key+vec3(0.,0.,1.));
  float nl=max(0.,dot(n,key)), nv=max(.001,n.z), nh=max(0.,dot(n,h));
  // Giảm nhấp nháy của điểm sáng nhỏ khi các ngón tay chuyển động.
  vec3 dn=fwidth(n);
  float a2=min(1.,pow(roughness,4.)+min(.12,.25*dot(dn,dn)));
  float denom=nh*nh*(a2-1.)+1.;
  float D=a2/(3.141593*denom*denom);
  float V=.5/max(.001,nl*sqrt(nv*nv*(1.-a2)+a2)+nv*sqrt(nl*nl*(1.-a2)+a2));
  vec3 f0=mix(vec3(.04),albedo,.62);
  vec3 F=mix(f0,vec3(1.),pow(1.-h.z,5.));
  vec3 r=reflect(vec3(0.,0.,-1.),n);
  vec3 rim=mix(vec3(.34,.75,1.),vec3(1.,.64,.4),smoothstep(-.35,.35,n.x));
  float strip=smoothstep(.73,.99,abs(r.x))*(1.-smoothstep(.15,.66,abs(r.y-.12)));
  float edge=pow(max(0.,1.-nv),4.);
  vec3 radiance=albedo*(.33+.60*nl+.14*n.y)+.48*nl*D*V*F;
  radiance+=rim*(strip*.54+.30*edge)*mix(f0,vec3(1.),.24+.76*edge);
  // Nén phần vượt ngưỡng để giữ sắc kim loại dưới vùng sáng mạnh.
  vec3 peak=max(vec3(0.),radiance-.72);
  return sRGBTransferOETF(vec4(min(radiance,vec3(.72))+peak/(1.+peak/.28),1.)).rgb;
}
void main(){
  if(uArmor){
    vec3 color=studio(vMetal.rgb,normalize(vNormal),.36);
    gl_FragColor=vec4(mix(color,vMetal.rgb,vMetal.a),1.);
    return;
  }
  vec3 c=mix(vec3(1.),texture2D(uAtlas,vUv).rgb,uColor.a);
  if(uBackdrop){
    float opacity=smoothstep(0.,.105,min(vUv.x,1.-vUv.x));
    gl_FragColor=vec4(c*opacity,opacity);
    return;
  }
  vec3 n=normalize(vNormal);
  // Dải phản xạ mềm trên lớp giáp, tách khỏi da, mắt và nền ảnh.
  vec3 panelDir=normalize(vec3(-.62+uLight.x*.45,.46+uLight.y*.25,1.));
  float reflection=pow(max(0.,dot(n,panelDir)),32.);
  if(uFull){
    float spec=pow(max(0.,dot(n,normalize(vec3(uLight,1.)))),26.);
    gl_FragColor=vec4(c+.065*spec*length(uLight)+.08*reflection*uReflect,1.);
    return;
  }


  vec3 lit=c*uColor.rgb*clamp(vLuma,.76,1.24);
  if(uColor.a<.5 && vUv.y>0.){
    float x=abs(2.*vUv.x-1.);
    float groove=1.-smoothstep(.0,.085,abs(fract(3.5*x+.5)-.5));
    float enamel=.68+.36*smoothstep(.35,.94,vUv.y);
    lit*=enamel*(1.-.42*x*x)*(1.-.12*groove);
  }
  // Không chiếu đèn kim loại lên lớp màu gốc của da và mắt.
  if(uAlloy>0.) lit=mix(lit,studio(c,n,.44),uAlloy*.86);
  gl_FragColor=vec4(lit+.075*reflection*uReflect,1.);
}`

// Độ lệch dọc của đường khép môi theo ảnh gốc, tính bằng tỉ lệ chiều cao ảnh.
const lipOffsets = new Map([
  ['Bạch Kim', -0.6 / 854],
  ['Samurai', 4.8 / 839],
  ['Lục Diệp', 2.8 / 839],
  ['Ngân Hà Bạc', 0.3 / 805],
  ['Đại Dương', 11.4 / 773],
  ['Học Giả', 6 / 854],
  ['Kỹ Sư', 4.6 / 903],
  ['Sen Ngọc', 0.7 / 898],
  ['Lăng Kính', 1.1 / 973],
  ['Hắc Tinh', -2.3 / 871],
  ['Hồng Ngọc', 0.4 / 881],
  ['Sa Mạc', -0.4 / 854],
  ['Chỉ Huy', 2.9 / 1060],
  ['Bạch Ngọc', -0.8 / 936],
  ['Ngân Hà', 0.4 / 990],
  ['Băng Tinh', -1.1 / 833],
  ['Thái Dương', 0.9 / 893],
  ['Lam Quang', -4.1 / 947],
  ['Hổ Phách', -0.3 / 844],
  ['Phong', -0.1 / 920],
  ['Tử Quang', 1.8 / 866],
  ['Bắc Cực', -0.9 / 973],
  ['Bạc Hà', -2.5 / 908],
  ['Neon', -5.4 / 833],
  ['Thép', -3.4 / 903],
  ['Mầm Xanh', 0.4 / 800],
])

function alignLips(uv, offset) {
  // Lưới Face của sculpt.mjs có hai vòng trùng nhau tại khe môi.
  const stride = 109 * 2
  const center = 54 * 2
  if (uv.length !== 46 * stride) return uv
  let seam = center + stride
  while (seam < uv.length && uv[seam + 1] !== uv[seam + 1 - stride]) seam += stride
  if (seam >= uv.length) return uv
  const result = uv.slice()
  for (let i = 0; i < uv.length; i += 2) {
    const x = Math.abs(uv[i] - uv[seam]) * 1024
    const y = Math.abs(uv[i + 1] - uv[seam + 1]) * 1536
    const t = Math.min(1, y / 52)
    const blend = Math.max(0, Math.min(1, (86 - x) / 42))
    result[i + 1] += offset * blend * (1 - t * t * (3 - 2 * t))
  }
  return result
}

function loadBinary(buffer) {
  const h = new DataView(buffer)
  if (
    h.getUint32(0, true) !== 0x46546c67 ||
    h.getUint32(4, true) !== 2 ||
    h.getUint32(8, true) !== buffer.byteLength
  )
    throw Error('Tệp GLB không hợp lệ')
  const len = h.getUint32(12, true)
  const doc = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 20, len)))
  const offset = 28 + len
  function view(id, type) {
    const v = doc.bufferViews[id]
    return new type(buffer, offset + (v.byteOffset || 0), v.byteLength / type.BYTES_PER_ELEMENT)
  }
  const get = (ref, type = Float32Array) => view(doc.accessors[ref].bufferView, type)
  const offsetY = lipOffsets.get(doc.nodes[0].name)
  const arm = []
  const meshes = doc.nodes
    .filter((n) => n.mesh != null)
    .map((node) => {
      const m = doc.meshes[node.mesh],
        p = m.primitives[0],
        a = p.attributes
      // Mỗi cặp tay dùng chung hình học trong một GLB, hai bộ khớp độc lập.
      if (a.COLOR_0 != null && node.extras?.joint != null) {
        if (node.extras.side === 1)
          arm[node.extras.joint] = {
            position: get(a.POSITION).map((x) => x * 3200),
            normal: get(a.NORMAL),
            metal: get(a.COLOR_0),
            faces: get(p.indices, Uint16Array),
          }
        return null
      }
      const b = doc.materials[p.material].pbrMetallicRoughness
      const color = b.baseColorFactor.map((v) => Math.pow(v, 1 / 2.2))
      color[3] = b.baseColorTexture ? 1 : 0
      const targets = []
      ;(p.targets || []).forEach((target, i) => {
        const sp = doc.accessors[target.POSITION].sparse
        if (sp)
          targets.push({
            key: m.extras.targetNames[i],
            indices: view(sp.indices.bufferView, Uint16Array),
            delta: view(sp.values.bufferView, Float32Array),
          })
      })
      let position = get(a.POSITION)
      const uv =
        a.TEXCOORD_0 == null ? new Float32Array((position.length / 3) * 2) : get(a.TEXCOORD_0)
      if (offsetY != null && m.name === 'Teeth' && position.length === 4 * 21 * 3) {
        // Đưa giữa cung răng sát môi hơn để giảm thị sai khi quay đầu.
        position = position.slice()
        for (let i = 0; i < position.length; i += 3) {
          const vertex = i / 3
          const u = (vertex % 21) / 10 - 1
          uv[vertex * 2] = (u + 1) / 2
          uv[vertex * 2 + 1] = Math.floor(vertex / 21) / 3
          position[i + 2] += 0.006 * Math.max(0, 1 - u * u)
        }
      }
      // Mép cổ áo gốc bị cắt ngang. Uốn phần dưới để lọt vào đường viền cong
      // của yếm ngực, giữ nguyên các đỉnh sát cổ và dữ liệu GLB ban đầu.
      const work = targets.length || m.name.startsWith('Collar') ? position.slice() : position
      if (m.name.startsWith('Collar')) {
        for (let i = 0; i < work.length; i += 3) {
          const rise = 19 + 130 * ((work[i] * 3200) / 460) ** 2
          work[i + 1] += (rise / 3200) * Math.max(0, 1 - (work[i + 1] * 3200) / 190)
        }
      }
      return {
        name: m.name,
        socket: node.extras,
        head: doc.nodes[1].children.includes(doc.nodes.indexOf(node)),
        position,
        work,
        normal: get(a.NORMAL),
        uv: m.name === 'Face' && offsetY != null ? alignLips(uv, offsetY) : uv,
        faces: get(p.indices, Uint16Array),
        targets,
        color,
      }
    })
  return {
    lipOffset: offsetY,
    meshes: meshes.filter(Boolean),
    arm,
    jpeg: view(doc.images[0].bufferView, Uint8Array),
  }
}
function morph(m, weights) {
  if (!m.targets.length) return false
  let changed = false
  for (const t of m.targets) {
    const w = weights[t.key] || 0
    if (t.w !== w) changed = true
    t.w = w
  }
  if (!changed) return false
  const a = m.work
  a.set(m.position)
  for (const { w, indices, delta } of m.targets) {
    if (!w) continue
    for (let i = 0, k = 0; i < indices.length; i++, k += 3) {
      const j = indices[i] * 3
      a[j] += w * delta[k]
      a[j + 1] += w * delta[k + 1]
      a[j + 2] += w * delta[k + 2]
    }
  }
  return true
}
function camera(width, height) {
  const h = Math.max(2350, (2230 * height) / width)
  return [(2 * height) / (h * width), 2 / h, 0, 575]
}
async function decodeJpeg(bytes) {
  const blob = new Blob([bytes], { type: 'image/jpeg' })
  if (typeof createImageBitmap === 'function') return createImageBitmap(blob)
  const url = URL.createObjectURL(blob)
  try {
    const image = new Image()
    image.src = url
    await image.decode()
    return image
  } finally {
    URL.revokeObjectURL(url)
  }
}
function createScene(canvas, model, image, armor, fit) {
  const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true })
  const scene = new Scene()
  const units = new Vector3(3200, 3200, 3200)
  const lens = new OrthographicCamera(-1, 1, 1, -1, 0, 4000)
  const pivot = new Group(),
    head = new Group(),
    chest = new Group()
  scene.add(pivot)
  pivot.position.y = -1650
  pivot.add(head, chest)
  const atlas = new Texture(image)
  atlas.flipY = false
  atlas.anisotropy = renderer.capabilities.getMaxAnisotropy()
  atlas.needsUpdate = true
  const light = new Vector2()
  const fullView = { value: false }
  // Bốn GLB gốc đặt cổ thấp hơn gốc thân 733 đơn vị. Giáp dựng rời bám thân.
  const collar = new Group()
  collar.position.y = armor.torso ? -733 : 0
  chest.add(collar)
  const parts = []
  function add(m, socket = m.socket) {
    const geometry = new BufferGeometry()
    const position = new BufferAttribute(m.work ?? m.position, 3)
    if (m.targets?.length) position.setUsage(DynamicDrawUsage)
    geometry.setAttribute('position', position)
    geometry.setAttribute('normal', new BufferAttribute(m.normal, 3))
    if (m.metal) geometry.setAttribute('aMetal', new BufferAttribute(m.metal, 4))
    else geometry.setAttribute('uv', new BufferAttribute(m.uv, 2))
    geometry.setIndex(new BufferAttribute(m.faces, 1))
    const plate = m.name === 'Breastplate'
    const material = new ShaderMaterial({
      vertexShader: vs,
      fragmentShader: fs,
      side: DoubleSide,
      uniforms: {
        uAtlas: { value: atlas },
        uLight: { value: light },
        uArmor: { value: !!m.metal },
        uColor: { value: m.color ?? [1, 1, 1, 1] },
        uBackdrop: { value: m.name === 'Scene' },
        uFull: fullView,
        uReflect: { value: m.head ? 0 : 1 },
        uAlloy: { value: socket ? (socket.joint >= 2 ? 0.94 : 0.68) : plate ? 1 : 0 },
      },
    })
    const mesh = new Mesh(geometry, material)
    mesh.matrixAutoUpdate = false
    mesh.frustumCulled = false
    const parent = m.head ? head : m.metal ? chest : collar
    parent.add(mesh)
    parts.push({ mesh, m, socket, position })
  }
  for (const m of fit?.meshes ?? model.meshes) {
    if (!m.name.startsWith('Shoulder.')) add(m)
  }
  if (armor.torso) add(armor.torso)
  for (const side of [-1, 1]) armor.arm.forEach((m, joint) => add(m, { side, joint }))
  // Gỡ cả các listener dispose của bộ đệm cũ trước khi Three.js tạo lại context.
  function release() {
    for (const { mesh } of parts) {
      mesh.geometry.dispose()
      mesh.material.dispose()
    }
    atlas.dispose()
  }
  canvas.addEventListener('webglcontextlost', release)
  let width, height
  return {
    draw(frame) {
      const w = canvas.width,
        h = canvas.height
      const full = !!fit && frame.full
      if (width !== w || height !== h || fullView.value !== full) {
        width = w
        height = h
        fullView.value = full
        renderer.setViewport(0, 0, w, h)
        const [sx, sy, dx, dy] = fit ? fit.view(w, h, full) : camera(w, h)
        lens.position.set(-dx, -dy, 2000)
        lens.right = 1 / sx
        lens.left = -lens.right
        lens.top = 1 / sy
        lens.bottom = -lens.top
        lens.updateProjectionMatrix()
      }
      light.set(frame.yaw * 2, frame.pitch * 2)
      pivot.rotation.z = full ? 0 : frame.gesture.lean * 0.55 + frame.drift * 0.0011
      head.rotation.set(
        full ? -frame.pitch * 0.24 : -frame.pitch,
        full ? frame.yaw * 0.32 : frame.yaw,
        full ? 0 : frame.roll,
        'ZYX',
      )
      head.position.set(full ? 0 : frame.drift, 1650 + (full ? 0 : frame.breath), 0)
      chest.position.y = 1650 + (full ? 0 : frame.breath * 0.76)
      const joints = full
        ? []
        : [-1, 1].map((side) => {
            const { upper, fore, hand, digits } = armJoints(
              side,
              side === -1 ? frame.gesture.right : frame.gesture.left,
            )
            const chain = [upper, fore, hand, ...digits.flat()]
            return { chain, cap: fit && fitArm(fit, side, chain) }
          })
      for (const { mesh, m, socket, position } of parts) {
        mesh.visible = !(full ? socket : m.idleOnly)
        if (!mesh.visible) continue
        if (socket) {
          const rig = joints[socket.side === 1 ? 1 : 0]
          mesh.matrix.fromArray(
            rig.cap && m.name?.startsWith('Pauldron') ? rig.cap : rig.chain[socket.joint],
          )
        } else mesh.matrix.identity()
        if (!m.metal) {
          mesh.matrix.scale(units)
          if (morph(m, frame.weights)) position.needsUpdate = true
        }
        mesh.matrixWorldNeedsUpdate = true
      }
      renderer.render(scene, lens)
    },
    destroy() {
      canvas.removeEventListener('webglcontextlost', release)
      release()
      renderer.dispose()
    },
  }
}
const textures = import.meta.glob(
  [
    '../../../../../../docs/design/companion/*.webp',
    '!../../../../../../docs/design/companion/{13,23}_*.webp',
  ],
  { eager: true, query: '?url', import: 'default' },
)
async function renderer(canvas, bytes, name, signal) {
  const profile = bodyProfile(name)
  const model = loadBinary(bytes),
    armor =
      model.arm.length || model.meshes.some((m) => m.socket)
        ? { arm: model.arm }
        : buildArmor(name),
    image = profile ? new Image() : await decodeJpeg(model.jpeg)
  let state, fit
  try {
    if (profile) {
      image.src = textures['../../../../../../docs/design/companion/' + profile.source]
      await image.decode()
      signal?.throwIfAborted()
      fit = fitBody(model, profile, image.naturalWidth, image.naturalHeight)
    }
    signal?.throwIfAborted()
    state = createScene(canvas, model, image, armor, fit)
  } catch (err) {
    image.close?.()
    throw err
  }
  let lastFrame
  // Three.js phục hồi bộ đệm trước listener này. Vẽ lại cả khi đang giảm chuyển động.
  const restore = () => {
    if (lastFrame) state.draw(lastFrame)
  }
  canvas.addEventListener('webglcontextrestored', restore)
  return {
    scene: profile ? image.src : undefined,
    draw(frame) {
      lastFrame = frame
      state.draw(frame)
    },
    destroy() {
      canvas.removeEventListener('webglcontextrestored', restore)
      state.destroy()
      image.close?.()
    },
  }
}
export { renderer, loadBinary, morph, camera }
