export const originals = [
  {
    name: 'An',
    model: new URL('./assets/companion.glb', import.meta.url).href,
    thumbnail: new URL('./assets/an.jpg', import.meta.url).href,
  },
  {
    name: 'Minh',
    model: new URL('./assets/minh.glb', import.meta.url).href,
    thumbnail: new URL('./assets/minh.jpg', import.meta.url).href,
  },
  {
    name: 'Linh',
    model: new URL('./assets/linh.glb', import.meta.url).href,
    thumbnail: new URL('./assets/linh.jpg', import.meta.url).href,
  },
  {
    name: 'Khoa',
    model: new URL('./assets/khoa.glb', import.meta.url).href,
    thumbnail: new URL('./assets/khoa.jpg', import.meta.url).href,
  },
] as const
export const collection = [
  {
    name: 'Sa Mạc',
    gesture: { tempo: 0.94, leftHanded: false },
    model: new URL('./assets/cat.glb', import.meta.url).href,
    thumbnail: new URL('./assets/cat.jpg', import.meta.url).href,
  },
  {
    name: 'Bắc Cực',
    gesture: { tempo: 0.89, leftHanded: true },
    model: new URL('./assets/bang.glb', import.meta.url).href,
    thumbnail: new URL('./assets/bang.jpg', import.meta.url).href,
  },
  {
    name: 'Neon',
    gesture: { tempo: 1.09, leftHanded: true },
    model: new URL('./assets/neon.glb', import.meta.url).href,
    thumbnail: new URL('./assets/neon.jpg', import.meta.url).href,
  },
  {
    name: 'Thép',
    gesture: { tempo: 0.96, leftHanded: false },
    model: new URL('./assets/thep.glb', import.meta.url).href,
    thumbnail: new URL('./assets/thep.jpg', import.meta.url).href,
  },
  {
    name: 'Hồng Ngọc',
    gesture: { tempo: 1.02, leftHanded: false },
    model: new URL('./assets/son.glb', import.meta.url).href,
    thumbnail: new URL('./assets/son.jpg', import.meta.url).href,
  },
  {
    name: 'Hổ Phách',
    gesture: { tempo: 0.92, leftHanded: true },
    model: new URL('./assets/lua.glb', import.meta.url).href,
    thumbnail: new URL('./assets/lua.jpg', import.meta.url).href,
  },
  {
    name: 'Bạc Hà',
    gesture: { tempo: 0.91, leftHanded: false },
    model: new URL('./assets/ngoc.glb', import.meta.url).href,
    thumbnail: new URL('./assets/ngoc.jpg', import.meta.url).href,
  },
  {
    name: 'Tử Quang',
    gesture: { tempo: 1.12, leftHanded: true },
    model: new URL('./assets/tim.glb', import.meta.url).href,
    thumbnail: new URL('./assets/tim.jpg', import.meta.url).href,
  },
  {
    name: 'Phong',
    gesture: { tempo: 1.04, leftHanded: false },
    model: new URL('./assets/phong.glb', import.meta.url).href,
    thumbnail: new URL('./assets/phong.jpg', import.meta.url).href,
  },
  {
    name: 'Mầm Xanh',
    gesture: { tempo: 0.88, leftHanded: true },
    model: new URL('./assets/la.glb', import.meta.url).href,
    thumbnail: new URL('./assets/la.jpg', import.meta.url).href,
  },
] as const
export const characters = [...originals, ...collection] as const
export type Original = (typeof originals)[number]
export type Character = (typeof characters)[number]
export const background = new URL('./assets/orbit.jpg', import.meta.url).href
