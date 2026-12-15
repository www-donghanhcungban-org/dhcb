# 0746 · Hoàn lượt Bạn Đồng Hành theo mã giao dịch

Áp dụng [đặc tả](../specs/2026-12-15-companion-hoan-luot.md) cho chat JSON và SSE. Máy chủ ghi mã ngẫu nhiên trong cùng câu SQL với bước trừ hoặc ghi thống kê. Nếu không ghi được, không gọi nhà cung cấp. Chỉ một lệnh kết thúc lấy được dòng chờ theo mã và chủ sở hữu. Khi cần hoàn, cập nhật đúng ngày gốc và đóng lượt trong cùng giao dịch. Phát lại lệnh kết thúc với cùng mã tối đa một lần nếu mất phản hồi. Không phát lại yêu cầu AI.

Mỗi HTTP request mới vẫn là một lượt mới. Không thay hạn mức, STT hay các API khác. Lượt chưa rõ kết quả không tự hoàn. Không lưu câu hỏi, bản ghi âm hay câu trả lời vào bảng chờ.

## Kiểm tra và phát hành

- Dùng PostgreSQL 16 và OpenSSL trên máy thử với tài khoản thường. Chạy `bash scripts/test-companion-refund.sh` để kiểm tra khởi động lại, sai chủ, 12 lệnh đồng thời và phát lại. Script tạo cụm riêng trên loopback và xóa thư mục tạm khi dừng.
- Áp migration 0098 trước khi nâng máy chủ. Xác minh `select to_regclass('public.companion_pending_usage'), to_regprocedure('public.finish_companion_usage(uuid,uuid,boolean)');` trả hai giá trị khác null.
- Theo dõi cảnh báo kết thúc và số lượng tồn bằng `select count(*), min(created_at) from public.companion_pending_usage;`. Dòng mới có thể là cuộc gọi đang xử lý. Dòng cũ cần đối chiếu trạng thái thực trước khi quyết định. Không suy ra lỗi chỉ từ thời gian chờ.
- Khi cần quay lui, phục hồi ứng dụng trước, giữ nguyên bảng và hàm cho đến khi đối soát xong. Không chạy lại bước trừ, không hạ bộ đếm hàng loạt.
