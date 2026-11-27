import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { idle, interpret, startEdit } from '../../src/conversation'
import { businessDate, emptyLedger, totals, weekRange, weekly, type Draft, type Entry } from '../../src/ledger'
import { correction, parse, parseAmount, parseDate } from '../../src/parser'
import { commitDraft, openLedger, readLedger, resetDemo } from '../../src/storage'

const today = '2026-11-27'
const now = new Date('2026-11-27T12:00:00Z')
const fixture = (fields: Partial<Draft> = {}): Draft => ({
  id: crypto.randomUUID(), name: 'Ramesh', date: today, kind: 'work', earned: 80000, received: 30000, ...fields,
})
const process = (text: string, turn = idle) => interpret(text, turn, emptyLedger, today)
const combined = 'Aaj Ramesh ke site par 800 rupaye kamaye aur 300 rupaye mile.'

describe('rupee grammar', () => {
  it.each([
    ['800', 80000], ['८००', 80000], ['aath sau', 80000], ['आठ सौ', 80000],
    ['teen sau', 30000], ['तीन सौ', 30000], ['three hundred', 30000],
    ['do hazaar teen sau', 230000], ['दो हजार तीन सौ', 230000], ['दो हज़ार तीन सौ', 230000],
    ['₹1,23,456.78', 12345678], ['₹०.०१', 1], ['0', 0], ['zero', 0], ['शून्य', 0],
    ['₹3.5', 350], ['five thousand six hundred seven', 560700],
  ])('parses %s exactly', (input, expected) => expect(parseAmount(input)).toBe(expected))
  it.each(['-300', '−300', '+300', '(300)', '1.005', '1,2,34', 'Infinity', '1e3', '1 crore', '1.2.3', 'twenty', 'sade teen sau', '10000000'])
  ('rejects %s', input => expect(parseAmount(input)).toBeUndefined())
})

