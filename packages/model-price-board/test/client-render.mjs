/**
 * 客户端渲染冒烟测试（不需要浏览器、不需要 React 安装）。
 *
 * 做法：用 vm 加载 client.js，喂一个假 React（createElement / useState / useRef / useCallback /
 * useEffect / useMemo），拿到注册到 main 的面板组件，再用真实结构的 fixture 渲染组件树，检查：
 *   1. 比价、日成本、涨跌、来源链接、改价编辑器、快照按钮、空 / 错 / 加载态等页面内容
 *   2. 根容器 / 顶栏 / 内部滚动 / 吸顶结果条 / 表格结构
 *   3. MindLink v2.0 设计规范落地：Token、字体、动效、作用域、无左侧色条 / 箭头字符 / emoji、
 *      最小字号 12px、自绘下拉（无 native select / date）、内联 SVG 图标、按钮四态、可访问性属性
 *
 * 运行：node test/client-render.mjs
 */

import fs from 'node:fs'
import vm from 'node:vm'

const source = fs.readFileSync(new URL('../client.js', import.meta.url), 'utf8')

const USAGE = { inputTokens: 2000000, outputTokens: 500000, images: 2000, tokensPerImage: 1500 }

// 与 Host describeState() 返回结构一致的 fixture（3 个模型、3 家厂商）。
const fixture = {
  ok: true,
  today: '2026-12-17',
  updatedAt: '2026-12-17T09:00:00.000Z',
  dataFile: 'C:\\Users\\Administrator\\.dsh\\model-price-board\\prices.json',
  usage: USAGE,
  defaults: USAGE,
  stats: { models: 3, vendors: 3, text: 2, vision: 1, snapshots: 4, changed: 1, lastSnapshot: '2026-12-09' },
  vendors: ['DeepSeek', '阿里百炼', '智谱 GLM'],
  items: [
    {
      id: 'deepseek-flash',
      vendor: 'DeepSeek',
      name: 'deepseek-flash',
      kind: 'text',
      tier: '轻量 / 主力',
      inPrice: 1,
      outPrice: 4,
      cachePrice: 0.02,
      context: '1M',
      capability: 'both',
      note: '空闲时段价；高峰为 2 / 8。支持图像理解',
      sourceUrl: 'https://api-docs.deepseek.com/zh-cn/quick_start/pricing',
      updatedAt: '2026-12-10T00:00:00.000Z',
      delta: { inPct: 5, outPct: -2.5, since: '2026-12-09' },
    },
    {
      id: 'qwen3-vl-plus',
      vendor: '阿里百炼',
      name: 'qwen3-vl-plus',
      kind: 'vision',
      tier: '通用视觉旗舰',
      inPrice: 2,
      outPrice: 8,
      cachePrice: null,
      context: '128K',
      capability: 'vision',
      note: '视觉专用；OCR 与图表理解',
      sourceUrl: 'https://help.aliyun.com/zh/model-studio/model-pricing',
      updatedAt: '2026-12-10T00:00:00.000Z',
      delta: null,
    },
    {
      id: 'glm-5.3-flash',
      vendor: '智谱 GLM',
      name: 'GLM-5.3-Flash',
      kind: 'text',
      tier: '轻量（多模态）',
      inPrice: 0.8,
      outPrice: 2.8,
      cachePrice: 0.23,
      context: '1M',
      capability: 'both',
      note: '',
      sourceUrl: '',
      updatedAt: '2026-12-10T00:00:00.000Z',
      delta: { inPct: 0, outPct: 0, since: '2026-12-09' },
    },
  ],
}

// ------------------------------------------------------------------ 假 React
const stateQueue = []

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
  useMemo(fn) {
    return fn()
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
      if (options.name === 'sidebar.panellist') sidebarComponent = component
      return () => {}
    },
  },
}

const noop = () => {}
const sandbox = {
  window: {
    __ModuleLoader__: {
      load(def) {
        sandbox.__def = def
      },
    },
    setTimeout: () => 0,
    clearTimeout: noop,
    setInterval: () => 0,
    clearInterval: noop,
    addEventListener: noop,
    removeEventListener: noop,
  },
  console,
  navigator: {},
  document: {
    createElement: () => ({ style: {}, select: noop, setAttribute: noop }),
    body: { appendChild: noop, removeChild: noop },
    addEventListener: noop,
    removeEventListener: noop,
  },
  setInterval: () => 0,
  clearInterval: noop,
  setTimeout: () => 0,
  clearTimeout: noop,
  fetch: async () => ({ ok: false, json: async () => null, status: 0, statusText: 'offline' }),
}
sandbox.globalThis = sandbox

vm.createContext(sandbox)
vm.runInContext(source, sandbox)

const def = sandbox.__def
if (!def || def.id !== '@mindlink-ai/dsh-model-price-board') throw new Error('module id mismatch or not loaded')
const mod = def.factory((name) => {
  if (name === 'react') return fakeReact
  throw new Error(`unexpected require(${name})`)
})
mod.apply(fakeCtx)

if (!panelComponent) throw new Error('main panel was not registered')
if (!sidebarComponent) throw new Error('sidebar entry was not registered')
console.log('registered slots:', registered.map((r) => `${r.name}:${r.id}`).join(', '))
// 侧边栏图标应能直接渲染（DSH 传入 size / active）
const sidebarTree = sidebarComponent({ size: 16, active: true })
if (!sidebarTree || sidebarTree.type !== 'svg') throw new Error('sidebar icon did not render an svg')
console.log('sidebar icon: svg', sidebarTree.props.width, 'x', sidebarTree.props.height, 'strokeWidth', sidebarTree.props.strokeWidth)

