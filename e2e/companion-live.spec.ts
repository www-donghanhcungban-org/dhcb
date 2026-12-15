import { test, expect } from '@playwright/test'
import { mockLogin } from './helpers/auth'

test('Gọi trực tiếp tải Silero khi nhấn, không gửi im lặng và nhả micro', async ({ page }) => {
  await mockLogin(page)
  await page.route('**/api/companion**', (route) => route.fulfill({ json: { messages: [] } }))
  const assets: string[] = []
  let uploads = 0
  page.on('request', (req) => {
    if (req.url().includes('/voice-vad/')) assets.push(req.url().split('/').pop()!)
    if (req.url().includes('/api/stt')) uploads++
  })
  await page.addInitScript(() => {
    Object.defineProperty(navigator.mediaDevices, 'getUserMedia', {
      value: async () => {
        const ctx = new AudioContext()
        const dest = ctx.createMediaStreamDestination()
        const source = ctx.createConstantSource()
        source.offset.value = 0
        source.connect(dest)
        source.start()
        Reflect.set(window, 'callTrack', dest.stream.getAudioTracks()[0])
        return dest.stream
      },
    })
  })
  await page.goto('/ban-dong-hanh')
  await page.getByRole('button', { name: 'Đàm thoại giọng nói' }).click()
  expect(assets).toHaveLength(0)
  await page.getByRole('button', { name: 'Gọi trực tiếp' }).click()
  await expect(page.getByText('Mời bạn nói', { exact: true }).first()).toBeVisible({
    timeout: 20000,
  })
  expect(assets).toEqual(
    expect.arrayContaining(['silero_vad_v5.onnx', 'ort-wasm-simd-threaded.wasm']),
  )
  expect(await page.evaluate(() => Reflect.get(window, 'callTrack').readyState)).toBe('live')
  await page.getByRole('button', { name: 'Gác máy', exact: true }).click()
  expect(await page.evaluate(() => Reflect.get(window, 'callTrack').readyState)).toBe('ended')
  expect(uploads).toBe(0)
})
