import { expect, test, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'

async function enter(page: Page, text: string) {
  await page.getByLabel('Text entry').fill(text)
  await page.getByRole('button', { name: 'Send', exact: true }).click()
}
const work = 'Aaj Ramesh ke site par 700 rupaye kamaye aur 300 rupaye mile.'
const pending = (page: Page) => page.locator('.metric.pending .metric-amount')

async function openText(page: Page) {
  await page.addInitScript(() => {
    Object.defineProperty(window.speechSynthesis, 'getVoices', { value: () => [] })
  })
  await page.goto('./')
  await page.getByRole('button', { name: 'Type instead' }).click()
}

test('correction, confirmation, saved balance, separate receipt, reload and saved audit', async ({ page }) => {
  const pageErrors: string[] = []
  page.on('pageerror', error => pageErrors.push(error.message))
  await openText(page)
  await expect(pending(page)).toHaveText('₹0')
  await enter(page, work)
  await expect(page.locator('.assistant-reply')).toContainText('₹400 pending')
  await expect(pending(page)).toHaveText('₹0')
  await enter(page, '700 nahi, 800 rupaye kamaye.')
  await expect(page.locator('.assistant-reply')).toContainText('₹500 pending')
  await page.getByRole('button', { name: 'Confirm & save' }).click()
  await expect(page.locator('.assistant-reply')).toContainText('Saved to your ledger')
  await expect(pending(page)).toHaveText('₹500')
  await enter(page, 'Ramesh ke kitne paise baaki hain?')
  await expect(page.locator('.answer')).toHaveText('Ramesh · ₹500 pending.')
  await enter(page, 'Ramesh ne aaj 200 rupaye aur diye.')
  await enter(page, 'haan')
  await expect(pending(page)).toHaveText('₹300')
  await page.reload()
  await expect(pending(page)).toHaveText('₹300')
  await page.getByRole('button', { name: 'View history' }).click()
  await page.locator('.entries > li').filter({ hasText: 'Work earnings' }).getByRole('button', { name: 'Correct entry' }).click()
  await page.getByRole('button', { name: 'Type instead' }).click()
  await enter(page, '925 rupaye kamaye')
  await expect(page.locator('.assistant-reply')).toContainText('Previous ₹800')
  await expect(page.locator('.assistant-reply')).toContainText('New ₹925')
  await enter(page, 'yes')
  await expect(pending(page)).toHaveText('₹425')
  await page.reload()
  await page.getByRole('button', { name: 'View history' }).click()
  await page.getByRole('button', { name: 'Correction history (1)' }).click()
  await expect(page.locator('.audit-list')).toContainText('₹800 → ₹925')
  await page.getByRole('button', { name: 'Employers', exact: true }).click()
  await page.getByRole('button', { name: /Ramesh/ }).click()
  await expect(pending(page)).toHaveText('₹425')
  expect(pageErrors).toEqual([])
})

test('cancelled and unconfirmed drafts never write, and sample data never changes the real workspace', async ({ page }) => {
  await openText(page)
  await enter(page, 'yes')
  await expect(pending(page)).toHaveText('₹0')
  await enter(page, work)
  await enter(page, 'cancel')
  await expect(page.getByText('No entries yet')).toBeVisible()
  await enter(page, 'Aaj Asha ke site par 625.50 rupaye kamaye')
  await enter(page, 'zero')
  await enter(page, 'yes')
  await expect(pending(page)).toHaveText('₹625.50')
  await page.getByRole('button', { name: 'Open demo ledger' }).click()
  await expect(page.getByText('Fictional practice records')).toBeVisible()
  await expect(pending(page)).toHaveText('₹0')
  await page.getByRole('button', { name: 'Load sample data' }).click()
  await expect(pending(page)).toHaveText('₹500')
  await expect(page.locator('.advance-total')).toContainText('₹125')
  page.once('dialog', dialog => dialog.accept())
  await page.getByRole('button', { name: 'Restart empty demo' }).click()
  await expect(pending(page)).toHaveText('₹0')
  await page.getByRole('button', { name: 'Back to my ledger' }).click()
  await expect(pending(page)).toHaveText('₹625.50')
  await page.getByRole('button', { name: 'Settings & help' }).click()
  const downloadEvent = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Export JSON' }).click()
  const exported = JSON.parse(await readFile(await (await downloadEvent).path(), 'utf8'))
  expect(exported).toMatchObject({ schemaVersion: 1, workspace: 'real',
    employers: [{ name: 'Asha' }], entries: [{ kind: 'work', paise: 62550 }] })
})

test('failed IndexedDB write retains a draft and reports success only after retry commits', async ({ page }) => {
  await page.addInitScript(() => {
    const add = IDBObjectStore.prototype.add
    let failOnce = true
    IDBObjectStore.prototype.add = function (value, key) {
      if (this.name === 'entries' && value.kind === 'payment' && failOnce) {
        failOnce = false
        this.transaction.abort()
        throw new Error('Test-only write failure')
      }
      return add.call(this, value, key)
    }
  })
  await openText(page)
  await enter(page, work)
  await enter(page, 'haan')
  await expect(page.locator('.assistant-reply')).toContainText('Could not finish saving')
  await expect(page.getByText('UNSAVED DRAFT')).toBeVisible()
  await expect(pending(page)).toHaveText('₹0')
  await page.getByRole('button', { name: 'Retry save' }).click()
  await expect(page.locator('.assistant-reply')).toContainText('Saved to your ledger')
  await expect(pending(page)).toHaveText('₹400')
})

test('handles absent recognition and no Hindi voice and keeps text entry usable on a narrow phone', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 })
  await page.addInitScript(() => {
    for (const key of ['SpeechRecognition', 'webkitSpeechRecognition']) Object.defineProperty(window, key, { value: undefined })
    Object.defineProperty(window.speechSynthesis, 'getVoices', { value: () => [] })
  })
  await page.goto('./')
  await page.getByRole('button', { name: 'Tap to speak' }).click()
  await expect(page.getByRole('alert')).toContainText('Voice recognition is unavailable here')
  await expect(page.getByText('Hindi audio unavailable.')).toBeVisible()
  await page.getByRole('button', { name: 'Type instead' }).click()
  await enter(page, 'आज आशा की साइट पर ९२५.२५ रुपये कमाए और १२५ रुपये मिले')
  await enter(page, 'हाँ')
  await expect(pending(page)).toHaveText('₹800.25')
  await page.getByRole('button', { name: 'Switch interface to Hindi' }).click()
  await expect(page.getByRole('heading', { name: 'मेरा मज़दूरी हिसाब' })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
})