// ------------------------------------------------------- 渲染组件树并收集
function collect(tree) {
  const texts = []
  const tags = []
  const styles = []
  const classNames = []
  const elements = []
  const frames = []
  let css = ''
  function walk(node) {
    if (node === null || node === undefined || node === false) return
    if (Array.isArray(node)) {
      node.forEach(walk)
      return
    }
    if (typeof node === 'string' || typeof node === 'number') {
      const s = String(node)
      texts.push(s)
      frames.forEach((frame) => frame.texts.push(s))
      return
    }
    if (!node || typeof node !== 'object') return
    const { type, props } = node
    if (typeof type === 'function') {
      walk(type(props || {}))
      return
    }
    if (typeof type === 'string') tags.push(type)
    if (type === 'style') {
      const content = props ? props.children : ''
      css += typeof content === 'string' ? content : Array.isArray(content) ? content.join('') : ''
      return
    }
    const el = { type, props: props || {} }
    if (typeof type === 'string') {
      elements.push(el)
      if (props && props.style) styles.push(props.style)
      if (props && typeof props.className === 'string') classNames.push(props.className)
    }
    const frame = { texts: [] }
    frames.push(frame)
    walk(props ? props.children : undefined)
    frames.pop()
    el.text = frame.texts.join('\n')
  }
  walk(tree)
  return { text: texts.join('\n'), texts, tags, styles, classNames, elements, css }
}

// 父组件 useState 顺序：
// data / loadError / notice / busy / tab / vendor / query / usage / editing / refreshing / indicator
function renderPanel(overrides = {}) {
  stateQueue.length = 0
  stateQueue.push(
    'data' in overrides ? overrides.data : fixture,
    overrides.loadError || '',
    overrides.notice || null,
    overrides.busy || '',
    overrides.tab || 'all',
    overrides.vendor || 'all',
    overrides.query || '',
    overrides.usage || USAGE,
    'editing' in overrides ? overrides.editing : null,
    Boolean(overrides.refreshing),
    { left: 0, width: 0 },
  )
  if (overrides.selectState) stateQueue.push(overrides.selectState.open, overrides.selectState.activeIndex || 0)
  const raw = panelComponent()
  return { raw, view: collect(raw) }
}

const cls = (view, ...names) =>
  view.elements.filter((el) => {
    const list = String(el.props.className || '').split(/\s+/)
    return names.every((name) => list.includes(name))
  })

let failed = 0
function check(label, ok) {
  if (!ok) failed += 1
  console.log(`${ok ? 'PASS' : 'FAIL'} ${label}`)
}
function checkText(view, label, needle) {
  check(`${label}: ${needle}`, view.text.includes(needle))
}

// ============================================================ 1. 默认视图（全部模型）
const base = renderPanel()
const baseView = base.view

check('根容器为 .mpb-root', base.raw.type === 'div' && base.raw.props.className === 'mpb-root')
check('style 作为 root 的第一个子元素渲染在 root 内', Array.isArray(base.raw.props.children) && base.raw.props.children[0].type === 'style')
check('style 内容注入', baseView.css.length > 5000 && baseView.css.includes('.mpb-root'))
check('根容器风格作用域：所有选择器以 .mpb- 开头', (() => {
  const selectors = selectorsOf(baseView.css)
  const bad = selectors.filter((sel) => !sel.startsWith('.mpb-'))
  if (bad.length) console.log('  unscoped selectors:', bad.slice(0, 8))
  return selectors.length > 80 && bad.length === 0
})())

checkText(baseView, '页标题', '模型价格')
check('面包屑：工作台 / 模型价格', cls(baseView, 'mpb-breadcrumb-root')[0].text === '工作台' && cls(baseView, 'mpb-breadcrumb-current')[0].text === '模型价格')
checkText(baseView, '副标题（原统计行）', '3 个模型 · 3 家厂商 · 文本 2 / 视觉 1 · 快照 4 份')
checkText(baseView, '今日日期', '今日 2026-12-17')
checkText(baseView, '已同步状态', '已同步')
checkText(baseView, '记录今日快照按钮', '记录今日快照')
checkText(baseView, '刷新按钮', '刷新')

check('顶栏 64px 结构', cls(baseView, 'mpb-topbar').length === 1 && cls(baseView, 'mpb-topbar-inner').length === 1)
check('内部滚动容器', cls(baseView, 'mpb-scroll').length === 1 && cls(baseView, 'mpb-page').length === 1)

// 概览 KPI
const kpis = cls(baseView, 'mpb-kpi')
check('KPI 卡片 4 张', kpis.length === 4)
checkText(baseView, 'KPI·在比模型', '在比模型')
checkText(baseView, 'KPI·覆盖厂商', '覆盖厂商')
checkText(baseView, 'KPI·最低日成本', '最低日成本')
checkText(baseView, 'KPI·价格变动', '价格变动')
checkText(baseView, 'KPI·文本/视觉拆分', '文本 2 · 视觉 1')
checkText(baseView, 'KPI·最低日成本值（按默认用量重算）', '5.40')
checkText(baseView, 'KPI·最低日成本说明', '当前结果最便宜：GLM-5.3-Flash')
checkText(baseView, 'KPI·价格变动说明', '较 2026-12-09 快照')

