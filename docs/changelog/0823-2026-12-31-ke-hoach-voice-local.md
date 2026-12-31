# Đề xuất kế hoạch hội thoại TinyASR + DongLao

Thêm [đặc tả](../specs/2026-12-31-voice-local-tinyasr-donglao.md) và [goal](../goals/GOAL-2026-1231-voice-local.md) gồm 14 mốc, ưu tiên xử lý trên thiết bị với WASM tùy chọn, native fallback có giới hạn và không tự gọi API tính phí. Nêu chất lượng Anh–Việt, consent, vòng đời phát và khẩu hình, seed, thiết bị thật, kiểm tải 1.000 cuộc gọi đồng thời và rollback. Kế hoạch liên kết TinyASR dictation đã duyệt thay vì tạo lại công việc.

Chỉ tài liệu đề xuất, chờ chủ dự án duyệt mới triển khai; không thay đổi freeze, code, quyền, cơ chế provider, hạn mức hay dữ liệu. Chưa có kết quả chạy model hoặc tải thật; 1.000 cuộc gọi là mục tiêu nghiệm thu.

## Sửa kiểm thử CI của PR #1681

Lỗi SQL PREPARE xảy ra trong `opsAlerts.integration.test.ts`: lượt Groq thành công còn trong RAM khi `passTime` chỉ dời các dòng đã ghi trong PostgreSQL, nên hai lượt cùng mili giây có thể làm mất một lượt lỗi trong khoảng tính cảnh báo. Ghi lượt thành công trước khi dời giờ; đặt cùng mốc wall-clock để kiểm thử tái hiện xác định. Giữ nguyên mọi kỳ vọng, luật cảnh báo, thời lượng và đường production. Đối chứng thiếu flush đỏ đúng assertion `all_ai`; bản sửa chạy 5 lần trọn bộ 29/29 trên PostgreSQL 19 cục bộ, 106 migration. CI PostgreSQL 16 phải kiểm lại.
