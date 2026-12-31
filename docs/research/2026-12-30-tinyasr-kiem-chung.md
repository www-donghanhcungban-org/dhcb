# Kiểm chứng TinyASR trong bản thử nhập liệu

30/12/2026 · [GOAL-2026-1230](../goals/GOAL-2026-1230.md) · [Tiêu chí đo](../specs/2026-12-30-tinyasr.md)

## Kết luận sử dụng

Giữ cơ chế xem lại và sửa trước khi chèn. Không coi chữ nhận dạng là bằng chứng phát âm hoặc là nguyên văn lỗi người học. Cả hai cấu hình đều làm mất lỗi có chủ đích trong câu “She go to school” ở cả năm giọng thử. Chưa đạt điều kiện mở cho người học. Cần xác minh lại bằng bản ghi người thật có quyền sử dụng và bản chép chuẩn độc lập.

## Điều kiện thử

- Nền ứng dụng `4005773b`, tài liệu `ebbeef5b`. Bốn tệp tại [TinyASR c2e03f2](https://github.com/dkaraush/tinyasr/tree/c2e03f26442ab2e4b9e14c3919a85eede2f86d84) đều khớp SHA-256 trong đặc tả. Kích thước thực sau giải nén VAD 2.204.103 byte, mô hình en 38.257.705 byte và vi 41.179.177 byte.
- Node 24.21.0, một luồng WASM, chỉ nhập hàm đồng hồ env.now. Nạp VAD và một mô hình, giải phóng bản sao đầu vào sau khi nạp. Dùng API tệp với đúng mã ngôn ngữ, không dùng gợi ý từ vựng. Mỗi câu đẩy một khối, đọc toàn bộ kết quả sau push và finish. Thời gian tính từ khởi tạo lượt tới giải phóng lượt, không gồm tải mô hình, thu âm, tạo giọng hay giao diện.
- Tạo giọng tổng hợp cục bộ bằng bộ lọc flite của FFmpeg. Ví dụ tái tạo mẫu dưới dạng PCM Float32 mono 16 kHz trong thư mục thử tạm.

```bash
ffmpeg -loglevel error -f lavfi -i "flite=text='She go to school':voice=slt" -ac 1 -ar 16000 -f f32le speech.pcm
```

Không dùng dịch vụ trả phí, giọng người học hoặc dữ liệu production. Văn bản đầu vào tổng hợp chưa được người nghe xác nhận nên không thể quy mọi sai khác cho bộ nhận dạng.

## Kết quả ban đầu

Giọng slt. Mỗi ô thời gian là một lần đo. Bỏ khác biệt dấu kết câu khi trình bày.

| Câu đưa vào bộ tổng hợp                   | Bản chép chung của beam 1 và 4            | Beam 1 (ms) | Beam 4 (ms) |
| ----------------------------------------- | ----------------------------------------- | ----------: | ----------: |
| I did not pay fifteen dollars             | I did not pay $15                         |         529 |         565 |
| She go to school                          | She goes to school                        |         371 |         394 |
| Open my notes                             | Open my notes                             |         324 |         346 |
| Turn left at the next traffic light       | Turn left at the next traffic light       |         532 |         562 |
| Search for English lessons                | Search for English lessons                |         434 |         470 |
| I want to change my appointment to Friday | I want to change my appointment to Friday |         659 |         722 |

Lặp riêng câu sai ngữ pháp với 5 giọng, mỗi giọng chạy cả hai beam. Nhóm awb, rms, slt đều cho “She goes to school”. Nhóm kal, kal16 đều cho “She wrote to school”. Không cấu hình nào giữ đúng dạng “go”. Tách thay đổi cách viết số khỏi lỗi đảo nghĩa khi rà tay, không sửa quy tắc tính WER sau khi xem kết quả.

Hai mô hình đều trả rỗng cho 3 giây im lặng tuyệt đối ở cả hai beam. Bộ nhớ tuyến tính WASM quan sát sau lượt en là 89,875 MiB, vi là 92 MiB. Đây chỉ là kích thước vùng nhớ WASM ở thời điểm đo. Chưa có số liệu RAM đỉnh.

## Kiểm tra tiếng Việt

Dùng eSpeak NG 1.52.0 trong thư mục tạm, tốc độ 145, ba giọng vi, vi-vn-x-central và vi-vn-x-south. Chuyển sang PCM mono 16 kHz qua FFmpeg. Sáu câu “Tôi chưa trả tiền”, “Tôi đã trả tiền”, “Hẹn thứ ba lúc chín giờ”, “Mở ghi chú của tôi”, “Tìm bài học tiếng Anh”, “Đặt lịch vào thứ sáu” đều cho kết quả rỗng ở cả hai beam, tổng cộng 36 lượt. Ép đầu vào UTF-8 và lặp lại với vi, beam 1 vẫn rỗng, độ dài 1,47–2,15 giây.

Thử giọng vi, beam 1 với hai câu dài hơn. Câu “Xin chào bạn, hôm nay là một ngày đẹp trời, chúng ta cùng học tiếng Anh nhé” dài 5,35 giây giữ đủ từ. Câu “Hôm nay chúng ta sẽ học một bài mới ở trường” dài 3,36 giây thành “Chúng ta sẽ gặp một bài mới ở trên”. Chưa tách được ảnh hưởng giọng tổng hợp, khâu phát hiện tiếng nói và bộ giải mã. Không suy rộng thành tỷ lệ lỗi của người Việt. Với sáu câu ngắn giọng vi, API phiên cho năm kết quả rỗng và một đoạn “Chín giờ”. Thử API tệp khi thêm 0,5 giây im lặng mỗi đầu có hai câu chấp nhận được, hai sai và hai rỗng. Không thêm khoảng lặng vào sản phẩm dựa trên tập thử này.

## Khả năng chạy trong trình duyệt

Chromium 161.0.8219.4 qua Playwright trên địa chỉ localhost giả lập, phản hồi dựng từ hàm tạo CSP của ứng dụng. Worker tĩnh cùng nguồn nhận byte WASM từ trang để chạy WebAssembly.compile. Thử nghiệm này kiểm tra biên dịch, chưa chạy suy luận trong trang sản phẩm.

| Header của trang và Worker                                                                                                   | Kết quả                              |
| ---------------------------------------------------------------------------------------------------------------------------- | ------------------------------------ |
| Cùng dùng buildAppCsp hiện hành                                                                                              | Biên dịch được                       |
| Cùng cưỡng chế buildStrictCsp                                                                                                | Trình duyệt chặn WebAssembly.compile |
| Trang cưỡng chế buildStrictCsp, riêng Worker có default-src 'none', script-src 'self' 'wasm-unsafe-eval', connect-src 'self' | Biên dịch được                       |

Trong mã hiện tại, CSP chặt mặc định chỉ báo cáo. Phương án riêng cho Worker mới là phép thử trong bộ giả lập. Đã thử riêng bản dựng Vite trong Chromium qua phản hồi mô phỏng cùng nguồn với buildAppCsp hiện hành và tắt Service Worker ở ngữ cảnh thử. Bản mặc định không hiện mic nhập chữ và không tải gói. Bản bật D1–D7 chép đúng mẫu tiếng Anh qua mic ảo, cho chèn và hoàn tác. Chưa kiểm tra header thực tế trên máy chủ triển khai. Không sửa CSP.

## Cách chạy thử cục bộ

Bản thử nằm trên nhánh riêng. Cờ mặc định tắt. Dùng Node 24 ở thư mục gốc và bốn tệp đã được phép thử cục bộ từ phiên bản trên. Thư mục nguồn cần có `tinyasr.wasm`, `silero_vad.onnx.gz`, `vi.tzf.gz` và `en-ru-uk.tzf.gz`. Lệnh chuẩn bị xác thực độ dài và SHA-256, chép bản dùng thử vào `apps/dhcb/public/tinyasr/` đã được Git bỏ qua. Vite vẫn có thể chép chúng vào bản dựng. Không phân phối bản dựng này khi chưa duyệt nguồn gốc, giấy phép và thông báo kèm theo.

```bash
node --import tsx scripts/prepare-tinyasr.ts /duong/dan/thu-muc-nguon
VITE_TINYASR_GROUPS=D1,D2,D3,D4,D5,D6,D7 npm run dev
```

1. Trên localhost, vào `/uu-dai`, chọn một đoạn chữ trong ô tìm kiếm và bấm mic trong ô. Chọn ngôn ngữ rồi xác nhận tải. Lần đầu cần khoảng 37,78 MiB cho tiếng Việt hoặc 34,55 MiB cho tiếng Anh. Hai gói dùng chung WASM và VAD.
2. Bấm **Ghi âm** mới xin quyền micro. Dừng trong vòng 60 giây, kiểm tra chữ rồi sửa, ghi lại hoặc hủy. Bấm **Chèn** để thay vùng chọn. Có thể hoàn tác ngay trong ô. Khi dùng Speaking, chọn **Gõ hoặc nhập giọng nói trên máy** trước. Nút hội thoại có sẵn vẫn dùng luồng cũ.
3. Để gỡ, mở mic, chọn ngôn ngữ và bấm **Xóa gói**. Khi xóa ngôn ngữ cuối cùng, bộ nhớ đệm riêng được xóa. Gõ tay vẫn hoạt động khi từ chối mic, máy thiếu tính năng hoặc tải gói lỗi.
4. Bật riêng từng nhóm bằng danh sách tương ứng, ví dụ `VITE_TINYASR_GROUPS=D3`. Để tắt, bỏ biến rồi khởi động lại Vite hoặc dựng lại, tải lại trang và kiểm tra không hiện mic nhập chữ. Tắt cờ không tự gỡ gói đã tải. Không có công tắc từ xa trong bản thử.

Trên Chromium, dùng nguồn mic ảo phát tiếng Anh tổng hợp qua MediaRecorder thật, giải mã về 16 kHz mono và chạy Worker với WASM, VAD và gói tiếng Anh thật. Với câu “Please open the window and turn off the light.” đã thấy đúng bản chép trong hộp xem lại. Sau hơn hai giây ô gốc vẫn là “Hi team”. Sửa thành “everyone”, chèn thay “team” được “Hi everyone”, con trỏ ở vị trí 11. Hoàn tác về “Hi team”. Không có yêu cầu tới `/api/stt`. Mở lại khi đã có gói hợp lệ không tải thêm. Đây là thử nghiệm với API ứng dụng được giả lập.

Thử thêm gói tiếng Việt trong Chromium ở chiều rộng 390 px. Với nguồn mic ảo eSpeak NG, bản chép là “Hôm nay là một ngày đẹp trời, chúng ta cùng học tiếng Anh nhé.”, thiếu “Xin chào bạn” ở đầu. Đường thu và API tệp chạy trực tiếp cho kết quả khác nhau. Cần kiểm tra riêng thời điểm bắt đầu thu, xử lý tín hiệu của trình duyệt và VAD. Chèn “chào bạn” giữ đúng dấu. Sau hoàn tác, mở lại thấy gói đã tải. Xóa ngôn ngữ duy nhất rồi kiểm tra Cache Storage không còn `dhcb-tinyasr`.

Đối chiếu JSX bằng TypeScript với các vị trí trên nhánh đặc tả trong 35 tệp. Số ô D1 đến D7 lần lượt là 4, 3, 12, 9, 11, 5 và 4. Tên thẻ của các ô ngoài danh sách trong những tệp này giữ nguyên. Đây là phép kiểm tra mã nguồn. Cần kiểm tra tương tác và tác dụng phụ trên từng màn hình trước khi mở.

Bài tự động dùng nguồn âm và phản hồi Worker giả lập nên không cần bốn tệp lớn. Chạy khi chưa có Vite trên cùng cây làm việc.

```bash
VITE_TINYASR_GROUPS=D1,D2,D3,D4,D5,D6,D7 npm run test:e2e -- e2e/tinyasr.spec.ts
```

## Các phép thử phải bổ sung

- Bổ sung cặp “She go” và “She goes”, phủ định, số 15/50, giờ hẹn và tiếng Việt giữ dấu. Đánh giá từng giọng bằng bản chuẩn được kiểm độc lập, tách người nói giữa các tập.
- Kiểm tra ghi âm thật, codec, tải lại từ cache và thời gian tới lúc sửa được chữ trên Android, iPhone và desktop.
- Chưa có đối chứng cùng tệp với STT máy chủ. Không dùng thời gian một lần chạy hoặc câu tổng hợp để công bố WER, p95, tiết kiệm chi phí hoặc đạt AC7.
