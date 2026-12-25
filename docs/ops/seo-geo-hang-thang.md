# Việc SEO/GEO hằng tháng — tìm câu hỏi dài trong Search Console

Làm tay, khoảng 15 phút. Cần quyền Google Search Console của `donghanhcungban.org`.

## Lọc truy vấn

1. Hiệu suất → Kết quả tìm kiếm → bật cả **Lượt hiển thị**, **Lượt nhấp**, **CTR**, **Vị trí**.
2. Thêm bộ lọc → Truy vấn → Tuỳ chỉnh (regex): `^(\S+\s+){7,}\S+$` (từ 8 từ trở lên).
3. Tiếng Việt tách theo âm tiết nên 8 "từ" là khá ngắn; kết quả quá nhiều thì đổi `{7,}` thành `{9,}`.
4. Xuất ra Google Sheets, sắp theo lượt hiển thị giảm dần, giữ dòng ít nhấp, CTR thấp và đúng
   việc DHCB làm được.

## Sửa trang

Với mỗi truy vấn đã chọn, mở tab **Trang** để biết URL đang hiện, rồi:

- Trả lời thẳng câu hỏi ngay đầu nội dung.
- Chỉ đưa số liệu có nguồn; không viết thêm tính năng chưa có.
- Tiêu đề/mô tả của trang công khai sửa ở `apps/server/src/seoPages.ts` (bảng `PAGES`); trang từ
  điển lấy từ dữ liệu từ điển (sửa theo quy trình ở `docs/claude-md-chi-tiet.md` §8).

Ghi ngày sửa và URL; 4 tuần sau so lại CTR và vị trí.

## Sau đợt 0787 (làm một lần)

- Search Console → Sơ đồ trang web: gửi `https://www.donghanhcungban.org/sitemap.xml` và
  `…/sitemap-words.xml`.
- Kiểm tra URL (URL Inspection) một trang từ, xem canonical Google chọn có đúng URL đó không.
