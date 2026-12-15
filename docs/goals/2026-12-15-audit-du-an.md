# ĐHCB · Kiểm toán mã nguồn và hiệu năng ngày 15/12/2026

**Kết luận.** Ưu tiên bảo vệ phiên tạm và bản sao PostgreSQL trước khi nâng cấp hàng loạt thư viện. Phần tiết kiệm dung lượng rõ nhất nằm ở bộ nhận diện tiếng nói, mô hình 3D và tệp phục vụ phân tích bản build. Chưa có số đo chi phí AI hoặc độ trễ trên thiết bị thật.

**Mốc đối chiếu** là `main` tại `6a73dd6`. Phạm vi gồm ba ứng dụng, các gói dùng chung, nội dung, quy trình kiểm thử và mã vận hành. Kiểm tra tĩnh, bài kiểm thử và mô phỏng cục bộ chỉ xác nhận các tình huống được kiểm tra. Không truy cập hệ thống thật, không xoá bản sao lưu, không gọi dịch vụ AI trả phí. Bản sửa ở nhánh `chore/project-audit-20261215`.

## 1. Các thay đổi có thể kiểm chứng

| Ưu tiên | Vấn đề và tác động                                                                                                                                       | Sửa trong nhánh                                                                                                                                                                                                                       | Cách xác minh                                                                                                     |
| ------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| P1      | Phản hồi SSE đã lọc ngữ cảnh ở đầu luồng, nhưng cuối luồng vẫn trả dữ liệu thô về trình duyệt của người gọi. Chưa có bằng chứng truy cập chéo tài khoản. | [API Companion](../../apps/server/src/api/personal/companion.ts) trả mảng rỗng cho cả `meta` và `done`, giữ số liệu.                                                                                                                  | Đưa chuỗi đánh dấu vào hai sự kiện và JSON, kiểm tra chuỗi vắng mặt.                                              |
| P1      | Phiên tạm có thể lưu nguyên lời đáp trong khoá IndexedDB, audio trên máy và trong kho TTS.                                                               | [Trình duyệt](../../apps/dhcb/src/lib/tts.ts) bỏ qua kho lưu và yêu cầu đang chia sẻ. [Máy chủ](../../packages/core-ai/tts.ts) mã hoá và trả trực tiếp với `private, no-store`. Vẫn kiểm tra tài khoản, hạn mức và thống kê tổng hợp. | Kiểm tra không đọc hoặc ghi IndexedDB, không tải URL thứ hai, không ghi audio vào kho và không tạo hàng cache.    |
| P1      | Khi mọi bản sao R2 đều quá hạn, quy tắc cũ có thể chọn xoá toàn bộ. Lỗi xoá riêng từng tệp có thể bị bỏ qua.                                             | [Sao lưu PostgreSQL](../../scripts/backup-pg-to-r2.ts) kiểm tra gzip, từ chối tệp rỗng hoặc bị cắt, chỉ dọn khi có bản mới đối chiếu được tên và kích thước, kiểm tra lỗi từng đối tượng.                                             | Dùng tệp tạm và máy khách R2 giả. Đối chiếu kích thước không chứng minh dữ liệu SQL đầy đủ hoặc có thể khôi phục. |
| P2      | Hai lượt cùng yêu cầu một câu có thể cùng gọi dịch vụ giọng đọc nếu bên đầu vừa nhả khoá.                                                                | Đọc lại cache sau khi giành khoá, chỉ gỡ đúng phiên theo thời điểm có độ chính xác micro giây. Quá 20 giây chờ trả 503 để trình duyệt có thể đọc thay.                                                                                | Mô phỏng thứ tự ghi và nhả khoá, chờ quá hạn, lỗi và hoàn lượt. Chưa thử tải đồng thời trên PostgreSQL thật.      |
| P2      | Câu “nhớ giúp tôi là tôi mệt” bị hiểu thành sửa hồ sơ.                                                                                                   | [Định tuyến](../../packages/core-personal/companionRuntime.ts) nhận yêu cầu ghi nhớ trực tiếp trước mẫu “tôi là”, vẫn tôn trọng lựa chọn tường minh.                                                                                  | Từ 61/62 lên 62/62 mẫu định tuyến theo từ khoá, không đổi bộ đề.                                                  |
| P2      | Phân tích mã đầy đủ vượt heap mặc định khoảng 2 GB khi chỉ cần đồ thị import. Báo cáo bảo trì cũ có thể báo 0 vòng lặp ngay cả khi lệnh lỗi.             | [Codemap](../../scripts/codemap.ts) tách đồ thị nhẹ và đồ thị lời gọi. [Bảo trì](../../scripts/maintenance-sweep.sh) kiểm tra mã thoát, kết quả và đường dẫn đặc tả ở chế độ CI.                                                      | Đối chiếu 2.928 tệp và 8.702 cạnh trùng nhau giữa hai cách quét. Truy vấn người gọi vẫn cần bộ phân tích đầy đủ.  |