describe('intent and conversation', () => {
  it.each(['aaj', 'आज', 'today', '2026-11-27', '27/11/2026', '२७ नवंबर २०२६', '27 November 2026'])
  ('parses date %s in IST', input => expect(parseDate(input, today)).toEqual({ value: today }))
  it.each(['haan', 'हाँ', 'yes'])('requires a complete awaiting draft before %s', input => {
    expect(process(input).phase).toBe('idle')
    expect(process(input, process(combined)).phase).toBe('saving')
    expect(process(input, process('Aaj 800 rupaye kamaye')).phase).toBe('clarifying')
  })
  it.each(['nahi', 'नहीं', 'cancel'])('discards a draft on %s', input => expect(process(input, process(combined)).draft).toBeUndefined())
  it.each([
    combined, 'आज रमेश की साइट पर ८०० रुपये कमाए और ३०० रुपये मिले।',
    'today Ramesh ke site par aath sau kamaye and three hundred received',
    'Today, Ramesh ke site par 800 earned and 300 received',
  ])('reads back both amounts for %s', input => {
    const review = process(input)
    expect(review.phase).toBe('awaiting confirmation')
    expect(review.draft).toMatchObject({ date: today, earned: 80000, received: 30000 })
    expect(review.message?.en).toContain('₹500 pending')
  })
  it('asks for employer, then actual payment and accepts explicit zero', () => {
    const first = process('Aaj 800 rupaye kamaye')
    expect(first.prompt).toBe('employer')
    const second = process('Sita', first)
    expect(second.prompt).toBe('received')
    const third = process('zero', second)
    expect(third.draft).toMatchObject({ name: 'Sita', received: 0 })
    expect(third.phase).toBe('awaiting confirmation')
  })
  it('retains the ₹300 payment after correcting ₹700 to ₹800', () => {
    const draft = process(combined.replace('800', '700'))
    const fix = process('700 nahi, 800 rupaye kamaye.', draft)
    expect(fix.phase).toBe('awaiting confirmation')
    expect(fix.draft).toMatchObject({ id: draft.draft!.id, earned: 80000, received: 30000 })
    expect(fix.message?.en).toContain('₹800')
    expect(fix.message?.en).not.toContain('₹700')
    expect(process('yes', fix).draft?.earned).toBe(80000)
  })
  it('accepts a correction without a field when its old amount identifies one field', () => {
    const draft = fixture({ earned: 70000 })
    expect(correction('700 nahi, 800', draft, today)).toMatchObject({ earned: 80000 })
    expect(correction('300 nahi, 800', { ...draft, earned: 30000 }, today)).toBeUndefined()
  })
  it('invalidates confirmation after an unclear change', () => {
    const unclear = process('sade teen sau kamaye', process(combined))
    expect(unclear.phase).toBe('clarifying')
    expect(process('हाँ', unclear).phase).toBe('clarifying')
  })
  it.each(['₹300 nahi mile', 'Kal ₹300 dega', 'Maine Ramesh ko ₹300 diye', 'Aaj Ramesh ko ₹300 diye', '₹800 daily rate, aadha din kaam',
    'Aaj Ramesh ne -₹300 diye', 'Aaj Ramesh ne ₹ − 300 diye', 'Aaj Ramesh ne ₹(300) diye',
    'Aaj Ramesh ne saadhe teen sau diye', 'Aaj Ramesh ne twenty three hundred diye', 'Aaj Ramesh ne ek hazaar chaurasi rupaye diye',
    'Aaj Ramesh ne 800, 300 rupaye diye', 'Aaj Ramesh ne –₹300 diye',
    'Aaj Ramesh aur Sita ke site par 800 kamaye', 'Aaj Ramesh ke site par 800 kamaye aur Sita ne 300 diye'])
  ('does not produce a confirmed draft for %s', input => {
    const turn = process(input)
    expect(turn.phase).not.toBe('awaiting confirmation')
    expect(process('yes', turn).phase).not.toBe('saving')
    expect(turn.draft?.received).toBeUndefined()
  })
  it('asks for a specific date when calendar language is ambiguous', () => {
    const turn = process('Kal Ramesh ne 200 diye')
    expect(turn.prompt).toBe('date')
    expect(process('28/11/2026', turn).prompt).toBe('date')
    expect(process('26/11/2026', turn).draft?.date).toBe('2026-11-26')
    expect(parseDate('2026-02-30', today)).toEqual({ issue: true })
  })
  it('recognizes the additional payment and advance phrases', () => {
    expect(process('Ramesh ne aaj 200 rupaye aur diye.').draft).toMatchObject({ name: 'Ramesh', date: today, kind: 'payment', received: 20000 })
    expect(process('Sita ne aaj 125 rupaye advance diye.').message?.en).toContain('once as an advance')
  })
  it.each(['Is hafte ka hisab batao', 'इस हफ्ते का हिसाब बताओ', 'this week report'])
  ('recognizes %s', text => expect(parse(text).type).toBe('weekly'))
  it('uses exact employer matches and asks rather than merging similar names', () => {
    const employers = [
      { id: 'n', name: 'Ramesh', site: 'Noida', createdAt: '' },
      { id: 'g', name: 'Ramesh', site: 'Gurgaon', createdAt: '' },
      { id: 'r', name: 'Rames', createdAt: '' },
    ]
    const ledger = { ...emptyLedger, employers }
    const unresolved = interpret(combined, idle, ledger, today)
    expect(unresolved.choices?.map(employer => employer.id)).toEqual(['n', 'g'])
    expect(interpret('दो', unresolved, ledger, today).draft?.employerId).toBe('g')
    const answer = interpret('balance for Ramesh at Noida', idle, ledger, today)
    expect(answer.message?.en).toContain('Noida')
    expect(interpret('balance for Ram', idle, ledger, today).query).toBe(true)
  })
})

describe('Kolkata dates and weekly figures', () => {
  it('rolls the date at 18:30 UTC', () => {
    expect(businessDate(new Date('2026-11-29T18:29:59Z'))).toBe('2026-11-29')
    expect(businessDate(new Date('2026-11-29T18:30:00Z'))).toBe('2026-11-30')
    expect(weekRange('2026-11-29')).toEqual(['2026-11-23', '2026-11-29'])
    expect(weekRange('2026-11-30')).toEqual(['2026-11-30', '2026-12-06'])
    expect(weekRange('2027-01-01')).toEqual(['2026-12-28', '2027-01-03'])
  })
  it('reports a receipt this week that settles earlier work in separate figures', () => {
    const make = (kind: Entry['kind'], date: string, paise: number): Entry => ({
      id: kind, kind, date, paise, employerId: 'r', advance: false, commandId: kind, createdAt: '', updatedAt: '',
    })
    const entries = [make('work', '2026-11-22', 91000), make('payment', '2026-11-23', 27500)]
    expect(weekly(entries, today)).toMatchObject({ earned: 0, received: 27500, pending: 63500 })
    const answer = interpret('Is hafte ka hisab batao', idle, { ...emptyLedger, entries }, today)
    expect(answer.message?.en).toContain('Earned this week ₹0 · Received this week ₹275 · Current pending ₹635')
  })
})

