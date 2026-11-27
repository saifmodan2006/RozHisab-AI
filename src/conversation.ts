import { businessDate, complete, dateLabel, matchingEmployers, rupees, totals, weekly, type Draft, type Employer, type Entry, type Ledger } from './ledger'
import { correction, employerFields, normalize, parse, parseDate } from './parser'

export type Message = { en: string; hi: string }
export const say = (en: string, hi: string): Message => ({ en, hi })
export type Phase = 'idle' | 'listening' | 'interpreting' | 'clarifying' | 'awaiting confirmation' | 'saving' | 'speaking' | 'recoverable error'
type Field = 'employer' | 'date' | 'earned' | 'received' | 'correction'
export type Turn = {
  phase: Phase; draft?: Draft; prompt?: Field; message?: Message; failedSave?: boolean
  query?: true; choices?: Employer[]; answer?: true
}
export const idle: Turn = { phase: 'idle' }
const prompts: Record<Field, Message> = {
  employer: say('Who was the contractor? Say the name.', 'ठेकेदार का नाम बोलिए।'),
  date: say('What was the date? Say “today” or give the full date, including the year.', 'किस तारीख की एंट्री है? आज बोलें या पूरी तारीख साल के साथ बताएं।'),
  earned: say('How much did you earn in rupees? Say the exact amount.', 'कितने रुपये कमाए? सही रकम बताइए।'),
  received: say('How much did you receive in rupees? Say zero if you received nothing for this work.', 'कितने रुपये मिले? इस काम के लिए कुछ नहीं मिला तो शून्य बोलें।'),
  correction: say('What should change? Say the field and new amount, or give a full date.', 'क्या बदलना है? कमाई या भुगतान और नई रकम बताएं, या पूरी तारीख बोलें।'),
}
export const employerLabel = (employer: Employer) => [employer.name, employer.site].filter(Boolean).join(' · ')
const delta = (draft: Draft) => (draft.earned ?? 0) - (draft.received ?? 0)
const balanceText = (amount: number) => amount === 0 ? say('Settled. ₹0 pending.', 'हिसाब बराबर है। कुछ बाकी नहीं है।') :
  amount < 0 ? say(rupees(-amount) + ' received in advance or excess.', rupees(-amount) + ' अग्रिम या ज़्यादा मिले हैं।') :
    say(rupees(amount) + ' pending.', rupees(amount) + ' बाकी हैं।')

export function review(draft: Draft, ledger: Ledger, today = businessDate()): Turn {
  if (draft.problem) return { phase: 'clarifying', draft, prompt: 'correction', message: prompts.correction }
  const matches = draft.name && !draft.employerId ? matchingEmployers(ledger, draft.name, draft.site) : []
  if (matches.length > 1) return {
    phase: 'clarifying', draft, choices: matches, prompt: 'employer', message: choiceMessage(matches),
  }
  if (matches.length === 1) draft = { ...draft, name: employerLabel(matches[0]), employerId: matches[0].id }
  const field = !draft.name ? 'employer' : !draft.date ? 'date' : draft.unresolved ??
    (draft.kind === 'work' && draft.earned === undefined ? 'earned' : draft.received === undefined ? 'received' : undefined)
  if (field) {
    const message = field === 'received' && draft.kind === 'payment'
      ? say('How many rupees did you actually receive?', 'असल में कितने रुपये मिले?') : prompts[field]
    return { phase: 'clarifying', draft, prompt: field, message }
  }
  if (!complete(draft, today)) return { phase: 'clarifying', draft, prompt: 'correction', message: prompts.correction }
  const displayName = draft.employerId ? draft.name : [draft.name, draft.site].filter(Boolean).join(' · ')
  const employerBalance = draft.employerId ? totals(ledger.entries).balances.get(draft.employerId) ?? 0 : 0
  const change = delta(draft)
  const projected = balanceText(employerBalance + change)
  const amount = draft.kind === 'work' ? draft.earned! : draft.received!
  const prior = draft.edit ? amountAndDate(draft.edit.paise, draft.edit.date, draft.edit.advance) : undefined
  const next = amountAndDate(amount, draft.date!, !!draft.advance)
  const advance = draft.advance ? say(' This receipt is recorded once as an advance.', ' यह रकम अग्रिम भुगतान के रूप में एक बार दर्ज होगी।') : say('', '')
  const changeText = change > 0 ? say(rupees(change) + ' added to the balance.', 'बाकी में ' + rupees(change) + ' जुड़ेंगे।') :
    change < 0 ? say(rupees(-change) + ' taken off the balance.', 'बाकी में से ' + rupees(-change) + ' घटेंगे।') :
      say('No change to the balance.', 'बाकी रकम वही रहेगी।')
  let message: Message
  if (prior) message = say(
    draft.name + '. Previous ' + prior.en + '. New ' + next.en + '.' + advance.en + ' Save this correction?',
    draft.name + '। पहले ' + prior.hi + '। अब ' + next.hi + '।' + advance.hi + ' यह सुधार सेव करें?',
  )
  else message = say(
    displayName + ', ' + dateLabel(draft.date!) + '. ' +
      (draft.kind === 'work' ? 'Earned ' + rupees(amount) + '. ' : '') + 'Received ' + rupees(draft.received!) + '.' +
      advance.en + ' ' + changeText.en + ' After saving, ' + projected.en + ' Say yes to save.',
    displayName + '। ' + dateLabel(draft.date!, 'hi-IN') + '। ' +
      (draft.kind === 'work' ? rupees(amount) + ' कमाए। ' : '') + rupees(draft.received!) + ' मिले।' +
      advance.hi + ' ' + changeText.hi + ' सेव करने के बाद, ' + projected.hi + ' सेव करने के लिए हाँ बोलें।',
  )
  return { phase: 'awaiting confirmation', draft, message }
}

