import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { apply, __test__ } from '../index.js'

const { isoWeek, excerptOf, resolveInside, titleOf } = __test__

const week = isoWeek(new Date('2026-11-17T10:00:00+08:00'))
console.log('isoWeek:', week)
console.log('titleOf:', titleOf('# 部门周报（2026 年第 47 周）\n正文', 'a.md'))
console.log(
  'excerpt:',
  JSON.stringify(excerptOf('# 标题\n\n- **变化**：某事\n\n```\ncode\n```\n\n> 引用\n')),
)
console.log('inside:', resolveInside('E:/Administrator/Documents/strategy-dept', 'runs/weekly/a.md'))
console.log('escape:', resolveInside('E:/Administrator/Documents/strategy-dept', '../secret.md'))

const routes = []
const scheduleStore = []
const fakeSchedule = {
  async catalog() {
    return scheduleStore.map((item) => ({ ...item }))
  },
  async create(request) {
    const entry = {
      id: `schedule-fake-${scheduleStore.length + 1}`,
      title: request.title,
      prompt: request.prompt,
      kind: request.timing.kind,
      rrule: request.timing.rrule,
      scheduledAt: '2026-11-23T02:00:00.000Z',
      target: request.target,
      status: 'active',
    }
    scheduleStore.push(entry)
    return entry
  },
}
const ctx = {
  get(name) {
    if (name === 'schedule') return fakeSchedule
    if (name !== 'webServer') return undefined
    return {
      getOrigin: () => 'http://127.0.0.1:54200',
      register(options) {
        routes.push(options)
        return () => {}
      },
    }
  },
  effect(fn) {
    const disposer = fn()
    if (typeof disposer === 'function') disposer()
  },
  logger: { info: (...args) => console.log('  [info]', ...args), warn: (...args) => console.warn('  [warn]', ...args) },
}

apply(ctx, {})
console.log('registered routes:', routes.map((r) => `${r.kind}:${r.path}`))

const handler = routes[0].handler
async function call(url, method = 'GET', payload, target = handler) {
  let status = 0
  let body = ''
  const res = {
    headersSent: false,
    writeHead(code) {
      status = code
    },
    end(chunk) {
      body = String(chunk)
    },
    destroy() {},
  }
  const listeners = { data: [], end: [] }
  const req = {
    method,
    url,
    headers: {},
    setEncoding() {},
    destroy() {},
    on(event, fn) {
      if (listeners[event]) listeners[event].push(fn)
    },
  }
  setTimeout(() => {
    if (payload !== undefined) {
      const raw = JSON.stringify(payload)
      listeners.data.forEach((fn) => fn(raw))
    }
    listeners.end.forEach((fn) => fn())
  }, 0)
  await target(req, res)
  return { status, body }
}

const workbench = await call('/strategy-dept/workbench')
const data = JSON.parse(workbench.body)
console.log('workbench status:', workbench.status, 'ok:', data.ok)
console.log('  root:', data.root)
console.log('  week:', data.week)
console.log('  team:', data.team)
console.log('  policy:', await __test__.readTeamPolicy())
console.log('  manual:', data.manual)
console.log('  totalFiles:', data.totalFiles)
for (const item of data.deliverables) {
  console.log(`  - ${item.id} ${item.label} dir=${item.dir} total=${item.total}`)
  for (const file of item.files.slice(0, 3)) console.log(`      ${file.relPath}  ${file.title}  ${file.size}B`)
}

const target = data.deliverables.find((d) => d.id === 'weekly')?.files[0]
if (target) {
  const full = await call(`/strategy-dept/file?path=${encodeURIComponent(target.relPath)}`)
  const parsed = JSON.parse(full.body)
  console.log('file status:', full.status, 'ok:', parsed.ok, 'chars:', (parsed.content || '').length, 'truncated:', parsed.truncated)
  console.log('file head:', (parsed.content || '').slice(0, 60).replace(/\n/g, ' / '))
}
const bad = await call('/strategy-dept/file?path=..%2F..%2FWindows%2Fwin.ini')
console.log('traversal status:', bad.status, bad.body)

// ---------------------------------------------------------------- 一键建任务
console.log('\n--- schedules.install ---')
const before = JSON.parse((await call('/strategy-dept/workbench')).body).schedules
console.log('before: available=%s expectedCreated=%s', before.available, before.expected.filter((e) => e.created).length)

const install = await call('/strategy-dept/schedules/install', 'POST', {})
const installed = JSON.parse(install.body)
console.log('install status:', install.status, 'ok:', installed.ok)
console.log('  created:', installed.result.created.map((c) => `${c.id}:${c.taskId}`).join(', '))
console.log('  skipped:', installed.result.skipped.length, 'errors:', installed.result.errors.length)
for (const item of scheduleStore) {
  console.log(`  task "${item.title}" preset=${item.target.create.agentPreset} cwd=${item.target.create.cwd}`)
  console.log('    rrule:', String(item.rrule).split('\n').join(' | '))
}
const promptHasRoot = scheduleStore.every((item) => item.prompt.includes('strategy-dept'))
console.log('  prompts reference the data dir:', promptHasRoot)
console.log('  prompts mention wechat_send:', scheduleStore.every((item) => item.prompt.includes('wechat_send')))