## 2. Hiệu năng và thành phần thừa

Đo theo byte thập phân trên cùng môi trường Node 24, so sánh tệp gốc với tệp gzip nếu có. Đã giải nén và đối chiếu nội dung tệp giọng nói và mô hình. Đây là số liệu theo nhóm tài nguyên, không cộng tất cả thành lưu lượng mỗi người dùng.

| Nhóm                                            |     Trước |       Sau |  Giảm |
| ----------------------------------------------- | --------: | --------: | ----: |
| Silero và ONNX Runtime khi gọi lần đầu          |  13,55 MB |   4,84 MB | 64,2% |
| Tổng bốn mô hình GLB, tải theo lựa chọn         |  13,95 MB |  10,45 MB | 25,1% |
| Thư mục phân phối của app chính, gồm cả tệp nén | 128,54 MB | 113,63 MB | 11,6% |

- Đưa tài nguyên gọi thoại có phiên bản vào `/assets/` để dùng cơ chế phân phối tệp tĩnh có sẵn. Dung lượng thực tế phụ thuộc máy chủ trả gzip và cache của trình duyệt. Giữ nguyên chất lượng hình, âm thanh và mô hình.
- [Cấu hình build](../../apps/dhcb/vite.config.ts) ngừng xuất mặc định 835 tệp ánh xạ mã ứng dụng và báo cáo phân tích. Giữ hai tệp ánh xạ do Pyodide cung cấp. Có thể bật lại khi phân tích cục bộ theo [hướng dẫn](../framework/PERFORMANCE_OPTIMIZATION.md).
- Gỡ `ComingSoonBanner.tsx`. Tài liệu cũ cho biết nơi dùng cuối là trang demo, nay đã gỡ. Không còn nơi dùng trong mã, kể cả tham chiếu động theo tên. Trong 1.061 tệp ban đầu không có import ngược, đa số là bài kiểm thử và điểm khởi động. Giữ 14 script lưu trữ và một script đánh giá chạy trực tiếp.
- 72 nhóm tệp Git trùng nội dung chỉ chiếm thêm khoảng 0,40 MB. Nhiều bản phục vụ hai ứng dụng hoặc hai môi trường công cụ độc lập. Không xoá hàng loạt.
- JavaScript ban đầu 138,89/160 kB Brotli, CSS 23,85/26 kB. Cả 10 tệp JS khởi động nằm trong phép đo. CSS chỉ còn khoảng 2,15 kB dư địa. Kiểm tra 111 gói chương học đạt ngưỡng.

## 3. Độ tin cậy và nội dung

- Bộ mẫu độc lập đạt 30/30 về ký ức, 20/20 về ngữ cảnh, 7/7 kịch bản quyền riêng tư. Bộ mô phỏng kiến trúc V2 đạt 8/8. Không suy rộng các kết quả này thành chứng nhận an toàn trên dữ liệu thật.
- Không phát hiện chu trình import. Đã kiểm tra 194 đặc tả, quy trình phát triển và tính nhất quán tài liệu. Quét giao diện tĩnh đạt 173/173.
- Đã rà 693 bài lập trình, 12 khoá ngắn, 14 hướng và một lộ trình. Có 0 lỗi và 11 cảnh báo. Ưu tiên thiết kế lại 5 bài có đầu vào cố định để thêm ca ẩn. Bốn bài một lệnh trùng ví dụ cần xem lại mục tiêu. Hai cảnh báo “placeholder” là thuật ngữ có chủ đích trong bài học.
- Bộ rà câu chữ có 0 lỗi và 1.286 cảnh báo. Đây là kết quả quy tắc tự động, cần lấy mẫu và phân nhóm trước khi sửa nội dung giáo dục.
- `npm audit` báo 0 vấn đề đã biết trên cây 854 phụ thuộc tại thời điểm quét. Có 22 gói trực tiếp có phiên bản mới hơn, 17 gói trong khoảng phiên bản hiện tại. Chưa nâng phiên bản hàng loạt.
- Cảnh báo dạng khoá riêng tại `.xtemplates/scripts/xt.py` dòng 249 là hằng che dữ liệu `PEM_MASK`. Giữ nguyên quy tắc cảnh báo. Cảnh báo đặc tả ban đầu do trình chạy không mở được IPC, đã chạy lại trực tiếp bằng Node và xác minh 194 đặc tả.

## 4. Thứ tự nâng cấp đề xuất

