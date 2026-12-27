// api/_lib/usage.ts — Đếm & giới hạn lượt dùng ở SERVER (nguồn sự thật).
//
// Giai đoạn C: chuyển từ Supabase (RPC consume_usage/refund_usage qua PostgREST) sang
// Postgres tự host (cùng 2 hàm SQL, giờ gọi thẳng qua `pg`) — xem postgres/schema.sql.
// Cổng chi phí từ chối khi không xác minh được cấu hình hoặc trừ lượt.

import { randomUUID } from 'node:crypto'
import { getPgPool } from '@dhcb/core-db/pgPool'
import { vnDateStr } from '@dhcb/core-db/date'
import { getAppSettings } from '@dhcb/core-db/settings'

// 'code_feedback' (PR-L5, môn Lập trình): AI đọc code góp ý / gợi ý Socratic / giải thích lỗi.
// Cột riêng để tách được CHI PHÍ theo tính năng trên dashboard admin; hạn mức thì vẫn theo
// Mọi tài khoản có trần lượt/ngày: chưa xác minh email 30, đã xác minh 365
// (docs/specs/2026-12-26-gioi-han-chua-xac-minh.md). Cả hai đều ghi đủ thống kê.
export type UsageMode = 'chat' | 'writing' | 'speaking' | 'stt' | 'pronounce' | 'code_feedback'

// Môn học — mặc định 'english' ở MỌI lời gọi hiện tại (chỉ có 1 môn tồn tại). Khi thêm môn
// mới (GĐ2), lời gọi của môn đó tự truyền subject khác; các lời gọi hiện có KHÔNG cần sửa.
// Xem docs/adr/0001-nen-tang-da-linh-vuc.md mục 8 + postgres/migrations/0029_platform_subject.sql.
// Export để api/usage-summary.ts lọc ĐÚNG cùng subject như hàm SQL enforce (consume_rolling_credit
// lọc `subject = p_subject`) — xem audit 2026-08-12.
export const DEFAULT_SUBJECT = 'english'

// Tên cột tương ứng trong bảng daily_usage
const COLUMN: Record<UsageMode, string> = {
  chat: 'chat_count',
  writing: 'writing_count',
  speaking: 'speaking_count',
  stt: 'stt_count',
  pronounce: 'pronounce_count',
  code_feedback: 'code_feedback_count',
}

// LỊCH SỬ (2026-07-26 → 2026-09-12): gói Free từng dùng 1 KHO LƯỢT CHUNG theo cửa sổ TRƯỢT 7
// ngày (+5 lượt mỗi ngày có học thật) — xem postgres/migrations/0017_free_rolling_credit.sql.
// GĐ1 2026-09-12 BỎ cơ chế này ở đường enforce: Free nay hưởng thẳng hạn mức Plus cũ
// (30 lượt/ngày, cấu hình được qua app_settings). Các hằng số dưới đây GIỮ LẠI vì bảng
// `free_daily_credit` và hàm cấp bonus vẫn tồn tại (không xoá dữ liệu lịch sử — đặc tả §① mục
// "KHÔNG làm") và dashboard admin vẫn đọc để xem lại số liệu cũ.
export const FREE_WEEKLY_BONUS_PER_DAY = 5
export const FREE_ROLLING_WINDOW_DAYS = 7
export const FREE_WEEKLY_CAP = FREE_WEEKLY_BONUS_PER_DAY * FREE_ROLLING_WINDOW_DAYS

// Danh sách cột đếm lượt AI, đúng thứ tự/đủ bộ như hàm SQL consume_usage_total cộng tay
// (postgres/migrations/0065_code_feedback_usage.sql). Export để api/usage-summary.ts dựng đúng
// CÙNG công thức "đã dùng bao nhiêu hôm nay" thay vì viết lại danh sách cột lần thứ hai — thêm
// mode mới mà quên một chỗ là số hiển thị lệch số chặn thật.
export const AI_USAGE_COLUMNS: readonly string[] = Object.values(COLUMN)

