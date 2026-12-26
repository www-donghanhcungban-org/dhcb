// R2 giả cho test sao lưu: máy chủ HTTP thật trên 127.0.0.1 đứng sau S3Client THẬT, nên test thấy
// đúng số byte và header Content-Length đi ra khỏi tiến trình — thứ mà mock `send()` không chứng
// minh được. Chỉ đủ LIST / PUT / GET / xoá theo lô.
import * as http from 'node:http'
import type { AddressInfo } from 'node:net'
import { S3Client } from '@aws-sdk/client-s3'

export interface StoredObject {
  body: Buffer
  lastModified: Date
}
export interface PutRequest {
  key: string
  contentLength: number
  body: Buffer
}

export async function startFakeR2(bucket: string) {
  const objects = new Map<string, StoredObject>()
  const puts: PutRequest[] = []
  const deleted: string[] = []

  const server = http.createServer((req, res) => {
    const chunks: Buffer[] = []
    req.on('data', (chunk: Buffer) => chunks.push(chunk))
    req.on('error', () => {}) // client huỷ giữa chừng: không lưu object, như R2 thật
    req.on('end', () => {
      if (!req.complete) return
      const body = Buffer.concat(chunks)
      const url = new URL(req.url ?? '/', 'http://localhost')
      const key = decodeURIComponent(url.pathname).slice(bucket.length + 2)
      if (req.method === 'PUT') {
        puts.push({ key, contentLength: Number(req.headers['content-length']), body })
        objects.set(key, { body, lastModified: new Date() })
        res.end()
      } else if (req.method === 'POST') {
        for (const [, name] of body.toString().matchAll(/<Key>([^<]+)<\/Key>/g)) {
          deleted.push(name!)
          objects.delete(name!)
        }
        res.end('<DeleteResult></DeleteResult>')
      } else if (key === '') {
        const items = [...objects].map(
          ([name, o]) =>
            `<Contents><Key>${name}</Key><Size>${o.body.length}</Size>` +
            `<LastModified>${o.lastModified.toISOString()}</LastModified></Contents>`,
        )
        res.end(
          `<ListBucketResult><IsTruncated>false</IsTruncated>${items.join('')}</ListBucketResult>`,
        )
      } else {
        const found = objects.get(key)
        res.statusCode = found ? 200 : 404
        res.end(found?.body)
      }
    })
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const client = new S3Client({
    region: 'auto',
    endpoint: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    forcePathStyle: true,
    credentials: { accessKeyId: 'test', secretAccessKey: 'test' },
    requestChecksumCalculation: 'WHEN_REQUIRED',
  })
  return {
    client,
    objects,
    puts,
    deleted,
    close: () =>
      new Promise<void>((resolve) => {
        client.destroy()
        server.closeAllConnections()
        server.close(() => resolve())
      }),
  }
}
