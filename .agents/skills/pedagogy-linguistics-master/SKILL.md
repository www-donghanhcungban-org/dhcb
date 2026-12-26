---
name: pedagogy-linguistics-master
description: 'Kỹ năng nghiệp vụ Sư phạm Song ngữ (Việt ⇄ Anh) và Ngôn ngữ học Ứng dụng (CEFR A1-C2, IELTS Speaking/Writing, phản hồi 3 nhịp, Socratic Scaffolding, phát âm IPA, Echo Shadowing, tranh biện Toulmin). Kích hoạt khi thiết kế hoặc xử lý logic dạy học, chấm điểm, sửa lỗi, lộ trình, xếp lớp, phát âm, từ vựng và hội thoại AI.'
---

# PEDAGOGY & APPLIED LINGUISTICS

Skill lệch mã thì **mã thắng**. Cấm hiển thị điểm ước đoán như số đo.

## 1. Sư phạm song ngữ

Hai chiều (`getDirection`/`setDirection`, `apps/dhcb/src/lib/storage.ts`): **A** người Việt học Anh (hội thoại giọng
Anh, sửa/giải thích/động viên giọng Việt); **B** người nước ngoài học Việt (hội thoại tiếng Việt, giải thích giọng
Anh). Giữ: sửa lỗi bằng **GIỌNG** mẹ đẻ. Tính năng mới phải nghĩ cả chiều B (nợ ở `PROGRESS.md`).

**Phản hồi 3 nhịp:** (1) công nhận trước; (2) sửa lỗi + giải thích nguyên nhân bằng tiếng mẹ đẻ + ví dụ đối chiếu;
(3) gợi cấu trúc cao hơn một bậc, kết bằng câu hỏi Socratic.

Prompt: `packages/subject-english/tutorPrompts.ts`; sửa thì xem golden (`apps/dhcb/src/prompts/golden.test.ts`) và
chạy `npm run eval:tutor`, dán bảng vào PR.

## 2. Xếp lớp & nắm vững

### A. Xếp lớp

`apps/dhcb/src/lib/placement.ts`: bậc thang thích ứng ≤ 3 vòng × 8 câu, bắt đầu A2; ≥ 75% lên (≥ 95% nhảy 2), ≤
40% xuống, giữa thì dừng; kết quả = cấp thấp nhất chưa vững; câu từ `buildExam` (`apps/dhcb/src/lib/cefrExam.ts`).

### A2. Hội thoại CEFR: "đã xem" ≠ "đã học"

Mở chỉ ghi đã xem (`markDialogueViewed`). Đã học = kiểm tra hiểu 3 câu tất định, không AI, đúng ≥ 2/3
(`packages/subject-english/dialogueComprehension.ts`, `apps/dhcb/src/components/DialogueComprehensionCheck.tsx`):
nghĩa một dòng · câu nói sau · ai nói; A đề Anh/hỏi Việt, B ngược lại.

- **Server chấm lại:** client gửi lựa chọn thô tới `POST /api/learning/evidence?action=cefr-dialogue`, server dựng
  đề từ `apps/dhcb/public/data/dialogues.json`, chỉ server ghi `learned|…` vào `cefr_dialogues`; `/api/progress`
  lọc bỏ `learned|…` client đẩy.
- **Seed server cấp:** đăng nhập thì `?action=cefr-dialogue-start` trả token HMAC
  (`packages/core-auth/attemptToken.ts`, khoá từ `USER_DATA_MASTER_KEY`) + đề bỏ đáp án; mỗi token chấm một lần,
  câu sai không trả đáp án.
- **Trần:** 5 lượt KHÔNG ĐẠT/24h mỗi (tài khoản, hội thoại) (`DIALOGUE_FAIL_CAP_PER_DAY`, khoá Redis băm, gộp A/B);
  hết thì 409 `ATTEMPT_CAP`, chỉ còn "Xem lại hội thoại". Khách làm tại máy, không lưu.
- Đặc tả: `docs/specs/2026-10-09-hoi-thoai-cefr-bang-chung-da-hoc.md`,
  `docs/specs/2026-10-09-hoi-thoai-cefr-server-cham-lai.md`,
  `docs/specs/2026-10-09-hoi-thoai-cefr-seed-server-cap.md`.

### B. CHƯA CÓ

IRT 3PL/EAP/Fisher (và số "12–15 câu, r > 0,92"), Bayesian Knowledge Tracing, đồ thị tiền đề
(`prerequisiteKnowledgeGraph.ts`), bài bắc cầu tự sinh. Cần đặc tả + dữ liệu hiệu chỉnh; đề xuất vào
`PROGRESS.md`.

## 3. Phát âm & nói

### A. Gợi ý luyện âm — heuristic theo chữ viết

`packages/core-ai/pronunciationHints.ts` (`PronunciationHintsCard.tsx`; `/api/acoustic-phonetics` 501): đoán từ
chữ câu mẫu ("th", "r", "sh", "x"…), không nghe giọng, không số. Không gọi là "Goodness of Pronunciation"/"đo
formant"/"chấm âm học", không dùng để xếp lớp/ghi tiến độ. Chấm thật cần forced alignment (đặc tả). Giá trị giữ:
ma trận lỗi L1 /θ/, /ð/, /æ/, /r/, /ʃ/, /ks/ cuối + mẹo lưỡi (`L1_PRONUNCIATION_PATTERNS`).

### B. Echo Shadowing

`apps/dhcb/src/components/CompanionVoice/EchoShadowingCard.tsx`: nghe (trọng âm, nhịp) → nói đuổi → nói độc lập,
so mẫu. TTS, không ghi âm, không chấm.

## 4. CEFR & IELTS

- **CEFR A1→C2:** nhãn bậc theo CEFR-J/Octanove khi có; không nguồn thì theo sàn tần suất
  (`UNSOURCED_LEVEL_FLOORS`, cổng `packages/subject-english/dictionaryLevels.test.ts`). Không tự gán theo cảm giác.
  Sửa từ điển theo `docs/claude-md-chi-tiet.md` §8.
- **IELTS Speaking:** Fluency & Coherence · Lexical Resource (collocation, idiom, paraphrase) · Grammatical Range &
  Accuracy (thì, hoà hợp, giới từ) · Pronunciation (âm đuôi, trọng âm, nối/nuốt âm, ngữ điệu). Band là **ước
  lượng** AI, UI phải nói rõ.

## 5. Toulmin & ngụy biện

Claim · Evidence · Warrant · Backing · Rebuttal. Ngụy biện trong `packages/core-ai/debateArenaService.ts` là
heuristic từ khoá (`LogicalFallacyType`, `packages/core-contracts/debateArena.ts`): trình bày "có thể là", không
phán quyết.
