export const characters = [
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
export type Character = (typeof characters)[number]
export const background = new URL('./assets/orbit.jpg', import.meta.url).href
