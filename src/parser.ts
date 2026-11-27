import { businessDate, employerKey, maxPaise, validDate, type Draft } from './ledger'

export function normalize(text: string) {
  return text.normalize('NFC').toLowerCase().replace(/[०-९]/g, digit => String(digit.charCodeAt(0) - 0x966))
    .replace(/[?!।;]+/g, ' ').replace(/\.(?=\s|$)/g, ' ')
    .replace(/\s+/g, ' ').trim()
}

const word = (pattern: string) => '(?<![\\p{L}\\p{M}\\p{N}])(?:' + pattern + ')(?![\\p{L}\\p{M}\\p{N}])'
const has = (text: string, pattern: string) => new RegExp(word(pattern), 'u').test(text)
const remove = (text: string, pattern: string) => text.replace(new RegExp(word(pattern), 'gu'), ' ').trim().replace(/\s+/g, ' ')
const negative = 'nahi|nahin|nhi|no|नहीं|नही'
const earnedWord = 'kamaya|kamaye|kamayi|kamai|कमा[एये]|कमाए|कमाये|कमाया|कमाई|earned'
const receivedWord = 'mila|mile|mili|diye|dia|diya|मिला|मिले|मिली|दिए|दिये|दिया|received|got|paid'
const conjunction = 'aur|और|and'
const todayWord = 'aaj|आज|today'
const datePattern = /\b\d{4}-\d{2}-\d{2}\b|\b\d{1,2}[/-]\d{1,2}[/-]\d{4}\b/g
const hindiUnits = ['शून्य|जीरो|ज़ीरो|zero|shunya', 'एक|ek|one', 'दो|do|two', 'तीन|teen|three', 'चार|chaar|char|four',
  'पाँच|पांच|paanch|panch|five', 'छह|छः|chhe|chhah|six', 'सात|saat|seven', 'आठ|aath|eight', 'नौ|nau|nine']
const units = new Map(hindiUnits.flatMap((group, value) => group.split('|').map(item => [item, value] as const)))
const scales = new Map([['hazaar', 1000], ['hazar', 1000], ['thousand', 1000], ['हजार', 1000], ['हज़ार', 1000],
  ['sau', 100], ['सौ', 100], ['hundred', 100]])
const months = ['january|jan|जनवरी', 'february|feb|फरवरी|फ़रवरी', 'march|mar|मार्च', 'april|apr|अप्रैल', 'may|मई',
  'june|jun|जून', 'july|jul|जुलाई', 'august|aug|अगस्त', 'september|sep|सितंबर|सितम्बर',
  'october|oct|अक्टूबर', 'november|nov|नवंबर|नवम्बर', 'december|dec|दिसंबर|दिसम्बर']
