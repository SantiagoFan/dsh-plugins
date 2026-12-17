/**
 * Host 半边的冒烟测试：node test/host.mjs
 * 用假的 Cordis Context 装载插件，检查工具注册与几个 action 的真实返回。
 * 用临时目录，不动真实数据文件。
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import assert from 'node:assert/strict'

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-mpb-host-'))
process.env.DSH_MODEL_PRICE_DIR = tmp

const plugin = await import('../index.js')

const dispose = []
const registered = []
const services = {}
const prompts = []

const toolsService = {
  register(definition) {
    registered.push(definition)
    return () => {}
  },
}

const ctx = {
  logger: { info: () => {}, warn: () => {} },
  tools: toolsService,
  effect(fn) {
    const cleanup = typeof fn === 'function' ? fn() : undefined
    if (typeof cleanup === 'function') dispose.push(cleanup)
    return typeof cleanup === 'function' ? cleanup : () => {}
  },
  get(name) {
    if (name === 'tools') return toolsService
    if (name === 'systemPrompt') {
      return { section: (section) => (prompts.push(section), () => {}) }
    }
    if (name === 'webServer') return undefined
    return undefined
  },
  provide(name, value) {
    services[name] = value
    return () => {}
  },
}

plugin.apply(ctx)

let checks = 0
const ok = (label, fn) => {
  fn()
  checks += 1
  console.log(`  ✓ ${label}`)
}

console.log('model-price-board host')

ok('插件导出 name / inject / apply', () => {
  assert.equal(plugin.name, 'model-price-board')
  assert.deepEqual(plugin.inject, ['tools'])
  assert.equal(typeof plugin.apply, 'function')
})

ok('注册了 model_price 工具', () => {
  assert.equal(registered.length, 1)
  const tool = registered[0]
  assert.equal(tool.name, 'model_price')
  assert.deepEqual(tool.parameters.required, ['action'])
  assert.ok(tool.parameters.properties.action.enum.includes('compare'))
})

ok('注册了系统提示与 modelPriceBoard 服务', () => {
  assert.equal(prompts.length, 1)
  assert.ok(prompts[0].text.includes('model_price'))
  assert.ok(services.modelPriceBoard)
})

const tool = registered[0]
const run = (args) => tool.execute(args)

ok('compare 返回按日成本排序的列表', async () => {
  const result = await run({ action: 'compare', inputTokens: 2000000, outputTokens: 500000, images: 2000, tokensPerImage: 1500 })
  assert.equal(result.ok, true)
  assert.ok(result.items.length > 20)
  assert.ok(result.items[0].dailyCost <= result.items[1].dailyCost)
  assert.ok(result.hint.includes('最便宜'))
})

ok('cost 单模型算钱', async () => {
  const result = await run({ action: 'cost', id: 'deepseek-flash' })
  assert.equal(result.ok, true)
  assert.equal(result.model.dailyCost, 7)
})

ok('update 改价并返回前后值', async () => {
  const result = await run({ action: 'update', id: 'hy4', inPrice: 5, outPrice: 16 })
  assert.equal(result.ok, true)
  assert.equal(result.model.inPrice, 5)
  assert.equal(result.before.inPrice, 6)
  assert.equal(result.changed, true)
})

ok('history 读到刚写入的快照点', async () => {
  const result = await run({ action: 'history', id: 'hy4' })
  assert.equal(result.ok, true)
  assert.ok(result.points.length >= 1)
  assert.equal(result.points[result.points.length - 1].inPrice, 5)
})

ok('snapshot 记录当天快照', async () => {
  const result = await run({ action: 'snapshot' })
  assert.equal(result.ok, true)
  assert.ok(result.models >= 30)
})

ok('stats 汇总价目', async () => {
  const result = await run({ action: 'stats' })
  assert.equal(result.ok, true)
  assert.ok(result.stats.models >= 30)
  assert.ok(result.dataFile.endsWith('prices.json'))
})

ok('找不到的模型返回结构化错误而不是抛异常', async () => {
  const result = await run({ action: 'cost', id: 'no-such-model' })
  assert.equal(result.ok, false)
  assert.equal(result.error, 'model_not_found')
})

ok('未知 action 返回 bad_action', async () => {
  const result = await run({ action: 'nope' })
  assert.equal(result.ok, false)
  assert.equal(result.error, 'bad_action')
})

dispose.forEach((fn) => {
  try {
    fn()
  } catch {
    /* 忽略清理异常 */
  }
})
fs.rmSync(tmp, { recursive: true, force: true })
console.log(`\n${checks} 项检查全部通过`)
