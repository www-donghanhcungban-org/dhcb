# 0808 — 2026-12-27 — Phân biệt hai tab chính sách

Theo [W14](../goals/GOAL-2026-1227.md), mỗi tài liệu dùng tên của mình trên tab, kèm tên Đồng Hành Cùng Bạn.
Máy chủ đặt tiêu đề ngay trong HTML. Ứng dụng cập nhật lại khi chuyển trang hoặc quay lại.
Sổ trang công khai bổ sung hai đường dẫn vào sitemap. Nội dung chính sách và địa chỉ liên hệ giữ nguyên.

## Kiểm tra cục bộ

- Trước khi sửa, cả hai kiểm thử HTML đều nhận tiêu đề trang chủ. Sau khi sửa, 28 kiểm thử trong 5 tệp đạt.
  Bộ dựng trang đã biên dịch trả HTTP 200 và đúng tiêu đề cho hai tài liệu, giữ nguyên tiêu đề trang chủ.
- Chromium mở quyền riêng tư, chuyển sang điều khoản rồi quay lại. Tiêu đề khớp ở cả ba bước.
  Đã xem ảnh trước và sau ở 390 và 1440 px. Cả bốn cặp ảnh giống nhau từng byte.
- Trên nhánh cục bộ có cả các sửa đổi từ phiên trước, build, typecheck, lint và format đều đạt.
  Vitest chạy lại với 6 worker đạt 22.715 ca, bỏ qua 98. Playwright toàn kho đạt 1.572 ca, bỏ qua 3.
  Kết quả này chưa xác nhận riêng nhánh W1 hoặc bản trên main.
- Có thể lùi thay đổi ứng dụng và sổ trang công khai rồi sinh lại sitemap. Không cần chuyển đổi dữ liệu.
