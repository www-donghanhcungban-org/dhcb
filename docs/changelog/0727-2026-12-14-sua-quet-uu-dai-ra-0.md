# 0727 · Sửa quét ưu đãi: từ 0 lên 13 ưu đãi thật

Sau khi #1552 lên production, `/api/offers` trả `[]` dù 16 nguồn có ưu đãi rõ ràng (Notion "6 months
free", Oracle "US$300 of free credit", AWS "$100 in credits"…). Đo trực tiếp trên máy production
(chạy đúng `collect` → Haiku → `verify`, in lý do cho từng nguồn) cho thấy nhiều nguyên nhân chồng nhau.

## Nguyên nhân (đã đo)

1. **Thu thập mất nguồn ngẫu nhiên:** lỗi tải một trang thêm cả tên miền vào danh sách chặn; trang
   `cloud.google.com` nặng ~2,25 MB vượt trần 2 MiB nên `gcp`/`google` luôn rớt.
2. **Đoạn trích nghèo:** chỉ lấy quanh lần xuất hiện ĐẦU của từ khoá chung chung ("credits") — thường là
   menu; và một dòng "no longer available" ở bất kỳ đâu trong trang xoá sạch cả nguồn.
3. **Haiku quá dè dặt:** lời nhắc đòi "chắc chắn đang mở": 13 trang vào, chỉ 2 trang có kết quả.
4. **Đối chiếu quá chặt:** mọi chuỗi giống ngày trong đoạn trích (ngày đăng bài…) làm mất ưu đãi không có hạn.
5. **Trần đầu ra 4096 token** không đủ cho 15 kết quả sau khi sửa → `stop_reason ≠ end_turn` → lượt quét hỏng.

## Đã sửa (`apps/server/src/offers/scan.ts`, `job.ts`)

- Tải 25 giây (thay 10), thử lại một lần, trần 4 MiB; lỗi MỘT trang chỉ mất trang đó. Riêng `robots.txt`
  đọc lỗi vẫn bỏ cả tên miền (an toàn mặc định, giữ nguyên).
- Đoạn trích: tối đa 3 cửa sổ không chồng nhau quanh các lần xuất hiện của từ khoá; thông báo đóng đơn
  chỉ loại đúng cửa sổ chứa nó, riêng banner ở 600 ký tự đầu trang loại cả nguồn.
- Lời nhắc Haiku: "trình bày như đang mở + quyền lợi cụ thể" thay cho "chắc chắn đang mở".
- Luật ngày: chỉ xét ±250 ký tự quanh quyền lợi/điều kiện (`deadlineNear`).
- `maxTokens` 4096 → 8192, `timeoutMs` 60 → 90 giây. Log thêm `candidates`.

## Giữ nguyên (chốt an toàn)

Chỉ URL trong danh mục; `robots.txt` + `redirect: 'error'`; trích **nguyên văn** quyền lợi và điều kiện
trong nguồn; quyền lợi phải có số hoặc "free/miễn phí/tặng"; không liên kết/chỉ dẫn lạ; FPT cần hạn
rõ; ẩn sau 72 giờ; khoá theo ngày.

## Bằng chứng

Chạy thật trên 4x24 với khoá production: trước 0/16; sau thu thập 16/16, Haiku trả 15, **13 đạt**.
Loại đúng: Vercel (trang ghi "Applications … are now closed"), DigitalOcean (không có số cụ thể), FPT.
Test: 7 test hành vi mới đỏ trên code cũ, xanh sau sửa.
