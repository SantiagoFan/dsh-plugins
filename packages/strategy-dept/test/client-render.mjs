/**
 * 客户端渲染冒烟测试（不需要浏览器、不需要 React 安装）。
 *
 * 做法：用 vm 加载 client.js，喂一个假 React（createElement/useState/useRef/useCallback/useEffect），
 * 拿到注册到 main 的面板组件，再用真实结构的 fixture 渲染一遍组件树，检查：
 *   1. 各区块文案都在（组织架构、负责人、两个成员、三份产出、本周口令）
 *   2. 滚动容器存在：外层 overflow:hidden，内层 overflowY:auto
 *   3. 组织架构的连线和派单说明渲染出来了
 *   4. MindLink v2.0 设计规范落地：Token、字体、动效、无左侧色条 / emoji 图标、最小字号
 */

import fs from 'node:fs'
import vm from 'node:vm'

const source = fs.readFileSync(new URL('../client.js', import.meta.url), 'utf8')

const fixture = {
  ok: true,
  plugin: { name: '@mindlink-ai/dsh-strategy-dept', version: '2.0.0' },
  root: { path: 'E:\\Administrator\\Documents\\strategy-dept', exists: true, error: '', configured: false },
  generatedAt: Date.now(),
  week: { year: 2026, week: 47, iso: '2026-W47', label: '2026 年第 47 周' },
  roles: [
    {
      id: 'strategy-lead',
      name: '部门负责人',
      role: '负责人',
      duty: '定题、派单、验收、做判断；合成《部门周报》。',
      summary: '定题 · 派单 · 验收',
      output: '部门周报',
      write: 'runs/weekly/',
    },
    {
      id: 'researcher',
      name: '外部情报研究员',
      role: '外部情报',
      duty: '监测政策、行业、竞品与客户。',
      summary: '政策 / 行业 / 竞品',
      output: '情报与机会简报',
      write: 'runs/research/',
    },
    {
      id: 'analyst',
      name: '经营分析师',
      role: '经营分析',
      duty: '用 CRM 与知识库公开口径回答经营问题。',
      summary: 'CRM + 知识库',
      output: '经营与产品组合快照',
      write: 'runs/reports/',
    },
  ],
  team: {
    rootId: 'strategy-lead',
    members: ['researcher', 'analyst'],
    maxDepth: 1,
    prefixes: ['[情报]', '[经营]', '[待拍板]'],
    source: 'cordis.patch.yml',
    edges: [
      { from: 'strategy-lead', to: 'researcher', kind: 'delegate' },
      { from: 'strategy-lead', to: 'analyst', kind: 'delegate' },
    ],
  },
  schedules: {
    available: true,
    total: 3,
    department: [
      {
        id: 'schedule-s1',
        title: '战略企划部·周一情报简报',
        status: 'active',
        kind: 'rrule',
        cadenceId: 'research',
        scheduledAtLocal: '2026-11-23T10:00:00+08:00',
        targetKind: 'new',
        wechat: true,
      },
    ],
    expected: [
      {
        id: 'research',
        label: '周一情报简报',
        cadence: '每周一 10:00',
        rrule: 'FREQ=WEEKLY;BYDAY=MO;BYHOUR=10;BYMINUTE=0',
        created: true,
        taskId: 'schedule-s1',
        title: '战略企划部·周一情报简报',
        status: 'active',
        nextRun: '2026-11-23T10:00:00+08:00',
        targetKind: 'new',
        wechat: true,
      },
      {
        id: 'reports',
        label: '每月经营快照',
        cadence: '每月 1 日 09:00',
        rrule: 'FREQ=MONTHLY;BYMONTHDAY=1',
        created: false,
        taskId: '',
        title: '',
        status: '',
        nextRun: '',
        targetKind: '',
        wechat: false,
      },
      {
        id: 'weekly',
        label: '周五部门周报',
        cadence: '每周五 16:00',
        rrule: 'FREQ=WEEKLY;BYDAY=FR;BYHOUR=16;BYMINUTE=0',
        created: false,
        taskId: '',
        title: '',
        status: '',
        nextRun: '',
        targetKind: '',
        wechat: false,
      },
    ],
    error: '',
  },
  tenant: {
    company: '内蒙古思链科技有限公司',
    shortName: '思链科技',
    department: '战略企划部',
    tagline: '公司的「外部感知 + 内部对齐」中枢：有判断权，没有业务执行权。',
    members: { lead: '部门负责人', researcher: '外部情报研究员', analyst: '经营分析师' },
  },
  config: {
    schema: 'strategy-dept/1',
    tenant: {
      company: '内蒙古思链科技有限公司',
      shortName: '思链科技',
      department: '战略企划部',
      tagline: '公司的「外部感知 + 内部对齐」中枢：有判断权，没有业务执行权。',
      members: { lead: '部门负责人', researcher: '外部情报研究员', analyst: '经营分析师' },
    },
    research: {
      topics: ['安全生产/应急管理政策'],
      competitors: ['辰安科技'],
      industries: ['矿山'],
      regions: [],
      extraKeywords: [],
      wordLimit: 700,
      opportunityQuestion: '本周有没有值得进的行业机会？',
    },
    business: {
      products: ['深谋系列平台'],
      crmTools: ['cordys_crm_query'],
      saasTiers: ['Lite', 'Pro', 'Max'],
      crmWindowDays: 90,
    },
    knowledge: {
      enabled: true,
      label: '企业知识库',
      hint: '',
      tools: { search: 'kb_search', read: 'kb_read' },
      categories: ['产品'],
    },
    policy: {
      enabled: true,
      time: '09:00',
      regions: ['内蒙古', '呼和浩特'],
      topics: ['政策公告', '补贴与奖励'],
      maxItems: 5,
      wordLimit: 600,
    },
    policies: { pending: '【待确认】', dataGap: '【数据缺口】' },
    source: 'file',
    file: 'E:\\Administrator\\Documents\\strategy-dept\\部门配置.json',
    exists: true,
    error: '',
  },
  settings: {
    workspace: 'E:\\Administrator\\Documents',
    agentPreset: 'strategy-lead',
    wechatPush: true,
    configFile: 'E:\\Administrator\\Documents\\strategy-dept\\部门配置.json',
    configSource: 'file',
    prompts: [
      {
        id: 'research',
        label: '周一 10:00 · 情报简报',
        text: '【来自配置】本周情报简报：范围是（安全生产/应急管理政策），700 字以内，每条必须带来源 URL。',
      },
      {
        id: 'policy',
        label: '每天 09:00 · 政策情报',
        text: '【来自配置】今天要看的政策情报：政策类型：政策公告、补贴与奖励；优先区域：内蒙古、呼和浩特。',
      },
      { id: 'reports', label: '每月 1 日 · 经营快照', text: '【来自配置】出本月经营快照：用 CRM 查最近 90 天。' },
      {
        id: 'weekly',
        label: '每周五 16:00 · 部门周报',
        text: '【来自配置】把本周 researcher 和 analyst 的产出合成部门周报：3 条判断 + 1 个待拍板（A/B 与代价）。',
      },
    ],
  },
  deliverables: [
    {
      id: 'research',
      label: '情报与机会简报',
      owner: 'researcher',
      ownerName: '外部情报研究员',
      cadence: '每周一',
      dir: 'runs/research',
      format: '3 个变化 + 1 个机会候选',
      total: 2,
      files: [
        {
          relPath: 'runs/research/2026-W47-情报简报.md',
          name: '2026-W47-情报简报.md',
          title: '本周情报与机会简报（2026 年第 47 周）',
          size: 3933,
          updated: Date.now(),
          excerpt: '本周三条变化……',
        },
        {
          relPath: 'runs/research/2026-W47-情报简报-样例.md',
          name: '2026-W47-情报简报-样例.md',
          title: '样例',
          size: 3714,
          updated: Date.now() - 1000,
          excerpt: '样例',
        },
      ],
    },
    {
      id: 'policy',
      label: '每日政策情报',
      owner: 'researcher',
      ownerName: '外部情报研究员',
      cadence: '每天',
      dir: 'runs/policy',
      format: '匹配政策 ≤5 条 + 持续跟踪清单',
      total: 0,
      files: [],
    },
    {
      id: 'reports',
      label: '经营与产品组合快照',
      owner: 'analyst',
      ownerName: '经营分析师',
      cadence: '每月 1 日',
      dir: 'runs/reports',
      format: '收入结构 → 关键比率',
      total: 0,
      files: [],
    },
    {
      id: 'weekly',
      label: '部门周报',
      owner: 'strategy-lead',
      ownerName: '部门负责人',
      cadence: '每周五',
      dir: 'runs/weekly',
      format: '3 条判断 + 1 个待拍板',
      total: 1,
      files: [
        {
          relPath: 'runs/weekly/2026-W47-部门周报.md',
          name: '2026-W47-部门周报.md',
          title: '战略企划部周报（2026 年第 47 周）',
          size: 3095,
          updated: Date.now(),
          excerpt: '三条判断……',
        },
      ],
    },
    {
      id: 'orders',
      label: '派单包',
      owner: 'strategy-lead',
      ownerName: '部门负责人',
      cadence: '按需',
      dir: 'runs',
      format: '议题 + 交付物字段',
      total: 1,
      files: [
        {
          relPath: 'runs/2026-W47-派单包.md',
          name: '2026-W47-派单包.md',
          title: '派单包 2026-W47',
          size: 3967,
          updated: Date.now(),
          excerpt: '派单……',
        },
      ],
    },
  ],
  manual: { path: '部门最小运行手册.md', exists: true },
  totalFiles: 4,
}

