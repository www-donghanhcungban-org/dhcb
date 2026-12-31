# Hội thoại cục bộ TinyASR + DongLao, WASM tùy chọn

**Trạng thái:** Proposed · 31/12/2026 · [Goal GOAL-2026-1231-voice-local](../goals/GOAL-2026-1231-voice-local.md)

Đề xuất bổ sung, chưa được duyệt để triển khai mã nguồn; không thay đổi quyết định đóng băng trong PROGRESS.md. `PROJECT.md` mục 3 hiện xác định Gemini end-to-end là định hướng voice mới: tuyến local STT → gateway hiện hành → TTS là phương án nghiên cứu bổ sung, không mặc định thay thế Gemini, provider, quota hay các chức năng hiện hữu. Chủ dự án phải quyết định phạm vi và hướng chuyển tiếp trước code.

> [!IMPORTANT]
>
> **Kiến trúc đề xuất: TinyASR + DongLao chạy ưu tiên trên thiết bị, WASM là lựa chọn tự nguyện.** DHCB nhận văn bản để xử lý AI, sau đó trả chữ để thiết bị tự tạo và phát âm thanh. Máy chủ âm thanh 2 vCPU/8 GB và máy GPU 6 GB chỉ bổ sung cho thiết bị không phù hợp hoặc nội dung cần chất lượng cao.
>
> Mục tiêu 1.000 cuộc gọi đồng thời là đích nghiệm thu, không phải năng lực đã được đo. Không mua GPU, gọi API trả phí, thay đổi cơ chế quyền hoặc triển khai production chỉ dựa trên kế hoạch này.

## 1. Mục tiêu, phạm vi và quyết định

