export type Workspace = 'real' | 'demo'
export type Employer = { id: string; name: string; site?: string; createdAt: string }
export type Entry = {
  id: string; employerId: string; date: string; kind: 'work' | 'payment'
  paise: number; advance: boolean; commandId: string; createdAt: string; updatedAt: string
}
export type Correction = { id: string; targetId: string; before: Entry; after: Entry; reason: string; at: string }
export type Command = { id: string; entryIds: string[] }
export type Ledger = { employers: Employer[]; entries: Entry[]; corrections: Correction[]; commands: Command[] }
export type Draft = {
  id: string; name?: string; site?: string; employerId?: string; date?: string
  kind?: 'work' | 'payment'; earned?: number; received?: number; advance?: boolean
  edit?: Entry; problem?: string; unresolved?: 'earned' | 'received'
}
export const emptyLedger: Ledger = { employers: [], entries: [], corrections: [], commands: [] }
export const maxPaise = 999_999_999
export const rupees = (paise: number) => new Intl.NumberFormat('en-IN', {
  style: 'currency', currency: 'INR', minimumFractionDigits: paise % 100 ? 2 : 0,
}).format(paise / 100)

const kolkataCalendar = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit',
})
export function businessDate(now = new Date()) {
  const fields = new Map(kolkataCalendar.formatToParts(now).map(part => [part.type, part.value]))
  return [fields.get('year'), fields.get('month'), fields.get('day')].join('-')
}

export const dateLabel = (date: string, locale = 'en-IN') =>
  new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(date + 'T00:00:00Z'))

export function weekRange(date: string) {
  const monday = new Date(date + 'T00:00:00Z')
  monday.setUTCDate(monday.getUTCDate() - (monday.getUTCDay() + 6) % 7)
  const sunday = new Date(monday)
  sunday.setUTCDate(sunday.getUTCDate() + 6)
  return [monday.toISOString().slice(0, 10), sunday.toISOString().slice(0, 10)]
}

export const employerKey = (text: string) => text.trim().normalize('NFC').toLowerCase().replace(/\s+/g, ' ')
export const matchingEmployers = (ledger: Pick<Ledger, 'employers'>, name: string, site?: string) => ledger.employers.filter(
  employer => site ? employerKey(employer.name) === employerKey(name) && !!employer.site && employerKey(employer.site) === employerKey(site)
    : [employer.name, employer.site, [employer.name, employer.site].filter(Boolean).join(' ')]
    .some(value => value && employerKey(value) === employerKey(name)),
)

export function totals(entries: Entry[]) {
  const balances = new Map<string, number>()
  let earned = 0
  let received = 0
  for (const entry of entries) {
    if (entry.kind === 'work') earned += entry.paise
    else received += entry.paise
    balances.set(entry.employerId, (balances.get(entry.employerId) ?? 0) + (entry.kind === 'work' ? entry.paise : -entry.paise))
  }
  let pending = 0
  let excess = 0
  for (const balance of balances.values()) {
    pending += Math.max(balance, 0)
    excess += Math.max(-balance, 0)
  }
  return { earned, received, pending, excess, balances }
}

export function weekly(entries: Entry[], date: string) {
  const [start, end] = weekRange(date)
  const { earned, received } = totals(entries.filter(entry => entry.date >= start && entry.date <= end))
  return { earned, received, pending: totals(entries).pending, start, end }
}

export function validDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(value + 'T00:00:00Z')
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
}

const validMoney = (amount: number | undefined, min: number) =>
  amount !== undefined && Number.isSafeInteger(amount) && amount >= min && amount <= maxPaise

export function complete(draft: Draft, today: string) {
  return !draft.problem && !draft.unresolved && !!draft.name && !!draft.date && validDate(draft.date) && draft.date <= today
    && (draft.kind === 'work' ? validMoney(draft.earned, 1) && validMoney(draft.received, 0) :
      draft.kind === 'payment' && validMoney(draft.received, 1))
}
