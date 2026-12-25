import { test, expect, type Locator } from '@playwright/test'
import { mockLogin } from './helpers/auth'

// Hai âm tiết cách nhau nửa giây, phần còn lại im lặng để kiểm tra tua.
function recording(seconds: number) {
  const rate = 16000
  const bytes = rate * seconds * 2
  const wav = Buffer.alloc(44 + bytes)
  wav.write('RIFF')
  wav.writeUInt32LE(36 + bytes, 4)
  wav.write('WAVEfmt ', 8)
  wav.writeUInt32LE(16, 16)
  wav.writeUInt16LE(1, 20)
  wav.writeUInt16LE(1, 22)
  wav.writeUInt32LE(rate, 24)
  wav.writeUInt32LE(rate * 2, 28)
  wav.writeUInt16LE(2, 32)
  wav.writeUInt16LE(16, 34)
  wav.write('data', 36)
  wav.writeUInt32LE(bytes, 40)
  for (let i = 0; i < rate; i++) {
    const x = ((i % 8000) - 4000) / 1500
    wav.writeInt16LE(Math.round(24000 * Math.sin(i * 0.12) * Math.exp(-x * x)), 44 + 2 * i)
  }
  return { name: 'dhcb-voice-private.wav', mimeType: 'audio/wav', buffer: wav }
}

for (const mobile of [false, true]) {
  const width = mobile ? 390 : 1440
  test.describe('Thử giọng ở ' + width + 'px', () => {
    test.use({ viewport: { width, height: 844 }, isMobile: mobile, hasTouch: mobile })

    test('phát cục bộ, tua, đổi tốc độ và gỡ bản ghi', async ({ page }) => {
      test.setTimeout(60000)
      const activate = (button: Locator) => (mobile ? button.tap() : button.press('Enter'))
      await mockLogin(page)
      await page.route('**/api/companion**', (r) => r.fulfill({ json: { messages: [] } }))
      await page.goto('/ban-dong-hanh')
      const button = (name: string) => page.getByRole('button', { name, exact: true })
      await activate(button('Nhân vật 3D'))
      await activate(
        page
          .getByRole('group', { name: 'Chọn chân dung' })
          .getByRole('button', { name: 'Bạch Kim', exact: true }),
      )
      await expect(button('Thử giọng')).toBeVisible({ timeout: 15000 })
      await activate(button('Thử giọng'))
      const input = page.getByLabel('Tệp thử giọng')
      const sent: string[] = []
      const file = recording(12)
      page.on('request', (request) => {
        const body = request.postDataBuffer()
        if (body?.includes(file.name) || body?.includes(file.buffer.subarray(1000, 1300))) {
          sent.push(request.url())
        }
      })
      if (!mobile) {
        await input.setInputFiles({ ...file, buffer: Buffer.from('invalid') })
        await expect(page.getByText(/Không đọc được âm thanh/)).toBeVisible()
        await input.setInputFiles(recording(181))
        await expect(page.getByText(/Chọn bản ghi dài tối đa/)).toBeVisible()
        await input.setInputFiles({ ...file, buffer: Buffer.alloc(8388609) })
        await expect(page.getByText(/Chọn tệp có âm thanh/)).toBeVisible()
      }
      const chooser = page.waitForEvent('filechooser')
      await activate(button('Chọn bản ghi'))
      await (await chooser).setFiles(file)
      const words = page.getByLabel('Lời đọc tiếng Việt (tùy chọn)')
      await expect(words).toBeVisible()
      await words.fill('Ba mẹ')
      await expect(page.getByText('Đã ước lượng khẩu hình theo lời đọc.')).toBeVisible()
      await words.fill('Một hai ba bốn năm')
      await expect(page.getByText('Khẩu hình đang theo tín hiệu âm thanh.')).toBeVisible()
      await words.fill('Ba mẹ')
      const speed = button('Chậm ½×')
      await activate(speed)
      await expect(speed).toHaveAttribute('aria-pressed', 'true')
      await activate(button('Phát thử'))
      const slider = page.getByRole('slider', { name: 'Vị trí phát' })
      await expect.poll(async () => Number(await slider.inputValue())).toBeGreaterThan(0)
      await activate(button('Tạm dừng'))
      await expect(button('Phát thử')).toBeVisible()
      await slider.fill('5')
      await expect(slider).toHaveValue('5')
      await activate(button('Phát thử'))
      await expect.poll(async () => Number(await slider.inputValue())).toBeGreaterThan(5)
      await activate(button('Đóng thử giọng'))
      await expect(slider).toHaveCount(0)
      await activate(button('Thử giọng'))
      await expect(button('Chọn bản ghi')).toBeVisible()
      await expect(words).toHaveCount(0)
      await input.setInputFiles(file)
      await expect(words).toHaveValue('')
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
        width,
      )
      await activate(
        page
          .getByRole('group', { name: 'Chọn chân dung' })
          .getByRole('button', { name: 'Robot', exact: true }),
      )
      await expect(input).toHaveCount(0)
      expect(sent).toEqual([])
    })
  })
}
