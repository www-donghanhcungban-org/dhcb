// scripts/lib/retireSubjectsData.ts — Dọn dữ liệu MÁY CHỦ của bốn môn đã gỡ (S5 của
// docs/specs/2026-12-17-go-bo-bon-mon.md). Phần LÕI, nhận một `Queryable` (Client/PoolClient của
// `pg`) để thử được trên DB cô lập; CLI ở `scripts/retire-subjects-data.ts`.
//
// NGUYÊN TẮC (đọc kỹ trước khi sửa):
//  1. `scan` CHỈ ĐỌC. `apply` mới ghi, và CLI bắt buộc hai cờ xác nhận mới gọi tới.
//  2. KHÔNG drop bảng, KHÔNG đụng sổ hạn mức/lượt dùng/thưởng/thanh toán, KHÔNG tự cấp hay thu
//     hồi quyền lợi. Người được mời đang chờ thưởng mà còn bằng chứng STEM đạt thì GIỮ NGUYÊN
//     bằng chứng + trạng thái của họ (xem `PROTECTED_USERS_SQL`) cho tới khi chủ dự án quyết.
//  3. Theo lô nhỏ, mỗi lô một giao dịch ngắn, lỗi giữa lô thì rollback cả lô. Chạy lại an toàn:
//     mỗi bước chỉ chọn hàng còn khớp điều kiện nên lần hai không đổi gì.
//  4. Chỉ nhận diện bằng MÃ MÔN và khoá đã xác minh — không suy từ văn bản hay mã bài lẻ, không
//     lấy cả tiền tố `stem:` làm điều kiện xoá. Khoá thẻ lạ được giữ nguyên.
//  5. Không ghi định danh người dùng vào log: chỉ in số lượng.
import { RETIRED_SUBJECT_IDS } from '../../packages/core-contracts/retiredSubjects.js'

/** Phần tối thiểu của `pg.Client`/`PoolClient` mà công cụ cần — để test truyền DB thật hoặc giả. */
export interface Queryable {
  query<R = Record<string, unknown>>(
    text: string,
    values?: unknown[],
  ): Promise<{ rows: R[]; rowCount: number | null }>
}

const RETIRED = [...RETIRED_SUBJECT_IDS]

/** Mẫu khoá thẻ ôn của bốn môn: `stem:<môn>:<bài>:<chỉ số>` (không phân biệt hoa thường). */
export const SRS_TARGET_KEY_REGEX = `^stem:(${RETIRED.join('|')}):[a-z0-9-]+:[0-9]+$`

/**
 * Người được mời ĐANG CHỜ thưởng và có bằng chứng STEM đạt do máy chủ chấm — đúng điều kiện mà
 * `rewardReferralIfEligible` (apps/server/src/api/_lib/referral.ts) còn đọc. Giữ nguyên dữ liệu
 * của họ để không vô tình làm mất quyền xét thưởng.
 */
export const PROTECTED_USERS_SQL = `
  select r.referee_id as user_id
  from public.referrals r
  where r.rewarded_at is null and r.reward_blocked_at is null and exists (
    select 1 from platform.completion_evidence e
    where e.user_id = r.referee_id and e.subject_id = any($1::text[])
      and e.evidence_kind = 'server_graded' and e.activity_kind = 'stem_lesson_check'
      and e.passed and e.total > 0
  )`

export interface ScanReport {
  /** Số hàng sẽ bị xoá/sửa nếu chạy `apply` (đã trừ người được bảo vệ). */
  evidence: number
  state: number
  reviews: number
  scratchpad: number
  intentMixed: number
  intentOnly: number
  srsCards: number
  /** Người được mời đang chờ thưởng — bằng chứng/trạng thái của họ được GIỮ. */
  protectedUsers: number
  /** Chỉ số cần phân loại, KHÔNG tự xử lý: khoá `stem:` lạ, kho SRS sai kiểu, bằng chứng bị giữ. */
  keptUnknownSrsKeys: number
  keptSrsWrongShape: number
  keptEvidence: number
}

