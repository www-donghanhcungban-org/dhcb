import { test, expect } from '@playwright/test'
import { prepareVoice, openSpeaking } from './helpers/voiceLifecycle'
test('Ô tìm kiếm không tự tải mô hình hoặc xin mic', async ({ page }) => {
  const requests: string[] = []
  page.on('request', (r) => {
    if (r.url().includes('/tinyasr/') || r.url().includes('/api/stt')) requests.push(r.url())
  })
  await page.route('**/api/offers', (r) => r.fulfill({ json: [] }))
  await page.goto('/uu-dai')
  const field = page.getByRole('searchbox').first()
  await field.fill('học tiếng Anh')
  const mic = page.getByRole('button', { name: /Nhập bằng giọng nói vào|Dictate into/ })
  if (process.env.VITE_TINYASR_GROUPS?.split(',').includes('D3')) {
    await mic.click()
    const dialog = page.getByRole('dialog')
    await expect(dialog.getByText(/Tải .*MiB|Download .*MiB/)).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(dialog).toHaveCount(0)
    await expect(field).toBeFocused()
  } else await expect(mic).toHaveCount(0)
  await expect(field).toHaveValue('học tiếng Anh')
  expect(requests).toEqual([])
  expect(
    await page.evaluate(
      async () =>
        (await navigator.permissions.query({ name: 'microphone' as PermissionName })).state,
    ),
  ).toBe('prompt')
})

test('Nhận dạng cục bộ, sửa bản xem trước, chèn và hoàn tác ngay tại vùng chọn', async ({
  page,
}) => {
  test.skip(
    !process.env.VITE_TINYASR_GROUPS?.split(',').includes('D3'),
    'Chỉ kiểm tra khi D3 được bật',
  )
  // Giữ MediaRecorder, bộ giải mã và giao thức Worker thật, thay nguồn mic và mô hình.
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = async () => {
      const context = new AudioContext()
      const output = context.createMediaStreamDestination()
      const tone = context.createOscillator()
      tone.connect(output)
      tone.start()
      return output.stream
    }
  })
  await page.route('**/tinyAsr/worker.ts*', (route) =>
    route.fulfill({
      contentType: 'application/javascript',
      body: `self.onmessage = ({data: {id, lang, kind, pcm}}) => {
      if (kind === 'load') self.postMessage({id, lang, kind: 'ready'})
      else if (pcm instanceof Float32Array && pcm.length) self.postMessage({id, lang, kind: 'result', text: 'bản nháp riêng'})
      else self.postMessage({id, lang, kind: 'error'})
    }`,
    }),
  )
  await page.route('**/api/offers', (route) => route.fulfill({ json: [] }))
  const leaks: string[] = []
  page.on('request', (r) => {
    if (
      r.url().includes('/api/stt') ||
      decodeURI(r.url()).includes('bản nháp riêng') ||
      r.postData()?.includes('bản nháp riêng')
    )
      leaks.push(r.method())
  })
  await page.goto('/uu-dai')
  const field = page.getByRole('searchbox').first()
  await field.fill('Hẹn tối nay')
  await field.evaluate((el: HTMLInputElement) => el.setSelectionRange(4, 11, 'backward'))
  await page.getByRole('button', { name: /Nhập bằng giọng nói vào|Dictate into/ }).click()
  const modal = page.getByRole('dialog')
  await modal.getByRole('button', { name: /Tải .*MiB|Download .*MiB/ }).click()
  await modal.getByRole('button', { name: /^Ghi âm$|^Record$/ }).click()
  await modal.getByRole('button', { name: /Dừng.*1s|Stop.*1s/ }).click()
  const draft = modal.getByRole('textbox')
  await expect(draft).toHaveValue('bản nháp riêng')
  await expect(field).toHaveValue('Hẹn tối nay')
  await draft.fill('ngày mai')
  await modal.getByRole('button', { name: /^Chèn$|^Insert$/ }).click()
  await expect(field).toHaveValue('Hẹn ngày mai')
  await expect(field).toBeFocused()
  await expect.poll(() => field.evaluate((el: HTMLInputElement) => el.selectionStart)).toBe(12)
  await page.getByRole('button', { name: /Hoàn tác chèn chữ|Undo insertion/ }).click()
  await expect(field).toHaveValue('Hẹn tối nay')
  await expect
    .poll(() =>
      field.evaluate((el: HTMLInputElement) => [
        el.selectionStart,
        el.selectionEnd,
        el.selectionDirection,
      ]),
    )
    .toEqual([4, 11, 'backward'])
  expect(leaks).toEqual([])
})
test('Speaking không mở nhập trên máy khi mic đang chờ cấp quyền', async ({ page }) => {
  test.skip(
    !process.env.VITE_TINYASR_GROUPS?.split(',').includes('D2'),
    'Chỉ kiểm tra khi D2 được bật',
  )
  const f = await prepareVoice(page, { dir: 'A' })
  try {
    await openSpeaking(page, f)
    const toggle = page.getByRole('button', { name: 'Gõ hoặc nhập giọng nói trên máy' })
    await toggle.click()
    const field = page.locator('#speaking-input')
    await field.fill('bản nháp')
    await page.getByRole('button', { name: /Nhập bằng giọng nói vào|Dictate into/ }).click()
    await expect(page.getByRole('dialog').getByText('English', { exact: true })).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(field).toHaveValue('bản nháp')
    await page.getByRole('button', { name: 'Trở lại luyện nói' }).click()
    const start = page.getByRole('button', { name: 'Bắt đầu ghi âm', exact: true })
    await start.click()
    await expect.poll(async () => (await f.snapshot()).permission).toBe(1)
    await toggle.click()
    await expect(start).toBeVisible()
    await expect(field).toHaveCount(0)
    await page.getByRole('button', { name: 'Phòng mới', exact: true }).click()
    await f.releasePermission()
    await expect.poll(async () => (await f.snapshot()).tracksStopped).toBe(1)
    expect(f.count('/api/stt')).toBe(0)
    expect(f.count('/api/agent')).toBe(1)
  } finally {
    await f.cleanup()
  }
})