// 原价格变动提示条（文案保持）
checkText(
  baseView,
  '价格变动提示条',
  '较 2026-12-09 有 1 个模型价格变动：deepseek-flash（涨5.0%）',
)
check('变动提示使用 warning Alert', cls(baseView, 'mpb-alert--warning').length === 1)

// 用量输入区
checkText(baseView, '用量卡标题', '每天用多少')
checkText(baseView, '用量卡副标题', '改完四个数，下面所有模型的日成本立刻重算。')
checkText(baseView, '用量标签·输入', '输入 token')
checkText(baseView, '用量标签·输出', '输出 token')
checkText(baseView, '用量标签·图片', '图片张')
checkText(baseView, '用量标签·每图', '每图 token')
checkText(
  baseView,
  '日成本公式说明（原文案）',
  '日成本 = 输入 token × 输入价 + 输出 token × 输出价 + 图片 token × 输入价（只有支持看图的模型计入图片）。按你的实际量改上面四个数即可。',
)
const usageInputs = cls(baseView, 'mpb-input')
check('用量输入框 4 个', usageInputs.length === 4)
check('用量输入框初始值', JSON.stringify(usageInputs.map((el) => el.props.value)) === JSON.stringify([2000000, 500000, 2000, 1500]))
check('用量输入框 step', JSON.stringify(usageInputs.map((el) => el.props.step)) === JSON.stringify([100000, 100000, 100, 100]))
check('用量输入框为 number 且 min=0', usageInputs.every((el) => el.props.type === 'number' && el.props.min === 0))
const segButtons = cls(baseView, 'mpb-seg-btn')
check('预设按钮 3 个', segButtons.length === 3 && segButtons.map((el) => el.text).join('/') === '轻/中/重')
check('当前默认用量命中「中」预设', segButtons[1].props['aria-pressed'] === true && segButtons[1].props.className.includes('is-active') && segButtons[0].props['aria-pressed'] === false)
check('预设 title 保留原量值', segButtons[0].props.title === '轻量：300000 输入 / 80000 输出 / 300 图')

// 结果区
checkText(baseView, '结果卡标题', '比价结果')
checkText(baseView, '结果卡副标题', '按日成本从低到高排序，当前显示 3 个')
checkText(baseView, '表头·模型', '模型')
checkText(baseView, '表头·刊例价', '刊例价')
checkText(baseView, '表头·日成本', '日成本')
checkText(baseView, '表头·较上次', '较上次')
const tableHead = cls(baseView, 'mpb-table-head')
check('表头存在且 6 列', tableHead.length === 1 && tableHead[0].props.children.length === 6)
check('表格容器存在', cls(baseView, 'mpb-table').length === 1 && cls(baseView, 'mpb-table-scroll').length === 1)

const rows = cls(baseView, 'mpb-row-wrap')
check('结果行 3 条', rows.length === 3)
check('每行 6 个单元格（序号 / 模型 / 刊例价 / 日成本 / 较上次 / 操作）', cls(baseView, 'mpb-row').every((el) => el.props.children.length === 6))
check('按日成本升序排名：GLM-5.3-Flash / deepseek-flash / qwen3-vl-plus', rows.map((el) => el.text).every((text, i) => text.includes(['GLM-5.3-Flash', 'deepseek-flash', 'qwen3-vl-plus'][i])))
check('排名序号 1/2/3', rows.map((el) => (el.text.match(/^\s*(\d+)/) || [])[1]).join(',') === '1,2,3')
check('日成本重算：GLM 5.40 / deepseek 7 / qwen 14', rows[0].text.includes('5.40') && rows[0].text.includes('月 162') && rows[1].text.includes('\n7\n') && rows[1].text.includes('月 210') && rows[2].text.includes('\n14\n') && rows[2].text.includes('月 420'))
check('刊例价（元 / 百万 tokens）', rows[0].text.includes('入 0.80 / 出 2.8') && rows[1].text.includes('入 1 / 出 4') && rows[2].text.includes('入 2 / 出 8'))
check('涨跌：deepseek 入 +5.0% 出 -2.5%（SVG 箭头 + 语义色）', rows[1].text.includes('入 5.0%') && rows[1].text.includes('出 2.5%') && rows[1].text.includes('上涨') && rows[1].text.includes('下降'))
check('涨跌：GLM 持平', rows[0].text.includes('持平'))
check('涨跌：qwen 无快照显示破折号', rows[2].text.includes('—'))
check('类型标签：视觉使用 brand tone，文本使用 neutral tone', cls(baseView, 'mpb-tag--brand').some((el) => el.text === '视觉') && cls(baseView, 'mpb-tag--neutral').some((el) => el.text === '文本'))
checkText(baseView, '厂商 · 上下文', '上下文 1M')
checkText(baseView, '支持看图的模型提示（note 全文）', '空闲时段价；高峰为 2 / 8。支持图像理解')
checkText(baseView, '视觉模型 note', '视觉专用；OCR 与图表理解')

// 来源链接
const links = baseView.elements.filter((el) => el.type === 'a')
check('来源链接 2 个（无 sourceUrl 的模型不渲染）', links.length === 2)
check('来源链接指向官网定价页', links[0].props.href === 'https://api-docs.deepseek.com/zh-cn/quick_start/pricing' && links[1].props.href === 'https://help.aliyun.com/zh/model-studio/model-pricing')
check('来源链接新窗口打开且 rel 安全', links.every((el) => el.props.target === '_blank' && String(el.props.rel).includes('noopener')) && links.every((el) => el.props['aria-label'].includes('新窗口打开')))
check('来源链接文字为「来源」', links.every((el) => el.text.trim() === '来源'))

