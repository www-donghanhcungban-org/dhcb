import { createCipheriv } from 'node:crypto'
import { expect, test, type Page } from '@playwright/test'
import { mockLogin } from './helpers/auth'

const reply = 'Gợi ý âm thanh đã kiểm tra.'
const tts = ['**/api/tts', '**/__learning_fixture_cipher__'] as const
const WAITING = /Âm thanh bài học đang được sử dụng/

// Media is held deliberately while the real UI and TTS/GCM pipeline run. No provider is used.
async function prepare(page: Page, holdAuthored = false) {
  await page.setViewportSize({ width: 1440, height: 920 })
  await page.route('**/*', (route) => {
    const host = new URL(route.request().url()).hostname
    return ['localhost', '127.0.0.1'].includes(host) ? route.fallback() : route.abort()
  })
  await mockLogin(page)
  await page.route('**/api/companion', (route) =>
    route.fulfill({
      contentType: 'text/event-stream',
      body: `event: done\ndata: ${JSON.stringify({ reply: `**${reply}**` })}\n\n`,
    }),
  )
  await page.addInitScript(() => {
    type MediaState = { active: boolean; time: number; plays: number; source: string }
    const state: MediaState = { active: false, time: 0, plays: 0, source: '' }
    const owner: { active?: HTMLMediaElement } = {}
    let holdNext = false
    let mic = 0
    const own = (name: string, get: () => unknown, set?: (value: number) => void) =>
      Object.defineProperty(HTMLMediaElement.prototype, name, { configurable: true, get, set })
    // Avoid a decoder error from the intentionally dummy audio bytes. The mock itself emits events.
    const sources = new WeakMap<HTMLMediaElement, string>()
    Object.defineProperty(HTMLMediaElement.prototype, 'src', {
      configurable: true,
      get(this: HTMLMediaElement) {
        return sources.get(this) ?? ''
      },
      set(this: HTMLMediaElement, url: string) {
        sources.set(this, url)
      },
    })
    own('paused', () => !state.active)
    own('ended', () => false)
    own('currentSrc', () => state.source)
    own(
      'currentTime',
      () => state.time,
      (t) => {
        state.time = t
      },
    )
    HTMLMediaElement.prototype.play = function () {
      state.active = true
      state.source = this.src
      state.plays++
      owner.active = this
      const held = holdNext
      holdNext = false
      if (held) state.time = 4.25
      queueMicrotask(() => {
        this.dispatchEvent(new Event('playing'))
        if (!held) {
          state.active = false
          delete owner.active
          this.dispatchEvent(new Event('ended'))
        }
      })
      return Promise.resolve()
    }
    HTMLMediaElement.prototype.pause = function () {
      state.active = false
    }
    Object.defineProperty(navigator.mediaDevices, 'getUserMedia', {
      configurable: true,
      value: () => {
        mic++
        return new Promise<MediaStream>(() => {})
      },
    })
    Object.assign(window, {
      learningAudioFixture: {
        hold: () => {
          holdNext = true
        },
        end: () => {
          state.active = false
          owner.active?.dispatchEvent(new Event('ended'))
          delete owner.active
        },
        snapshot: () => ({ ...state, mic }),
      },
    })
  })
  const key = Buffer.alloc(32)
  const iv = Buffer.alloc(12)
  const cipher = createCipheriv('aes-256-gcm', key, iv)
  const bytes = Buffer.concat([
    cipher.update('fixture, never played on speakers'),
    cipher.final(),
    cipher.getAuthTag(),
  ])
  const requestBodies: { text: string; ephemeral?: boolean }[] = []
  await page.route(tts[1], (route) =>
    route.fulfill({ body: bytes, contentType: 'application/octet-stream' }),
  )
  await page.route(tts[0], async (route) => {
    const body = route.request().postDataJSON() as { text: string; ephemeral?: boolean }
    requestBodies.push(body)
    if (holdAuthored && !body.ephemeral && requestBodies.length === 1) {
      await page.evaluate(() => window.learningAudioFixture.hold())
    }
    return route.fulfill({
      json: {
        key_b64: key.toString('base64'),
        iv_b64: iv.toString('base64'),
        ...(body.ephemeral
          ? { cipher_b64: bytes.toString('base64') }
          : { audio_url: '/__learning_fixture_cipher__' }),
      },
    })
  })
  return {
    end: () => page.evaluate(() => window.learningAudioFixture.end()),
    snapshot: () => page.evaluate(() => window.learningAudioFixture.snapshot()),
    bodies: () => requestBodies,
  }
}

declare global {
  interface Window {
    learningAudioFixture: {
      hold: () => void
      end: () => void
      snapshot: () => { active: boolean; time: number; plays: number; source: string; mic: number }
    }
  }
}

async function ask(page: Page, label: string) {
  await page
    .locator('[aria-haspopup="dialog"]:visible')
    .filter({ hasText: /Đồng Hành/ })
    .first()
    .click()
  const dialog = page.getByRole('dialog', { name: `Bạn Đồng Hành · ${label}` })
  await dialog.getByLabel('Câu hỏi của bạn').fill('Cho mình một gợi ý.')
  await dialog.getByRole('button', { name: 'Gửi câu hỏi' }).click()
  await expect(dialog.getByText(reply)).toBeVisible()
  return dialog
}

