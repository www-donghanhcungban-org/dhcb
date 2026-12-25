// apps/dhcb/src/lib/debateArenaApi.test.ts
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { DebateTurn } from '@dhcb/core-contracts/debateArena'
import {
  createDebateSessionApi,
  evaluateDebateMatchApi,
  fetchDebateTopics,
  keepLocalTurns,
  submitDebateTurnApi,
} from './debateArenaApi.js'

describe('keepLocalTurns', () => {
  const t = (id: string, isSupport?: boolean) => ({ id, isSupport }) as DebateTurn
  const ids = (turns: DebateTurn[]) => turns.map((x) => x.id)

  it('giữ lời người học của lượt nguy cấp ở đúng chỗ, qua nhiều lượt', () => {
    const shown = [t('u1'), t('a1'), t('nói', true), t('cố định', true)]
    const second = keepLocalTurns(shown, [t('u1'), t('a1'), t('cố định', true), t('u2'), t('a2')])
    expect(ids(second)).toEqual(['u1', 'a1', 'nói', 'cố định', 'u2', 'a2'])
    const third = keepLocalTurns(second, [t('u1'), t('a1'), t('cố định', true), t('u2'), t('a2')])
    expect(ids(third)).toEqual(ids(second))
  })

  it('máy chủ không lưu được dấu: cả hai câu vẫn còn, đứng trước lượt mới', () => {
    const next = keepLocalTurns([t('nói', true), t('cố định', true)], [t('u2'), t('a2')])
    expect(ids(next)).toEqual(['nói', 'cố định', 'u2', 'a2'])
  })

  it('lượt thường do máy chủ quyết; danh sách rỗng không sao', () => {
    expect(ids(keepLocalTurns([t('cũ')], [t('mới')]))).toEqual(['mới'])
    expect(keepLocalTurns([], [])).toEqual([])
  })
})

describe('debateArenaApi Client', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
    localStorage.setItem('gsa_session_token_v1', 'fake-token-123')
  })

  afterEach(() => {
    localStorage.clear()
  })

  it('fetches debate topics successfully', async () => {
    const mockTopics = [
      {
        topicId: 't1',
        motion: 'AI should replace human judges',
        category: 'technology' as const,
        difficulty: 'advanced_c1' as const,
      },
    ]

    vi.spyOn(global, 'fetch').mockResolvedValueOnce({
      ok: true,
      json: async () => ({ topics: mockTopics }),
    } as unknown as Response)

    const topics = await fetchDebateTopics()
    expect(topics).toEqual(mockTopics)
  })

  it('throws error when fetching debate topics fails', async () => {
    vi.spyOn(global, 'fetch').mockResolvedValueOnce({
      ok: false,
      status: 500,
    } as unknown as Response)

    await expect(fetchDebateTopics()).rejects.toThrow('Lỗi tải danh sách chủ đề tranh biện: 500')
  })

  it('creates debate session successfully', async () => {
    const mockSession = {
      sessionId: 's1',
      topicId: 't1',
      status: 'active',
    }

    vi.spyOn(global, 'fetch').mockResolvedValueOnce({
      ok: true,
      json: async () => ({ session: mockSession }),
    } as unknown as Response)

    const session = await createDebateSessionApi({
      topicId: 't1',
      userStance: 'pro',
      difficulty: 'advanced_c1',
      maxTurns: 3,
    })
    expect(session).toEqual(mockSession)
  })

  it('throws error when creating debate session fails', async () => {
    vi.spyOn(global, 'fetch').mockResolvedValueOnce({
      ok: false,
      status: 400,
    } as unknown as Response)

    await expect(
      createDebateSessionApi({
        topicId: 't1',
        userStance: 'pro',
        difficulty: 'advanced_c1',
        maxTurns: 3,
      }),
    ).rejects.toThrow('Lỗi khởi tạo phiên tranh biện: 400')
  })

  it('submits debate turn successfully', async () => {
    const mockResult = {
      userTurn: { id: 'u1', content: 'Argument' },
      aiTurn: { id: 'a1', content: 'Rebuttal' },
      session: { sessionId: 's1' },
    }

    vi.spyOn(global, 'fetch').mockResolvedValueOnce({
      ok: true,
      json: async () => mockResult,
    } as unknown as Response)

    const res = await submitDebateTurnApi({ sessionId: 's1', content: 'Argument' })
    expect(res).toEqual(mockResult)
  })

  it('throws error when submitting debate turn fails', async () => {
    vi.spyOn(global, 'fetch').mockResolvedValueOnce({
      ok: false,
      status: 422,
    } as unknown as Response)

    await expect(submitDebateTurnApi({ sessionId: 's1', content: 'Argument' })).rejects.toThrow(
      'Lỗi gửi lượt tranh biện: 422',
    )
  })

  it('evaluates debate match successfully', async () => {
    const mockRubric = {
      overallScore: 8.5,
      logicScore: 9,
      deliveryScore: 8,
    }

    vi.spyOn(global, 'fetch').mockResolvedValueOnce({
      ok: true,
      json: async () => ({ rubric: mockRubric }),
    } as unknown as Response)

    const rubric = await evaluateDebateMatchApi('s1')
    expect(rubric).toEqual(mockRubric)
  })

  it('throws error when evaluating debate match fails', async () => {
    vi.spyOn(global, 'fetch').mockResolvedValueOnce({
      ok: false,
      status: 500,
    } as unknown as Response)

    await expect(evaluateDebateMatchApi('s1')).rejects.toThrow('Lỗi chấm điểm trận tranh biện: 500')
  })
})