// ------------------------------------------------------------------ 假 React
const stateQueue = []
let renderedTree = null

const fakeReact = {
  // 与 React 一致：children 同时放在 props.children 里
  createElement(type, props, ...children) {
    const merged = { ...(props || {}) }
    const flat = children.flat(Infinity).filter((c) => c !== null && c !== undefined && c !== false)
    if (flat.length) merged.children = flat.length === 1 ? flat[0] : flat
    return { type, props: merged }
  },
  useState(initial) {
    const value = stateQueue.length ? stateQueue.shift() : initial
    return [value, () => {}]
  },
  useRef(value) {
    return { current: value }
  },
  useCallback(fn) {
    return fn
  },
  useEffect() {},
}

const registered = []
let panelComponent = null

const fakeCtx = {
  effect(fn) {
    const disposer = fn()
    if (typeof disposer === 'function') disposer()
  },
  logger: { warn: (...args) => console.warn('  [warn]', ...args), info: () => {} },
  locale: {
    register() {
      return () => {}
    },
    bind() {
      return (key) => key
    },
  },
  slots: {
    inject(name, callback) {
      callback()
    },
    register(options, component) {
      registered.push({ name: options.name, id: options.id || options.key, order: options.order })
      if (options.name === 'main') panelComponent = component
      return () => {}
    },
  },
}

