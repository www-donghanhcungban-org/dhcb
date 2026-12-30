import { z } from 'zod'

const phrase = z.string().max(2000)
const identifier = z.string().trim().normalize().min(1).max(128)
const sample = z.strictObject({
  id: identifier,
  speaker: identifier,
  language: z.enum(['en', 'vi']),
  split: z.enum(['development', 'evaluation']),
  reference: phrase,
  actual: phrase,
  baseline: phrase.optional(),
})
type Sample = z.infer<typeof sample>
function normalize(text: string) {
  return text
    .normalize('NFC')
    .toLowerCase()
    .replace(/[’‘]/gu, "'")
    .replace(/[^\p{L}\p{M}\p{N}']/gu, ' ')
    .replace(/(?<![\p{L}\p{N}])'|'(?![\p{L}\p{N}])/gu, ' ')
    .trim()
    .split(/\s+/u)
    .filter(Boolean)
}
function distance(a: string[], b: string[]) {
  const row = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (const [i, x] of a.entries()) {
    let diagonal = i
    row[0] = i + 1
    for (const [j, y] of b.entries()) {
      const prev = row[j + 1]!
      row[j + 1] = Math.min(prev + 1, row[j]! + 1, diagonal + Number(x !== y))
      diagonal = prev
    }
  }
  return row[b.length]!
}
function evaluate(rows: Sample[]) {
  let words = 0,
    chars = 0,
    wordErrors = 0,
    charErrors = 0,
    baselineErrors = 0,
    baselineCharErrors = 0,
    empty = 0,
    falseSpeech = 0,
    silence = 0
  let paired = true
  const speakers = new Map<string, number[]>()
  for (const row of rows) {
    const ref = normalize(row.reference),
      hyp = normalize(row.actual)
    if (!ref.length) {
      silence++
      falseSpeech += Number(hyp.length > 0)
      continue
    }
    const letters = Array.from(ref.join(''))
    const we = distance(ref, hyp),
      ce = distance(letters, Array.from(hyp.join('')))
    words += ref.length
    chars += letters.length
    wordErrors += we
    charErrors += ce
    empty += Number(!hyp.length)
    if (row.baseline === undefined) {
      paired = false
      continue
    }
    const base = normalize(row.baseline)
    const bw = distance(ref, base),
      bc = distance(letters, Array.from(base.join('')))
    baselineErrors += bw
    baselineCharErrors += bc
    const sums = speakers.get(row.speaker) ?? [0, 0, 0, 0]
    speakers.set(row.speaker, [
      sums[0]! + we - bw,
      sums[1]! + ref.length,
      sums[2]! + ce - bc,
      sums[3]! + letters.length,
    ])
  }
  const pairs = [...speakers.keys()].sort().map((key) => speakers.get(key)!)
  return {
    samples: rows.length,
    speakers: new Set(rows.map((row) => row.speaker)).size,
    silence,
    words,
    chars,
    wordErrors,
    charErrors,
    empty,
    falseSpeech,
    wer: words ? wordErrors / words : null,
    cer: chars ? charErrors / chars : null,
    baselineWer: paired && words ? baselineErrors / words : null,
    baselineCer: paired && chars ? baselineCharErrors / chars : null,
    delta95: paired && pairs.length > 1 ? intervals(pairs) : null,
  }
}
// Lấy mẫu theo người nói, giữ nguyên cặp nhận dạng và đối chứng. Đơn vị điểm phần trăm.
function intervals(pairs: number[][]) {
  const seed = 1230
  let state = seed
  const wer: number[] = [],
    cer: number[] = []
  for (let i = 0; i < 10000; i++) {
    let w = 0,
      n = 0,
      c = 0,
      m = 0
    for (let j = 0; j < pairs.length; j++) {
      state = (Math.imul(1664525, state) + 1013904223) >>> 0
      const p = pairs[Math.floor((state / 4294967296) * pairs.length)]!
      w += p[0]!
      n += p[1]!
      c += p[2]!
      m += p[3]!
    }
    wer.push((100 * w) / n)
    cer.push((100 * c) / m)
  }
  function bounds(values: number[]) {
    values.sort((a, b) => a - b)
    return [values[249], values[9749]]
  }
  return { seed, wer: bounds(wer), cer: bounds(cer) }
}
export function scoreSpeech(input: unknown, split: Sample['split'] = 'evaluation') {
  const rows = z.array(sample).min(1).parse(input)
  const ids = new Set<string>(),
    speakers = new Map<string, string>()
  for (const row of rows) {
    if (ids.has(row.id) || (speakers.has(row.speaker) && speakers.get(row.speaker) !== row.split))
      throw new Error('Trùng mã hoặc trùng người nói giữa hai tập')
    ids.add(row.id)
    speakers.set(row.speaker, row.split)
  }
  const active = rows.filter((r) => r.split === split)
  if (!active.length) throw new Error('Tập cần chấm không có mẫu')
  return {
    vi: evaluate(active.filter((r) => r.language === 'vi')),
    en: evaluate(active.filter((r) => r.language === 'en')),
  }
}
