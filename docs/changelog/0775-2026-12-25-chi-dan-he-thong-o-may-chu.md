# 0775 · Máy chủ giữ chỉ dẫn hệ thống của gia sư AI

Ngày 25/12/2026 · chồng lên 0774

Trước đây ứng dụng trên máy người học tự dựng chỉ dẫn cho AI rồi gửi nguyên văn lên `/api/agent`. Từ đợt này
ứng dụng chỉ gửi **mã chế độ và vài tham số**; máy chủ kiểm tham số, dựng chỉ dẫn, chọn model, khuôn JSON, trần
token và cột đếm lượt. Đúng nguyên tắc CLAUDE.md §4 mục 2: logic nhạy cảm nằm ở máy chủ.

## Đã làm

- **Hợp đồng mới** `packages/core-contracts/tutorPrompt.ts`: body là `{ prompt, messages }`, `prompt` là một trong tám
  chế độ `chat` · `speaking` · `chat_eval` · `speaking_eval` · `writing_eval` · `interview_feedback` ·
  `challenge_feedback` · `path_check`. Khoá thừa hoặc giá trị lạ → 400, không trừ lượt.
- **Một nơi dựng chỉ dẫn** `apps/server/src/api/_lib/agentPrompts.ts`. Các trường `system`, `mode`, `task`,
  `output_schema`, `max_tokens`, `model` trong body không còn hiệu lực.
- **Chuyển cả 13 nơi gọi**, không còn nơi nào gửi `system`. `callClaude(messages, prompt, options?)`.
- **Chữ tự do đi như dữ liệu, không nằm trong chỉ dẫn:**
  - bản ghi thử thách 1 phút là tin nhắn của người học (trần 5.000 ký tự);
  - từ mục tiêu lấy từ địa chỉ trang nằm trong thẻ `<tu_muc_tieu>` ở tin đầu; máy chủ chỉ giữ mục giống từ
    vựng (chữ, số, khoảng trắng, gạch nối, nháy đơn, dấu chấm; tối đa 40 ký tự, 20 mục). Toàn bộ 12.354 mục từ
    trong dữ liệu của ứng dụng dài không quá 30 ký tự và chỉ dùng các ký tự này;
  - tên chặng và chủ đề của bài kiểm hiểu được máy chủ tra theo mã chặng.
- **Dời tệp:** prompt môn Anh sang `packages/subject-english/tutorPrompts.ts` và `challengePrompt.ts`, chủ đề thử
  thách sang `packages/subject-english/challengeTopics.ts`, prompt kiểm hiểu sang
  `packages/subject-programming/pathCheckPrompt.ts`. Handler dùng chung vẫn ở `packages/core-ai/ai.ts`, nhận nơi
  giữ chỉ dẫn qua tham số vì gói lõi không phụ thuộc gói môn học.
- Lớp an toàn 0774 đơn giản hơn: chữ người học luôn nằm trong `messages`, không phải tách từ chỉ dẫn nữa.

## Câu chữ prompt

Chụp băm mọi chỉ dẫn hữu hạn từ mã **trước** khi dời: 708 tổ hợp của bảy chế độ, bản máy chủ dựng **giống từng
ký tự**. Chỉ hai đoạn đổi, vì chữ tự do rời khỏi chỉ dẫn: dòng "Từ mục tiêu" và đoạn giới thiệu bản ghi thử
thách. Phần còn lại của hai prompt đó cũng được test giữ nguyên.

## Ứng dụng cũ còn mở

Tab đang mở và bản đã cài vẫn gửi `system` cho tới khi tải lại. Hai phương án:

1. Bỏ qua `system`, dùng chỉ dẫn chung: đơn giản, nhưng luyện nói và mọi màn chấm điểm hỏng vì thiếu khuôn JSON.
2. **Chọn:** dùng `system` chỉ để **nhận ra** chế độ. Máy chủ so nó với tập chỉ dẫn đã biết; khớp thì dựng lại chỉ
   dẫn của chính máy chủ và tách chữ tự do ra thành dữ liệu; không khớp thì 400 kèm lời mời tải lại trang, không
   trừ lượt. Chữ trong `system` không bao giờ được chuyển tới AI.

Bộ đếm `agent_prompt_legacy`, `agent_prompt_unknown_legacy`, `agent_prompt_invalid` chỉ ghi số lần. Khi
`agent_prompt_legacy` về 0 trong 30 ngày thì xoá `agentLegacyPrompts.ts` (đã ghi `DEBT`).

## Còn treo

- **Chưa chạy `eval:tutor`** (cần khoá trả phí). Hai đoạn prompt ở trên có đổi chữ; bộ eval hiện tại không có ca nào
  dùng từ mục tiêu hay thử thách, nên cần nghe thử hai luồng này bằng AI thật.
- Sửa câu chữ prompt về sau làm ứng dụng cũ đang mở phải tải lại trang; lượt bị từ chối đó không tới lớp an toàn.
- Lịch sử hội thoại vẫn do ứng dụng giữ và gửi lại mỗi lượt; chuyển phiên về máy chủ là việc riêng.
- Có sẵn từ trước, chưa sửa: Luyện viết cho nhập 10.000 ký tự nhưng AI chỉ nhận 2.000 ký tự đầu của tin (gồm cả
  đề). `pronunciationScoringPrompt` không có nơi gọi.
- Đợt này chỉ làm `/api/agent`; các điểm gọi AI khác rà riêng.

## Đường lùi

Hoàn tác PR; không đổi dữ liệu. Ứng dụng đã tải bản mới mà máy chủ lùi về bản cũ thì gửi `prompt` không kèm
`system`: chat vẫn trả lời nhưng thiếu vai gia sư, màn chấm báo lỗi định dạng, cho tới khi tải lại trang.

## Kiểm chứng

- `agentPrompts.test.ts` (so với bản chụp, lọc chữ tự do, ứng dụng cũ), `agent.test.ts` (nối các lớp thật, hai yêu
  cầu đồng thời, nhật ký không chứa nội dung), `ai.test.ts`, `ai.safety.test.ts`.
- 8 lỗi cố ý (cho `system` đi qua, bỏ lọc từ, bỏ kiểm khuôn…) đều làm test đỏ.
