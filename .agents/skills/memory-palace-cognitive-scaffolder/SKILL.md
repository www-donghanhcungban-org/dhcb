---
name: memory-palace-cognitive-scaffolder
description: 'Kỹ năng Nghiệp vụ Cung điện Trí nhớ (Method of Loci), ôn tập ngắt quãng FSRS, Nhật ký Phản tỉnh Socratic (bẫy tư duy) và bản tin chủ động. Kích hoạt khi làm việc với Cung điện trí nhớ, thẻ ôn tập/SRS, nhật ký phản tỉnh, bản tin sáng/tối hoặc thiết kế bài tập ghi nhớ dài hạn.'
---

# MEMORY PALACE & COGNITIVE SCAFFOLDER

Studio "Ghi nhớ" + ôn SRS. Skill lệch mã thì **mã thắng**. **KHÔNG tồn tại:** `cognitiveLoadRegulator.ts`,
`remConsolidationService.ts`.

## 1. Cung điện trí nhớ

`packages/core-ai/memoryPalaceService.ts` (`packages/core-contracts/memoryPalace.ts`),
`apps/dhcb/src/components/MemoryPalace/` (`MemoryPalaceCard`, `MemoryPalaceExplorerModal`). Khái niệm → liên tưởng
giác quan → gắn locus trong "phòng" chủ đề → ôn bằng cách đi qua các điểm.

- 5 chủ đề (`MemoryPalaceThemeSchema`): `knowledge_library`, `debate_sanctuary`, `philosophical_atrium`,
  `stem_laboratory`, `zen_garden`.
- Id bằng `randomUUID()` (không dùng thời gian, từng trùng).
- `retentionStrength` bắt đầu `INITIAL_RETENTION_STRENGTH = 0`, CHỈ đổi qua `verifyLocusRecall` (+15/−5, kẹp
  [0,100]), không random. UI "Chưa ôn" khi chưa có `lastRecalledAt`, chỉ hiện % sau lần ôn đầu.
- **CHƯA CÓ** 3D/isometric.

## 2. FSRS

`apps/dhcb/src/lib/srs.ts` dùng `ts-fsrs` (thay SM-2); lý do ở chú thích đầu file, đọc trước khi đổi tham số/kho
lưu. Chấm Quên/Khó/Nhớ/Dễ; ôn theo **ngày**, không có bước học lại vài phút. Từ vựng và ngữ pháp dùng chung.

**CHƯA CÓ:** hợp nhất REM, chỉ số tải nhận thức tự chỉnh độ khó, micro-break tự động (cần đặc tả + dữ liệu đo,
không tự dựng trọng số).

## 3. Nhật ký phản tỉnh — heuristic

`packages/core-personal/metacognitiveReflectionService.ts`, `apps/dhcb/src/components/MetacognitiveReflection/`.

- Bẫy tư duy nhận từ **từ khoá** ("chắc chắn", "dễ ợt" → tự tin thái quá; "sợ sai", "chưa sẵn sàng" → tê liệt
  phân tích; kẻ giả mạo; chi phí chìm). UI nói "**có thể** bạn đang…" + câu hỏi Socratic, không chẩn đoán.
- **KHÔNG con số nào chấm người viết** (MAI giả, Growth Mindset đã bỏ): chỉ bẫy, `triggerPhrases`, câu hỏi. Bản
  ghi cũ trong `platform.feature_state` còn số, server lọc qua `toPublicReflection`. Test `.strict()` +
  `findForbiddenLanguage` ở `packages/core-personal/metacognitiveReflectionService.test.ts` canh.
- Kết quả chẩn đoán không bao giờ là màn hình chính
  (`docs/research/luong-nguoi-moi-ho-so-nang-luc-an-2026-08-23.md`).
- Khoảnh khắc "Aha" trích câu dài của người học: giữ.

## 4. Bản tin chủ động

`apps/server/src/api/personal/proactive-briefing.ts` + `packages/core-personal/proactiveBriefingService.ts`:
`morning`/`evening` sinh khi được gọi, theo luật, **không AI**, không lịch tự chạy. Thêm AI thì đếm lượt
(`checkAndConsumeUsage`) và đọc ngữ cảnh qua `contextEngine` theo consent. Chỉ đếm việc thật: thẻ ôn đến hạn
(`english.learning_progress`, theo `userId`), việc đến hạn (`worklife.tasks`, theo `personId` ≠ `userId`); không số
gán cứng, lỗi CSDL ném (500), không khen khi chưa có bằng chứng, sáng/tối theo giờ VN.