const namedDate = new RegExp(word('\\d{1,2} (?:' + months.join('|') + ') \\d{4}'), 'gu')
const moneyToken = '[+−-]?(?:\\d[\\d.,]*)|(?:' + [...units.keys(), ...scales.keys()].join('|') + ')'
const moneySpan = new RegExp('(?<![\\p{L}\\p{M}\\p{N}./+-])(?:₹\\s*)?(?:' + moneyToken + ')(?:\\s+(?:' + moneyToken + '))*(?![\\p{L}\\p{M}\\p{N}])', 'gu')
const riskyMoney = 'aadha|adha|half|आधा|आधे|daily|rate|रेट|दर|per day|डेढ़|ढाई|साढ़े|सवा|पौने|dedh|dhai|saadhe|sade|sawa|paune|lakh|लाख|crore|करोड़|paise|पैसे|point|दशमलव|लगभग|kareeb|around|about|approx|लग|million|billion|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|ten|das|dus|bees|tees|chalis|pachas|दस|बीस|तीस|चालीस|पचास'
const unclearMoney = (text: string) => has(text, riskyMoney) || /[+−–—-]\s*₹?\s*\d|₹\s*\(/u.test(text)

export function parseAmount(input: string): number | undefined {
  const text = normalize(input).replace(/^[₹\s]+/, '').replace(new RegExp('\\s*' + word('rupaye|rupay|rupya|rupees?|रुपये|रुपए|रुपया') + '$', 'u'), '').trim()
  const digits = /^(\d+|\d{1,3}(?:,\d{3})+|\d{1,2}(?:,\d{2})+,\d{3})(?:\.(\d{1,2}))?$/.exec(text)
  if (digits) {
    const paise = Number(digits[1].replace(/,/g, '')) * 100 + Number((digits[2] ?? '').padEnd(2, '0'))
    return Number.isSafeInteger(paise) && paise <= maxPaise ? paise : undefined
  }
  const tokens = text.split(' ')
  if (tokens.length === 1 && units.has(tokens[0])) return units.get(tokens[0])! * 100
  let total = 0
  let previousScale = Infinity
  for (let index = 0; index < tokens.length; index += 2) {
    const unit = units.get(tokens[index])
    if (!unit) return undefined
    if (index === tokens.length - 1 && index > 0) return (total + unit) * 100
    const scale = scales.get(tokens[index + 1])
    if (!scale || scale >= previousScale) return undefined
    total += unit * scale
    previousScale = scale
  }
  return total * 100
}

function amounts(text: string) {
  const beforeAmount = todayWord + '|par|per|pe|li[eé]ye?|ke|ne|mujhe|mujhko|actually|to|for|is|i|पर|पे|के|लिए|ने|मुझे|मुझको|को|' + earnedWord + '|' + receivedWord
  const afterAmount = 'rupaye|rupay|rupya|rupees?|rs|रुपये|रुपए|रुपया|रुपए|रुपिए|रूपये|aur|और|extra|more|advance|एडवांस|एडवान्स|अग्रिम|cash|नकद|' +
    todayWord + '|' + negative + '|' + earnedWord + '|' + receivedWord
  return [...text.matchAll(moneySpan)].map(match => {
    const before = text.slice(0, match.index).trimEnd()
    const after = text.slice(match.index + match[0].length).trimStart()
    const candidate = match[0].replace(/,$/, '')
    // Do not salvage the supported part of an unsupported number phrase.
    if (!/\d/u.test(candidate) && /[\p{L}\p{M}]$/u.test(before) && !new RegExp(word(beforeAmount) + '$', 'u').test(before)) return undefined
    if (/^[\p{L}\p{M}]/u.test(after) && !new RegExp('^' + word(afterAmount), 'u').test(after)) return undefined
    return parseAmount(candidate)
  })
}

export function parseDate(input: string, today: string) {
  const text = normalize(input)
  const dates = [...(text.match(datePattern) ?? []), ...(text.match(namedDate) ?? [])]
  const relative = has(text, todayWord)
  if (dates.length > 1 || (relative && dates.length)) return { issue: true }
  if (relative) return { value: today }
  if (!dates.length) return { issue: has(text, 'kal|कल|tomorrow|yesterday|परसों|parso') }
  const raw = dates[0]
  let value = raw
  if (raw.includes(' ')) {
    const [day, month, year] = raw.split(' ')
    value = year + '-' + String(months.findIndex(group => group.split('|').includes(month)) + 1).padStart(2, '0') + '-' + day.padStart(2, '0')
  } else if (!/^\d{4}-/.test(raw)) {
    const [day, month, year] = raw.split(/[/-]/)
    value = year + '-' + month.padStart(2, '0') + '-' + day.padStart(2, '0')
  }
  return validDate(value) && value <= today ? { value } : { issue: true }
}

const namePattern = /^[\p{L}\p{M}][\p{L}\p{M}'’-]*(?: [\p{L}\p{M}][\p{L}\p{M}'’-]*){0,5}$/u
export function cleanName(text: string) {
  const name = text.trim().replace(/^[,.]+|[,.]+$/g, '').trim()
  if (name.length > 70 || !namePattern.test(name) || parseAmount(name) !== undefined ||
    has(name.toLowerCase(), todayWord + '|kal|कल|' + negative + '|' + earnedWord + '|' + receivedWord + '|' + conjunction +
      '|ya|or|या|rupaye|रुपये|site|साइट|advance|एडवांस')) return undefined
  return name.replace(/(^|\s)[a-z]/g, letter => letter.toUpperCase())
}

