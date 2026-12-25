# Cảnh báo sự cố tới chủ dự án qua thư

**Ngày** 25/12/2026 · **Trạng thái:** Approved for implementation (chủ dự án duyệt ngày 25/12/2026)

## 0. Một câu

Khi AI chính bị từ chối, mọi AI hỏng, chi phí AI vượt ngưỡng hoặc bản sao lưu quá cũ, máy chủ tự gửi thư cho
chủ dự án, không cần ai xem nhật ký. Khoá AI chính bị từ chối hoặc vượt ngưỡng chi phí: trong khoảng 6 phút. Lỗi AI
khác: sau khi đã kéo dài 30 phút. Bản sao lưu: trong khoảng một giờ.

## 1. Vì sao sự cố kéo dài 8 ngày mà không ai biết

Đọc mã trước đợt này, `/api/admin-feature-status`:

| Câu hỏi                | Trả lời từ mã                                                                                                                                                              |
| ---------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Khi AI hỏng nó làm gì? | Ghi một dòng `feature_status_checks` và một dòng nhật ký `FEATURE_STATUS_DEGRADED`. Vẫn trả HTTP 200.                                                                      |
| Có gửi thư không?      | Không. Không có người nhận nào được khai ở đâu.                                                                                                                            |
| Ai chạy nó?            | Không gì trong ứng dụng. Chỉ chạy khi admin bấm nút hoặc cron trên máy chủ gọi vào. Dòng cron nằm ngoài repo, phải thêm tay ở mỗi máy mới, và vứt kết quả vào `/dev/null`. |
| Có biết hết số dư?     | Không. Lời gọi liệt kê model vẫn thành công khi hết số dư.                                                                                                                 |
| Bộ đếm lỗi AI?         | `ai_anthropic_status_*` nằm trong RAM từng tiến trình, mất khi khởi động lại, chỉ đếm ở `/api/agent`, và không nơi nào đọc ra. `AI_DAILY_BUDGET_USD` chỉ ghi một dòng log. |

Nên dù cron có chạy đủ, sự cố vẫn không tới được chủ dự án. Cron có mặt trên máy mới hay không thì không biết
được từ mã.

## ① Phạm vi

**LÀM:** bốn loại sự cố ở mục 0; một thư khi bắt đầu, nhắc tối đa mỗi 24 giờ, một thư khi hồi phục; hiện sự cố
đang mở và lần kiểm cuối trong mục "Trạng thái tính năng" có sẵn của `/admin-s`; lệnh `npm run alert:test`.

**KHÔNG LÀM:**

- Không báo khi cả máy chủ, PostgreSQL hoặc đường gửi thư cùng chết: bộ kiểm nằm trong ứng dụng nên chết theo.
  Muốn phủ ca này phải có dịch vụ theo dõi từ bên ngoài, là quyết định riêng.
- Không gọi AI trả tiền để kiểm. Không tự đổi khoá, tự nạp tiền hay tự chạy sao lưu.
- Không chứng minh bản sao lưu khôi phục được, chỉ kiểm bản mới nhất có đủ mới không.
- Không đếm giọng nói (Gemini Live, TTS, STT), embedding và nhận diện ảnh; chỉ đếm lượt sinh văn bản.
- Không thấy một nhiệm vụ hỏng hẳn khi nhiệm vụ khác cùng nhóm model vẫn chạy tốt (ví dụ chấm bài hỏng mà Bạn Đồng
  Hành đông người dùng), nếu tỉ lệ lỗi chung của nhóm dưới 50%.
- Không báo nhóm có dưới 5 lượt lỗi trong 7 ngày: quá ít để phân biệt với lỗi lẻ.
- Không chắc báo được nhóm có dưới 5 lượt lỗi mỗi giờ mà vẫn xen lượt chạy được, kể cả khi phần lớn lượt bị lỗi
  (ví dụ cứ 4 lượt lỗi thì 1 lượt được, 15 phút một lượt). Lỗi rơi ngẫu nhiên thì thường vẫn có lúc đủ 5 lượt liền.
- "Toàn bộ AI" xét gộp mọi nhóm model của Claude, nên có thể còn mở dù vẫn có nơi trả lời được: một nhóm hỏng làm quá
  nửa số lượt Claude bị lỗi, trong khi AI dự phòng cũng hỏng hoặc không được gọi tới. Khi đó loại này còn nhắc mỗi 24
  giờ, và nếu mọi AI lại cùng sập thì không có thư bắt đầu mới. Thư của loại "AI chính" vẫn nêu đúng nhóm hỏng.