function amountAndDate(paise: number, date: string, advance: boolean) {
  return say(rupees(paise) + ' on ' + dateLabel(date) + (advance ? ', advance' : ''),
    dateLabel(date, 'hi-IN') + ' को ' + rupees(paise) + (advance ? ' अग्रिम' : ''))
}

function choiceMessage(choices: Employer[]) {
  const list = choices.map((employer, index) => (index + 1) + '. ' + employerLabel(employer)).join(' · ')
  return say('Which employer? Say the option number. ' + list, 'कौन सा ठेकेदार? विकल्प का नंबर बोलें। ' + list)
}

function balance(ledger: Ledger, employer?: Employer): Turn {
  const sum = totals(ledger.entries)
  const status = balanceText(employer ? sum.balances.get(employer.id) ?? 0 : sum.pending)
  return { phase: 'idle', answer: true, message: employer
    ? say(employerLabel(employer) + ' · ' + status.en, employerLabel(employer) + '। ' + status.hi)
    : say('Total pending ' + rupees(sum.pending) + ' · Advance/excess ' + rupees(sum.excess),
      'कुल बाकी ' + rupees(sum.pending) + '। कुल अग्रिम या ज़्यादा मिले ' + rupees(sum.excess) + '।') }
}

export function selectEmployer(turn: Turn, employer: Employer, ledger: Ledger, today: string): Turn {
  if (turn.query) return balance(ledger, employer)
  if (turn.draft) return review({ ...turn.draft, employerId: employer.id, name: employerLabel(employer) }, ledger, today)
  return turn
}

export function startEdit(entry: Entry, employer: Employer): Turn {
  const draft: Draft = { id: crypto.randomUUID(), edit: entry, name: employerLabel(employer), employerId: employer.id, kind: entry.kind,
    earned: entry.kind === 'work' ? entry.paise : undefined, received: entry.kind === 'payment' ? entry.paise : 0,
    date: entry.date, advance: entry.advance }
  const old = amountAndDate(entry.paise, entry.date, entry.advance)
  return { phase: 'clarifying', draft, prompt: 'correction', message: say(
    'Current entry for ' + draft.name + ' · ' + old.en + '. ' + prompts.correction.en,
    draft.name + ' की अभी की एंट्री। ' + old.hi + '। ' + prompts.correction.hi,
  ) }
}

