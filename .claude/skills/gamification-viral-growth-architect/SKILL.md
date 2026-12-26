---
name: gamification-viral-growth-architect
description: 'Kỹ năng Nghiệp vụ Gamification & Lan toả: đấu trường 1v1 PvP (đối thủ AI), xếp hạng Elo, mời bạn, huy hiệu, chuỗi ngày học (streak) và chia sẻ. Kích hoạt khi xây hoặc sửa đấu trường, điểm xếp hạng, huy hiệu, streak hoặc tính năng chia sẻ/mời bạn.'
---

# GAMIFICATION, PVP ARENA & VIRAL GROWTH

**KHÔNG còn phần thưởng quyền lợi** (ngày VIP, dùng thử), đừng thêm lại
(`docs/specs/2026-12-26-bo-goi-theo-tai-khoan.md`). Skill lệch mã thì **mã thắng**. **KHÔNG tồn tại:** ghép người
thật, mốc mời 1/3/5/10, nhiệm vụ ngày/rương/vé đóng băng, `ViralShareCardGenerator.tsx`.

## 1. Đấu trường 1v1 — đối thủ là AI

`packages/core-ai/pvpArenaService.ts`, `apps/server/src/api/platform/pvp-arena.ts`,
`packages/core-contracts/pvpArena.ts`, `apps/dhcb/src/components/PvPArena/`.

`matchmakeGhostRival` chọn bot trong `GHOST_RIVALS`, Elo lệch ±35, số trận/thắng/chuỗi 0; không có hàng đợi người
thật.

**Trung thực (test canh):** tên bắt đầu "Bot ", không cờ, không bịa lịch sử; hiện nhãn "Đối thủ AI" / "Đấu với đối
thủ AI"; kết thúc chỉ hiện Elo thật server trả (`match.eloChanges`), không phần thưởng ảo ("Exp"); không bịa số
người online.

3 chế độ (`PvPGameModeSchema`): `vocab_speed_duel`, `grammar_clash`, `toulmin_showdown`; câu hỏi từ ngân hàng, xáo
thứ tự.

## 2. Elo

`E_A = 1/(1+10^((R_B−R_A)/400))`, `R'_A = R_A + K(S_A−E_A)`, `K=32` (`kFactor`), S = 1/0,5/0. Elo với bot không
so được giữa người, đừng làm bảng công khai mà không nói rõ. `realLeaderboard`: top 10 toàn thời gian, chỉ biệt
danh `profiles.nickname`, thiếu thì "Học viên #<hạng>" (`leaderboardName`); **không** đưa `users.name` hay PII
(test canh). Ngưỡng bậc đọc trong mã.

## 3. Mời bạn

`apps/server/src/api/_lib/referral.ts`, `apps/server/src/api/platform/referral.ts`,
`apps/dhcb/src/components/ReferralSection.tsx`: chỉ đếm bạn mời thành công (email xác minh + bài server chấm); mỗi
người được mời một lần, mỗi thiết bị một lượt; mã 6 ký tự `randomInt`; sổ HMAC
`packages/core-billing/erasedBenefitLedger.ts` chặn tính lại; người mời xoá tài khoản ⇒ `referrals.referrer_id`
null.

## 4. Chuỗi ngày

`/nhiem-vu` chuyển sang `/tien-do`. Chỉ mảng `streak_freeze_dates`; **CHƯA CÓ** rương/vé. Ăn mừng chỉ sau kết quả
thật, không toast trùng (skill `ui-ux` mục 10.A.6).

## 5. Chia sẻ

**CHƯA CÓ** ảnh thẻ chia sẻ (Story Canvas, QR). Muốn làm cần đặc tả + Tầng 8b (ảnh 1440/390).
