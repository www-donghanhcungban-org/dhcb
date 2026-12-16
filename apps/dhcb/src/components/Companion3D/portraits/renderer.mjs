import { bodyProfile, fitArm, fitBody } from './body.mjs'
import { buildArmor } from './armor'
import { armJoints } from './skeleton'

// Gốc chung của GLB và giáp tại cổ. Một mét của GLB bằng 3200 đơn vị dựng hình.
const vs = `
attribute vec3 aPosition;
attribute vec3 aNormal;
attribute vec2 aUv;
attribute vec4 aMetal;
uniform mat4 uJoint;
uniform bool uArmor;
varying vec4 vMetal;
varying vec3 vNormal;
uniform vec2 uScale;
uniform vec3 uPose;
uniform vec3 uOffset;
uniform vec2 uShift;
uniform float uLean;
varying vec2 vUv;
varying float vLuma;
mat2 rot(float a) {float c=cos(a), s=sin(a);return mat2(c,s,-s,c);}
void main(){
  vec3 p = (uJoint*vec4(uArmor ? aPosition : aPosition*3200.,1.)).xyz;
  vec3 n = mat3(uJoint)*aNormal;
  p.zy=rot(uPose.y)*p.zy; n.zy=rot(uPose.y)*n.zy;
  p.zx=rot(uPose.x)*p.zx; n.zx=rot(uPose.x)*n.zx;
  p.xy=rot(uPose.z)*p.xy; n.xy=rot(uPose.z)*n.xy;
  p+=uOffset;
  p.xy=rot(uLean)*(p.xy+vec2(0.,1650.))-vec2(0.,1650.);
  n.xy=rot(uLean)*n.xy;
  gl_Position=vec4((p.xy + uShift)*uScale,-p.z*.0005,1.);
  vMetal=aMetal;
  vNormal=n;
  vUv=aUv;
  vLuma=1.+(n.x-aNormal.x)*.31+(n.y-aNormal.y)*.19;
}`
const fs = `
precision mediump float;
uniform bool uArmor;
varying vec4 vMetal;
varying vec3 vNormal;
varying vec2 vUv;
varying float vLuma;
uniform sampler2D uAtlas;
uniform vec4 uColor;
uniform float uLimb;
uniform vec2 uLight;
void main(){
  if(uArmor){
    vec3 n=normalize(vNormal);
    vec3 key=normalize(vec3(-.45,.7,.85));
    vec3 rim=mix(vec3(.18,.81,1.),vec3(1.,.49,.31),smoothstep(-.45,.45,n.x));
    float diffuse=max(0.,dot(n,key));
    float sheen=pow(max(0.,dot(n,normalize(key+vec3(0.,0.,1.)))),105.);
    float edge=pow(max(0.,1.-abs(n.z)),2.);
    float strip=pow(max(0.,1.-abs(n.y+.3)),32.);
    float softbox=pow(max(0.,dot(n,normalize(vec3(-.75,.12,.65)))),24.);
    float back=pow(max(0.,dot(n,normalize(vec3(.71,.5,.39)))),32.);
    vec3 color=vMetal.rgb*(.32+.56*diffuse+.13*n.z)+rim*(.55*edge+.22*strip+.56*softbox+.72*back)+.38*sheen;
    gl_FragColor=vec4(mix(color,vMetal.rgb,vMetal.a),1.);
    return;
  }
  vec3 c=mix(vec3(1.),texture2D(uAtlas,vUv).rgb,uColor.a);
  if(uLimb < -1.5){
    float opacity=smoothstep(0.,.105,min(vUv.x,1.-vUv.x));
    gl_FragColor=vec4(c*opacity,opacity);
    return;
  }
  vec3 n=normalize(vNormal);
  if(uLimb < 0.){
    float spec=pow(max(0.,dot(n,normalize(vec3(uLight,1.)))),26.);
    gl_FragColor=vec4(c+.065*spec*length(uLight),1.);
    return;
  }
  float edge=pow(1.-min(1.,abs(n.z)),3.);

  vec3 lit=c*uColor.rgb*clamp(vLuma,.76,1.24);
  if(uColor.a<.5 && vUv.y>0.){
    float x=abs(2.*vUv.x-1.);
    float groove=1.-smoothstep(.0,.085,abs(fract(3.5*x+.5)-.5));
    float enamel=.68+.36*smoothstep(.35,.94,vUv.y);
    lit*=enamel*(1.-.42*x*x)*(1.-.12*groove);
  }
  // Preserve the painted face. Shape the gauntlets with a soft key and a cool rim.
  float keyLight=max(0.,dot(n,normalize(vec3(-.34,.54,.82))));
  float gloss=pow(max(0.,dot(n,normalize(vec3(.32,.54,.86)))),26.);
  vec3 alloy=c*(.58+.45*keyLight+.09*abs(n.z))+.16*gloss+.09*edge*vec3(.74,.88,1.);
  gl_FragColor=vec4(mix(lit,alloy,uLimb),1.);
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
function transform(head, frame) {
  const { yaw = 0, pitch = 0, roll = 0, breath = 0, drift = 0 } = frame
  return head ? [yaw, pitch, roll, drift, breath, 0] : [0, 0, 0, 0, -733 + breath * 0.76, 0]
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
function initGL(canvas, model, image, armor, fit) {
  const gl = canvas.getContext('webgl', {
    alpha: true,
    antialias: true,
    premultipliedAlpha: true,
    preserveDrawingBuffer: false,
  })
  if (!gl) throw Error('Trình duyệt chưa bật WebGL')
  const program = gl.createProgram()
  function shader(type, source) {
    const s = gl.createShader(type)
    gl.shaderSource(s, source)
    gl.compileShader(s)
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(s))
    gl.attachShader(program, s)
    gl.deleteShader(s)
  }
  shader(gl.VERTEX_SHADER, vs)
  shader(gl.FRAGMENT_SHADER, fs)
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program))
  gl.useProgram(program)
  const tex = gl.createTexture()
  gl.bindTexture(gl.TEXTURE_2D, tex)
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image)
  for (const key of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T])
    gl.texParameteri(gl.TEXTURE_2D, key, gl.CLAMP_TO_EDGE)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
  gl.enable(gl.DEPTH_TEST)
  gl.clearColor(0, 0, 0, 0)
  const buffers = []
  function upload(data, index = false, dynamic = false) {
    const b = gl.createBuffer(),
      type = index ? gl.ELEMENT_ARRAY_BUFFER : gl.ARRAY_BUFFER
    buffers.push(b)
    gl.bindBuffer(type, b)
    gl.bufferData(type, data, dynamic ? gl.DYNAMIC_DRAW : gl.STATIC_DRAW)
    return b
  }
  const attrs = ['aPosition', 'aNormal', 'aUv'].map((name) => gl.getAttribLocation(program, name))
  const metal = gl.getAttribLocation(program, 'aMetal')
  const light = gl.getUniformLocation(program, 'uLight')
  const limb = gl.getUniformLocation(program, 'uLimb')
  const isArmor = gl.getUniformLocation(program, 'uArmor')
  const joint = gl.getUniformLocation(program, 'uJoint')
  const lean = gl.getUniformLocation(program, 'uLean')
  const [scale, pose, offset, shift, color] = [
    'uScale',
    'uPose',
    'uOffset',
    'uShift',
    'uColor',
  ].map((name) => gl.getUniformLocation(program, name))
  for (const a of attrs) gl.enableVertexAttribArray(a)
  // Giáp vai cũ chỉ có nửa trên và cố định. Thay bằng chỏm xoay cùng cánh tay.
  const articulated = model.arm.length > 0 || model.meshes.some((m) => m.socket)
  const data = (fit?.meshes ?? model.meshes)
    .filter((m) => !m.name.startsWith('Shoulder.'))
    .map((m) => ({
      m,
      verts: [upload(m.work, false, !!m.targets.length), upload(m.normal), upload(m.uv)],
      index: upload(m.faces, true),
    }))
  function rigid(m) {
    const verts = [upload(m.position), upload(m.normal), upload(m.metal)]
    const index = upload(m.faces, true)
    return (matrix) => {
      gl.uniformMatrix4fv(joint, false, matrix)
      for (let i = 0; i < 3; i++) {
        gl.bindBuffer(gl.ARRAY_BUFFER, verts[i])
        gl.vertexAttribPointer(i === 2 ? metal : attrs[i], i === 2 ? 4 : 3, gl.FLOAT, false, 0, 0)
      }
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, index)
      gl.drawElements(gl.TRIANGLES, m.faces.length, gl.UNSIGNED_SHORT, 0)
    }
  }
  const torso = armor.torso && rigid(armor.torso)
  const arm = armor.arm.map(rigid)
  const identity = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1])
  return {
    draw(frame) {
      const w = canvas.width,
        h = canvas.height
      gl.viewport(0, 0, w, h)
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
      const full = fit && frame.full
      const [sx, sy, dx, dy] = fit ? fit.view(w, h, full) : camera(w, h)
      gl.uniform2f(light, frame.yaw * 2, frame.pitch * 2)
      gl.uniform2f(scale, sx, sy)
      gl.uniform2f(shift, dx, dy)
      gl.uniform1f(lean, full ? 0 : frame.gesture.lean * 0.55 + frame.drift * 0.0011)
      const body = transform(false, full ? {} : frame),
        head = transform(true, full ? { yaw: frame.yaw * 0.32, pitch: frame.pitch * 0.24 } : frame)
      const joints = full
        ? []
        : [-1, 1].map((side) => {
            const { upper, fore, hand, digits } = armJoints(
              side,
              side === -1 ? frame.gesture.right : frame.gesture.left,
            )
            const chain = [upper, fore, hand, ...digits.flat()]
            const cap = fit && fitArm(fit, side, chain)
            return { chain, cap }
          })
      // Bốn mẫu GLB đời đầu đặt cổ thấp hơn gốc thân 733 đơn vị.
      const chest = articulated ? [0, 0, 0, 0, body[4] + 733, 0] : body
      gl.uniform1i(isArmor, 0)
      gl.disableVertexAttribArray(metal)
      gl.enableVertexAttribArray(attrs[2])
      for (const { m, verts, index } of data) {
        if (full ? m.socket : m.idleOnly) continue
        const [y, p, r, x, v, z] = m.head ? head : chest
        const mount = m.socket
        const rig = mount && joints[mount.side === 1 ? 1 : 0]
        const matrix = rig?.cap && m.name.startsWith('Pauldron') ? rig.cap : rig?.chain[mount.joint]
        gl.uniformMatrix4fv(joint, false, matrix ?? identity)
        gl.uniform3f(pose, y, p, r)
        gl.uniform3f(offset, x, v, z)
        gl.uniform4fv(color, m.color)
        gl.uniform1f(
          limb,
          full ? (m.name === 'Scene' ? -2 : -1) : mount ? (mount.joint >= 2 ? 0.94 : 0.68) : 0,
        )
        for (let i = 0; i < 3; i++) {
          gl.bindBuffer(gl.ARRAY_BUFFER, verts[i])
          if (!i && morph(m, frame.weights)) gl.bufferSubData(gl.ARRAY_BUFFER, 0, m.work)
          gl.vertexAttribPointer(attrs[i], i === 2 ? 2 : 3, gl.FLOAT, false, 0, 0)
        }
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, index)
        gl.drawElements(gl.TRIANGLES, m.faces.length, gl.UNSIGNED_SHORT, 0)
      }
      gl.uniform1i(isArmor, 1)
      gl.disableVertexAttribArray(attrs[2])
      gl.enableVertexAttribArray(metal)
      gl.uniform3f(pose, 0, 0, 0)
      gl.uniform3f(offset, 0, body[4] + 733, 0)
      torso?.(identity)
      for (const { chain } of joints) arm.forEach((draw, i) => draw(chain[i]))
    },
    destroy() {
      for (const b of buffers) gl.deleteBuffer(b)
      gl.deleteTexture(tex)
      gl.deleteProgram(program)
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
    state = initGL(canvas, model, image, armor, fit)
  } catch (err) {
    image.close?.()
    throw err
  }
  let lastFrame
  const lost = (e) => e.preventDefault(),
    restore = () => {
      state = initGL(canvas, model, image, armor, fit)
      if (lastFrame) state.draw(lastFrame)
    }
  canvas.addEventListener('webglcontextlost', lost)
  canvas.addEventListener('webglcontextrestored', restore)
  return {
    scene: profile ? image.src : undefined,
    draw(frame) {
      lastFrame = frame
      state.draw(frame)
    },
    destroy() {
      canvas.removeEventListener('webglcontextlost', lost)
      canvas.removeEventListener('webglcontextrestored', restore)
      state.destroy()
      image.close?.()
    },
  }
}
export { renderer, loadBinary, morph, camera, transform, vs, fs }
