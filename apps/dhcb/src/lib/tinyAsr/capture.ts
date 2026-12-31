import { checkPcm } from './contract'

export async function decode(blob: Blob, signal: AbortSignal) {
  signal.throwIfAborted()
  if (!blob.size || blob.size > 8 * 1024 * 1024) throw Error('SIZE')
  const context = new OfflineAudioContext(1, 1, 16000)
  const data = await context.decodeAudioData(await blob.arrayBuffer())
  signal.throwIfAborted()
  // Codec có thể chèn khoảng đệm ở cuối bản ghi. Giữ đúng trần 60 giây.
  if (data.sampleRate !== 16000 || data.length > 16000 * 61 || !data.numberOfChannels)
    throw Error('PCM')
  const pcm = new Float32Array(Math.min(data.length, 960000))
  for (let channel = 0; channel < data.numberOfChannels; channel++) {
    const source = data.getChannelData(channel)
    for (let i = 0; i < pcm.length; i++) pcm[i] = pcm[i]! + source[i]! / data.numberOfChannels
  }
  for (const [i, sample] of pcm.entries()) pcm[i] = Math.max(-1, Math.min(1, sample))
  checkPcm(pcm)
  return pcm
}

export async function capture(signal: AbortSignal, onReady: (stop: () => void) => void) {
  return navigator.locks.request('dhcb-dictation-mic', { ifAvailable: true }, async (lock) => {
    if (!lock) throw Error('BUSY')
    signal.throwIfAborted()
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
    let released = false
    const release = () => {
      if (!released) {
        released = true
        stream.getTracks().forEach((track) => track.stop())
      }
    }
    try {
      signal.throwIfAborted()
      const recorder = new MediaRecorder(stream)
      return await new Promise<Blob>((resolve, reject) => {
        const chunks: Blob[] = []
        let stopping = false
        const timeout = window.setTimeout(stop, 60000)
        function cleanup() {
          window.clearTimeout(timeout)
          signal.removeEventListener('abort', cancel)
          recorder.onstop = null
          recorder.onerror = null
          recorder.ondataavailable = null
          release()
        }
        function cancel() {
          cleanup()
          reject(Error('CANCELLED'))
        }
        function stop() {
          if (stopping) return
          stopping = true
          try {
            recorder.stop()
          } catch {
            cancel()
          }
          release()
        }
        recorder.ondataavailable = (e) => {
          if (e.data.size) chunks.push(e.data)
        }
        recorder.onerror = cancel
        recorder.onstop = () => {
          cleanup()
          if (stopping) resolve(new Blob(chunks, { type: recorder.mimeType || chunks[0]?.type }))
          else reject(Error('STOPPED'))
        }
        signal.addEventListener('abort', cancel, { once: true })
        try {
          recorder.start()
          onReady(stop)
        } catch {
          cancel()
        }
      })
    } finally {
      release()
    }
  })
}
