import '../zodJitless'
import { command, type Language } from './contract'
import { createEngine } from './engine'
import { fetchAssets } from './download'

let recognize: ReturnType<typeof createEngine> | undefined
let loaded: Language | undefined
self.onmessage = async (event: MessageEvent<unknown>) => {
  const data = command.parse(event.data)
  const { id, lang } = data
  try {
    if (data.kind === 'load') {
      if (loaded) throw Error('LOADED')
      loaded = lang
      let bytes = 0
      const { wasm, vad, model } = await fetchAssets(
        lang,
        (n) => {
          bytes += n
          self.postMessage({ kind: 'progress', id, lang, bytes })
        },
        data.allowedBytes,
      )
      recognize = createEngine(wasm, vad, model, lang)
      await recognize
      self.postMessage({ kind: 'ready', id, lang })
    } else {
      if (!recognize || loaded !== lang) throw Error('LANG')
      const text = (await recognize)(data.pcm)
      self.postMessage({ kind: 'result', id, lang, text })
    }
  } catch {
    self.postMessage({ kind: 'error', id, lang })
  }
}
