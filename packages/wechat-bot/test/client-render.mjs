/**
 * 客户端渲染冒烟测试（不需要浏览器、不需要安装 React）。
 *
 * 做法：用 vm 加载 client.js，喂一个假 React（createElement / useState / useRef / useCallback / useEffect），
 * 拿到注册到 main 的面板组件，用贴近 Host `buildState()` 的 fixture 渲染组件树，检查：
 *   1. 主面板可渲染：连接状态 / 扫码登录 / 回答预设 / 失败记录 / 测试推送 / 账号 / 作者 / 最近消息
 *   2. 加载 / 错误 / 空态 / 确认弹窗 / 行内反馈的分区与文案
 *   3. 自绘下拉的 ARIA、选中态、禁用态（无 native select）
 *   4. MindLink v2.0 设计规范落地：Token、作用域、字体、动效、无左侧色条 / emoji、最小字号
 */

import fs from 'node:fs'
import vm from 'node:vm'

const source = fs.readFileSync(new URL('../client.js', import.meta.url), 'utf8')

let failed = 0
function check(label, ok) {
  if (!ok) failed += 1
  console.log(`${ok ? 'PASS' : 'FAIL'} ${label}`)
}

// ------------------------------------------------------------------ fixture
const now = Date.now()

const BASE_STATE = {
  ok: true,
  plugin: { name: '@mindlink-ai/dsh-wechat-bot', version: '2.1.0' },
  connection: { state: 'online', error: '', since: now - 60000 },
  account: {
    botId: 'bot@im.bot',
    userId: 'u-123',
    baseUrl: 'https://ilink.example',
    savedAt: new Date(now - 3600000).toISOString(),
    userIdConfigured: true,
  },
  qr: { url: '', ts: 0, active: false, hasQr: false, dataUrl: '' },
  counters: { received: 12, sent: 5, failed: 1 },
  failureCount: 2,
  lastPush: { at: now - 120000, ok: true, error: '', chunks: 2, chars: 1800 },
  recent: [{ at: now - 300000, text: '帮我看一下今天的日报' }],
  settings: {
    mode: 'poll',
    maxChars: 1800,
    autoStart: true,
    targetUserId: 'u-123',
    chatForward: true,
    chatSessionId: 'sess-1',
    agentPreset: '',
    permissionPreset: 'workspace-write',
    model: { provider: 'deepseek', model: 'deepseek-chat' },
    stream: { enabled: true, progressEveryMs: 25000, minChars: 12, ack: '' },
    bindingVersion: 2,
  },
  session: { id: 'sess-1', agentPreset: '', model: 'deepseek-chat', permission: 'workspace-write', cwd: 'E:\\Administrator\\Documents' },
  preset: { configured: '', resolved: 'standard', followDefault: true },
  presets: [
    { id: 'standard', name: '标准助手', isDefault: true, broken: '' },
    { id: 'minimal', name: 'minimal', isDefault: false, broken: '' },
    { id: 'broken-one', name: '坏预设', isDefault: false, broken: 'load error' },
  ],
  web: { registered: true },
  updatedAt: now,
}

const BASE_FAILURES = [
  {
    id: 'f1',
    at: now - 60000,
    startedAt: now - 65000,
    agent: { label: '面板手动推送' },
    error: 'not_online',
    message: '连接失效',
    chunksSent: 0,
    chars: 12,
    content: '日报推送测试内容',
    truncated: false,
    file: '',
  },
  {
    id: 'f2',
    at: now - 300000,
    startedAt: now - 310000,
    agent: { label: '战略企划部负责人（strategy-lead）' },
    error: 'send_failed',
    message: 'timeout',
    chunksSent: 2,
    chars: 5000,
    content: '很长的日报内容',
    truncated: true,
    file: 'runs/weekly/周报.md',
  },
]

function makeState(patch = {}) {
  const next = { ...BASE_STATE, ...patch }
  next.connection = { ...BASE_STATE.connection, ...(patch.connection || {}) }
  next.account = { ...BASE_STATE.account, ...(patch.account || {}) }
  next.qr = { ...BASE_STATE.qr, ...(patch.qr || {}) }
  next.counters = { ...BASE_STATE.counters, ...(patch.counters || {}) }
  next.settings = { ...BASE_STATE.settings, ...(patch.settings || {}) }
  next.stream = next.settings.stream
  return next
}

// ------------------------------------------------------------------ 假 React
let frameStack = []
let rootStates = []

