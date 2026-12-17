// scripts/retire-subjects-data.test.ts — Thử công cụ dọn dữ liệu bốn môn trên PostgreSQL THẬT cô
// lập. Chỉ chạy khi có `RETIRE_TEST_DATABASE_URL` trỏ tới DB TRỐNG đã `npm run migrate:pg`
// (CI không có biến này nên test bị bỏ qua — chạy cục bộ trước khi dùng công cụ trên dữ liệu thật):
//   RETIRE_TEST_DATABASE_URL=postgres://… npx vitest run scripts/retire-subjects-data.test.ts
// Mọi dữ liệu thử có tiền tố nhận diện và được dọn lại; KHÔNG bao giờ trỏ biến này vào DB thật.
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { Client } from 'pg'
import { apply, scan, SRS_TARGET_KEY_REGEX } from './lib/retireSubjectsData.ts'

const URL = process.env.RETIRE_TEST_DATABASE_URL

describe('SRS_TARGET_KEY_REGEX (thuần, không cần DB)', () => {
  const re = new RegExp(SRS_TARGET_KEY_REGEX)
  it('khớp khoá của bốn môn, kể cả viết hoa (sau lower)', () => {
    expect(re.test('stem:physics:ly10-c1-b1:0')).toBe(true)
    expect(re.test('STEM:Biology:sinh10-c2-b5:12'.toLowerCase())).toBe(true)
  })
  it('KHÔNG khớp khoá lạ, môn khác hay thẻ không phải stem', () => {
    expect(re.test('stem:unknown:x:0')).toBe(false)
    expect(re.test('stem:physics:ly10-c1-b1:x')).toBe(false)
    expect(re.test('prog:p1-u1-l1:0')).toBe(false)
    expect(re.test('hello')).toBe(false)
  })
})

