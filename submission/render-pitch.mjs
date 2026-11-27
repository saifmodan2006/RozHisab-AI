import { chromium } from 'playwright'
import { mkdir } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

const local = relative => fileURLToPath(new URL(relative, import.meta.url))
const channel = process.env.ROZHISAB_CHROME_CHANNEL
const url = process.argv[2] ?? 'http://localhost:8080'
const browser = await chromium.launch(channel ? { channel } : {})
try {
  await mkdir(local('./pitch/assets'), { recursive: true })
  await mkdir(local('../output/pdf'), { recursive: true })
  const desktop = await browser.newPage({ viewport: { width: 1440, height: 940 }, deviceScaleFactor: 1 })
  const errors = []
  desktop.on('pageerror', error => errors.push(error.message))
  desktop.on('console', message => { if (message.type() === 'error') errors.push(message.text()) })
  await desktop.goto(url)
  await desktop.getByRole('button', { name: 'Tap to speak' }).waitFor()
  await desktop.screenshot({ path: local('./pitch/assets/desktop-ledger.png'), fullPage: true })
  const mobile = await browser.newPage({ viewport: { width: 393, height: 852 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true })
  mobile.on('pageerror', error => errors.push(error.message))
  mobile.on('console', message => { if (message.type() === 'error') errors.push(message.text()) })
  await mobile.goto(url)
  await mobile.getByRole('button', { name: 'Open demo ledger' }).click()
  await mobile.getByRole('button', { name: 'Type instead' }).click()
  async function enter(text) {
    await mobile.getByLabel('Text entry').fill(text)
    await mobile.getByRole('button', { name: 'Send', exact: true }).click()
  }
  await enter('Aaj Ramesh ke site par 700 rupaye kamaye aur 300 rupaye mile')
  await enter('700 nahi, 800 rupaye kamaye')
  await mobile.getByText('After saving, ₹500 pending.', { exact: false }).waitFor()
  await mobile.locator('.conversation').evaluate(element => element.scrollIntoView({ block: 'center' }))
  await mobile.locator('.conversation').screenshot({ path: local('./pitch/assets/confirmation.png') })
  await mobile.getByRole('button', { name: 'Confirm & save' }).click()
  await mobile.getByText('Saved to your ledger.').waitFor()
  await enter('Ramesh ne aaj 200 rupaye aur diye')
  await enter('haan')
  await mobile.getByText('Saved to your ledger.').waitFor()
  await mobile.reload()
  await mobile.locator('.metric.pending .metric-amount').filter({ hasText: '₹300' }).waitFor()
  await mobile.evaluate(() => window.scrollTo(0, 0))
  await mobile.screenshot({ path: local('./pitch/assets/mobile-ledger.png') })
  for (const page of [desktop, mobile]) {
    if (!await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)) throw new Error('Horizontal overflow')
  }
  if (errors.length) throw new Error(errors.join('\n'))
  const deck = await browser.newPage()
  await deck.goto(new URL('./pitch/index.html', import.meta.url).href)
  await deck.evaluate(() => document.fonts.ready)
  const overflow = await deck.locator('.slide').evaluateAll(slides => slides.flatMap((slide, index) =>
    slide.scrollHeight > slide.clientHeight + 1 ? [index + 1] : [],
  ))
  if (overflow.length) throw new Error('Slide height exceeded on ' + overflow.join(', '))
  await deck.pdf({ path: local('../output/pdf/RozHisab-AI-Pitch.pdf'), preferCSSPageSize: true, printBackground: true, tagged: true })
} finally {
  await browser.close()
}
