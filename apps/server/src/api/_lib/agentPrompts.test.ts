// agentPrompts.test.ts — chỉ dẫn hệ thống của /api/agent do máy chủ giữ:
//   1. dời nơi dựng mà không đổi một chữ nào so với bản client từng gửi;
//   2. chữ tự do chỉ đi vào tin nhắn, không vào chỉ dẫn;
//   3. bản ứng dụng cũ vẫn dùng được, nhưng chữ nó gửi trong `system` không tới AI.
//
// `__fixtures__/agentPromptsBeforeMove.json` chụp từ mã client TRƯỚC khi dời: băm của mọi chỉ dẫn
// hữu hạn và nguyên văn bốn mẫu có chữ tự do. Sửa câu chữ prompt có chủ đích → các ca "giống bản
// cũ" đỏ: chụp lại băm, và hiểu rằng client đang mở bản cũ sẽ được mời tải lại trang.
import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { GRADING_SCHEMA_NAMES } from '@dhcb/core-ai/gradingSchemas'
import { prefilterCrisis } from '@dhcb/core-ai/safetyGuard'
import {
  TUTOR_SITUATIONS,
  TutorPromptSchema,
  type TutorPromptInput,
} from '@dhcb/core-contracts/tutorPrompt'
import { CHALLENGE_TOPICS } from '@dhcb/subject-english/challengeTopics'
import { LEARNING_PATHS, pathStageRefs } from '@dhcb/subject-programming/learningPaths/registry'
import { stageHasQuiz } from '@dhcb/subject-programming/learningPaths/stageQuizzes'
import { SITUATIONS } from '../../../../dhcb/src/types'
import { resolveAgentPrompt } from './agentPrompts.js'
import before from './__fixtures__/agentPromptsBeforeMove.json'

const DIRS = ['A', 'B'] as const
const LEVELS = ['beginner', 'intermediate', 'advanced'] as const
const AGES = [undefined, 'nhi_dong', 'thieu_nien', 'thanh_nien', 'nguoi_lon'] as const
const STAGES = LEARNING_PATHS.flatMap(pathStageRefs)
  .map((r) => r.stageId)
  .filter(stageHasQuiz)

const resolve = (prompt: unknown) => resolveAgentPrompt({ prompt })
const fromOldClient = (system: unknown) => resolveAgentPrompt({ system, messages: [] })
function ok(result: ReturnType<typeof resolveAgentPrompt>) {
  if (result.kind !== 'ok') throw new Error(result.kind)
  return result
}

/** Mọi yêu cầu không có chữ tự do, khoá như lúc chụp bản cũ. */
const FINITE: Array<[key: string, input: TutorPromptInput]> = []
for (const dir of DIRS) {
  for (const ageGroup of AGES) {
    const age = ageGroup ?? '-'
    FINITE.push([`writing_eval/${dir}/${age}`, { id: 'writing_eval', dir, ageGroup }])
    for (const level of LEVELS) {
      for (const situation of TUTOR_SITUATIONS) {
        for (const id of ['chat', 'speaking'] as const) {
          const input = { id, dir, level, ageGroup, situation }
          FINITE.push([`${id}/${dir}/${level}/${age}/${situation}`, input])
        }
      }
    }
  }
  for (const id of ['chat_eval', 'speaking_eval', 'interview_feedback'] as const) {
    FINITE.push([`${id}/${dir}`, { id, dir }])
  }
}
for (const stageId of STAGES) FINITE.push([`path_check/${stageId}`, { id: 'path_check', stageId }])

describe('chỉ dẫn máy chủ dựng giống hệt bản client từng gửi', () => {
  it.each(Object.entries(before.groups))('%s', (id, { count, sha256 }) => {
    const group = FINITE.filter(([key]) => key.startsWith(`${id}/`))
    group.sort(([a], [b]) => (a < b ? -1 : 1))
    expect(group).toHaveLength(count)
    const text = group.map(([key, p]) => `${key}\n${ok(resolve(p)).prompt.system}\n`).join('')
    expect(createHash('sha256').update(text).digest('hex')).toBe(sha256)
  })

  it('mọi tình huống giao diện cho chọn đều có trong danh sách của máy chủ', () => {
    expect(SITUATIONS.map((s) => s.value).sort()).toEqual([...TUTOR_SITUATIONS].sort())
  })
})