export function interpret(input: string, turn: Turn, ledger: Ledger, today = businessDate()): Turn {
  const text = normalize(input)
  const parsed = parse(text, today)
  if (parsed.type === 'repeat') return turn
  if (parsed.type === 'cancel') return { phase: 'idle', message: say('Draft cancelled.', 'ड्राफ्ट रद्द किया।') }
  if (parsed.type === 'confirm' || parsed.type === 'retry') {
    if (turn.draft && complete(turn.draft, today) && ((parsed.type === 'confirm' && turn.phase === 'awaiting confirmation') ||
      (parsed.type === 'retry' && turn.failedSave))) return { phase: 'saving', draft: turn.draft, message: say('Saving…', 'सेव हो रहा है…') }
    return { ...turn, message: turn.draft ? turn.message : say('Start by telling me about a wage or payment.', 'पहले कमाई या भुगतान बताइए।') }
  }
  if (parsed.type === 'blocked') return { ...turn, ...(turn.phase === 'awaiting confirmation' ? {
    phase: 'clarifying' as const, prompt: 'correction' as const,
  } : {}), message: parsed.reason === 'future'
    ? say('Record the payment after you receive it. Say what you actually received.', 'भुगतान मिलने पर दर्ज करें। असल में कितने मिले, बताइए।')
    : parsed.reason === 'multiple employers'
      ? say('Record one employer at a time. Say the entry for one contractor.', 'एक बार में एक ठेकेदार का हिसाब बताइए।')
    : say('This ledger records wages and payments you received. Say who paid you and how much.', 'यह हिसाब कमाई और मिले भुगतान का है। किसने कितना दिया, बताएं।') }
  if (turn.choices) {
    const option = /^(?:option |विकल्प )?(\d+)$/u.exec(text)
    const numberWord = ['ek|one|एक', 'do|two|दो', 'teen|three|तीन', 'chaar|char|four|चार'].findIndex(group => group.split('|').includes(text)) + 1
    const index = option ? Number(option[1]) : numberWord
    const candidate = turn.choices[index - 1]
    if (candidate) return selectEmployer(turn, candidate, ledger, today)
    const matches = matchingEmployers(ledger, text).filter(employer => turn.choices!.some(choice => choice.id === employer.id))
    return matches.length === 1 ? selectEmployer(turn, matches[0], ledger, today) : turn
  }
  if (turn.draft) {
    const draft = turn.draft
    if (turn.prompt === 'employer') {
      const employer = employerFields(text)
      return employer ? review({ ...draft, ...employer }, ledger, today) : turn
    }
    if (turn.prompt === 'date') {
      const { value } = parseDate(text, today)
      return value ? review({ ...draft, date: value }, ledger, today) : turn
    }
    const update = correction(input, draft, today, turn.prompt === 'correction' ? undefined : turn.prompt)
    if (update && Object.entries(update).some(([key, value]) => draft[key as keyof Draft] !== value)) {
      const unresolved = draft.unresolved && update[draft.unresolved] === undefined ? draft.unresolved : undefined
      return review({ ...draft, ...update, unresolved, problem: undefined }, ledger, today)
    }
    // A repeated clarification value may still resolve a conflicted field.
    if (update && draft.unresolved && update[draft.unresolved] !== undefined)
      return review({ ...draft, ...update, unresolved: undefined }, ledger, today)
    return { ...turn, ...(turn.phase === 'awaiting confirmation' ? { phase: 'clarifying' as const, prompt: 'correction' as const } : {}),
      message: turn.prompt && turn.prompt !== 'correction' ? turn.message :
      say('Say the field and a new amount, or a full date. You can also say “repeat” or “cancel”.',
        'कौन सी रकम बदलनी है और नई रकम बताइए, या पूरी तारीख बोलें। दोबारा बोलो या रद्द भी कह सकते हैं।') }
  }
  if (parsed.type === 'weekly') {
    const week = weekly(ledger.entries, today)
    return { phase: 'idle', answer: true, message: say(
      dateLabel(week.start) + ' – ' + dateLabel(week.end) + ' · Earned this week ' + rupees(week.earned) +
      ' · Received this week ' + rupees(week.received) + ' · Current pending ' + rupees(week.pending),
      dateLabel(week.start, 'hi-IN') + ' से ' + dateLabel(week.end, 'hi-IN') + '। इस हफ्ते की कमाई ' + rupees(week.earned) +
      '। इस हफ्ते मिले ' + rupees(week.received) + '। अभी कुल बाकी ' + rupees(week.pending) + '।',
    ) }
  }
  if (parsed.type === 'balance' || turn.query) {
    const employer = parsed.type === 'balance' ? parsed : employerFields(text)
    if (parsed.type === 'balance' && !parsed.name && !parsed.unclear) return balance(ledger)
    const { name, site } = employer ?? {}
    if (!name) return { phase: 'clarifying', query: true, message: prompts.employer }
    const matches = matchingEmployers(ledger, name, site)
    if (matches.length === 1) return balance(ledger, matches[0])
    if (matches.length > 1) return { phase: 'clarifying', query: true, choices: matches, message: choiceMessage(matches) }
    return { phase: 'clarifying', query: true, message: say(
      'No saved employer matches “' + [name, site].filter(Boolean).join(' · ') + '”. Say a name from your ledger or say cancel.',
      '“' + name + '” नाम से कोई हिसाब नहीं मिला। हिसाब में दर्ज नाम बोलें या रद्द कहें।',
    ) }
  }
  if (parsed.type === 'write') return review({ id: crypto.randomUUID(), ...parsed.fields }, ledger, today)
  return { phase: 'recoverable error', message: say('Try “Aaj Ramesh ke site par 800 rupaye kamaye” or “Is hafte ka hisab batao”.',
    'ऐसे बोलें। आज रमेश की साइट पर 800 रुपये कमाए। या बोलें, इस हफ्ते का हिसाब बताओ।') }
}
