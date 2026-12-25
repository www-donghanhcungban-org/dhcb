# Runbook Triển Khai Production & Migration Cho Đồng Hành Platform V2

**Phiên bản áp dụng:** Platform V2 (V2-01 đến V2-20)  
**Ngày hiệu lực:** 2026-08-17  
**Mục tiêu:** Hướng dẫn triển khai an toàn, bảo đảm tính toàn vẹn dữ liệu, zero-downtime reload và quy trình rollback khẩn cấp cho toàn bộ 13 PostgreSQL schemas trên VPS.

---

## 1. Kiến Trúc & Danh Sách Schemas Platform V2

Platform V2 bổ sung 6 schemas chuyên biệt mới trên PostgreSQL tự host:

| Schema     | Vai trò                                                | Bảng chính                                                                                                                                                                                                   |
| ---------- | ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `personal` | Personal World Model, Life Graph, Policies, Automation | `persons`, `personal_facts`, `consent_grants`, `personal_policies`, `life_graph_nodes`, `life_graph_edges`, `memory_records`, `proposed_actions`, `decision_records`, `automation_grants`, `action_receipts` |
| `career`   | Quản lý lộ trình sự nghiệp & kinh nghiệm               | `career_profiles`, `career_experiences`, `career_goals`                                                                                                                                                      |
| `work`     | Không gian làm việc, dự án & biên bản họp              | `projects`, `tasks`, `meetings`, `documents`                                                                                                                                                                 |
| `startup`  | Quản lý dự án khởi nghiệp & kiểm chứng giả thuyết      | `ventures`, `problems`, `hypotheses`, `evidence`                                                                                                                                                             |
| `life`     | Kế hoạch cuộc sống, thói quen & sức khỏe               | `plans`, `habits`, `habit_logs`, `wellbeing_checks`, `growth_milestones`                                                                                                                                     |
| `platform` | Nhật ký vận hành nền tảng & audit quyền riêng tư       | `person_erasure_log`                                                                                                                                                                                         |

_Các schema gốc (`public`, `english`) tiếp tục phục vụ ứng dụng học tiếng Anh như cũ mà không bị gián đoạn._

---

## 2. Quy Trình 4 Giai Đoạn Triển Khai (4-Phase Deployment Protocol)

```mermaid
graph TD
  A[Phase 0: Pre-Flight Checklist] --> B[Phase 1: Database Snapshot to R2]
  B --> C[Phase 2: Automated Rollout & Migrations]
  C --> D[Phase 3: Smoke Tests & Evals]
  D -->|Pass| E[Triển khai Hoàn tất]
  D -->|Fail| F[Phase 4: Rollback & Recovery]
```

---

### Phase 0 — Pre-Flight Checklist (Kiểm tra trước khi triển khai)

1. **Kiểm tra môi trường VPS**:
   ```bash
   node -v   # Phải >= v22.0.0
   npm -v
   pm2 status
   ```
2. **Kiểm tra dung lượng đĩa & RAM**:
   ```bash
   df -h /
   free -m
   ```
3. **Kiểm tra tính an toàn của các migration files**:
   ```bash
   npm run migrate:verify
   ```

---

### Phase 1 — Database Snapshot & Backup lên Cloudflare R2

Trước khi chạy bất kỳ thay đổi nào, thực hiện snapshot toàn bộ cơ sở dữ liệu lên Cloudflare R2:

```bash
# Trong shell root (`sudo -i`) — backup:r2 chỉ đưa lên dump đã có, nên tạo dump mới trước:
# (ghi ra .part, kiểm xong mới đổi tên: pg_dump lỗi thì không để lại dump rỗng trong thư mục sao lưu)
(
  set -o pipefail
  f=/var/backups/dhcb_truoc-deploy-$(date +%Y%m%d-%H%M).sql.gz
  sudo -u postgres pg_dump dhcb | gzip > "$f.part" && gzip -t "$f.part" && mv -f "$f.part" "$f" \
    && echo "Dump xong: $f"
)
```

Thấy dòng `Dump xong: …` mới làm tiếp. Không thấy thì sửa lỗi `pg_dump`, xoá file `.part` rồi chạy lại.

```bash
# Giữ nguyên cặp ngoặc: bỏ nó đi thì passphrase theo shell này vào môi trường app ở Phase 2.
(
  set -a; . /root/.dhcb-cron-env; set +a
  cd /var/www/dhcb && npm run backup:r2 -- --require-encryption
)
```

_Xác nhận màn hình có dòng `Upload dhcb_truoc-deploy-….sql.gz.enc … xong.` và `✅ Hoàn tất`._ Xong thì
`exit` khỏi shell root: Phase 2 chạy bằng user sở hữu thư mục app và PM2 (máy Oracle hiện tại: kiểm bằng
Bước 0 ở `docs/setup-postgresql-vps.md` mục 7.2).

---

### Phase 2 — Automated Rollout & Zero-Downtime Reload

Thực hiện triển khai code mới và áp dụng migrations:

```bash
cd /var/www/dhcb
bash scripts/deploy.sh
```

**Các bước tự động của `deploy.sh`**:

1. Đồng bộ git: `git reset --hard origin/main`
2. Dọn sạch build cache: `rm -rf dist`
3. Cài đặt dependencies: `npm ci`
4. Áp dụng migrations tự động: `npm run migrate:pg` (thực thi các file từ `0041` đến `0052`)
5. Build production bundles: `npm run build` (bao gồm `english` và `apps/hub`)
6. Reload PM2 cluster zero-downtime: `bash scripts/pm2-reload.sh`

---

### Phase 3 — Post-Deployment Verification & Smoke Tests

Chạy kiểm tra sức khỏe và các endpoint đa domain:

1. **Kiểm tra Health Endpoint**:
   ```bash
   curl -s https://en-vi.donghanhcungban.com/api/health
   # Kỳ vọng: {"status":"ok", ...}
   ```
2. **Kiểm tra Hub Apex Host Routing**:
   ```bash
   curl -s -H "Host: donghanhcungban.com" http://localhost:3001/ | grep -o "<title>[^<]*</title>"
   ```
3. **Chạy bộ kiểm thử tự động V2 Audit**:
   ```bash
   npm run eval:v2:audit
   ```
   _Yêu cầu 8/8 Acceptance Criteria PASSED (100%)._

---

## 3. Quy Trình Xử Lý Sự Cố & Rollback Khẩn Cấp (Phase 4)

Nếu phát hiện lỗi nghiêm trọng sau khi triển khai:

### 1. Rollback Code & PM2

⚠️ **Lùi về commit trước changelog 0776 thì tắt `backup:r2` trước.** Mã cũ không biết cờ
`--require-encryption`: nó bỏ qua cờ và đưa bản **rõ** lên R2 mỗi đêm mà vẫn báo `✅`. Thêm `#` vào đầu dòng
`backup:r2` trong crontab của root (hoặc trong `/root/backup-all.sh`) trước khi `git checkout`, hay trước khi
merge bản revert (merge vào `main` là triển khai). Trong lúc tắt chỉ còn dump trên máy, nên bật lại ngay khi đã
quay về mã mới.

Kiểm commit có trước 0776 không: `git show <commit-id>:scripts/lib/backupCrypto.ts` báo không có tệp. Với
commit đó, `restore:r2` cũng không đọc được bản `.enc` và báo nhầm là file hỏng. Nếu có thể phải khôi phục cơ
sở dữ liệu, tải và giải mã **trước khi** `git checkout` (trong shell root, ở thư mục app):

```bash
(
  set -a; . /root/.dhcb-cron-env; set +a
  npm run restore:r2 -- --download --key <tên-file> --out /root/truoc-khi-lui.sql.gz
)
```

Sau đó ở mục 2 thay `--key <tên-file>` bằng `--from-file /root/truoc-khi-lui.sql.gz`. Dump rõ còn trong
`/var/backups` cũng dùng được với `--from-file`. Xong việc thì xoá `/root/truoc-khi-lui.sql.gz`.

```bash
git checkout <commit-id-trước-đó>
npm ci
npm run build
pm2 reload ecosystem.config.cjs
```

### 2. Khôi phục Cơ Sở Dữ Liệu từ Snapshot R2 (nếu có lỗi schema/dữ liệu)

Chọn bản cần dùng trước, khi app còn chạy (ở thư mục app):

```bash
npm run restore:r2 -- --list
```

Dừng app **trước** khi khôi phục: app còn ghi thì dữ liệu mới bị mất, và kết nối đang mở làm lệnh xoá database thất
bại. Lệnh `pm2` chạy bằng user sở hữu PM2, không phải root nếu PM2 chạy bằng user khác:

```bash
pm2 stop dhcb
```

Trong shell root (`sudo -i`), khôi phục đúng bản đã chọn. Lệnh này **XOÁ và tạo lại** database `dhcb`; bản `.enc` cần
`ENV_BACKUP_PASSPHRASE`; cần `RESTORE_PSQL_URL` (chi tiết: `docs/ke-hoach-khoi-phuc-su-co-server.md` mục 3.9):

```bash
(
  set -a; . /root/.dhcb-cron-env; set +a
  cd /var/www/dhcb && npm run restore:r2 -- --restore-into dhcb --key <tên-file> --yes
)
```

Thấy `✅ Khôi phục xong` thì `exit` khỏi shell root và mở lại app:

```bash
pm2 start dhcb
curl -s http://localhost:3001/api/health   # phải là {"status":"ok", ...}
```

Lệnh khôi phục báo lỗi **trước** dòng `Xoá + tạo lại database` thì database còn nguyên: mở lại app được ngay. Lỗi
**sau** dòng đó thì coi như database trống hoặc nạp dở: giữ app dừng, sửa nguyên nhân rồi chạy lại khối khôi phục
(`is being accessed by other users` là còn tiến trình đang nối vào database, chưa xoá gì).

---

## 4. Bảng Kiểm Tra Hoàn Tất Triển Khai (Sign-Off Checklist)

- [ ] `npm run migrate:verify` xanh 100%.
- [ ] Snapshot R2 tạo thành công trước khi deploy.
- [ ] 52 migrations áp dụng thành công không có lỗi syntax/FK.
- [ ] PM2 reload trong cluster mode không gián đoạn kết nối.
- [ ] `curl /api/health` trả status `ok`.
- [ ] Hub (`donghanhcungban.com`) và English App (`en-vi.donghanhcungban.com`) truy cập bình thường.
- [ ] `npm run eval:v2:audit` đạt 8/8 criteria.
