// Node 24. Chỉ đo xử lý cục bộ, không mở mạng, không dùng khóa hoặc bản ghi thật.
import { Worker, isMainThread, parentPort } from 'node:worker_threads'
import { base64ToBytes } from '../packages/core-db/base64.ts'

if (isMainThread) {
  const results = await Promise.all(
    Array.from(
      { length: 4 },
      () =>
        new Promise((resolve, reject) => {
          const worker = new Worker(new URL(import.meta.url))
          worker.once('message', resolve)
          worker.once('error', reject)
        }),
    ),
  )
  for (const key of Object.keys(results[0])) {
    const samples = results.flatMap((r) => r[key]).sort((a, b) => a - b)
    console.log(key, 'µs/lượt, trung vị', samples[Math.floor(samples.length / 2)].toFixed(1))
  }
} else {
  const result = {}
  for (const kib of [64, 256, 1024]) {
    const audio = Buffer.alloc(kib * 1024, 0xab).toString('base64')
    const body = JSON.stringify({ audio_b64: audio, lang: 'vi', mime: 'audio/webm' })
    for (const pipeline of [false, true]) {
      const samples = []
      const count = 8192 / kib
      for (let round = 0; round < 9; round++) {
        const start = performance.now()
        for (let i = 0; i < count; i++) {
          const bytes = base64ToBytes(pipeline ? JSON.parse(body).audio_b64 : audio)
          if (bytes.buffer.byteLength !== kib * 1024 || bytes.at(-1) !== 0xab)
            throw Error('Sai audio')
          if (pipeline) {
            const form = new FormData()
            form.append('file', new Blob([bytes.buffer], { type: 'audio/webm' }), 'audio.webm')
          }
        }
        if (round > 1) samples.push(((performance.now() - start) * 1000) / count)
      }
      result[kib + ' KiB ' + (pipeline ? 'JSON + giải mã + FormData' : 'giải mã')] = samples
    }
  }
  parentPort.postMessage(result)
}