test('Luyện nghe giữ đúng nguồn & vị trí, không đọc đè cả trong khoảng nghỉ giữa câu', async ({
  page,
}) => {
  const f = await prepare(page, true)
  await page.clock.install()
  await page.goto('/goc-hoc-tap/english/luyen-nghe')
  await page.getByRole('searchbox').fill('I want')
  await page
    .getByRole('button', { name: /^I want to/ })
    .first()
    .click()
  await page.getByRole('button', { name: 'Phát tất cả', exact: true }).click()
  await expect.poll(async () => (await f.snapshot()).time).toBe(4.25)
  const original = await f.snapshot()
  const dialog = await ask(page, 'Luyện nghe')
  expect(f.bodies()).toHaveLength(1)
  await dialog.getByRole('button', { name: 'Đọc gợi ý' }).click()
  await expect(dialog.getByText(WAITING)).toBeVisible()
  expect(await f.snapshot()).toEqual(original)
  expect(f.bodies()).toHaveLength(1)
  await page.clock.pauseAt(await page.evaluate(() => Date.now() + 100))
  await f.end()
  // The authored sequence still owns the gap even though HTML audio is idle.
  await dialog.getByRole('button', { name: 'Đọc gợi ý' }).click()
  expect(f.bodies()).toHaveLength(1)
  await dialog.getByRole('button', { name: 'Đóng' }).click()
  expect((await f.snapshot()).plays).toBe(original.plays)
  expect((await f.snapshot()).source).toBe(original.source)
  await page.getByRole('button', { name: 'Dừng', exact: true }).click()
  // After manually stopping, only the new read gesture may request private audio.
  const idle = await ask(page, 'Luyện nghe')
  expect(f.bodies()).toHaveLength(1)
  await idle.getByRole('button', { name: 'Đọc gợi ý' }).click()
  await expect.poll(f.bodies).toHaveLength(2)
  expect(f.bodies()[1]).toMatchObject({ text: reply, ephemeral: true })
  expect((await f.snapshot()).mic).toBe(0)
})

test('Luyện nói không đọc trợ giúp khi quyền micro còn chờ', async ({ page }) => {
  const f = await prepare(page)
  await page.route('**/api/agent', (route) =>
    route.fulfill({
      json: {
        content: [
          { type: 'text', text: JSON.stringify({ speech: 'Hello!', feedback: '', corrected: '' }) },
        ],
      },
    }),
  )
  await page.goto('/goc-hoc-tap/english/luyen-noi')
  await page.getByRole('button', { name: 'Bắt đầu luyện nói', exact: true }).click()
  await page.getByRole('button', { name: 'Bắt đầu ghi âm', exact: true }).click()
  await expect.poll(async () => (await f.snapshot()).mic).toBe(1)
  const ttsBefore = f.bodies().length
  const dialog = await ask(page, 'Luyện nói')
  await dialog.getByRole('button', { name: 'Đọc gợi ý' }).click()
  await expect(dialog.getByText(WAITING)).toBeVisible()
  await dialog.getByRole('button', { name: 'Đóng' }).click()
  expect(f.bodies()).toHaveLength(ttsBefore)
  expect((await f.snapshot()).mic).toBe(1)
})

test('Hội thoại phát lời trợ giúp riêng, chỉ từ nút đọc và không mở micro', async ({ page }) => {
  const f = await prepare(page)
  await page.goto('/goc-hoc-tap/english/tro-truyen')
  const dialog = await ask(page, 'Hội thoại')
  expect(f.bodies()).toHaveLength(0)
  await dialog.getByRole('button', { name: 'Đọc gợi ý' }).click()
  await expect.poll(f.bodies).toHaveLength(1)
  expect(f.bodies()[0]).toMatchObject({ text: reply, ephemeral: true })
  expect((await f.snapshot()).mic).toBe(0)
})

test('Lời trợ giúp tới muộn không chen vào bài nghe vừa bắt đầu', async ({ page }) => {
  const f = await prepare(page, true)
  let release = () => {}
  const held = new Promise<void>((resolve) => {
    release = resolve
  })
  await page.route(tts[0], async (route) => {
    const body = route.request().postDataJSON() as { ephemeral?: boolean }
    if (body.ephemeral) await held
    await route.fallback().catch(() => {})
  })
  try {
    await page.goto('/goc-hoc-tap/english/luyen-nghe')
    await page.getByRole('searchbox').fill('I want')
    await page
      .getByRole('button', { name: /^I want to/ })
      .first()
      .click()
    const dialog = await ask(page, 'Luyện nghe')
    const helperRequest = page.waitForRequest((request) => request.url().endsWith('/api/tts'))
    await dialog.getByRole('button', { name: 'Đọc gợi ý' }).click()
    expect((await helperRequest).postDataJSON()).toMatchObject({ text: reply, ephemeral: true })
    await dialog.getByRole('button', { name: 'Đóng' }).click()

    await page.getByRole('button', { name: 'Phát tất cả', exact: true }).click()
    await expect.poll(async () => (await f.snapshot()).time).toBe(4.25)
    const original = await f.snapshot()
    release()
    await page.evaluate(
      () =>
        new Promise<void>((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
        ),
    )
    expect(await f.snapshot()).toEqual(original)
    expect(f.bodies().filter((body) => !body.ephemeral)).toHaveLength(1)
  } finally {
    release()
  }
})
