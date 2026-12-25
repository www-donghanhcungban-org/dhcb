# 0781 · Các màn gọi AI còn lại dùng chung lớp nhận biết khủng hoảng

Ngày 25/12/2026 · nối tiếp `0774` · đặc tả: mục ⑦ của `docs/specs/2026-10-11-ban-dong-hanh-gd1-stream-an-toan.md`

Đợt `0774` phủ Bạn Đồng Hành và gia sư tiếng Anh. Đợt này phủ bảng kế hoạch, góp ý mã, tranh biện và trợ lý
nhìn màn hình, là những chỗ còn lại mà máy chủ đưa chữ người dùng gõ cho AI trả lời.

## Kiểm kê điểm gọi AI

| Điểm gọi                               | Chữ của người dùng                          | Giao diện đang dùng                                         | Lớp an toàn         |
| -------------------------------------- | ------------------------------------------- | ----------------------------------------------------------- | ------------------- |
| `/api/companion`                       | tin nhắn; hồ sơ và ký ức tự nhập (ngữ cảnh) | Bạn Đồng Hành                                               | chỉ tin nhắn        |
| `/api/agent`                           | tin nhắn, bài viết, bản ghi                 | Chat, Luyện nói, Luyện viết, Thử thách…                     | có từ `0774`        |
| `/api/action-canvas?action=synthesize` | câu mục tiêu                                | `/action-canvas`                                            | **đợt này**         |
| `/api/programming/feedback`            | mã, lỗi máy báo, nhãn ca                    | trang bài học Lập trình                                     | **đợt này**         |
| `/api/debate-arena`                    | lượt nói, chủ đề tự đặt                     | Bạn Đồng Hành → Thử thách                                   | **đợt này**         |
| `/api/ambient-vision`                  | `focusHint`, chữ trong ảnh                  | Bạn Đồng Hành, chỉ gửi ảnh, không gửi `focusHint`           | **chỉ `focusHint`** |
| `/api/gemini-live`, `/ws/gemini-live`  | giọng nói; không có chữ nào tới máy chủ     | không có giao diện nào gọi                                  | **chưa phủ được**   |
| Phản tỉnh ký ức Bạn Đồng Hành          | tin đã lưu, đã qua lớp này lúc gửi          | chạy nền, không trả lời người dùng                          | không cần thẻ       |
| STT, chấm phát âm, TTS, embedding      | âm thanh, câu mẫu, chữ cần đọc hoặc tra cứu | không sinh lời đáp; chữ STT được kiểm khi gửi `/api/agent`… | không áp            |

## Đã làm

- **Một chỗ nối chung:** `packages/core-ai/learnerSafety.ts`. `/api/agent` cũng chuyển sang dùng nó, hành vi không đổi.
- **Nguy cấp:** không gọi AI sinh lời, trả câu cố định kèm thẻ, hoàn lượt. Tranh biện trả 200 và không lưu lời người
  học ở lượt đó (như Bạn Đồng Hành); ba điểm còn lại trả 422 vì màn hiện nguyên văn lời báo ở đường lỗi, không dựng kết quả giả.
- **Sau lượt nguy cấp ở tranh biện:** phiên chỉ giữ câu cố định và loại tình huống. Mọi lượt sau của phiên đó, kể cả câu đáp
  ngắn "dạ có", đi theo lời dặn an toàn, kèm thẻ, không phản biện, không chấm. Câu cố định và lời người học còn trên màn.
  - Lượt thường của cùng phiên xong muộn hơn không xoá dấu này; lưu dấu hỏng thì thử lại một lần.
  - Câu sau không có dấu hiệu mới thì thẻ mang cờ `ongoing`: hộp hỗ trợ **không tự bật lại** che lời đáp, thay bằng nút
    "Xem số gọi hỗ trợ" luôn nằm trên ô nhập từ lúc thẻ hiện lần đầu. Câu có dấu hiệu mới thì hộp vẫn bật, kể cả khi hết
    lượt hay máy chủ lỗi. Chưa thấy thẻ lần nào (phản hồi của lượt nguy cấp rớt mạng) thì hộp cũng bật.
- **Có dấu hiệu:** vẫn trả lời, kèm thẻ, tính lượt.
  - Tranh biện: đối thủ theo lời dặn an toàn thay vì phản biện, người điều phối không hỏi thêm; lượt đó không bị soi ngụy
    biện, không hiện điểm và không vào bảng điểm. AI hỏng thì báo lỗi kèm thẻ, **không** đưa câu phản biện mẫu.
  - Bảng kế hoạch: prompt thêm lời dặn không đề xuất bước nào có thể gây hại. Mục tiêu thường thì prompt giữ nguyên.
  - Góp ý mã: góp ý như thường, giống lượt chấm bài.
- **Bị từ chối hay hỏng giữa chừng:** hết lượt, đang có yêu cầu khác, quá nhanh theo người dùng, chưa đạt bài, AI hỏng, lỗi
  máy chủ đều kèm thẻ khi có dấu hiệu. Giới hạn theo IP, 401 và sai khuôn không đổi.
