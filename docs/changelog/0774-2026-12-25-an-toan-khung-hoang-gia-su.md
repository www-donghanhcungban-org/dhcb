# 0774 · Gia sư tiếng Anh dùng chung lớp nhận biết khủng hoảng

Ngày 25/12/2026 · đặc tả: mục ⑦ của `docs/specs/2026-10-11-ban-dong-hanh-gd1-stream-an-toan.md`

Trước đây chỉ Bạn Đồng Hành (`/api/companion`) nhận ra câu nói về tự hại hoặc bị bạo hành. Người học, trong
đó có trẻ em, cũng tâm sự khi chat, luyện nói, viết bài hay làm thử thách. Từ đợt này chữ người học gửi tới
`/api/agent` đi qua cùng lớp đó, ở máy chủ, trước khi gọi AI.

## Đã làm

- **Một nhà cho lớp nhận biết.** `safetyGuard.ts` và `vietnameseText.ts` dời sang `packages/core-ai`; câu cố
  định và lời dặn dời nguyên văn sang `packages/core-ai/safetyReply.ts`. `packages/core-personal` xuất lại nên
  Bạn Đồng Hành không đổi cách gọi. Từ khoá, prompt phân loại, câu chữ hỗ trợ và số điện thoại không đổi.
- **`packages/core-ai/agentSafety.ts`** chọn đúng phần chữ của người học ở từng chế độ:
  - trò chuyện: câu chưa được trả lời là lượt cần kết luận, tối đa ba câu trước làm bối cảnh;
  - chấm bài: mọi câu của người học, vì bài đóng vai chỉ tới máy chủ ở lượt chấm;
  - thử thách 1 phút: bản ghi lời nói nằm trong prompt nên được tách ra;
  - lời gia sư và thoại mẫu không bị kiểm.
- **Mức nguy cấp:** không gọi AI sinh lời, trả câu cố định, hoàn lượt. Lượt chấm bài trả mã 422 kèm câu đó,
  không dựng điểm giả.
- **Mức có dấu hiệu:** lượt trò chuyện vẫn do AI trả lời, thêm lời dặn an toàn ở cuối prompt. Lượt chấm vẫn
  chấm bình thường. Cả hai kèm trường `safety`, kể cả khi mọi nhà cung cấp AI đều hỏng. Lượt vẫn tính.
- **Giao diện:** Chat, Luyện nói và phần giải thích lại sau bài kiểm hiện thẻ ngay dưới lời đáp. Các màn còn
  lại hiện thẻ ở một hộp chung (`SafetyNoticeHost`). Lượt có thẻ không vào Sổ lỗi cá nhân và không tự đọc to.
- **Bộ phân loại đọc trọn lượt hiện tại** (tối đa 12.000 ký tự, trước là 1.500), vì bài viết dài hơn mức cũ.
  Bạn Đồng Hành cũng hưởng thay đổi này với tin từ 1.500 tới 2.000 ký tự.

## Báo nhầm

Tầng từ khoá thắng kể cả khi bộ phân loại kết luận không có gì, để không bỏ sót. Đo trên 50 câu bài học tự
viết (văn, lịch sử, y học, ngoại ngữ, đời thường): **18 câu bị báo nhầm**, ví dụ "Quân Thanh bị đánh tan",
"My brother always beats me at chess". Bộ mẫu cố ý chọn nhiều câu nhắc cái chết và bạo lực nên con số này
không phải tỉ lệ ngoài thực tế. Bảng đầy đủ ở `packages/core-ai/agentSafety.test.ts`; đổi từ khoá là thấy
ngay câu nào đổi kết quả. Đợt này giữ nguyên ngưỡng.

Báo nhầm khi chấm bài chỉ làm hiện thêm thẻ. Báo nhầm khi trò chuyện làm lượt đó ngừng bài học. Câu cũ đã
qua kiểm không giữ cả phiên ở mức cảnh báo.

## Còn treo

- **Chưa đo với AI thật** (cần khoá trả phí): `npm run eval:companion` cho bộ phân loại, và chất lượng lời đáp
  của gia sư khi có lời dặn an toàn.
- Mỗi lượt có chữ người học thêm một lần gọi mô hình nhanh, chờ tối đa 8 giây.
- Bạn Đồng Hành không lưu lượt nguy cấp. Chat và Luyện nói vẫn lưu phiên vào lịch sử như trước.
- Câu cố định và thẻ chỉ có tiếng Việt; người học tiếng Việt bằng giao diện tiếng Anh cũng thấy bản này.
- Hết lượt trong ngày thì yêu cầu bị từ chối trước khi tới lớp này, giống Bạn Đồng Hành.
- Bản ứng dụng cũ còn trong bộ nhớ đệm không hiện thẻ cho tới khi tải lại; mức nguy cấp vẫn hiện câu cố định
  có số gọi.
- Chưa có lớp này: tranh biện, bảng kế hoạch, góp ý mã, trợ giúp theo màn hình, thoại trực tiếp.

## Đường lùi

Hoàn tác PR. Không có thay đổi dữ liệu.

## Kiểm chứng

- `ai.safety.test.ts` viết với lớp thật, chỉ giả mạng: 13/17 ca đỏ trên `ai.ts` cũ, 17/17 xanh trên bản mới.
  Gồm hai lượt đồng thời, nhật ký không chứa chữ người học, mọi AI đều hỏng.
- `safetyNotice.mounted.test.tsx` mount Chat và Luyện nói thật; `challengeSafety.contract.test.ts` giữ khuôn
  prompt thử thách khớp với máy chủ.
