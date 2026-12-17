# Kiểm kê trước khi gỡ bốn môn học

Ngày 2026-12-17, đối chiếu `main` tại `853d0ee3` với bản sửa cục bộ chưa gộp.
[Đặc tả](../specs/2026-12-17-go-bo-bon-mon.md) quy định tiêu chí nghiệm thu.
Các số dưới đây chỉ phản ánh mã nguồn và PostgreSQL thử nghiệm. Chưa truy cập dữ liệu thật.

## Phạm vi phụ thuộc

- `git ls-files packages/subject-{math,physics,chemistry,biology}` trả về 158 tệp,
  lần lượt 74, 26, 38 và 20. Mã môn Toán là `mathematics`. Tên thư mục là `subject-math`.
  Migration 0079 đã đổi mã cũ `math` trong bảng duyệt bài.
- Trình duyệt còn `lib/stemLessonRoutes.ts` nhập cả bốn bộ nạp. Kiểm tra các trang
  `Stem*`, `SubjectDetail`, dữ liệu `stemCurriculum`, thẻ ôn, hoạt ảnh, lớp học trong
  `StartByIntent` và thành phần duyệt bài trước khi gỡ gói. `App.tsx` đã chặn URL cũ
  trong bản cục bộ. `Practice.tsx` vẫn gọi `goToSubjects` cho cả bốn môn ở `/luyen-tap`.
  `HomeUniversalAiBar.tsx` vẫn có nút “Giải Toán & STEM” và ví dụ Toán trong ô nhập.
- Rà `tsconfig.packages.json`, workspace, lockfile, `gen-stem-lesson-index`, `review-status`,
  `review-sync`, `export-review-queue`, `shots-lesson-animations`, `audit-prose` và
  `scripts/lib/s10CandidateFeedback.ts`. Giữ các nhánh dùng cho môn khác. Rà nơi gọi trong
  `core-contracts`, `core-learner`, `core-grading`, `core-ai` và `core-personal` theo chức năng.
  Ví dụ `stem` trong câu hỏi CEFR là đề bài, `programming` thuộc nhóm `stem`.
- Tách riêng nội dung ứng dụng đời sống (`AppliedKnowledge`), chủ đề phòng trí nhớ
  (`memory_palace`) và lịch sử người học tự viết. Không suy ra quyền xóa dữ liệu cá nhân
  từ nhãn `stem_laboratory`, `stem_formula` hoặc từ khóa trong văn bản.

## Nguồn máy chủ

Đã đối chiếu `postgres/schema.sql`, các migration và danh mục hệ thống của DB thử nghiệm.
Không có khóa ngoại từ bảng khác tham chiếu vào sáu bảng đích dưới đây trên DB đó.
Các truy vấn ứng dụng vẫn tạo phụ thuộc dù không có khóa ngoại.

| Nơi lưu                                                            | Phạm vi kiểm kê và phụ thuộc                                                                                                                                                                                                                      |
| ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `platform.completion_evidence`, `platform.completion_state` (0081) | Bằng chứng chỉ thêm và trạng thái suy ra. Lọc riêng từng bảng theo mã môn vì `completion_state` không có CHECK giới hạn bốn môn. Sổ lỗi bốn môn dựng từ bằng chứng. `lifeSynthesisService.ts` đọc cả hai.                                         |
| `public.stem_lesson_reviews` (0078, 0079)                          | Lượt duyệt theo `mon`, có thể có tên, chữ ký và ghi chú. Kiểm cả tệp xuất từ `review-sync.ts`.                                                                                                                                                    |
| `platform.feature_state` (0058)                                    | Chỉ `feature = 'stem_scratchpad'`. Bảo toàn mọi tính năng khác, gồm `cefr_assessment_v1`.                                                                                                                                                         |
| `personal.learner_intent` (0082, 0092)                             | Mảng có thứ tự, CHECK yêu cầu 1–6 phần tử. Hợp đồng Zod chỉ cho phép `grade` khi còn môn trong bốn môn.                                                                                                                                           |
| `english.learning_progress` (0083 cho phiên bản)                   | SRS dùng chung, `public.learning_progress` là view. Bộ lọc trong `api/core/progress.ts` không bao phủ truy vấn trực tiếp của `companionTools.ts`, `learningReadModelService.ts`, `emailReminders.ts` và `api/core/push.ts`. Kiểm cả báo cáo tuần. |

**Phải đối soát trước khi mất bằng chứng.** `apps/server/src/api/_lib/referral.ts` xét lượt đạt
`stem_lesson_check` do máy chủ chấm hoặc bài thi CEFR đã xác minh. Người đạt bài trước khi
xác minh email cũng có thể còn lượt mời chờ. Truy vấn dưới đếm cả nhóm này, chưa kết luận
đủ điều kiện. Không chạy hàm cấp thưởng trong kiểm kê. Đối chiếu `accountErasureService.ts`
trước khi thay đổi vòng đời bảng.