describe('IndexedDB ledger (fake-indexeddb)', () => {
  let db: IDBDatabase
  beforeEach(async () => { db = await openLedger('demo'); await resetDemo(db) })
  afterEach(() => db.close())

  it('commits both parts together and handles replay and independent identical ₹200 payments', async () => {
    const draft = fixture()
    const [first, replay] = await Promise.all([commitDraft(db, draft, now), commitDraft(db, draft, now)])
    expect(first).toEqual(replay)
    expect(totals((await readLedger(db)).entries)).toMatchObject({ earned: 80000, received: 30000, pending: 50000 })
    const payment = fixture({ kind: 'payment', received: 20000 })
    await commitDraft(db, payment, now)
    await commitDraft(db, payment, now)
    expect(totals((await readLedger(db)).entries).pending).toBe(30000)
    await commitDraft(db, { ...payment, id: crypto.randomUUID() }, now)
    expect(totals((await readLedger(db)).entries).pending).toBe(10000)
    expect((await readLedger(db)).entries).toHaveLength(4)
  })
  it('rolls back employer, work and command when the payment write fails', async () => {
    const draft = fixture()
    const duplicate: Entry = {
      id: draft.id + '-payment', employerId: 'fixture', date: today, kind: 'payment', paise: 1,
      advance: false, commandId: 'fixture', createdAt: '', updatedAt: '',
    }
    db.transaction('entries', 'readwrite').objectStore('entries').add(duplicate)
    await expect(commitDraft(db, draft, now)).rejects.toThrow()
    expect(await readLedger(db)).toEqual({ ...emptyLedger, entries: [duplicate] })
  })
  it('keeps separate pending wages and advance/excess for two employers', async () => {
    await commitDraft(db, fixture({ name: 'Asha', earned: 62550, received: 5040 }), now)
    await commitDraft(db, fixture({ name: 'Meena', kind: 'payment', received: 78000, advance: true }), now)
    const ledger = await readLedger(db)
    const sum = totals(ledger.entries)
    expect(sum).toMatchObject({ earned: 62550, received: 83040, pending: 57510, excess: 78000 })
    expect(sum.balances.size).toBe(2)
    expect(interpret('Meena ke kitne paise baaki hain', idle, ledger, today).message?.en).toContain('₹780 received in advance')
  })
  it('persists identical contractor names at separate sites as distinct employers', async () => {
    const first = process('Aaj Ramesh at Noida ke site par 950 kamaye aur 200 mile')
    expect(first.draft).toMatchObject({ name: 'Ramesh', site: 'Noida' })
    await commitDraft(db, first.draft!, now)
    await commitDraft(db, fixture({ site: 'Gurgaon', earned: 40000 }), now)
    const ledger = await readLedger(db)
    const query = interpret('Ramesh ke kitne paise baaki hain', idle, ledger, today)
    expect(query.choices).toHaveLength(2)
    expect(interpret('Noida', query, ledger, today).message?.en).toContain('₹750 pending')
    expect(interpret('Gurgaon', query, ledger, today).message?.en).toContain('₹100 pending')
  })
  it('reopens corrected records and rejects a competing stale edit', async () => {
    await commitDraft(db, fixture(), now)
    const ledger = await readLedger(db)
    const work = ledger.entries.find(entry => entry.kind === 'work')!
    const selected = startEdit(work, ledger.employers[0])
    const review = interpret('925 rupaye kamaye', selected, ledger, today)
    expect(review.message?.en).toContain('Previous ₹800')
    expect(review.message?.en).toContain('New ₹925')
    await commitDraft(db, review.draft!, now)
    await expect(commitDraft(db, { ...review.draft!, id: crypto.randomUUID(), earned: 94000 }, now)).rejects.toThrow('Entry changed')
    const reopened = await openLedger('demo')
    const saved = await readLedger(reopened)
    reopened.close()
    expect(totals(saved.entries).pending).toBe(62500)
    expect(saved.entries).toHaveLength(2)
    expect(saved.corrections).toHaveLength(1)
    expect(saved.corrections[0]).toMatchObject({ before: { paise: 80000 }, after: { paise: 92500 } })
  })
})
