# 0763 · Đóng goal gỡ bốn môn Toán, Vật lí, Hoá học, Sinh học

Ngày 17/12/2026 · PR chờ số · [goal](../goals/2026-12-17-go-bo-bon-mon.md) ·
[0761](0761-2026-12-17-go-bon-mon-s4-s5.md) · [0762](0762-2026-12-17-go-bon-mon-tu-dong-khi-deploy.md)

Chủ dự án chốt và yêu cầu đóng goal. Đợt này chỉ sửa tài liệu.

## Đã làm

- `docs/goals/2026-12-17-go-bo-bon-mon.md`: trạng thái COMPLETE, M1–M4 DONE, thêm Iteration 11,
  tick Final audit kèm bằng chứng, ghi rủi ro còn lại.
- `PROGRESS.md`: thay mục dài bằng một dòng "ĐÃ ĐÓNG".

## Bằng chứng đóng

- #1588, #1589, #1590, #1591 đã merge vào `main`, CI xanh ở cả bốn.
- Deploy tự động của #1591 (workflow "Deploy to VPS"): bước dọn chạy, 7 mục cần dọn và 3 mục giữ
  lại đều 0 → bỏ qua, không ghi, không sao lưu.

## Còn mở (không chặn đóng goal)

- Không phân biệt được "chưa từng có dữ liệu" với "đã dọn từ trước" nếu chỉ dựa vào log; muốn chắc,
  chạy `npm run retire:subjects` (chỉ đếm) trên VPS.
- Thiết bị không mở lại app, origin `hoc-tap.` cũ, bản sao ngoài hệ thống.
- Thưởng giới thiệu cho Lập trình: cần đặc tả riêng, test idempotent và duyệt của chủ dự án.
