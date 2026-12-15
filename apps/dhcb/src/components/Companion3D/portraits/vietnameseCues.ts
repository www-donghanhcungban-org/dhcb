import { shapeFrames, type SpeechShape, type VisemeFrame } from '@dhcb/core-contracts/speechShapes'

// Chỉ dùng cho âm tiết tiếng Việt khi nguồn đọc thiếu mốc. Giữ ă/â, ê, ô/ơ, ư.
export function syllableShapes(word: string): SpeechShape[] {
  const plain = word
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300\u0301\u0303\u0309\u0323]/gu, '')
    .normalize('NFC')
  const vowels: Record<string, SpeechShape> = {
    a: 'AA',
    ă: 'AA',
    â: 'UH',
    e: 'EH',
    ê: 'EH',
    i: 'EE',
    y: 'EE',
    o: 'OO',
    ô: 'OO',
    ơ: 'UH',
    u: 'UW',
    ư: 'IH',
  }
  const parts: SpeechShape[] = []
  if (/^(ph|v)/u.test(plain)) parts.push('FF')
  else if (/^[bmp]/u.test(plain)) parts.push('PP')
  else if (/^l/u.test(plain)) parts.push('L')
  else if (/^(ch|tr|s)/u.test(plain)) parts.push('SH')
  else if (/^[xd]/u.test(plain)) parts.push('SS')
  else if (/^[đnt]/u.test(plain)) parts.push('DD')
  const nucleus = plain.replace(/^gi(?=[aăâeêoôơuư])/u, '')
  if (!/[aăâeêiyoôơuư]/u.test(nucleus)) return []
  for (const letter of nucleus) {
    const v = vowels[letter]
    if (v && v !== parts.at(-1)) parts.push(v)
  }
  if (/[mp]$/u.test(plain)) parts.push('PP')
  else if (/(ng|c)$/u.test(plain)) parts.push('KK')
  else if (/(n|t|nh|ch)$/u.test(plain)) parts.push('DD')
  return parts
}

// Căn gần đúng bằng các đỉnh năng lượng cách nhau tối thiểu 90 ms. Không đủ tin
// cậy (số, viết tắt, chênh số đỉnh, âm quá đều) thì giữ phân tích phổ âm thanh.
export function vietnameseCues(text: string, pcm: Float32Array, rate: number): VisemeFrame[] {
  if (
    !Number.isFinite(rate) ||
    rate < 1000 ||
    pcm.length > rate * 180 ||
    !text ||
    text.length > 1800 ||
    /[0-9@/]/u.test(text)
  )
    return []
  const words = text.match(/\p{L}[\p{M}\p{L}]*/gu) ?? []
  if (!words.length || words.length > 160) return []
  const groups = words.map(syllableShapes)
  if (groups.some((s) => !s.length || s.length > 5)) return []
  const step = Math.round(rate / 100)
  const power: number[] = []
  for (let i = 0; i < pcm.length; i += step) {
    let sum = 0
    for (let j = i; j < Math.min(pcm.length, i + step); j++) sum += pcm[j]! ** 2
    power.push(Math.sqrt(sum / step))
  }
  const env = power.map(
    (x, i) =>
      (x * 3 +
        2 * ((power[i - 1] ?? 0) + (power[i + 1] ?? 0)) +
        (power[i - 2] ?? 0) +
        (power[i + 2] ?? 0)) /
      9,
  )
  const floor = Math.max(0.003, Math.max(0, ...env) * 0.085)
  const peaks: number[] = []
  for (let i = 1; i < env.length - 1; i++) {
    const v = env[i]!
    if (v < floor || v < env[i - 1]! || v <= env[i + 1]!) continue
    const last = peaks.at(-1)
    if (last === undefined || i - last >= 9) peaks.push(i)
    else if (v > env[last]!) peaks[peaks.length - 1] = i
  }
  // Gộp đỉnh phụ trên cùng nguyên âm khi đáy giữa hai đỉnh vẫn còn mạnh.
  if (peaks.length > words.length && peaks.length <= words.length * 2) {
    while (peaks.length > words.length) {
      let merge = -1,
        score = 0.52
      for (let i = 1; i < peaks.length; i++) {
        const a = peaks[i - 1]!,
          b = peaks[i]!
        if (b - a > 23) continue
        const ratio = Math.min(...env.slice(a, b + 1)) / Math.min(env[a]!, env[b]!)
        if (ratio > score) {
          score = ratio
          merge = env[a]! < env[b]! ? i - 1 : i
        }
      }
      if (merge < 0) return []
      peaks.splice(merge, 1)
    }
  }
  if (peaks.length !== words.length) return []
  const frames: VisemeFrame[] = []
  for (const [idx, peak] of peaks.entries()) {
    const prev = peaks[idx - 1],
      next = peaks[idx + 1]
    const left = prev === undefined ? 0 : Math.ceil((peak + prev) / 2)
    const right = next === undefined ? env.length : Math.ceil((peak + next) / 2)
    let a = peak,
      b = peak + 1
    while (a > left && env[a - 1]! > floor * 0.45) a--
    while (b < right && env[b]! > floor * 0.45) b++
    const start = Math.max(a - 5, left) * 10,
      end = Math.min(b + 4, right) * 10
    if (end - start < 80 || end - start > 850) return []
    frames.push(...shapeFrames(groups[idx]!, start, end))
  }
  return frames
}
