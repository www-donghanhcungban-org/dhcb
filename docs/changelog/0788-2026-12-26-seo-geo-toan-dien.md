# 0788 — 2026-12-26 — SEO/GEO: phủ nội dung công khai, chặn lập chỉ mục trang riêng

**PR:** [#1638](https://github.com/www-donghanhcungban-org/dhcb/pull/1638).

## Yêu cầu

Tối ưu toàn diện theo mục 39 của kho `stored` (PR #264), nối tiếp đợt 0787.

## Đã làm

- `apps/server/src/seoContent.ts`: một sổ cho mọi trang công khai (bậc, khoá, hướng, chặng, lộ
  trình, bài học, truyện, trang môn). Mô tả lấy từ chính dữ liệu nội dung.
- Trang mục có liên kết `<a href>` trong `<noscript>` để bot không chạy JS đi tiếp được.
- Trang riêng tư gắn `noindex`; nội dung không tồn tại trả 404.
- `sitemap.xml` sinh tự động (937 URL, trước là 13 URL trong đó có trang phải đăng nhập); bỏ
  `lastmod` giả ở cả hai sitemap; lệnh gộp thành `npm run gen:sitemaps`.
- Bỏ ba thẻ `hreflang` cùng trỏ trang chủ tiếng Việt.
- `robots.txt`: cho phép `/data/*.json` với nhóm bot chung (Googlebot, Bingbot vốn đã được phép).
- `docs/ops/seo-geo-hang-thang.md`: thêm cách đo GEO bằng bộ câu hỏi cố định.

## Không làm (cần chủ dự án quyết)

IndexNow (gửi URL cho bên thứ ba), chính sách bot huấn luyện trên Cloudflare, Search Console.

## Đường lùi

Revert PR; không migration, không đổi giao diện.