**Đối chứng cần giữ.** `english.mistakes` nhận `english` theo API và migration 0084.
`programming.lesson_progress`, mục tiêu, thành tích, lịch sử đồng bộ và biên nhận phải còn
nguyên. `sync_receipts` hiện không lưu bản gộp SRS trong phản hồi tiến độ. Kiểm ngoại lệ
và `sync_conflicts` trước khi kết luận. Không sửa sổ hạn mức, lượt dùng, thưởng hoặc thanh toán.

## Truy vấn chỉ đọc trước và sau từng đợt

Chạy trong DB thử nghiệm đã áp đủ migration. Một dòng kết quả cho mỗi chỉ số, không trả
danh tính, nội dung bài hay câu trả lời. Các dòng `stop_*` khác 0 cần được phân loại trước
khi xử lý. Giữ nguyên khóa SRS chưa rõ nguồn. Mẫu thẻ theo `lib/stemSrs.ts` gồm mã môn,
mã bài và chỉ số nguyên không âm. Không lấy toàn bộ tiền tố `stem:` làm điều kiện xóa.

```sql
begin transaction isolation level repeatable read read only;
with retired(id) as (
  values ('mathematics'), ('physics'), ('chemistry'), ('biology')
), intents as (
  select subject_ids, grade,
    array(select id from unnest(subject_ids) with ordinality as s(id, pos)
          where id in ('english', 'programming') order by pos) as kept
  from personal.learner_intent
  where subject_ids && array(select id from retired)
), cards as (
  select k, lower(k) ~ '^stem:(mathematics|physics|chemistry|biology):[a-z0-9-]+:[0-9]+$' as target
  from english.learning_progress p
  cross join lateral jsonb_object_keys(
    case when jsonb_typeof(p.srs) = 'object' then p.srs else '{}'::jsonb end
  ) as keys(k)
), evidence as (
  select user_id, evidence_kind, activity_kind, passed, total
  from platform.completion_evidence where subject_id in (select id from retired)
), usage_rows as (
  select subject from public.daily_usage
  union all select subject from public.free_daily_credit
  union all select subject from public.companion_pending_usage
  union all select subject from public.subject_limits
)
select 'evidence' as metric, count(*) as n from evidence
union all select 'state', count(*) from platform.completion_state where subject_id in (select id from retired)
union all select 'reviews', count(*) from public.stem_lesson_reviews where mon in (select id from retired)
union all select 'scratchpad', count(*) from platform.feature_state where feature = 'stem_scratchpad'
union all select 'intent_mixed', count(*) from intents where cardinality(kept) > 0
union all select 'intent_only', count(*) from intents where cardinality(kept) = 0
union all select 'intent_grade', count(*) from intents where grade is not null
union all select 'cards', count(*) from cards where target
union all select 'control_cards', count(*) from cards where not target
union all select 'control_programming', count(*) from programming.lesson_progress
union all select 'stop_srs_shape', count(*) from english.learning_progress where jsonb_typeof(srs) <> 'object'
union all select 'stop_srs_key', count(*) from cards where lower(k) like 'stem:%' and not target
union all select 'stop_intent', count(*) from personal.learner_intent i
  where array_ndims(subject_ids) <> 1
     or cardinality(subject_ids) <> (select count(distinct x) from unnest(i.subject_ids) x)
     or (grade is not null and not (subject_ids && array(select id from retired)))
union all select 'stop_mistakes', count(*) from english.mistakes where subject_id <> 'english'
union all select 'stop_sync', count(*) from public.sync_conflicts
union all select 'stop_receipts', count(*) from public.sync_receipts
  where response ?| array['srs','merged']
union all select 'stop_usage', count(*) from usage_rows where subject in (select id from retired)
union all select 'stop_referrals', count(*) from public.referrals r
  where rewarded_at is null and reward_blocked_at is null and exists (
    select 1 from evidence e where e.user_id = r.referee_id
      and e.evidence_kind = 'server_graded' and e.activity_kind = 'stem_lesson_check'
      and e.passed and e.total > 0
  )
order by metric;
commit;
```

Đếm lại chưa đủ để chứng minh bảo toàn. So sánh theo người dùng và khóa chính trong môi trường
cô lập, đối chiếu cả giá trị thẻ giữ lại, thứ tự môn, trường tùy chọn, phiên bản, các cột CEFR
và các hàng không thuộc phạm vi. Chỉ xuất số lượng sai lệch. Nếu có dữ liệu ngoài hợp đồng
thì cần đối chiếu với bộ đọc phiên bản cũ trước khi cho phép ghi.

### Thử trên PostgreSQL 16.16

Dựng DB trống trong Docker với 101 migration qua `npm run migrate:pg`. Cả 18 chỉ số bằng 0.
Thử lại với ba tài khoản giả và các trường hợp sau.

