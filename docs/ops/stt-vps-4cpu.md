# STT trên VPS 4 vCPU, 24 GB RAM

## Đọc log hiệu năng

Sau khi triển khai, mỗi tiến trình PM2 ghi một dòng `[stt-perf]` ở mức `info` sau mỗi 60 giây có hoạt động. Cửa sổ bắt đầu từ yêu cầu POST đầu tiên. Production bật mặc định, môi trường khác cần `STT_PERF_LOG=1`. Đặt `STT_PERF_LOG=0` để tắt riêng phép đo. `LOG_LEVEL=warn` hoặc `error` sẽ ẩn dòng tổng hợp. Không có dòng mới có thể do không có lượt, do mức log hoặc do tiến trình khởi động lại trước khi hết phút.

Từ thư mục chạy PM2, xem 20 dòng gần nhất hoặc lọc ra các cửa sổ cần xem xét với jq.

```bash
grep -F '[stt-perf] ' logs/pm2-out.log | tail -n 20
sed -n 's/^.*\[stt-perf\] //p' logs/pm2-out.log |
  jq -Rc 'fromjson? | select(.v == 1 and (.errors > 0 or .provider429 > 0 or .app429 > 0 or .waiting > 0 or .queue.p95UpperMs > 250)) | {at,pid,ok,errors,app429,provider429,waiting,queue,provider,rssMiB,cpuPct}'
```

| Trường                               | Cách đọc                                                                                                                                                             |
| ------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `at`, `pid`, `elapsedMs`             | Thời điểm kết thúc UTC, tiến trình và độ dài cửa sổ. Các tiến trình có thể lệch giờ bắt đầu.                                                                         |
| `ok`, `rejected`, `app429`, `errors` | Lượt hoàn tất thành công (kể cả im lặng), 4xx khác, 429 do IP hoặc hạn mức sử dụng, 5xx hoặc ngoại lệ.                                                               |
| `provider429`                        | Số phản hồi 429 từ nhà cung cấp, kể cả lần thử được cứu bằng khóa khác. Có thể lớn hơn số lượt lỗi.                                                                  |
| `active`, `running`, `waiting`       | Cuối cửa sổ còn bao nhiêu yêu cầu trong handler, đang chiếm chỗ gọi nhà cung cấp, đang chờ chỗ. Hai nhóm sau nằm trong nhóm đầu.                                     |
| `peakActive`, `peakRunning`          | Đỉnh trong cửa sổ của từng tiến trình. Không cộng các đỉnh để suy ra số người dùng.                                                                                  |
| `total`, `queue`, `provider`         | Thời gian trong handler POST, chờ chỗ và gọi nhận dạng gồm cả thử lại. Không tính tải lên, parser Express, lỗi bị chặn trước handler hay thời gian trả về máy khách. |
| `cpuPct`, `rssMiB`                   | CPU trung bình của cả tiến trình (100% bằng một lõi) và RAM thường trú cuối cửa sổ. Bao gồm tác vụ khác trên cùng tiến trình.                                        |

Mỗi bước ghi số mẫu, trung bình, cận trên nhóm p95 và tối đa theo ms tại thời điểm bước kết thúc. Bước chưa có mẫu là `null`. Không lấy trung bình các p95. Khi ít hơn 20 mẫu, xem thêm các phút lân cận. Một yêu cầu kéo dài qua hai phút có thể đóng góp cho các bước ở hai cửa sổ khác nhau.

Người vận hành kiểm tra khi lỗi lặp lại hoặc khi hàng chờ tăng qua nhiều cửa sổ. Mốc 250 ms trong lệnh lọc là gợi ý điều tra. Nếu `provider429` tăng, kiểm tra hạn mức trước khi tăng đồng thời. Nếu `queue` tăng, `provider` ổn định và còn dư CPU, RAM, hạn mức thì thử tăng dần trên môi trường kiểm thử. Nếu `total` tăng trong khi hai bước kia ổn định, kiểm tra CPU, RSS và pool CSDL.

Chỉ dùng các dòng tổng hợp này khi phân tích. Không chia sẻ toàn bộ log PM2 vì các log bảo mật khác có thể chứa IP. Không thêm tệp hoặc kho dữ liệu riêng. Thời gian tra cứu phụ thuộc vòng xoay log PM2. Cấu hình mẫu trong hướng dẫn triển khai giữ 7 bản xoay, không đảm bảo đủ 7 ngày.

## Chọn mức chạy

Ứng dụng gửi bản ghi tới Groq hoặc OpenAI. Một lượt ghi âm chỉ chiếm chỗ gọi nhà cung cấp sau khi người học gửi bản ghi. Mỗi lần thử lại với khóa khác có thể phát sinh thêm một yêu cầu.

