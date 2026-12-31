import { z } from 'zod'

export const language = z.enum(['vi', 'en'])
export type Language = z.infer<typeof language>
const id = z.number().int().positive()
export const command = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('load'),
    id,
    lang: language,
    allowedBytes: z.number().int().nonnegative(),
  }),
  z.strictObject({ kind: z.literal('run'), id, lang: language, pcm: z.instanceof(Float32Array) }),
])
const result = z.strictObject({
  kind: z.literal('result'),
  id,
  lang: language,
  text: z.string().max(8000),
})
export const message = z.discriminatedUnion('kind', [
  result,
  z.strictObject({ kind: z.literal('ready'), id, lang: language }),
  z.strictObject({
    kind: z.literal('progress'),
    id,
    lang: language,
    bytes: z.number().int().nonnegative(),
  }),
  z.strictObject({ kind: z.literal('error'), id, lang: language }),
])
export function checkReply(data: unknown, turn: number, lang: Language) {
  const reply = result.parse(data)
  if (reply.id !== turn || reply.lang !== lang) throw Error('STALE')
  return reply.text
}
export function checkPcm(pcm: Float32Array) {
  if (!pcm.length || pcm.length > 960000 || pcm.some((x) => !Number.isFinite(x) || Math.abs(x) > 1))
    throw Error('PCM')
}
export class SpeechOverflow extends Error {
  constructor(readonly excess: number) {
    super('LIMIT ' + excess)
  }
}
export function insertSpeech(
  text: string,
  from: number,
  to: number,
  dictated: string,
  max: number,
  single: boolean,
) {
  const value = (single ? dictated.replace(/[\r\n]+/g, ' ') : dictated).trim()
  if (
    !value ||
    from < 0 ||
    to < from ||
    to > text.length ||
    [from, to].some((n) => /[\udc00-\udfff]/.test(text.charAt(n)))
  )
    throw Error('RANGE')
  const updated = text.slice(0, from) + value + text.slice(to)
  if (max >= 0 && updated.length > max) throw new SpeechOverflow(updated.length - max)
  return { text: updated, caret: from + value.length }
}