async function count(db: Queryable, text: string, values: unknown[] = []): Promise<number> {
  const { rows } = await db.query<{ n: string }>(
    `select count(*)::text as n from (${text}) t`,
    values,
  )
  return Number(rows[0]?.n ?? 0)
}

/** CHỈ ĐỌC. Đếm những gì `apply` sẽ động tới và những gì cố ý giữ lại. */
export async function scan(db: Queryable): Promise<ScanReport> {
  const p = [RETIRED]
  const notProtected = `user_id not in (${PROTECTED_USERS_SQL})`
  const intents = `
    select user_id, array(
      select s.id from unnest(subject_ids) with ordinality as s(id, pos)
      where s.id <> all($1::text[]) order by s.pos) as kept
    from personal.learner_intent where subject_ids && $1::text[]`
  return {
    evidence: await count(
      db,
      `select 1 from platform.completion_evidence where subject_id = any($1::text[]) and ${notProtected}`,
      p,
    ),
    state: await count(
      db,
      `select 1 from platform.completion_state where subject_id = any($1::text[]) and ${notProtected}`,
      p,
    ),
    reviews: await count(
      db,
      `select 1 from public.stem_lesson_reviews where mon = any($1::text[])`,
      p,
    ),
    scratchpad: await count(
      db,
      `select 1 from platform.feature_state where feature = 'stem_scratchpad'`,
    ),
    intentMixed: await count(db, `select 1 from (${intents}) i where cardinality(kept) > 0`, p),
    intentOnly: await count(db, `select 1 from (${intents}) i where cardinality(kept) = 0`, p),
    srsCards: await count(
      db,
      `select 1 from english.learning_progress lp
       cross join lateral jsonb_object_keys(lp.srs) k
       where jsonb_typeof(lp.srs) = 'object' and lower(k) ~ '${SRS_TARGET_KEY_REGEX}'`,
    ),
    protectedUsers: await count(db, PROTECTED_USERS_SQL, p),
    keptUnknownSrsKeys: await count(
      db,
      `select 1 from english.learning_progress lp
       cross join lateral jsonb_object_keys(lp.srs) k
       where jsonb_typeof(lp.srs) = 'object' and lower(k) like 'stem:%'
         and lower(k) !~ '${SRS_TARGET_KEY_REGEX}'`,
    ),
    keptSrsWrongShape: await count(
      db,
      `select 1 from english.learning_progress where jsonb_typeof(srs) <> 'object'`,
    ),
    keptEvidence: await count(
      db,
      `select 1 from platform.completion_evidence where subject_id = any($1::text[])
       and user_id in (${PROTECTED_USERS_SQL})`,
      p,
    ),
  }
}

export interface ApplyOptions {
  /** Số người dùng mỗi lô giao dịch. */
  batchSize: number
  /** Gọi sau mỗi lô: dùng cho CLI in tiến độ (chỉ số lượng). */
  onBatch?: (step: string, changed: number) => void
}

/** Chạy một bước theo lô tới khi hết hàng khớp. `stepSql` phải trả số hàng đã đổi trong `n`. */
async function runStep(
  db: Queryable,
  step: string,
  stepSql: string,
  values: unknown[],
  opts: ApplyOptions,
): Promise<number> {
  let total = 0
  for (;;) {
    await db.query('begin')
    try {
      const { rows } = await db.query<{ n: string }>(stepSql, [...values, opts.batchSize])
      await db.query('commit')
      const changed = Number(rows[0]?.n ?? 0)
      if (changed === 0) return total
      total += changed
      opts.onBatch?.(step, changed)
    } catch (err) {
      await db.query('rollback')
      throw err
    }
  }
}

export interface ApplyReport {
  evidence: number
  state: number
  reviews: number
  scratchpad: number
  intentMixed: number
  intentOnly: number
  srsRows: number
}

/**
 * GHI. Thứ tự: bằng chứng/trạng thái (bỏ người được bảo vệ) → lượt duyệt → nháp scratchpad →
 * ý định học → thẻ SRS. Mỗi bước độc lập và chạy lại được.
 */