const fakeReact = {
  createElement(type, props, ...children) {
    const merged = { ...(props || {}) }
    const flat = children.flat(Infinity).filter((c) => c !== null && c !== undefined && c !== false)
    if (flat.length) merged.children = flat.length === 1 ? flat[0] : flat
    return { type, props: merged }
  },
  useState(initial) {
    const frame = frameStack[frameStack.length - 1]
    const index = frame ? frame.cursor++ : 0
    let value
    if (frame && frame.states && index < frame.states.length) value = frame.states[index]
    else value = typeof initial === 'function' ? initial() : initial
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
let sidebarComponent = null

const fakeCtx = {
  effect(fn) {
    const disposer = fn()
    if (typeof disposer === 'function') disposer()
  },
  logger: { warn: (...args) => console.warn('  [warn]', ...args), info: () => {} },
  slots: {
    inject(name, callback) {
      callback()
    },
    register(options, component) {
      registered.push({ name: options.name, id: options.id || options.key, order: options.order })
      if (options.name === 'main') panelComponent = component
      if (options.name === 'sidebar.panellist') sidebarComponent = component
      return () => {}
    },
  },
}

const sandbox = {
  window: {
    __ModuleLoader__: {
      load(def) {
        sandbox.__def = def
      },
    },
    addEventListener() {},
    removeEventListener() {},
    matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
    requestAnimationFrame: () => 0,
    cancelAnimationFrame() {},
  },
  console,
  navigator: { clipboard: { writeText: async () => {} } },
  document: { activeElement: null, addEventListener() {}, removeEventListener() {}, body: { appendChild() {}, removeChild() {} } },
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
check('module id 正确', Boolean(def) && def.id === '@mindlink-ai/dsh-wechat-bot')
const mod = def.factory((name) => {
  if (name === 'react') return fakeReact
  throw new Error(`unexpected require(${name})`)
})
mod.apply(fakeCtx)

check('注册 sidebar.panellist:wechat-bot', registered.some((r) => r.name === 'sidebar.panellist' && r.id === 'wechat-bot'))
check('注册 main:wechat-bot', registered.some((r) => r.name === 'main' && r.id === 'wechat-bot'))
check('侧边栏入口可渲染为内联 SVG', Boolean(sidebarComponent) && sidebarComponent({ size: 16 }).type === 'svg')

// ------------------------------------------------------------------ 渲染 & 收集
function plainText(node) {
  if (node === null || node === undefined || node === false) return ''
  if (Array.isArray(node)) return node.map(plainText).join('')
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (typeof node !== 'object' || !node.type) return ''
  if (node.type === 'style') return ''
  if (typeof node.type === 'function') {
    frameStack.push({ root: false, states: null, cursor: 0 })
    let out
    try {
      out = node.type(node.props || {})
    } finally {
      frameStack.pop()
    }
    return plainText(out)
  }
  return plainText(node.props ? node.props.children : undefined)
}

function collect(tree) {
  const texts = []
  const tags = []
  const classNames = []
  const elements = []
  const sections = []
  const sectionStack = []

  function walk(node) {
    if (node === null || node === undefined || node === false) return
    if (Array.isArray(node)) {
      node.forEach(walk)
      return
    }
    if (typeof node === 'string' || typeof node === 'number') {
      const value = String(node)
      texts.push(value)
      for (const section of sectionStack) section.text.push(value)
      return
    }
    if (!node || typeof node !== 'object') return
    const { type, props } = node
    if (typeof type === 'function') {
      frameStack.push({ root: false, states: childStatesFor(type), cursor: 0 })
      let out
      try {
        out = type(props || {})
      } finally {
        frameStack.pop()
      }
      walk(out)
      return
    }
    if (typeof type === 'string') tags.push(type)
    if (type === 'style') return
    const safeProps = props || {}
    const entry = { tag: type, props: safeProps }
    if (type === 'button' || type === 'a' || type === 'summary' || safeProps.role === 'option') {
      entry.label = plainText(safeProps.children)
    }
    elements.push(entry)
    const cls = typeof safeProps.className === 'string' ? safeProps.className : ''
    if (cls) classNames.push(cls)
    const tokens = cls.split(/\s+/)
    const isCard = tokens.includes('wb-card')
    if (isCard) sectionStack.push({ cls, text: [] })
    walk(safeProps.children)
    if (isCard) sections.push(sectionStack.pop())
  }

  walk(tree)
  return {
    text: texts.join('\n'),
    texts,
    tags,
    classNames,
    classes: classNames.flatMap((c) => c.split(/\s+/)).filter(Boolean),
    elements,
    sections,
  }
}

let childStates = {}

function childStatesFor(type) {
  const list = childStates && childStates[type.name]
  return Array.isArray(list) ? list : null
}

const PANEL_STATE_ORDER = ['state', 'error', 'busy', 'notice', 'testText', 'copied', 'failures', 'failuresError', 'confirmClear', 'refreshing']

function renderPanel(overrides = {}, children = {}) {
  const values = {
    state: BASE_STATE,
    error: '',
    busy: '',
    notice: '',
    testText: '这是一条来自 DSH 微信 bot 的测试消息',
    copied: false,
    failures: BASE_FAILURES,
    failuresError: '',
    confirmClear: false,
    refreshing: false,
    ...overrides,
  }
  rootStates = PANEL_STATE_ORDER.map((key) => values[key])
  childStates = children
  frameStack = [{ root: true, states: rootStates, cursor: 0 }]
  let tree
  try {
    tree = panelComponent()
  } finally {
    frameStack = []
  }
  // 根组件里可能多次调用同一子组件；childStates 在 collect 中按组件名复用。
  return collect(tree)
}

// ------------------------------------------------------------------ 断言工具
function checkText(view, label, needle) {
  check(`${label}: ${needle}`, view.text.includes(needle))
}
function hasClass(view, token) {
  return view.classes.includes(token)
}
function elementsByClass(view, token) {
  return view.elements.filter((e) => (e.props.className || '').split(/\s+/).includes(token))
}
function sectionText(view, title) {
  const section = view.sections.find((s) => s.text.join('\n').includes(title))
  return section ? section.text.join('\n') : ''
}
function findButton(view, label) {
  return view.elements.find((e) => e.tag === 'button' && e.label === label)
}
function findAlert(view) {
  return elementsByClass(view, 'wb-alert')[0]
}
function alertTone(view) {
  const alert = findAlert(view)
  if (!alert) return ''
  const cls = alert.props.className || ''
  const match = cls.match(/wb-alert--(\w+)/)
  return match ? match[1] : ''
}

// ------------------------------------------------------------------ 1. 主面板（在线、无二维码）
const view = renderPanel()

checkText(view, '页标题', '微信 bot')
checkText(view, '副标题', '通过微信官方 iLink（ClawBot）通道连接你的个人微信')
checkText(view, '顶栏-品牌', '思链科技')
checkText(view, '顶栏-状态', '在线')
checkText(view, 'hero-bot', 'bot bot@im.bot')
checkText(view, 'KPI-收到', '收到消息')
checkText(view, 'KPI-已发送', '已发送')
checkText(view, 'KPI-推送失败', '推送失败')
checkText(view, 'KPI-说明', '失败记录已自动留存')
checkText(view, '连接状态卡', '连接状态')
checkText(view, '连接-状态行', '状态：在线（online）')
checkText(view, '连接-最近推送', '最近推送：')
checkText(view, '连接-最近推送结果', '成功（2 条 / 1800 字）')
checkText(view, '连接-会话转发', '会话转发：开启（sess-1）')
checkText(view, '连接-专用会话', '专用会话：预设 部署默认 · 模型 deepseek-chat · 权限 workspace-write')
checkText(view, '连接-进度回传', '进度回传：按步骤流式（静默 25s 回进度）')
checkText(view, '连接-微信指令', '微信指令：/help /status /login /logout /recent /news /new')
checkText(view, '连接-登录按钮', '开始 / 刷新登录')
checkText(view, '连接-退出按钮', '退出登录')
check('无二维码时不渲染「换一个二维码」', !findButton(view, '换一个二维码'))
check('无二维码时不渲染扫码登录卡', !view.text.includes('扫码登录'))

checkText(view, '回答预设卡', '回答预设')
checkText(view, '预设-当前生效', '当前生效：跟随 DSH 默认')
checkText(view, '预设-当前生效后缀', '· 跟随 DSH 默认')
check('预设-触发器显示跟随默认', Boolean(findButton(view, '跟随 DSH 默认预设')))
const selectTrigger = findButton(view, '跟随 DSH 默认预设')
check('预设-触发器 ARIA', Boolean(selectTrigger) && selectTrigger.props.role === 'combobox' && selectTrigger.props['aria-haspopup'] === 'listbox' && selectTrigger.props['aria-expanded'] === false)
check('预设-触发器 aria-controls', Boolean(selectTrigger) && selectTrigger.props['aria-controls'] === 'wb-preset-select-listbox')
check('预设-触发器未禁用', Boolean(selectTrigger) && selectTrigger.props.disabled === false)
check('预设-下拉未展开时无 listbox', !view.elements.some((e) => e.props.role === 'listbox'))
check('预设-有预设时不显示空提示', !view.text.includes('暂无可选预设'))

checkText(view, '测试推送卡', '测试推送')
checkText(view, '测试推送-说明', '推送到你本人的微信（1:1 会话）')
checkText(view, '测试推送-标签', '消息内容')
const textarea = view.elements.find((e) => e.tag === 'textarea')
check('测试推送-文本框值', Boolean(textarea) && textarea.props.value === '这是一条来自 DSH 微信 bot 的测试消息')
check('测试推送-文本框 class', Boolean(textarea) && textarea.props.className === 'wb-textarea')
check('测试推送-默认发送按钮可用', Boolean(findButton(view, '发送到微信')) && findButton(view, '发送到微信').props.disabled === false)

checkText(view, '失败记录标题含数量', '推送失败记录（2）')
checkText(view, '失败记录-说明', '只要推送失败（未登录、连接失效、没有会话凭证、发送失败）')
checkText(view, '失败记录-来源1', '面板手动推送')
checkText(view, '失败记录-原因1', 'not_online · 连接失效')
checkText(view, '失败记录-展开文案1', '查看发送内容（12 字）')
checkText(view, '失败记录-内容1', '日报推送测试内容')
checkText(view, '失败记录-来源2', '战略企划部负责人（strategy-lead）')
checkText(view, '失败记录-原因2', 'send_failed · timeout')
checkText(view, '失败记录-已发片数', '（已发出 2 片后才失败）')
checkText(view, '失败记录-文件', '文件：runs/weekly/周报.md')
checkText(view, '失败记录-截断提示', '内容过长，仅保留前 4000 字。')
checkText(view, '失败记录-清空按钮', '清空记录')
check('失败记录使用 details/summary 展开', view.tags.filter((t) => t === 'details').length === 2 && view.tags.filter((t) => t === 'summary').length === 2)

checkText(view, '账号信息卡', '账号信息')
checkText(view, '账号-bot ID 标签', 'bot ID')
checkText(view, '账号-bot ID 值', 'bot@im.bot')
checkText(view, '账号-用户 ID 标签', '用户 ID')
checkText(view, '账号-用户 ID 值', 'u-123')
checkText(view, '账号-网关', 'https://ilink.example')
checkText(view, '账号-登录时间', '登录时间')

checkText(view, '作者信息卡', '作者信息')
checkText(view, '作者', '思链科技（MindLink）')
checkText(view, '插件包名', '@mindlink-ai/dsh-wechat-bot')
checkText(view, '插件版本', 'v2.1.0')
checkText(view, '通道说明', '微信官方 iLink（ClawBot）')
checkText(view, '许可', 'MIT · 反馈与定制请联系插件维护者')

checkText(view, '最近消息标题含数量', '最近收到的消息（1）')
checkText(view, '最近消息内容', '帮我看一下今天的日报')
check('最近消息列表存在', hasClass(view, 'wb-msg-list'))

// ---- 布局与基础结构
check('根容器 wb-root', hasClass(view, 'wb-root'))
check('顶栏 64px 结构 wb-topbar', hasClass(view, 'wb-topbar'))
check('内部滚动容器 wb-scroll', hasClass(view, 'wb-scroll'))
check('页头 wb-hero + 32px 标题类', hasClass(view, 'wb-hero') && hasClass(view, 'wb-h1'))
check('KPI 三张', elementsByClass(view, 'wb-kpi').length === 3)
check('工作台两栏 wb-grid', hasClass(view, 'wb-grid') && hasClass(view, 'wb-col-main') && hasClass(view, 'wb-col-side'))
check('主栏卡片：连接 / 失败 / 最近', sectionText(view, '连接状态').length > 0 && sectionText(view, '推送失败记录').length > 0 && sectionText(view, '最近收到的消息').length > 0)
check('侧栏卡片：预设 / 推送 / 账号 / 作者', sectionText(view, '回答预设').length > 0 && sectionText(view, '测试推送').length > 0 && sectionText(view, '账号信息').length > 0 && sectionText(view, '作者信息').length > 0)
check('按钮全部 type=button', view.elements.filter((e) => e.tag === 'button').every((e) => e.props.type === 'button'))
check('图标 SVG 全部无填充 + currentColor + aria-hidden', view.elements.filter((e) => e.tag === 'svg').every((e) => e.props.fill === 'none' && e.props.stroke === 'currentColor' && String(e.props['aria-hidden']) === 'true'))
check('图标为 2px 描边（默认）', view.elements.filter((e) => e.tag === 'svg' && e.props.width === 16).every((e) => e.props.strokeWidth === 2 || e.props.strokeWidth === 2.5 || e.props.strokeWidth === 3.2))
check('无横向滚动容器 style 注入', !view.elements.some((e) => e.props.style && String(e.props.style).includes('overflowY')))
check('默认无行内 Alert', elementsByClass(view, 'wb-alert').length === 0)
check('含下拉的卡片带 wb-card--menu', elementsByClass(view, 'wb-card--menu').length === 1 && sectionText(view, '回答预设').length > 0)
const labelledSections = view.elements.filter((e) => e.tag === 'section' && e.props['aria-labelledby'])
check('各卡片 aria-labelledby 均指向存在的标题 id', labelledSections.length === 7 && labelledSections.every((s) => view.elements.some((e) => e.tag === 'h2' && e.props.id === s.props['aria-labelledby'])))

// ------------------------------------------------------------------ 2. 自绘下拉展开
const openView = renderPanel({}, { DropdownSelect: [true, 1] })
const openTrigger = findButton(openView, '跟随 DSH 默认预设')
check('下拉展开-aria-expanded=true', Boolean(openTrigger) && openTrigger.props['aria-expanded'] === true)
check('下拉展开-触发器和选中态类', Boolean(openTrigger) && (openTrigger.props.className || '').includes('is-open'))
check('下拉展开-aria-activedescendant', Boolean(openTrigger) && openTrigger.props['aria-activedescendant'] === 'wb-preset-select-option-1')
const listbox = openView.elements.find((e) => e.props.role === 'listbox')
check('下拉面板 listbox 存在', Boolean(listbox) && listbox.props.id === 'wb-preset-select-listbox')
const options = openView.elements.filter((e) => e.props.role === 'option')
check('下拉选项数（默认 + 3 个预设）', options.length === 4)
checkText(openView, '下拉-默认项', '跟随 DSH 默认预设')
checkText(openView, '下拉-预设名+id+默认', '标准助手（standard） · 默认')
checkText(openView, '下拉-同 id 预设', 'minimal')
checkText(openView, '下拉-坏预设标记', '坏预设（broken-one） · 加载失败')
const optionLabels = options.map((o) => o.label)
check('下拉选项标签', optionLabels[0] === '跟随 DSH 默认预设' && optionLabels[1] === '标准助手（standard） · 默认' && optionLabels[2] === 'minimal' && optionLabels[3] === '坏预设（broken-one） · 加载失败')
check('下拉-当前选中项 aria-selected', options[0].props['aria-selected'] === true && options[1].props['aria-selected'] === false)
check('下拉-选中项样式类', (options[0].props.className || '').includes('is-selected'))
check('下拉-键盘高亮项样式类', (options[1].props.className || '').includes('is-active'))
check('下拉-选中项含对勾图标', plainText(options[0].props.children).includes('跟随 DSH 默认预设') && options[0].props.children.some((c) => c && c.props && c.props.className === 'wb-select-check'))

// 选中某个预设时的触发器文案
const selectedState = makeState({
  settings: { agentPreset: 'standard' },
  session: { id: 'sess-1', agentPreset: 'standard', model: 'deepseek-chat', permission: 'workspace-write' },
  preset: { configured: 'standard', resolved: 'standard', followDefault: false },
})
const selectedView = renderPanel({ state: selectedState })
checkText(selectedView, '预设-已选触发器文案', '标准助手（standard） · 默认')
checkText(selectedView, '预设-已选当前生效', '当前生效：standard')
checkText(selectedView, '预设-已选已配置后缀', '· 已配置 standard')
const selectedTrigger = findButton(selectedView, '标准助手（standard） · 默认')
check('预设-已选触发器未展开', Boolean(selectedTrigger) && selectedTrigger.props['aria-expanded'] === false)

// 预设列表为空：触发器禁用 + 空提示
const noPresetsState = makeState({ presets: [] })
const noPresetsView = renderPanel({ state: noPresetsState })
const noPresetsTrigger = findButton(noPresetsView, '跟随 DSH 默认预设')
check('预设为空-触发器禁用', Boolean(noPresetsTrigger) && noPresetsTrigger.props.disabled === true)
checkText(noPresetsView, '预设为空-提示', '暂无可选预设（agentPresets 服务不可用或未注册任何预设）')

// ------------------------------------------------------------------ 3. 扫码登录（二维码图片 / 仅链接）
const qrState = makeState({
  qr: { url: 'https://ilink.example/qr?t=1', ts: now, active: true, hasQr: true, dataUrl: 'data:image/png;base64,AAAA' },
})
const qrView = renderPanel({ state: qrState })
checkText(qrView, '扫码登录卡', '扫码登录')
checkText(qrView, '扫码说明（二维码）', '用手机微信扫描下方二维码确认登录（二维码约 2 分钟自动更换）。')
const qrImg = qrView.elements.find((e) => e.tag === 'img')
check('二维码仍用 img 渲染', Boolean(qrImg) && qrImg.props.src === 'data:image/png;base64,AAAA' && qrImg.props.alt === '微信登录二维码')
check('二维码图片容器 wb-qr-frame', hasClass(qrView, 'wb-qr-frame') && hasClass(qrView, 'wb-qr-img'))
checkText(qrView, '二维码链接文本', 'https://ilink.example/qr?t=1')
check('二维码-复制链接按钮', Boolean(findButton(qrView, '复制链接')))
checkText(qrView, '二维码-新标签页打开', '在新标签页打开')
const openLink = qrView.elements.find((e) => e.tag === 'a')
check('二维码-新标签页锚点属性', Boolean(openLink) && openLink.props.href === 'https://ilink.example/qr?t=1' && openLink.props.target === '_blank' && openLink.props.rel === 'noreferrer')
check('二维码-取消登录按钮', Boolean(findButton(qrView, '取消登录')))
check('二维码-换一个二维码按钮', Boolean(findButton(qrView, '换一个二维码')))
const toast = elementsByClass(qrView, 'wb-anchored-toast')[0]
check('复制反馈-锚点 Toast 默认隐藏（aria-hidden）', Boolean(toast) && toast.props['aria-hidden'] === 'true' && !(toast.props.className || '').includes('is-show'))

const copiedView = renderPanel({ state: qrState, copied: true })
check('复制反馈-按钮文案已复制', Boolean(findButton(copiedView, '已复制')))
const copiedToast = elementsByClass(copiedView, 'wb-anchored-toast')[0]
check('复制反馈-锚点 Toast 显示', Boolean(copiedToast) && (copiedToast.props.className || '').includes('is-show') && copiedToast.props['aria-hidden'] === undefined)
checkText(copiedView, '复制反馈-Toast 文案', '已复制到剪贴板')
const toastIcon = elementsByClass(copiedView, 'wb-toast-icon')[0]
check('复制反馈-Toast 圆形图标 + 白色粗描边', Boolean(toastIcon) && toastIcon.props.children && copiedView.elements.some((e) => e.tag === 'svg' && e.props.strokeWidth === 3.2))

const linkOnlyState = makeState({ qr: { url: 'https://ilink.example/qr?t=2', ts: now, active: true, hasQr: false, dataUrl: '' } })
const linkOnlyView = renderPanel({ state: linkOnlyState })
checkText(linkOnlyView, '扫码说明（仅链接）', '用手机微信打开下方链接并确认登录（二维码约 2 分钟过期）。')
check('仅链接时不渲染二维码图片', !linkOnlyView.elements.some((e) => e.tag === 'img'))

// ------------------------------------------------------------------ 4. 空态
const emptyView = renderPanel({ state: makeState({ recent: [] }), failures: [] })
checkText(emptyView, '失败空态标题', '暂无推送失败记录')
checkText(emptyView, '失败空态描述', '推送失败时会自动记录来源、发送内容与失败原因，最多保留最近 50 条。')
check('失败空态为 72px 图标容器 + 成功态底色', hasClass(emptyView, 'wb-empty') && hasClass(emptyView, 'wb-empty-icon') && hasClass(emptyView, 'is-success'))
check('失败为空时标题不带数量', emptyView.text.includes('推送失败记录') && !emptyView.text.includes('推送失败记录（'))
check('失败为空时无清空按钮', !findButton(emptyView, '清空记录'))
checkText(emptyView, '最近消息空态标题', '暂无最近消息')
checkText(emptyView, '最近消息空态描述', '给机器人发一条消息后，这里会显示记录并刷新推送上下文。')
checkText(emptyView, '最近消息空态 CTA', '去测试推送')
check('两处空态均使用 wb-empty', elementsByClass(emptyView, 'wb-empty').length === 2)
checkText(emptyView, '最近消息标题（0）', '最近收到的消息（0）')

// 失败记录读取错误
const failuresErrorView = renderPanel({ failuresError: 'boom' })
checkText(failuresErrorView, '失败记录读取错误', '读取失败记录出错：boom')
check('失败记录读取错误为 danger Alert', alertTone(failuresErrorView) === 'danger')

// 未登录：账号提示 + 退出按钮禁用
const offlineState = makeState({
  connection: { state: 'unpaired', error: '' },
  account: { botId: '', userId: '', baseUrl: '', savedAt: 0 },
})
const offlineView = renderPanel({ state: offlineState })
checkText(offlineView, '未登录-顶栏状态', '未登录')
checkText(offlineView, '未登录-账号提示', '尚未登录。点上面的「开始 / 刷新登录」，然后用手机微信扫码确认。')
check('未登录-账号提示使用 wb-hint', hasClass(offlineView, 'wb-hint'))
const logoutButton = findButton(offlineView, '退出登录')
check('未登录-退出登录禁用', Boolean(logoutButton) && logoutButton.props.disabled === true)
checkText(offlineView, '未登录-连接状态行', '状态：未登录（unpaired）')

// 连接异常：错误用行内 Alert
const connErrorState = makeState({ connection: { state: 'error', error: 'socket closed' } })
const connErrorView = renderPanel({ state: connErrorState })
checkText(connErrorView, '连接异常-状态行', '状态：连接异常（error）')
check('连接异常-错误信息显示', sectionText(connErrorView, '连接状态').includes('socket closed'))
check('连接异常-顶栏状态标签', connErrorView.text.includes('连接异常'))

// 最近推送失败文案
const pushFailState = makeState({ lastPush: { at: now - 5000, ok: false, error: 'no_context', chunks: 0, chars: 0 } })
checkText(renderPanel({ state: pushFailState }), '最近推送失败文案', '失败（no_context）')

// ------------------------------------------------------------------ 5. 行内反馈分区与语义
const loginNotice = renderPanel({ notice: '开始登录：完成' })
check('登录反馈位于连接状态卡', sectionText(loginNotice, '连接状态').includes('开始登录：完成'))
check('登录反馈为 success Alert', alertTone(loginNotice) === 'success' && sectionText(loginNotice, '回答预设').includes('开始登录：完成') === false)
checkText(loginNotice, '登录反馈图标为 check-circle（渲染存在）', '开始登录：完成')

const loginFailNotice = renderPanel({ notice: '开始登录：404 Not Found' })
check('登录失败反馈为 danger Alert', alertTone(loginFailNotice) === 'danger')
check('登录失败反馈位于连接状态卡', sectionText(loginFailNotice, '连接状态').includes('开始登录：404 Not Found'))

const pushNotice = renderPanel({ notice: '已发送到微信（1 条 / 5 字）' })
check('推送反馈位于测试推送卡', sectionText(pushNotice, '测试推送').includes('已发送到微信（1 条 / 5 字）'))
check('推送成功反馈为 success Alert', alertTone(pushNotice) === 'success')

const pushFailNotice = renderPanel({ notice: '发送失败：not_online · 连接失效' })
check('推送失败反馈为 danger Alert', alertTone(pushFailNotice) === 'danger')
check('推送失败反馈位于测试推送卡', sectionText(pushFailNotice, '测试推送').includes('发送失败：not_online · 连接失效'))

const presetNotice = renderPanel({ notice: '切换预设：完成' })
check('预设反馈位于回答预设卡', sectionText(presetNotice, '回答预设').includes('切换预设：完成'))
check('预设反馈为 success Alert', alertTone(presetNotice) === 'success')

const clearNotice = renderPanel({ notice: '推送失败记录已清空' })
check('清空反馈位于失败记录卡', sectionText(clearNotice, '推送失败记录').includes('推送失败记录已清空'))
check('清空反馈为 success Alert', alertTone(clearNotice) === 'success')

const qrFailNotice = renderPanel({ state: qrState, notice: '复制失败，请手动选中链接复制' })
check('复制失败反馈位于扫码登录卡', sectionText(qrFailNotice, '扫码登录').includes('复制失败，请手动选中链接复制'))
check('复制失败反馈为 danger Alert', alertTone(qrFailNotice) === 'danger')

const pageNotice = renderPanel({ notice: '页面级提示' })
check('未匹配分区时落到页面级 Alert', alertTone(pageNotice) === 'info' && pageNotice.text.includes('页面级提示'))

const staleQrNotice = renderPanel({ notice: '复制失败，请手动选中链接复制' })
check('二维码卡片消失后复制失败提示退回页面级', alertTone(staleQrNotice) === 'danger' && staleQrNotice.text.includes('复制失败，请手动选中链接复制'))

// 状态读取失败（已有数据时轮询失败）
const pollErrorView = renderPanel({ error: '503 Service Unavailable' })
checkText(pollErrorView, '轮询失败提示', '读取状态失败：503 Service Unavailable')
check('轮询失败 Alert 带重试按钮', alertTone(pollErrorView) === 'danger' && Boolean(findButton(pollErrorView, '重试')))

// 忙碌态：按钮 loading / disabled / spinner
const busySendView = renderPanel({ busy: 'send' })
const sendingButton = findButton(busySendView, '发送中…')
check('发送中-按钮文案与 loading', Boolean(sendingButton) && sendingButton.props.disabled === true && sendingButton.props['aria-busy'] === true)
check('发送中-按钮含 spinner', hasClass(busySendView, 'wb-spinner'))
const busyTrigger = findButton(busySendView, '跟随 DSH 默认预设')
check('发送中-预设下拉禁用', Boolean(busyTrigger) && busyTrigger.props.disabled === true)

const busyClearView = renderPanel({ busy: 'clear-failures' })
const clearingButton = findButton(busyClearView, '清空中…')
check('清空中-按钮文案与禁用', Boolean(clearingButton) && clearingButton.props.disabled === true && clearingButton.props['aria-busy'] === true)

const blankTextView = renderPanel({ testText: '   ' })
const blankSend = findButton(blankTextView, '发送到微信')
check('消息为空-发送按钮禁用', Boolean(blankSend) && blankSend.props.disabled === true)

const refreshingView = renderPanel({ refreshing: true })
const refreshingButton = findButton(refreshingView, '刷新中…')
check('刷新中-顶栏按钮 loading', Boolean(refreshingButton) && refreshingButton.props['aria-busy'] === true && refreshingButton.props.disabled === true)

// ------------------------------------------------------------------ 6. 确认弹窗（替代 window.confirm）
const modalView = renderPanel({ confirmClear: true })
const overlay = elementsByClass(modalView, 'wb-modal-overlay')[0]
const modal = elementsByClass(modalView, 'wb-modal')[0]
check('确认弹窗遮罩存在', Boolean(overlay))
check('确认弹窗卡片存在', Boolean(modal))
check('确认弹窗 role=dialog / aria-modal', Boolean(modal) && modal.props.role === 'dialog' && modal.props['aria-modal'] === 'true')
check('确认弹窗 aria-labelledby / describedby', Boolean(modal) && modal.props['aria-labelledby'] === 'wb-confirm-title' && modal.props['aria-describedby'] === 'wb-confirm-desc')
checkText(modalView, '确认弹窗-标题', '清空推送失败记录')
checkText(modalView, '确认弹窗-说明', '确定清空全部推送失败记录？')
check('确认弹窗-取消按钮（autoFocus）', Boolean(findButton(modalView, '取消')) && findButton(modalView, '取消').props.autoFocus === true)
const confirmButton = findButton(modalView, '确认清空')
check('确认弹窗-危险实心按钮', Boolean(confirmButton) && (confirmButton.props.className || '').includes('wb-btn--danger') && !(confirmButton.props.className || '').includes('wb-btn--danger-ghost'))
check('确认弹窗-56px 图标容器', elementsByClass(modalView, 'wb-modal-icon').length === 1)
check('确认弹窗-图标 26px', modalView.elements.some((e) => e.tag === 'svg' && e.props.width === 26))
check('确认弹窗-无 native confirm', !source.includes('window.confirm'))
check('默认未打开确认弹窗', elementsByClass(view, 'wb-modal-overlay').length === 0)

// ------------------------------------------------------------------ 7. 加载态 / 错误态
const loadingView = renderPanel({ state: null, error: '' })
checkText(loadingView, '加载态文案', '正在读取微信 bot 状态…')
check('加载态为 shimmer 骨架屏', hasClass(loadingView, 'wb-skeleton') && hasClass(loadingView, 'wb-skel') && elementsByClass(loadingView, 'wb-skel').length >= 6)
check('加载态不使用空态', !hasClass(loadingView, 'wb-empty') && elementsByClass(loadingView, 'wb-empty').length === 0)
check('加载态 role=status', loadingView.elements.some((e) => e.props.role === 'status' && (e.props.className || '').includes('wb-skeleton')))
check('加载态顶栏仍在', hasClass(loadingView, 'wb-topbar'))

const errorView = renderPanel({ state: null, error: 'fetch failed' })
checkText(errorView, '错误态标题', '微信 bot 不可用')
checkText(errorView, '错误态说明', '暂时无法读取微信 bot 状态，请检查连接后重试。')
checkText(errorView, '错误态错误详情', '错误详情：fetch failed')
check('错误态重试按钮', Boolean(findButton(errorView, '重试')) && (findButton(errorView, '重试').props.className || '').includes('wb-btn--primary'))
check('错误态使用 warning 空态图标', elementsByClass(errorView, 'wb-empty-icon').some((e) => (e.props.className || '').includes('is-warning')))
check('错误态无 wb-alert（用 EmptyState）', elementsByClass(errorView, 'wb-alert').length === 0)

// ------------------------------------------------------------------ 8. 静态设计规范断言
const cssStart = source.indexOf('const CSS = `')
const cssEnd = source.indexOf('`', cssStart + 'const CSS = `'.length)
const css = cssStart >= 0 && cssEnd > cssStart ? source.slice(cssStart + 'const CSS = `'.length, cssEnd) : ''
check('可提取 CSS 块', css.length > 1000)

const requiredTokens = [
  '--du-brand: #3662EC',
  '--du-brand-hover: #4A74F0',
  '--du-brand-press: #2753D9',
  '--du-brand-bg: #EAEFFD',
  '--du-brand-tint: #F5F8FF',
  '--du-page-bg: #F7F9FD',
  '--du-card-bg: #FFFFFF',
  '--du-text-1: #0F1B3C',
  '--du-text-2: #3A4868',
  '--du-text-3: #6B7A9C',
  '--du-text-4: #9BA7C3',
  '--du-line: #E5EBF5',
  '--du-line-soft: #EEF2FA',
  '--du-success: #2DAC0C',
  '--du-danger: #FF4245',
  '--du-warning: #FF8F1F',
  '--du-sh-focus',
  '--du-sh-lg',
  '--du-sh-xl',
  '--du-dur-fast: 120ms',
  '--du-dur-normal: 200ms',
  '--du-dur-slow: 320ms',
  'Noto Sans SC',
  'Inter',
  'tabular-nums',
  'prefers-reduced-motion',
  'prefers-reduced-transparency',
  'backdrop-filter: blur',
  'animation: wb-shimmer 1.4s linear infinite',
  ':focus-visible',
  'border-radius: 12px',
  'border-radius: 999px',
  'max-width: 360px',
  'width: 56px; height: 56px',
  'rgba(255,66,69,.28)',
  'rgba(15,27,60,.35)',
]
for (const token of requiredTokens) check(`设计 Token / 规则：${token}`, css.includes(token) || source.includes(token))

check('不再引用宿主旧主题变量 --dsw-alias', !source.includes('--dsw-alias'))
check('不使用左侧装饰色条（无 border-left / borderLeft）', !/border-left\s*:/.test(source) && !source.includes('borderLeft'))
check('不使用 emoji / 箭头字符作为功能图标', !/[▸▾✓✔→←↑↓●•]|[\u{1F300}-\u{1FAFF}]/u.test(source))
const fontSizes = [...css.matchAll(/font-size:\s*([\d.]+)px/g)].map((m) => Number(m[1]))
check('CSS 中存在字号声明', fontSizes.length > 0)
check('桌面最小字号 >= 12px', fontSizes.every((n) => n >= 12))
check('无内联小字号', !/fontSize\s*:\s*(9|10|11)\b/.test(source))
check('不使用 native select / date input', !/<select|<input[^>]*type=["']date/.test(source))
check('不使用原生 window.confirm', !source.includes('window.confirm'))
check('危险按钮使用红色阴影', css.includes('rgba(255,66,69,.28)'))
check('主按钮 hover 使用 #4A74F0', css.includes('.wb-btn--primary:hover:not(:disabled) { background: var(--du-brand-hover)'))
check('主按钮 active 使用 #2753D9', css.includes('.wb-btn--primary:active:not(:disabled) { background: var(--du-brand-press)'))
check('模态使用 spring 入场 + 320ms', css.includes('animation: wb-modal-in var(--du-dur-slow) var(--du-ease-spring) both'))
check('动效默认 200ms ease-out', css.includes('animation: wb-rise var(--du-dur-normal) var(--du-ease-out) backwards'))
check('含下拉的卡片有层级保护（避免被后续卡片遮挡）', css.includes('.wb-card--menu { position: relative; z-index: 30; }') && (view.sections.find((s) => s.text.join('\n').includes('回答预设')) || { cls: '' }).cls.includes('wb-card--menu'))
check('CSS 花括号配对', (() => { let depth = 0; for (const ch of css) { if (ch === '{') depth += 1; else if (ch === '}') depth -= 1; if (depth < 0) return false } return depth === 0 })())
check('卡片 12px 圆角 + 微蓝阴影 token', css.includes('border-radius: 12px; box-shadow: var(--du-sh)'))
check('确认弹窗 backdrop blur + reduced-transparency 降级', css.includes('backdrop-filter: blur(8px)') && css.includes('backdrop-filter: none'))
check('下拉面板使用 --du-sh-lg 且可滚动', css.includes('.wb-select-panel {') && css.includes('max-height: 240px; overflow-y: auto') && css.includes('box-shadow: var(--du-sh-lg)'))
check('下拉选项 hover 用品牌 tint / 选中用品牌 bg', css.includes('.wb-select-option:hover, .wb-select-option.is-active { background: var(--du-brand-tint); }') && css.includes('.wb-select-option.is-selected { background: var(--du-brand-bg); color: var(--du-brand); font-weight: 500; }'))
check('下拉 chevron 展开旋转', css.includes('.wb-select-trigger.is-open .wb-select-caret { transform: rotate(180deg)'))
check('输入框 36px 高 + focus 品牌环', css.includes('height: 36px; padding: 0 12px; border-radius: 8px; border: 1px solid var(--du-line)') && css.includes('box-shadow: var(--du-sh-focus)'))
check('placeholder 使用 --du-text-4', css.includes('::placeholder { color: var(--du-text-4); }'))
check('侧栏入口图标为 2px 描边内联 SVG', source.includes('function WeChatBotIcon') && source.includes('strokeWidth: 2'))
check('空态 72px 容器 + 32px 图标', css.includes('width: 72px; height: 72px; border-radius: 16px') && source.includes("h(Icon, { name: icon, size: 32 })"))
check('Toast 圆形语义底 + 白色粗描边', css.includes('.wb-toast-icon { width: 24px; height: 24px; border-radius: 50%; background: var(--du-success); color: #fff;') && source.includes('strokeWidth: 3.2'))

// 所有 CSS 选择器必须以 .wb- 前缀作用域开头（允许 @media / @keyframes 与关键帧步进）
const scopeViolations = []
let inKeyframes = false
for (const raw of css.split('\n')) {
  const line = raw.trim()
  if (!line || line.startsWith('/*') || line.startsWith('*') || line.startsWith('*/') || line === '}') continue
  if (line.startsWith('@keyframes')) {
    inKeyframes = true
    continue
  }
  if (line.startsWith('@media')) continue
  if (line === '{') continue
  if (inKeyframes) {
    if (line.startsWith('from') || line.startsWith('to') || /^\d+%/.test(line)) continue
    if (line.startsWith('.wb-')) {
      inKeyframes = false
    } else if (line.startsWith('}')) {
      continue
    }
  }
  if (!line.includes('{')) continue
  const selector = line.slice(0, line.indexOf('{')).trim()
  if (!selector) continue
  for (const part of selector.split(',')) {
    const one = part.trim()
    if (!one) continue
    if (!one.startsWith('.wb-')) scopeViolations.push(one)
  }
}
check(`CSS 选择器全部以 .wb- 作用域开头${scopeViolations.length ? `（违规：${scopeViolations.join(' | ')}）` : ''}`, scopeViolations.length === 0)
check('CSS 不包含宿主或其他插件前缀选择器', !/\.(sd|nm|td|sw|mpb|cw)-/.test(css))

// 页面不出现 window.confirm 的旧实现痕迹
check('旧内联样式 token 已移除', !source.includes('--dsw-alias-') && !source.includes('MUTED') && !source.includes('primaryButton'))

// ------------------------------------------------------------------ 汇总
console.log(`\n主面板渲染元素: ${view.elements.length} 个 / 文本 ${view.texts.length} 段；卡片 ${view.sections.length} 张`)
console.log(failed === 0 ? 'ALL PASS' : `${failed} FAILED`)
process.exit(failed === 0 ? 0 : 1)