- Không theo dõi riêng Groq, Gemini, TTS, SePay, bản sao `.env` và bản sao hệ thống.
- Mục Ưu đãi chỉ tính nhà cung cấp có trả lời hay không: câu trả lời bị cắt hoặc rỗng vẫn tính là được. Gemini trả về
  chỉ có khoảng trắng cũng vậy.

## Phương án

| Phương án                                                           | Được                                                                      | Mất                                                                       |
| ------------------------------------------------------------------- | ------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| **A. Ứng dụng tự kiểm, khoá và trạng thái trong PostgreSQL (chọn)** | Chạy ngay khi ứng dụng chạy, máy mới không phải cài gì; thấy lượt AI thật | Chết cùng ứng dụng                                                        |
| B. Cron trên máy chủ gọi endpoint có sẵn, thêm gửi thư              | Ít mã hơn                                                                 | Đúng điểm đã hỏng: phải nhớ thêm cron ở máy mới; không thấy lỗi hết số dư |
| C. Dịch vụ theo dõi bên ngoài                                       | Phủ cả ca máy chủ chết                                                    | Thêm dịch vụ và tài khoản; không thấy lỗi AI bên trong nếu không mở API   |

Chọn A. Thêm C sau nếu chủ dự án muốn phủ ca máy chủ chết; hai cách không cản nhau.

## ② Điểm chạm

| Việc | Đường dẫn file                                                      | Ghi chú                                                           |
| ---- | ------------------------------------------------------------------- | ----------------------------------------------------------------- |
| Thêm | `packages/core-ai/providerHealth.ts`                                | Đếm kết quả thật của từng lượt gọi AI, mỗi phút cộng dồn vào CSDL |
| Sửa  | `packages/core-ai/anthropicClient.ts`                               | Ghi kết quả                                                       |
| Sửa  | `packages/core-ai/anthropicToolLoop.ts`                             | Ghi kết quả                                                       |
| Sửa  | `packages/core-ai/chatProviders.ts`                                 | Ghi kết quả                                                       |
| Sửa  | `packages/core-ai/geminiApi.ts`                                     | Ghi kết quả                                                       |
| Sửa  | `packages/core-ai/aiConfig.ts`                                      | Mỗi nhiệm vụ mang theo bậc model                                  |
| Sửa  | `apps/server/src/offers/scan.ts`, `apps/server/src/offers/guide.ts` | Ghi kết quả hai lời gọi thẳng SDK                                 |
| Thêm | `apps/server/src/api/_lib/opsAlertRules.ts`                         | Luật thuần: đánh giá, mở/đóng sự cố, thư tới hạn, lời thư         |
| Thêm | `apps/server/src/api/_lib/opsAlerts.ts`                             | Giành lượt, đọc số liệu, gửi thư, trạng thái cho `/admin-s`       |
| Thêm | `apps/server/src/opsAlertJob.ts`                                    | Nhịp mỗi phút                                                     |
| Sửa  | `apps/server/src/server.ts`                                         | Bật nhịp ở mọi tiến trình khi `NODE_ENV=production`               |
| Sửa  | `apps/server/src/api/_lib/featureStatusChecks.ts`                   | Tách lời gọi liệt kê model để dùng chung                          |
| Sửa  | `apps/server/src/api/admin/admin-feature-status.ts`                 | GET trả thêm `alerts`                                             |
| Thêm | `apps/dhcb/src/components/admin/OpsAlertSummary.tsx`                | Khối cảnh báo trong màn có sẵn                                    |
| Sửa  | `apps/dhcb/src/components/admin/AdminFeatureStatusPanel.tsx`        | Gắn khối trên                                                     |
| Thêm | `postgres/migrations/0101_ops_alerts.sql`                           | Ba bảng mới                                                       |
| Thêm | `scripts/ops-alert-test.ts`                                         | `npm run alert:test`                                              |

## ③ Quy tắc

Kiểm mỗi 5 phút. Không có bằng chứng mới thì giữ nguyên trạng thái, không bao giờ coi là hồi phục.

