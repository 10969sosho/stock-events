import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { openStock } from './stock.ts'

const a = {shop:'north', sku:'tea', id:'1', delta:5}
const b = {...a, id:'2', delta:-2}

test('replay returns the original receipt even after a sale', t => {
  const s = openStock()
  t.after(s.close)
  assert.deepEqual(s.apply([a,a,b,a]), [5,5,3,5])
  assert.equal(s.balance(a.shop,a.sku),3)
})
test('two stores may reuse an id', t => {
  const s = openStock()
  t.after(s.close)
  assert.deepEqual(s.apply([a,{...a,shop:'south',delta:2}]),[5,2])
})
test('conflicting payload rolls back preceding changes and receipts', t => {
  const s = openStock()
  t.after(s.close)
  s.apply([a])
  for (const change of [{...a,sku:'coffee'},{...a,delta:7}]) {
    assert.throws(()=>s.apply([b,change]),/conflict/)
    assert.equal(s.balance(a.shop,a.sku),5)
  }
  assert.deepEqual(s.apply([{...b,delta:-1}]),[4])
})
test('no overdrafts or unsafe arithmetic', t => {
  const s = openStock()
  t.after(s.close)
  for (const delta of [-6, Number.MAX_SAFE_INTEGER, 0, 1.5, NaN]) {
    assert.throws(()=>s.apply([a,{...b,delta}]),/invalid/)
    assert.equal(s.balance(a.shop,a.sku),0)
  }
})
test('receipt survives a restart and is visible to another connection', t => {
  const dir = mkdtempSync(join(tmpdir(),'stock-'))
  t.after(()=>rmSync(dir,{recursive:true}))
  const path = join(dir,'db')
  const first = openStock(path)
  const second = openStock(path)
  try {
    first.apply([a])
    assert.deepEqual(second.apply([a,b]),[5,3])
  } finally { first.close(); second.close() }
  const reopened = openStock(path)
  try {
    assert.deepEqual(reopened.apply([a]),[5])
    assert.equal(reopened.balance('north','tea'),3)
  } finally { reopened.close() }
})

test('a rejected sale can reuse its ID after restocking', t => {
  const s = openStock()
  t.after(s.close)
  assert.throws(() => s.apply([b]), /invalid balance/)
  assert.deepEqual(s.apply([a, b, b]), [5, 3, 3])
  assert.equal(s.balance(a.shop, a.sku), 3)
})

test('invalid identifiers roll back earlier items in the batch', t => {
  const s = openStock()
  t.after(s.close)
  for (const field of ['shop', 'id', 'sku']) {
    for (const bad of ['  ', 'a\0b']) {
      assert.throws(() => s.apply([a, {...b, [field]: bad}]), /invalid change/)
      assert.equal(s.balance(a.shop, a.sku), 0)
    }
  }
})
