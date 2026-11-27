import { chromium } from 'playwright'

// Opt-in hardware check. It requests the default input briefly and saves no audio.
const url = process.argv[2] ?? 'http://localhost:8080'
const browser = await chromium.launch({ channel: 'chrome' })
try {
  const page = await browser.newPage({ permissions: ['microphone'] })
  await page.goto(url)
  const status = await page.evaluate(async () => {
    const report = { secureContext: window.isSecureContext, recognitionAPI: !!(window.SpeechRecognition ?? window.webkitSpeechRecognition) }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      const [track] = stream.getAudioTracks()
      report.input = track?.label
      report.readyState = track?.readyState
      for (const item of stream.getTracks()) item.stop()
    } catch (error) { report.inputError = error.name }
    report.hindiSynthesis = speechSynthesis.getVoices().some(voice => voice.lang.toLowerCase().startsWith('hi'))
    return report
  })
  await page.getByRole('button', { name: 'Tap to speak' }).click()
  // Let the browser perform its native service handshake without scripted audio.
  await page.waitForFunction(() => document.querySelector('.assistant-reply, .conversation [role="alert"]') !== null, undefined, { timeout: 24_000 })
    .catch(() => {})
  const error = await page.locator('.conversation [role="alert"]').allTextContents()
  console.log(JSON.stringify({ chrome: browser.version(), ...status, recognitionReportedError: error[0] ?? null, automatedProbeIncludesSpokenInput: false }, null, 2))
} finally {
  await browser.close()
}
