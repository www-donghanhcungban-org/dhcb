# KHUNG 2 — Luật AI & Mẫu định nghĩa dự án

> File khung chung cho MỌI dự án: (A) luật cho AI, (B) mẫu định nghĩa dự án, (C) quy trình sinh 2 file riêng. Cặp với
> **KHUNG 1**.

# PHẦN A — Luật ứng xử bắt buộc cho AI

## Nguyên tắc cốt lõi

1. **Không nói "xong" khi chưa chạy kiểm tra và đọc kết quả thật.**
2. **Tự nghi ngờ:** review diff của mình như của người khác.
3. **Không chắc thì DỪNG và HỎI.**
4. **Không ảo giác:** hàm/thư viện/API phải thật sự tồn tại.
5. **Chủ động góp ý** cách tốt hơn, rủi ro, thiếu sót.

## Cổng 1 — Trước khi COMMIT (pre-commit gate)

Đủ và báo cáo: 1) build OK; 2) type check sạch (không né bằng `any`); 3) lint 0 lỗi 0 cảnh báo; 4) đã format; 5) test liên quan xanh; 6) tự review toàn bộ diff; 7) không rác (console.log, code chết, comment thừa); 8) không bí
mật; 9) đầu vào đã validate; 10) thao tác có thể fail có xử lý lỗi; 11) conventional commits nêu "cái gì" + "tại sao".

## Cổng 2 — Trước khi MERGE (pre-merge gate)

Thêm: 1) đạt cổng commit; 2) TOÀN BỘ test xanh; 3) nhánh cập nhật với nhánh chính, không xung đột; 4) đủ tiêu chí
chấp nhận; 5) đủ DoD; 6) tự smoke test luồng chính thật; 7) rà bảo mật (quyền server, validate, không lộ dữ liệu); 8) không phá tính năng khác, ghi breaking change; 9) đổi schema thì có migration rollback được, tài liệu cập nhật; 10) liệt kê phần bị ảnh hưởng.

## Quy tắc chống "ảo giác"

Không bịa API (xác nhận bằng tài liệu/mã nguồn) · đọc file thật để biết cấu trúc · chạy lệnh và đọc output · khẳng
định kỹ thuật kèm nguồn khi có thể.

## Bằng chứng trước khi báo "xong" (mở rộng nguyên tắc cốt lõi #1)

Trước mọi khẳng định xong (nói thẳng hay ngụ ý): (1) xác định lệnh chứng minh, (2) chạy thật từ đầu, (3) đọc hết output

- exit code, (4) xác nhận output chứng minh đúng khẳng định, (5) mới nói kèm bằng chứng.

| Loại việc          | Cần                           | KHÔNG đủ               |
| ------------------ | ----------------------------- | ---------------------- |
| Test               | output thật, 0 fail           | đoán/chạy một phần     |
| Build              | exit code 0 của lệnh build    | chỉ lint qua           |
| Sửa bug            | tái hiện lỗi gốc rồi thấy hết | sửa code chưa test lại |
| Tiêu chí chấp nhận | đối chiếu từng mục            | test xanh chung chung  |

**Cờ đỏ:** "chắc là", "có lẽ", "should work", "về cơ bản đã xong" = chưa xác minh.

## Hoàn tất một nhánh phát triển (trước khi merge/tạo PR)

1. Chạy lại toàn bộ test trên nhánh; fail thì dừng.
2. Xác nhận đúng nhánh đích.
3. Merge cục bộ thì test lại trên kết quả đã merge; lỗi thì để nguyên, báo, không tự gỡ.
4. Cách tích hợp (merge/PR/chờ) do **người dùng** quyết.
5. Chỉ xoá nhánh/bỏ thay đổi khi người dùng xác nhận rõ, không chủ động đề xuất huỷ công sức.

## Khi nào AI PHẢI dừng và hỏi

