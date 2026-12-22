import { DatabaseSync } from 'node:sqlite'

export type Change = { shop: string; id: string; sku: string; delta: number }

export function openStock(path = ':memory:') {
  const db = new DatabaseSync(path)
  db.exec(`
    PRAGMA busy_timeout=3000;
    CREATE TABLE IF NOT EXISTS stock(
      shop TEXT, sku TEXT, qty INTEGER NOT NULL CHECK(qty >= 0),
      PRIMARY KEY(shop,sku)
    ) STRICT;
    CREATE TABLE IF NOT EXISTS events(
      shop TEXT, id TEXT, sku TEXT, delta INTEGER, receipt INTEGER,
      PRIMARY KEY(shop,id)
    ) STRICT;
  `)
  const lookup = db.prepare('SELECT sku,delta,receipt FROM events WHERE shop=? AND id=?')
  const read = db.prepare('SELECT qty FROM stock WHERE shop=? AND sku=?')
  const save = db.prepare('INSERT INTO stock VALUES(?,?,?) ON CONFLICT(shop,sku) DO UPDATE SET qty=excluded.qty')
  const log = db.prepare('INSERT INTO events VALUES(?,?,?,?,?)')
  function balance(shop: string, sku: string) {
    return Number(read.get(shop,sku)?.qty ?? 0)
  }
  function apply(batch: Change[]): number[] {
    // Reserve the writer before reading receipts, including across processes.
    db.exec('BEGIN IMMEDIATE')
    try {
      const receipts = batch.map(({ shop, id, sku, delta }) => {
        if (![shop,id,sku].every(s => typeof s === 'string' && s.trim() && !s.includes('\0'))
            || !Number.isSafeInteger(delta) || !delta) throw Error('invalid change')
        const old = lookup.get(shop,id)
        if (old) {
          if (old.sku !== sku || old.delta !== delta) throw Error('event conflict')
          return Number(old.receipt)
        }
        const qty = balance(shop,sku) + delta
        if (qty < 0 || !Number.isSafeInteger(qty)) throw Error('invalid balance')
        save.run(shop,sku,qty)
        log.run(shop,id,sku,delta,qty)
        return qty
      })
      db.exec('COMMIT')
      return receipts
    } catch (e) {
      db.exec('ROLLBACK')
      throw e
    }
  }
  return { apply, balance, close: () => db.close() }
}
