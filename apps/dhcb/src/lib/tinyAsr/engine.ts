import { z } from 'zod'
import { checkPcm, type Language } from './contract'

type Runtime = {
  memory: WebAssembly.Memory
  tinyasr_alloc: (n: number) => number
  tinyasr_dealloc: (address: number, size: number) => void
  tinyasr_load: (
    model: number,
    n: number,
    vad: number,
    vn: number,
    error: number,
    limit: number,
  ) => number
  tinyasr_file_new: (
    model: number,
    language: number,
    beam: number,
    err: number,
    limit: number,
  ) => number
  tinyasr_file_push: (file: number, address: number, samples: number) => void
  tinyasr_file_next: (file: number) => number
  tinyasr_file_finish: (file: number) => void
  tinyasr_file_free: (file: number) => void
}
const words = z
  .array(
    z.object({
      text: z.string().max(2000),
      start: z.number().nonnegative(),
      end: z.number().nonnegative(),
    }),
  )
  .max(3000)

export async function createEngine(
  wasm: Uint8Array<ArrayBuffer>,
  vad: Uint8Array,
  model: Uint8Array,
  lang: Language,
) {
  const { instance } = await WebAssembly.instantiate(wasm, {
    env: { now: () => performance.now() / 1000 },
  })
  // ABI v10 được ghim cùng SHA-256 trong assets.ts. Hủy toàn bộ Worker khi đổi mô hình.
  const api = instance.exports as unknown as Runtime
  function withBytes<T>(data: Uint8Array, run: (address: number) => T) {
    const ptr = api.tinyasr_alloc(data.byteLength)
    if (!ptr) throw Error('MEMORY')
    try {
      new Uint8Array(api.memory.buffer, ptr, data.byteLength).set(data)
      return run(ptr)
    } finally {
      api.tinyasr_dealloc(ptr, data.byteLength)
    }
  }
  const error = new Uint8Array(512)
  const handle = withBytes(model, (m) =>
    withBytes(vad, (v) =>
      withBytes(error, (e) => api.tinyasr_load(m, model.length, v, vad.length, e, error.length)),
    ),
  )
  if (!handle) throw Error('MODEL')
  const code = new TextEncoder().encode(lang + '\0')
  const decoder = new TextDecoder('utf-8', { fatal: true })
  return (pcm: Float32Array) => {
    checkPcm(pcm)
    const file = withBytes(code, (c) =>
      withBytes(error, (e) => api.tinyasr_file_new(handle, c, 1, e, error.length)),
    )
    if (!file) throw Error('SESSION')
    const output: string[] = []
    function drain() {
      for (let ptr = api.tinyasr_file_next(file); ptr; ptr = api.tinyasr_file_next(file)) {
        const heap = new Uint8Array(api.memory.buffer).subarray(ptr, ptr + 262144)
        const end = heap.indexOf(0)
        if (end < 0) throw Error('BAD_RESULT')
        const pieces = words.parse(JSON.parse(decoder.decode(heap.subarray(0, end))))
        if (!pieces.length || output.length + pieces.length > 3000) throw Error('BAD_RESULT')
        for (const piece of pieces) {
          if (piece.end < piece.start) throw Error('BAD_TIMING')
          output.push(piece.text)
        }
      }
    }
    try {
      for (let start = 0; start < pcm.length; start += 80000) {
        const block = pcm.subarray(start, start + 80000)
        withBytes(new Uint8Array(block.buffer, block.byteOffset, block.byteLength), (p) =>
          api.tinyasr_file_push(file, p, block.length),
        )
        drain()
      }
      api.tinyasr_file_finish(file)
      drain()
      return output.join(' ').trim()
    } finally {
      api.tinyasr_file_free(file)
    }
  }
}