1. **Kiểm tra trước phát hành.** Đưa API TTS và trình duyệt lên cùng phiên bản, kiểm tra một phiên tạm với tài khoản thử. Tránh chạy khách mới trỏ tới API cũ vì máy chủ cũ có thể bỏ qua cờ phiên tạm. Đo số lần sinh giọng trùng và độ trễ phân vị 95 theo lượt, không ghi nội dung. Phiên tạm không dùng lại audio, nên câu lặp có thể phát sinh lượt tạo mới. Dữ liệu đã lưu từ trước chưa được xoá.
2. **Diễn tập khôi phục.** Chạy pg_dump với pipefail, ghi tệp tạm, kiểm tra rồi đổi tên nguyên tử. Khôi phục bản mới nhất vào PostgreSQL biệt lập, kiểm tra bảng và số hàng. Giữ bản đã phục hồi thành công cho đến khi có bản kế tiếp đạt. Khoảng cách 10 phút giữa hai cron không bảo đảm tệp đã hoàn tất.
3. **Đối soát hoàn lượt.** [Mã tính lượt](../../packages/core-billing/usage.ts) còn đường bỏ qua lỗi hoàn. Trước khi tự động thử lại, cần mã giao dịch duy nhất, ghi nhận bền vững, và thử gọi đồng thời để không hoàn hai lần. Chưa sửa sổ lượt, quyền, thanh toán hoặc schema.
4. **Cập nhật phụ thuộc theo nhóm.** Kiểm thử trước các bản vá Vite, tsx và công cụ định dạng. Kiểm tra riêng SDK AI, lưu trữ và quan sát lỗi với phản hồi giả lập. Tách TypeScript 7, ESLint 10 và ONNX Runtime thành đợt riêng. Đường dẫn WASM và phiên bản mô hình phải khớp, cần đo trên điện thoại trước khi đổi.
5. **Đo trước khi tối ưu thêm.** Lấy mẫu thời gian mở trang, bắt đầu micro, kết thúc lời nói đến âm đầu tiên, số truy vấn hồ sơ và chi phí từng lượt. Với CI, đo thời gian cài đặt của 11 lần `npm ci` trước khi đổi cách chia nhóm. Không giảm số bài kiểm thử để đạt thời gian ngắn hơn.

## 5. Kết quả kiểm thử cục bộ

| Kiểm tra                                                                      | Kết quả                                                                                                                                                                                                                                                   |
| ----------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Build, TypeScript, ESLint, Prettier, kích thước, kiểm tra đặc tả và quy trình | Đạt. Đổi các lệnh kiểm toán, kiểm tra dung lượng và codemap sang Node nạp tsx trực tiếp để tránh lỗi mở IPC của trình chạy CLI.                                                                                                                           |
| Vitest                                                                        | 23.099 đạt, 36 bỏ qua.                                                                                                                                                                                                                                    |
| Chromium toàn bộ dự án                                                        | Lượt đầu 1.478 đạt, 5 lỗi và 5 bỏ qua trong 36,5 phút. Ba trang lập trình bị Chromium ngắt và hai lần mở danh mục truyện quá hạn. Chạy lại riêng từng nhóm với một worker, cả 5 đều đạt. Chưa xác định nguyên nhân gốc, cần theo dõi độ ổn định trong CI. |
| Gọi trực tiếp trên bản build                                                  | Hai bài đạt với micro giả lập và Silero thật. Im lặng không gửi audio. Mẫu giọng Khoa gửi một đoạn WAV và yêu cầu WaveNet. Điểm cuối trả phí dùng phản hồi giả.                                                                                           |

Chưa đo chi phí thực tế, chưa kiểm thử khôi phục dữ liệu trên PostgreSQL hoặc kiểm tra trực tiếp R2. Các log cục bộ cho thấy một số API học phát âm và công việc có thể trả HTML trong môi trường dev. Máy chủ chính có khai báo hai tuyến này. Cần kiểm tra tính tương đồng giữa máy chủ dev và bản triển khai trước khi kết luận lỗi ở người dùng.

## 6. Bàn giao

| Commit cục bộ | Phạm vi                                     |
| ------------- | ------------------------------------------- |
| `ac322b1`     | Nén tài nguyên, dọn tệp phân tích và banner |
| `4505c4d`     | Phản hồi SSE và định tuyến yêu cầu ghi nhớ  |
| `4678a13`     | Phiên tạm và khoá sinh giọng đọc            |
| `1e22c73`     | Bảo vệ bản sao lưu                          |
| `8accd80`     | Quét phụ thuộc và kiểm tra bảo trì          |

Chia theo nhóm thay đổi để có thể đánh giá và hoàn tác độc lập. Hoàn tác đồng thời máy khách và máy chủ trong nhóm giọng nói. Không cần migration. Các bước xác nhận trên hạ tầng thật và cập nhật thư viện là đề xuất tiếp theo. Chưa phát hành các thay đổi này.

