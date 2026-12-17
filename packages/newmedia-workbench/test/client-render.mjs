/**
 * 新媒体工作台客户端渲染冒烟测试（不需要浏览器、不需要装 React）。
 *
 * 用 vm 加载 client.js，喂假 React + 假 Host state（v4：cards + accounts 分开），检查：
 *   1. 顶栏 64px + 概览数字 + 三个页签（滑动指示器 / ARIA tab 结构）
 *   2. 定位卡页签：左列表 + 右编辑（人设字段），关联账号只读区
 *   3. 平台账号页签：左账号列表 + 右账号编辑（含「关联定位卡」下拉）
 *   4. 凭证设置页签
 *   5. 空 / 加载 / 错误 / 提示反馈态
 *   6. MindLink 确认弹窗（删除定位卡、删除平台账号、填入示例覆盖）
 *   7. MindLink v2.0 设计规范落地：Token、字体、动效、自绘下拉、无左侧色条 / emoji 图标、最小字号
 */

import fs from 'node:fs'
import vm from 'node:vm'

const source = fs.readFileSync(new URL('../client.js', import.meta.url), 'utf8')

const fixture = {
  version: '0.6.0',
  cards: [
    {
      id: 'card-1',
      name: '老板IP',
      stage: '成长期',
      niche: '应急演练',
      audience: 'ToB 客户',
      persona: '行业专家',
      value: 'AI + 应急',
      pillars: '政策解读、案例拆解',
      tone: '专业',
      hookStyle: '反问开场',
      differentiator: '懂演练',
      goal: '线索',
      monetization: '咨询',
      taboo: '不承诺资质',
      keywords: '应急,演练',
      references: '',
      notes: '',
      createdAt: '2026-11-17T09:00:00.000Z',
      updatedAt: '2026-11-17T10:00:00.000Z',
    },
  ],
  accounts: [
    {
      id: 'pa-1',
      cardId: 'card-1',
      platform: 'douyin',
      name: '安思链',
      uid: 'dy-123',
      homepage: '',
      handle: '',
      note: '',
      followers: '1.2万',
      followersCount: 12000,
      followersSource: 'manual',
      followersUpdatedAt: '2026-11-17T09:00:00.000Z',
      createdAt: '2026-11-17T09:00:00.000Z',
      updatedAt: '2026-11-17T10:00:00.000Z',
    },
  ],
  capabilities: [
    { key: 'douyin', label: '抖音', auto: 'cookie', autoLabel: '需要 Cookie', note: '有签名风控', needs: ['cookie'] },
    { key: 'shipinhao', label: '视频号', auto: 'manual', autoLabel: '仅手动填写', note: '', needs: [] },
  ],
  platformFields: {},
  settings: { timeoutMs: 12000, proxy: '', lastSyncAt: '2026-11-17T10:00:00.000Z', credentials: { douyin: { hasCookie: true, cookieMasked: 'xxxx' } } },
  dataFile: 'C:\\Users\\Administrator\\.dsh\\newmedia-workbench\\accounts.json',
  settingsFile: 'C:\\Users\\Administrator\\.dsh\\newmedia-workbench\\settings.json',
}

const FRAGMENT = Symbol('Fragment')
const stateQueue = []

const fakeReact = {
  Fragment: FRAGMENT,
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
  useEffect() {},
  useMemo(fn) {
    return fn()
  },
  useCallback(fn) {
    return fn
  },
}

const registered = []
let panelComponent = null

