export type Locale = 'hi-IN' | 'en-IN'
type RecognitionResult = { isFinal: boolean; 0: { transcript: string } }
type Recognition = {
  lang: string; interimResults: boolean; continuous: boolean; maxAlternatives: number
  onresult: ((event: { resultIndex: number; results: ArrayLike<RecognitionResult> }) => void) | null
  onerror: ((event: { error: string }) => void) | null
  onend: (() => void) | null
  start(): void; stop(): void; abort(): void
}
const getRecognition = () => {
  const browser = window as Window & { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition }
  return browser.SpeechRecognition ?? browser.webkitSpeechRecognition
}
let stalledRecognition = false
export const canRecognize = () => window.isSecureContext && !!getRecognition()
export const voices = () => window.speechSynthesis?.getVoices() ?? []
export const getVoice = (locale: Locale) => voices().find(voice => voice.lang.toLowerCase() === locale.toLowerCase()) ??
  voices().find(voice => voice.lang.toLowerCase().split('-')[0] === locale.split('-')[0])

export type RecognitionOutcome = { text: string } | { error: string } | { stopped: true }

export function listen(locale: Locale, interim: (text: string) => void, done: (result: RecognitionOutcome) => void) {
  if (stalledRecognition) throw new Error('stalled')
  const Constructor = getRecognition()
  if (!Constructor || !window.isSecureContext) throw new Error('unavailable')
  const recognizer = new Constructor()
  recognizer.lang = locale
  recognizer.interimResults = true
  recognizer.continuous = false
  recognizer.maxAlternatives = 1
  let finalText: string | undefined
  let error: string | undefined
  let stopped = false
  let ended = false
  let deadline: number
  let stopDeadline: number
  const failIfStillListening = () => {
    clearTimeout(stopDeadline)
    stopDeadline = window.setTimeout(() => {
      if (ended) return
      ended = true
      stalledRecognition = true
      clearTimeout(deadline)
      done({ error: 'stalled' })
    }, 2000)
  }
  recognizer.onresult = event => {
    if (stopped || finalText || error) return
    let preview = ''
    for (let index = event.resultIndex; index < event.results.length; index++) {
      const item = event.results[index]
      const text = item[0].transcript.trim()
      if (item.isFinal && text) {
        finalText = text
        failIfStillListening()
        recognizer.stop()
        return
      }
      preview += ' ' + text
    }
    interim(preview.trim())
  }
  recognizer.onerror = event => {
    if (!stopped) error = event.error
    failIfStillListening()
  }
  recognizer.onend = () => {
    if (ended) return
    ended = true
    stalledRecognition = false
    clearTimeout(deadline)
    clearTimeout(stopDeadline)
    done(stopped ? { stopped: true } : error ? { error } : finalText ? { text: finalText } : { error: 'no-speech' })
  }
  recognizer.start()
  deadline = window.setTimeout(() => {
    error = 'no-speech'
    failIfStillListening()
    recognizer.abort()
  }, 20_000)
  return () => {
    if (ended) return
    stopped = true
    clearTimeout(deadline)
    failIfStillListening()
    recognizer.abort()
  }
}

export function speak(text: string, locale: Locale, done: (failed: boolean) => void) {
  const voice = getVoice(locale)
  if (!voice) return
  const utterance = new SpeechSynthesisUtterance(text.replace(/₹([\d,.]+)/g, '$1 ' + (locale === 'hi-IN' ? 'रुपये' : 'rupees')))
  utterance.lang = voice.lang
  utterance.voice = voice
  utterance.rate = 0.94
  let ended = false
  const finish = (failed: boolean, cancel = false) => {
    if (ended) return
    ended = true
    clearTimeout(deadline)
    if (cancel) window.speechSynthesis.cancel()
    done(failed)
  }
  const deadline = window.setTimeout(() => finish(true, true), 25_000)
  utterance.onend = () => finish(false)
  utterance.onerror = () => finish(true)
  try {
    window.speechSynthesis.speak(utterance)
  } catch {
    finish(true)
  }
  return () => finish(false, true)
}