## 7. Triển khai sau kiểm toán

Các mục 1–6 là kết quả tại thời điểm kiểm toán. [PR #1572](https://github.com/www-donghanhcungban-org/dhcb/pull/1572) đã hợp nhất vào main ở `700f425`. Kết quả bổ sung sau mốc ban đầu gồm các kiểm tra sau.

- Khôi phục PostgreSQL 16.2 cục bộ khớp 5 hàng giả lập. Ba trường hợp SQL lỗi, bảng trống và gzip hỏng đều bị từ chối.
- Thử riêng hàm giữ khóa TTS với PostgreSQL cục bộ, 48 yêu cầu cùng khóa có 1 lượt nhận quyền sinh giọng và 47 lượt dùng cache. Kiểm tra tiếp quản khóa cũ, nhả khóa muộn và đợi hết 20 giây đều đạt. Không gọi dịch vụ giọng nói thật.
- Hai lượt Companion lỗi đồng thời được hoàn mỗi lượt một lần. Cơ chế này chỉ bảo vệ trong từng yêu cầu. Đảm bảo hoàn lượt qua nhiều tiến trình hoặc khi máy chủ khởi động lại cần thiết kế sổ giao dịch riêng.
- Hai lần tra cứu đồng thời quan hệ phụ thuộc cho kết quả giống nhau. Tệp đệm được thay nguyên tử.
- [Nâng 17 thư viện](../changelog/0743-2026-12-15-nang-cap-thu-vien.md) và đồng bộ dải ký tự Inter. Vitest đạt 23.100, bỏ qua 36. Giữ các bài kiểm tra nguyên vẹn.

Việc còn lại cần môi trường phù hợp gồm thử phục hồi từ bản sao R2 trong khu vực cách ly, đối chiếu độ trễ và chi phí thật, kiểm tra micro trên thiết bị di động và duyệt thủ công cảnh báo nội dung. Không tự sửa hàng loạt học liệu.

## 8. Tải bộ nhận diện giọng nói

[PR #1573](https://github.com/www-donghanhcungban-org/dhcb/pull/1573) đã hợp nhất ở `7148d4f`. [Đợt 0744](../changelog/0744-2026-12-15-giam-tai-silero.md) bỏ bộ xử lý ngoại tuyến khỏi JavaScript đàm thoại và đặt giới hạn kích thước riêng.

Để xác minh trên thiết bị, đo từ lúc nhấn gọi đến khi sẵn sàng, tách lần đầu và lần đã có cache. Ghi riêng thời gian cấp quyền. Với mỗi lượt có tiếng, đo từ khi kết thúc nói tới âm đầu tiên. Báo cáo p50, p95, số lần lỗi, số giây STT, token đầu vào và đầu ra, ký tự TTS theo loại giọng. Tách số lần trúng cache, đối chiếu đơn giá của kỳ hóa đơn. Không ghi lời thoại, âm thanh hay định danh người học. Cần thiết bị thật và số liệu tổng hợp trước khi kết luận chi phí.

## 9. Hoàn lượt khi có nhiều tiến trình

[PR #1574](https://github.com/www-donghanhcungban-org/dhcb/pull/1574) đã hợp nhất ở `32465b0`, kiểm tra cục bộ đạt 23.100 bài, 36 bỏ qua. Bước kế tiếp theo [đặc tả](../specs/2026-12-15-companion-hoan-luot.md) là bảo vệ từng lượt bằng bản ghi giao dịch có thể kiểm chứng trên PostgreSQL cô lập. Giữ lượt chưa rõ kết quả để đối soát. Chưa chạy migration trong bước lập đặc tả.

## 10. Kiểm tra giao dịch Companion

[Đặc tả #1575](https://github.com/www-donghanhcungban-org/dhcb/pull/1575) hợp nhất ở `5e7fbee`. [Đợt 0746](../changelog/0746-2026-12-15-hoan-luot-companion.md) dùng mã riêng cho từng lượt đã ghi. Trên PostgreSQL 16.2 cô lập, đúng 5 trong 15 yêu cầu đồng thời qua hạn mức giả lập 5. Với 24 yêu cầu cùng hoàn, bộ đếm chỉ giảm một. Thử thêm lỗi trùng khóa, sai chủ, đổi ngày, phát lại và khởi động lại đều đúng. Bài kiểm tra lặp lại trong kho mã dùng 12 tiến trình psql.

Phạm vi chỉ gồm lượt chat của Companion. Vẫn cần đối soát có thẩm quyền đối với lượt chưa rõ kết quả, đo độ trễ và chi phí thực tế, và thử khôi phục bản sao từ R2 ở môi trường phù hợp.
