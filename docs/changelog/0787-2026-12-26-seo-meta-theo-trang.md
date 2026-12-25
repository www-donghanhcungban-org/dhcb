# 0787 — 2026-12-26 — Sơ đồ trang đúng tên miền, siêu dữ liệu theo từng trang

**PR:** [#1637](https://github.com/www-donghanhcungban-org/dhcb/pull/1637).

## Yêu cầu

Áp mẹo GEO "tìm truy vấn dài trong Search Console rồi tối ưu trang" cho dự án. Rà thì thấy nền
móng hỏng trước: trang không được lập chỉ mục đúng thì tối ưu nội dung không có tác dụng.

## Phát hiện (đo trên production 2026-12-26)

- `sitemap-words.xml`: toàn bộ URL trỏ `en-vi.donghanhcungban.com` (không phân giải được) và
  đường dẫn cũ `/tu-vung/`.
- Mọi đường dẫn trả cùng tiêu đề, mô tả, canonical `/` và bản dựng sẵn của trang chủ.

## Đã làm

- `apps/server/src/seoPages.ts`: chèn tiêu đề, mô tả, canonical theo trang; trang từ điển có câu
  trả lời trực tiếp trong `<noscript>`; `/tu-vung/<từ>` → 301; từ không tồn tại → 404.
- Sinh lại sơ đồ từ vựng (11.688 URL), script chuyển khỏi `archive/`, thêm
  `npm run gen:sitemap-words` và test canh lệch từ điển.
- `sitemap.xml`, `robots.txt`: `en-vi.` → `www.` (đóng AUD-DOC-008).
- `sw.js`: app-shell offline chỉ lấy từ trang `/`.
- `docs/ops/seo-geo-hang-thang.md`: quy trình Search Console hằng tháng.

## Quyết định (và đường lùi)

- Dùng `www.` cho sơ đồ trang theo canonical sẵn có. `en-vi.` vẫn phục vụ như cũ, không thêm 301
  ở nginx.
- `<noscript>` thay vì render phía server: không đổi giao diện người dùng.
- Không đụng Cloudflare: nó chặn bot thu thập để huấn luyện (GPTBot, ClaudeBot, Google-Extended);
  bot tìm kiếm AI (OAI-SearchBot, Claude-SearchBot, PerplexityBot) vẫn vào được.
- _Lùi:_ revert PR.

## Bằng chứng

- `build`, `typecheck`, `lint`, `format:check` đạt; `npm test` 22.760 đạt, 98 bỏ qua.
- Test sơ đồ trang và `sw.js` đỏ trước khi sửa.
- `renderPage` chạy trên `dist/` đã build: trang từ, trang công khai, 301 và 404 đúng. Chưa chạy
  `server.ts` thật (nó bật bộ hẹn giờ gửi nhắc học) và chưa đo được tác động trên Search Console.