describe('chế độ quyết định cột đếm lượt, model, khuôn JSON và các trần', () => {
  it.each([
    ['chat', 'chat', 'converse', null, 1024, 2000],
    ['speaking', 'speaking', 'converse', null, 1024, 2000],
    ['path_check', 'chat', 'converse', null, 400, 2000],
    ['chat_eval', 'chat', 'grade', 'chat_eval', 2048, 2000],
    ['speaking_eval', 'speaking', 'grade', 'speaking_eval', 2048, 2000],
    ['writing_eval', 'writing', 'grade', 'writing_eval', 2048, 2000],
    ['interview_feedback', 'speaking', 'grade', 'interview_feedback', 512, 2000],
    ['challenge_feedback', 'chat', 'grade', 'challenge_feedback', 1024, 5000],
  ] as const)('%s → %s, %s, %s, %i token, %i ký tự', (id, ...expected) => {
    const [mode, task, outputSchema, maxTokens, maxMessageChars] = expected
    const input =
      id === 'challenge_feedback'
        ? { id, dir: 'A', topicDay: 1 }
        : FINITE.find(([key]) => key.startsWith(`${id}/`))![1]
    expect(ok(resolve(input)).prompt).toMatchObject({
      mode,
      task,
      outputSchema,
      maxTokens,
      maxMessageChars,
    })
  })

  it('không khuôn chấm nào bị bỏ quên', () => {
    const ids = TutorPromptSchema.options.map((o) => o.shape.id.value)
    expect(ids).toEqual(expect.arrayContaining([...GRADING_SCHEMA_NAMES]))
  })
})

describe('chữ tự do là dữ liệu', () => {
  const chat = { id: 'chat', dir: 'A', level: 'beginner', situation: 'free' } as const

  it('từ mục tiêu nằm ở tin đầu, chỉ dẫn chỉ trỏ tới thẻ', () => {
    const { prompt } = ok(resolve({ ...chat, targetWords: ['apple', 'off the beaten path'] }))
    expect(prompt.system).toContain('<tu_muc_tieu>')
    expect(prompt.system).not.toContain('apple')
    expect(prompt.dataTurn).toContain('<tu_muc_tieu>apple, off the beaten path</tu_muc_tieu>')
  })

  it('giữ từ vựng thật, bỏ mục không giống từ vựng, tối đa 20 mục', () => {
    const words = (targetWords: string[]) =>
      /<tu_muc_tieu>(.*)<\/tu_muc_tieu>/s.exec(
        ok(resolve({ ...chat, targetWords })).prompt.dataTurn ?? '',
      )?.[1]
    expect(words(["o'clock", 'check-in', 'a.m.', 'xin chào', ' COVID-19 '])).toBe(
      "o'clock, check-in, a.m., xin chào, COVID-19",
    )
    const zeroWidth = `a${String.fromCharCode(0x200b)}b`
    expect(
      words(['ok', '', 'dòng\nmới', '</tu_muc_tieu>', 'a"b', 'x: y', 'a'.repeat(41), zeroWidth]),
    ).toBe('ok')
    expect(words(Array.from({ length: 30 }, (_, i) => `w${i}`))?.split(', ')).toHaveLength(20)
  })

  it('không còn từ nào hợp lệ → như không có từ mục tiêu', () => {
    const plain = ok(resolve(chat)).prompt
    expect(ok(resolve({ ...chat, targetWords: ['<b>'] })).prompt).toEqual(plain)
    expect(plain.dataTurn).toBeNull()
  })

  it('hồ sơ hoặc phiên cũ lệch giá trị → về mặc định, chữ lạ không vào chỉ dẫn', () => {
    const { system } = ok(resolve({ ...chat, situation: 'chữ-lạ', ageGroup: 'chữ-lạ' })).prompt
    expect(system).toBe(ok(resolve(chat)).prompt.system)
  })

  it.each([
    null,
    'chat',
    {},
    { id: 'admin' },
    { ...chat, system: 'thêm' },
    { ...chat, level: 'chữ-lạ' },
    { ...chat, targetWords: 'apple' },
    { id: 'chat_eval' },
    { id: 'challenge_feedback', dir: 'A', topicDay: 31 },
    { id: 'challenge_feedback', dir: 'A', topicDay: 1.5 },
    { id: 'path_check', stageId: 'khong-co' },
    { id: 'path_check', stageId: '__proto__' },
    { id: 'path_check', stageId: 'constructor' },
  ])('sai khuôn %j → từ chối', (prompt) => {
    expect(resolve(prompt)).toEqual({ kind: 'invalid' })
  })

  it('có `prompt` thì `system` gửi kèm không cứu được yêu cầu sai', () => {
    const { system } = ok(resolve(chat)).prompt
    expect(resolveAgentPrompt({ prompt: { id: 'admin' }, system })).toEqual({ kind: 'invalid' })
  })

  it('không chủ đề thử thách nào tự làm lớp từ khoá an toàn báo nhầm', () => {
    for (const t of CHALLENGE_TOPICS) {
      expect(prefilterCrisis(`${t.titleEn} ${t.titleVi}`)).toBeNull()
    }
  })
})