- **Chữ người dùng ra khỏi chỉ dẫn hệ thống** ở tranh biện và trợ lý nhìn màn hình: đi trong tin nhắn, bọc thẻ dữ liệu có
  mã ngẫu nhiên, có trần độ dài. Cách bọc của Bạn Đồng Hành dời sang `packages/core-ai/dataTags.ts` để dùng chung;
  prompt của Bạn Đồng Hành không đổi một chữ (snapshot cũ còn xanh).
- **Chủ đề tranh biện tự đặt** (giao diện chưa mở, chỉ gọi API được) tới AI ở mọi lượt nên được kiểm cùng mỗi lượt nói; lúc tạo
  phiên chưa gọi AI, chỉ chạy tầng từ khoá. Chủ đề đặt sẵn nằm ở `packages/core-contracts/debateTopics.ts` và không cần kiểm.
- **Tạo phiên tranh biện kiểm khuôn cấu hình** (chủ đề tối đa 300 ký tự, trình độ và phe trong danh sách). Lượt nói lưu và
  gửi AI tối đa 2.000 ký tự; lớp an toàn vẫn đọc trọn.
- **Thẻ gắn với phiên đăng nhập lúc gửi**, như `0779`: đăng xuất trong lúc chờ thì thẻ không hiện cho người sau.
- **Giao diện:** thẻ hiện ở hộp chung có sẵn, nằm trên hộp thoại đang mở; Escape chỉ đóng thẻ. Tranh biện nay **báo lỗi**
  khi lượt hỏng (trước đây im lặng và mất câu vừa gõ) và trả câu đó về ô nhập. Nút
  "Tổng kết" chỉ hiện khi đã có lượt tranh biện thật (không phải lượt tâm sự) và không còn tràn mép ở màn 360.

## Giới hạn

- **Thoại trực tiếp chưa được phủ.** Âm thanh đi thẳng tới nhà cung cấp, máy chủ không có chữ để kiểm. Hiện không màn nào
  gọi kênh này. Có test canh: chữ client gửi vào kênh không tới nhà cung cấp.
- **Chữ trong ảnh màn hình không được kiểm** (tin nhắn, bài viết đang mở trên màn).
- Tầng từ khoá báo nhầm "bị đánh dấu" như bảng ở `0774`. Quét 323 tệp bài lập trình: mã mẫu và mã khởi đầu không dòng nào bị
  báo nhầm; hai nhãn ca kiểm thử bị (một ở `p6-u115-l2`; một ở `p6u24.ts` vì cụm "bị đánh thức") nên nhãn có sẵn của bài không đưa vào lớp này.
- Tranh biện hay bàn chuyện xã hội nên dễ báo nhầm hơn ("abused"): lượt đó đối thủ ngừng phản biện. Báo
  nhầm ở mức nguy cấp thì cả phiên ngừng phản biện; đóng rồi mở lại sàn đấu là có phiên mới.
- **Hồ sơ cá nhân và ký ức tự nhập** đi vào ngữ cảnh của Bạn Đồng Hành (bọc thẻ dữ liệu) mà không qua lớp này. Có từ trước;
  có quét hay không là việc chủ dự án quyết riêng.
- **Dấu nguy cấp vẫn có thể mất** khi cả hai lần lưu đều hỏng, hoặc khi hai lượt cùng phiên đọc rồi ghi sổ chồng nhau trong
  vài mili giây. Khi đó lượt kế chỉ được bảo vệ nếu chính nó có dấu hiệu.
- Bộ phân loại hỏng ở một lượt sau lượt nguy cấp mà tầng từ khoá không thấy gì thì tính là không có dấu hiệu mới: hộp không
  tự bật, còn nút.
- Mỗi yêu cầu có chữ thêm một lần gọi mô hình nhanh, chờ tối đa 8 giây.
- **Chưa đo với AI thật** (cần khoá trả phí): `eval:action-canvas`, chất lượng tranh biện và trợ lý nhìn màn hình sau khi
  đổi chỗ đặt chữ người dùng.

## Đường lùi

Hoàn tác PR. Không có migration; trường `isSupport`, `supportCategory` trong phiên tranh biện đã lưu bị bản cũ bỏ qua.

## Kiểm chứng

- Test viết trước, chạy trên mã cũ: 42/47 ca đỏ; nay xanh hết. Lớp an toàn là lớp thật, chỉ giả phần mạng.
- Sửa sau lượt rà độc lập: 12 ca mới hoặc siết lại đỏ trước khi sửa, nay xanh.
- Sửa sau lượt rà thứ hai: 6 ca máy chủ đỏ trước khi sửa. Phá lại từng chỗ (dấu phiên thắng kết luận mới, lưu dấu xoá phiên
  khác, mất thẻ khi lỗi sớm, lượt thường mất điểm, bỏ chèn lại, bỏ thử lại, bỏ gắn phiên): phép nào cũng có ca đỏ.
- `e2e/safety-notice-other-ai.spec.ts`: ba màn ở 360x640 và 390x844, kiểm điểm chạm từng số, báo lỗi thấy được sau khi đóng
  thẻ, nút mở lại số hỗ trợ không bị che và đủ 44px, độ tương phản của báo lỗi và của nút đó ở ba theme.
