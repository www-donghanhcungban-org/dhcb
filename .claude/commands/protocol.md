---
description: In trạng thái hiện tại của một feature theo AI_DEVELOPMENT_PROTOCOL.md — vai chịu trách nhiệm + việc còn thiếu để chuyển trạng thái
argument-hint: <feature-id hoặc đường dẫn docs/specs/*.md>
---

Đọc `docs/AI_DEVELOPMENT_PROTOCOL.md` (§2.1 điều kiện chuyển, §4 bảng 5 vai) rồi trả lời cho spec `$ARGUMENTS`: đường dẫn file
spec (`docs/specs/2026-09-20-x.md`) hoặc `feature.id` (tìm bằng `rg "id: $ARGUMENTS" docs/specs/`).

## Việc cần làm

1. Tìm spec, đọc dòng `Trạng thái: **XXX**`. Thiếu file/dòng → "spec này chưa tham gia AI_DEVELOPMENT_PROTOCOL (không có header
   `Trạng thái:`)", không suy diễn.
2. **Chạy máy kiểm trước khi kết luận:** `npx tsx scripts/protocol-check.ts`, đọc phần liên quan.
3. In đúng khuôn:

```
Feature: <id> — <name>
Spec: docs/specs/<file>.md
Trạng thái hiện tại: <STATE>
Vai chịu trách nhiệm (theo §4): <vai>
Artifact bắt buộc ở trạng thái này (theo §2.1): <liệt kê>
Đã có / còn thiếu:
  - [✓|✗] <artifact 1> — <bằng chứng hoặc lý do thiếu>
  - [✓|✗] <artifact 2> — ...
protocol-check.ts: <OK | N vi phạm — liệt kê>
Điều kiện để sang trạng thái kế tiếp (<NEXT_STATE>): <điều kiện từ bảng §2.1>
```

4. Spec ở `FAIL` hoặc có `reject:` chưa xử lý (không commit/PLAN.md task giải quyết `ref`) → nêu REJECT, `owner`, trạng thái quay
   về theo §3.6.
5. **Không tự đổi trạng thái hay ghi artifact**, lệnh này chỉ đọc và báo cáo.