export function employerFields(text: string) {
  const [head, tail, extra] = text.trim().split(/\s+(?:at|@|साइट)\s+/u)
  const name = cleanName(head)
  const site = tail === undefined ? undefined : cleanName(tail)
  return name && extra === undefined && (tail === undefined || site) ? { name, site } : undefined
}

export type Parsed =
  | { type: 'weekly' | 'cancel' | 'confirm' | 'repeat' | 'retry' | 'unknown' }
  | { type: 'balance'; name?: string; site?: string; unclear?: true }
  | { type: 'write'; fields: Partial<Draft> }
  | { type: 'blocked'; reason: 'outgoing' | 'future' | 'multiple employers' }

export function parse(input: string, today = businessDate()): Parsed {
  const text = normalize(input)
  if (/^(haan|han|हाँ|हां|yes|confirm|save|sahi hai|सही है|सेव करो)$/u.test(text)) return { type: 'confirm' }
  if (new RegExp('^(?:' + negative + '|cancel|cancel karo|रद्द|रद्द करो|रहने दो|rehne do)$', 'u').test(text)) return { type: 'cancel' }
  if (/^(repeat|phir se bolo|dobara bolo|फिर से बोलो|दोबारा बोलो)$/u.test(text)) return { type: 'repeat' }
  if (/^(retry|फिर कोशिश करो|phir koshish karo)$/u.test(text)) return { type: 'retry' }
  if (has(text, 'is (?:hafte|haftay)|इस (?:हफ्ते|हफ़्ते|सप्ताह)|this week') && has(text, 'hisab|hisaab|हिसाब|balance|earnings|report')) return { type: 'weekly' }
  const balance = new RegExp('^(.+?) ' + word('ke|का|के|की') + ' ' + word('kitne|कितने|kitna|कितना') + '.*' + word('baaki|baki|बाकी|बकाया'), 'u').exec(text)
  if (balance) return employerFields(balance[1]) ? { type: 'balance', ...employerFields(balance[1]) } : { type: 'balance', unclear: true }
  const englishBalance = /^balance(?: for (.+))?$/u.exec(text)
  if (englishBalance?.[1]) return employerFields(englishBalance[1]) ? { type: 'balance', ...employerFields(englishBalance[1]) } : { type: 'balance', unclear: true }
  if (englishBalance || /^(?:kitne paise baaki hain|कितने पैसे बाकी हैं)$/u.test(text)) return { type: 'balance' }
  if (outgoing(text)) return { type: 'blocked', reason: 'outgoing' }
  if (has(text, 'dega|denge|degi|देगा|देंगे|देगी|will pay|will give|milenge|मिलेंगे|मिलेगा|mile ga|promised')) return { type: 'blocked', reason: 'future' }
  const work = has(text, earnedWord + '|kaam|काम')
  const payment = has(text, receivedWord + '|advance|एडवांस|एडवान्स|अग्रिम')
  if (!work && !payment) return { type: 'unknown' }
  const date = parseDate(text, today)
  const withoutDates = text.replace(datePattern, ' ').replace(namedDate, ' ')
  const advance = has(text, 'advance|एडवांस|एडवान्स|अग्रिम')
  const fields: Partial<Draft> = { kind: work ? 'work' : 'payment', date: date.value, advance }
  const separator = work && payment
    ? [...withoutDates.matchAll(new RegExp(word(conjunction) + '|,\\s+', 'gu'))].find(match => {
      const before = withoutDates.slice(0, match.index)
      const after = withoutDates.slice(match.index + match[0].length)
      return (has(before, earnedWord) && has(after, receivedWord)) || (has(before, receivedWord) && has(after, earnedWord))
    }) : undefined
  const clauses = separator ? [withoutDates.slice(0, separator.index), withoutDates.slice(separator.index + separator[0].length)] : [withoutDates]
  const employerMarker = new RegExp('^(.+?) ' + word('ke|ki|ka|के|की|का|ne|ने') + ' ', 'u')
  const contractors = clauses.flatMap(clause => {
    const match = employerMarker.exec(remove(clause, todayWord + '|kal|कल|tomorrow|yesterday'))
    const employer = match && employerFields(match[1])
    return employer ? [employer] : []
  })
  if (new Set(contractors.map(employer => employerKey(employer.name + ' · ' + (employer.site ?? '')))).size > 1)
    return { type: 'blocked', reason: 'multiple employers' }
  if (contractors.length) Object.assign(fields, contractors[0])
  for (const clause of clauses) {
    const isWork = has(clause, earnedWord + '|kaam|काम')
    const isPayment = has(clause, receivedWord + '|advance|एडवांस|एडवान्स|अग्रिम')
    if (!isWork && !isPayment) continue
    const values = amounts(clause)
    const negated = has(clause, negative)
    const field = isWork ? 'earned' : 'received'
    if ((isWork && (isPayment || !has(clause, earnedWord))) || unclearMoney(clause) || values.length !== 1 || values[0] === undefined || negated ||
      (values[0] === 0 && (isWork || !work))) {
      fields.unresolved = field
      if (isWork && isPayment) fields.received = undefined
    } else if (fields[field] !== undefined) {
      fields[field] = undefined
      fields.unresolved = field
    } else {
      fields[field] = values[0]
    }
  }
  return { type: 'write', fields }
}