**Sáu điều luôn phải đúng** (mỗi điều có bảng ca thử trong `opsAlertRules.test.ts`):

- (a) hỏng kéo dài thì luôn có thư, kể cả khi lời gọi kiểm khoá vẫn được chấp nhận;
- (b) hết sự cố thì đóng và không nhắc nữa;
- (c) lỗi chớp nhoáng hoặc lượt lỗi lẻ thì không gửi thư;
- (d) tối đa vài thư mỗi ngày cho mỗi loại;
- (e) thư chỉ nói điều đã thấy, nêu nhóm nào hỏng và giờ lỗi cuối thật;
- (f) không ai dùng AI thì không báo sai.

| Sự cố      | Mở khi                                                                                                                                                                                      | Hết khi                                                                                    |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| AI chính   | thiếu khoá, hoặc một nhóm model hỏng (xem dưới)                                                                                                                                             | mọi nhóm đã gây sự cố đều chạy lại được (xem dưới), và đã yên đủ lâu                       |
| Toàn bộ AI | không có khoá AI nào; hoặc kể từ lượt được gần nhất của bất kỳ bên nào, mọi bên đã cấu hình đều có các lượt lỗi trải ≥ 10 phút (không tính mục Ưu đãi và lời gọi kiểm khoá)                 | ít nhất một bên đã chạy lại được, theo cùng luật với một nhóm (xem dưới), và đã yên đủ lâu |
| Chi phí AI | tổng ngày (giờ Việt Nam) ≥ `AI_DAILY_BUDGET_USD`                                                                                                                                            | dưới ngưỡng, thường là khi sang ngày mới; bỏ trống biến thì đóng ngay, không gửi thư       |
| Bản sao    | bản mới nhất trong `pg-backups/` trên R2 cũ hơn 36 giờ (`BACKUP_MAX_AGE_HOURS`); không có bản nào; thiếu cấu hình hoặc R2 lỗi quá 2 giờ kể từ lần đọc được gần nhất → báo "KHÔNG KIỂM ĐƯỢC" | có bản đủ mới                                                                              |

**Một lượt** là một lần cần câu trả lời ở một nhà cung cấp, ghi theo kết quả cuối, giống nhau cho Claude, Groq và
Gemini. Các lần thử bên trong không đếm riêng: Groq thử khoá hoặc model khác trong bể, thư viện tự gọi lại, từng bước
của vòng công cụ Bạn Đồng Hành. Đếm theo lần thử thì một khoá hỏng trong bể đã đủ thành "lỗi quá nửa" dù ai cũng được
trả lời. Trả lời rỗng là lỗi. Chưa có khoá Groq thì không ghi.

**Lỗi đọc R2:** một lượt lỗi lẻ không gửi thư, kể cả ở lần kiểm đầu tiên hay khi đang có sự cố bản sao cũ: chỉ báo khi
lượt ngay trước cũng lỗi và lần đọc được gần nhất (dù thấy bản mới hay cũ) đã quá 2 giờ. Chưa đọc được lần nào thì báo
ở lượt lỗi thứ hai, sau khoảng một giờ.

**Nhóm của AI chính:** model nhanh, model thông minh, mục Ưu đãi, và lời gọi kiểm khoá. Lời gọi kiểm khoá (liệt kê
model, miễn phí, mỗi lượt kiểm một lần) được ghi như một nhóm riêng: 401 là lỗi, 2xx là được, mọi kết quả khác bỏ
qua. Nó là trạng thái của khoá dùng chung: không xoá được lỗi của lượt thật, còn lượt thật chạy được thì chứng minh
khoá tốt. Mỗi nhóm xét riêng, vì một lượt Bạn Đồng Hành gọi hai lần model nhanh rồi một lần model thông minh, gộp
chung thì câu trả lời hỏng 100% chỉ thành 33%.

Một nhóm là **hỏng** khi có một trong ba điều, mọi loại lỗi tính như nhau (khoá, quyền, số dư, mạng, lỗi khác):

1. **chuỗi hỏng liền:** từ lượt được gần nhất có ≥ 5 lượt lỗi trải ≥ 30 phút, dù cách nhau bao lâu (trong 7 ngày giữ
   số đếm). Lỗi khoá và hết số dư thì tính từ lượt thật chạy được gần nhất ở bất kỳ nhóm nào, vì là lỗi chung
   của tài khoản;