| Dữ liệu thử                                                                                                                                                             | Kết quả quan sát                                                                                                                         |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| A chọn Vật lí, Lập trình, Sinh học, Tiếng Anh, Toán (lớp 8). B chỉ chọn Hoá học (lớp 10). C chỉ chọn Tiếng Anh.                                                         | `intent_mixed=1`, `intent_only=1`, `intent_grade=2`. Phép chiếu theo thứ tự cho A là `{programming,english}`, B rỗng, C giữ `{english}`. |
| A có một lượt đạt Vật lí, hai trạng thái Vật lí và Lập trình, một nháp, một trạng thái CEFR, một bài Lập trình. Có một lượt duyệt và một giới thiệu A chưa được thưởng. | `evidence`, `state`, `reviews`, `scratchpad`, `control_programming`, `stop_referrals` đều bằng 1.                                        |
| Bốn thẻ thuộc bốn môn, gồm một khóa viết hoa. Ba thẻ từ vựng, ngữ pháp, lập trình. Một khóa `stem:unknown:x:0` và một kho sai kiểu `[]`.                                | `cards=4`, `control_cards=4` (bao gồm khóa chưa rõ), `stop_srs_key=1`, `stop_srs_shape=1`. Các chỉ số khác bằng 0.                       |

Sao lưu bằng `pg_dump -Fc`, phục hồi bằng `pg_restore --exit-on-error` vào DB trống thứ hai.
Cả 18 chỉ số khớp. Giá trị băm đối chiếu các dòng JSONB sắp xếp của sáu bảng đích cùng
`programming.lesson_progress` và `public.referrals` khớp trước và sau phục hồi. Đây là phép thử
kiểm kê và phục hồi dữ liệu giả. Chưa chạy migration dọn dữ liệu.

## Trình duyệt, đồng bộ và bản sao

Các tệp sau nằm trong `apps/dhcb/src/lib/` trừ khi ghi khác.

| Nơi lưu                                                       | Rủi ro và cách xác minh                                                                                                                                                                                                                                                                                                          |
| ------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `storageKeyPrefixes.ts`, `stemEvidence.ts`                    | `dhcb_evidence_<uid>`, `dhcb_evidence_state_<uid>`, `dhcb_evidence_pending_<uid>` có tiền tố chồng nhau. So khóa đầy đủ, kiểm chủ và mã môn trong từng bản ghi. Hàng đợi có câu trả lời thô.                                                                                                                                     |
| `intent/learnerIntentStore.ts`, `learningSession.ts`          | `dhcb_intent_<uid>`, `dhcb_lsession_v1_<kind>:<id>_<subjectId>_<contentId>` và `memorySessions`. Phiên hết hạn sau 7 ngày, kiểm cả phiên chưa hết hạn. Dựng lại khóa từ dữ liệu đã kiểm tra để so khớp.                                                                                                                          |
| `srs.ts`, `offlineSrsStore.ts`                                | `memCache`, `srs_<uid>`, IndexedDB `gia-su-srs-db` có `srs_cards` theo uid và `offline_queue` theo id với chỉ mục uid. Kiểm `word` của từng lượt. Khi localStorage rỗng, `syncSrsFromIndexedDB` có thể nạp lại cả kho cũ.                                                                                                        |
| `syncOutboxStorage.ts`, `progressSync.ts`, `guestProgress.ts` | `dhcb_sync_outbox_<uid>` có loại english, programming, evidence. Loại english đọc bản chụp lúc gửi. Giữ `dhcb_sync_version_<uid>`, biên nhận và thao tác hai môn còn lại. Kiểm lúc kéo, xung đột, đổi tài khoản và hợp nhất khách.                                                                                               |
| `apps/dhcb/public/sw.js`                                      | `gia-su-shell-v2` giữ HTML và JS cũ, `gia-su-data` giữ dữ liệu tĩnh qua lần phát hành. Đối chiếu manifest và tài nguyên của từng bản dựng. Không xóa toàn bộ cache dùng chung.                                                                                                                                                   |
| Máy chủ và bản sao                                            | [Hướng dẫn sao lưu](../setup-postgresql-vps.md) mục 7 minh họa cron ở `/var/backups` với `-mtime +7`. `scripts/backup-pg-to-r2.ts` dùng `pg-backups/`, `BACKUP_KEEP_DAYS` mặc định 30, giá trị 0 tắt tự xóa. Cần xác nhận cấu hình thực tế, bản sao độc lập, bản xuất, nhật ký, cache trung gian và thời hạn với người vận hành. |

Chưa có bằng chứng về trạng thái của thiết bị không kết nối lại, dữ liệu ở origin
`hoc-tap.` cũ, bản sao ngoài hệ thống hoặc lịch hết hạn thực tế. Các nguồn này phải được
ghi riêng khi nghiệm thu. Không có quyền truy cập các nguồn đó trong vòng kiểm kê này.
