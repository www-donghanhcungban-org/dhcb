# 0726 · Thanh bên: mục "Ưu đãi công nghệ" dưới "Hồ sơ"

Chủ dự án muốn trang Ưu đãi công nghệ (`/uu-dai`) có lối vào ngay trên giao diện của người đã
đăng nhập, đặt **dưới "Hồ sơ"** ở thanh bên desktop.

- `DesktopSidebar.tsx`: thêm mục lá "Ưu đãi công nghệ" (icon `TicketPercent`, đường dẫn `/uu-dai`)
  vào cuối `CORE_BOTTOM`, sau "Hồ sơ". Sáng đèn khi đứng ở `/uu-dai`; không trùng tiền tố với mục
  nào khác nên `resolveActiveNav` vẫn chọn đúng một mục.
- `DesktopSidebar.test.tsx`: số mục cấp 1 từ 6 lên 7 (có ghi lý do), thêm test thứ tự (sau "Hồ sơ"),
  test sáng đèn ở `/uu-dai` và test không sáng ở trang khác.

## Quyết định

- **Làm ở thanh bên, không thêm tab vào trang chủ.** Bản đầu thêm thanh tab "Tổng quan | Ưu đãi"
  vào `Home.tsx`; chủ dự án phản hồi trang chủ đã lặp quá nhiều "tab" và chỉ muốn một mục dưới
  "Hồ sơ", nên bản đó bỏ hẳn (không merge).
- **Mobile giữ nguyên.** `BottomNav` là 5 tab lõi cố định; thêm tab thứ 6 đổi thiết kế chung nên
  để riêng. Người dùng mobile vào qua thẻ ở trang chủ khách hoặc liên kết `/uu-dai`. Đường lùi:
  xoá một dòng trong `CORE_BOTTOM`.
- Trang `/uu-dai` và API không đổi.

## Bằng chứng

`DesktopSidebar` + `navPaths` + `Layout` test: 80/80 qua. Chưa chụp ảnh trang thật 1440px/390px
(Tầng 8b); mục mới dùng cùng `renderItem` với "Hồ sơ" nên bố cục không có nhánh riêng.
