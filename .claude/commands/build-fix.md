---
description: Gỡ cổng đang ĐỎ (typecheck/lint/build/test:coverage ở máy hoặc job CI trên PR) với diff tối thiểu — tái hiện đúng lệnh CI, tra TRAPS.md, sửa từng lỗi, không nới cổng
argument-hint: '[lệnh đỏ | tên job CI | số PR]'
---

Gỡ cổng đỏ theo `.claude/agents/build-error-resolver.md` (nguồn sự thật quy trình; ADR-0013).

Đầu vào: $ARGUMENTS (trống = chạy lần lượt `npm run typecheck`, `npm run lint`, `npm run format:check`,
`npm run test:coverage`, dừng ở cổng đỏ đầu tiên).

## Chọn cách chạy

- Ít lỗi cùng nguyên nhân (1–5 lỗi, 1–2 file) → làm ngay, theo bước 1–5 của agent.
- Nhiều lỗi/log CI dài → giao subagent `build-error-resolver`; brief gồm lệnh đỏ + output (hoặc tên job + link run), nhánh/PR,
  phạm vi được sửa, "không nới cổng". Nhận xong TỰ chạy lại lệnh, không tin báo cáo xanh khi chưa thấy exit 0.

## Không được làm

Nới cổng (ngưỡng coverage, ESLint, `.prettierignore`, test canh luật), `any`/`@ts-ignore`/`eslint-disable`/`.skip`,
`--no-verify`, xoá `package-lock.json`, commit rỗng để chạy lại CI. Lỗi không thuộc PR → nêu rõ, đề xuất bản vá.

**Lần sửa thứ 2 cùng lỗi:** ghi một dòng "lỗi ở tầng đặc tả / thiết kế / code / cổng vì …" rồi về đúng tầng; lần 3 vẫn đỏ
→ dừng, báo người dùng (`docs/AI_DELIVERY_LOOP.md` §5; hook cổng commit tự đếm).

## Xong khi

Lệnh đỏ ban đầu exit 0, `npm run typecheck` + `lint` xanh, báo cáo: lỗi đã sửa (`path:line` — nguyên nhân — cách sửa) +
lệnh xác nhận kèm output. Khuôn lỗi đáng nhớ → `/learn`.
