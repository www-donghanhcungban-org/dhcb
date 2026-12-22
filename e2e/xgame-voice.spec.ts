import { test, expect } from '@playwright/test'
import { createCipheriv } from 'node:crypto'
import { mockLogin } from './helpers/auth'

const path = '/goc-hoc-tap/english/truyen?xgame=voice&story=vn-cay-khe'
const game = 'https://www-donghanhcungban-org.github.io/X-gaming/'

test('X-gaming uses a private port and plays only requested catalog lines', async ({
  page,
  context,
  baseURL,
}) => {
  await mockLogin(page)
  const key = Buffer.alloc(32)
  const iv = Buffer.alloc(12)
  const cipher = createCipheriv('aes-256-gcm', key, iv)
  // 250 ms of silent PCM. Exercise the real browser decoder and ended event.
  const wav = Buffer.concat([
    Buffer.from(
      '52494646c40f000057415645666d74201000000001000100401f0000803e00000200100064617461a00f0000',
      'hex',
    ),
    Buffer.alloc(4000),
  ])
  const audio = Buffer.concat([cipher.update(wav), cipher.final(), cipher.getAuthTag()])
  const calls: unknown[] = []
  await page.route('**/__game_audio__', (r) => r.fulfill({ body: audio }))
  await page.route('**/api/tts', (r) => {
    calls.push(r.request().postDataJSON())
    if (calls.length > 2) return r.fulfill({ status: 403, body: '{}' })
    return r.fulfill({
      json: {
        key_b64: key.toString('base64'),
        iv_b64: iv.toString('base64'),
        audio_url: '/__game_audio__',
      },
    })
  })
  await context.route(game + '**', (r) =>
    r.fulfill({
      contentType: 'text/html',
      body: `<button>Play</button><output></output>
 <script>
 const log=data=>document.querySelector('output').append(data.type+' ')
 onmessage=e=>{
 log(e.data)
 const port=e.ports[0]
 port.onmessage=event=>{
   log(event.data)
   if(event.data.type==='playing'&&event.data.request===2){
    port.postMessage({type:'stop'})
    document.querySelector('button').click()
   }
 }
 let request=0
 document.querySelector('button').onclick=()=>port.postMessage({type:'play',request:++request,book:'vn-cay-khe',index:request-1,lang:'en-US',voice:'Kore'})

 }
 opener.postMessage({type:'xgame:hello',v:1},${JSON.stringify(baseURL)})
 </script>`,
    }),
  )
  await page.goto(path)
  const popup = page.waitForEvent('popup')
  await page.getByRole('button', { name: 'Mở X-gaming' }).click()
  const child = await popup
  await expect(child).toHaveURL(game + '?dhcb=1#truyen/vn-cay-khe')
  const log = child.locator('output')
  await expect(log).toHaveText('ready')
  expect(calls).toHaveLength(0)
  await child.getByText('Play', { exact: true }).click()
  await expect(log).toHaveText('ready playing ended')
  expect(calls).toEqual([
    { voice: 'Kore', lang: 'en-US', text: expect.stringMatching(/^Once there were two brothers/) },
  ])
  await child.getByText('Play', { exact: true }).click()
  await expect(log).toHaveText('ready playing ended playing error')
  expect(calls).toHaveLength(3)
  await page.getByRole('button', { name: 'Ngắt kết nối' }).click()
  await expect(log).toContainText('closed')
})

test('X-gaming explains a blocked popup', async ({ page }) => {
  await mockLogin(page)
  await page.addInitScript(() => {
    window.open = () => null
  })
  await page.goto(path)
  await page.getByRole('button', { name: 'Mở X-gaming' }).click()
  await expect(page.getByText(/Trình duyệt đã chặn/)).toBeVisible()
})
