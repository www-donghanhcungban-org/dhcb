// Nội dung môn Lập trình viết tên hàm/từ khoá trong dấu `…` (kiểu Markdown). Hiện thành <code>
// thay vì để người học thấy nguyên dấu backtick.
export default function InlineCode({ text }: { text: string }) {
  // Tách theo cặp backtick: phần ở vị trí lẻ là mã. Dấu lẻ cặp thì giữ nguyên.
  return (
    <>
      {text.split(/`([^`]+)`/).map((part, i) =>
        i % 2 === 1 ? (
          <code key={i} className="font-mono text-[0.95em] break-words">
            {part}
          </code>
        ) : (
          part
        ),
      )}
    </>
  )
}
