# DNS-AID — bản ghi DNS để tác tử AI tìm DHCB (việc TAY, ngoài mã nguồn)

> **Trạng thái:** chưa làm. Đây là phần duy nhất của đợt "agent readiness"
> ([đặc tả](../specs/2026-12-05-agent-readiness.md)) mà mã nguồn không làm được — bản ghi nằm ở DNS
> (Cloudflare) và cần DNSSEC. Mọi bản ghi/lệnh dưới đây **chưa được kiểm trên DNS thật**: phiên
> làm việc không có quyền DNS. Sau khi thêm, kiểm bằng mục "Kiểm tra" ở cuối.

## Có nên làm không — nói thẳng

- **Giá trị thật hiện nay gần như bằng 0.** DNS-AID là bản nháp IETF cá nhân
  ([draft-mozleywilliams-dnsop-dnsaid](https://datatracker.ietf.org/doc/draft-mozleywilliams-dnsop-dnsaid/));
  chưa có client tác tử lớn nào được biết là tra DNS theo đó. Làm chủ yếu để trình quét
  `isitagentready.com` chấm đạt mục này. Các mục còn lại (Link header, MCP, ARD, skills…) mới là
  thứ tác tử dùng được ngay.
- **Rủi ro vận hành nằm ở DNSSEC, không phải ở bản ghi.** Bản nháp **bắt buộc** ký vùng bằng
  DNSSEC. Nhập sai bản ghi **DS** ở nhà đăng ký tên miền (hoặc đổi nhà cung cấp DNS mà quên gỡ DS)
  làm **toàn bộ `donghanhcungban.org` không phân giải được** với trình phân giải có kiểm DNSSEC —
  tức cả production. Chỉ làm khi sẵn sàng theo dõi và có thể gỡ DS ngay.
- Nếu không cần điểm mục này: **bỏ qua DNS-AID**, giữ DNSSEC như hiện trạng. Không mục nào khác
  phụ thuộc vào nó.

## Bước 1 — bản ghi (Cloudflare → DNS → Records)

Máy chủ MCP và mọi tài liệu khám phá phục vụ ở `www.donghanhcungban.org` qua HTTPS (h2). Bản ghi
trỏ về đó. Thêm kiểu **HTTPS** (ServiceMode, priority `1`):

| Tên (owner)                 | Kiểu  | Priority | Target                    | Tham số (value)      |
| --------------------------- | ----- | -------- | ------------------------- | -------------------- |
| `_index._agents`            | HTTPS | 1        | `www.donghanhcungban.org` | `alpn="h2" port=443` |
| `_index._agents.www`        | HTTPS | 1        | `www.donghanhcungban.org` | `alpn="h2" port=443` |
| `_mcp._agents` _(tuỳ chọn)_ | HTTPS | 1        | `www.donghanhcungban.org` | `alpn="h2" port=443` |

Dạng zone file tương đương:

```dns
_index._agents.donghanhcungban.org.      3600 IN HTTPS 1 www.donghanhcungban.org. alpn="h2" port=443
_index._agents.www.donghanhcungban.org.  3600 IN HTTPS 1 www.donghanhcungban.org. alpn="h2" port=443
_mcp._agents.donghanhcungban.org.        3600 IN HTTPS 1 www.donghanhcungban.org. alpn="h2" port=443
```

Vì sao hai tên `_index`: trình quét không nói rõ nó hỏi tên miền gốc hay tên host đang quét
(`www`); đặt cả hai để chắc. Không cần `ipv4hint`/`ipv6hint` — host `www` đã proxy qua Cloudflare.

**Tuỳ chọn (ARD, mục 6.1):** trỏ thẳng tới danh mục tài nguyên bằng bản ghi TXT:

```dns
_catalog._agents.donghanhcungban.org. 3600 IN TXT "url=https://www.donghanhcungban.org/.well-known/ai-catalog.json"
```

## Bước 2 — DNSSEC

1. Cloudflare → **DNS → Settings → DNSSEC → Enable DNSSEC**. Cloudflare hiện một bản ghi **DS**.
2. Nếu tên miền **không** đăng ký ở Cloudflare Registrar: dán bản ghi DS đó vào trang quản lý
   **nhà đăng ký** (nơi mua `donghanhcungban.org`). Sao chép từng trường đúng nguyên văn
   (Key Tag, Algorithm, Digest Type, Digest).
3. Chờ lan truyền (vài phút đến vài giờ; Cloudflare báo "Active" khi xong).
4. Kiểm ngay bằng mục dưới. Trục trặc → **gỡ DS ở nhà đăng ký trước**, rồi mới tìm nguyên nhân.

## Kiểm tra (sau khi thêm)

```bash
dig +dnssec HTTPS _index._agents.donghanhcungban.org @1.1.1.1
```

Mong đợi: có dòng `HTTPS 1 www.donghanhcungban.org. alpn="h2" port=443`, có `RRSIG`, và cờ `ad`
(authenticated data) trong dòng `flags:`.

```bash
curl -s -H 'accept: application/dns-json' 'https://cloudflare-dns.com/dns-query?name=_index._agents.donghanhcungban.org&type=HTTPS'
```

Đây chính là kênh DoH mà trình quét dùng; trả về `"AD": true` và phần `Answer` không rỗng.

Cuối cùng quét lại `https://www.donghanhcungban.org` trên isitagentready.com và đọc mục DNS-AID.
Ghi kết quả (đạt/không + ngày) vào `PROGRESS.md`, mục việc tay.

## Gỡ

Xoá các bản ghi `_index._agents*`/`_mcp._agents`/`_catalog._agents`. **Không** tắt DNSSEC nếu chưa gỡ
DS ở nhà đăng ký trước — thứ tự ngược lại làm domain không phân giải được.
