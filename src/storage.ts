import { businessDate, complete, matchingEmployers, type Command, type Correction, type Draft, type Employer, type Entry, type Ledger, type Workspace } from './ledger'

const stores = ['employers', 'entries', 'corrections', 'commands'] as const
const request = <T>(operation: IDBRequest<T>) => new Promise<T>((resolve, reject) => {
  operation.onsuccess = () => resolve(operation.result)
  operation.onerror = () => reject(operation.error)
})

const finished = (transaction: IDBTransaction) => new Promise<void>((resolve, reject) => {
  transaction.oncomplete = () => resolve()
  transaction.onabort = () => reject(transaction.error ?? new Error('Transaction aborted'))
})

export async function openLedger(workspace: Workspace) {
  const operation = indexedDB.open('rozhisab-' + workspace, 1)
  operation.onupgradeneeded = () => {
    const db = operation.result
    db.createObjectStore('employers', { keyPath: 'id' })
    const entries = db.createObjectStore('entries', { keyPath: 'id' })
    entries.createIndex('employerId', 'employerId')
    entries.createIndex('date', 'date')
    db.createObjectStore('corrections', { keyPath: 'id' }).createIndex('targetId', 'targetId')
    db.createObjectStore('commands', { keyPath: 'id' })
  }
  const db = await request(operation)
  db.onversionchange = () => db.close()
  return db
}

export async function readLedger(db: IDBDatabase): Promise<Ledger> {
  const tx = db.transaction(stores, 'readonly')
  const [employers, entries, corrections, commands] = await Promise.all(stores.map(store => request(tx.objectStore(store).getAll())))
  return { employers, entries, corrections, commands }
}

export async function commitDraft(db: IDBDatabase, draft: Draft, now = new Date()): Promise<Command> {
  if (!complete(draft, businessDate(now))) throw new Error('Incomplete draft')
  const at = now.toISOString()
  const tx = db.transaction(stores, 'readwrite')
  const done = finished(tx)
  // Observe aborts even when an individual request rejects first.
  void done.catch(() => {})
  try {
    const commands = tx.objectStore('commands')
    const prior = await request(commands.get(draft.id))
    if (prior) {
      await done
      return prior
    }
    const employers = tx.objectStore('employers')
    const entries = tx.objectStore('entries')
    let employer: Employer | undefined
    if (draft.employerId) {
      employer = await request(employers.get(draft.employerId))
      if (!employer) throw new Error('Employer unavailable')
    } else {
      const matches = matchingEmployers({ employers: await request(employers.getAll()) }, draft.name!, draft.site)
      if (matches.length > 1) throw new Error('Ambiguous employer')
      employer = matches[0]
    }
    if (!employer) {
      employer = { id: crypto.randomUUID(), name: draft.name!, site: draft.site, createdAt: at }
      employers.add(employer)
    }
    const entryIds: string[] = []
    if (draft.edit) {
      const before: Entry | undefined = await request(entries.get(draft.edit.id))
      if (!before || JSON.stringify(before) !== JSON.stringify(draft.edit) || before.employerId !== employer.id || before.kind !== draft.kind)
        throw new Error('Entry changed. Reopen it from History.')
      const after = { ...before, paise: (before.kind === 'work' ? draft.earned : draft.received)!,
        date: draft.date!, advance: before.kind === 'payment' && !!draft.advance, updatedAt: at }
      const correction: Correction = { id: draft.id, targetId: before.id, before, after, reason: 'Worker-confirmed correction', at }
      entries.put(after)
      tx.objectStore('corrections').add(correction)
      entryIds.push(after.id)
    } else {
      const add = (kind: Entry['kind'], paise: number) => {
        const entry: Entry = { id: draft.id + '-' + kind, employerId: employer!.id, date: draft.date!,
          kind, paise, advance: kind === 'payment' && !!draft.advance, commandId: draft.id, createdAt: at, updatedAt: at }
        entries.add(entry)
        entryIds.push(entry.id)
      }
      if (draft.kind === 'work') add('work', draft.earned!)
      if (draft.received) add('payment', draft.received)
    }
    const result = { id: draft.id, entryIds }
    commands.add(result)
    await done
    return result
  } catch (error) {
    try { tx.abort() } catch { /* The transaction may already have ended. */ }
    await done.catch(() => {})
    throw error
  }
}

export async function resetDemo(db: IDBDatabase) {
  if (db.name !== 'rozhisab-demo') throw new Error('Only the demo can be reset')
  const tx = db.transaction(stores, 'readwrite')
  const done = finished(tx)
  for (const store of stores) tx.objectStore(store).clear()
  await done
}
