# 0781 · Các màn gọi AI còn lại dùng chung lớp nhận biết khủng hoảng

Ngày 25/12/2026 · nối tiếp `0774` · đặc tả: mục ⑦ của `docs/specs/2026-10-11-ban-dong-hanh-gd1-stream-an-toan.md`

Đợt `0774` phủ Bạn Đồng Hành và gia sư tiếng Anh. Đợt này phủ bảng kế hoạch, góp ý mã, tranh biện và trợ lý
nhìn màn hình, là những chỗ còn lại mà máy chủ đưa chữ người dùng gõ cho AI trả lời.

## Kiểm kê điểm gọi AI

| Điểm gọi                               | Chữ của người dùng                          | Giao diện đang dùng                                         | Lớp an toàn         |
| -------------------------------------- | ------------------------------------------- | ----------------------------------------------------------- | ------------------- |
| `/api/companion`                       | tin nhắn                                    | Bạn Đồng Hành                                               | có từ trước         |
| `/api/agent`                           | tin nhắn, bài viết, bản ghi                 | Chat, Luyện nói, Luyện viết, Thử thách…                     | có từ `0774`        |
| `/api/action-canvas?action=synthesize` | câu mục tiêu                                | `/action-canvas`                                            | **đợt này**         |
| `/api/programming/feedback`            | mã, lỗi máy báo, nhãn ca                    | trang bài học Lập trình                                     | **đợt này**         |
| `/api/debate-arena`                    | lượt nói, chủ đề                            | Bạn Đồng Hành → Thử thách                                   | **đợt này**         |
| `/api/ambient-vision`                  | `focusHint`, chữ trong ảnh                  | Bạn Đồng Hành, chỉ gửi ảnh, không gửi `focusHint`           | **chỉ `focusHint`** |
| `/api/gemini-live`, `/ws/gemini-live`  | giọng nói; không có chữ nào tới máy chủ     | không có giao diện nào gọi                                  | **chưa phủ được**   |
| Phản tỉnh ký ức Bạn Đồng Hành          | tin đã lưu, đã qua lớp này lúc gửi          | chạy nền, không trả lời người dùng                          | không cần thẻ       |
| STT, chấm phát âm, TTS, embedding      | âm thanh, câu mẫu, chữ cần đọc hoặc tra cứu | không sinh lời đáp; chữ STT được kiểm khi gửi `/api/agent`… | không áp            |

## Đã làm

- **Một chỗ nối chung:** `packages/core-ai/learnerSafety.ts`. `/api/agent` cũng chuyển sang dùng nó, hành vi không đổi.
- **Nguy cấp:** không gọi AI sinh lời, trả câu cố định kèm thẻ, hoàn lượt. Tranh biện trả 200 và không lưu lượt đó (như
  Bạn Đồng Hành); ba điểm còn lại trả 422 vì màn hiện nguyên văn lời báo ở đường lỗi, không dựng kết quả giả.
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
- **Tạo phiên tranh biện kiểm khuôn cấu hình** (chủ đề tối đa 300 ký tự, trình độ và phe trong danh sách). Lượt nói lưu và
  gửi AI tối đa 2.000 ký tự; lớp an toàn vẫn đọc trọn.
- **Giao diện:** thẻ hiện ở hộp chung có sẵn, nằm trên hộp thoại đang mở; Escape chỉ đóng thẻ. Tranh biện nay **báo lỗi**
  khi lượt hỏng (trước đây im lặng và mất câu vừa gõ) và trả câu đó về ô nhập.

## Giới hạn

- **Thoại trực tiếp chưa được phủ.** Âm thanh đi thẳng tới nhà cung cấp, máy chủ không có chữ để kiểm. Hiện không màn nào
  gọi kênh này. Có test canh: chữ client gửi vào kênh không tới nhà cung cấp.
- **Chữ trong ảnh màn hình không được kiểm** (tin nhắn, bài viết đang mở trên màn).
- Tầng từ khoá báo nhầm "bị đánh dấu" như bảng ở `0774`. Quét 323 tệp bài lập trình: mã mẫu và mã khởi đầu không dòng nào bị
  báo nhầm; một nhãn ca kiểm thử bị (`p6-u115-l2`) nên nhãn có sẵn của bài không đưa vào lớp này.
- Tranh biện hay bàn chuyện xã hội nên dễ báo nhầm hơn ("abused"): lượt đó đối thủ ngừng phản biện.
- Mỗi yêu cầu có chữ thêm một lần gọi mô hình nhanh, chờ tối đa 8 giây.
- **Chưa đo với AI thật** (cần khoá trả phí): `eval:action-canvas`, chất lượng tranh biện và trợ lý nhìn màn hình sau khi
  đổi chỗ đặt chữ người dùng.

## Đường lùi

Hoàn tác PR. Không có migration; trường `isSupport` trong phiên tranh biện đã lưu bị bản cũ bỏ qua.

## Kiểm chứng

- Test viết trước, chạy trên mã cũ: 42/47 ca đỏ; nay xanh hết. Lớp an toàn là lớp thật, chỉ giả phần mạng.
- `e2e/safety-notice-other-ai.spec.ts`: ba màn ở 360x640 và 390x844, kiểm điểm chạm từng số, báo lỗi thấy được sau khi đóng
  thẻ, và độ tương phản của báo lỗi ở ba theme.