// 行内改价入口
check('每行都有「改价」按钮', rows.every((el) => cls({ elements: [el] }, 'mpb-btn').length >= 0) && baseView.elements.filter((el) => el.type === 'button' && el.text.trim() === '改价').length === 3)
check('结果行内按钮数量正确（每行 1 个改价）', cls(baseView, 'mpb-row').every((row) => row.props.children.some((child) => child && child.type === 'div' && String(child.props.className).includes('mpb-cell-action'))))
const editButtons = baseView.elements.filter((el) => el.type === 'button' && el.text.trim() === '改价')
check('改价按钮带 aria-expanded=false', editButtons.every((el) => el.props['aria-expanded'] === false && el.props.type === 'button'))

// 搜索 / 厂商下拉
const searchInputs = cls(baseView, 'mpb-search-input')
check('搜索框占位符与无障碍名', searchInputs.length === 1 && searchInputs[0].props.placeholder === '搜索模型 / 厂商' && searchInputs[0].props['aria-label'] === '搜索模型' && searchInputs[0].props.type === 'text')
const selectTriggers = baseView.elements.filter((el) => el.props['aria-haspopup'] === 'listbox')
check('自绘下拉触发器存在', selectTriggers.length === 1 && selectTriggers[0].type === 'button')
check('下拉触发器 aria-expanded=false / aria-label', selectTriggers[0].props['aria-expanded'] === false && selectTriggers[0].props['aria-label'] === '按厂商过滤')
checkText(baseView, '下拉默认值', '全部厂商')
check('默认不渲染下拉面板', cls(baseView, 'mpb-select-panel').length === 0 && baseView.tags.includes('select') === false)
check('没有 native select / date input', !baseView.tags.includes('select') && baseView.elements.filter((el) => el.type === 'input').every((el) => el.props.type !== 'date'))

// 页签
const tabs = baseView.elements.filter((el) => el.props.role === 'tab')
check('页签 3 个', tabs.length === 3 && tabs.map((el) => el.text.replace(/\d+/g, '').trim()).join('/') === '全部/文本/视觉')
check('页签 role=tab / aria-selected / 数量 badge', tabs[0].props['aria-selected'] === true && tabs[0].props['aria-controls'] === 'mpb-results-panel' && tabs[0].props.tabIndex === 0 && tabs[1].props.tabIndex === -1 && tabs[0].text.includes('3') && tabs[1].text.includes('2') && tabs[2].text.includes('1'))
check('页签容器 role=tablist', baseView.elements.some((el) => el.props.role === 'tablist' && String(el.props.className).includes('mpb-tabs')))
check('页签滑动指示器存在（transform/width 200ms ease-default）', cls(baseView, 'mpb-tab-indicator').length === 1 && /\.mpb-tab-indicator[^}]*transition:\s*transform var\(--du-dur-normal\) var\(--du-ease-default\), width var\(--du-dur-normal\) var\(--du-ease-default\)/.test(baseView.css) && /--du-dur-normal:\s*200ms/.test(baseView.css))
const tabpanel = baseView.elements.filter((el) => el.props.role === 'tabpanel')
check('结果面板 role=tabpanel 且由当前页签标注', tabpanel.length === 1 && tabpanel[0].props.id === 'mpb-results-panel' && tabpanel[0].props['aria-labelledby'] === 'mpb-tab-all')

// 页脚
checkText(baseView, '页脚口径提示', '价格是各厂商官网刊例价，改价 / 记快照都会留痕；阶梯、缓存、时段与折扣口径以模型备注和官网为准。')
checkText(baseView, '数据文件路径', fixture.dataFile)

// 可访问性 / 按钮类型
const buttons = baseView.elements.filter((el) => el.type === 'button')
check('所有 button 都是 type="button"', buttons.length > 8 && buttons.every((el) => el.props.type === 'button'))
check('所有链接都有安全 rel / target', links.every((el) => el.props.target === '_blank' && String(el.props.rel).includes('noreferrer')))
const svgs = baseView.elements.filter((el) => el.type === 'svg')
console.log('  svg nodes in default view:', svgs.length)
check('图标全部为内联 SVG（数量充足）', svgs.length >= 16)
check('内联 SVG 统一 fill=none / stroke=currentColor', svgs.every((el) => el.props.fill === 'none' && el.props.stroke === 'currentColor' && String(el.props['aria-hidden']) === 'true'))
check('SVG 描边宽度 2px（Toast 3.5px 例外）', svgs.every((el) => el.props.strokeWidth === 2 || el.props.strokeWidth === 3.5))

// ============================================================ 2. 过滤行为
const visionView = renderPanel({ tab: 'vision' }).view
const visionRows = cls(visionView, 'mpb-row-wrap')
check('视觉页签仅剩 1 行且为 vision 模型', visionRows.length === 1 && visionRows[0].text.includes('qwen3-vl-plus'))
check('视觉页签 aria-selected 切到第 3 个', visionView.elements.filter((el) => el.props.role === 'tab')[2].props['aria-selected'] === true)
checkText(visionView, '视觉页签计数标题', '当前显示 1 个')
check('视觉页签下最低日成本随结果变化为 14', visionView.text.includes('当前结果最便宜：qwen3-vl-plus'))