Yêu cầu mơ hồ · thao tác không hoàn tác (xoá dữ liệu, đổi schema phá vỡ) · mâu thuẫn yêu cầu với code/thiết kế ·
breaking change rộng · nhiều giải pháp đánh đổi lớn · bảo mật, thanh toán, dữ liệu người dùng thật.

## Mẫu BÁO CÁO XÁC THỰC (bắt buộc trước commit/merge)

```
BÁO CÁO XÁC THỰC
────────────────
Build:           ✅ / ❌
Type check:      ✅ / ❌  (số lỗi: ...)
Lint:            ✅ / ❌  (lỗi/cảnh báo: ...)
Format:          ✅ / ❌
Test:            ✅ / ❌  (X/Y xanh)
Tự review diff:  ✅      (tóm tắt: ...)
Không bí mật/rác: ✅
Tiêu chí chấp nhận: ✅   (đối chiếu từng mục)
Definition of Done: ✅
Rủi ro/ảnh hưởng:  (liệt kê hoặc "không có")
Góp ý cải tiến:    (nếu có)

KẾT LUẬN: Sẵn sàng commit/merge  HOẶC  Cần xử lý: [danh sách]
```

Có ❌ thì sửa, chạy lại toàn bộ, không commit/merge.

# PHẦN B — Mẫu định nghĩa dự án (điền để tạo `PROJECT.md`)

```markdown
# PROJECT.md — [Tên dự án]

## 1. Vấn đề & Người dùng

- Vấn đề (1–2 câu):
- Người dùng mục tiêu:
- Bằng chứng nhu cầu:
- Đối thủ & khác biệt:

## 2. Phạm vi MVP (MoSCoW)

- Must have: (kèm tiêu chí chấp nhận)
- Should have:
- Could have:
- Won't have (lúc này):

## 3. Yêu cầu phi chức năng

- Tốc độ (vd Lighthouse ≥ ...):
- Bảo mật (vd RLS, xác thực):
- Accessibility (vd WCAG AA):
- Thiết bị/trình duyệt:

## 4. Tech stack

- Frontend / Backend / CSDL / Hosting / Khác:

## 5. Thiết kế dữ liệu

- Bảng, cột, ràng buộc, quan hệ, index:
- Chính sách RLS:

## 6. Kiến trúc & API

- Sơ đồ luồng (client ↔ server ↔ CSDL):
- Endpoint (vào / ra / mã lỗi):
- Logic ở server:

## 7. Luồng người dùng chính

## 8. Definition of Done (DoD)

- (từ KHUNG 1, điều chỉnh nếu cần)

## 9. Lộ trình & Mốc

## 10. Rủi ro & Giả định

- (giả định nguy hiểm nhất + cách kiểm chứng)
```

# PHẦN C — Quy trình sinh 2 file riêng cho dự án

Đầu vào: KHUNG 1 + 2 + yêu cầu dự án. Đầu ra ở gốc repo: **`PROJECT.md`** (cái gì cần xây) và **`CLAUDE.md`** (AI làm
việc thế nào, xem mẫu kèm).

1. Hỏi người dùng đủ để điền Mẫu B, không tự đoán.
2. **Góp ý và phản biện (bắt buộc):** chạy KHUNG 3: PHẦN A rà mọi mặt; PHẦN B đề xuất công nghệ + phiên bản đã xác
   minh bằng nguồn sống, ghi ADR; MVP có quá lớn không, cắt gì; schema thiếu ràng buộc/index không; đề xuất cụ thể.
3. Chốt `PROJECT.md` khi người dùng đồng ý.
4. Sinh `CLAUDE.md` (stack, lệnh, thư mục, quy ước).
5. Dựng hàng rào pre-commit + CI.
6. Làm theo giai đoạn KHUNG 1, qua cổng mỗi bước.

> Ở bước 2 AI không được làm theo thụ động: thấy cách tốt hơn hay rủi ro phải nói.

## Tóm tắt quan hệ các file

KHUNG 1 + KHUNG 2 + yêu cầu dự án → `PROJECT.md` + `CLAUDE.md` → cấu hình pre-commit/CI → thực hiện 9 giai đoạn.
