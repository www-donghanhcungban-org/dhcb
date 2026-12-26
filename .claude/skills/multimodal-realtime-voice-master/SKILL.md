---
name: multimodal-realtime-voice-master
description: 'Kỹ năng Nghiệp vụ Âm thanh & Đàm thoại Thời gian thực (Gemini Live qua WebSocket, STT/TTS, ngắt lời, khẩu hình viseme cho avatar, lab phát âm, Echo Shadowing). Kích hoạt khi xử lý luồng âm thanh hai chiều, ghi âm/nhận dạng giọng nói, đọc to TTS, khẩu hình avatar, luyện phát âm hoặc nói đuổi.'
---

# MULTIMODAL REALTIME VOICE & ACOUSTIC

Skill lệch mã thì **mã thắng**. **KHÔNG có:** WebRTC song công, `audioDspWorker.ts`/`useAudioDsp.ts`, chấm GOP âm
học. Cấm hiển thị điểm không đo được như điểm thật.

## 1. STT / TTS

- STT: Whisper qua Groq/OpenAI (`/api/stt`, theo key có sẵn).
- TTS: Google Cloud (`/api/tts`); cache AES-256-GCM trên R2 (`packages/core-ai/fileStorage.ts`); Web Speech là
  đường lùi.
- Cache TTS **không tự xoá**; chỉ orphan qua `npm run seed:all -- --verify --clean-orphans --yes`.
- Hội thoại giọng ngôn ngữ đích, sửa lỗi bằng giọng mẹ đẻ (hai giọng TTS).

## 2. Gemini Live (WebSocket)

- Trình duyệt ⇄ `packages/core-ai/wsGeminiLiveHandler.ts`, `apps/server/src/api/platform/gemini-live.ts` ⇄
  `packages/core-ai/geminiLiveService.ts`; cấp phép/đếm lượt `packages/core-ai/geminiLiveAdmission.ts`
  (`reserveGeminiLiveUsage`); smoke `scripts/smoke-gemini-live.ts`.
- **ĐANG KHOÁ:** điều kiện mở ở `apps/server/src/closedLiveVoice.ts`.
- **CHƯA test với API key thật** (`PROGRESS.md`), đừng quảng bá là ổn định.
- **CHƯA CÓ** đo độ trễ khứ hồi/ngắt lời; "≤ 250 ms / ≤ 50 ms" là mục tiêu chưa đo (đo rồi mới cam kết).
- Người dùng luôn ngắt được giọng AI; trạng thái hiểu được khi tắt motion (skill `ui-ux` mục 11.E).

## 3. Avatar & viseme

`apps/dhcb/src/components/Companion3D/CyberTutorAvatar3D.tsx` là **Canvas 2D** (không WebGL), dõi mắt + chớp mắt.
`packages/core-ai/visemeMorphingService.ts`: 15 viseme Oculus (`sil`, `PP`, `FF`, `TH`, `DD`, `kk`, `CH`, `SS`,
`nn`, `RR`, `aa`, `E`, `ih`, `oh`, `ou`). WebGL là quyết định riêng.

## 4. Phân tích âm học — CHƯA CÓ đo âm thanh

- Không có worker DSP (F0, formant); phân tích chạy main thread, không đo từ âm thanh.
- "GOP Lab" → **"Gợi ý luyện âm"** (`PronunciationHintsCard.tsx`, `packages/core-ai/pronunciationHints.ts`): âm
  người Việt hay nhầm + mẹo lưỡi, không số. `/api/acoustic-phonetics` 501.
- "Pitch Alignment" đã gỡ (điểm random): `ArticulatoryPhoneticsVisualizer` chỉ còn khẩu hình + mẹo; POST
  `/api/articulatory-phonetics` 501 `PITCH_ANALYSIS_UNAVAILABLE`.
- Chấm thật cần ghi âm + forced alignment/CTC, F0 — việc lớn, cần đặc tả.

## 5. Echo Shadowing

`packages/core-ai/echoShadowingService.ts`, `apps/server/src/api/subjects/english/echo-shadowing.ts`,
`apps/dhcb/src/components/CompanionVoice/EchoShadowingCard.tsx`. 3 pha: nghe chủ động → nói đuổi trễ ngắn → nói độc
lập rồi so mẫu. Giọng mẫu bằng TTS, **không ghi âm, không chấm**; POST `/api/echo-shadowing` 501. Không thêm
điểm/band khi chưa đo từ bản ghi thật.