test('mock recognition handles permission denial and ignores interim and repeated final results', async ({ page }) => {
  await page.addInitScript(() => {
    let turn = 0
    class Recognition {
      onresult?: (event: { resultIndex: number; results: unknown[] }) => void
      onerror?: (event: { error: string }) => void
      onend?: () => void
      start() {
        turn++
        if (turn <= 2) setTimeout(() => { this.onerror?.({ error: turn === 1 ? 'not-allowed' : 'network' }); this.onend?.() }, 25)
        else {
          setTimeout(() => this.onresult?.({ resultIndex: 0, results: [{ 0: { transcript: 'haan' }, isFinal: false }] }), 25)
          setTimeout(() => {
            const event = { resultIndex: 0, results: [{ 0: { transcript: turn === 3 ? 'आज रमेश की साइट पर ८०० रुपये कमाए और ३०० रुपये मिले' : 'हाँ' }, isFinal: true }] }
            this.onresult?.(event)
            this.onresult?.(event)
          }, 500)
        }
      }
      stop() { setTimeout(() => this.onend?.(), 5) }
      abort() { setTimeout(() => this.onend?.(), 5) }
    }
    Object.defineProperty(window, 'SpeechRecognition', { value: Recognition })
    Object.defineProperty(window.speechSynthesis, 'getVoices', { value: () => [] })
  })
  await page.goto('./')
  await page.getByRole('button', { name: 'Tap to speak' }).click()
  await expect(page.getByRole('alert')).toContainText('permission was denied')
  await page.getByRole('button', { name: 'Tap to speak' }).click()
  await expect(page.getByRole('alert')).toContainText('speech service could not connect')
  await page.getByRole('button', { name: 'Tap to speak' }).click()
  await expect(page.locator('.transcript')).toContainText('haan')
  await expect(pending(page)).toHaveText('₹0')
  await expect(page.getByRole('button', { name: 'Confirm & save' })).toBeVisible()
  await page.getByRole('button', { name: 'Tap to speak' }).click()
  await expect(page.locator('.transcript')).toContainText('haan')
  await expect(pending(page)).toHaveText('₹0')
  await expect(pending(page)).toHaveText('₹500')
  await expect(page.locator('.entries > li')).toHaveCount(2)
})