export function isUsageMode(v: unknown): v is UsageMode {
  return (
    v === 'chat' ||
    v === 'writing' ||
    v === 'speaking' ||
    v === 'stt' ||
    v === 'pronounce' ||
    v === 'code_feedback'
  )
}

function today(): string {
  return vnDateStr()
}

export const UNVERIFIED_DAILY_LIMIT = 30
// Trần an toàn: người học thật không chạm tới, chỉ chặn script đốt tiền AI.
export const VERIFIED_DAILY_LIMIT = 365
const LIMIT_MESSAGE = `Bạn đã dùng hết lượt hôm nay (${UNVERIFIED_DAILY_LIMIT} lượt). Xác minh email ở trang cá nhân để nâng hạn mức lên ${VERIFIED_DAILY_LIMIT} lượt/ngày. (Daily limit of ${UNVERIFIED_DAILY_LIMIT} reached. Verify your email on your profile page to raise your limit to ${VERIFIED_DAILY_LIMIT} per day.)`

const VERIFIED_LIMIT_MESSAGE = `Bạn đã dùng hết lượt hôm nay (${VERIFIED_DAILY_LIMIT} lượt). Mai quay lại nhé. (Daily limit of ${VERIFIED_DAILY_LIMIT} reached — try again tomorrow.)`

/** Đã chứng minh sở hữu email (nhập mã hoặc đăng nhập Google). Lỗi CSDL thì NÉM để nơi gọi từ chối. */
export async function isContactVerified(userId: string): Promise<boolean> {
  const { rows } = await getPgPool().query<{ verified: boolean }>(
    'select email_verified is not null as verified from public.users where id = $1',
    [userId],
  )
  return rows[0]?.verified === true
}

/** Trần lượt/ngày của một tài khoản và lời báo khi chạm trần. */
async function dailyQuota(userId: string): Promise<{ limit: number; message: string }> {
  return (await isContactVerified(userId))
    ? { limit: VERIFIED_DAILY_LIMIT, message: VERIFIED_LIMIT_MESSAGE }
    : { limit: UNVERIFIED_DAILY_LIMIT, message: LIMIT_MESSAGE }
}

const CIRCUIT_BREAKER_MESSAGE =
  'Hệ thống AI đang tạm dừng để bảo trì. Vui lòng thử lại sau ít phút.'

/**
 * Cầu dao AI chung cho MỌI người gọi provider — tài khoản lẫn khách (audit 2026-10-26,
 * AUD-CFG-001: trước đây chỉ nhánh tài khoản kiểm, khách vẫn gọi chat/STT khi cầu dao bật).
 * FAIL-CLOSED: không đọc được cấu hình thì coi như đang tạm dừng.
 */
export async function checkAiCircuitBreaker(): Promise<
  { ok: true } | { ok: false; message: string }
> {
  try {
    const { aiCircuitBreaker } = await getAppSettings({ requireAvailable: true })
    return aiCircuitBreaker ? { ok: false, message: CIRCUIT_BREAKER_MESSAGE } : { ok: true }
  } catch (err) {
    console.warn('[usage] Không đọc được cầu dao AI → tạm dừng AI:', err)
    return { ok: false, message: CIRCUIT_BREAKER_MESSAGE }
  }
}

// Ghi 1 lượt trước khi gọi provider. Chặn được: trần ngày của tài khoản, cầu dao khẩn cấp
// (admin bật khi chi phí bất thường) và lỗi hạ tầng — hai cái sau FAIL-CLOSED.
// `day` trả kèm = NGÀY (giờ VN) mà lượt đã ghi vào. Nơi gọi PHẢI truyền lại đúng ngày này cho
// refundUsage() nếu sau đó provider lỗi — xem giải thích ở refundUsage().
export async function checkAndConsumeUsage(
  userId: string,
  mode: UsageMode,
): Promise<{ ok: true; day: string } | { ok: false; message: string }> {
  const day = today()
  const blocked = { ok: false, message: CIRCUIT_BREAKER_MESSAGE } as const
  try {
    const { aiCircuitBreaker } = await getAppSettings({ requireAvailable: true })
    if (aiCircuitBreaker) return blocked

    const column = COLUMN[mode] // chỉ lấy từ whitelist nội bộ, không từ chuỗi SQL của client
    const { limit, message } = await dailyQuota(userId)
    const { rows } = await getPgPool().query<{ consume_usage_total: boolean }>(
      'select public.consume_usage_total($1, $2, $3, $4, $5) as consume_usage_total',
      [userId, day, column, limit, DEFAULT_SUBJECT],
    )
    const allowed = rows[0]?.consume_usage_total
    if (allowed === true) return { ok: true, day }
    return allowed === false ? { ok: false, message } : blocked
  } catch (err) {
    console.warn('[usage] Không ghi nhận được lượt → tạm dừng AI:', err)
    return blocked
  }
}

