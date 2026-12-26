# Kiến trúc điều phối 3 tầng

> Định nghĩa agent ở `.claude/agents/*.md`.
>
> **GIỚI HẠN ĐÃ ĐO** (khung `seeker19110/project-template`, 2026-10-09; changelog `0620`): subagent trong Claude Code
> **không có tool Agent**, nên `coordinator` gọi như subagent không dispatch được worker. **Tầng 2 do PHIÊN CHÍNH đảm
> nhận**; `.claude/agents/coordinator.md` là bản mô tả vai. Trần **5 subagent cùng lúc** mỗi phiên.

## Tầng 1 — Người lập kế hoạch: phiên chính

Phần "nghĩ": không code, không babysit worker.

1. Hiểu yêu cầu; thiếu đặc tả → hỏi bằng `AskUserQuestion`. **Luật cứng:** không tự chế đặc tả, không gắn
   `route:complex` để né hỏi.
2. Đặc tả chi tiết (schema DDL, API, điểm chạm code, tiêu chí).
3. Gắn nhãn `route:` từng việc.
4. Xuất **PLAN.md**.
5. Duyệt kết quả cuối sau báo cáo tổng hợp.

## Tầng 2 — Người điều phối: PHIÊN CHÍNH, theo vai `coordinator`

Phần "chạy", lấy nguyên văn PLAN.md: đồng bộ git → nhánh/worktree mỗi việc → dispatch theo `route:` → nghiệm thu →
`reviewer` soát diff → tích hợp (số migration, rebase) → báo cáo.

**Ranh giới cứng:** không đổi kế hoạch/đặc tả, không tự code, không merge; worker vướng đặc tả → dừng việc đó, báo lên
(không tự vá, không route lại để né).

**Giới hạn đo được (2026-10-12):**

- Một tiêu chí thử tối đa **3 vòng**; vòng 3 đỏ → BLOCKED, báo kèm chẩn đoán (AI_DELIVERY_LOOP §5).
- Worker sửa file ngoài "Điểm chạm" → loại kết quả, không vá hộ.
- Worktree còn thay đổi chưa commit không xoá; dùng lại worktree đã cô lập.
- PR đã bật auto-merge mà CI đỏ → tắt trước khi sửa.

**"Luật chung" dán nguyên vào brief MỌI worker** (worker không thấy hội thoại): ô ⑦ của
`docs/templates/dac-ta-tinh-nang.md`.

## Tầng 3 — Workers (độ phức tạp × độ kín đặc tả)

| `route:`     | Agent                 | Model · effort  | Khi nào                                |
| ------------ | --------------------- | --------------- | -------------------------------------- |
| `complex`    | `complex-implementer` | Opus · high     | Phức tạp, còn chỗ tự quyết trong brief |
| `spec`       | `spec-executor`       | Opus · low      | Phức tạp nhưng đặc tả kín              |
| `standard`   | `standard-worker`     | Sonnet · medium | Việc vừa, đặc tả cụ thể ("coder" cũ)   |
| `mechanical` | `mechanical-worker`   | Haiku           | Cơ học theo mẫu ("mechanical" cũ)      |

**`reviewer` (Sonnet):** hậu kiểm bằng skill `code-review` sau worker, trước khi phiên chính duyệt; không nằm trong bảng
route.

## Sơ đồ luồng

```
Người dùng ─► [Tầng 1] phiên chính (hỏi nếu thiếu đặc tả)
                 │ PLAN.md (đặc tả + route:)
                 ▼
              [Tầng 2] phiên chính (vai coordinator) ─► [Tầng 3] worker
                 │  ◄── reviewer (code-review) ◄── diff
                 ▼
              [Tầng 1] duyệt cuối ─► người dùng
```
