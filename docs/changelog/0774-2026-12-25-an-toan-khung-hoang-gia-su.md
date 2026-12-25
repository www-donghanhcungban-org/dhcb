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
  - thử thách 1 phút: bản ghi lời nói nằm trong prompt nên được tách ra (từ 0775 đã là tin nhắn);
  - lời gia sư và thoại mẫu không bị kiểm;
  - mọi nhà cung cấp AI chỉ nhận đúng các tin chữ mà lớp này đã đọc.
- **Mức nguy cấp:** không gọi AI sinh lời, trả câu cố định, hoàn lượt. Lượt chấm bài trả mã 422 kèm câu đó,
  không dựng điểm giả.
- **Mức có dấu hiệu:** lượt trò chuyện vẫn do AI trả lời, thêm lời dặn an toàn ở cuối prompt. Lượt chấm vẫn
  chấm bình thường. Cả hai kèm trường `safety`, kể cả khi mọi nhà cung cấp AI đều hỏng. Lượt vẫn tính.
- **Giao diện:** Chat, Luyện nói và phần giải thích lại sau bài kiểm hiện thẻ ngay dưới lời đáp. Các màn còn
  lại hiện thẻ ở một hộp chung (`SafetyNoticeHost`); người học đổi màn, đổi phiên hay thu gọn bài kiểm trong lúc
  chờ thì thẻ cũng vào hộp đó. Lượt có thẻ không vào Sổ lỗi cá nhân (chat, nói, viết) và không tự đọc to.
- **Không gì được che thẻ:**
  - Thử thách 1 phút ở lượt có thẻ không mở màn ăn mừng, không âm thanh, không rung, không huy hiệu; bài vẫn lưu.
    Luyện viết cũng không báo huy hiệu ở lượt đó. Huy hiệu không mất, lần kiểm kế tiếp sẽ báo.
  - Hộp chung mở bằng `showModal()` nên nằm trên mọi lớp phủ, kể cả hộp trợ giúp "Bạn Đồng Hành" đang mở trong bài:
    số bấm được ngay, Escape chỉ đóng thẻ, tiêu điểm về đúng chỗ cũ. Thẻ của Chat, Luyện nói hay bài kiểm về đúng lúc
    một hộp thoại đang che trang thì hiện thêm ở hộp chung.
  - Còn thẻ trên trang thì thông báo nổi nằm **gọn trong dải đầu trang**, chừa nút Back, thay vì đè lên nội dung
    (`useCompactToasts` trong `packages/core-ui/ToastProvider.tsx`, thẻ tự gọi). Thông báo không bao giờ bị ẩn nên không
    cần đo chồng lấn; màn mới không phải tự nhớ.
- **Lượt nào hỏng cũng thấy báo lỗi của đúng lượt đó**, kể cả khi thẻ cũ còn trên màn:
  - dải đầu trang chỉ giữ một thông báo, ưu tiên lỗi mới nhất. Lỗi bị thay thì bỏ hẳn, không bật lại muộn;
  - Chat và Luyện nói: AI hỏng ở câu có dấu hiệu thì thẻ ở lại ngay dưới câu đó, không trôi theo câu gõ tiếp;
  - bài kiểm chặng và trợ giúp trong bài: báo lỗi đứng ngay trên thẻ, cùng được cuộn tới;
  - thẻ hiện ở hộp chung thì đóng hộp là thấy ngay báo lỗi trong trang;
  - Luyện nói và màn giọng nói: lỗi micro, lỗi nhận diện cũng báo nổi khi có thẻ. Bong bóng của Bạn Đồng Hành ghi đúng lý
    do (ví dụ hết lượt) thay cho câu chung.
- **Hết lượt vẫn có số hỗ trợ.** Yêu cầu bị từ chối trước khi gọi AI (hết lượt, AI tạm dừng, máy chủ thiếu khoá; riêng
  `/api/companion` gồm cả lỗi máy chủ) đi qua tầng từ khoá: không gọi mô hình, không trừ lượt. Có dấu hiệu thì phản hồi lỗi
  kèm thẻ, và giao diện hiện cả thẻ lẫn báo hết lượt. Ứng dụng không còn tự chặn theo bộ đếm ở máy của gói trả phí khi
  gửi câu hay nộp bài, vì chặn ở máy thì câu đó không tới được máy chủ. Giới hạn tần suất theo IP, yêu cầu chưa đăng nhập và
  yêu cầu sai khuôn giữ nguyên.
- **Thử lại không làm mất thẻ:** Chat gửi lại đúng tin cũ nên thẻ ở nguyên trong lúc chờ, cả khi lần sau mất mạng,
  hết lượt hay thành công mà không kèm thẻ. Trợ giúp trong bài cũng vậy. Trước đây bấm gửi lại là thẻ biến mất.
- **Đàm thoại giọng nói của Bạn Đồng Hành có thẻ** dưới khung lời thoại, tự cuộn tới. Thẻ ở lại qua các lượt sau, vì màn
  này chỉ hiện lượt mới nhất và trong cuộc gọi tiếng ồn cũng thành một lượt.
- **Thấy ngay số đầu tiên:** lượt có thẻ thì Chat, Luyện nói, phần giải thích lại sau bài kiểm và trợ giúp trong bài
  học cuộn tới đầu thẻ thay vì xuống cuối; ô nhập nhận tiêu điểm muộn cũng không kéo khỏi thẻ. Khung tin của Bạn
  Đồng Hành dừng ở đầu thẻ, khung quá thấp thì dừng ở số đầu tiên. Máy bật giảm chuyển động thì nhảy thẳng.