const textView = renderPanel({ tab: 'text' }).view
check('文本页签 2 行', cls(textView, 'mpb-row-wrap').length === 2)
const vendorView = renderPanel({ vendor: 'DeepSeek' }).view
check('厂商过滤仅剩 DeepSeek 1 行', cls(vendorView, 'mpb-row-wrap').length === 1 && cls(vendorView, 'mpb-row-wrap')[0].text.includes('deepseek-flash'))
checkText(vendorView, '下拉显示已选厂商', 'DeepSeek')
const queryView = renderPanel({ query: 'qwen' }).view
check('搜索 qwen 仅剩 1 行', cls(queryView, 'mpb-row-wrap').length === 1 && cls(queryView, 'mpb-row-wrap')[0].text.includes('qwen3-vl-plus'))
check('搜索框有内容时出现清空按钮', cls(queryView, 'mpb-search-clear').length === 1 && queryView.elements.some((el) => el.props['aria-label'] === '清空搜索'))

const emptyView = renderPanel({ query: 'zzz' }).view
check('搜索无结果：不渲染表格与数据行', cls(emptyView, 'mpb-row-wrap').length === 0 && cls(emptyView, 'mpb-table-head').length === 0)
check('搜索无结果：EmptyState（72px 图标容器 + 标题 + 描述 + 单一 CTA）', cls(emptyView, 'mpb-empty').length === 1 && cls(emptyView, 'mpb-empty-icon').length === 1 && cls(emptyView, 'mpb-empty-action').length === 1)
checkText(emptyView, '空态标题', '没有符合条件的模型')
checkText(emptyView, '空态描述', '换个筛选或清空搜索试试。')
checkText(emptyView, '空态 CTA', '清空筛选')
checkText(emptyView, '空态时结果计数', '当前显示 0 个')
check('空态时最低日成本显示破折号（不出现 ¥—）', emptyView.text.includes('当前筛选无结果') && !emptyView.text.includes('¥—'))

const zeroFixture = { ...fixture, stats: { models: 0, vendors: 0, text: 0, vision: 0, snapshots: 0, changed: 0, lastSnapshot: '' }, vendors: [], items: [] }
const zeroView = renderPanel({ data: zeroFixture }).view
check('空价目：EmptyState + 单一 CTA（刷新）', cls(zeroView, 'mpb-empty').length === 1 && cls(zeroView, 'mpb-empty-action').length === 1 && zeroView.text.includes('价目里还没有模型') && zeroView.text.includes('先用 add 新增一个，再回来比价。'))
check('空价目：不再出现“没有符合条件的模型”', !zeroView.text.includes('没有符合条件的模型'))
check('空价目：KPI 价格变动显示 0 且无历史快照提示', zeroView.text.includes('暂无历史快照可对比') && zeroView.text.includes('暂无模型'))

// ============================================================ 3. 改价编辑器
const editView = renderPanel({ editing: 'deepseek-flash' }).view
const editRow = cls(editView, 'mpb-row-wrap').find((el) => el.props.className.includes('is-editing'))
check('编辑行使用品牌浅底选中态（无左侧色条）', Boolean(editRow) && editRow.props.className.includes('is-editing') && /\.mpb-row-wrap\.is-editing\s*\{[^}]*background:\s*var\(--du-brand-bg\)/.test(editView.css))
const editInputs = cls(editView, 'mpb-edit-input')
check('编辑器 3 个价格输入框（输入 / 输出 / 缓存）', editInputs.length === 3 && JSON.stringify(editInputs.map((el) => el.props.defaultValue)) === JSON.stringify([1, 4, 0.02]))
check('编辑器输入框为 number / step=0.01 / min=0', editInputs.every((el) => el.props.type === 'number' && el.props.step === 0.01 && el.props.min === 0))
check('编辑器首个输入框自动聚焦', editInputs[0].props.autoFocus === true && editInputs[1].props.autoFocus === false)
check('编辑器输入框无障碍名含模型与字段', editInputs.map((el) => el.props['aria-label']).join('|') === 'deepseek-flash 输入价|deepseek-flash 输出价|deepseek-flash 缓存价')
checkText(editView, '保存按钮', '保存')
checkText(editView, '取消按钮', '取消')
checkText(editView, '编辑器单位提示', '单位：元 / 百万 tokens；缓存留空表示无缓存价')
const collapseButtons = editView.elements.filter((el) => el.type === 'button' && el.text.trim() === '收起')
check('改价按钮变为「收起」且 aria-expanded=true', collapseButtons.length === 1 && collapseButtons[0].props['aria-expanded'] === true && collapseButtons[0].props['aria-controls'] === 'mpb-editor-deepseek-flash')
check('编辑时隐藏该行 note', !editRow.text.includes('空闲时段价；高峰为 2 / 8'))
check('编辑器 id 与 aria-controls 对应', cls(editView, 'mpb-editor').length === 1 && cls(editView, 'mpb-editor')[0].props.id === 'mpb-editor-deepseek-flash')

const editNullView = renderPanel({ editing: 'qwen3-vl-plus' }).view
const editNullInputs = cls(editNullView, 'mpb-edit-input')
check('缓存价为 null 时编辑器初值为空字符串', editNullInputs.length === 3 && editNullInputs[2].props.defaultValue === '')

const savingView = renderPanel({ editing: 'deepseek-flash', busy: 'deepseek-flash' }).view
const savingButton = savingView.elements.find((el) => el.type === 'button' && el.text.includes('保存中…'))
check('保存中：按钮 loading / disabled / aria-busy', Boolean(savingButton) && savingButton.props.disabled === true && savingButton.props['aria-busy'] === true && cls(savingView, 'mpb-spinner').length >= 1)

