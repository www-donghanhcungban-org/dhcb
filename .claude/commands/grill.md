---
description: Phỏng vấn dồn dập để làm rõ một ý tưởng/kế hoạch/quyết định trước khi code — hỏi theo đợt, mỗi câu kèm đề xuất, tự tra sự kiện, dừng khi hết mơ hồ; gợi ý /adr khi có quyết định khó đảo
---

**Phỏng vấn dồn dập** để đạt hiểu biết chung trước khi hành động (CLAUDE.md mục 12, mục 3 "chủ động góp ý").

> Dùng khi yêu cầu mơ hồ/nhiều cách hiểu, quyết định nhiều nhánh chưa chốt, hoặc `/grill`. Người dùng mới lập trình: giải
> thích ngắn bằng tiếng Việt, tránh thuật ngữ không giải thích.

## Cơ chế — cây quyết định theo đợt

1. Dựng cây mọi thứ cần chốt.
2. **Biên hỏi được:** câu hỏi mà tiền đề đã trả lời.
3. Hỏi cả biên trong một đợt, đánh số, mỗi câu kèm đề xuất:

   ```
   ❓ **C1** — **<tên câu hỏi>**: <nội dung, có thể nhiều lựa chọn>

   ➡️ <đề xuất của bạn>
   ```

   Câu còn phụ thuộc câu chưa trả lời → đợt sau.

4. Chờ trả lời cả đợt, tính lại biên, hỏi tiếp.
5. **Tìm sự kiện là việc của bạn** (đọc file, tra phiên bản, `CLAUDE.md`/`PROJECT.md`/`docs/`, giao `lookup`/`version-check`),
   không hỏi thứ tra được; chỉ câu phụ thuộc dữ kiện mới đợi.
6. **Quyết định là của người dùng**, đưa đề xuất, không chốt thay.
7. Kết thúc khi biên rỗng (không còn nhánh ngỏ hay giả định ngầm); xác nhận đã đạt hiểu biết chung rồi mới viết spec/ADR/code.

## Trong lúc phỏng vấn

- Quyết định khó đảo + bất ngờ nếu thiếu lý do + đánh đổi thật (cả 3) → đề xuất `/adr`.
- Lộ ra cần bảng/cột/endpoint mới → sau khi biên rỗng chuyển `/contract`.

## Bất biến

- Không chốt thay ở bất kỳ nhánh nào, kể cả câu "hiển nhiên".
- Không hỏi lại thứ đã có trong code/tài liệu.
- Việc quá 1 phiên → đề xuất kế hoạch chia nhỏ (CLAUDE.md mục 3).

Bắt đầu: dựng nhanh cây quyết định, tính biên đợt đầu, rồi hỏi.
