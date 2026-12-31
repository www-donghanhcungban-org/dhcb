import { checkPcm, checkReply, message, type Language } from './contract'

export function startEngine(lang: Language, signal: AbortSignal, allowedBytes: number) {
  signal.throwIfAborted()
  const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })
  signal.addEventListener('abort', () => worker.terminate(), { once: true })
  let turn = 0
  function request(pcm?: Float32Array<ArrayBuffer>, progress?: (bytes: number) => void) {
    signal.throwIfAborted()
    const id = ++turn
    return new Promise<string>((resolve, reject) => {
      const timer = window.setTimeout(fail, pcm ? 90000 : 180000)
      function cleanup() {
        window.clearTimeout(timer)
        signal.removeEventListener('abort', fail)
        worker.onmessage = null
        worker.onerror = null
        worker.onmessageerror = null
      }
      function fail() {
        cleanup()
        worker.terminate()
        reject(Error('ENGINE'))
      }
      signal.addEventListener('abort', fail, { once: true })
      worker.onerror = fail
      worker.onmessageerror = fail
      worker.onmessage = (event: MessageEvent<unknown>) => {
        const parsed = message.safeParse(event.data)
        if (!parsed.success || parsed.data.id !== id || parsed.data.lang !== lang) return fail()
        const data = parsed.data
        if (data.kind === 'progress' && !pcm) {
          progress?.(data.bytes)
          return
        }
        if (data.kind === 'ready' && !pcm) {
          cleanup()
          resolve('')
          return
        }
        if (data.kind === 'result' && pcm) {
          cleanup()
          resolve(checkReply(data, id, lang))
          return
        }
        fail()
      }
      if (pcm) worker.postMessage({ kind: 'run', id, lang, pcm }, [pcm.buffer])
      else worker.postMessage({ kind: 'load', id, lang, allowedBytes })
    })
  }
  return {
    prepare: (progress: (bytes: number) => void) => request(undefined, progress),
    transcribe: (pcm: Float32Array<ArrayBuffer>) => {
      checkPcm(pcm)
      return request(pcm)
    },
  }
}
