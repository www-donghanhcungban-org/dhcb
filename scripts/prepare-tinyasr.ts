// Chỉ dành cho bộ tệp đã rà nguồn gốc tại máy thử, không tải qua mạng.
import { createHash } from 'node:crypto'
import { readFile, mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { assets, urlFor } from '../apps/dhcb/src/lib/tinyAsr/assets'
const source = process.argv[2]
if (!source) throw Error('Cần thư mục chứa bốn tệp TinyASR đã kiểm duyệt')
const root = 'apps/dhcb/public'
for (const item of Object.values(assets)) {
  const data = await readFile(join(source, item.file))
  if (data.length !== item.size || createHash('sha256').update(data).digest('hex') !== item.hash)
    throw Error('Sai tệp ' + item.file)
  const dest = join(root, urlFor(item))
  await mkdir(join(dest, '..'), { recursive: true })
  await writeFile(dest, data)
  console.log(item.file, item.size)
}
