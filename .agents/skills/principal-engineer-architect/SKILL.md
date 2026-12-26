---
name: principal-engineer-architect
description: 'Kỹ năng Kỹ sư Trưởng (Principal Engineer), Kiến trúc Phần mềm Tinh gọn & Code Craftsmanship chuẩn mực cao nhất. Bắt buộc kích hoạt khi thiết kế kiến trúc, refactor, tạo migration CSDL, tối ưu hiệu năng, xây dựng API/Contracts, xử lý giao dịch database và thiết lập Quality Gates.'
---

# PRINCIPAL ARCHITECT & SOFTWARE CRAFTSMANSHIP

Skill lệch mã thì **mã thắng**: sửa skill. **KHÔNG tồn tại:** `audioDspWorker.ts`, Hybrid RAG kiểu bản cũ, model
WebGPU chạy trên trình duyệt.

## 1. Kiến trúc & type safety

UI (React 19, Vite 8, `lazyWithRetry`) → API (Express 5 + `validateAuth`, Zod) → domain `packages/core-*`
(transaction, idempotency) → PostgreSQL + R2.

1. TS strict; không `any` / `as unknown as T` trừ khi có type guard. Dữ liệu ngoài (request, form, AI, webhook,
   CSDL) **phải** qua Zod.
2. Contract-first: hợp đồng ở `packages/core-contracts/` trước code (`/contract` cho bảng/endpoint mới). Contract
   có `schemaVersion`/`*_SCHEMA_VERSION` thì tăng khi đổi phá vỡ; contract mới nên có ngay.

## 2. Hiệu năng & cô lập

1. Web Worker đang có: `apps/dhcb/src/workers/` chạy code học viên (JS, Pyodide, sql.js, DOM/FETCH qua
   `apps/dhcb/src/lib/pageWorkerRunner.ts`). **CHƯA CÓ** worker âm thanh/formant.
2. `apps/dhcb/src/lib/edgeAi/edgeModelStorage.ts`: OPFS → IndexedDB → bộ nhớ. **CHƯA CÓ** model để nạp;
   `classifyIntentEdge` (`apps/dhcb/src/lib/edgeAi/edgeAiService.ts`) là regex, trả `learning`/`work`/`general`.
3. Studio/trang nặng nạp lười qua `apps/dhcb/src/lib/lazyWithRetry.ts`. Ngân sách bundle ở `.size-limit.json`,
   `npm run size` (CI `build`); đừng chép số.

## 3. Ngữ cảnh cho AI

- Ngữ cảnh cá nhân đi qua `packages/core-personal/contextEngine.ts` (chọn theo consent/độ nhạy,
  `packages/core-contracts/contextPackage.ts`); nguồn mới cũng qua đây. Consent: `COMPANION_CONSENT_SCOPES`
  (`packages/core-contracts/consentGrant.ts`: `personal_memory.read`, `companion_history.read`, purpose
  `companion_conversation`, `/api/companion-memory`); `domainState` không qua công tắc.
- Truy xuất lai (ADR-0015) `packages/core-personal/memoryRetrieval.ts`: FTS bỏ dấu (`search_tsv`, `unaccent`) +
  cosine Node trên embedding Gemini (`packages/core-ai/embeddings.ts`, `real[]`, không pgvector), RRF k=60, điểm
  (recency·importance·relevance)/3; thiếu `GEMINI_API_KEY` còn FTS.
- Phản tỉnh sau buổi `packages/core-personal/memoryReflectionService.ts` (10 phút, instance 0, công tắc
  `memory_suggestion.create`, đếm/hoàn lượt): AI chỉ đề xuất ProposedAction `pending` (`memory.create_record` ·
  `memory.supersede_record` · `memory.invalidate_record`, thuộc `CONFIRMATION_REQUIRED_CAPABILITIES`); thay/vô
  hiệu đặt `valid_to`+`superseded_by`, không xoá. Khối cố định + tóm tắt cuộn:
  `packages/core-personal/coreMemoryBlocks.ts`.

## 4. Dữ liệu & giao dịch

1. Ghi nhiều bảng/cần nhất quán (tiền, entitlement, usage, streak) **phải** qua `withTransaction(pool, fn)`
   (`packages/core-db/transaction.ts`). Handler kiểm `user_id` qua `validateAuth()` trước query (không RLS). Rà:
   `database-reviewer`.
2. Migration `postgres/migrations/<XXXX>_ten.sql` + dòng trong `postgres/migrations/README.md`; additive first; không
   xoá cột/bảng chưa deprecate, thay đổi phá vỡ phải hỏi chủ dự án; `IF NOT EXISTS`/`IF EXISTS`.

## 5. Chống ảo giác AI

AI → Zod strict → luật nghiệp vụ tất định → DB; lỗi parse/luật → fallback tất định, không crash.

- AI output là dữ liệu chưa tin; **CẤM** AI trực tiếp đổi số dư, quyền (kể cả VIP), chỉ số năng lực người học.
- Không hiển thị số ước đoán/gán cứng như số đo; thiếu thì "chưa có dữ liệu".

## 6. Cổng (CLAUDE.md mục 8–10)

```bash
npm run typecheck        # 4 tsconfig
npm run lint             # 0 warning
npm run format:check
npm run test:coverage    # cổng CI thật, không phải `npm test`
npm run build
```

Trước push cuối: `rm -rf packages/*/dist dist dist-server` rồi `typecheck` (TRAPS.md mục 3).