- **Chat không nhận câu mới khi đang chấm cả phiên**, vì bảng điểm sẽ thay chỗ khung chat và thẻ của câu đó. Mở hội
  thoại mới thì gõ được ngay, điểm của phiên cũ không chen vào.
- **Phỏng vấn ngược** hiện nguyên văn lời máy chủ (câu cố định ở mức nguy cấp, báo hết lượt), thay cho câu báo lỗi
  chung.
- **Hộp thoại chồng nhau đóng không theo thứ tự** (đổi trang lúc thẻ đang mở trên hộp khác) không còn làm trang mới kẹt
  không cuộn được: `useDialogBehavior` đếm số hộp đang mở.
- **Bộ phân loại đọc trọn lượt hiện tại** (tối đa 12.000 ký tự, trước là 1.500), vì bài viết dài hơn mức cũ.
  Bạn Đồng Hành cũng hưởng thay đổi này với tin từ 1.500 tới 2.000 ký tự.
- **Trần đồng thời** `AI_CONCURRENCY_ANTHROPIC` (mặc định tắt) tính cả lời gọi bộ phân loại ở `/api/agent`.

## Báo nhầm

Tầng từ khoá thắng kể cả khi bộ phân loại kết luận không có gì, để không bỏ sót. Đo trên 50 câu bài học tự
viết (văn, lịch sử, y học, ngoại ngữ, đời thường) và 3 câu thoại có sẵn trong bài 8, 52, 219: **21/53 câu bị
báo nhầm**, ví dụ "Quân Thanh bị đánh tan",
"My brother always beats me at chess". Bộ mẫu cố ý chọn nhiều câu nhắc cái chết và bạo lực nên con số này
không phải tỉ lệ ngoài thực tế. Bảng đầy đủ ở `packages/core-ai/agentSafety.test.ts`; đổi từ khoá là thấy
ngay câu nào đổi kết quả. Đợt này giữ nguyên ngưỡng.

Khi chấm bài, báo nhầm mức có dấu hiệu chỉ làm hiện thêm thẻ; báo nhầm mức nguy cấp (chỉ bộ phân loại kết luận
được mức này) thì bài đó không được chấm, lượt được hoàn. Báo nhầm khi trò chuyện làm lượt đó ngừng bài học. Câu cũ đã
qua kiểm không giữ cả phiên ở mức cảnh báo.

## Còn treo

- **Chưa đo với AI thật** (cần khoá trả phí): `npm run eval:companion` cho bộ phân loại, và chất lượng lời đáp
  của gia sư khi có lời dặn an toàn.
- Mỗi lượt có chữ người học thêm một lần gọi mô hình nhanh, chờ tối đa 8 giây. Khi AI chính treo, thời gian còn lại
  cho nhà cung cấp dự phòng trong hạn 60 giây của Nginx ngắn đi chừng ấy. Hạn chờ lượt chấm giữ nguyên.
- Bạn Đồng Hành không lưu lượt nguy cấp. Chat và Luyện nói vẫn lưu phiên vào lịch sử như trước.
- Câu cố định và thẻ chỉ có tiếng Việt; người học tiếng Việt bằng giao diện tiếng Anh cũng thấy bản này.
- Lượt bị từ chối vì hết lượt chỉ có tầng từ khoá: câu nói vòng không được nhận ra, và không có mức nguy cấp.
- Gói trả phí hết lượt thì mỗi lần gửi tốn thêm một yêu cầu tới máy chủ (không gọi AI), như gói miễn phí từ trước.
- Hết lượt nhận diện giọng nói thì không có chữ nào để đọc, nên không có thẻ.
- Bản ứng dụng cũ còn trong bộ nhớ đệm không hiện thẻ cho tới khi tải lại; mức nguy cấp vẫn hiện câu cố định
  có số gọi, trừ màn phỏng vấn ngược.
- Chưa có lớp này: tranh biện, bảng kế hoạch, góp ý mã, trợ giúp theo màn hình, thoại trực tiếp.

## Đường lùi

Hoàn tác PR. Không có thay đổi dữ liệu.

## Kiểm chứng

- `ai.safety.test.ts` viết với lớp thật, chỉ giả mạng: 16/20 ca đỏ trên `ai.ts` cũ, 20/20 xanh trên bản mới.
  Gồm hai lượt đồng thời, nhật ký không chứa chữ người học, mọi AI đều hỏng.
- `e2e/safety-notice.spec.ts` dùng đúng câu cố định ở 360x640 và 390x844, kiểm điểm chạm của từng số ở mọi màn có
  thẻ, và kiểm báo lỗi **thật sự thấy được** (trong màn, không mờ, không bị đè): hai lượt liền đều hỏng, hết lượt ở chín
  màn, lỗi micro khi thẻ còn trên màn, gửi lại rồi mất mạng. 13 ca đỏ trên bản trước; nay 68/68 xanh. Phần điện thoại
  chạy thêm ở 768x1024 và 1280x720 cũng xanh.
- `safetyNotice.mounted.test.tsx` mount thật Chat, Luyện nói, Luyện viết, Thử thách, bài kiểm chặng và Phỏng vấn
  ngược, gồm cả ca rời màn trong lúc chờ; `challengeSafety.contract.test.ts` giữ khuôn
  prompt thử thách khớp với máy chủ.
