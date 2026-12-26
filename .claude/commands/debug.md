---
description: Vòng chẩn đoán có kỷ luật cho bug khó/không tái hiện được hoặc suy giảm hiệu năng — dựng feedback loop đỏ-được trước, rồi mới tái hiện, ra giả thuyết, đo đạc, sửa kèm test hồi quy
---

Chẩn đoán bug **khó** (chập chờn, không tái hiện ngay, hồi quy hiệu năng) theo trình tự; chỉ bỏ pha khi có lý do rõ.

> Dùng khi người dùng nói "debug"/"tìm lỗi này", báo crash/chậm chưa rõ nguyên nhân, hoặc `/debug`. Bug tái hiện ngay thì sửa
> thẳng. Khác `/incident` (sự cố production, giảm thiệt hại trước) và audit toàn diện (`docs/framework/QUY-TRINH-AUDIT.md`).

## Pha 0 — Tra `TRAPS.md`

Triệu chứng khớp khuôn đã ghi → áp "cách rà" của mục đó. Không khớp → tiếp, ghi mục mới ở Pha 6.

## Pha 1 — Dựng feedback loop (quan trọng nhất)

Cần một lệnh **đỏ đúng trên bug này**. Thử theo thứ tự: test `vitest` ở đúng seam → curl vào `npm run dev`/`npm start` →
CLI với input mẫu so output → Playwright (`npm run test:e2e`) → replay request/log Sentry → harness tối giản → input ngẫu
nhiên lặp → bisect commit/state → so sánh hai phiên bản/cấu hình.
**Chập chờn:** tăng tỷ lệ tái hiện (lặp 100 lần, tải, thu hẹp cửa sổ thời gian); 50% debug được, 1% chưa.
**Xong khi** có MỘT lệnh đã chạy thật (dán lệnh + output): đúng triệu chứng, kết quả ổn định, chạy vài giây, tự chạy được.
**Không dựng được:** dừng, nói đã thử gì, xin quyền môi trường tái hiện / artifact (Sentry/HAR/core dump) / cho phép instrument
tạm production. **Không** đoán nguyên nhân khi chưa có lệnh đỏ.

## Pha 2 — Tái hiện và thu nhỏ

Xác nhận đúng triệu chứng, rồi bớt dần input/cấu hình, chạy lại mỗi lần, giữ phần cốt lõi (bớt gì cũng làm xanh thì xong).

## Pha 3 — Giả thuyết (3–5, xếp hạng, bác bỏ được)

Dạng "nếu X là nguyên nhân thì đổi Y hết bug / đổi Z nặng hơn", không được vậy thì bỏ. **Cho người dùng xem danh sách trước
khi kiểm tra.**

## Pha 4 — Đo đạc

Mỗi phép đo một giả thuyết, đổi một biến. Ưu tiên debugger/REPL; log thêm có tiền tố duy nhất (`[DEBUG-a4f2]`), không log tất
cả. Hiệu năng: đo baseline trước (`npm run budget`, `npm run cwv:prod`) rồi bisect.

## Pha 5 — Sửa + test hồi quy

Test **trước** khi sửa, chỉ khi có **seam đúng** (chạm đúng đường gây bug); không có seam là một phát hiện, để dành Pha 6. Có
seam: viết test đỏ → sửa → xanh → chạy lại lệnh gốc Pha 1.

**Lần sửa thứ 2 cùng lỗi:** ghi "lỗi ở tầng đặc tả / thiết kế / code / cổng vì …", về đúng tầng; lần 3 vẫn đỏ → dừng, báo
người dùng (`docs/AI_DELIVERY_LOOP.md` §5; hook tự đếm).

## Pha 6 — Dọn và rút kinh nghiệm

Xong khi: repro hết · test hồi quy xanh (hoặc ghi lý do không seam) · gỡ hết log `[DEBUG-...]` (`grep`) · xoá prototype · ghi
giả thuyết đúng vào `docs/changelog/`.
**Ghi `TRAPS.md`** nếu là khuôn (triệu chứng → cách rà → chốt chặn → ngày/PR); khuôn đã có thì thêm "Tái phát <ngày>", không
tạo trùng. Sau đó hỏi điều gì lẽ ra ngăn được bug; chạm kiến trúc thì đề xuất `npm run codemap -- impact <file>` hoặc ADR
(`docs/adr/`), **sau khi** sửa xong.

Bắt đầu: hỏi nhanh triệu chứng + đã thử tái hiện chưa, rồi Pha 1.
