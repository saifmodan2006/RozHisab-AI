import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { ArrowDownLeft, ArrowLeft, ArrowRight, ArrowUpRight, BookOpen, Building2, CalendarDays, Check, ChevronRight,
  CircleHelp, Clock3, Download, FlaskConical, HardHat, House, Keyboard, List, Mic, RotateCcw, Send, ShieldCheck, Square, Volume2, Wallet, X } from 'lucide-react'
import { employerLabel, selectEmployer, startEdit, type Phase } from './conversation'
import { businessDate, dateLabel, emptyLedger, rupees, totals, type Draft, type Entry, type Ledger, type Workspace } from './ledger'
import { canRecognize, getVoice, type Locale } from './speech'
import { commitDraft, openLedger, readLedger, resetDemo } from './storage'
import { useConversation } from './useConversation'

type Section = 'home' | 'history' | 'employers' | 'settings'
type Preferences = { workspace: Workspace; locale: Locale; ui: 'en' | 'hi'; voice: boolean }
const prefsKey = 'rozhisab-preferences-v1'
function getPreferences(): Preferences {
  let saved
  try { saved = JSON.parse(localStorage.getItem(prefsKey) ?? 'null') } catch { /* Use the default settings. */ }
  return { workspace: saved?.workspace === 'demo' ? 'demo' : 'real', locale: saved?.locale === 'en-IN' ? 'en-IN' : 'hi-IN',
    ui: saved?.ui === 'hi' ? 'hi' : 'en', voice: saved?.voice !== false }
}
const navigation = [
  { id: 'home', icon: House, en: 'Home', hi: 'होम' },
  { id: 'history', icon: Clock3, en: 'History', hi: 'इतिहास' },
  { id: 'employers', icon: Building2, en: 'Employers', hi: 'ठेकेदार' },
  { id: 'settings', icon: CircleHelp, en: 'Settings & help', hi: 'सेटिंग' },
] as const
const phaseLabels: Record<Phase, [string, string]> = {
  idle: ['Ready', 'तैयार'], listening: ['Listening…', 'सुन रहे हैं…'], interpreting: ['Interpreting…', 'समझ रहे हैं…'],
  clarifying: ['More information needed', 'और जानकारी चाहिए'], 'awaiting confirmation': ['Awaiting confirmation', 'पुष्टि बाकी है'],
  saving: ['Saving…', 'सेव हो रहा है…'], speaking: ['Speaking…', 'बोल रहे हैं…'], 'recoverable error': ['Try again', 'फिर कोशिश करें'],
}