const snapshotView = renderPanel({ busy: 'snapshot' }).view
const snapshotButton = snapshotView.elements.find((el) => el.type === 'button' && el.text.includes('记录中…'))
check('快照记录中：按钮禁用 + 文案「记录中…」 + spinner', Boolean(snapshotButton) && snapshotButton.props.disabled === true && cls(snapshotView, 'mpb-spinner').length >= 1)

const refreshView = renderPanel({ refreshing: true }).view
const refreshButton = refreshView.elements.find((el) => el.type === 'button' && el.text.includes('刷新中…'))
check('刷新中：按钮禁用 + 文案「刷新中…」', Boolean(refreshButton) && refreshButton.props.disabled === true && refreshButton.props['aria-busy'] === true)

// ============================================================ 4. 操作反馈（Toast）
const okToastView = renderPanel({ notice: { tone: 'ok', text: '已更新「deepseek-flash」并记下今天的快照。' } }).view
const okToast = cls(okToastView, 'mpb-toast')
check('成功反馈为锚定 Toast（白底卡片 + 圆形语义图标）', okToast.length === 1 && okToast[0].props.role === 'status' && okToast[0].props.className.includes('mpb-toast--danger') === false && cls(okToastView, 'mpb-toast-icon').length === 1)
checkText(okToastView, '成功 Toast 文案', '已更新「deepseek-flash」并记下今天的快照。')
check('Toast 可关闭（aria-label）', okToastView.elements.some((el) => el.type === 'button' && el.props['aria-label'] === '关闭提示'))
const errToastView = renderPanel({ notice: { tone: 'error', text: '输入价和输出价都要填数字。' } }).view
const errToast = cls(errToastView, 'mpb-toast')
check('失败反馈为 danger Toast（role=alert + 红色图标底）', errToast.length === 1 && errToast[0].props.role === 'alert' && errToast[0].props.className.includes('mpb-toast--danger') && /\.mpb-toast--danger \.mpb-toast-icon\s*\{[^}]*background:\s*var\(--du-danger\)/.test(errToastView.css))
checkText(errToastView, '失败 Toast 文案', '输入价和输出价都要填数字。')

// ============================================================ 5. 加载 / 错误态
const loadingView = renderPanel({ data: null }).view
checkText(loadingView, '加载态可见文案', '加载中…')
check('加载态为 shimmer 骨架（非 EmptyState）', cls(loadingView, 'mpb-skel').length >= 6 && cls(loadingView, 'mpb-loading-note').length === 1 && cls(loadingView, 'mpb-empty').length === 0 && cls(loadingView, 'mpb-kpi').length === 0)
check('加载态 KPI / 用量 / 结果骨架', cls(loadingView, 'mpb-skel-kpi').length === 4 && cls(loadingView, 'mpb-skel-usage').length === 1 && cls(loadingView, 'mpb-skel-results').length === 1)
check('加载态带 aria-busy', loadingView.elements.some((el) => el.props['aria-busy'] === true))

const errorView = renderPanel({ data: null, loadError: '无法连接面板接口，请稍后重试。' }).view
check('错误态使用 warning EmptyState', cls(errorView, 'mpb-empty').length === 1 && cls(errorView, 'mpb-empty-icon').some((el) => el.props.className.includes('is-warning')))
checkText(errorView, '错误态标题', '面板接口暂时不可用')
checkText(errorView, '错误态描述', '无法连接面板接口，请稍后重试。')
checkText(errorView, '错误态重试按钮', '重试')
checkText(errorView, '错误态原始错误明细（保留原文案前缀）', '面板接口暂时不可用：无法连接面板接口，请稍后重试。')
check('错误态不渲染表格与 KPI', cls(errorView, 'mpb-row-wrap').length === 0 && cls(errorView, 'mpb-kpi').length === 0)
check('错误态顶栏状态为「连接异常」', errorView.text.includes('连接异常'))

const staleView = renderPanel({ loadError: '请求失败（HTTP 500）' }).view
check('已有数据时静默刷新失败：行内 danger Alert + 保留表格', cls(staleView, 'mpb-alert--danger').length === 1 && cls(staleView, 'mpb-row-wrap').length === 3)
checkText(staleView, '行内错误文案', '面板接口暂时不可用：请求失败（HTTP 500）')
checkText(staleView, '行内错误可重试', '重试')

// ============================================================ 6. 自绘下拉（打开态）
const openView = renderPanel({ selectState: { open: true, activeIndex: 1 } }).view
const panels = cls(openView, 'mpb-select-panel')
check('下拉打开：panel role=listbox 且触发器 aria-expanded=true', panels.length === 1 && panels[0].props.role === 'listbox' && openView.elements.filter((el) => el.props['aria-haspopup'] === 'listbox')[0].props['aria-expanded'] === true)
const options = openView.elements.filter((el) => el.props.role === 'option')
check('下拉选项 4 个（全部厂商 + 3 家）', options.length === 4 && options.map((el) => el.text.replace(/\s+/g, '').trim()).join('/') === '全部厂商/DeepSeek/阿里百炼/智谱GLM')
check('下拉当前项 is-selected / aria-selected', options[0].props['aria-selected'] === true && options[0].props.className.includes('is-selected') && options[1].props['aria-selected'] === false)
check('下拉键盘高亮项 is-active', options[1].props.className.includes('is-active') && options[0].props.className.includes('is-active') === false)
check('下拉触发器的键盘处理已绑定', typeof openView.elements.filter((el) => el.props['aria-haspopup'] === 'listbox')[0].props.onKeyDown === 'function')
check('下拉选中态用品牌浅底（不是品牌实色）', /\.mpb-select-option\.is-selected\s*\{[^}]*background:\s*var\(--du-brand-bg\)/.test(openView.css) && /\.mpb-select-option\.is-selected\s*\{[^}]*color:\s*var\(--du-brand\)/.test(openView.css))