const sandbox = {
  window: { __ModuleLoader__: { load(def) { sandbox.__def = def } } },
  console,
  navigator: {},
  document: { createElement: () => ({ style: {}, select() {}, setAttribute() {} }), body: { appendChild() {}, removeChild() {} } },
  setInterval: () => 0,
  clearInterval: () => {},
  setTimeout: () => 0,
  clearTimeout: () => {},
  fetch: async () => ({ ok: false, json: async () => null, status: 0, statusText: 'offline' }),
}
sandbox.globalThis = sandbox

vm.createContext(sandbox)
vm.runInContext(source, sandbox)

const def = sandbox.__def
if (!def || def.id !== '@mindlink-ai/dsh-strategy-dept') throw new Error('module id mismatch or not loaded')
const mod = def.factory((name) => {
  if (name === 'react') return fakeReact
  throw new Error(`unexpected require(${name})`)
})
mod.apply(fakeCtx)

if (!panelComponent) throw new Error('main panel was not registered')
console.log('registered slots:', registered.map((r) => `${r.name}:${r.id}`).join(', '))

// ------------------------------------------------------- 渲染组件树并收集
function collect(tree) {
  const texts = []
  const tags = []
  const styles = []
  const classNames = []
  function walk(node) {
    if (node === null || node === undefined || node === false) return
    if (Array.isArray(node)) {
      node.forEach(walk)
      return
    }
    if (typeof node === 'string' || typeof node === 'number') {
      texts.push(String(node))
      return
    }
    if (!node || typeof node !== 'object') return
    const { type, props } = node
    if (typeof type === 'function') {
      walk(type(props || {}))
      return
    }
    if (typeof type === 'string') tags.push(type)
    if (type === 'style') return
    if (props && props.style) styles.push(props.style)
    if (props && typeof props.className === 'string') classNames.push(props.className)
    walk(props ? props.children : undefined)
  }
  walk(tree)
  return { text: texts.join('\n'), texts, tags, styles, classNames }
}

// 父组件 useState 顺序：data / error / loading / openKey / fileState / copied / copyFailed / installing /
// installNotice / tab / configData / configText / configNotice / configBusy / indicator / confirmReset
const FILE_STATE_IDLE = { loading: false, content: '', error: '', truncated: false }
function renderTab(tab, confirmReset = false, overrides = {}) {
  stateQueue.length = 0
  stateQueue.push(
    'data' in overrides ? overrides.data : fixture,
    overrides.error || '',
    'loading' in overrides ? overrides.loading : false,
    '',
    FILE_STATE_IDLE,
    '',
    '',
    false,
    null,
    tab,
    null,
    '',
    null,
    '',
    { left: 0, width: 0 },
    confirmReset,
  )
  return collect(panelComponent())
}

