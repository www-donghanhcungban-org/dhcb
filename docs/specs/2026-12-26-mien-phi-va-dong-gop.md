# Miễn phí toàn bộ, thay nâng cấp gói bằng đóng góp cộng đồng

**Trạng thái:** Approved for implementation. Chủ dự án yêu cầu trong phiên ngày 2026-12-26: "bỏ nâng
cấp gói, chuyển miễn phí toàn bộ nha, nhưng vẫn giữ phần ủng hộ duy trì và phát triển dự án vì cộng
đồng", và làm rõ: hỗ trợ là người dùng đóng góp, đồng hành phát triển dự án vì cộng đồng. Các chi tiết
ở mục ② do tác tử chọn theo hướng không làm tăng chi phí; chủ dự án duyệt khi merge.

## ① Phạm vi

- Mọi bài học, cấp CEFR, bậc Lập trình và tính năng mở cho mọi tài khoản, không khoá theo gói.
- Ngừng bán VIP: bỏ bảng giá, nút nâng cấp, khuyến mãi giá, dải nhắc hết hạn gói.
- Trang **Đóng góp** (`/dong-gop`): người dùng tự chọn số tiền, chuyển khoản bằng mã QR.

KHÔNG làm: xoá cột, bảng hay dữ liệu thanh toán; đổi quyền của tài khoản đang có VIP; tự động hoàn tiền.

## ② Quyết định

1. **Lượt AI.** Tài khoản đang có VIP (gồm mọi tài khoản cũ và 2026 "Người tiên phong") giữ không giới
   hạn. Tài khoản khác giữ hạn mức ngày chỉnh được ở `/admin` (mặc định 30). Đây là mức dùng hợp lý để
   giữ chi phí, không phải lý do để mua gói.
2. **Giọng đọc.** Tài khoản không có VIP được bộ giọng đã tạo sẵn cùng giọng đọc truyện. Giọng Studio và
   ElevenLabs tính tiền theo ký tự nên không mở thêm; giao diện ẩn chúng thay vì mời mua.
3. **Đóng góp không đổi lấy quyền lợi.** Không cấp gói, không tăng lượt, không xếp hạng người góp.
4. **Nội dung chuyển khoản** không được trùng khuôn mã đơn (`DHCB`/`ENVI` + 8 ký tự), để webhook không
   khớp nhầm thành đơn VIP. Webhook ghi nhận là khoản không khớp đơn và trả thành công như hiện nay.
5. **Đơn VIP tạo trước khi đổi:** webhook, tra trạng thái, huỷ đơn và đối soát giữ nguyên để tiền đã
   chuyển vẫn được xử lý. Chỉ `POST /api/checkout` ngừng nhận đơn mới (HTTP 410).
6. **`/nang-cap`** chuyển hướng sang `/dong-gop`.
7. **Thưởng "ngày VIP"** (mời bạn, nhiệm vụ, huy hiệu) đổi lời thành "ngày không giới hạn lượt AI", đúng
   với quyền lợi thật còn lại. Cách tính thưởng không đổi.

## ③ API

`GET /api/support-info` trả `{ bankAccount, bankName, transferNote }` từ `SEPAY_BANK_ACCOUNT` và
`SEPAY_BANK_CODE`; thiếu cấu hình trả 503. Có giới hạn tần suất theo IP. Không ghi cơ sở dữ liệu.

## ④ Tiêu chí chấp nhận

- **AC-1** Tài khoản không VIP, chưa thi, chưa học: mở được cả sáu cấp CEFR và sáu bậc Lập trình.
- **AC-2** Đóng vai hội thoại dùng được với mọi tài khoản; vẫn trừ lượt AI ở máy chủ.
- **AC-3** Không trang nào của người dùng còn mời nâng cấp hoặc mua VIP.
- **AC-4** `POST /api/checkout` trả 410, không ghi đơn; đơn đang chờ vẫn được webhook cấp như cũ.
- **AC-5** Nội dung chuyển khoản đóng góp qua `extractPaymentCode` cho kết quả `null`.
- **AC-6** Hạn mức AI và danh sách giọng tính tiền của tài khoản không VIP không rộng hơn mục ②.
- **AC-7** `/dong-gop` có trạng thái tải, lỗi, thử lại; đạt cổng a11y ở ba giao diện.

## ⑤ Rủi ro và đường lùi

- Tắt nguồn thu VIP. Hoàn tác PR là bán lại được, không đổi dữ liệu.
- Người đã trả tiền cho VIP còn hạn: quyền lợi còn nguyên, nhưng phần mở bài học nay miễn phí cho mọi
  người. Có hoàn tiền hay không là việc chủ dự án quyết.
- Số tài khoản nhận tiền hiện công khai. Trước đây mọi tài khoản đăng nhập đều xem được khi tạo đơn.
