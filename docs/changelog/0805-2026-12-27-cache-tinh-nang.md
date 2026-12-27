# 0805 — 2026-12-27 — Kiểm tra dữ liệu tính năng trước khi thay cache

AUD-CODE-014. Kiểm tra cấu trúc phản hồi và cache cục bộ bằng cùng schema. Giữ dữ liệu hợp lệ khi phản hồi mới sai.

Dữ liệu cũ có thể còn hiển thị khi API hỏng. Kiểm tra phản hồi thiếu flags và phục hồi. Không đổi quyền ở máy chủ.

Không đổi schema. Có thể lùi riêng thay đổi này.
_Kiểm tra cục bộ_

121 kiểm thử trên 10 tệp liên quan đạt với nhà cung cấp và CSDL giả. Chromium trên bản dựng ở 390 và
1440 px, tài khoản giả học 5 từ/ngày, kho âm trống, `/api/plan-features` trả `{}` và `/api/tts` trả 429.
Trong 6 giây sau khi thấy tiêu đề A1, mỗi kích thước ghi nhận 2 POST thay cho 40 ở báo cáo ban đầu,
không có lỗi JavaScript. Chưa đo lại đủ 9 cấu hình của báo cáo.