let failed = 0
function check(label, ok) {
  if (!ok) failed += 1
  console.log(`${ok ? 'PASS' : 'FAIL'} ${label}`)
}
function checkText(view, label, needle) {
  check(`${label}: ${needle}`, view.text.includes(needle))
}

// ---- tab 1：部门架构（默认页签）
const teamView = renderTab('team')
checkText(teamView, '标题', '战略企划部工作台')
checkText(teamView, '统计·本周', '本周')
checkText(teamView, '统计·产出文件', '产出文件')
checkText(teamView, '统计·团队成员', '团队成员')
checkText(teamView, '统计·数据目录', '数据目录')
checkText(teamView, 'tab·部门架构', '部门架构')
checkText(teamView, 'tab·定时任务', '定时任务')
checkText(teamView, 'tab·固定产出', '固定产出')
checkText(teamView, 'tab·本周口令', '本周口令')
checkText(teamView, '负责人节点', '部门负责人')
checkText(teamView, '情报节点', '外部情报研究员')
checkText(teamView, '经营节点', '经营分析师')
checkText(teamView, '负责人主会话标记', '主会话')
checkText(teamView, '派单说明', 'subagent 派单')
checkText(teamView, '交回说明', 'send_message 交回')
checkText(teamView, '任务板前缀', '[情报]')
checkText(teamView, '页脚插件版本', 'v2.0.0')
check('默认页签只渲染部门架构', !teamView.text.includes('还没有产出') && !teamView.text.includes('700 字以内') && !teamView.text.includes('写入空白模板'))

// ---- tab 2：定时任务
const scheduleView = renderTab('schedules')
checkText(scheduleView, '定时任务·已建', '周一情报简报')
checkText(scheduleView, '定时任务·运行中', '运行中')
checkText(scheduleView, '定时任务·下次执行', '2026-11-23 10:00')
checkText(scheduleView, '定时任务·已过计划时间提示', '已过计划时间')
checkText(scheduleView, '定时任务·未建', '未建')
checkText(scheduleView, '定时任务·卡片内一键创建', '创建此任务')
checkText(scheduleView, '定时任务·微信', '结果推送微信')
checkText(scheduleView, '定时任务·投递方式', '每次新建会话')
checkText(scheduleView, '定时任务·一键创建', '一键创建缺失任务')
checkText(scheduleView, '定时任务·目标预设', 'strategy-lead')
checkText(scheduleView, '定时任务·推送开关', '推送微信')
check('定时任务页签不渲染架构图', !scheduleView.text.includes('subagent 派单'))

// ---- tab 3：固定产出
const deliverableView = renderTab('deliverables')
checkText(deliverableView, '产出卡片', '情报与机会简报')
checkText(deliverableView, '产出·每日政策情报', '每日政策情报')
checkText(deliverableView, '空产出提示', '还没有产出')
checkText(deliverableView, '产出·派单包', '派单包')
check('产出页签不渲染架构图', !deliverableView.text.includes('subagent 派单'))

// ---- tab 4：本周口令（文案来自 Host 的 settings.prompts）
const promptView = renderTab('prompts')
checkText(promptView, '口令内容', '700 字以内，每条必须带来源 URL。')
checkText(promptView, '口令·复制按钮', '复制')
checkText(promptView, '口令·周报口令', '把本周 researcher 和 analyst 的产出合成部门周报')
checkText(promptView, '口令来自配置', '【来自配置】')
checkText(promptView, '口令·每日政策情报·时间', '每天 09:00')
checkText(promptView, '口令·每日政策情报·标题', '政策情报')

// ---- tab 5：部门设置（交付配置）
const configView = renderTab('config')
checkText(configView, '部门设置·页签', '部门设置')
checkText(configView, '部门设置·配置文件', '配置文件')
checkText(configView, '部门设置·公司', '内蒙古思链科技有限公司')
checkText(configView, '部门设置·调研方向', '调研方向')
checkText(configView, '部门设置·知识库', '企业知识库')
checkText(configView, '部门设置·每日政策', '每日政策情报')
checkText(configView, '部门设置·政策时间', '条数上限')
checkText(configView, '部门设置·保存按钮', '保存并生效')
checkText(configView, '部门设置·模板按钮', '写入空白模板')
checkText(configView, '部门设置·编辑提示', '保存后立即生效')
check('部门设置页签不渲染架构图', !configView.text.includes('subagent 派单'))
check('部门设置页签不渲染口令卡', !configView.text.includes('【来自配置】'))