- Xác minh số tiến trình trực tuyến bằng `pm2 list`. `ecosystem.config.cjs` dùng cluster và `instances: 'max'`. Các số dưới đây giả định đúng 4 tiến trình, không tính thời gian reload.
- Giữ mức khởi đầu của pool chính là 5 kết nối mỗi tiến trình, tổng 20. Tính riêng pool đọc, worker khác và kết nối quản trị. Theo dõi thời gian chờ pool trước khi tăng.
- `AI_CONCURRENCY_STT` là số cuộc gọi đồng thời **mỗi tiến trình**. Khi biến chưa khai báo, production mặc định 8 (32 nếu chạy 4 tiến trình), các môi trường khác không giới hạn. Nếu đã đặt `AI_CONCURRENCY_STT=10` theo ví dụ trong `.env.example`, mỗi tiến trình vẫn dùng 10. Chuỗi rỗng hoặc `0` tắt giới hạn. Giới hạn này không chặn hàng chờ, số yêu cầu/phút hoặc số giây âm thanh. Giữ giới hạn 15 lượt/phút/IP và hạn mức từng người. Một lớp chung IP có thể chạm giới hạn trước CPU.

Sau khi phát hành, kiểm tra từng PID trong log `[stt-perf]`. Nếu dùng mặc định, `peakRunning` không vượt 8. So sánh `queue.p95UpperMs`, `waiting`, `provider429`, `rssMiB` và số lần restart với cùng mức tải. Nếu hàng chờ tăng liên tục sau khi áp dụng mặc định, đặt `AI_CONCURRENCY_STT=0` để khôi phục hành vi cũ rồi reload PM2 và kiểm tra health. Nếu trước đó có giới hạn riêng, giữ giá trị cũ.

- Kiểm tra RSS từng tiến trình và số lần PM2 khởi động lại. Ngưỡng restart hiện tại là 400 MB mỗi tiến trình. Không chia toàn bộ 24 GB cho Node vì máy còn chạy CSDL, proxy và các dịch vụ khác.

Trên môi trường kiểm thử cách ly với nhà cung cấp giả, thử lần lượt 2, 4, 6 và 8 cuộc gọi mỗi tiến trình, tương ứng tối đa 8, 16, 24 và 32 cuộc gọi đang xử lý. Cho tải đều rồi gửi dồn cùng lúc với bản ghi ngắn và dài. Đo số **lượt thành công/giây**, p95 từ gửi đến nhận chữ, thời gian chờ, RSS, CPU, 429, lỗi và lượt hoàn. Dừng tăng nếu hàng chờ tiếp tục dài ra, lỗi tăng hoặc độ trễ vượt mục tiêu. Chọn mức thấp nhất đạt thông lượng tốt nhất trong ngân sách. Khi triển khai có phê duyệt, đối chiếu hạn mức thật trước và sau mỗi bước. Nếu có hồi quy, khôi phục cấu hình trước đó và bản phát hành trước. Không cần đổi schema.

## Ước tính theo tải

Gọi C là tổng chỗ xử lý, T là số giây trung bình mỗi lượt giữ chỗ, R là số yêu cầu/phút được cấp, A là số giây âm thanh/giờ được cấp và D là số giây tính hạn mức trung bình một bản ghi. Với một lần gọi mỗi lượt và tải phân bố đều, trần lý thuyết theo lượt/giây là giá trị nhỏ nhất của:

- C / T
- R / 60
- A / (3600 × D)
- thông lượng thành công đo được của toàn hệ thống ở độ trễ chấp nhận được.

Nhân kết quả với khoảng cách trung bình giữa hai lần gửi của một người để ước tính người đang luyện. Trừ phần hạn mức dùng chung cho luồng khác, dự phòng giờ cao điểm và xét riêng hạn mức ngày. Không dùng thời gian xử lý cục bộ thay cho T.

## Đo lại trên Linux với Node 24

Ngày 31/12/2026, Node 24.21.0 trên i7-13800H, giới hạn CPU 0–3. Lấy trung vị của ba lần chạy HTTP xen kẽ trước và sau, đơn vị ms cho cả lô.

| Bản ghi |  Trước |   Sau | Giảm thời gian |
| ------- | -----: | ----: | -------------: |
| 64 KiB  |  22,24 | 12,91 |            42% |
| 256 KiB |  55,24 | 28,77 |            48% |
| 1 MiB   | 182,86 | 82,35 |            55% |

Đây là số đo trên máy phát triển. Chưa xác minh cấu hình PM2 đang chạy hoặc số người tối đa trên VPS.

Chạy ở hai cây làm việc có cùng tệp đo và cùng phụ thuộc. Dùng dữ liệu giả, HTTP loopback và API giả. Chọn bốn CPU được phép nếu hệ thống không cấp số 0–3.

```bash
taskset -c 0-3 node scripts/bench-stt-cpu.mjs
BENCH_STT=1 taskset -c 0-3 npm test -- sttBody.test.ts -t 'đo HTTP' --reporter=verbose
```

Lệnh đầu dùng bốn worker để đo giải mã và chuẩn bị dữ liệu. Lệnh sau chạy một máy chủ Express với parser, kiểm tra nguồn gửi và xử lý STT thật. Xác thực, giới hạn tốc độ, ghi nhận lượt và nhận dạng giọng nói được mô phỏng. Mỗi kích thước chạy một lô làm nóng rồi lấy trung vị 15 lô, mỗi lô 8 yêu cầu đồng thời. So với mốc `6597580a`, sao chép riêng hai tệp đo sang cây gốc trước khi chạy. Kết quả không bao gồm Nginx, mạng ngoài, PostgreSQL hoặc chi phí nhà cung cấp.
