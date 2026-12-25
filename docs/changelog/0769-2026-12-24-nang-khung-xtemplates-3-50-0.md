# 0769 · Nâng khung X-Templates 3.48.0 lên 3.50.0

Cài thẻ `v3.50.0` (commit `412840ca`) bằng `install.py --harness codex`, đúng cờ của lần cài 3.48.0. Không đổi mã sản phẩm, không đổi quyền trong `.claude/settings.json`.

## Có gì khác khi làm việc

- Hook guard xét thêm lệnh PowerShell và tool MCP chạy lệnh hoặc ghi tệp ở máy.
- Thiếu `python3` hoặc guard hỏng thì hook chặn, chỉ còn lệnh chỉ đọc đơn giản và lệnh khôi phục hàng rào được chạy.
- Hook guard chạy nhanh hơn từ lần mở phiên kế tiếp, vì `session-start.sh` nạp sẵn bytecode đã ghim băm.
- Có lệnh `xt.py find` để tìm yêu cầu của khung bằng lời thường.

## Gộp tay

- Phần riêng của DHCB được giữ trong `_lib.sh`, `session-start.sh` và sáu skill `audit`, `blueprint`, `complete`, `factory`, `ui-design`, `upgrade`. Bản gương `.agents/skills/` được chép lại.
- `auto-format.sh` giữ bản của dự án, vì bản này gọi Prettier trực tiếp chứ không qua `dev-task.sh`.
- `xt.yaml` giữ mọi giá trị cũ, thêm `claude_min_version: 2.1.332`. Khoá này chỉ làm `doctor` cảnh báo khi Claude Code cũ hơn.
- `scripts/claude-hooks.test.ts`: `fence.sh` là thư viện để `source` như `_lib.sh` nên không nằm trong danh sách hook đọc stdin. Có ca mới canh nó không bị nối vào `settings.json`.

## Lùi lại

`git revert` commit nâng. Không cài lại bản cũ, vì cách đó để sót tệp của bản mới.
