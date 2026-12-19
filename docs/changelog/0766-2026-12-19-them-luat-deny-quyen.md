# 0766 · Thêm luật deny cho lệnh và file nhạy cảm

Ngày 19/12/2026 · PR chưa có số · liên quan đợt nâng khung ở PR #1599 (nhật ký 0765 nằm trên nhánh đó)

Bản thử nâng khung 3.46.0 (PR #1599) có lệnh mới `xt.py perm-check`; nó báo `permissions.deny` thiếu
tám luật. Việc này tách ra nhánh riêng từ `main` để không mất theo nếu PR #1599 bị đóng (PR đó là thử
nghiệm, `merge-check` trả WAIT). Sáu luật được thêm; hai luật `rm -rf` bị bỏ (xem Quyết định).

## Đã làm

`.claude/settings.json`, `permissions.deny` thêm sáu luật (chỉ thắt chặt):

- `Bash(sudo *)`
- `Read(**/*.pem)`, `Read(**/*.key)`, `Read(**/*id_rsa*)`
- `Bash(git push --force *)`, `Bash(git push -f *)` (dạng viết có dấu cách; dạng `:*` đã có từ trước)

## Quyết định (tự duyệt, mục 12; chủ dự án cho phép quyết các việc còn lại)

- **Không đổi `allow` và `ask`.** Thêm `Bash` vào `allow` hay bỏ `ask` là nới quyền; `Bash(gh pr merge:*)` còn
  trong `ask` để merge vẫn do người xác nhận (AGENTS.md: không merge khi chưa được yêu cầu).
- **Không thêm luật `deny` nào cho `rm -rf`** (`Bash(rm -rf /*)`, `Bash(rm -rf ~*)` mà `perm-check` đòi):
  `scripts/agent-config-security.test.ts` cấm mọi luật `deny` dạng `Bash(rm …)` vì CLAUDE.md mục 8 yêu cầu
  `rm -rf packages/*/dist dist dist-server` trước lần push cuối. Chính sách dự án thắng mẫu của khung.
  `perm-check` sẽ còn báo thiếu hai luật này. Chưa kiểm hook `guard.py` có chặn `rm -rf /` hay `rm -rf ~` hay
  không; nếu cần chắc, thêm ca thử vào `scripts/claude-hooks.test.ts`.
- **Không áp ruleset GitHub** (thêm check `gitleaks`, bật `strict`): `strict` mâu thuẫn quyết định
  27/08/2026 của chủ dự án (đã tắt "require branches up to date"); đổi ruleset là cài đặt GitHub cần admin.
- **Giữ `merge_autonomy: L3`** (L4 cần phê duyệt quản trị), model ghim của agent (phân việc theo CLAUDE.md
  mục 3) và chưa bật sandbox (môi trường WSL).
- **PROGRESS.md (10.423 ký tự > 8.800) và thứ tự mục** theo kiểm tra của khung: chưa đổi ở đây; cấu trúc hiện
  tại do `CLAUDE.md` mục 3 quy định và hook `report-status.sh` đọc trực tiếp.

## Kiểm chứng

- `scripts/claude-hooks.test.ts`, `scripts/ci-workflow-policy.test.ts`: 128 test đạt; `npm run check:docs` đạt.
- Chưa chạy được `perm-check` trên `main` (bản khung 3.40.0 chưa có lệnh này).