const again = await call('/strategy-dept/schedules/install', 'POST', {})
const second = JSON.parse(again.body)
console.log('idempotent: created=%s skipped=%s', second.result.created.length, second.result.skipped.length)

const after = JSON.parse((await call('/strategy-dept/workbench?refresh=1')).body).schedules
console.log('after: department=%s expectedCreated=%s', after.department.length, after.expected.filter((e) => e.created).length)
console.log('after nextRun:', after.expected.map((e) => `${e.id}=${e.nextRun}`).join(', '))

const badJson = await call('/strategy-dept/schedules/install', 'POST', undefined)
console.log('empty body status:', badJson.status, '(200 expected)')
const post2 = await call('/strategy-dept/workbench', 'POST', {})
console.log('post workbench status:', post2.status, post2.body)

// ---------------------------------------------------------------- 配置读写（临时目录，不碰真实数据目录）
console.log('\n--- config route (temp dir) ---')
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'strategy-dept-test-'))
const routes2 = []
const ctx2 = {
  ...ctx,
  get(name) {
    if (name === 'webServer') {
      return {
        getOrigin: () => 'http://127.0.0.1:54200',
        register(options) {
          routes2.push(options)
          return () => {}
        },
      }
    }
    return ctx.get(name)
  },
}
apply(ctx2, { root: tmp })
const handler2 = routes2[0].handler
const callTmp = (url, method = 'GET', payload) => call(url, method, payload, handler2)

const initial = JSON.parse((await callTmp('/strategy-dept/config')).body)
console.log('initial source:', initial.source, 'schema:', initial.schema, 'file:', initial.file)

// 第三方配置：字符串数组、未知识别、无知识库模式
const custom = {
  tenant: { company: '第三方测试公司', department: '战略部' },
  research: { topics: '主题A、主题B', competitors: ['竞品X'], industries: ['行业Y'], wordLimit: 500 },
  business: { products: ['产品P'], crmTools: [], saasTiers: [], crmWindowDays: 30 },
  knowledge: { enabled: false, categories: ['产品'] },
}
const save = JSON.parse((await callTmp('/strategy-dept/config', 'POST', { config: custom })).body)
console.log('save ok:', save.ok, 'path:', save.result && save.result.path)
const afterCfg = JSON.parse((await callTmp('/strategy-dept/config')).body)
console.log('after source:', afterCfg.source, 'company:', afterCfg.config.tenant.company, 'department:', afterCfg.config.tenant.department)
console.log('string list -> array:', afterCfg.config.research.topics, 'wordLimit:', afterCfg.config.research.wordLimit)

const wb = JSON.parse((await callTmp('/strategy-dept/workbench?refresh=1')).body)
console.log('workbench tenant:', wb.tenant.department, 'configSource:', wb.config.source)
console.log('workbench prompts:', wb.settings.prompts.map((p) => p.id).join(','))
const picks = Object.fromEntries(wb.settings.prompts.map((p) => [p.id, p]))
console.log('research prompt head:', picks.research.text.split('\n')[0])
console.log('policy prompt head:', picks.policy.text.split('\n')[0])
console.log('policy rrule 08:15 ->', __test__.policyRrule('08:15').split('\n')[1])
console.log('no-KB mode in prompt:', picks.research.text.includes('未接入知识库'))
console.log('reports prompt mentions CRM window:', picks.reports.text.includes('最近 30 天'))
console.log('deliverables include policy:', wb.deliverables.some((d) => d.id === 'policy'))

// 关掉每日政策：任务卡与产出卡一起消失
await callTmp('/strategy-dept/config', 'POST', { config: { ...custom, policy: { enabled: false } } })
const off = JSON.parse((await callTmp('/strategy-dept/workbench?refresh=1')).body)
console.log('policy off -> prompts:', off.settings.prompts.map((p) => p.id).join(','))
console.log('policy off -> deliverables:', off.deliverables.map((d) => d.id).join(','))

// 坏 JSON：回退默认并带错误诊断，不崩
fs.writeFileSync(path.join(tmp, '部门配置.json'), '{bad json', 'utf8')
const broken = JSON.parse((await callTmp('/strategy-dept/config')).body)
console.log('broken: source=%s error=%s company=%s', broken.source, Boolean(broken.error), broken.config.tenant.company)

// 写入中立模板
const reset = JSON.parse((await callTmp('/strategy-dept/config', 'POST', { reset: true })).body)
console.log('reset ok:', reset.ok, 'template company:', reset.result.config.tenant.company)

// 模板生成：默认配置 vs 客户配置
const defaultPrompts = __test__.buildPrompts(__test__.normalizeConfig({}))
console.log('default research scope:', defaultPrompts[0].text.split('\n')[0])
const customPrompts = __test__.buildPrompts(
  __test__.normalizeConfig({
    research: { topics: ['X'], competitors: ['Y'], industries: [] },
    knowledge: { enabled: true, categories: ['产品'] },
  }),
)
console.log('custom research scope:', customPrompts[0].text.split('\n')[0])
console.log('custom kb step:', (customPrompts[0].text.split('\n')[3] || '').slice(0, 50))

fs.rmSync(tmp, { recursive: true, force: true })
