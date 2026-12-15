# 0737 · Hướng dẫn ưu đãi: gỡ liên kết/email trong câu thay vì bỏ cả bản

Sau #1566, `cf` đã có hướng dẫn nhưng `mongo` vẫn kẹt: log báo `steps[1].detail` "Invalid input" — `guideText` từ chối mọi
văn bản chứa `http(s):`, `www.`, `@`, `<`/`>` và Claude đã viết kèm một địa chỉ/email trong câu hướng dẫn, nên cả bản bị bỏ.

## Đã làm

- `apps/server/src/offers/guide.ts`: `scrub()` gỡ phần tạo liên kết trong văn bản AI trước khi kiểm: bỏ `http(s)://`
  và `www.` (còn lại tên miền dạng chữ, không bấm được), đổi `@` thành `(at)`, bỏ `<`/`>`. Chạy trong `fit()`.
- KHÔNG nới `guideSchema`: nó vẫn từ chối mọi liên kết/email/thẻ HTML làm chốt chặn cuối, và nút "Mở trang chính thức" vẫn chỉ
  lấy URL từ `programs`. Điều bất biến "AI không đưa liên kết bấm được vào trang" được giữ; chỉ đổi từ "bỏ cả bản" sang
  "gỡ phần liên kết".
- Test: 2 ca mới (scrub; đầu ra có địa chỉ/email thành bản hợp lệ); bỏ ca cũ kiểm "liên kết bị từ chối" vì hành vi đổi có
  chủ đích. Phá thử bỏ bước đổi `@` làm test đỏ.

## Rủi ro / rollback

Chỉ đổi job nền hướng dẫn. Một địa chỉ email trong bản hướng dẫn sẽ hiện dạng "tên (at) miền" — đọc được nhưng không bấm
được. Rollback: revert PR.