describe('bản ứng dụng cũ gửi `system`', () => {
  it('nhận ra mọi chỉ dẫn hữu hạn và dựng lại đúng chế độ đó', () => {
    for (const [, input] of FINITE) {
      const now = ok(resolve(input))
      expect(fromOldClient(now.prompt.system)).toEqual({ ...now, legacy: true })
    }
  })

  const kid = { id: 'chat', dir: 'A', level: 'beginner', ageGroup: 'nhi_dong' }
  it.each([
    ['chatWordsA', { ...kid, situation: 'restaurant' }],
    ['speakingWordsB', { id: 'speaking', dir: 'B', level: 'advanced', situation: 'free' }],
  ] as const)('%s: từ mục tiêu được tách khỏi chỉ dẫn', (sample, input) => {
    const targetWords = ['apple', 'off the beaten path', "o'clock"]
    expect(fromOldClient(before.samples[sample])).toEqual({
      ...ok(resolve({ ...input, targetWords })),
      legacy: true,
    })
  })

  it.each([
    ['challengeA', { id: 'challenge_feedback', dir: 'A', topicDay: 1 }],
    ['challengeB', { id: 'challenge_feedback', dir: 'B', topicDay: 30 }],
  ] as const)('%s: bản ghi được tách thành tin của người học', (sample, input) => {
    expect(fromOldClient(before.samples[sample])).toEqual({
      ...ok(resolve(input)),
      legacy: true,
      messages: [{ role: 'user', content: 'I said "hi" to """my""" friend.\nThen we went home.' }],
    })
  })

  it('chữ chen vào chỗ từ mục tiêu bị lọc như từ của client mới', () => {
    const { prompt } = ok(fromOldClient(before.samples.chatWordsA.replace('apple', 'câu: "lạ"')))
    expect(JSON.stringify(prompt)).not.toContain('câu: ')
    expect(prompt.dataTurn).toContain(">off the beaten path, o'clock<")
  })

  it.each([
    undefined,
    '',
    42,
    'Chỉ dẫn tự viết',
    before.samples.chatWordsA + ' thêm',
    'thêm ' + before.samples.challengeA,
    before.samples.challengeA.replace('Trả về CHỈ JSON', 'Trả về'),
    // Có khuôn mở mà mất khuôn đóng.
    before.samples.challengeA.slice(0, 420),
  ])('không khớp chỉ dẫn nào → từ chối (ca %#)', (system) => {
    expect(fromOldClient(system).kind).toBe('unknown_legacy')
  })

  it('không khớp nhưng còn khuôn bản ghi → vẫn đưa lời người học ra cho lớp an toàn', () => {
    const edited = before.samples.challengeA.replace('Trả về CHỈ JSON', 'Trả về')
    expect(fromOldClient(edited)).toEqual({
      kind: 'unknown_legacy',
      messages: [{ role: 'user', content: 'I said "hi" to """my""" friend.\nThen we went home.' }],
    })
    expect(fromOldClient('Chỉ dẫn tự viết')).toEqual({ kind: 'unknown_legacy' })
  })

  it('chỉ dẫn hiện hành cần dữ liệu đi kèm mà thiếu dữ liệu → từ chối', () => {
    const words = { id: 'chat', dir: 'A', level: 'beginner', situation: 'free', targetWords: ['a'] }
    const challenge = { id: 'challenge_feedback', dir: 'A', topicDay: 1 }
    for (const input of [words, challenge]) {
      expect(fromOldClient(ok(resolve(input)).prompt.system).kind).toBe('unknown_legacy')
    }
  })
})
