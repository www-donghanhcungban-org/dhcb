// Gói từng chân dung thành GLB độc lập. Mỗi khớp cứng có ma trận nghỉ riêng.
// Dữ liệu vị trí và các đích biến dạng trong tệp đều tính bằng mét.
export function writer(profile, jpeg, sha256) {
  const chunks = []
  let offset = 0
  const nodes = [
    { name: profile.name, children: [1] },
    { name: 'Head', children: [] },
  ]
  const meshes = [],
    accessors = [],
    bufferViews = []
  const meters = (data) => Float32Array.from(data, (x) => x / 3200)
  function buffer(data, target) {
    const bytes = Buffer.from(data.buffer, data.byteOffset, data.byteLength)
    const pad = -bytes.length & 3
    chunks.push(bytes, Buffer.alloc(pad))
    const id =
      bufferViews.push({ buffer: 0, byteOffset: offset, byteLength: bytes.length, target }) - 1
    offset += bytes.length + pad
    return id
  }
  function bounds(array) {
    const min = [Infinity, Infinity, Infinity],
      max = min.map((v) => -v)
    array.forEach((v, i) => {
      min[i % 3] = Math.min(v, min[i % 3])
      max[i % 3] = Math.max(v, max[i % 3])
    })
    return { min, max }
  }
  function accessor(array, n, position = false) {
    return (
      accessors.push({
        bufferView: buffer(array, n === 1 ? 34963 : 34962),
        componentType: n === 1 ? 5123 : 5126,
        count: array.length / n,
        type: n === 1 ? 'SCALAR' : 'VEC' + n,
        ...(position ? bounds(array) : {}),
      }) - 1
    )
  }
  function mesh(name, data, material = 0) {
    const { position, normal, uv, metal, faces, targets = {} } = data
    const attributes = {
      POSITION: accessor(meters(position), 3, true),
      NORMAL: accessor(new Float32Array(normal), 3),
    }
    if (uv) attributes.TEXCOORD_0 = accessor(new Float32Array(uv), 2)
    if (metal) attributes.COLOR_0 = accessor(metal, 4)
    const primitive = { attributes, indices: accessor(new Uint16Array(faces), 1), material }
    const keys = Object.keys(targets)
    if (keys.length)
      primitive.targets = keys.map((key) => {
        const { indices, delta } = targets[key]
        const values = meters(delta)
        const { min, max } = bounds(values)
        const sparse = {
          count: indices.length,
          indices: { bufferView: buffer(new Uint16Array(indices)), componentType: 5123 },
          values: { bufferView: buffer(values) },
        }
        const id =
          accessors.push({
            componentType: 5126,
            type: 'VEC3',
            count: position.length / 3,
            sparse,
            min: indices.length === position.length / 3 ? min : min.map((x) => Math.min(0, x)),
            max: indices.length === position.length / 3 ? max : max.map((x) => Math.max(0, x)),
          }) - 1
        return { POSITION: id }
      })
    return (
      meshes.push({
        name,
        primitives: [primitive],
        ...(keys.length ? { weights: keys.map(() => 0), extras: { targetNames: keys } } : {}),
      }) - 1
    )
  }
  function attach(id, parent = 0, pose, side, joint) {
    const node = { mesh: id, name: meshes[id].name }
    if (pose) {
      node.matrix = Array.from(pose, (x, i) => (i >= 12 && i < 15 ? x / 3200 : x))
      node.name += side === 1 ? '.L' : '.R'
      node.extras = { side, joint }
    }
    nodes[parent].children.push(nodes.push(node) - 1)
  }
  function finish() {
    const colors = [
      [1, 1, 1, 1],
      [0.038, 0.003, 0.007, 1],
      [0.59, 0.49, 0.43, 1],
      [0.46, 0.057, 0.083, 1],
      [1, 1, 1, 1],
    ]
    const materials = colors.map((baseColorFactor, i) => ({
      doubleSided: true,
      pbrMetallicRoughness: {
        baseColorFactor,
        metallicFactor: i === 4 ? 0.42 : 0,
        roughnessFactor: 0.57,
        ...(i === 0 ? { baseColorTexture: { index: 0 } } : {}),
      },
    }))
    const doc = {
      asset: {
        version: '2.0',
        generator: 'ĐHCB',
        extras: { source: profile.id + '.webp', sha256 },
      },
      scene: 0,
      scenes: [{ nodes: [0] }],
      nodes,
      meshes,
      materials,
      textures: [{ source: 0 }],
      images: [{ bufferView: buffer(jpeg), mimeType: 'image/jpeg' }],
      accessors,
      bufferViews,
      buffers: [{ byteLength: offset }],
    }
    const json = Buffer.from(JSON.stringify(doc))
    const header = Buffer.alloc(20),
      bin = Buffer.alloc(8),
      padding = Buffer.alloc(-json.length & 3, 32)
    const size = json.length + padding.length
    ;[0x46546c67, 2, 28 + size + offset, size, 0x4e4f534a].forEach((n, i) =>
      header.writeUInt32LE(n, i * 4),
    )
    bin.writeUInt32LE(offset, 0)
    bin.writeUInt32LE(0x004e4942, 4)
    return Buffer.concat([header, json, padding, bin, ...chunks])
  }
  return { mesh, attach, finish }
}
