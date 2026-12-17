import type { Page } from '@playwright/test'
import { WorkProjectSchema, WorkTaskSchema } from '../../packages/core-contracts/work'

// Mock API ĐÚNG HÌNH DẠNG DỮ LIỆU THẬT cho cổng a11y (đợt U3, audit UI/UX 2026-09-30 mục C4 + 11).
//
// VÌ SAO CÓ FILE NÀY: `mockLogin()` chỉ chặn vài API nền; các trang Bạn bè, Hồ sơ, Nhiệm vụ,
// Bảng giá gọi thêm API riêng. Không có mock, các request đó rơi vào dev server
// (404) → trang vẽ màn lỗi/màn trống, và chính PHẦN TỬ RỚT TƯƠNG PHẢN (nút "Copy link kết bạn",
// mã mời, nút mua "Nâng cấp VIP", tab "AI Giải Bài Tập") KHÔNG BAO GIỜ được vẽ ra lúc quét →
// cổng xanh giả. Mỗi hàm dưới trả đúng các trường mà client đọc, giá trị lấy theo hằng số thật
// của máy chủ (ghi nguồn ở từng hàm) — sửa hợp đồng API thì sửa luôn ở đây.
//
// Không import kiểu từ `apps/dhcb/src/lib/*`: các file đó import alias `@core/*` mà
// tsconfig.e2e.json không có `paths` (cùng lý do ghi ở e2e/programming-home.spec.ts). Riêng
// manifest môn học thì dùng thẳng Zod schema nguồn sự thật (gói core-contracts chỉ phụ thuộc zod).

function json(body: unknown) {
  return { status: 200, contentType: 'application/json', body: JSON.stringify(body) }
}

/** `GET /api/friends` — khớp `FriendsState` ở apps/dhcb/src/lib/friends.ts. */
export async function mockFriendsState(page: Page): Promise<void> {
  await page.route('**/api/friends', (route) =>
    route.fulfill(
      json({
        code: 'K7Q2M9XD',
        friends: [
          { id: 'e2e-friend-0001', name: 'Minh Anh' },
          { id: 'e2e-friend-0002', name: 'Quang Huy' },
        ],
      }),
    ),
  )
}

/**
 * `GET /api/referral` — khớp `ReferralStats` ở apps/dhcb/src/lib/referral.ts; rewardDays/
 * maxRewarded = REFERRAL_REWARD_DAYS/MAX_REWARDED_REFERRALS ở apps/server/src/api/_lib/referral.ts.
 */
const REFERRAL = {
  code: 'DHCB7Q2K',
  rewardedCount: 1,
  pendingCount: 1,
  maxRewarded: 10,
  rewardDays: 7,
}

export async function mockReferralStats(page: Page): Promise<void> {
  await page.route('**/api/referral', (route) => route.fulfill(json(REFERRAL)))
}

/**
 * `GET /api/quests` — khớp `QuestsStatus` ở apps/dhcb/src/lib/quests.ts; số ngày theo hằng số ở
 * apps/server/src/api/_lib/quests.ts (thưởng 0 ngày, streak 5 ngày, hồi 7 ngày).
 */
export async function mockQuestsStatus(page: Page): Promise<void> {
  await page.route('**/api/quests', (route) =>
    route.fulfill(
      json({
        share: { cooldownDays: 7, rewardDays: 0, canClaim: false },
        streak: { current: 2, required: 5, rewardDays: 0, cooldownDays: 7, canClaim: false },
        cefrExams: [
          { level: 'A1', passed: true, claimed: true, rewardDays: 0 },
          { level: 'A2', passed: false, claimed: false, rewardDays: 0 },
        ],
        referral: REFERRAL,
      }),
    ),
  )
}

/**
 * `GET /api/plan-prices` — khớp `PlanPrices` ở apps/dhcb/src/lib/payment.ts; giá gốc theo
 * DEFAULT ở packages/core-billing/prices.ts (30k / 75k / 500k), giảm nhiều năm 10%/năm.
 * Không có giá thì nút mua bị `disabled` — axe BỎ QUA tương phản của phần tử disabled, nên
 * thiếu mock này là cổng không bao giờ đo được nút "Nâng cấp VIP".
 */
export async function mockPlanPrices(page: Page): Promise<void> {
  const entry = (priceVnd: number) => ({
    priceVnd,
    salePriceVnd: null,
    saleUntil: null,
    effectiveVnd: priceVnd,
  })
  await page.route('**/api/plan-prices', (route) =>
    route.fulfill(
      json({
        vip: {
          '10day': entry(30_000),
          month: entry(75_000),
          year: { ...entry(500_000), yearTotals: [500_000, 900_000, 1_050_000] },
        },
        promoPercent: null,
        promoEndsAt: null,
        maxPromoYears: 3,
      }),
    ),
  )
}

// ── Ghi chú (`/ghi-chu`, `/ghi-chu/kanban`) — dùng chung cho cổng a11y và `scripts/shots-real-data.ts`
// (AUD-A11Y-001: trước đây chỉ script chụp ảnh có dữ liệu, axe quét trang RỖNG).
const NOW = '2026-10-29T08:00:00.000Z'
const PERSON = '00000000-0000-4000-8000-000000000001'
const PROJECT = '00000000-0000-4000-8000-0000000000a1'

// Dữ liệu Kanban PARSE qua đúng schema hợp đồng — sửa hợp đồng mà quên sửa ở đây thì script ném lỗi.
const PROJECTS = [
  WorkProjectSchema.parse({
    schemaVersion: 1,
    id: PROJECT,
    personId: PERSON,
    name: 'Ôn thi IELTS tháng 12',
    status: 'active',
    createdAt: NOW,
    updatedAt: NOW,
  }),
]
const TASK_ROWS: Array<[string, 'low' | 'medium' | 'high' | 'urgent', 'todo' | 'done']> = [
  ['Làm đề Reading Cambridge 18 — Test 2', 'high', 'todo'],
  ['Viết lại bài Task 2 về giao thông công cộng, sửa theo nhận xét', 'urgent', 'todo'],
  ['Ôn 30 từ vựng chủ đề môi trường', 'medium', 'todo'],
  ['Nghe podcast 6 Minute English', 'low', 'done'],
  ['Đăng ký lịch thi chính thức', 'high', 'done'],
]
const TASKS = TASK_ROWS.map(([title, priority, status], i) =>
  WorkTaskSchema.parse({
    schemaVersion: 1,
    id: `00000000-0000-4000-8000-00000000010${i}`,
    personId: PERSON,
    projectId: PROJECT,
    title,
    priority,
    status,
    dueAt: '2026-11-05T10:00:00.000Z',
    createdAt: NOW,
    updatedAt: NOW,
  }),
)

/** `/api/work` — việc + dự án mẫu ở trên; loại khác (cuộc họp, tài liệu) trả rỗng. */
export async function mockWorkData(page: Page): Promise<void> {
  await page.route('**/api/work**', (route) => {
    const kind = new URL(route.request().url()).searchParams.get('kind') ?? 'projects'
    if (kind === 'tasks') return route.fulfill(json({ tasks: TASKS }))
    if (kind === 'projects') return route.fulfill(json({ projects: PROJECTS }))
    return route.fulfill(json({ [kind]: [] }))
  })
}
