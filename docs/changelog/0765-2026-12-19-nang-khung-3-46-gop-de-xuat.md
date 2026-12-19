# 0765 · Nâng khung X-Templates 3.40.0 → 3.46.0: gộp các bản đề xuất

Ngày 19/12/2026 · PR #1599 (thử canary) · [0764](0764-2026-12-19-giu-uu-dai-con-han.md)

Công cụ nâng cấp không ghi đè file dự án đã tuỳ biến mà ghi bản mới ra `*.xtemplates-new`. Đợt này gộp
các bản đó để CI xanh và `xt.py doctor` hết cảnh báo "chưa gộp".

## Đã làm

- Năm skill `api-contract`, `autopilot`, `factory`, `ui-design`, `ui-verify`: lấy nội dung mới của khung;
  riêng `factory` giữ phần DHCB (dòng "Tiếp tục DHCB", lệnh `npm`, bước build/preview/e2e). Bản gương
  `.agents/skills/` trùng từng byte.
- `scripts/skills-mirror.test.ts`: thêm bốn đường dẫn do `/factory` tự tạo khi chạy vào
  `DUONG_DAN_SKILL_TAO_RA` (không nới điều kiện kiểm).
- Bốn workflow của khung (`pr-steward`, `release-tag`, `xt-field`, `xt-upgrade`) được Prettier format; cây
  YAML trước và sau giống hệt.
- `.claude/hooks/session-start.sh`: dùng bản của khung. Bản vá riêng `cat >/dev/null` (TRAPS mục 17) không
  còn cần vì bản khung đọc hết stdin ở dòng `payload="$(cat)"`; `scripts/claude-hooks.test.ts` vẫn đạt.

## Quyết định (tự duyệt, mục 12)

- **Giữ `CLAUDE.md`, `AGENTS.md`, `.github/workflows/ci.yml` của dự án, bỏ bản đề xuất.** Bản đề xuất là mẫu
  chung (ô `[ĐIỀN]`, CI khung); file dự án đầy đủ hơn và CI được `ci-workflow-policy.test.ts` canh. Đường lùi:
  lấy lại bản mẫu từ tag `v3.46.0` của khung.
- Mục `permissions` (PC-02), ruleset nhánh chính (PC-05), `merge_autonomy` L3 → L4, ghim model agent, sandbox
  và PROGRESS.md quá 8 800 ký tự KHÔNG đổi ở đây: là chính sách của chủ dự án, hoặc đổi cài đặt GitHub, hoặc
  mâu thuẫn quy trình đang dùng (`rm -rf packages/*/dist` ở CLAUDE.md mục 8 sẽ bị deny `rm -rf`).

## Còn mở

- Xoá `.claude/hooks/session-start.sh.xtemplates-new` (guard chặn xoá file trong `.claude/hooks/` qua Bash);
  chạy `git rm .claude/hooks/session-start.sh.xtemplates-new`. Chưa xoá thì `xt.py doctor` còn 1 lỗi cứng.