Ngày 31/12/2026. Mốc mã nguồn được đối chiếu: [main 1faf1855 (#1679)](https://github.com/www-donghanhcungban-org/dhcb/commit/1faf1855bbfd503ca9533e7d740c46a929171a93). Bản kế hoạch dành để chủ dự án và phiên lập trình dùng làm tài liệu triển khai sau khi phê duyệt.

- Đích chính: hội thoại tự nhiên tiếng Việt, tiếng Anh và câu xen Anh–Việt với AI Bạn Đồng Hành; phản hồi âm thanh nhanh, cho phép ngắt lời, nhân vật 3D khớp tiếng.

- Phủ toàn diện nhưng theo từng lát cắt: nhập văn bản bằng giọng nói; Chat, Companion, Luyện nói hai chiều, CEFR, đọc gợi ý, từ vựng và bài học; ghi chú/biểu mẫu được duyệt; audio dùng lại; vận hành, bảo mật, quyền, số liệu và kiểm tải.

- Giữ chất lượng sư phạm: chép nguyên lời người học (kể cả lỗi ngữ pháp), giọng tiếng Anh bản ngữ ở phần học phát âm, không lấy ASR làm điểm phát âm. Không tự động sửa hoặc đánh giá nội dung học viên chỉ từ transcript.

- Tối ưu chi phí: không phí API STT/TTS cho đường local. Chi phí LLM, mạng, lưu trữ, điện và vận hành vẫn riêng, chưa đặt hạn mức tiền mới.

- Không tự mở lại công việc seed theo tháng, không thay giọng mặc định toàn hệ thống, không đưa audio người học sang nhà cung cấp nếu chưa có quyền cụ thể. Xuất bản là quyết định riêng.

## 2. Hiện trạng DHCB và điểm nối thực tế

[PROGRESS.md](https://github.com/www-donghanhcungban-org/dhcb/blob/1faf1855bbfd503ca9533e7d740c46a929171a93/PROGRESS.md) vẫn đóng băng mở rộng phạm vi đến khi có số đo người học thật. Goal TinyASR đã ở S1; #1673 hợp nhất đặc tả nhập liệu, chưa mở cho người học. Phải giữ nguyên phạm vi đã duyệt và xin duyệt đặc tả riêng cho cuộc gọi.

| Mã hiện hữu                                                                                                                                                                                                                                                                                                   | Hành vi và cách mở rộng                                                                                                        |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| [GOAL-2026-1230](https://github.com/www-donghanhcungban-org/dhcb/blob/1faf1855bbfd503ca9533e7d740c46a929171a93/docs/goals/GOAL-2026-1230.md), [spec TinyASR](https://github.com/www-donghanhcungban-org/dhcb/blob/1faf1855bbfd503ca9533e7d740c46a929171a93/docs/specs/2026-12-30-tinyasr.md)                  | S0 hoàn thành, S1 đánh giá. Tiếp tục theo S1–S8, không làm lại.                                                                |
| [liveCall.ts](https://github.com/www-donghanhcungban-org/dhcb/blob/1faf1855bbfd503ca9533e7d740c46a929171a93/apps/dhcb/src/lib/liveCall.ts)                                                                                                                                                                    | Đã có Silero VAD tải khi nhấn Gọi, WebAudio/mic, khử vọng, chủ phiên. Giữ tài nguyên chung; thay adapter nhận PCM/WAV.         |
| [Companion.tsx](https://github.com/www-donghanhcungban-org/dhcb/blob/1faf1855bbfd503ca9533e7d740c46a929171a93/apps/dhcb/src/pages/companion/Companion.tsx)                                                                                                                                                    | Hiện transcribeCall rồi gửi chat; phát lời AI ở onDone sau kiểm chủ lượt và safety. Thay đúng ranh giới, giữ quyền hủy.        |
| [companionApi.ts](https://github.com/www-donghanhcungban-org/dhcb/blob/1faf1855bbfd503ca9533e7d740c46a929171a93/apps/dhcb/src/lib/companionApi.ts)                                                                                                                                                            | Đã có SSE /api/companion, xử lý chunk/done/safety. Tái sử dụng; không bắt buộc xây WebSocket mới.                              |
| [Speaking.tsx](https://github.com/www-donghanhcungban-org/dhcb/blob/1faf1855bbfd503ca9533e7d740c46a929171a93/apps/dhcb/src/pages/subjects/english/Speaking.tsx), [sttServer.ts](https://github.com/www-donghanhcungban-org/dhcb/blob/1faf1855bbfd503ca9533e7d740c46a929171a93/apps/dhcb/src/lib/sttServer.ts) | Luồng cũ ghi âm, upload base64, tính lượt. Local rẽ nhánh trước upload, bộ đếm và tự gửi.                                      |
| [tts.ts phía web](https://github.com/www-donghanhcungban-org/dhcb/blob/1faf1855bbfd503ca9533e7d740c46a929171a93/apps/dhcb/src/lib/tts.ts), [speechTrack.ts](https://github.com/www-donghanhcungban-org/dhcb/blob/1faf1855bbfd503ca9533e7d740c46a929171a93/apps/dhcb/src/lib/speechTrack.ts)                   | Dùng chung phát âm/giải mã/cache/khẩu hình, có fallback cũ. Thêm adapter local sau bộ điều phối, không mở đường fallback ngầm. |
| [core-ai/stt.ts](https://github.com/www-donghanhcungban-org/dhcb/blob/1faf1855bbfd503ca9533e7d740c46a929171a93/packages/core-ai/stt.ts), [core-ai/tts.ts](https://github.com/www-donghanhcungban-org/dhcb/blob/1faf1855bbfd503ca9533e7d740c46a929171a93/packages/core-ai/tts.ts)                              | Hạn mức, auth, cache và hoàn lượt do server quản lý. Giữ nguyên, provider local là tuyến riêng có hợp đồng.                    |

[PR #1679](https://github.com/www-donghanhcungban-org/dhcb/pull/1679) tối ưu POST /api/stt hiện có (Groq/OpenAI), số đo mock/local không chứng minh năng lực cuộc gọi. Runbook [STT VPS 4 CPU](https://github.com/www-donghanhcungban-org/dhcb/blob/1faf1855bbfd503ca9533e7d740c46a929171a93/docs/ops/stt-vps-4cpu.md) nêu giới hạn đồng thời trên từng PM2 worker, không phải hàng đợi toàn cục. Chưa có bằng chứng nghiệm thu TinyASR hoặc DongLao trong live voice ở mốc này.

## 3. Kiến trúc kiến nghị

**Client-first, server fallback có giới hạn và theo quyền.** Không đưa logic quyền, LLM, tài khoản hoặc thanh toán vào Worker.

```mermaid
flowchart TD
  A["Người dùng / PWA"] --> B["Mic + VAD + quản lý lượt"]
  B --> C["TinyASR local WASM (tùy chọn)"]
  B --> D["TinyASR CPU dự phòng (xin quyền audio riêng)"]
  C --> E["Transcript đã chốt"]
  D --> E
  E --> F["DHCB backend: auth, consent, safety, hạn mức, LLM SSE"]
  F --> G["Lời AI đã qua cổng an toàn"]
  G --> H["DongLao local WASM (tùy chọn)"]
  G --> I["Audio cố định có sẵn / R2"]
  G --> J["DongLao native worker có giới hạn"]
  H --> K["Phát tiếng + nhân vật 3D"]
  I --> K
  J --> K
```

**Chế độ 1 (ưu tiên):** TinyASR WASM + DongLao WASM. Máy chủ chỉ nhận transcript đã chốt theo quyền xử lý AI, trả chữ; thiết bị tự tạo audio và khẩu hình. Không giữ mic/Worker khi chỉ gõ.

**Chế độ 2:** TinyASR local + TTS native trên máy CPU/GPU khi máy khách không tạo âm được. Các câu cố định có audio được ưu tiên phát lại từ cache.

**Chế độ 3:** STT và TTS native trên VPS âm thanh 2 vCPU/8 GB khi thiết bị không hỗ trợ và người dùng chủ động chọn gửi audio cho lượt mới. TTS dự phòng có hàng đợi giới hạn; nếu hết tải dùng chữ. Không tự gọi API tính phí hoặc tự nạp dữ liệu cho provider khác.

**Chế độ 4:** Chỉ văn bản, nghe mẫu có sẵn nếu có. Luôn hoạt động khi mic bị từ chối, model chưa tải, hết tài nguyên hoặc TTS lỗi. Nội dung AI vẫn cần mạng; TinyASR/TTS local có thể nhận dạng/đọc chữ sẵn khi offline.

## 4. TinyASR: một engine, hai chế độ sử dụng

Mở rộng engine từ goal hiện có, không triển khai engine STT thứ hai. Duy trì phân biệt giữa:

- **Nhập chữ:** người dùng dừng, xem lại, chỉnh và bấm Chèn. Không tự gửi, không gọi STT server, không thay điểm hoặc bộ đếm.

- **Gọi trực tiếp:** xin phép riêng cho chế độ gọi, xác định dữ liệu gửi đi. VAD phát hiện lượt, chép câu hoàn chỉnh; tự gửi transcript đã chốt chỉ khi người dùng chủ động mở chế độ và đã cấp quyền xử lý AI. Có nút dừng, chuyển chữ, tắt mic và chọn xác nhận thủ công.

TinyASR của Telegram INT4, ZIPformer, [Apache 2.0](https://huggingface.co/TelegramMessenger/TinyASR), gói vi khoảng 35,1 MiB, en khoảng 31,9 MiB. Spec hiện có đã ghim upstream `c2e03f26442ab2e4b9e14c3919a85eede2f86d84`, kiểm hash và nêu tổng tải gồm WASM/VAD 37,78 MiB (vi), 34,55 MiB (en), 69,64 MiB (cả hai). Không tự nâng theo main upstream.

Tiếp tục S1: chuẩn hóa cách chấm; S2: WASM đơn luồng SIMD, Worker riêng, chạy mẫu vi/en và kiểm CSP; S3–S13 làm tiếp theo [goal hiện hữu](https://github.com/www-donghanhcungban-org/dhcb/blob/1faf1855bbfd503ca9533e7d740c46a929171a93/docs/goals/GOAL-2026-1230.md). Dùng API file đã ghim để lấy kết quả cuối. Live streaming partial là lát cắt riêng sau khi kiểm API, không gửi từng từ lên LLM. So beam 1/4 và end-of-turn trên thiết bị.

Chọn ngôn ngữ theo bài/phiên, không tự đổi giữa lượt. Gói vi và en khác nhau; thử TinyLID chỉ sau khi đo riêng độ đúng và chi phí chuyển model. Với câu xen ngôn ngữ, không tự ghép hai kết quả nhận dạng; người học chọn hoặc sửa bản chép. Không lấy chỉ số FLEURS của nhà phát triển làm WER của trẻ, học sinh hoặc người dùng DHCB.

## 5. DongLao: hướng triển khai native trước, WASM sau

[DongLao v1](https://github.com/DongLaoAI/donglao-tts) chuyên Anh–Việt, MIT, có student 28,6M tham số backbone cùng decoder; teacher 85,2M backbone chỉ PyTorch. F16 GGUF 77 MiB, Q8_0 60 MiB, ONNX 464 MiB. Audio gốc 24 kHz; không bật AudioSR 48 kHz trong gọi trực tiếp khi chưa cần thiết. Dự án công bố TTFA 19 ms với Q8_0, 4 luồng Threadripper; benchmark đã chuẩn bị phoneme và latent giọng, không phải độ trễ PWA.

### Native: mẫu vàng và máy chủ dự phòng

- Ghim commit runtime, trọng số, codec, sea-g2p, bộ chuẩn hóa, từ điển phát âm, voice latent; tạo manifest SHA-256 và kiểm quyền giọng/NOTICE. F16 GGUF làm đường chuẩn; so Q8_0 và PyTorch teacher trên cùng câu và seed. Chọn F16 khi Q8_0 giảm độ rõ, không hạ chất lượng chỉ để đạt tốc độ.

- Thử runtime Rust native ([tài liệu](https://github.com/DongLaoAI/donglao-tts/blob/main/rust/README.en.md)) hoặc C++/ggml. Dùng giọng tổng hợp đi kèm có quyền sử dụng; xác minh giọng khớp nhân vật. Tạo voice latent một lần, không mang voice encoder 312 MiB vào mỗi máy khách/instance.

- Đo giai đoạn chuẩn hóa, phonemize, tạo 80 ms frame đầu, decode, phát âm thanh thực, tổng RTF (thời gian tạo/chia độ dài audio), peak RSS và CPU. Chọn một runtime native có kết quả đầy đủ.

- Máy 2 vCPU/8 GB: thử một tiến trình model resident, 1–2 luồng tổng, không nhiều process nhân RAM; giới hạn tổng thread của STT/TTS. Máy GPU 6 GB: thử teacher hoặc DongLao PyTorch batch nếu chất lượng thực sự tốt hơn. Không mặc định driver/GPU 6 GB có thông lượng như benchmark card khác.

### WASM/PWA: tùy chọn theo khả năng thiết bị

Chưa có bằng chứng DongLao chạy trọn vẹn PWA. Tiến hành proof-of-concept trên demo biệt lập, không ghép ngay vào trang chính. Hướng ưu tiên Rust vì runtime đã có sea-g2p; thay đường đọc file/mmap, RNG và thread pool native bằng ArrayBuffer từ JS, bọc API WASM; triển khai kernel portable/simd128 và kiểm kết quả. Rust native có AVX2/AVX-512, không đồng nghĩa tự có tối ưu WASM. Hướng B: C++/ggml qua Emscripten, bỏ dlopen và xử lý sea-g2p tương thích. Hướng C: ONNX Runtime Web nếu hai hướng GGUF không đạt, cần port vòng autoregressive + codec và frontend; ONNX 464 MiB không phải ưu tiên cho điện thoại.

Giai đoạn 1 xuất audio từ câu ngắn với latent đã ghim, cùng bộ phoneme mẫu native. Giai đoạn 2 port sea-g2p và normalization đầy đủ Việt–Anh; so chính xác token/phoneme, dấu, số, thuật ngữ, dictionary, câu xen tiếng. Giai đoạn 3 stream frame theo demand, hủy/giải phóng khi xuống nền, quản lý bộ đệm. Không khóa điện thoại vào phiên chất lượng thấp nếu không đạt. Không yêu cầu WebGPU; nếu có bản WebGPU hợp lệ thì thử riêng.

So native/wasm từ cùng model entry, cấu hình và seed. Không lấy WAV có đúng độ dài hay module load thành công để kết luận chất lượng. Kiểm audio thực, tỉ lệ câu sai/đọc lặp/đọc thiếu, độ tự nhiên, RTF, CPU/pin trên điện thoại. Nếu WASM không qua gate, giữ native fallback và mở PWA sau; không ép đổi model hay hạ ngưỡng.

## 6. Tùy chọn người dùng, nhận diện thiết bị và quản lý tải

Giao diện cài đặt âm thanh có ba lựa chọn rõ ràng: **Trên thiết bị (WASM)**, **Máy chủ được phép**, **Chỉ văn bản / audio có sẵn**. Chưa bật mặc định cho toàn dân. Kiểm capability khi mở phần cài đặt, không suy từ tên trình duyệt:

- HTTPS, mic/audio context, Worker, WebAssembly, SIMD, dung lượng còn lại; đánh giá nhiệt/hiệu năng qua bộ thử ngắn có thời gian giới hạn. Không dựa riêng deviceMemory (không nhất thiết có trên iOS).

- Chỉ tải mô hình khi bấm bật/tải, thông báo dung lượng, tiến độ, hủy và xóa gói. PWA có thể bị dọn cache; không hứa giữ mẫu mãi. Prefill trước cuộc gọi khi người dùng đồng ý, không tải 70–150 MiB trên trang đầu.

- Một Worker STT và một Worker TTS tối đa mỗi phiên; không chạy ASR/TTS nặng làm nghẽn main thread hoặc 3D. Mic, audio playback và tab chỉ có một chủ lượt. Có giới hạn RAM/timeout; chọn chạy luân phiên khi máy yếu, không đồng thời tùy tiện.

- Bản đầu WASM đơn luồng SIMD. Đa luồng hay cross-origin isolation (COOP/COEP) là thử nghiệm riêng, phải chứng minh không phá đăng nhập OAuth, CDN/R2, iframe và origin Runner. Không bật header toàn site vô điều kiện, không nới CSP, không dùng blob Worker chỉ để qua chặn.

- STT assets và TTS assets độc lập cùng origin, tên bất biến theo phiên bản, tải từ CDN cùng origin hoặc tuyến mirror được duyệt. SHA-256 cả file nén, trần giải nén, xác minh đủ bộ trước kích hoạt; chống tải dở và xóa trùng hai tab.

- [sw.js](https://github.com/www-donghanhcungban-org/dhcb/blob/1faf1855bbfd503ca9533e7d740c46a929171a93/apps/dhcb/public/sw.js) hiện có KEEP và SWR; bổ sung cache model riêng vào KEEP, bỏ đường model khỏi SWR và precache. Khi nâng phiên bản, không trộn WASM, vocoder, model, voice, từ điển giữa hai bản; release cũ vẫn đọc được đến khi không còn phiên dùng.

**Ước tính dung lượng:** vi TinyASR 37,78 MiB đầy đủ theo spec + DongLao F16 77 MiB = khoảng 114,78 MiB trước runtime/voice/dictionary TTS; cả vi/en khoảng 146,64 MiB trước phần còn thiếu. Với 1.000 lượt tải lạnh gói hai tiếng, tối thiểu khoảng 143 GiB payload. Trên đường 10 Mbit/s, riêng 147 MiB mất khoảng 2 phút. Không đưa tải lạnh vào KPI 1–2 giây của cuộc gọi nóng. Cần đo manifest thật trước phát hành, không dùng các kích thước quảng bá thay thế tổng tải.

## 7. Quy trình hội thoại trực tiếp và chống ngắt nhầm

Tái sử dụng `openLiveCall`, Silero, audio ownership và SSE hiện hành. Không mở WebSocket mới nếu SSE + request chuẩn và native streaming đủ đáp ứng nhu cầu. Một lượt có `callId/turnId/segmentId`, chủ phiên, ngôn ngữ, phiên bản. Trạng thái đề xuất: idle → prewarm → listening → hearing → finalizing → sending → waiting → speaking → listening. Lỗi/hủy đi về idle hoặc text, không kẹt mic.

1. Chạm Gọi, giải thích quyền, xác nhận model sẵn sàng, mở khóa audio bằng thao tác chạm rồi xin quyền mic. 16 kHz mono STT được chuyển từ tần số thực thiết bị với resampling chống alias.

2. Cắt tiếng bằng VAD; giữ vừa đủ PCM trong RAM, giới hạn câu nói theo spec cuộc gọi (thử 30/60 giây). Partial chỉ hiển thị, không gửi chat. Final transcript xác định một lần, bỏ im lặng, nhận diện lỗi có nút nói lại.

3. Gọi /api/companion qua pipeline server hiện hữu, gửi transcript cuối đã được cho phép. Không gửi audio nếu engine local hoạt động. Mọi quyết định hành động, đánh giá, dữ liệu học và hạn mức vẫn server hoặc action confirmation.

4. Hiện tại onChunk chỉ hiện văn bản, TTS ở onDone. Bước đầu giữ onDone để không đọc nội dung provisional trước cuối safety. Sau đó muốn AI nói khi LLM còn sinh chữ phải có hợp đồng riêng phân đoạn **đã được duyệt phát**, không đọc trực tiếp token chưa chốt; chặn đoạn bị thay thế, khủng hoảng hoặc dữ liệu lỗi. Mục tiêu độ trễ phụ thuộc LLM; không đánh đổi an toàn để đạt số.

5. Đưa text qua assistantSpeech (bỏ code/Markdown không phù hợp), chuẩn hóa lời nói và chọn giọng theo language/portrait. Chia theo câu/cụm có dấu nghỉ, giữ thứ tự; không tạo fragment vô nghĩa. DongLao stream PCM, queue giới hạn; khi người dùng nói tiếp thì hủy segment hiện tại ngay, xóa bộ đệm một cách xác định.

6. Khử vọng bằng đường capture hiện có, thử cả loa ngoài và tai nghe; không coi tiếng AI là người nói. Giữ ngắt lời an toàn cả khi đang tải model, mạng ngắt, reconnect, đổi tài khoản hoặc mất foreground. Không tự gửi lại turn đã được backend nhận khi timeout; đối chiếu receipt để không nhân chat/lượt.

7. Giữ safety late-read hiện có trong companionApi khi người dùng rời trang, không để lời nói từ lượt cũ resume. Chuyển sang chat khi mất realtime; không tự đổi nhà cung cấp, không tự phát audio giọng khác.

**Test điểm khó:** cùng micro mà người dùng nói và AI phát tiếng; 10 lần ngắt lời liên tục; user đổi tab/tắt PWA giữa xử lý; LLM trả safety cuối; lần gọi cũ tới sau lần mới; cả hai người dùng dùng chung máy, logout/login. Kết quả phải không rò dữ liệu, không nhân lượt, không phát âm thanh sai chủ.

## 8. API, quyền, cache và dữ liệu

Đề xuất adapter dùng chung (tên minh họa, chưa tạo tệp): SpeechRecognitionEngine (prepare, start, pushPCM, finalize, cancel, dispose) và SpeechSynthesisEngine (prepare, synthesize hoặc stream, cancel, dispose). DTO strict Zod, version engine/pack, request/turn/segment ID, language, rate, voiceId, typed array transfer, mã lỗi enum. Không truyền token/auth vào Worker. Không để Worker trả về lệnh thực thi.

**Server:** tiếp tục dùng /api/stt cho máy chủ sau khi được phép, thêm adapter TinyASR local service nếu cần; /api/tts giữ response cache/key/iv cũ, triển khai provider DongLao sau gate. Tuyến streaming nội bộ chỉ là đề xuất cần spec riêng; xác thực dịch vụ VPN, allowlist model/voice, max bytes, max seconds, request ID/idempotency, TTL hàng chờ, disconnect cancellation, health/ready. Không mở port trực tiếp. TTS/STT nội bộ không có khóa của bên tính phí, không log text/audio, không gọi lại cloud khi lỗi. Đặt provider paid fallback mặc định tắt cho tuyến thí điểm. Không tự phá fallback cũ của tính năng chưa migrate.

**Dữ liệu:** [spec quyền xử lý/lưu](https://github.com/www-donghanhcungban-org/dhcb/blob/1faf1855bbfd503ca9533e7d740c46a929171a93/docs/specs/2026-12-30-du-lieu-tren-thiet-bi.md) áp dụng cho mọi client, cache, hệ thống nền và nhà cung cấp. Mic consent, quyền gửi transcript cho AI, quyền gửi audio dự phòng, quyền lưu và quyền clone giọng là các mục độc lập. Nội dung phát sinh từ chat chỉ ở RAM/thiết bị theo quyền; không lưu cả audio mẫu, transcript, câu trả lời hay hash có thể dò ngược lên shared cache, log, dịch vụ phân tích. Hủy quyền/tài khoản xóa dữ liệu đúng phạm vi. Không đồng ý STT server thì giữ bản nháp/gõ, không chuyển recording đang có lên server.

**Hạn mức:** giữ kiểm quyền ở backend và bảo toàn usage receipt hiện hữu nếu request đã được gửi. Không tính lượt provider STT/TTS cho local inference không gọi provider. Nếu muốn hạn mức sử dụng local, lập spec riêng về quyền, counters và bằng chứng; không tin client tự khai báo. Không thay đổi billing/quyền/hệ thống ủng hộ. TTS cache hit cũ, local hit và server generation phải là loại sự kiện tách biệt. Không trừ lượt hai lần khi abort/reconnect/cache race.

**Cache audio:** giữ mã hóa AES-GCM, auth và logic retrieval hiện tại. Không đổi giọng/codec rồi dùng key cũ. Namespace mới cho model và hash phiên bản trọng số, format, normalizer, lexicon, voice latent ID/hash, language, rate, text đã chuẩn hóa và version timeline. Hash phải phù hợp với quyền lưu, chỉ public fixed content mới dùng chung; audio riêng không global. Đối với shared seed, giữ claim/dedup từ tts_cache_pending, recheck cache trước quota, bổ sung token lease/fencing nếu worker kéo dài; worker cũ không được ghi kết quả khi lease hết. Migration chỉ nếu spec/compat yêu cầu. Kiểm lại luồng cache IndexedDB và TTL hiện hành cho dữ liệu tư nhân, đừng tự xóa kho cũ.

**Bảo mật assets:** pin nguồn, kiểm tra upstream và dependency trước build; không tải mã động remote lúc chạy, không nới sandbox; cung cấp notices điều kiện MIT/Apache và giọng có quyền thật. Không lấy voice clone từ người học, không bắt nhập âm thanh mẫu, giọng nhân vật dùng preset hợp lệ đã rà soát.

## 9. Nhân vật 3D, bài học và seed audio

- Dùng chung speechTrack, VisemeFrame/speechShapes, audio playback ownership. Với audio fixed file, lưu timeline cùng đúng hash audio/giọng/version; mốc cũ bị từ chối khi thay audio. Với local streaming, áp dụng mốc từ mẫu đã phát (sample counter), trừ thời gian tạm dừng, không dùng timer wall-clock hoặc queue time.

- DongLao xuất audio 24 kHz, không có bằng chứng phoneme timestamp chính xác ở API hiện hành. Có thể tạo timeline ước lượng bằng sea-g2p/độ dài âm thực và envelope RMS, ghi origin estimated. Đừng gọi mốc này là forced alignment. Với seed cần chất lượng cao, chạy forced-alignment offline có chứng cứ nếu chọn được model phù hợp, rồi giữ file audio+timeline bất biến. Khi hủy, đưa môi về REST ngay, không tiếp tục phát mốc cũ. Duy trì chức năng 3D hiện hữu trên iPhone/Android, reduced-motion và chế độ tắt 3D cho máy yếu.

- Học tập: giọng bản ngữ en cho từ/ví dụ/CEFR; giọng vi cho giải thích. Luyện nói A/B giữ chiều và không tự chữa lỗi STT; dừng 60 giây như spec hiện có. Chấm phát âm vẫn theo cơ chế được duyệt, không dùng TinyASR để cho điểm.

- Seed trước những câu công khai ổn định: lời mở/kết thúc, feedback cơ bản, từ vựng, CEFR, ví dụ, hướng dẫn, lời nhắc hệ thống; lập danh sách từ kho nội dung được duyệt, so hash/phiên bản và xác minh file đọc được trước khi tạo lại. Dùng máy local DongLao teacher hoặc VoxCPM2 đã nghiệm thu nếu cần chất lượng cao. Lưu R2 chỉ audio nội dung được phép dùng chung, không lưu câu trả lời cá nhân.

- Nháp hàng đợi seed: dry-run đếm số hit/thiếu/corrupt/khác phiên bản; duyệt danh sách và giọng; tạo offline → QC → upload được duyệt → kiểm integrity → manifest atomic. Không bật lịch seed tự động; cần quyết định vận hành riêng.

- Gọi trực tiếp ưu tiên playback đã tồn tại và audio generated tại thiết bị. Với câu chat mới giả định cache hit 0% đến khi có số đo; không dựa vào seed để cam kết 1.000 cuộc gọi.

## 10. Quy hoạch 1.000 cuộc gọi và chi phí

Đích kiểm tải là 1.000 kết nối đồng thời, không phải 1.000 lượt/ngày. Kịch bản giả định để tách bottleneck: mỗi người gửi một lượt mỗi 30 giây, 6 giây audio AI mỗi lượt. Tổng 33,3 lượt/s và trung bình 200 audio đang phát. Nếu AI nói 35% thời gian, tải tương đương 350 luồng. Phát lại, sinh audio và số socket là ba đại lượng khác nhau.

| Tỷ lệ TTS trên thiết bị | Phần còn lại tạo ở server | Luồng âm thanh tương đương (200 playback) |
| ----------------------: | ------------------------: | ----------------------------------------: |
|                      0% |                      100% |                                       200 |
|                     50% |                       50% |                                       100 |
|                     80% |                       20% |                                        40 |
|                     90% |                       10% |                                        20 |
|                     95% |                        5% |                                        10 |

Không phải số luồng GPU thực tế; mỗi audio còn phụ thuộc RTF, batch, frontend, cache và burst. Ví dụ nếu server đo được throughput C giây audio mới trên một giây đồng hồ, dùng tối đa 70% C để tính admission; tải 33,3 × 6 × tỷ lệ server × (1 trừ cache-hit) phải nhỏ hơn 0,7C. STT dùng công thức riêng với số giây tiếng nói vào, không dùng cùng một quota. Khi fallback tăng đột ngột, không nhận đủ 1.000 lượt vào VPS nhỏ; ưu tiên text-only, không tràn hàng chờ.

Theo [VieNeu benchmark](https://github.com/pnnbao97/VieNeu-TTS/blob/main/docs/streaming.md), 16 luồng thực được đo trên RTX 3060 12 GB. Để tạo 200–350 luồng nếu toàn bộ server dùng cấu hình tương đương, tại 70% công suất cần khoảng 18–32 GPU. Không lấy đây làm yêu cầu mua sắm: local TTS càng nhiều, tải server giảm tương ứng. GPU 6 GB của chủ dự án phải đo riêng theo model/card thật.

**Mạng:** 200 audio đồng thời ở 24 kbps Opus là 4,8 Mbps payload, hoặc 76,8 Mbps nếu PCM 24 kHz mono 16-bit, chưa overhead. Local TTS không cần gửi audio qua mạng cho mỗi turn. Cold model download là tải riêng (hàng trăm GiB nếu ngàn máy tải cùng lúc); phân phối versioned/static qua CDN/R2, không dùng gateway LLM để phục vụ file model, tính chi phí request và lưu trữ riêng.

**LLM:** 33,3 lượt/s vẫn là sức tải thực nếu STT/TTS hoàn toàn local. Với câu trả lời giả định 60–120 token, khoảng 2.000–4.000 output token/s, chưa input context/auxiliary. Phải đối chiếu quota, tốc độ và độ trễ; không tự tăng account/paid tier. Dùng retrieval có giới hạn, context gọn và streaming text. Không đảm bảo 1.000 người nếu LLM hoặc băng thông là bottleneck.

**Hạ tầng ban đầu:** PWA client, backend hiện hữu, VPS 2 vCPU/8 GB chỉ audio fallback và gateway test biệt lập; máy 6 GB GPU tùy chọn tạo seed và worker chất lượng cao. Không gắn thêm LLM vào VPS âm thanh. Chi phí phát sinh thực tế tính theo R2, CDN, điện/GPU và LLM; không tuyên bố tất cả bằng 0.

## 11. Tiêu chí nghiệm thu và kế hoạch kiểm tải

Các ngưỡng dưới đây là đề xuất chất lượng cần duyệt, không phải kết quả đã đạt.

| Gate           | Điều kiện GO                                                                                                                                                                             |
| -------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Local STT      | Spec AC1–AC15; chênh lệch WER cận trên 95% ≤ 2 điểm % so đối chứng, CER vi có dấu; không tăng lỗi đổi nghĩa. p95 dừng đến chữ có thể sửa ≤2 s với mẫu 10 s, model nóng.                  |
| WASM TTS       | Đọc đúng hoạt động thực, không chỉ load module. Native F16 là baseline; không lỗi trọng yếu số/giờ/phủ định/phát âm dạy học; điểm nghe mù có biên chấp nhận đã chốt, ưu tiên chất lượng. |
| Hội thoại      | Mục tiêu p95 dừng nói → âm đầu tiên ≤2 s khi gói sẵn sàng và LLM/transport đạt. Báo cả warm/cold; nếu chưa đạt không quảng cáo là nói tự nhiên tức thời.                                 |
| Không giật     | Streaming RTF p95 ≤0,8 ở thiết bị được mở; không underrun/ngắt tiếng kéo dài. Đo frame 3D và CPU/nhiệt/pin so baseline.                                                                  |
| Ngắt lời       | Ngừng phát và mốc cũ trong ≤250 ms sau sự kiện đã xác nhận ngắt, không phát lại lượt cũ, không nhân request.                                                                             |
| Riêng tư       | 0 upload audio/nháp chưa đồng ý, 0 paid fallback, 0 lưu/log nội dung trái quyền, 0 cache chéo tài khoản.                                                                                 |
| Độ bền         | 30 lượt liên tiếp máy thật, thử cuộc gọi 20–30 phút; nhả mic/Worker/audio khi hủy, không tăng bộ nhớ liên tục, dữ liệu không tồn tại trái quyền.                                         |
| 1.000 cuộc gọi | Tải giả lập tách gateway/LLM/STT/TTS; p95, queue, CPU và memory không trượt theo thời gian, 429 có giới hạn rõ, outage không tràn fallback.                                              |

**Đánh giá chữ và giọng:** dùng tối thiểu bộ phát triển 50 câu/ngôn ngữ và nghiệm thu độc lập tối thiểu 20 người nói, 200 câu/ngôn ngữ theo spec hiện hữu; giữ lỗi nói thật và chuẩn hóa dấu riêng. TTS nghe mù so DongLao F16/Q8/teacher, native và WASM, cùng text/giọng/seed. Phân tầng Bắc-Trung-Nam, English native, tiếng Việt xen tiếng Anh, CEFR, tuổi phù hợp và môi trường yên/ồn. Câu trọng yếu: fifteen/fifty, didn't/did, từ khác dấu, số tiền/giờ, đơn vị, tên riêng. TTS đo lỗi bỏ/lặp chữ, tỷ lệ câu có lỗi nghiêm trọng và WER/CER từ một ASR độc lập, nhưng nghe thật quyết định giọng; không dùng ASR duy nhất để chấm cảm xúc. Hai người rà câu nghiêm trọng; xác định MOS tự nhiên/độ rõ/nhịp/giọng ổn định trước khi thử. Không dùng kết quả giả làm chất lượng thực, không dùng dữ liệu sản xuất hoặc giọng người học không có quyền.

**Thiết bị:** Chromium desktop, Android yếu/trung bình/cao, Safari iPhone và PWA Home Screen thật. Thử WASM 1 luồng và SIMD, cold/cache/evicted, quyền mic, môi trường mạng yếu, loa ngoài, tai nghe, text-only và khi máy TTS ở nhà tắt. Test iOS background/foreground, quyền micro và playback unlock. Đo wake-to-first-audio trên thiết bị, không dùng TTFA của engine thay thế độ trễ cuộc gọi.

**Kiểm tải không phát sinh phí:**

- Gateway 2 vCPU/8 GB với 1.000 socket/phiên giữ mở, fixed transcript/audio, zero providers. Mock SSE không thay đổi quyền. Tăng 10→50→100→250→500→1.000, mỗi mức đủ thời gian quan sát ổn định, jittered turn và đồng loạt gửi đầu lượt. Theo dõi p50/p95/p99, TCP reconnect, CPU, RSS, queue, outbound, backpressure, cấp quyền/429.

- Worker TinyASR và DongLao: 1/2/4 đồng thời trên VPS thật cách ly, 1/4/8 trên GPU; đo input seconds/s, audio generated seconds/s, RTF per stream, chờ, peak RAM, warm/cold/abort. Dừng tăng nếu queue dài dần, mất âm, CPU/RSS vượt ngưỡng. Không giả định đủ 1.000 TTS local chỉ từ số socket.

- End-to-end PWA thật, LLM mock, STT/TTS local; xác nhận 0 call ra ngoài và đúng lifecycle. Đo provider thật chỉ khi có phê duyệt dữ liệu/hạn mức riêng, không tự sử dụng quota production. Sau đó pilot 5→50→100 người tự nguyện; chỉ tăng từng gate có bằng chứng, 1.000 là nghiệm thu cuối.

- Outage: worker mất, máy cá nhân tắt, browser mất model, người dùng rút quyền hoặc tải nghẽn. Hàng đợi theo tổng số job/giây audio toàn dịch vụ, timeout hữu hạn, fair per-user, giới hạn reconnect; không tự upload 1.000 luồng vào VPS nhỏ, trả text rõ lý do.

Tái dùng [voice metrics local](https://github.com/www-donghanhcungban-org/dhcb/blob/1faf1855bbfd503ca9533e7d740c46a929171a93/docs/runbooks/voice-metrics-local.md); giữ cờ mặc định tắt, chỉ log histogram/count mã lỗi và version, không text/audio/hash học viên/token/IDs thật. Tách p95 cold/warm, route, cache hit/miss, cancel, queued/active và thực tế audible playback; không suy usage server từ log client.

## 12. Lộ trình PR theo thứ tự, không trùng goal TinyASR

Tiếp tục [vòng lặp delivery của DHCB](https://github.com/www-donghanhcungban-org/dhcb/blob/1faf1855bbfd503ca9533e7d740c46a929171a93/docs/AI_DELIVERY_LOOP.md). Mỗi PR là một phần nhỏ có bằng chứng độc lập; các PR có thay đổi quyền, data flow hoặc provider cần review quan trọng. Có thể song song nghiên cứu mẫu đo/browser/native nhưng tuần tự các contract, cache và quyền. Mỗi hàng dưới đây là milestone; chia nhỏ hơn nếu diff lớn.

| Mốc | Bàn giao                                                                                                   | Cổng để đi tiếp                                                                          |
| --- | ---------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| P0  | Spec bổ sung riêng live voice + DongLao + WASM optional và data flow, goal đề xuất liên kết GOAL-2026-1230 | Chủ dự án duyệt, giải quyết đóng băng phạm vi. Không sửa source trước đó.                |
| P1  | S1–S2 TinyASR hiện hữu: bộ chấm, pack vi/en, WASM Worker                                                   | Cùng persona/locale, checksum, CSP và fixture; không ghi đè goal cũ.                     |
| P2  | S3–S13 TinyASR dictation, 48 vị trí theo phụ lục, 13 xét riêng, 12 loại                                    | Chèn đúng ô, không tự gửi/nộp, AC1–15; chọn từng PR nhỏ.                                 |
| P3  | DongLao native lab, F16/Q8/teacher, voice manifest và corpus                                               | Audio local thực; chất lượng/tốc độ/giấy phép rõ, không provider paid.                   |
| P4  | Native audio service: auth VPN, queue, giới hạn giây, cancel, health                                       | Test tải 1/2/4 trên cấu hình 2 vCPU/8GB; không ảnh hưởng API cũ.                         |
| P5  | DongLao WASM proof: Rust/C++ hoặc ONNX Web, chuỗi G2P/PCM                                                  | Đúng âm native, device test, trần download/RAM, CSP; chưa đạt thì blocked riêng PWA TTS. |
| P6  | Quản lý model/cache cùng origin; lựa chọn WASM trên giao diện                                              | Thử cold, warm, cache eviction, permission, rollback, tắt cờ; không tải tự động.         |
| P7  | Adapter TinyASR cho liveCall, giữ consent/owner                                                            | VAD, final transcript, chọn mic và language; 0 upload sai phạm.                          |
| P8  | DongLao phát lời AI đã chốt, tts.ts + speechTrack                                                          | Không đổi action/safety; audio cũ và text-only còn nguyên; không voice-switch ngầm.      |
| P9  | Playback streaming, barge-in, 3D/viseme theo audio clock                                                   | Test thiết bị thật, proof không đọc chunk chưa duyệt; ngắt lời và hủy sạch.              |
| P10 | TTS cho nội dung học, CEFR và seed dry-run                                                                 | Đánh giá phát âm native, cache/versioned timeline và ACL; chưa mở lịch tự động.          |
| P11 | Bounded TTS/STT fallback, observability và load test 1.000 mock sessions                                   | Capacity gate, outage, quyền, p95; không gọi provider thật.                              |
| P12 | Pilot nội bộ, rồi người dùng có quyền chọn; mở từng nhóm thiết bị                                          | Từng mốc 5/50/100/250/1.000 theo bằng chứng, không tăng chỉ vì CI xanh.                  |
| P13 | Release candidate, rollback rehearsal, tài liệu vận hành                                                   | Chính chủ duyệt, đúng SHA đã test, CI xanh đầy đủ, rollback tested.                      |

Mỗi PR ghi: nguồn input/version, phạm vi, test trước/sau, kết quả thất bại, quyết định an toàn/chi phí, nợ còn lại và bước tiếp theo. Dùng `npm run codemap -- impact <file>` trước chỉnh hotspot. Build/typecheck/lint/format/test, E2E voice-lifecycle, voice-metrics, companion-live, a11y và speaking; thêm negative controls để chứng minh test phát hiện rò audio, duplicate usage, cross-account và cancellation sai. Không giảm test/threshold để CI xanh. Các bước nguồn có thể fail và trả BLOCKED, không ép công việc chạy production.

## 13. Rollout, rollback và quyết định còn mở

Cơ chế phát hành dự kiến có cờ tách riêng theo nhóm: TinyASR dictation, TinyASR live, DongLao WASM, native audio fallback, live streaming, seed mới. Local capability là điều kiện phụ, không phải quyền. Tất cả cờ mới mặc định tắt, có tắt ngay không cần đổi database. Tắt cờ không xóa dữ liệu đã chèn, không phá giọng cũ, không tự upload, không kẹt mic. Version assets cho phép trở lại bản cũ một cách nguyên tử; rollback không xóa R2 cũ hay lịch sử đối soát. Test riêng cache trộn version và phiên đang phát lúc rollout.

**Thứ tự quyết định đề xuất:** chấp thuận kiến trúc client-first + WASM tùy chọn → duyệt mục tiêu p95 và bộ câu/mẫu giọng → xác nhận GPU model và loại 2 vCPU (không nhầm Oracle OCPU) → kiểm công suất native/wasm → chọn giọng → duyệt pilot → nghiệm thu trước triển khai. Không mua máy, nâng hạ gói, dùng API mất phí hoặc tự gộp/phát hành theo kế hoạch này.

**Definition of Goal Complete:** các vị trí đã duyệt theo goal TinyASR đạt AC1–15; cuộc gọi mới qua privacy/lifecycle/safety, Anh–Việt và device gates; DongLao local và native fallback có bằng chứng riêng, đường text vẫn dùng được; model assets có manifest/hash/license, rollback và owner scope; bài học và seed đạt giọng/khẩu hình trong phạm vi; thử tải 1.000 simultaneous đạt cả mock, local real device và giới hạn LLM đã xác minh. Nếu một phần không đạt, ghi phần nào đạt, giữ cờ tắt và báo năng lực đã đo, chưa tuyên bố toàn diện/1.000-ready.

**Bước đầu tiên:** review đặc tả này, quyết định phạm vi và trạng thái goal; chưa triển khai mã nguồn. Song song đánh giá TinyASR S1 theo kế hoạch đã duyệt và DongLao F16 native offline trên máy thử, không đụng production.

## Nguồn và tài liệu bàn giao

- DHCB [mốc nguồn](https://github.com/www-donghanhcungban-org/dhcb/blob/1faf1855bbfd503ca9533e7d740c46a929171a93/PROGRESS.md), [AGENTS.md](https://github.com/www-donghanhcungban-org/dhcb/blob/1faf1855bbfd503ca9533e7d740c46a929171a93/AGENTS.md), [PROJECT.md](https://github.com/www-donghanhcungban-org/dhcb/blob/1faf1855bbfd503ca9533e7d740c46a929171a93/PROJECT.md), [vòng lặp triển khai](https://github.com/www-donghanhcungban-org/dhcb/blob/1faf1855bbfd503ca9533e7d740c46a929171a93/docs/AI_DELIVERY_LOOP.md).

- [TinyASR upstream](https://github.com/dkaraush/tinyasr) và [model card](https://huggingface.co/TelegramMessenger/TinyASR).

- [DongLao repo](https://github.com/DongLaoAI/donglao-tts), [model card](https://huggingface.co/DongLao/DongLao-TTS-v1), [F16 GGUF](https://huggingface.co/DongLao/DongLao-TTS-v1-f16-gguf), [sea-g2p](https://github.com/pnnbao97/sea-g2p), [API native](https://github.com/DongLaoAI/donglao-tts/blob/main/docs/API.md).

- [VieNeu streaming benchmark](https://github.com/pnnbao97/VieNeu-TTS/blob/main/docs/streaming.md), [WebKit storage](https://webkit.org/blog/14403/updates-to-storage-policy/), [WebAssembly threading trong Safari](https://webkit.org/blog/12140/new-webkit-features-in-safari-15-2/), [ONNX Runtime Web/Transformers.js](https://huggingface.co/docs/transformers.js/en/index).

- Các phép tính 1.000 cuộc gọi là kịch bản kế hoạch, còn các phiên bản DongLao native/WASM phải khóa phiên bản thật lúc tạo spec, ghi SHA và kết quả test trước khi mở.
