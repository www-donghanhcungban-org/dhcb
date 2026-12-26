// packages/core-contracts/appSettings.ts — Hợp đồng CÔNG KHAI của `GET /api/app-settings`.
//
// MỘT nguồn sự thật cho hình dạng dữ liệu, dùng chung: server (test đối chiếu kết quả thật), client
// (validate cả body mạng lẫn cache localStorage) và mock E2E (`e2e/helpers/auth.ts`).
// `zod/mini` (không phải `zod`): client đọc hợp đồng NGAY LÚC MỞ TRANG, zod đầy đủ kéo ~17 kB brotli
// vào đường khởi động (đo 2026-10-10, changelog 0580).
import * as z from 'zod/mini'

// Không `.strict()`: server được phép thêm trường mới mà client cũ không vỡ.
export const PublicAppSettingsSchema = z.object({
  leaderboardEnabled: z.boolean(),
  // Token so sánh ETag (= updated_at dòng cấu hình).
  updatedAt: z.string().check(z.minLength(1)),
})
export type PublicAppSettings = z.infer<typeof PublicAppSettingsSchema>
