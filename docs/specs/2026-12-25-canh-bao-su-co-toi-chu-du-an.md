# Cảnh báo sự cố tới chủ dự án qua thư

**Ngày** 25/12/2026 · **Trạng thái:** In review — chờ chủ dự án duyệt

## 0. Một câu

Khi AI chính bị từ chối, mọi AI hỏng, chi phí AI vượt ngưỡng hoặc bản sao lưu quá cũ, máy chủ tự gửi thư cho
chủ dự án trong khoảng 6 phút (riêng bản sao lưu: trong khoảng một giờ), không cần ai xem nhật ký.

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
- Không theo dõi riêng Groq, Gemini, TTS, SePay, bản sao `.env` và bản sao hệ thống.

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

Kiểm mỗi 5 phút. "Chưa biết" (không có dữ liệu mới) giữ nguyên trạng thái, không bao giờ được coi là hồi phục.

| Sự cố      | Mở khi                                                                                                                                                                     | Hết khi                                                                                                                                                                         |
| ---------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| AI chính   | một trong các điều ở danh sách dưới                                                                                                                                        | có lượt thật chạy được ở đúng bậc đã hỏng; riêng lỗi khoá thì lời gọi miễn phí xác nhận khoá tốt là đủ; riêng lỗi mạng/quá tải thì yên 2 giờ và lời gọi miễn phí tới được là đủ |
| Toàn bộ AI | không có khoá AI nào; hoặc kể từ lượt được gần nhất, mọi bên đã cấu hình đều hỏng ≥ 2 lần và mỗi bên hoặc bị từ chối vì khoá/quyền/số dư, hoặc lỗi trải ≥ 10 phút          | có lượt được ở bất kỳ bên nào; hoặc AI chính chỉ bị lỗi mạng/quá tải, đã yên 2 giờ và lời gọi miễn phí tới được                                                                 |
| Chi phí AI | tổng ngày (giờ Việt Nam) ≥ `AI_DAILY_BUDGET_USD`                                                                                                                           | dưới ngưỡng, thường là khi sang ngày mới; bỏ trống biến thì đóng ngay, không gửi thư                                                                                            |
| Bản sao    | bản mới nhất trong `pg-backups/` trên R2 cũ hơn 36 giờ (`BACKUP_MAX_AGE_HOURS`); không có bản nào; thiếu cấu hình hoặc không đọc được R2 quá 2 giờ → báo "KHÔNG KIỂM ĐƯỢC" | có bản đủ mới                                                                                                                                                                   |

AI chính mở sự cố khi:

- thiếu khoá, hoặc lời gọi liệt kê model (miễn phí) bị 401; bị 403 mà trong 1 giờ qua không có lượt thật nào chạy được;
- lượt thật gần nhất bị từ chối vì khoá, quyền hoặc hết số dư mà chưa có lượt nào được sau đó;
- **tỉ lệ:** trong 1 giờ, ≥ 50% của ≥ 5 lượt bị lỗi, trải ≥ 10 phút;
- **chuỗi hỏng liền:** ≥ 5 lượt lỗi trải ≥ 30 phút mà không lượt nào được ở giữa, dù cách nhau bao lâu (trong 7 ngày
  giữ số đếm). Luật này bắt lưu lượng thấp và người học đến theo buổi ngắn.

Quyền, tỉ lệ và chuỗi hỏng xét **riêng từng bậc model** (nhanh, thông minh, mục Ưu đãi); một bậc hỏng là đủ báo. Một
lượt Bạn Đồng Hành gọi hai lần model nhanh rồi một lần model thông minh, nên gộp chung thì câu trả lời hỏng 100% chỉ
thành 33%.

- Chỉ đóng sự cố khi đã yên ≥ 30 phút. Tái phát trong 24 giờ sau hồi phục thì lần sau phải yên 2 giờ, rồi 8 giờ, rồi 24
  giờ. Nhờ vậy nguồn chập chờn sinh nhiều nhất 7 thư trong 24 giờ đầu cho mỗi loại, sau đó nhiều nhất 2 thư mỗi 24 giờ.
  Đổi lại, thư hồi phục của sự cố hay tái phát đến muộn hơn.
- Sự cố đang mở đổi sang lý do cần việc khác (ví dụ khoá hỏng → hết số dư) thì báo thêm một thư, cách thư trước ≥ 1 giờ;
  mỗi lý do chỉ báo một lần giữa hai thư nhắc.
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

| Mã   | Tiêu chí                                                                           | Bằng chứng                                                                                                                                 |
| ---- | ---------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| AC-1 | Khoá bị từ chối: một thư bắt đầu, một thư sau 24 giờ, một thư hồi phục             | `opsAlerts.integration.test.ts::khoá AI bị từ chối`                                                                                        |
| AC-2 | Nhiều tiến trình cùng tới lượt: đúng một thư, lặp 20 lần; gửi chậm không trùng     | `opsAlerts.integration.test.ts::nhiều tiến trình…`, `::đang gửi chậm…`                                                                     |
| AC-3 | Hết số dư bị phát hiện dù khoá hợp lệ và AI dự phòng chạy tốt                      | `opsAlertRules.test.ts::credit…`, `::AI dự phòng…`                                                                                         |
| AC-4 | Thiếu cấu hình R2 → "KHÔNG KIỂM ĐƯỢC", không im lặng                               | `opsAlertRules.test.ts::thiếu cấu hình…`                                                                                                   |
| AC-5 | Trạng thái còn qua khởi động lại, gửi hỏng thì thử lại tới khi được                | `opsAlerts.integration.test.ts::gửi hỏng…`                                                                                                 |
| AC-6 | CSDL hoặc thư hỏng không ném lỗi ra ngoài, không chặn khởi động                    | `opsAlertJob.test.ts`                                                                                                                      |
| AC-7 | `/admin-s` không nói "không có sự cố" khi bộ kiểm đã dừng                          | `OpsAlertSummary.test.tsx`                                                                                                                 |
| AC-8 | AI chính hỏng 100% ở lưu lượng thấp, buổi ngắn, hoặc chỉ một bậc model: vẫn có thư | `opsAlertRules.test.ts::chuỗi hỏng liền…`, `::một bậc model…`; `opsAlerts.integration.test.ts::model thông minh…`, `::AI chính hỏng 100%…` |
| AC-9 | Chập chờn không thành bão thư; bấm lại lúc rớt mạng không bị báo là mọi AI hỏng    | `opsAlertRules.test.ts::chập chờn chu kỳ dài…`, `::hỏng chớp nhoáng…`                                                                      |

## ⑤ Phát hành và đường lùi

Migration chỉ thêm bảng, áp trước ứng dụng. Lùi: lùi mã, giữ bảng; câu gỡ hẳn ở đầu tệp migration. Tắt gấp thư mà
không lùi mã: đặt `OPS_ALERT_EMAIL` thành hộp thư khác. Sau khi triển khai: chạy `npm run alert:test`, rồi mở
`/admin-s` xem "Lần kiểm cuối". Các bước ở `docs/deploy-vps-ubuntu.md`.

## Cần chủ dự án quyết

1. Duyệt đặc tả này (PR loại `feat` chỉ merge được khi đặc tả đã duyệt).
2. Có muốn thêm theo dõi từ bên ngoài cho ca cả máy chủ chết không (phương án C, làm riêng).
