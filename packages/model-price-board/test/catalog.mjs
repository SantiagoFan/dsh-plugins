/**
 * 数据层自测：node test/catalog.mjs
 * 用临时目录，不动真实数据文件。
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import assert from 'node:assert/strict'

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-mpb-'))
process.env.DSH_MODEL_PRICE_DIR = tmp

const {
  addModel,
  compareBoard,
  dailyCost,
  DEFAULT_USAGE,
  deleteModel,
  historyOf,
  readBoard,
  takeSnapshot,
  updatePrice,
  writeBoard,
  DATA_FILE,
  PriceError,
} = await import('../lib/catalog.js')

let checks = 0
const ok = (label, fn) => {
  fn()
  checks += 1
  console.log(`  ✓ ${label}`)
}

console.log('model-price-board catalog')

ok('首次读取会写入内置价目', () => {
  const board = readBoard()
  assert.ok(fs.existsSync(DATA_FILE), '数据文件应已创建')
  assert.ok(board.models.length >= 30, `内置模型数 ${board.models.length}`)
  board.models.forEach((m) => {
    assert.ok(m.inPrice > 0 && m.outPrice > 0, `${m.id} 价格应大于 0`)
    assert.ok(['text', 'vision', 'both'].includes(m.capability), `${m.id} capability`)
  })
})

ok('日成本按用量线性计算', () => {
  const board = readBoard()
  const flash = board.models.find((m) => m.id === 'deepseek-flash')
  // 2000000*1 + 500000*4 + (2000*1500)*1 = 7 元
  assert.equal(dailyCost(flash, DEFAULT_USAGE), 7)
  const textOnly = board.models.find((m) => m.id === 'qwen-plus')
  // 不支持看图：图片 token 不计入 → 2000000*0.8 + 500000*2 = 2.6 元
  assert.equal(dailyCost(textOnly, DEFAULT_USAGE), 2.6)
})

ok('compare 按日成本升序并给排名', () => {
  const result = compareBoard({ usage: DEFAULT_USAGE }, readBoard())
  assert.ok(result.items.length > 20)
  for (let i = 1; i < result.items.length; i += 1) {
    assert.ok(result.items[i - 1].dailyCost <= result.items[i].dailyCost, '应按日成本升序')
  }
  assert.equal(result.items[0].rank, 1)
  assert.equal(result.items[0].id, 'qwen-vl-ocr')
})

ok('kind / vendor / query 过滤生效', () => {
  const board = readBoard()
  const vision = compareBoard({ kind: 'vision' }, board)
  assert.ok(vision.items.every((m) => m.kind === 'vision'))
  const zhipu = compareBoard({ vendor: '智谱 GLM' }, board)
  assert.ok(zhipu.items.length >= 5 && zhipu.items.every((m) => m.vendor === '智谱 GLM'))
  const search = compareBoard({ query: 'ocr' }, board)
  assert.ok(search.items.length >= 1)
})

ok('改价写入并自动生成当天快照', () => {
  const before = readBoard()
  const target = before.models.find((m) => m.id === 'qwen-plus')
  const next = Math.round(target.inPrice * 1.25 * 100) / 100
  const result = updatePrice({ id: 'qwen-plus', inPrice: next }, before)
  assert.equal(result.model.inPrice, next)
  assert.equal(result.changed, true)
  const after = readBoard()
  const saved = after.models.find((m) => m.id === 'qwen-plus')
  assert.equal(saved.inPrice, next)
  const snap = after.snapshots.find((s) => s.date === result.snapshotDate)
  assert.ok(snap, '应有当天快照')
  assert.ok(snap.items.some((item) => item.id === 'qwen-plus' && item.inPrice === next))
})

ok('快照只留一份今天的，不会重复堆积', () => {
  takeSnapshot()
  takeSnapshot()
  const board = readBoard()
  const today = board.snapshots.filter((s) => s.date === new Date().toISOString().slice(0, 10))
  assert.ok(today.length <= 1, `今天快照数 ${today.length}`)
})

ok('history 能读出价格走势', () => {
  const result = historyOf('qwen-plus')
  assert.ok(result.points.length >= 1)
  assert.equal(result.model.id, 'qwen-plus')
})

ok('新增重复 id 会报错', () => {
  assert.throws(() => addModel({ vendor: 'DeepSeek', name: 'deepseek-flash', inPrice: 1, outPrice: 4 }), PriceError)
})

ok('新增与删除模型', () => {
  const added = addModel({ vendor: '阿里百炼', name: 'test-model-x', inPrice: 1, outPrice: 2, kind: 'text' })
  assert.ok(added.model.id)
  const removed = deleteModel('test-model-x')
  assert.equal(removed.deleted.name, 'test-model-x')
})

ok('损坏文件不会让面板打不开', () => {
  fs.writeFileSync(DATA_FILE, '{ not json', 'utf8')
  const board = readBoard()
  assert.ok(board.warning.length > 0)
  assert.ok(board.models.length >= 30)
  writeBoard(board)
  fs.rmSync(DATA_FILE, { force: true })
})

ok('默认用量常量符合约定', () => {
  assert.equal(DEFAULT_USAGE.inputTokens, 2000000)
  assert.equal(DEFAULT_USAGE.outputTokens, 500000)
  assert.equal(DEFAULT_USAGE.images, 2000)
  assert.equal(DEFAULT_USAGE.tokensPerImage, 1500)
})

fs.rmSync(tmp, { recursive: true, force: true })
console.log(`\n${checks} 项检查全部通过`)
