# Trang chính sách, đồng ý khi đăng ký, huỷ thư nhắc học

Trạng thái: **Approved for implementation** (chủ dự án yêu cầu và chốt trong phiên 2026-12-26).

## Quyết định của chủ dự án

- Email công khai: `admin@donghanhcungban.org`. Đơn vị vận hành: "Đồng Hành Cùng Bạn".
- Không nhận người dưới 16 tuổi.

## Phạm vi

1. Trang `/quyen-rieng-tu` và `/dieu-khoan`, nội dung theo hành vi thật của mã.
2. Đăng ký email: ô "đủ 16 tuổi và đồng ý"; server từ chối khi thiếu `acceptTerms` và ghi `users.terms_accepted_at`.
3. Đăng nhập Google: câu thông báo cùng điều kiện cạnh nút.
4. Onboarding không còn chọn nhóm tuổi dưới 16. Tài khoản cũ giữ nguyên, không xoá dữ liệu.
5. Thư nhắc học có liên kết huỷ nhận (mã ngẫu nhiên trong `email_reminders`), GET chỉ hỏi lại, POST mới huỷ; kèm
   `List-Unsubscribe`.

## Ngoài phạm vi

Xác minh tuổi bằng giấy tờ; hồ sơ đánh giá tác động chuyển dữ liệu ra nước ngoài.

## Đường lùi

Hoàn nguyên PR; hai cột mới chỉ thêm, giữ lại không ảnh hưởng.