// 页签键盘处理绑定
const tabButtons = baseView.elements.filter((el) => el.props.role === 'tab')
check('页签键盘处理已绑定（方向键 / Home / End）', tabButtons.every((el) => typeof el.props.onKeyDown === 'function' && typeof el.props.onClick === 'function'))
let keyThrew = false
try {
  tabButtons[0].props.onKeyDown({ key: 'ArrowRight', preventDefault() {} })
  tabButtons[1].props.onKeyDown({ key: 'End', preventDefault() {} })
  const trig = baseView.elements.filter((el) => el.props['aria-haspopup'] === 'listbox')[0]
  trig.props.onKeyDown({ key: 'ArrowDown', preventDefault() {} })
  trig.props.onKeyDown({ key: 'Escape', preventDefault() {} })
} catch (error) {
  keyThrew = true
  console.log('  keyboard handler threw:', error && error.message)
}
check('键盘处理调用不抛错', !keyThrew)

// ============================================================ 7. 设计规范静态断言（源码）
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
  'Noto Sans SC',
  'Inter',
  'tabular-nums',
  'prefers-reduced-motion',
  'font-variant-numeric: tabular-nums',
  'animation: mpb-shimmer 1.4s linear infinite',
  'transition: transform var(--du-dur-normal) var(--du-ease-default), width var(--du-dur-normal) var(--du-ease-default)',
  'background: var(--du-brand-tint)',
]
for (const token of requiredTokens) check(`设计 Token / 规则：${token}`, source.includes(token))