export default function App() {
  const [preferences, setPreferences] = useState(getPreferences)
  const { workspace, ui, locale, voice } = preferences
  const hi = ui === 'hi'
  const t = (en: string, hindi: string) => hi ? hindi : en
  const [section, setSection] = useState<Section>('home')
  const [selectedEmployer, setSelectedEmployer] = useState<string>()
  const [db, setDb] = useState<IDBDatabase>()
  const [ledger, setLedger] = useState<Ledger>(emptyLedger)
  const [systemNote, setSystemNote] = useState('')
  const [manageBusy, setManageBusy] = useState(false)
  const [textOpen, setTextOpen] = useState(false)
  const [textInput, setTextInput] = useState('')
  const [audit, setAudit] = useState<string>()
  const [, setVoiceVersion] = useState(0)
  const voicePanel = useRef<HTMLElement>(null)

  useEffect(() => {
    document.documentElement.lang = ui
    try { localStorage.setItem(prefsKey, JSON.stringify(preferences)) } catch { /* Ledger storage is reported separately. */ }
  }, [preferences, ui])
  useEffect(() => {
    let active = true
    let handle: IDBDatabase | undefined
    const refresh = () => {
      if (handle) void readLedger(handle).then(snapshot => { if (active) setLedger(snapshot) }).catch(() => {})
    }
    void openLedger(workspace).then(async opened => {
      handle = opened
      if (!active) { opened.close(); return }
      const snapshot = await readLedger(opened)
      if (active) { setLedger(snapshot); setDb(opened) }
    }).catch(() => { if (active) setSystemNote('Ledger storage could not open. Reload or check your browser storage settings.') })
    window.addEventListener('focus', refresh)
    return () => { active = false; handle?.close(); window.removeEventListener('focus', refresh) }
  }, [workspace])
  useEffect(() => {
    const engine = window.speechSynthesis
    const update = () => setVoiceVersion(version => version + 1)
    engine?.addEventListener?.('voiceschanged', update)
    return () => engine?.removeEventListener?.('voiceschanged', update)
  }, [])

  const assistant = useConversation({ ledger, locale, voice, save: async draft => {
    if (!db) throw new Error('Storage unavailable')
    await commitDraft(db, draft)
    try { setLedger(await readLedger(db)); setSystemNote('') }
    catch { setSystemNote('The entry was saved. Reload the page to refresh your totals.') }
  } })
  const { turn, phase, input, notice } = assistant
  const busy = phase === 'listening' || phase === 'speaking' || phase === 'saving' || phase === 'interpreting'
  const isDemo = workspace === 'demo'
  const sums = totals(ledger.entries)
  const currentDate = businessDate()
  const displayDate = (date: string) => dateLabel(date, hi ? 'hi-IN' : 'en-IN')
  const employers = new Map(ledger.employers.map(employer => [employer.id, employer]))
  const rows = [...ledger.entries].sort((a, b) => b.date.localeCompare(a.date) ||
    b.createdAt.localeCompare(a.createdAt) || b.kind.localeCompare(a.kind))
  const activeEmployer = selectedEmployer ? employers.get(selectedEmployer) : undefined

  function navigate(next: Section) {
    setSection(next)
    setSelectedEmployer(undefined)
    setAudit(undefined)
    window.scrollTo(0, 0)
  }
  function switchWorkspace() {
    if (busy || manageBusy) return
    if (turn.draft && !window.confirm(t('Discard this unsaved draft and switch ledgers?', 'ड्राफ्ट छोड़कर दूसरा हिसाब खोलें?'))) return
    assistant.reset()
    setTextInput('')
    setTextOpen(false)
    setLedger(emptyLedger)
    setDb(undefined)
    setSystemNote('')
    setPreferences({ ...preferences, workspace: isDemo ? 'real' : 'demo' })
    navigate('home')
  }
  async function changeDemo(sample: boolean) {
    if (!db || !isDemo || busy || manageBusy) return
    if ((ledger.entries.length || turn.draft) && !window.confirm(t('Replace the current demo entries? Your personal ledger is separate.', 'डेमो एंट्री बदलें? आपका अपना हिसाब अलग है।'))) return
    setManageBusy(true)
    setSystemNote('')
    assistant.reset()
    try {
      await resetDemo(db)
      if (sample) {
        const examples: Draft[] = [
          { id: crypto.randomUUID(), name: 'Ramesh', date: currentDate, kind: 'work', earned: 80000, received: 30000 },
          { id: crypto.randomUUID(), name: 'Sita', date: currentDate, kind: 'payment', received: 12500, advance: true },
        ]
        for (const example of examples) await commitDraft(db, example)
      }
      setLedger(await readLedger(db))
    } catch {
      setSystemNote('Could not prepare the demo. Check your browser storage and try again.')
      try { setLedger(await readLedger(db)) } catch { /* Keep the last readable snapshot. */ }
    } finally { setManageBusy(false) }
  }
  function exportRecords() {
    const blob = new Blob([JSON.stringify({ schemaVersion: 1, workspace, exportedAt: new Date().toISOString(), ...ledger }, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = 'rozhisab-' + workspace + '-' + currentDate + '.json'
    link.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
  function sendText(event: FormEvent) {
    event.preventDefault()
    if (busy || !textInput.trim()) return
    void assistant.submit(textInput)
    setTextInput('')
  }
  function edit(entry: Entry) {
    const employer = employers.get(entry.employerId)
    if (!employer || busy) return
    if (turn.draft && !window.confirm(t('Replace this unsaved draft?', 'बिना सेव किया ड्राफ्ट बदलें?'))) return
    assistant.reset()
    assistant.show(startEdit(entry, employer))
    navigate('home')
    window.requestAnimationFrame(() => voicePanel.current?.scrollIntoView({ block: 'start' }))
  }

  const entryList = (items: Entry[], showActions: boolean) => items.length ? <ul className="entries">
    {items.map(entry => {
      const employer = employers.get(entry.employerId)
      const payment = entry.kind === 'payment'
      const history = ledger.corrections.filter(item => item.targetId === entry.id).sort((a, b) => b.at.localeCompare(a.at))
      return <li key={entry.id}>
        <div className="entry-row">
          <span className={'entry-icon ' + (payment ? 'payment' : 'work')}>{payment ? <ArrowDownLeft/> : <HardHat/>}</span>
          <div className="entry-text">
            {employer && <button className="entry-name" onClick={() => { navigate('employers'); setSelectedEmployer(employer.id) }}>{employerLabel(employer)}</button>}
            <small>{payment ? (entry.advance ? t('Advance received', 'अग्रिम मिला') : t('Payment received', 'भुगतान मिला')) : t('Work earnings', 'काम की कमाई')} · {displayDate(entry.date)}</small>
          </div>
          <strong>{rupees(entry.paise)}</strong>
        </div>
        {showActions && <div className="entry-actions">
          <button className="link-button" onClick={() => edit(entry)} disabled={busy}>{t('Correct entry', 'एंट्री सुधारें')}</button>
          {history.length > 0 && <button className="link-button" aria-expanded={audit === entry.id} onClick={() => setAudit(audit === entry.id ? undefined : entry.id)}>
            {t('Correction history', 'सुधार का इतिहास')} ({history.length})
          </button>}
        </div>}
        {audit === entry.id && <ul className="audit-list">{history.map(item => <li key={item.id}>
          <strong>{rupees(item.before.paise)} → {rupees(item.after.paise)}</strong>
          <div>{displayDate(item.before.date)} → {displayDate(item.after.date)}</div>
          <small>{item.reason} · {new Date(item.at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} IST</small>
        </li>)}</ul>}
      </li>
    })}
  </ul> : <div className="empty">
    <span className="empty-icon"><BookOpen size={23}/></span><strong>{t('No entries yet', 'अभी कोई एंट्री नहीं')}</strong>
    <p>{t('Your confirmed wages and payments will appear here.', 'पुष्टि की हुई कमाई और भुगतान यहां दिखेंगे।')}</p>
  </div>

  function metrics(sum: ReturnType<typeof totals>) {
    return <><div className="metrics">
      <Metric type="earned" icon={<ArrowUpRight size={20}/>} title={t('Kamai', 'कमाई')} caption={t('Earned', 'कुल कमाई')} amount={sum.earned}/>
      <Metric type="received" icon={<ArrowDownLeft size={20}/>} title={t('Mile', 'मिले')} caption={t('Received', 'कुल मिले')} amount={sum.received}/>
      <Metric type="pending" icon={<Wallet size={20}/>} title={t('Baaki', 'बाकी')} caption={t('Pending', 'कुल बाकी')} amount={sum.pending}/>
    </div>
    <p className="advance-total">{t('Advance/excess received', 'अग्रिम या ज़्यादा मिले')} <strong>{rupees(sum.excess)}</strong></p></>
  }
  const selectedVoice = !!getVoice(locale)
  const voiceHint = voice && !selectedVoice ? (locale === 'hi-IN'
    ? t('Hindi audio unavailable. Replies are shown in text.', 'हिंदी आवाज़ उपलब्ध नहीं। जवाब लिखकर दिखेंगे।')
    : t('English audio unavailable. Replies are shown in text.', 'अंग्रेज़ी आवाज़ उपलब्ध नहीं। जवाब लिखकर दिखेंगे।')) : ''
  const voiceText = phase === 'listening' ? t('Stop listening', 'सुनना रोकें') : phase === 'speaking'
    ? t('Stop audio', 'आवाज़ रोकें') : t('Tap to speak', 'बोलने के लिए दबाएं')
  const micDisabled = phase === 'saving' || phase === 'interpreting' || manageBusy || !db
  const onMic = busy ? assistant.stop : assistant.record
  const workspaceAction = isDemo ? t('Back to my ledger', 'मेरे हिसाब पर जाएं') : t('Open demo ledger', 'डेमो हिसाब खोलें')
  const sectionName = navigation.find(item => item.id === section)
  const employerEntries = activeEmployer ? rows.filter(entry => entry.employerId === activeEmployer.id) : []

  return <div className="shell">
    <a className="skip" href="#main">{t('Skip to ledger', 'हिसाब पर जाएं')}</a>
    <aside className="sidebar">
      <button className="brand" onClick={() => navigate('home')} aria-label="RozHisab AI home">
        <img className="brand-icon" src={import.meta.env.BASE_URL + 'rozhisab-logo.svg'} alt="" width={48} height={48}/>
        <span><strong>RozHisab<span className="brand-ai">AI</span></strong><small>{t('Your wage ledger', 'आपका मज़दूरी हिसाब')}</small></span>
      </button>
      <nav aria-label={t('Main menu', 'मुख्य मेनू')}>{navigation.map(item => <button key={item.id}
        className={section === item.id ? 'active' : ''} aria-current={section === item.id ? 'page' : undefined}
        onClick={() => navigate(item.id)}><item.icon size={19}/><span>{t(item.en, item.hi)}</span></button>)}</nav>
      <div className="sidebar-bottom">
        <button className="workspace-toggle" disabled={busy || manageBusy} onClick={switchWorkspace}>
          {isDemo ? <Wallet size={18}/> : <FlaskConical size={18}/>}<span>{workspaceAction}</span><ChevronRight size={16}/>
        </button>
        <div className="privacy"><ShieldCheck size={17}/>{t('Records on this browser', 'रिकॉर्ड इसी ब्राउज़र में')}</div>
      </div>
    </aside>
    <main id="main" className="main">
      <header className="topbar">
        <div className="location">
          {isDemo ? <FlaskConical size={17}/> : <BookOpen size={17}/>}
          <span>{isDemo ? t('Demo ledger', 'डेमो हिसाब') : t('My ledger', 'मेरा हिसाब')}</span>
          {section !== 'home' && sectionName && <span className="location-page"><ChevronRight size={14}/>{t(sectionName.en, sectionName.hi)}</span>}
        </div>
        <button className="lang-toggle" onClick={() => setPreferences({ ...preferences, ui: hi ? 'en' : 'hi' })}
          aria-label={hi ? 'Switch to English' : 'Switch interface to Hindi'}>{hi ? 'English' : 'हिन्दी'}</button>
      </header>
      <div className="content">
        {isDemo && <div className="demo-banner">
          <div><FlaskConical size={19}/><span><strong>{t('Demo workspace', 'डेमो हिसाब')}</strong> · {t('Fictional practice records', 'अभ्यास के काल्पनिक रिकॉर्ड')}</span></div>
          <div className="demo-actions">
            <button disabled={!db || busy || manageBusy} onClick={() => void changeDemo(true)}>{t('Load sample data', 'नमूना भरें')}</button>
            <button disabled={!db || busy || manageBusy} onClick={() => void changeDemo(false)}>{t('Restart empty demo', 'खाली डेमो शुरू करें')}</button>
          </div>
        </div>}
        {systemNote && <p role="alert" className="system-note">{systemNote}</p>}
        {section === 'home' && <>
          <div className="page-heading">
            <div><h1>{t('My wage ledger', 'मेरा मज़दूरी हिसाब')}</h1><p>{t('Every workday counts. Every rupee matters.', 'हर काम का दिन और हर रुपया मायने रखता है।')}</p></div>
            <div className="date-pill"><CalendarDays size={17}/>{displayDate(currentDate)}</div>
          </div>
          <section className="voice-section" aria-labelledby="voice-title" ref={voicePanel}>
            <div className="voice-hero">
              <div className="voice-main">
                <div className="voice-kicker"><span className="ready-dot"/>{t('VOICE ASSISTANT', 'आवाज़ सहायक')}</div>
                <h2 id="voice-title">{t('Bolkar hisab likho', 'बोलकर हिसाब लिखो')}</h2>
                <p>{t('Log wages, record a payment, or ask what’s pending.', 'कमाई लिखें, भुगतान दर्ज करें या पूछें कितना बाकी है।')}</p>
                <div className="voice-buttons">
                  <button className="primary" disabled={micDisabled} onClick={onMic}>{busy ? <Square size={17}/> : <Mic size={19}/>} {voiceText}</button>
                  <button className="type-button" aria-expanded={textOpen} onClick={() => setTextOpen(!textOpen)}><Keyboard size={19}/>{t('Type instead', 'लिखकर बताएं')}</button>
                </div>
              </div>
              <div className={'voice-art ' + (phase === 'listening' ? 'listening' : '')}>
                <div className="orbit outer"/><div className="orbit middle"/><div className="orbit inner"/>
                <div className="wave wave-left">{[14, 31, 46, 24, 13].map((height, i) => <i key={i} style={{ height }}/>)}</div>
                <div className="wave wave-right">{[13, 24, 46, 31, 14].map((height, i) => <i key={i} style={{ height }}/>)}</div>
                <button className="mic-art" tabIndex={-1} aria-label={t('Microphone shortcut', 'माइक शॉर्टकट')} disabled={micDisabled}
                  onClick={onMic}>{busy ? <Square size={32} strokeWidth={1.7}/> : <Mic size={39} strokeWidth={1.7}/>}</button>
                <span className="orbit-dot one"/><span className="orbit-dot two"/>
              </div>
            </div>
            <div className="voice-meta">
              <span role="status"><span className={'state-dot ' + (phase === 'recoverable error' ? 'warn' : '')}/>{t(...phaseLabels[phase])}</span>
              <span><Volume2 size={15}/>{voice ? t(locale === 'hi-IN' ? 'Hindi voice' : 'English voice', locale === 'hi-IN' ? 'हिंदी आवाज़' : 'अंग्रेज़ी आवाज़') : t('Audio off', 'आवाज़ बंद')}</span>
            </div>
            {voiceHint && <p className="voice-hint">{voiceHint}</p>}
            {(input || turn.message || notice) && <div className="conversation">
              {input && <p className="transcript"><strong>{input.mode === 'Voice' ? t('Voice transcript', 'सुनी गई बात') : t('Typed input', 'लिखी हुई बात')}</strong> {input.text || '…'}</p>}
              {notice && <p className="system-note" role="alert">{notice[ui]}</p>}
              {turn.draft && <span className="draft-label">{t('UNSAVED DRAFT', 'बिना सेव किया ड्राफ्ट')}</span>}
              {turn.message && <p className={'assistant-reply ' + (turn.answer ? 'answer' : '')} role="status">{turn.message[ui]}</p>}
              {turn.choices && <div className="inline-actions">{turn.choices.map((choice, i) => <button key={choice.id} className="secondary" disabled={busy}
                onClick={() => assistant.show(selectEmployer(turn, choice, ledger, currentDate))}>{i + 1}. {employerLabel(choice)}</button>)}</div>}
              {(turn.draft || turn.query || turn.answer) && <div className="inline-actions">
                {turn.phase === 'awaiting confirmation' && <button className="primary" disabled={busy} onClick={() => void assistant.submit('yes', 'Button')}><Check size={16}/>{t('Confirm & save', 'पुष्टि और सेव')}</button>}
                {turn.failedSave && <button className="primary" disabled={busy} onClick={() => void assistant.submit('retry', 'Button')}><RotateCcw size={16}/>{t('Retry save', 'फिर सेव करें')}</button>}
                {turn.draft && turn.phase === 'awaiting confirmation' && <button className="secondary" disabled={busy} onClick={() => assistant.show({ ...turn, phase: 'clarifying', prompt: 'correction', message: {
                  en: 'Say which amount to change, or give a full date.', hi: 'कौन सी रकम बदलनी है या पूरी तारीख बोलें।',
                } })}>{t('Correct draft', 'ड्राफ्ट सुधारें')}</button>}
                {turn.message && <button className="secondary" disabled={busy} onClick={assistant.repeat}><Volume2 size={16}/>{t('Repeat', 'दोबारा')}</button>}
                {(turn.draft || turn.query) && <button className="secondary" disabled={busy} onClick={() => void assistant.submit('cancel', 'Button')}><X size={16}/>{t('Cancel', 'रद्द')}</button>}
              </div>}
            </div>}
            {textOpen && <form className="text-form" onSubmit={sendText}>
              <label htmlFor="command">{t('Text entry', 'लिखकर एंट्री')}</label>
              <div><input id="command" autoFocus value={textInput} onChange={event => setTextInput(event.target.value)}
                placeholder={t('e.g. Aaj 800 rupaye kamaye', 'जैसे, आज 800 रुपये कमाए')} maxLength={300}/>
              <button className="primary" disabled={busy || manageBusy || !db || !textInput.trim()} type="submit"><Send size={17}/>{t('Send', 'भेजें')}</button></div>
            </form>}
          </section>
          <section className="balance-section" aria-labelledby="home-balance">
            <h2 id="home-balance" className="section-title">{t('Balance overview', 'हिसाब का सार')}</h2>
            {metrics(sums)}
          </section>
          <div className="lower-grid">
            <section className="card recent" aria-labelledby="recent-title">
              <div className="card-heading"><h2 id="recent-title"><List size={20}/>{t('Recent entries', 'हाल की एंट्री')}</h2>
                <button className="link-button" onClick={() => navigate('history')}>{t('View history', 'इतिहास देखें')} <ArrowRight size={16}/></button></div>
              {entryList(rows.slice(0, 4), false)}
            </section>
            <section className="card phrases" aria-labelledby="phrases-title">
              <div className="card-heading"><h2 id="phrases-title"><Mic size={19}/>{t('Try saying', 'ऐसे बोलकर देखें')}</h2></div>
              <div><p>{t('“Aaj Ramesh ke site par 800 rupaye kamaye.”', '“आज रमेश की साइट पर 800 रुपये कमाए।”')}</p>
              <p>{t('“Ramesh ke kitne paise baaki hain?”', '“रमेश के कितने पैसे बाकी हैं?”')}</p>
              <p>{t('“Is hafte ka hisab batao.”', '“इस हफ्ते का हिसाब बताओ।”')}</p></div>
            </section>
          </div>
        </>}
        {section === 'history' && <>
          <div className="page-heading"><div><h1>{t('Entry history', 'एंट्री का इतिहास')}</h1><p>{t('Review saved work, payments and corrections.', 'सेव किया काम, भुगतान और सुधार देखें।')}</p></div></div>
          <section className="card list-card" aria-labelledby="history-title">
            <div className="card-heading">
              <h2 id="history-title"><List size={20}/>{t('Saved entries', 'सेव की गई एंट्री')}</h2>
              <span className="item-count">{hi ? rows.length + ' एंट्री' : rows.length + (rows.length === 1 ? ' entry' : ' entries')}</span>
            </div>
            {entryList(rows, true)}
          </section>
        </>}
        {section === 'employers' && <>
          {activeEmployer && <button className="link-button back" onClick={() => setSelectedEmployer(undefined)}><ArrowLeft size={16}/>{t('All employers', 'सभी ठेकेदार')}</button>}
          <div className="page-heading"><div><h1>{activeEmployer ? employerLabel(activeEmployer) : t('Employers', 'ठेकेदार')}</h1>
            <p>{t('Work, payments and balances by contractor.', 'हर ठेकेदार का काम, भुगतान और बाकी रकम।')}</p></div></div>
          {activeEmployer ? <>
            <section className="balance-section" aria-labelledby="employer-balance">
              <h2 id="employer-balance" className="section-title">{t('Employer balance', 'ठेकेदार का बाकी हिसाब')}</h2>
              {metrics(totals(employerEntries))}
            </section>
            <section className="card list-card" aria-labelledby="employer-entries-title">
              <div className="card-heading"><h2 id="employer-entries-title"><List size={20}/>{t('Work & payments', 'काम और भुगतान')}</h2></div>
              {entryList(employerEntries, true)}
            </section>
          </> : <section className="card list-card" aria-labelledby="employers-title">
            <div className="card-heading">
              <h2 id="employers-title"><Building2 size={20}/>{t('Saved employers', 'सेव किए ठेकेदार')}</h2>
              <span className="item-count">{hi ? ledger.employers.length + ' ठेकेदार' : ledger.employers.length + (ledger.employers.length === 1 ? ' employer' : ' employers')}</span>
            </div>
            {ledger.employers.length ? <ul className="employer-list">{ledger.employers.map(employer => {
              const balance = sums.balances.get(employer.id) ?? 0
              return <li key={employer.id}><button onClick={() => setSelectedEmployer(employer.id)}>
                <span className="entry-icon work"><Building2 size={20}/></span><strong>{employerLabel(employer)}</strong>
                <span className="employer-balance">{rupees(Math.abs(balance))}<small>{balance > 0 ? t('Pending', 'बाकी') : balance < 0 ? t('Advance/excess', 'अग्रिम या ज़्यादा') : t('Settled', 'हिसाब बराबर')}</small></span><ChevronRight size={17}/>
              </button></li>
            })}</ul> : <div className="empty"><span className="empty-icon"><Building2 size={23}/></span>
              <strong>{t('No employers yet', 'अभी कोई ठेकेदार नहीं')}</strong><p>{t('Employers appear after you save their first entry.', 'पहली एंट्री सेव होने पर ठेकेदार यहां दिखेंगे।')}</p></div>}
          </section>}
        </>}
        {section === 'settings' && <>
          <div className="page-heading"><div><h1>{t('Settings & help', 'सेटिंग और मदद')}</h1><p>{t('Manage voice, language and your browser records.', 'आवाज़, भाषा और रिकॉर्ड संभालें।')}</p></div></div>
          <div className="settings-grid">
            <section className="card settings-card speech-settings" aria-labelledby="speech-title">
              <div className="card-heading"><h2 id="speech-title"><Volume2 size={20}/>{t('Language & voice', 'भाषा और आवाज़')}</h2></div>
              <div className="settings-fields">
                <label>{t('Interface language', 'इंटरफ़ेस की भाषा')}<select value={ui} onChange={e => setPreferences({ ...preferences, ui: e.target.value as Preferences['ui'] })}><option value="en">English + Hinglish</option><option value="hi">हिन्दी</option></select></label>
                <label>{t('Speech language', 'बोलने की भाषा')}<select value={locale} disabled={busy} onChange={e => setPreferences({ ...preferences, locale: e.target.value as Locale })}><option value="hi-IN">हिन्दी (भारत)</option><option value="en-IN">English (India)</option></select></label>
                <label>{t('Read replies aloud', 'जवाब बोलकर सुनाएं')}<input type="checkbox" disabled={busy} checked={voice} onChange={e => setPreferences({ ...preferences, voice: e.target.checked })}/></label>
              </div>
              <div className="settings-note">
                <p>{canRecognize() ? t('This browser supports speech recognition. Allow microphone access to try it.', 'इस ब्राउज़र में आवाज़ पहचान है। इसे आज़माने के लिए माइक की अनुमति दें।') : t('Voice recognition is unavailable here. Text entry is available.', 'यहां आवाज़ पहचान उपलब्ध नहीं। लिखकर बता सकते हैं।')}</p>
                <p>{getVoice('hi-IN') ? t('Hindi voice detected.', 'हिंदी आवाज़ मिली।') : t('No Hindi voice detected. Choose English if installed, or read replies on screen.', 'हिंदी आवाज़ नहीं मिली। अंग्रेज़ी चुनें या स्क्रीन पर पढ़ें।')}</p>
              </div>
            </section>
            <section className="card settings-card" aria-labelledby="records-title">
              <div className="card-heading"><h2 id="records-title"><ShieldCheck size={20}/>{t('Your records', 'आपके रिकॉर्ड')}</h2></div>
              <p>{t('One worker profile in this browser. Clearing site storage can erase your records. There is no cloud sync. Records are self-reported and unverified.', 'इस ब्राउज़र में एक ही कामगार का हिसाब है। साइट का डेटा हटाने पर रिकॉर्ड मिट सकते हैं। क्लाउड सिंक नहीं है। रिकॉर्ड कामगार ने खुद दर्ज किए हैं।')}</p>
              <div className="inline-actions"><button className="secondary" disabled={!db || manageBusy} onClick={exportRecords}><Download size={18}/>{t('Export JSON', 'JSON डाउनलोड करें')}</button>
                <button className="secondary" disabled={busy || manageBusy} onClick={switchWorkspace}><FlaskConical size={17}/>{workspaceAction}</button></div>
            </section>
            <section className="card settings-card" aria-labelledby="help-title">
              <div className="card-heading"><h2 id="help-title"><CircleHelp size={20}/>{t('Microphone help', 'माइक की मदद')}</h2></div>
              <ol className="help-steps">
                <li>{t('Open this site on localhost or HTTPS.', 'localhost या HTTPS पर खोलें।')}</li>
                <li>{t('Allow microphone access and check the selected input in your browser.', 'माइक की अनुमति दें और ब्राउज़र में सही माइक चुनें।')}</li>
                <li>{t('Tap the mic for each turn and wait for the reply before speaking again.', 'हर बार माइक दबाएं और जवाब पूरा होने दें।')}</li>
              </ol>
              <p>{t('Your browser’s speech service may use the internet and process audio remotely. This app keeps transcripts temporary and does not save audio.', 'ब्राउज़र की आवाज़ सेवा इंटरनेट इस्तेमाल कर सकती है। यह ऐप आवाज़ सेव नहीं करता और सुनी गई बात थोड़ी देर ही दिखाता है।')}</p>
            </section>
          </div>
        </>}
        <footer>{isDemo ? t('RozHisab AI · Demo ledger', 'RozHisab AI · डेमो हिसाब') : t('RozHisab AI · Personal wage records', 'RozHisab AI · आपका मज़दूरी हिसाब')}</footer>
      </div>
    </main>
  </div>
}

function Metric({ type, icon, title, caption, amount }: { type: string; icon: ReactNode; title: string; caption: string; amount: number }) {
  const formatted = rupees(amount)
  return <div className={'metric ' + type}>
    <span className="metric-icon">{icon}</span>
    <span className="metric-title">{title} <small>/ {caption}</small></span>
    <strong className={'metric-amount' + (formatted.length > 8 ? ' compact' : '')}>{formatted}</strong>
  </div>
}