describe.skipIf(!URL)('retire-subjects-data trên PostgreSQL thật', () => {
  let db: Client
  const U = {
    mixed: '00000000-0000-4000-8000-0000000000a1', // ý định hỗn hợp + SRS + evidence + scratchpad
    onlyOld: '00000000-0000-4000-8000-0000000000a2', // chỉ môn đã gỡ
    keep: '00000000-0000-4000-8000-0000000000a3', // chỉ môn còn mở
    referee: '00000000-0000-4000-8000-0000000000a4', // đang chờ thưởng, có evidence đạt
    referrer: '00000000-0000-4000-8000-0000000000a5',
  }
  const ids = Object.values(U)

  async function cleanup() {
    await db.query('delete from public.referrals where referee_id = any($1::uuid[])', [ids])
    await db.query('delete from public.stem_lesson_reviews where lesson_id = $1', ['ly10-c1-b1'])
    await db.query('delete from public.users where id = any($1::uuid[])', [ids])
  }

  beforeAll(async () => {
    db = new Client({ connectionString: URL })
    await db.connect()
    await cleanup()
    for (const [i, id] of ids.entries()) {
      await db.query(
        `insert into public.users (id, email) values ($1, $2) on conflict do nothing`,
        [id, `retire-test-${i}@example.invalid`],
      )
    }
    await db.query(
      `insert into personal.learner_intent (user_id, subject_ids, grade) values
        ($1, array['physics','programming','biology','english','mathematics'], '8'),
        ($2, array['chemistry'], '10'),
        ($3, array['english'], null)`,
      [U.mixed, U.onlyOld, U.keep],
    )
    const srs = {
      'stem:physics:ly10-c1-b1:0': { due: 1 },
      'STEM:Biology:sinh10-c2-b5:3': { due: 2 },
      'stem:unknown:x:0': { due: 3 },
      'prog:p1-u1-l1:0': { due: 4 },
      hello: { due: 5 },
    }
    for (const id of [U.mixed, U.keep]) {
      await db.query(
        `insert into english.learning_progress (user_id, srs) values ($1, $2::jsonb)
         on conflict (user_id) do update set srs = excluded.srs, version = 1`,
        [id, JSON.stringify(srs)],
      )
    }
    for (const [id, passed] of [
      [U.mixed, true],
      [U.referee, true],
    ] as const) {
      await db.query(
        `insert into platform.completion_evidence
          (user_id, subject_id, content_id, activity_kind, attempt_id, correct, total, ratio, passed, answers, client_at)
         values ($1,'physics','ly10-c1-b1','stem_lesson_check','aaaaaaaaaaaaaaaa',4,5,0.8,$2,'[]','2026-01-01')`,
        [id, passed],
      )
      await db.query(
        `insert into platform.completion_state (user_id, subject_id, content_id, status, best_ratio, last_ratio)
         values ($1,'physics','ly10-c1-b1','completed',0.8,0.8)`,
        [id],
      )
    }
    await db.query(
      `insert into platform.feature_state (user_id, feature, state) values
        ($1,'stem_scratchpad','{}'), ($1,'cefr_assessment_v1','{}')`,
      [U.mixed],
    )
    await db.query(
      `insert into public.stem_lesson_reviews (lesson_id, mon, loai) values ('ly10-c1-b1','physics','ai-sang-loc')`,
    )
    await db.query(`insert into public.referrals (referrer_id, referee_id) values ($1,$2)`, [
      U.referrer,
      U.referee,
    ])
  })

  afterAll(async () => {
    await cleanup()
    await db.end()
  })

  it('chạy khô (scan) không ghi gì và đếm đúng, giữ người chờ thưởng', async () => {
    const before = await scan(db)
    expect(before.protectedUsers).toBe(1)
    expect(before.keptEvidence).toBe(1)
    expect(before.evidence).toBe(1) // chỉ của `mixed`, không tính `referee`
    expect(before.scratchpad).toBe(1)
    expect(before.intentMixed).toBe(1)
    expect(before.intentOnly).toBe(1)
    expect(before.srsCards).toBe(4) // 2 khoá × 2 người dùng
    expect(before.keptUnknownSrsKeys).toBe(2)
    expect(await scan(db)).toEqual(before) // scan lặp lại không đổi gì
  })

  it('apply: sửa/xoá đúng, giữ phần còn lại, chạy lần hai không đổi gì', async () => {
    const done = await apply(db, { batchSize: 1 }) // lô 1 để thử vòng lặp nhiều lô
    expect(done).toMatchObject({
      evidence: 1,
      state: 1,
      scratchpad: 1,
      intentMixed: 1,
      intentOnly: 1,
      srsRows: 2,
    })

    // Ý định hỗn hợp: giữ thứ tự môn còn mở, bỏ grade. Chỉ-môn-cũ bị xoá. Môn còn mở nguyên vẹn.
    const intents = await db.query<{
      user_id: string
      subject_ids: string[]
      grade: string | null
    }>(
      'select user_id, subject_ids, grade from personal.learner_intent where user_id = any($1::uuid[]) order by user_id',
      [ids],
    )
    expect(intents.rows.map((r) => [r.user_id, r.subject_ids, r.grade])).toEqual([
      [U.mixed, ['programming', 'english'], null],
      [U.keep, ['english'], null],
    ])

    // SRS: chỉ bỏ khoá bốn môn; khoá lạ và thẻ khác giữ; version +1 đúng một lần.
    const srs = await db.query<{ srs: Record<string, unknown>; version: number }>(
      'select srs, version from english.learning_progress where user_id = $1',
      [U.mixed],
    )
    expect(Object.keys(srs.rows[0]!.srs).sort()).toEqual([
      'hello',
      'prog:p1-u1-l1:0',
      'stem:unknown:x:0',
    ])
    expect(srs.rows[0]!.version).toBe(2)

    // Người được bảo vệ: bằng chứng + trạng thái còn nguyên (quyền xét thưởng không mất).
    const ev = await db.query('select 1 from platform.completion_evidence where user_id = $1', [
      U.referee,
    ])
    expect(ev.rowCount).toBe(1)
    const st = await db.query('select 1 from platform.completion_state where user_id = $1', [
      U.referee,
    ])
    expect(st.rowCount).toBe(1)

    // Tính năng khác của cùng người dùng KHÔNG bị đụng.
    const fs = await db.query<{ feature: string }>(
      'select feature from platform.feature_state where user_id = $1',
      [U.mixed],
    )
    expect(fs.rows.map((r) => r.feature)).toEqual(['cefr_assessment_v1'])

    // Lượt duyệt của môn đã gỡ bị xoá; lần hai không đổi gì.
    const rv = await db.query('select 1 from public.stem_lesson_reviews where lesson_id = $1', [
      'ly10-c1-b1',
    ])
    expect(rv.rowCount).toBe(0)
    const again = await apply(db, { batchSize: 50 })
    expect(Object.values(again).every((n) => n === 0)).toBe(true)
    const after = await scan(db)
    expect([
      after.evidence,
      after.state,
      after.reviews,
      after.scratchpad,
      after.intentMixed,
      after.intentOnly,
      after.srsCards,
    ]).toEqual([0, 0, 0, 0, 0, 0, 0])
    expect(after.protectedUsers).toBe(1)
  })
})