function outgoing(text: string) {
  return has(text, 'maine|मैंने|i paid|sent to|bheje|भेजे') ||
    (has(text, 'ko|को|to') && has(text, 'diye|dia|diya|दिए|दिये|दिया|paid') && !has(text, 'mujhko|mujhe|मुझको|मुझे|to me'))
}

export function correction(input: string, draft: Draft, today: string, target?: 'date' | 'earned' | 'received') {
  const text = normalize(input)
  if (outgoing(text) || has(text, 'dega|denge|degi|देगा|देंगे|देगी|will pay|will give|milenge|मिलेंगे|मिलेगा|promised')) return
  const date = parseDate(text, today)
  if (date.issue) return
  const withoutDates = text.replace(datePattern, ' ').replace(namedDate, ' ').trim()
  const hasWork = has(withoutDates, earnedWord)
  const hasPayment = has(withoutDates, receivedWord)
  if (hasWork && hasPayment) return
  const values = amounts(withoutDates)
  const negation = new RegExp(word(negative), 'u').exec(withoutDates)
  const oldValues = negation ? amounts(withoutDates.slice(0, negation.index)) : []
  const newValues = negation ? amounts(withoutDates.slice(negation.index + negation[0].length)) : values
  const explicitZero = target === 'received' && !values.length && /^(nahi mile|nahin mile|नहीं मिले|kuch nahi mila|कुछ नहीं मिला|nothing received)$/u.test(text)
  if (unclearMoney(withoutDates) && !explicitZero) return
  const oldEarned = oldValues.length === 1 && oldValues[0] === draft.earned && draft.earned !== undefined
  const oldReceived = oldValues.length === 1 && oldValues[0] === draft.received && draft.received !== undefined
  const field = hasWork ? 'earned' : hasPayment ? 'received' : target === 'earned' || target === 'received' ? target :
    draft.edit ? (draft.edit.kind === 'work' ? 'earned' : 'received') :
    oldEarned !== oldReceived ? (oldEarned ? 'earned' : 'received') :
    draft.kind === 'payment' ? 'received' : undefined
  if (draft.edit && field && field !== (draft.edit.kind === 'work' ? 'earned' : 'received')) return
  if (draft.kind === 'payment' && field === 'earned') return
  const value = explicitZero ? 0 : newValues[0]
  if (field && (explicitZero || (newValues.length === 1 && (!negation || (oldValues.length === 1 && oldValues[0] === draft[field])))) &&
    value !== undefined && (value > 0 || (field === 'received' && draft.kind === 'work'))) {
    return { [field]: value, ...(date.value ? { date: date.value } : {}) } as Partial<Draft>
  }
  if (date.value && !values.length) return { date: date.value }
}
