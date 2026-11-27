import { useRef, useState } from 'react'
import { idle, interpret, say, type Message, type Turn } from './conversation'
import { type Draft, type Ledger } from './ledger'
import { canRecognize, getVoice, listen, speak, type Locale } from './speech'

const errors: Record<string, Message> = {
  'not-allowed': say('Microphone permission was denied. Allow it in site settings, then tap the microphone again.', 'माइक की अनुमति नहीं मिली। साइट सेटिंग में अनुमति देकर फिर कोशिश करें।'),
  'service-not-allowed': say('The browser blocked its speech service. Check browser settings or type instead.', 'ब्राउज़र ने आवाज़ सेवा रोक दी। सेटिंग जांचें या लिखकर बताएं।'),
  'audio-capture': say('No microphone is available. Check the connected microphone.', 'माइक उपलब्ध नहीं है। माइक का कनेक्शन जांचें।'),
  'no-speech': say('I didn’t hear anything. Tap the microphone to try again.', 'आवाज़ सुनाई नहीं दी। फिर बोलने के लिए माइक दबाएं।'),
  network: say('The speech service could not connect. Check your connection and try again.', 'आवाज़ सेवा से संपर्क नहीं हुआ। इंटरनेट जांचकर दोबारा कोशिश करें।'),
  unavailable: say('Voice recognition is unavailable here. Try a compatible browser on localhost or HTTPS, or use text entry.', 'यहां आवाज़ पहचान उपलब्ध नहीं है। सही ब्राउज़र या लिखने का विकल्प इस्तेमाल करें।'),
  stalled: say('The microphone did not release. Reload to try voice again, or continue in text.', 'माइक बंद नहीं हुआ। आवाज़ के लिए पेज फिर खोलें या लिखकर जारी रखें।'),
}

type Options = {
  ledger: Ledger; voice: boolean; locale: Locale
  save: (draft: Draft) => Promise<void>
}

export function useConversation(options: Options) {
  const current = useRef<Turn>(idle)
  const config = useRef(options)
  config.current = options
  const [turn, setTurn] = useState<Turn>(idle)
  const [activity, setActivity] = useState<'listening' | 'interpreting' | 'speaking' | 'recoverable error'>()
  const [input, setInput] = useState<{ mode: 'Voice' | 'Text'; text: string }>()
  const [notice, setNotice] = useState<Message>()
  const busy = useRef(false)
  const cancelAudio = useRef<(() => void) | undefined>(undefined)

  function show(next: Turn, aloud = true) {
    current.current = next
    setTurn(next)
    setActivity(undefined)
    const { voice, locale } = config.current
    if (!aloud || !voice || !next.message || !getVoice(locale)) return
    const text = locale === 'hi-IN' ? next.message.hi : next.message.en
    busy.current = true
    setActivity('speaking')
    const stop = speak(text, locale, failed => {
      busy.current = false
      cancelAudio.current = undefined
      setActivity(failed ? 'recoverable error' : undefined)
      if (failed) setNotice(say('Audio playback failed. The full reply is shown below.', 'आवाज़ नहीं चली। पूरा जवाब नीचे लिखा है।'))
    })
    if (busy.current) {
      if (stop) cancelAudio.current = stop
      else { busy.current = false; setActivity(undefined) }
    }
  }

  async function submit(text: string, mode: 'Voice' | 'Text' | 'Button' = 'Text') {
    if (busy.current || !text.trim()) return
    setNotice(undefined)
    if (mode !== 'Button') setInput({ mode, text })
    setActivity('interpreting')
    const next = interpret(text, current.current, config.current.ledger)
    if (next.phase !== 'saving' || !next.draft) {
      show(next)
      return
    }
    busy.current = true
    show(next, false)
    try {
      await config.current.save(next.draft)
      busy.current = false
      show({ phase: 'idle', message: say('Saved to your ledger.', 'हिसाब में सेव हो गया।') })
    } catch (error) {
      busy.current = false
      if (error instanceof Error && error.message.startsWith('Entry changed.')) {
        show({ phase: 'recoverable error', message: say('This entry changed in another tab. Reopen it from History before correcting it.',
          'यह एंट्री दूसरे टैब में बदल गई। सुधारने से पहले इतिहास से इसे फिर खोलें।') })
        return
      }
      show({ phase: 'recoverable error', draft: next.draft, failedSave: true, message: say(
        'Could not finish saving. Your draft is here. Say “retry” or use the Retry button.',
        'सेव पूरा नहीं हुआ। आपका ड्राफ्ट यहां है। फिर कोशिश करो बोलें या बटन दबाएं।',
      ) })
    }
  }

  function record() {
    if (busy.current) return
    setNotice(undefined)
    if (!canRecognize()) {
      setNotice(errors.unavailable)
      setActivity('recoverable error')
      return
    }
    busy.current = true
    setActivity('listening')
    setInput({ mode: 'Voice', text: '' })
    try {
      cancelAudio.current = listen(config.current.locale, text => setInput({ mode: 'Voice', text }), result => {
        busy.current = false
        cancelAudio.current = undefined
        setActivity(undefined)
        if ('text' in result) void submit(result.text, 'Voice')
        else if ('error' in result) {
          setNotice(errors[result.error] ?? errors.unavailable)
          setActivity('recoverable error')
        }
      })
    } catch (error) {
      busy.current = false
      setNotice(error instanceof Error && error.message === 'stalled' ? errors.stalled : errors.unavailable)
      setActivity('recoverable error')
    }
  }

  function reset() {
    if (busy.current) return
    setInput(undefined)
    setNotice(undefined)
    show(idle, false)
  }

  return {
    turn, phase: activity ?? turn.phase, input, notice, submit, record, reset,
    stop: () => cancelAudio.current?.(),
    show: (next: Turn) => { if (!busy.current) { setNotice(undefined); show(next) } },
    repeat: () => { if (!busy.current) { setNotice(undefined); show(current.current) } },
  }
}