const fakeCtx = {
  effect() {},
  locale: { register: () => () => {}, bind: () => (key) => key },
  slots: {
    inject(name, callback) {
      callback()
    },
    register(options, component) {
      registered.push(`${options.name}:${options.id || options.key}`)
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
if (!def || def.id !== '@mindlink-ai/dsh-newmedia-workbench') throw new Error('module id mismatch or not loaded')
const mod = def.factory((name) => {
  if (name === 'react') return fakeReact
  throw new Error(`unexpected require(${name})`)
})
mod.apply(fakeCtx)
if (!panelComponent) throw new Error('main panel was not registered')
console.log('registered slots:', registered.join(', '))

// ------------------------------------------------------------------ 组件树收集
function collect(tree) {
  const texts = []
  const tags = []
  const styles = []
  const classNames = []
  const nodes = []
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
    if (type === FRAGMENT) {
      walk(props ? props.children : undefined)
      return
    }
    if (type === 'style') return
    if (typeof type === 'function') {
      walk(type(props || {}))
      return
    }
    if (typeof type === 'string') {
      tags.push(type)
      nodes.push(node)
      if (props && typeof props.className === 'string') classNames.push(...props.className.split(/\s+/).filter(Boolean))
      if (props && props.style) styles.push(props.style)
    }
    walk(props ? props.children : undefined)
  }
  walk(tree)
  return { text: texts.join('\n'), texts, tags, styles, classNames, nodes, tree }
}

/** 只收集一棵子树里的文本 */
function textsOf(node) {
  const out = []
  function walk(n) {
    if (n === null || n === undefined || n === false) return
    if (Array.isArray(n)) {
      n.forEach(walk)
      return
    }
    if (typeof n === 'string' || typeof n === 'number') {
      out.push(String(n))
      return
    }
    if (!n || typeof n !== 'object') return
    const { type, props } = n
    if (type === FRAGMENT) {
      walk(props ? props.children : undefined)
      return
    }
    if (type === 'style') return
    if (typeof type === 'function') {
      walk(type(props || {}))
      return
    }
    walk(props ? props.children : undefined)
  }
  walk(node)
  return out.join('\n')
}

/** 数一棵子树里的原生 button 元素 */
function countButtons(node) {
  let count = 0
  function walk(n) {
    if (n === null || n === undefined || n === false) return
    if (Array.isArray(n)) {
      n.forEach(walk)
      return
    }
    if (typeof n !== 'object') return
    const { type, props } = n
    if (type === FRAGMENT) {
      walk(props ? props.children : undefined)
      return
    }
    if (type === 'style') return
    if (typeof type === 'function') {
      walk(type(props || {}))
      return
    }
    if (type === 'button') count += 1
    walk(props ? props.children : undefined)
  }
  walk(node)
  return count
}

const hasClass = (view, cls) => view.classNames.includes(cls)
const findByClass = (view, cls) => view.nodes.find((n) => String((n.props && n.props.className) || '').split(/\s+/).includes(cls)) || null
const findAllByClass = (view, cls) =>
  view.nodes.filter((n) => String((n.props && n.props.className) || '').split(/\s+/).includes(cls))
const findRole = (view, role) => view.nodes.find((n) => n.props && n.props.role === role) || null
const findButtons = (view) => view.nodes.filter((n) => n.type === 'button')

// 父组件 useState 顺序（18 个）：
// data / loadError / notice / busy / selected / form / accountSelected / accountForm /
// query / platformFilter / confirmId / accountConfirmId / syncingId / syncingAll / settingsDraft / tab /
// indicator / sampleConfirm
const SETTINGS_DRAFT = { timeoutMs: '12000', proxy: '', credentials: {} }
const EMPTY_FORM = { id: '', name: '', stage: '冷启动', niche: '', audience: '', persona: '', value: '', pillars: '', tone: '', hookStyle: '', differentiator: '', goal: '', monetization: '', taboo: '', keywords: '', references: '', notes: '' }
const EMPTY_ACCOUNT = { id: '', cardId: '', platform: 'douyin', name: '', uid: '', homepage: '', handle: '', note: '', followers: '' }

function renderTab(tab, options = {}) {
  stateQueue.length = 0
  stateQueue.push(
    'data' in options ? options.data : fixture,
    options.loadError || '',
    options.notice || null,
    options.busy || '',
    options.selected || '',
    options.form || EMPTY_FORM,
    options.accountSelected || '',
    options.accountForm || EMPTY_ACCOUNT,
    options.query || '',
    options.platformFilter || 'all',
    options.confirmId || '',
    options.accountConfirmId || '',
    options.syncingId || '',
    Boolean(options.syncingAll),
    'settingsDraft' in options ? options.settingsDraft : SETTINGS_DRAFT,
    tab,
    options.indicator || { left: 0, width: 0 },
    Boolean(options.sampleConfirm),
    ...(options.extraStates || []),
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

// ---- 顶部固定区 + 三个页签（默认定位卡页签）
const cardsView = renderTab('cards')
check('根容器使用 nm-root 作用域', hasClass(cardsView, 'nm-root'))
checkText(cardsView, '标题', '新媒体工作台')
checkText(cardsView, '副标题', '写口播文案前 AI 会自动读取定位卡')
checkText(cardsView, '统计·定位卡', '定位卡')
checkText(cardsView, '统计·平台账号', '平台账号')
checkText(cardsView, '统计·粉丝合计', '粉丝合计')
checkText(cardsView, '统计·粉丝合计值', '1.2万')
checkText(cardsView, '统计·上次获取', '上次获取')
checkText(cardsView, '版本号', 'v0.6.0')
checkText(cardsView, 'tab·定位卡页签', '定位卡')
checkText(cardsView, 'tab·平台账号页签', '平台账号')
checkText(cardsView, 'tab·凭证设置页签', '凭证设置')
checkText(cardsView, '左列表·定位卡名', '老板IP')
checkText(cardsView, '左列表·关联账号数', '1 个平台账号')
checkText(cardsView, '左列表·粉丝数', '粉丝 1.2万')
checkText(cardsView, '左列表·筛选计数', '1/1')
checkText(cardsView, '右侧空态', '从左侧选一张定位卡')
check('默认页签不渲染别的页签内容', !cardsView.text.includes('采集设置'))
check('KPI 数字 count-up 组件在渲染', hasClass(cardsView, 'nm-num'))
check('KPI 图标与标签成组渲染', findAllByClass(cardsView, 'nm-kpi').length === 4 && findAllByClass(cardsView, 'nm-kpi-icon').length === 4)

// ---- 布局：64px 顶栏 + 滚动区 + 吸顶页签 + 滑动指示器
check('64px 顶栏', Boolean(findByClass(cardsView, 'nm-topbar')))
check('内部滚动容器', Boolean(findByClass(cardsView, 'nm-scroll')))
check('页面容器', Boolean(findByClass(cardsView, 'nm-page')))
check('页签条（吸顶 + 滑动指示器）', hasClass(cardsView, 'nm-tabs-wrap') && hasClass(cardsView, 'nm-tabs') && hasClass(cardsView, 'nm-tab-indicator'))
check('页签指示器带位移与宽度样式', (() => {
  const node = findByClass(cardsView, 'nm-tab-indicator')
  return Boolean(node && node.props.style && 'width' in node.props.style && 'transform' in node.props.style)
})())
check('页签只渲染 3 个 tab 按钮', findButtons(cardsView).filter((n) => n.props.role === 'tab').length === 3)
check('tablist / tab / tabpanel ARIA 结构', Boolean(findRole(cardsView, 'tablist')) && Boolean(findRole(cardsView, 'tab')) && Boolean(findRole(cardsView, 'tabpanel')))
const selectedTab = findButtons(cardsView).find((n) => n.props.role === 'tab' && n.props['aria-selected'] === true)
check('当前页签 aria-selected=true 且带 aria-controls', Boolean(selectedTab) && selectedTab.props['aria-controls'] === 'nm-panel-cards')
const cardsTabPanel = findRole(cardsView, 'tabpanel')
check('tabpanel 通过 aria-labelledby 关联页签', Boolean(cardsTabPanel) && cardsTabPanel.props['aria-labelledby'] === 'nm-tab-cards')

// ---- 顶栏无按钮；页签独有的按钮放在页签内容区
const cardsTopbar = findByClass(cardsView, 'nm-topbar')
const cardsTabstrip = findByClass(cardsView, 'nm-tabs-wrap')
const cardsPanel = findByClass(cardsView, 'nm-panel-anim')
const cardsToolbar = findByClass(cardsView, 'nm-toolbar')
check('全局顶栏没有按钮', countButtons(cardsTopbar) === 0)
check('页签条只有 3 个页签按钮', countButtons(cardsTabstrip) === 3)
checkText({ text: textsOf(cardsToolbar) }, '定位卡页签动作', '新建定位卡')
checkText({ text: textsOf(cardsToolbar) }, '定位卡页签动作', '一键获取粉丝量')
checkText({ text: textsOf(cardsToolbar) }, '定位卡页签动作', '凭证设置')
checkText({ text: textsOf(cardsToolbar) }, '顶部刷新动作', '刷新')
checkText({ text: textsOf(cardsPanel) }, '页签提示文案', '定位卡只放人设')

// ---- 定位卡选中：右侧人设编辑 + 关联账号只读区，不含平台账号编辑
const editingView = renderTab('cards', { selected: 'card-1', form: fixture.cards[0] })
checkText(editingView, '右侧·编辑标题', '编辑：老板IP')
checkText(editingView, '右侧·编辑区标题', '编辑定位卡：老板IP')
checkText(editingView, '右侧·保存', '保存')
checkText(editingView, '右侧·保存并获取', '保存并获取')
checkText(editingView, '右侧·保存定位卡', '保存定位卡')
checkText(editingView, '右侧·保存并获取粉丝量', '保存并获取粉丝量')
checkText(editingView, '右侧·收起', '收起')
checkText(editingView, '右侧·复制上下文', '复制上下文')
checkText(editingView, '右侧·删除', '删除')
checkText(editingView, '右侧·定位卡名必填', '定位卡名 *')
checkText(editingView, '右侧·账号阶段', '账号阶段')
checkText(editingView, '右侧·人设字段', '内容赛道')
checkText(editingView, '右侧·内容策略', '内容策略')
checkText(editingView, '右侧·变现与边界', '变现与边界')
checkText(editingView, '右侧·口播上下文预览', '口播上下文预览')
checkText(editingView, '关联账号区', '关联的平台账号')
checkText(editingView, '关联账号名', '安思链')
checkText(editingView, '解除关联按钮', '解除关联')
checkText(editingView, '定位卡里不再有平台账号编辑', '定位卡只放人设')
check('定位卡编辑区不出现「新增平台账号」', !editingView.text.includes('新增平台账号'))
check('选中后不再显示空态', !editingView.text.includes('从左侧选一张定位卡'))
check('编辑区使用双栏（列表 + 详情）', hasClass(editingView, 'nm-split') && hasClass(editingView, 'nm-list-pane') && hasClass(editingView, 'nm-detail-pane'))
check('编辑区表单输入框使用 nm-input', editingView.nodes.some((n) => n.type === 'input' && String(n.props.className || '').includes('nm-input')))
check('编辑区文本域使用 nm-textarea', editingView.nodes.some((n) => n.type === 'textarea' && String(n.props.className || '').includes('nm-textarea')))
check('编辑区卡片使用 nm-card', findAllByClass(editingView, 'nm-card').length >= 5)

// ---- 自绘下拉（替代 native select）
const selectTriggers = editingView.nodes.filter((n) => String(n.props.className || '').includes('nm-select-trigger'))
check('自绘下拉触发器（全部平台 / 账号阶段）', selectTriggers.length >= 2)
check('自绘下拉为 combobox 且带 aria-expanded / aria-haspopup', selectTriggers.every((n) => n.props.role === 'combobox' && n.props['aria-expanded'] === false && n.props['aria-haspopup'] === 'listbox'))
check('页面不渲染原生 select 标签', !editingView.tags.includes('select'))
check('源码不再创建原生 select / date 控件', !/\bh\(\s*['"]select['"]/.test(source) && !source.includes('<select') && !/type:\s*['"]date['"]/.test(source))
check('自绘下拉键盘导航 + 外部点击关闭 + listbox/option 语义', ['ArrowDown', 'ArrowUp', 'Home', 'End', 'Escape', "key === 'Tab'", "document.addEventListener('mousedown'", "role: 'listbox'", "role: 'option'", "'aria-selected'"].every((s) => source.includes(s)))
check('自绘下拉选中态带对勾图标', source.includes("h(Icon, { name: 'check', size: 14, strokeWidth: 3 })"))

// 自绘下拉展开态（第 19/20 个 state 是第一个 Select 的 open / active）：listbox、选项、选中态对勾
const openSelectView = renderTab('cards', { extraStates: [true, 0] })
const openListbox = findRole(openSelectView, 'listbox')
const openOptions = openSelectView.nodes.filter((n) => n.props && n.props.role === 'option')
check('自绘下拉展开：listbox 面板', Boolean(openListbox) && String(openListbox.props.className).includes('nm-select-panel'))
checkText(openSelectView, '下拉选项·全部平台', '全部平台')
checkText(openSelectView, '下拉选项·抖音', '抖音')
checkText(openSelectView, '下拉选项·小红书', '小红书')
check('下拉选项数量（全部平台 + 9 个平台）与角色', openOptions.length === 10)
check('下拉选中项 aria-selected 且高亮', openOptions[0].props['aria-selected'] === true && String(openOptions[0].props.className).includes('is-selected'))
check('下拉选项带对勾图标（选中项内 Icon 组件）', openOptions[0].props.children.some((c) => c && typeof c.type === 'function'))
const openTrigger = openSelectView.nodes.find((n) => n.props && n.props.role === 'combobox')
check('下拉展开时 aria-expanded=true 且带 aria-activedescendant', Boolean(openTrigger) && openTrigger.props['aria-expanded'] === true && openTrigger.props['aria-activedescendant'] === 'nm-listbox-nm-filter-platform-opt-0')

// ---- 新建定位卡
const newView = renderTab('cards', { selected: 'new' })
checkText(newView, '新建·填入示例', '填入示例')
check('新建时不显示空态', !newView.text.includes('从左侧选一张定位卡'))
check('新建时显示示例按钮与保存按钮', newView.text.includes('保存定位卡') && newView.text.includes('保存并获取粉丝量'))

// ---- 平台账号页签：左列表 + 右账号编辑
const accountsView = renderTab('accounts')
checkText(accountsView, '账号页·左列表账号名', '安思链')
checkText(accountsView, '账号页·所属定位卡', '定位卡：老板IP')
checkText(accountsView, '账号页·右空态', '从左侧选一个平台账号')
checkText(accountsView, '账号页·账号数量', '1 个平台账号')
check('账号页不渲染定位卡编辑', !accountsView.text.includes('内容赛道'))
check('平台账号页签也是左右两栏', hasClass(accountsView, 'nm-split') && hasClass(accountsView, 'nm-list-pane') && hasClass(accountsView, 'nm-detail-pane'))
const accountsToolbar = findByClass(accountsView, 'nm-toolbar')
checkText({ text: textsOf(accountsToolbar) }, '平台账号页签动作', '新增平台账号')
checkText({ text: textsOf(accountsToolbar) }, '平台账号页签动作', '一键获取粉丝量')
check('平台账号页签时顶栏仍无按钮', countButtons(findByClass(accountsView, 'nm-topbar')) === 0)

const accountEditing = renderTab('accounts', { accountSelected: 'pa-1', accountForm: fixture.accounts[0] })
checkText(accountEditing, '账号编辑·标题', '账号：安思链')
checkText(accountEditing, '账号编辑·账号信息', '账号信息')
checkText(accountEditing, '账号编辑·关联定位卡', '关联定位卡')
checkText(accountEditing, '账号编辑·平台字段', '平台 *')
checkText(accountEditing, '账号编辑·保存账号', '保存账号')
checkText(accountEditing, '账号编辑·获取粉丝量', '获取粉丝量')
checkText(accountEditing, '账号编辑·删除', '删除')
checkText(accountEditing, '账号编辑·定位卡下拉项', '老板IP')
checkText(accountEditing, '账号编辑·自动采集来源', '手动填写')
check('账号编辑不再显示右空态', !accountEditing.text.includes('从左侧选一个平台账号'))
check('账号编辑使用自绘下拉（平台 + 关联定位卡）', accountEditing.nodes.filter((n) => String(n.props.className || '').includes('nm-select-trigger')).length >= 2 && !accountEditing.tags.includes('select'))

// ---- 凭证设置页签
const settingsView = renderTab('settings')
checkText(settingsView, '设置·采集设置', '采集设置')
checkText(settingsView, '设置·超时字段', '请求超时（毫秒）')
checkText(settingsView, '设置·代理字段', 'HTTP 代理（可选）')
checkText(settingsView, '设置·保存设置', '保存设置')
checkText(settingsView, '设置·返回定位卡', '返回定位卡')
checkText(settingsView, '设置·凭证说明', '面板只回显掩码')
checkText(settingsView, '设置·能力标签', '需要 Cookie')
checkText(settingsView, '设置·掩码回显', 'Cookie：xxxx')
checkText(settingsView, '设置·清除凭证', '清除该平台凭证')
check('设置页签不渲染定位卡列表', !settingsView.text.includes('老板IP'))
check('凭证页签按钮在内容区', textsOf(findByClass(settingsView, 'nm-toolbar')).includes('保存设置') && textsOf(findByClass(settingsView, 'nm-toolbar')).includes('返回定位卡'))
check('凭证页签时顶栏仍无按钮', countButtons(findByClass(settingsView, 'nm-topbar')) === 0)

// ---- 空态（Empty State）：72px 图标容器 + 标题 + 描述 + 单一 CTA
const emptyFixture = { ...fixture, cards: [], accounts: [] }
const emptyCards = renderTab('cards', { data: emptyFixture })
checkText(emptyCards, '定位卡空态·标题', '还没有定位卡')
checkText(emptyCards, '定位卡空态·描述', '点页签上方的「新建定位卡」')
check('定位卡空态使用 EmptyState', hasClass(emptyCards, 'nm-empty') && hasClass(emptyCards, 'nm-empty-icon') && hasClass(emptyCards, 'nm-empty-title') && hasClass(emptyCards, 'nm-empty-desc'))
const emptyAction = findByClass(emptyCards, 'nm-empty-action')
check('空态只有一个 CTA', Boolean(emptyAction) && countButtons(emptyAction) === 1)
const emptyAccounts = renderTab('accounts', { data: emptyFixture })
checkText(emptyAccounts, '账号空态·标题', '还没有平台账号')
checkText(emptyAccounts, '账号空态·CTA', '新增平台账号')
check('账号空态使用 EmptyState', hasClass(emptyAccounts, 'nm-empty'))

const filterView = renderTab('cards', { query: '不存在的关键词' })
checkText(filterView, '筛选无结果·标题', '没有匹配的定位卡')
checkText(filterView, '筛选无结果·描述', '换个关键词，或把平台筛选改成「全部平台」。')
checkText(filterView, '筛选无结果·清除筛选', '清除筛选')
check('筛选无结果使用 neutral 空态图标', hasClass(filterView, 'is-neutral'))

// ---- 加载态：shimmer 骨架屏（不是 Empty State）
const loadingView = renderTab('cards', { data: null })
check('加载态为 shimmer 骨架屏', hasClass(loadingView, 'nm-skeleton') && hasClass(loadingView, 'nm-skel') && !hasClass(loadingView, 'nm-empty'))
checkText(loadingView, '加载态文案', '加载中…')
check('加载态仍有顶栏与页面标题', hasClass(loadingView, 'nm-topbar') && loadingView.text.includes('新媒体工作台'))

// ---- 错误态：行内 Alert（有数据时）/ EmptyState + 重试（无数据时）
const errorView = renderTab('cards', { data: null, loadError: 'ECONNREFUSED 127.0.0.1:1' })
check('无数据错误态使用 warning EmptyState', hasClass(errorView, 'nm-empty') && hasClass(errorView, 'is-warning'))
checkText(errorView, '错误态·标题', '面板数据加载失败')
checkText(errorView, '错误态·说明', '可在对话里让 Agent 检查插件状态')
checkText(errorView, '错误态·重试按钮', '重试')
checkText(errorView, '错误态·技术细节折叠展示', 'ECONNREFUSED 127.0.0.1:1')
check('错误态不渲染页签', !hasClass(errorView, 'nm-tabs-wrap'))
const errorWithData = renderTab('cards', { loadError: 'http 502' })
check('有数据时错误用行内 Alert', hasClass(errorWithData, 'nm-alert--danger') && errorWithData.text.includes('面板数据加载失败：http 502（可在对话里让 Agent 检查插件状态）'))
check('行内 Alert 带重试按钮', errorWithData.text.includes('重试') && findButtons(errorWithData).some((n) => textsOf(n).includes('重试')))

// ---- 反馈：成功 / 警告 / 失败行内 Alert（不依赖字符图标）
const okNotice = renderTab('cards', { notice: { kind: 'ok', text: '已保存定位卡「老板IP」。' } })
check('成功反馈为 success Alert', hasClass(okNotice, 'nm-alert--success') && okNotice.text.includes('已保存定位卡「老板IP」。'))
const warnNotice = renderTab('cards', { notice: { kind: 'warn', text: '部分平台需手动填写。' } })
check('警告反馈为 warning Alert', hasClass(warnNotice, 'nm-alert--warning') && warnNotice.text.includes('部分平台需手动填写。'))
const errNotice = renderTab('cards', { notice: { kind: 'err', text: '保存失败：offline' } })
check('失败反馈为 danger Alert 且 role=alert', hasClass(errNotice, 'nm-alert--danger') && findRole(errNotice, 'alert') !== null && errNotice.text.includes('保存失败：offline'))

// ---- 按钮加载态（aria-busy + spinner）
const savingView = renderTab('cards', { selected: 'card-1', form: fixture.cards[0], busy: 'save' })
const savingButtons = findButtons(savingView).filter((n) => textsOf(n).includes('保存中…'))
check('保存中按钮带 aria-busy', savingButtons.length >= 1 && savingButtons.every((n) => n.props['aria-busy'] === true))
check('加载中按钮含 spinner', hasClass(savingView, 'nm-spinner'))

// ---- MindLink 确认弹窗：删除定位卡
const cardModal = renderTab('cards', { selected: 'card-1', form: fixture.cards[0], confirmId: 'card-1' })
const cardDialog = findRole(cardModal, 'dialog')
check('删除定位卡·显示遮罩', hasClass(cardModal, 'nm-modal-overlay'))
check('删除定位卡·显示 dialog 且 aria-modal', Boolean(cardDialog) && cardDialog.props['aria-modal'] === 'true')
check('删除定位卡·dialog 关联标题与描述', Boolean(cardDialog) && cardDialog.props['aria-labelledby'] === 'nm-confirm-title' && cardDialog.props['aria-describedby'] === 'nm-confirm-desc')
check('删除定位卡·56px 危险图标容器', findAllByClass(cardModal, 'nm-modal-icon').some((n) => String(n.props.className).includes('is-danger')))
checkText(cardModal, '删除定位卡·标题', '删除这张定位卡？')
checkText(cardModal, '删除定位卡·说明', '删除后不可恢复；它关联的平台账号会保留在「平台账号」页签，可重新关联。')
checkText(cardModal, '删除定位卡·取消', '取消')
checkText(cardModal, '删除定位卡·确认', '确认删除')
check('删除定位卡·弹窗两个按钮（取消 + 危险实心）', Boolean(cardDialog) && countButtons(cardDialog) === 2)
check('删除定位卡·确认按钮为 Danger Fill', cardModal.nodes.some((n) => n.type === 'button' && String(n.props.className || '').includes('nm-btn--danger') && textsOf(n).includes('确认删除')))
check('删除定位卡·取消按钮为 Secondary', cardModal.nodes.some((n) => n.type === 'button' && String(n.props.className || '').includes('nm-btn--secondary') && textsOf(n).includes('取消')))
check('遮罩支持点击外部关闭', Boolean(findByClass(cardModal, 'nm-modal-overlay').props.onMouseDown))

// ---- MindLink 确认弹窗：删除平台账号
const accountModal = renderTab('accounts', { accountSelected: 'pa-1', accountForm: fixture.accounts[0], accountConfirmId: 'pa-1' })
check('删除账号·显示遮罩与 dialog', hasClass(accountModal, 'nm-modal-overlay') && Boolean(findRole(accountModal, 'dialog')))
checkText(accountModal, '删除账号·标题', '删除这个平台账号？')
checkText(accountModal, '删除账号·说明', '删除后不可恢复；删除平台账号不会影响它关联的定位卡。')
checkText(accountModal, '删除账号·确认', '确认删除')
check('删除账号·危险图标容器', findAllByClass(accountModal, 'nm-modal-icon').some((n) => String(n.props.className).includes('is-danger')))

// ---- MindLink 确认弹窗：填入示例覆盖（原 window.confirm）
const sampleModal = renderTab('cards', { selected: 'new', sampleConfirm: true })
check('填入示例·显示遮罩与 dialog', hasClass(sampleModal, 'nm-modal-overlay') && Boolean(findRole(sampleModal, 'dialog')))
checkText(sampleModal, '填入示例·标题', '填入示例？')
checkText(sampleModal, '填入示例·说明', '填入示例会覆盖当前已填的内容（只填示例文案，不会动已保存的数据），确定继续？')
checkText(sampleModal, '填入示例·取消', '取消')
checkText(sampleModal, '填入示例·确认', '填入示例')
check('填入示例·弹窗两个按钮', countButtons(findRole(sampleModal, 'dialog')) === 2)
check('填入示例·确认按钮为 Primary', sampleModal.nodes.some((n) => n.type === 'button' && String(n.props.className || '').includes('nm-btn--primary') && textsOf(n).includes('填入示例')))
check('填入示例·非危险图标容器', findAllByClass(sampleModal, 'nm-modal-icon').every((n) => !String(n.props.className).includes('is-danger')))
check('默认不显示确认弹窗', !hasClass(cardsView, 'nm-modal') && !hasClass(editingView, 'nm-modal'))

// ---- 交互可访问性静态断言（ESC / 焦点归还 / 焦点圈定 / 按钮 type）
check('确认弹窗 ESC 关闭', source.includes("event.key === 'Escape'") && source.includes('setSampleConfirm(false)'))
check('确认弹窗关闭后焦点归还', source.includes('previousFocus.current = document.activeElement') && source.includes('prev.focus()'))
check('确认弹窗 Tab 焦点圈定', source.includes("querySelectorAll('button:not([disabled])')"))
check('按钮统一 type=button', source.includes("type: 'button'") && !/h\(\s*'button',\s*\{\s*onClick/.test(source))
check('图标按钮/输入带 aria-label', source.includes("'aria-label': ariaLabel") && source.includes("'aria-label': '搜索定位卡、赛道、人设'") && source.includes("ariaLabel: '按平台筛选'"))
check('使用 :focus-visible 焦点环', source.includes(':focus-visible'))

// ---- 布局静态断言：容器自撑满不溢出、只有内容区滚动、左右两栏
const cssStart = source.indexOf('const CSS = `')
const cssEnd = source.indexOf('`', cssStart + 13)
const css = source.slice(cssStart + 13, cssEnd)
check('外层自撑满且不溢出', /\.nm-root \{[^}]*overflow: hidden/s.test(css) && /\.nm-root \{[^}]*display: flex/s.test(css))
check('只有内容区滚动', css.includes('.nm-root .nm-scroll { flex: 1 1 auto; min-height: 0; overflow-y: auto;'))
check('页面底色 #F7F9FD', css.includes('background: var(--du-page-bg)'))
check('白色卡片 12px 圆角 + 微蓝阴影', /\.nm-root \.nm-card \{[^}]*border-radius: 12px;[^}]*box-shadow: var\(--du-sh\)/s.test(css))
check('内容区最大宽 1400px 居中', css.includes('.nm-root .nm-page { width: 100%; max-width: 1400px; margin: 0 auto;'))
check('桌面四列 KPI', css.includes('grid-template-columns: repeat(4, minmax(0, 1fr))'))
check('响应式断点 1100 / 760 / 640', css.includes('@media (max-width: 1100px)') && css.includes('@media (max-width: 760px)') && css.includes('@media (max-width: 640px)'))
check('左栏 sticky（62px 让开页签条）', css.includes('.nm-root .nm-list-pane { flex: 0 0 320px; min-width: 260px; max-width: 360px; position: sticky; top: 62px;'))

// ---- 页签切换回顶部（保留滚动位置语义：仅切页签回顶，轮询刷新不重置）
check('切页签时回页面顶部', source.includes("scroller.scrollTo({ top: 0 })") && source.includes('const selectTab = (nextTab) =>'))

// ---- MindLink v2.0 设计规范落地（静态断言源码）
const requiredTokens = [
  '--du-brand: #3662EC',
  '--du-brand-press: #2753D9',
  '--du-brand-hover: #4A74F0',
  '--du-brand-disable: #ADBDED',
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
  '--du-line-brand: #D5DFFA',
  '--du-success: #2DAC0C',
  '--du-danger: #FF4245',
  '--du-warning: #FF8F1F',
  '--du-sh-focus',
  '--du-font-zh: "Noto Sans SC"',
  '--du-font-en: "Inter"',
  'font-variant-numeric: tabular-nums',
  'prefers-reduced-motion',
  'prefers-reduced-transparency',
  'backdrop-filter: blur',
  'animation: nm-shimmer 1.4s linear infinite',
  '@keyframes nm-modal-in',
  'animation-delay: 40ms',
]
for (const token of requiredTokens) check(`设计 Token：${token}`, source.includes(token))
check('页面标题 32px 600', css.includes('font-size: 32px; font-weight: 600;'))
check('卡片标题 16px、Hero 32px、正文 14px', css.includes('.nm-root .nm-card-title { margin: 0; font-family: var(--du-font-zh); font-size: 16px;') && css.includes('font-size: 14px; line-height: 1.6;'))
check('不再引用宿主旧主题变量 --dsw-alias', !source.includes('--dsw-alias'))
check('旧主题/第二强调色已移除（#2563eb / #b91c1c）', !source.includes('#2563eb') && !source.includes('#b91c1c') && !source.includes('#15803d'))
check('不使用左侧装饰色条（无 border-left / borderLeft）', !/border-left\s*:/.test(source) && !source.includes('borderLeft'))
check('渲染样式对象中也没有 borderLeft', cardsView.styles.every((s) => !s.borderLeft) && editingView.styles.every((s) => !s.borderLeft))
check('不使用 emoji / 箭头字符作为功能图标', !/[▸▾✓✔→←↑↓●•]|[\u{1F300}-\u{1FAFF}]/u.test(source))
check('不使用 9/10/11px 字号', !/font-size:\s*(9|10|11)(\.\d+)?px/.test(source) && !/fontSize:\s*(9|10|11)\b/.test(source))
const fontSizes = [...source.matchAll(/font-size:\s*([\d.]+)px/g)].map((m) => Number(m[1]))
check('所有字号 >= 12px（桌面最小值）', fontSizes.length > 0 && fontSizes.every((n) => n >= 12))
check('不使用字重 700 以上', !/font-weight:\s*(700|800|900)/.test(source))
check('图标全部内联 SVG（stroke=currentColor）', source.includes("stroke: 'currentColor'") && source.includes("strokeLinecap: 'round'") && !/fontawesome|iconfont|cdn\.jsdelivr\.net\/npm\/@fortawesome/i.test(source))
check('不使用原生 window.confirm', !source.includes('window.confirm'))
check('危险按钮使用红色阴影（不使用品牌蓝）', source.includes('rgba(255,66,69,.28)'))
check('主按钮 hover 品牌蓝 / active press', css.includes('.nm-root .nm-btn--primary:hover:not(:disabled) { background: var(--du-brand-hover)') && css.includes('.nm-root .nm-btn--primary:active:not(:disabled) { background: var(--du-brand-press)'))
check('按钮四态：hover / active / focus-visible / disabled', ['.nm-btn--primary:hover', '.nm-btn--primary:active', '.nm-btn:focus-visible', '.nm-btn--primary:disabled', '.nm-btn--ghost:hover', '.nm-btn--danger-ghost:hover', '.nm-btn--danger:hover'].every((s) => css.includes(s)))
check('输入框 36px / 圆角 8 / placeholder 用 text-4', /\.nm-root \.nm-input, \.nm-root \.nm-textarea \{[^}]*height: 36px;[^}]*border-radius: 8px;/s.test(css) && css.includes('.nm-root input::placeholder, .nm-root textarea::placeholder { color: var(--du-text-4);'))
check('输入框 focus 品牌色 + 焦点光晕', css.includes('.nm-root .nm-input:focus, .nm-root .nm-textarea:focus { border-color: var(--du-brand); box-shadow: var(--du-sh-focus); }'))
check('所有 CSS 选择器以 .nm-root 开头', (() => {
  const lines = css.split('\n').filter((line) => /^\s*\.nm-/.test(line))
  return lines.length > 30 && lines.every((line) => /^\s*\.nm-root(\s|,|\{|::|\*)/.test(line))
})())
check('卡片无彩色顶条 / 无 inset 竖条', !/border-top:\s*3px|box-shadow:\s*inset\s+[^;]*0\s+0/.test(css))

// ---- 动效：200ms 默认、hover 120ms、弹窗 320ms、指示器 200ms、reduced-motion 降级
check('动效时长 token 120 / 200 / 320', css.includes('--du-dur-fast: 120ms') && css.includes('--du-dur-normal: 200ms') && css.includes('--du-dur-slow: 320ms'))
check('hover 120ms、入场 200ms ease-out、弹窗 320ms 弹簧', css.includes('transition: color var(--du-dur-fast)') && css.includes('animation: nm-rise var(--du-dur-normal) var(--du-ease-out) both') && css.includes('animation: nm-modal-in var(--du-dur-slow) var(--du-ease-spring) both'))
check('页签滑块 200ms', css.includes('.nm-root .nm-tab-indicator { position: absolute; left: 0; bottom: 0; height: 2px;') && css.includes('transition: transform var(--du-dur-normal) var(--du-ease-default), width var(--du-dur-normal) var(--du-ease-default)'))
check('数字 count-up 1200ms ease-out', source.includes('requestAnimationFrame') && source.includes('duration = 1200') && source.includes('Math.pow(1 - progress, 3)'))
check('prefers-reduced-motion 下全部降级', css.includes('@media (prefers-reduced-motion: reduce)') && css.includes('animation-duration: .01ms !important'))
check('prefers-reduced-transparency 下降级遮罩模糊', css.includes('@media (prefers-reduced-transparency: reduce)') && css.includes('backdrop-filter: none'))
check('卡片列表 stagger 入场', css.includes('.nm-root .nm-list-row:nth-child(2) { animation-delay: 40ms; }') && css.includes('.nm-root .nm-kpi:nth-child(2) { animation-delay: 40ms; }'))

// ---- 确认弹窗尺寸与视觉规范（360px / 56px 图标容器 / blur / 阴影）
check('确认弹窗 360px、圆角 14px、xl 阴影', /\.nm-root \.nm-modal \{ width: 100%; max-width: 360px;[^}]*border-radius: 14px;[^}]*box-shadow: var\(--du-sh-xl\)/.test(css))
check('确认弹窗图标容器 56px 圆角 14px', /\.nm-root \.nm-modal-icon \{ width: 56px; height: 56px;[^}]*border-radius: 14px;/.test(css))
check('遮罩 rgba(15,27,60,.35) + blur(8px)', css.includes('background: rgba(15,27,60,.35); backdrop-filter: blur(8px)'))
check('空态图标容器 72px / 圆角 16px / 图标 32px', /\.nm-root \.nm-empty-icon \{ width: 72px; height: 72px; border-radius: 16px;/.test(css) && source.includes('h(Icon, { name: icon, size: 32 })'))

console.log(`\n渲染节点: ${cardsView.tags.length} 个元素 / ${cardsView.texts.length} 段文本`)
console.log(failed === 0 ? 'ALL PASS' : `${failed} FAILED`)
process.exit(failed === 0 ? 0 : 1)