// ---- 布局：64px 顶栏 + 内部滚动 + 页签吸顶
check('根容器类名', teamView.classNames.includes('sd-root'))
check('顶部 64px 信息条', teamView.classNames.includes('sd-topbar'))
check('内部滚动容器', teamView.classNames.includes('sd-scroll'))
check('页签条（吸顶 + 滑动指示器）', teamView.classNames.includes('sd-tabs') && teamView.classNames.includes('sd-tab-indicator'))
check('主操作按钮为 Primary', teamView.classNames.some((c) => c.includes('sd-btn--primary')))

// ---- 组织架构连线：部署连接线 + 成员横/竖线
const orgConnector = teamView.classNames.includes('sd-org-connector')
const memberLines = teamView.classNames.filter((c) => c === 'sd-org-stem' || c === 'sd-org-drop')
check('架构图连线（派单 / 交回）', orgConnector && memberLines.length >= 4)

// ---- MindLink v2.0 设计规范落地（静态断言源码）
const requiredTokens = [
  '--du-brand: #3662EC',
  '--du-page-bg: #F7F9FD',
  '--du-card-bg: #FFFFFF',
  '--du-brand-tint: #F5F8FF',
  '--du-text-1: #0F1B3C',
  '--du-text-2: #3A4868',
  '--du-text-3: #6B7A9C',
  '--du-line: #E5EBF5',
  '--du-line-soft: #EEF2FA',
  '--du-success: #2DAC0C',
  '--du-danger: #FF4245',
  '--du-warning: #FF8F1F',
  '--du-sh-focus',
  'Noto Sans SC',
  'Inter',
  'tabular-nums',
  'prefers-reduced-motion',
  'prefers-reduced-transparency',
  'backdrop-filter: blur',
  'animation: sd-shimmer 1.4s linear infinite',
]
for (const token of requiredTokens) check(`设计 Token：${token}`, source.includes(token))
check('不再引用宿主旧主题变量 --dsw-alias', !source.includes('--dsw-alias'))
check('不使用左侧装饰色条（无 border-left / borderLeft）', !/border-left\s*:/.test(source) && !source.includes('borderLeft'))
check('不使用 emoji / 箭头字符作为功能图标', !/[▸▾✓✔→←↑↓●•]|[\u{1F300}-\u{1FAFF}]/u.test(source))
check('不使用 9/10/11px 字号', !/font-size:\s*(9|10|11)(\.\d+)?px/.test(source))
check('桌面最小字号 12px（--du-fs-xs 对应）', /font-size:\s*12px/.test(source))
check('不使用 native select / date input', !/<select|<input[^>]*type=["']date/.test(source))
check('不使用原生 window.confirm 做覆盖确认', !source.includes('window.confirm'))
check('危险按钮使用红色阴影（不使用品牌蓝）', source.includes('rgba(255,66,69,.28)'))

// ---- 覆盖配置确认弹窗（Confirm：遮罩 + 360px 卡片）
const modalView = renderTab('config', true)
check('确认弹窗遮罩', modalView.classNames.includes('sd-modal-overlay'))
check('确认弹窗卡片', modalView.classNames.includes('sd-modal'))
checkText(modalView, '确认弹窗·标题', '覆盖当前配置？')
checkText(modalView, '确认弹窗·说明', '覆盖当前 部门配置.json')
checkText(modalView, '确认弹窗·取消', '取消')
checkText(modalView, '确认弹窗·危险确认', '覆盖并重置')

// ---- 空 / 错误态（Empty State 8 类规范：网络异常 → 警告色 + 重试）
const errorView = renderTab('team', false, { data: null, loading: false, error: 'EACCES: permission denied' })
check('错误态使用 EmptyState', errorView.classNames.includes('sd-empty') && errorView.classNames.includes('sd-empty-icon is-warning'))
checkText(errorView, '错误态·标题', '工作台数据读取失败')
checkText(errorView, '错误态·说明', '请检查数据目录配置后重试')
checkText(errorView, '错误态·重试按钮', '重试')

// ---- 加载态：骨架屏（不是 Empty State）
const loadingView = renderTab('team', false, { data: null, loading: true, error: '' })
check('加载态为 shimmer 骨架屏', loadingView.classNames.includes('sd-skeleton') && !loadingView.classNames.includes('sd-empty'))

console.log(`\n渲染节点: ${teamView.tags.length} 个元素 / ${teamView.texts.length} 段文本`)
console.log(failed === 0 ? 'ALL PASS' : `${failed} FAILED`)
process.exit(failed === 0 ? 0 : 1)