2. **tỉ lệ:** trong 1 giờ qua ≥ 50% số lượt bị lỗi, và có ≥ 5 lượt lỗi trải ≥ 30 phút;
3. **khoá chắc chắn bị từ chối:** lượt thật bị 401, lời gọi kiểm cũng bị 401, từ lượt 401 thật đó chưa lượt thật hay
   lần kiểm nào được. Báo ngay, không chờ 30 phút. Sự cố này ghi cho khoá chung, không ghi cho nhóm vừa gặp nó.

Một nhóm **chạy lại được** khi có đủ hai điều:

1. có lượt được của chính nó sau lượt lỗi cuối. Lượt lỗi cuối là lỗi khoá hoặc hết số dư thì lượt thật chạy được ở
   **nhóm nào cũng tính**: mục Ưu đãi chỉ chạy mỗi ngày một lần nên không thể chờ chính nó;
2. một giờ qua số lượt lỗi của nhóm dưới 50%: một lượt được chen giữa loạt lỗi chưa phải là hết.

**Toàn bộ AI** hết theo đúng hai điều đó, xét gộp mọi lượt của từng nhà cung cấp (trừ mục Ưu đãi và lời gọi kiểm
khoá). Một nhà cung cấp chạy lại được là đủ. Giờ lỗi cuối trong thư là lượt lỗi muộn nhất trong hai: lúc mọi AI
cùng hỏng, và lượt lỗi cuối của bên đã chạy lại. Thư nói rõ AI khác có thể vẫn đang lỗi.

Cách đóng và gửi thư:

- "Yên" ≥ 30 phút, tính từ lượt lỗi cuối lúc nhóm còn **hỏng** (theo ba điều trên). Lượt lỗi lẻ sau đó không tính lại
  từ đầu, để lúc đông người có 2% lỗi lẻ vẫn đóng được. Tái phát trong 24 giờ sau hồi phục thì lần sau phải yên 2 giờ,
  rồi 8 giờ, rồi 24 giờ. Đổi lại, thư hồi phục của sự cố hay tái phát đến muộn hơn.
- Chỉ nhắc khi có lượt lỗi mới, cách thư trước ≥ 24 giờ. Đã sửa mà chưa ai dùng lại thì sự cố vẫn hiện ở `/admin-s`
  nhưng không có thư; quá 7 ngày không có thêm bằng chứng thì đóng, không gửi thư hồi phục.
- Đang tốt lại và chờ đủ yên thì không gửi "SỰ CỐ" hay "VẪN CÒN SỰ CỐ".
- Lý do đổi (ví dụ khoá hỏng → hết số dư) hoặc có thêm nhóm hỏng thì báo thêm một thư, cách thư trước ≥ 1 giờ, nhiều
  nhất 3 thư giữa hai lần nhắc. Lý do là loại của lượt lỗi cuối.
- Thư hồi phục ghi riêng giờ lỗi cuối và giờ đóng, nói rõ nơi chỉ lỗi vì khoá hoặc số dư được tính là hết nhờ tính năng khác. Sự
  cố chỉ ghi cho khoá chung thì thư chỉ nói khoá đã được chấp nhận, không nói AI đã trả lời được.
- Nhiều thông báo cùng lượt gộp một thư.
- **Một tiến trình gửi:** giành lượt bằng một câu UPDATE có điều kiện trên bảng một dòng, kèm hạn giữ. Tiến trình
  chết thì hết hạn tiến trình khác làm tiếp (10 phút; 45 phút nếu chết đúng lúc đang gửi).
- **Gửi hỏng:** ghi nhật ký, thử lại sau 10, 20, 40… tối đa 320 phút. Chỉ đánh dấu đã gửi khi máy chủ thư nhận. Chết
  đúng giữa "đã nhận" và "đã đánh dấu" thì có thể trùng một thư; chọn trùng thay vì mất.
- **Tắt êm:** nhận lệnh dừng thì ngừng nhịp ngay, chờ nhịp đang chạy và ghi nốt số đếm rồi mới thoát, tối đa 5 giây.
- **Người nhận:** `OPS_ALERT_EMAIL` (nhiều địa chỉ cách nhau dấu phẩy); bỏ trống thì gửi tới email các tài khoản
  trong `ADMIN_USER_IDS`. Không có ai thì ghi nhật ký và hiện ở `/admin-s`.
