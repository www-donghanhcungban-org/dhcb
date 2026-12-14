# 0733 · Seed truyện Gemini TTS: mỗi truyện chỉ một model

Xoay nhiều model Gemini để dùng hạn mức miễn phí riêng của từng model làm một truyện bị đọc bằng hai model (kiểm DB
2026-12-14: ~15 truyện đã trộn giữa gemini-2.5, 3.8 và 3.1 — giọng khác nhau trong cùng một truyện). Chủ dự án chốt:
**mỗi truyện chỉ một model; trộn thì ghi đè theo model đầu tiên.**

## Đã làm

- `scripts/lib/storyModelManifest.ts` (hàm thuần, Zod, ghi nguyên tử): sổ truyện → model (+ danh sách câu cần ghi đè),
  `ownerOf`, `claimStory`, `needsRedo`, `markRedone`, `parseWindows`, `modelAt`, `inferFirstModelPlan`.
- `scripts/seed-stories-gemini-tts.ts`: model đang chạy nhận truyện ở câu đầu tiên tạo thành công; bỏ qua cả truyện
  thuộc model khác; ghi đè các câu trong `redo`; `--limit` cắt trước khi lọc.
- `scripts/seed-stories-adopt-models.ts`: gán chủ cho truyện đã seed dở theo model của câu cũ nhất (suy từ `created_at`
  theo các mốc khai báo); mặc định chỉ đọc, `--apply` mới ghi sổ. Không đụng audio/DB.
- `packages/core-ai/geminiTts.ts`: `GEMINI_TTS_MODEL` export; `GEMINI_TTS_TIMEOUT_MS` (5–120 s, mặc định 30 s) để đọc
  lại bằng model cũ chậm (~29 s/câu).
- Test: 9 ca `storyModelManifest.test.ts`; phá thử đảo thứ tự "câu cũ nhất" làm test đỏ.

## Việc tay sau khi deploy (trên 4x24)

1. Chạy `seed-stories-adopt-models.ts` chế độ chỉ-đọc, xem báo cáo, rồi `--apply`.
2. Cron chạy tuần tự từng model; mỗi model chỉ đụng truyện của mình hoặc truyện chưa ai nhận.

## Rủi ro / rollback

Chỉ đổi script seed (không chạm app/DB). Ghi đè câu đã có dùng lại đường upsert hiện có (cùng hash, cùng đường dẫn
R2). Lùi: xoá `.seed-story-models.json` và đưa wrapper về một model.
