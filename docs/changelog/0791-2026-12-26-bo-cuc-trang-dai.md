# 0791 — 2026-12-26 — Bố cục trang dài: chia nhóm, mục lục, cuộn tới đúng chỗ

Tiếp nối 0790 (#1640).

## Đã làm

- Trang bậc P6: 215 chương chuyên sâu chia theo 14 hướng, gập sẵn. Cao 26,7 → 2,9 màn (1440px),
  39,3 → 3,9 màn (390px). "Vào học chặng này" mở đúng nhóm và cuộn tới chương đầu của chặng.
- `JumpNav` (hàng liên kết neo) cho Cài đặt, Hồ sơ, trang hướng, trang chặng; `useScrollToHash` cuộn
  tới `#id` trong app và mở khối gập chứa nó.
- Câu thông dụng lọc theo chủ ngữ; ba hàng lọc của Truyện có tên riêng thay vì cùng ghi "Tất cả".
- Bạn Đồng Hành 390px: gợi ý xếp hai cột, lời chào hiện đủ.
- Giọng đọc bị khoá ở Cài đặt: trước đây bấm không có gì xảy ra (cuộn tới khối chỉ có ở Hồ sơ).
- Trang chủ không còn ghi "chưa bắt đầu" khi chưa tải được tiến độ; tên gọi theo thanh điều hướng;
  người đã đăng nhập không còn thấy lời mời khách ở trang Giới thiệu.

## Chưa làm

- Trang hướng vẫn dài khoảng 8 màn trên điện thoại (đã có mục lục).
- Trang ký ức Bạn Đồng Hành hiện ba hộp lỗi riêng khi mất mạng.
- Trang chủ còn ba lối vào Đồng Hành — cần chủ dự án chọn giữ lối nào.

## Kiểm chứng

- Chụp bảy trang ở 1440px và 390px: không trang nào tràn ngang.
- E2E mới: "Vào học chặng này" mở đúng nhóm hướng và tới đúng chương.
- Chỉ nhìn ảnh ở giao diện Blue sky; hai giao diện còn lại dựa vào cổng a11y.