test('mock Hindi speech completes the demo without typing and excludes recognition during read-back', async ({ page }) => {
  await page.addInitScript(() => {
    const commands = [
      'आज रमेश की साइट पर सात सौ रुपये कमाए और तीन सौ रुपये मिले',
      'सात सौ नहीं, आठ सौ रुपये कमाए', 'हाँ', 'रमेश के कितने पैसे बाकी हैं',
      'रमेश ने आज दो सौ रुपये और दिए', 'हाँ',
    ]
    let capturing = false
    let speaking = false
    let playback: ReturnType<typeof setTimeout> | undefined
    class Recognition {
      onresult?: (event: { resultIndex: number; results: unknown[] }) => void
      onend?: () => void
      start() {
        if (speaking || capturing) throw new Error('Audio overlap')
        capturing = true
        const transcript = commands.shift()
        setTimeout(() => this.onresult?.({ resultIndex: 0, results: [{ 0: { transcript }, isFinal: true }] }), 25)
      }
      stop() {
        capturing = false
        setTimeout(() => this.onend?.(), 5)
      }
      abort() { this.stop() }
    }
    class Utterance {
      onend?: () => void
      onerror?: () => void
    }
    Object.defineProperty(window, 'SpeechRecognition', { value: Recognition })
    Object.defineProperty(window, 'SpeechSynthesisUtterance', { value: Utterance })
    Object.defineProperty(window, 'speechSynthesis', { value: {
      getVoices: () => [{ lang: 'hi-IN' }],
      speak: (utterance: Utterance) => {
        if (capturing || speaking) { utterance.onerror?.(); return }
        speaking = true
        playback = setTimeout(() => { speaking = false; utterance.onend?.() }, 500)
      },
      cancel: () => { clearTimeout(playback); speaking = false },
    } })
  })
  await page.goto('./')
  await page.getByRole('button', { name: 'Open demo ledger' }).click()
  const mic = page.getByRole('button', { name: 'Tap to speak' })
  await mic.click()
  await expect(page.getByRole('button', { name: 'Stop audio' })).toBeVisible()
  await expect(mic).toHaveCount(0)
  await expect(page.locator('.assistant-reply')).toContainText('₹400 pending')
  await mic.click()
  await expect(page.locator('.assistant-reply')).toContainText('₹500 pending')
  await expect(pending(page)).toHaveText('₹0')
  await mic.click()
  await expect(pending(page)).toHaveText('₹500')
  await mic.click()
  await expect(page.locator('.answer')).toHaveText('रमेश · ₹500 pending.')
  await mic.click()
  await expect(page.locator('.assistant-reply')).toContainText('Received ₹200')
  await mic.click()
  await expect(pending(page)).toHaveText('₹300')
  await page.reload()
  await expect(pending(page)).toHaveText('₹300')
  await expect(page.getByText('Demo workspace')).toBeVisible()
})