export async function apply(db: Queryable, opts: ApplyOptions): Promise<ApplyReport> {
  const keep = `user_id not in (${PROTECTED_USERS_SQL})`

  const evidence = await runStep(
    db,
    'evidence',
    `with d as (
       delete from platform.completion_evidence where id in (
         select id from platform.completion_evidence
         where subject_id = any($1::text[]) and ${keep} order by id limit $2)
       returning 1)
     select count(*)::text as n from d`,
    [RETIRED],
    opts,
  )
  const state = await runStep(
    db,
    'state',
    `with d as (
       delete from platform.completion_state where (user_id, subject_id, content_id) in (
         select user_id, subject_id, content_id from platform.completion_state
         where subject_id = any($1::text[]) and ${keep} order by user_id, subject_id, content_id limit $2)
       returning 1)
     select count(*)::text as n from d`,
    [RETIRED],
    opts,
  )
  const reviews = await runStep(
    db,
    'reviews',
    `with d as (
       delete from public.stem_lesson_reviews where id in (
         select id from public.stem_lesson_reviews where mon = any($1::text[]) order by id limit $2)
       returning 1)
     select count(*)::text as n from d`,
    [RETIRED],
    opts,
  )
  const scratchpad = await runStep(
    db,
    'scratchpad',
    `with d as (
       delete from platform.feature_state where (user_id, feature) in (
         select user_id, feature from platform.feature_state
         where feature = 'stem_scratchpad' order by user_id limit $1)
       returning 1)
     select count(*)::text as n from d`,
    [],
    opts,
  )
  // Ý định hỗn hợp: giữ thứ tự môn còn mở, bỏ `grade` (chỉ hợp lệ khi còn môn của bốn môn).
  const intentMixed = await runStep(
    db,
    'intent_mixed',
    `with todo as (
       select user_id, array(
         select s.id from unnest(subject_ids) with ordinality as s(id, pos)
         where s.id <> all($1::text[]) order by s.pos) as kept
       from personal.learner_intent
       where subject_ids && $1::text[]
         and exists (select 1 from unnest(subject_ids) s where s <> all($1::text[]))
       order by user_id limit $2 for update),
     u as (
       update personal.learner_intent i set subject_ids = todo.kept, grade = null, updated_at = now()
       from todo where i.user_id = todo.user_id and cardinality(todo.kept) > 0 returning 1)
     select count(*)::text as n from u`,
    [RETIRED],
    opts,
  )
  // Chỉ còn môn đã gỡ: CHECK cấm mảng rỗng nên xoá hẳn hàng (người học sẽ được hỏi chọn lại).
  const intentOnly = await runStep(
    db,
    'intent_only',
    `with todo as (
       select user_id from personal.learner_intent
       where subject_ids && $1::text[] and not exists (
         select 1 from unnest(subject_ids) s where s <> all($1::text[]))
       order by user_id limit $2 for update),
     d as (
       delete from personal.learner_intent i using todo where i.user_id = todo.user_id returning 1)
     select count(*)::text as n from d`,
    [RETIRED],
    opts,
  )
  // Thẻ SRS: chỉ bỏ khoá khớp ĐÚNG mẫu bốn môn; khoá `stem:` lạ giữ nguyên. Tăng `version` đúng
  // một lần cho mỗi hàng đổi để máy khách kéo lại bản mới.
  const srsRows = await runStep(
    db,
    'srs',
    `with todo as (
       select lp.user_id, array_agg(k) as keys
       from english.learning_progress lp
       cross join lateral jsonb_object_keys(lp.srs) k
       where jsonb_typeof(lp.srs) = 'object' and lower(k) ~ '${SRS_TARGET_KEY_REGEX}'
       group by lp.user_id order by lp.user_id limit $1),
     u as (
       update english.learning_progress lp
       set srs = lp.srs - todo.keys, version = lp.version + 1, updated_at = now()
       from todo where lp.user_id = todo.user_id returning 1)
     select count(*)::text as n from u`,
    [],
    opts,
  )
  return { evidence, state, reviews, scratchpad, intentMixed, intentOnly, srsRows }
}