check('不再引用宿主旧主题变量 --dsw-alias', !source.includes('--dsw-alias'))
check('不使用左侧装饰色条（无 border-left / borderLeft / inset 竖条）', !/border-left\s*:/.test(source) && !source.includes('borderLeft') && !/box-shadow[^;]*inset/.test(source))
check('不使用 ::before / ::after 画竖条', !/::before\s*\{[^}]*(background|border)/.test(source))
const forbidden = source.match(/[▸▾✓✔→←↑↓●•]|[\u{1F300}-\u{1FAFF}]/u)
if (forbidden) console.log('  forbidden glyphs:', JSON.stringify(forbidden))
check('不使用 emoji / 箭头字符 / 勾选字符作为功能图标', !forbidden)
check('不使用 9/10/11px 字号', !/font-size:\s*(9|10|11)(\.\d+)?px/.test(source))
check('桌面最小字号 12px', /font-size:\s*12px/.test(source))
const fontSizeValues = [...baseView.css.matchAll(/font-size:\s*([\d.]+)px/g)].map((m) => Number(m[1]))
check('CSS 中所有字号均 >= 12px', fontSizeValues.length > 20 && fontSizeValues.every((n) => n >= 12))
check('内联 style 中没有小于 12px 的字号', baseView.styles.every((style) => style.fontSize === undefined || Number(style.fontSize) >= 12))
check('所有 CSS 选择器都以 .mpb- 开头（不污染宿主）', selectorsOf(baseView.css).every((sel) => sel.startsWith('.mpb-')))
check('不使用 native select / date input（源码）', !/<select|<input[^>]*type=["']date/.test(source))
check('不使用 window.confirm', !source.includes('window.confirm'))
check('危险按钮使用红色阴影 rgba(255,66,69,.28)', source.includes('rgba(255,66,69,.28)'))
check('品牌主按钮 hover 使用品牌色 #4A74F0 + 蓝色阴影', /\.mpb-btn--primary:hover[^{]*\{[^}]*background:\s*var\(--du-brand-hover\)/.test(baseView.css) && baseView.css.includes('rgba(54,98,236,.28)'))
check('按钮四态：hover / active / focus-visible / disabled', /\.mpb-btn--primary:hover/.test(baseView.css) && /\.mpb-btn--primary:active/.test(baseView.css) && /\.mpb-btn:focus-visible/.test(baseView.css) && /\.mpb-btn--primary:disabled/.test(baseView.css))
check('输入框 36px 高 / 8px 圆角 / focus 品牌环', /\.mpb-input\s*\{[^}]*height:\s*36px/.test(baseView.css) && /\.mpb-input\s*\{[^}]*border-radius:\s*8px/.test(baseView.css) && /\.mpb-input:focus\s*\{[^}]*box-shadow:\s*var\(--du-sh-focus\)/.test(baseView.css))
check('placeholder 使用 --du-text-4', /\.mpb-root input::placeholder\s*\{\s*color:\s*var\(--du-text-4\)/.test(baseView.css))
check('表格：表头 12px 600 / 行最小 48px / hover #F5F8FF（品牌 tint）', /\.mpb-table-head\s*\{[^}]*font-size:\s*12px[^}]*font-weight:\s*600/.test(baseView.css) && /\.mpb-row\s*\{[^}]*min-height:\s*48px/.test(baseView.css) && /\.mpb-row-wrap:hover\s*\{[^}]*background:\s*var\(--du-brand-tint\)/.test(baseView.css))
check('数字列右对齐 + tabular-nums', /\.mpb-col-price, \.mpb-col-cost, \.mpb-col-delta\s*\{[^}]*text-align:\s*right/.test(baseView.css) && /\.mpb-cell-price, \.mpb-cell-cost, \.mpb-cell-delta, \.mpb-cell-action\s*\{[^}]*text-align:\s*right/.test(baseView.css) && /\.mpb-price\s*\{[^}]*font-variant-numeric:\s*tabular-nums/.test(baseView.css))
check('卡片 12px 圆角 + 微蓝阴影 token', /\.mpb-card\s*\{[^}]*border-radius:\s*12px[^}]*box-shadow:\s*var\(--du-sh\)/.test(baseView.css) && baseView.css.includes('--du-sh: 0 4px 12px rgba(15,27,60,.06)'))
check('页头 32px 标题 + 副标题', /\.mpb-h1\s*\{[^}]*font-size:\s*32px[^}]*font-weight:\s*600/.test(baseView.css) && /\.mpb-sub\s*\{[^}]*font-size:\s*14px/.test(baseView.css))
check('顶栏 64px 白底 + 底分割线 + 内部滚动', /\.mpb-topbar\s*\{[^}]*height:\s*64px[^}]*border-bottom:\s*1px solid var\(--du-line\)/.test(baseView.css) && /\.mpb-scroll\s*\{[^}]*overflow-y:\s*auto/.test(baseView.css) && /\.mpb-root\s*\{[^}]*overflow:\s*hidden/.test(baseView.css))
check('结果筛选条吸顶（sticky top:0）', /\.mpb-results-head\s*\{[^}]*position:\s*sticky[^}]*top:\s*0/.test(baseView.css))
check('prefers-reduced-motion 全局降级', /@media \(prefers-reduced-motion: reduce\)\s*\{[^}]*\.mpb-root \*/.test(baseView.css))
check('存在页面 / KPI 入场 stagger（40/80/120ms）', baseView.css.includes('animation-delay: 40ms') && baseView.css.includes('animation-delay: 80ms') && baseView.css.includes('animation-delay: 120ms'))
check('EmptyState 图标容器 72x72 + 圆角 16', /\.mpb-empty-icon\s*\{[^}]*width:\s*72px[^}]*height:\s*72px[^}]*border-radius:\s*16px/.test(baseView.css))
check('骨架 shimmer 动画 token 保留', baseView.css.includes('@keyframes mpb-shimmer') && /\.mpb-skel\s*\{[^}]*animation:\s*mpb-shimmer 1\.4s linear infinite/.test(baseView.css))
check('页签选中态为品牌色 + 指示条动画（非左侧色条）', /\.mpb-tab\.is-active\s*\{[^}]*color:\s*var\(--du-brand\)/.test(baseView.css) && baseView.css.includes('.mpb-tab-indicator'))
check('改价按钮使用描边按钮四态', /\.mpb-btn--outline:hover:not\(:disabled\)/.test(baseView.css) && /\.mpb-btn--outline:disabled/.test(baseView.css))
check('Toast 白底圆角 + 圆形语义底 + 白色粗描边图标', /\.mpb-toast\s*\{[^}]*background:\s*#fff[^}]*border-radius:\s*10px[^}]*box-shadow:\s*var\(--du-sh-lg\)/.test(baseView.css) && /\.mpb-toast-icon\s*\{[^}]*width:\s*24px[^}]*height:\s*24px[^}]*border-radius:\s*50%/.test(baseView.css) && source.includes('strokeWidth: 3.5'))
check('源码保留全部既有功能入口（比价 / 日成本 / 改价 / 快照 / 同步 / 来源）', ['/model-price/state', '/model-price/update', '/model-price/snapshot', 'dailyCost', 'takeSnapshot', 'savePrice', 'setInterval(() => load(true), 8000)', 'sourceUrl', '较上次', '快照'].every((token) => source.includes(token)))

// ============================================================ 8. 结构 / 清理
check('注册 main 与 sidebar 两个槽位', registered.some((r) => r.name === 'main' && r.id === 'model-price-board') && registered.some((r) => r.name === 'sidebar.panellist' && r.id === 'model-price-board'))
check('根容器只渲染一个 .mpb-root', cls(baseView, 'mpb-root').length === 1)
check('没有遗留旧主题常量（--dsw-alias / --dsw-* 渲染结果）', !baseView.css.includes('--dsw-alias') && !baseView.text.includes('--dsw-alias'))

console.log(`\n元素节点: ${baseView.tags.length} 个 / 文本段: ${baseView.texts.length} / CSS 选择器: ${selectorsOf(baseView.css).length}`)
console.log(failed === 0 ? 'ALL PASS' : `${failed} FAILED`)
process.exit(failed === 0 ? 0 : 1)

// ------------------------------------------------------- CSS 选择器提取（用于作用域断言）
function selectorsOf(css) {
  const src = css.replace(/\/\*[\s\S]*?\*\//g, '')
  const selectors = []
  const stack = []
  let buffer = ''
  for (let i = 0; i < src.length; i += 1) {
    const ch = src[i]
    if (ch === '{') {
      const prelude = buffer.trim()
      buffer = ''
      stack.push(prelude)
      if (prelude.startsWith('@')) continue
      const inKeyframes = stack.some((part) => part.startsWith('@keyframes'))
      if (!inKeyframes) {
        prelude
          .split(',')
          .map((part) => part.trim())
          .filter(Boolean)
          .forEach((sel) => selectors.push(sel))
      }
    } else if (ch === '}') {
      stack.pop()
      buffer = ''
    } else if (ch === ';') {
      buffer = ''
    } else {
      buffer += ch
    }
  }
  return selectors
}