- Thư dùng lời viết sẵn theo mã lý do. Không có khoá, dữ liệu người dùng hay thông báo lỗi thô. CSDL chỉ lưu số
  đếm, mã lý do, mốc giờ; số đếm giữ 7 ngày. `/admin-s` chỉ thấy số lượng người nhận, không thấy địa chỉ.

## ④ Tiêu chí chấp nhận

| Mã    | Tiêu chí                                                                                     | Bằng chứng                                                                                                |
| ----- | -------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| AC-1  | Khoá bị từ chối: một thư bắt đầu, một thư sau 24 giờ, một thư hồi phục                       | `opsAlerts.integration.test.ts::khoá AI bị từ chối`                                                       |
| AC-2  | Nhiều tiến trình cùng tới lượt: đúng một thư, lặp 20 lần; gửi chậm không trùng               | `opsAlerts.integration.test.ts::nhiều tiến trình…`, `::đang gửi chậm…`                                    |
| AC-3  | Hết số dư, thiếu quyền, 401 đều bị phát hiện dù lời gọi kiểm khoá trả 200                    | `opsAlertRules.test.ts::(a)`; `opsAlerts.integration.test.ts::lượt thật bị từ chối khoá nhiều giờ…`       |
| AC-4  | Thiếu cấu hình R2 → "KHÔNG KIỂM ĐƯỢC", không im lặng                                         | `opsAlertRules.test.ts::thiếu cấu hình…`                                                                  |
| AC-5  | Trạng thái còn qua khởi động lại, gửi hỏng thì thử lại tới khi được                          | `opsAlerts.integration.test.ts::gửi hỏng…`                                                                |
| AC-6  | CSDL hoặc thư hỏng không ném lỗi ra ngoài, không chặn khởi động                              | `opsAlertJob.test.ts`                                                                                     |
| AC-7  | `/admin-s` không nói "không có sự cố" khi bộ kiểm đã dừng                                    | `OpsAlertSummary.test.tsx`                                                                                |
| AC-8  | AI chính hỏng 100% ở lưu lượng thấp, buổi ngắn, hoặc chỉ một nhóm model: vẫn có thư          | `opsAlertRules.test.ts::(a)`; `opsAlerts.integration.test.ts::model thông minh…`, `::AI chính hỏng 100%…` |
| AC-9  | Chập chờn không thành bão thư; lỗi lẻ, chớp nhoáng hoặc không ai dùng thì không có thư       | `opsAlertRules.test.ts::(d)`, `::(c)(f)`                                                                  |
| AC-10 | Hết sự cố thì đóng và thôi nhắc, kể cả khi nhóm khác còn một lượt lỗi lẻ                     | `opsAlertRules.test.ts::(b)`; `opsAlerts.integration.test.ts::đã thay khoá mà chưa ai dùng lại…`          |
| AC-11 | Thư nêu nhóm hỏng, giờ lỗi cuối thật, không khẳng định điều chưa thấy                        | `opsAlertRules.test.ts::(e)`                                                                              |
| AC-12 | Groq trả lời được nhờ khoá hoặc model khác trong bể thì tính là được; sập lần hai vẫn có thư | `providerHealth.test.ts::Groq thử nhiều khoá…`; `opsAlerts.integration.test.ts::Groq, bể 3 khoá…`         |
| AC-13 | R2 lỗi đúng một lượt không có thư; hỏng hẳn thì có                                           | `opsAlertRules.test.ts::R2 lỗi đúng một lượt…`, `::R2 hỏng hẳn…`                                          |

## ⑤ Phát hành và đường lùi

Migration chỉ thêm bảng, áp trước ứng dụng. Lùi: lùi mã, giữ bảng; câu gỡ hẳn ở đầu tệp migration. Tắt gấp thư mà
không lùi mã: đặt `OPS_ALERT_EMAIL` thành hộp thư khác. Sau khi triển khai: chạy `npm run alert:test`, rồi mở
`/admin-s` xem "Lần kiểm cuối". Các bước ở `docs/deploy-vps-ubuntu.md`.

## Cần chủ dự án quyết

- Có muốn thêm theo dõi từ bên ngoài cho ca cả máy chủ chết không (phương án C, làm riêng).