// Hoàn lại 1 lượt đã trừ khi nhà cung cấp AI/STT lỗi (người dùng không nhận được kết quả).
// FAIL-OPEN: lỗi hạ tầng thì bỏ qua êm (không bao giờ làm vỡ luồng trả lỗi cho client).
//
// `day` PHẢI là ngày do chính checkAndConsumeUsage() trả về lúc trừ lượt (audit 2026-08-12).
// Trước đây hàm này tự gọi today() lần nữa: một lượt trừ lúc 23:59 giờ VN mà provider AI lỗi
// và hoàn lúc 00:01 sẽ hoàn vào dòng NGÀY MỚI, nơi credits_spent đang là 0 —
// `greatest(0 - 1, 0) = 0` nên khoản hoàn bốc hơi, người dùng mất trắng 1 lượt. Cả 2 hàm SQL
// refund_rolling_credit/refund_usage đều chỉ sửa đúng dòng của ngày truyền vào.
// Bỏ trống `day` = giữ hành vi cũ (dùng hôm nay) cho nơi gọi không có ngày gốc.
export async function refundUsage(userId: string, mode: UsageMode, day = today()): Promise<void> {
  try {
    const pool = getPgPool()
    const col = COLUMN[mode]
    await pool.query('select public.refund_usage($1, $2, $3, $4)', [
      userId,
      day,
      col,
      DEFAULT_SUBJECT,
    ])
  } catch (err) {
    console.warn('[usage] hoàn lượt lỗi → bỏ qua (fail-open):', err)
  }
}

// Mỗi lần trừ và ghi chứng từ là một câu SQL. Không giữ giao dịch trong lúc
// gọi AI, không thử lại lệnh trừ khi mất kết nối sau commit.
export async function beginCompanionUsage(
  userId: string,
): Promise<{ ok: true; turnId: string } | { ok: false; message: string }> {
  const blocked = { ok: false, message: CIRCUIT_BREAKER_MESSAGE } as const
  try {
    const { aiCircuitBreaker } = await getAppSettings({ requireAvailable: true })
    if (aiCircuitBreaker) return blocked
    const turnId = randomUUID()
    const { limit, message } = await dailyQuota(userId)
    const result = await getPgPool().query(
      `insert into public.companion_pending_usage (turn_id, user_id, day, subject)
       select $1::uuid, $2::uuid, $3::text, $4::text
       where public.consume_usage_total($2, $3, 'chat_count', $5, $4)`,
      [turnId, userId, today(), DEFAULT_SUBJECT, limit],
    )
    if (result.rowCount === 1) return { ok: true, turnId }
    return result.rowCount === 0 ? { ok: false, message } : blocked
  } catch {
    console.warn('[usage] Không ghi nhận được lượt Companion')
    return blocked
  }
}

export async function finishCompanionUsage(
  userId: string,
  turnId: string,
  outcome: 'refund' | 'complete',
): Promise<void> {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      await getPgPool().query('select public.finish_companion_usage($1, $2, $3)', [
        userId,
        turnId,
        outcome === 'refund',
      ])
      return
    } catch {
      // Mất phản hồi sau commit vẫn có thể phát lại cùng mã. Không hoàn theo ngày.
    }
  }
  console.warn('[usage] Chưa xác nhận kết thúc lượt Companion, cần đối soát')
}
