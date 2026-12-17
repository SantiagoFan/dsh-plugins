/**
 * 面板渲染冒烟测试：用 vm 加载 client.js，喂假 React 和假 Host state，
 * 不需要浏览器、不需要安装 React。检查侧边栏/主面板注册、主要文案、分组与编辑态；
 * 同时做 MindLink v2.0 设计系统的静态断言（token、禁用项、自绘下拉 / 日期面板、
 * 弹窗、四态与空 / 错 / 加载态），防止视觉改造回退。
 */
import fs from 'node:fs'
import vm from 'node:vm'

const source = fs.readFileSync(new URL('../client.js', import.meta.url), 'utf8')

let definition = null
const sandbox = {
  window: {
    __ModuleLoader__: {
      load(candidate) {
        definition = candidate
      },
    },
  },
  document: { visibilityState: 'visible' },
  fetch: async () => {
    throw new Error('渲染测试不应该发请求')
  },
  setInterval: () => 0,
  clearInterval: () => {},
  setTimeout: () => 0,
  clearTimeout: () => {},
  console,
}
vm.runInNewContext(source, sandbox)

const failures = []
const check = (label, condition, detail) => {
  if (condition) console.log(`ok - ${label}`)
  else {
    failures.push(label)
    console.log(`FAIL - ${label}${detail ? ` :: ${detail}` : ''}`)
  }
}

check('模块 id 正确', definition && definition.id === '@mindlink-ai/dsh-todo-workbench', definition && definition.id)

const FRAGMENT = Symbol('Fragment')
let stateCallIndex = 0
let stateOverrides = {}
const fakeReact = {
  Fragment: FRAGMENT,
  createElement(type, props, ...children) {
    const merged = { ...(props || {}) }
    const flat = children.flat(Infinity).filter((child) => child !== null && child !== undefined && child !== false)
    if (flat.length) merged.children = flat.length === 1 ? flat[0] : flat
    return { type, props: merged }
  },
  useState(initial) {
    const index = stateCallIndex
    stateCallIndex += 1
    if (Object.prototype.hasOwnProperty.call(stateOverrides, index)) return [stateOverrides[index], () => {}]
    return [typeof initial === 'function' ? initial() : initial, () => {}]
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

const client = definition.factory((id) => {
  if (id === 'react') return fakeReact
  throw new Error(`意外的依赖：${id}`)
})

const registrations = []
const injections = []
const ctx = {
  slots: {
    inject(key, callback) {
      injections.push(key)
      callback()
      return () => {}
    },
    register(options, component) {
      registrations.push({ options, component })
      return () => {}
    },
  },
}
client.apply(ctx)

check('inject slots', Array.isArray(client.inject) && client.inject.includes('slots'))
check('注入 sidebar.panellist 与 main', injections.includes('sidebar.panellist') && injections.includes('main'), injections.join(','))
const sidebar = registrations.find((item) => item.options.name === 'sidebar.panellist')
const main = registrations.find((item) => item.options.name === 'main')
check('侧边栏 id/order/label 正确', sidebar && sidebar.options.id === 'todo-workbench' && sidebar.options.order === 8.5 && sidebar.options.label() === '待办事项', JSON.stringify(sidebar && sidebar.options))
check('主面板 key 与侧边栏 id 一致', main && main.options.key === 'todo-workbench', JSON.stringify(main && main.options))

const icon = sidebar.component({ size: 18, active: true })
check('侧边栏图标是 svg', icon && icon.type === 'svg' && icon.props.width === 18 && icon.props.height === 18)

const fixture = {
  ok: true,
  version: 1,
  today: '2026-11-23',
  todos: [
    {
      id: 'td-1',
      title: '周五前把报价单发给王总',
      note: '先确认折扣再发',
      category: '工作',
      priority: 'high',
      status: 'open',
      dueDate: '2026-11-21',
      tags: ['客户', '报价'],
      source: 'agent',
      createdAt: '2026-11-20T02:00:00.000Z',
      updatedAt: '2026-11-20T02:00:00.000Z',
      completedAt: '',
      bucket: 'overdue',
      overdueDays: 2,
      priorityLabel: '高',
    },
    {
      id: 'td-2',
      title: '准备周会材料',
      note: '',
      category: '工作',
      priority: 'medium',
      status: 'open',
      dueDate: '2026-11-23',
      tags: [],
      source: 'panel',
      createdAt: '2026-11-21T02:00:00.000Z',
      updatedAt: '2026-11-21T02:00:00.000Z',
      completedAt: '',
      bucket: 'today',
      overdueDays: 0,
      priorityLabel: '中',
    },
    {
      id: 'td-3',
      title: '整理书桌',
      note: '',
      category: '生活',
      priority: 'low',
      status: 'open',
      dueDate: '',
      tags: ['家务'],
      source: 'panel',
      createdAt: '2026-11-22T02:00:00.000Z',
      updatedAt: '2026-11-22T02:00:00.000Z',
      completedAt: '',
      bucket: 'none',
      overdueDays: 0,
      priorityLabel: '低',
    },
    {
      id: 'td-4',
      title: '已完成的旧事',
      note: '',
      category: '工作',
      priority: 'medium',
      status: 'done',
      dueDate: '',
      tags: [],
      source: 'panel',
      createdAt: '2026-11-19T02:00:00.000Z',
      updatedAt: '2026-11-22T02:00:00.000Z',
      completedAt: '2026-11-22T02:30:00.000Z',
      bucket: 'done',
      overdueDays: 0,
      priorityLabel: '中',
    },
  ],
  stats: { total: 4, open: 3, done: 1, today: 1, week: 0, overdue: 1, doneToday: 0 },
  categories: ['工作', '生活', '学习', '其他'],
  priorities: [
    { key: 'high', label: '高' },
    { key: 'medium', label: '中' },
    { key: 'low', label: '低' },
  ],
  dataFile: 'C:\\Users\\Administrator\\.dsh\\todo-workbench\\todos.json',
  warning: '',
  hint: '',
}

const expand = (node) => {
  let current = node
  while (current && typeof current === 'object' && typeof current.type === 'function') {
    current = current.type(current.props || {})
  }
  return current
}

const textOf = (input, out = []) => {
  const node = expand(input)
  if (node === null || node === undefined || node === false) return out
  if (typeof node === 'string' || typeof node === 'number') {
    out.push(String(node))
    return out
  }
  if (Array.isArray(node)) {
    for (const item of node) textOf(item, out)
    return out
  }
  if (node.props && node.props.children !== undefined) textOf(node.props.children, out)
  return out
}
const collect = (input, predicate, out = []) => {
  const node = expand(input)
  if (node === null || node === undefined || typeof node !== 'object') return out
  if (Array.isArray(node)) {
    for (const item of node) collect(item, predicate, out)
    return out
  }
  if (predicate(node)) out.push(node)
  if (node.props) collect(node.props.children, predicate, out)
  return out
}
const inputByPlaceholder = (root, placeholder) =>
  collect(root, (node) => node.props && node.props.placeholder === placeholder)[0]
const buttonsWithText = (root) =>
  collect(root, (node) => node.type === 'button').map((node) => textOf(node.props.children).join(''))

const renderWith = (overrides) => {
  stateCallIndex = 0
  stateOverrides = { 0: fixture, ...(overrides || {}) }
  return main.component()
}

// 第一屏：全部页签
const first = renderWith()
const text = textOf(first).join('\n')
check('标题「待办事项」', text.includes('待办事项'))
check('日期行', text.includes('11月23日'))
check('四个统计卡', ['待办中', '今天', '逾期', '已完成'].every((label) => text.includes(label)))
check('快速添加占位文字', Boolean(inputByPlaceholder(first, '要做什么？例如：周五前把报价单发给王总')))
check('搜索框存在', Boolean(inputByPlaceholder(first, '搜索待办')))
check('五个页签', ['未完成', '今天', '本周', '日历', '已完成'].every((label) => text.includes(label)))
check('未完成行有明确的完成按钮', buttonsWithText(first).includes('完成'))
check('逾期分组标题', text.includes('逾期'))
check('今天分组标题', text.includes('今天'))
check('待办标题渲染', text.includes('周五前把报价单发给王总'))
check('逾期天数文案', text.includes('逾期 2 天'))
check('对话来源标记', text.includes('对话'))
check('分类文案', text.includes('工作') && text.includes('生活'))
check('标签渲染', text.includes('#客户') && text.includes('#报价'))
check('删除按钮默认不确认', text.includes('删除') && !text.includes('确认删除'))
check('未完成列表不显示恢复按钮', !text.includes('恢复'))
check('数据文件路径', text.includes('todos.json'))
check('无截止日期分组', text.includes('无截止日期'))
check('空状态未误显示', !text.includes('还没有待办'))

// 已完成页签
const done = renderWith({ 4: 'done' })
const doneText = textOf(done).join('\n')
check('已完成页签显示完成项', doneText.includes('已完成的旧事'))
check('已完成页签不显示未完成项', !doneText.includes('整理书桌'))
check('已完成页签显示清理按钮', doneText.includes('清理全部已完成'))
check('已完成页签提供恢复入口', doneText.includes('恢复') && doneText.includes('撤回为未完成'))
check('已完成行有恢复按钮', buttonsWithText(done).includes('恢复'))

// 日历页签
const calendar = renderWith({ 4: 'calendar', 14: '2026-11', 15: '2026-11-23' })
const calendarText = textOf(calendar).join('\n')
check('日历显示年月标题', calendarText.includes('2026年11月'))
check('日历显示本月统计', calendarText.includes('本月 2 条未完成'))
check('日历显示当天待办', calendarText.includes('准备周会材料'))
check('日历显示其他日期的待办', calendarText.includes('周五前把报价单发给王总'))
check('日历提供在这天添加', buttonsWithText(calendar).includes('在这天添加'))
check('日历选中日待办有完成按钮', buttonsWithText(calendar).includes('完成'))
check('日历有月切换按钮', buttonsWithText(calendar).includes('回到今天'))
check('日历列出未安排日期的待办', calendarText.includes('未安排日期') && calendarText.includes('整理书桌') && calendarText.includes('还有 1 条没设截止日期'))

// 编辑态
const draft = { title: '周五前把报价单发给王总', note: '先确认折扣再发', category: '工作', priority: 'high', dueDate: '2026-11-21', tags: '客户、报价' }
const edit = renderWith({ 9: 'td-1', 10: draft })
const editText = textOf(edit).join('\n')
check('编辑态显示保存快捷键提示', editText.includes('Ctrl / ⌘ + Enter 保存'))
check('编辑态显示保存按钮', editText.includes('保存'))
const editTitleInput = inputByPlaceholder(edit, '要做什么？')
check('编辑态标题输入框带原内容', Boolean(editTitleInput) && editTitleInput.props.value === '周五前把报价单发给王总', editTitleInput && editTitleInput.props.value)

// 空列表
const empty = renderWith({ 0: { ...fixture, todos: [], stats: { total: 0, open: 0, done: 0, today: 0, week: 0, overdue: 0, doneToday: 0 } } })
const emptyText = textOf(empty).join('\n')
check('空列表显示引导', emptyText.includes('还没有待办') && emptyText.includes('记一条待办'))

// 只有已完成：未完成页签应引导去「已完成」
const onlyDone = renderWith({
  0: {
    ...fixture,
    todos: fixture.todos.filter((todo) => todo.status === 'done'),
    stats: { total: 1, open: 0, done: 1, today: 0, week: 0, overdue: 0, doneToday: 0 },
  },
})
const onlyDoneText = textOf(onlyDone).join('\n')
check('只剩已完成时提示查看已完成页签', onlyDoneText.includes('没有未完成的待办') && onlyDoneText.includes('已完成 1 条'))

// ---- 功能回归：视图过滤 / 搜索 / 分类 / 高亮（重排后行为不变）
const todayTab = renderWith({ 4: 'today' })
const todayTabText = textOf(todayTab).join('\n')
check(
  '「今天」页签：包含逾期与今天到期，排除无日期与已完成',
  todayTabText.includes('周五前把报价单发给王总') && todayTabText.includes('准备周会材料') && !todayTabText.includes('整理书桌') && !todayTabText.includes('已完成的旧事'),
)
const searchTree = renderWith({ 5: '报价' })
const searchText = textOf(searchTree).join('\n')
check('搜索过滤：命中标题 / 标签，未命中被过滤', searchText.includes('周五前把报价单发给王总') && !searchText.includes('准备周会材料'))
const catTree = renderWith({ 6: '生活' })
const catText = textOf(catTree).join('\n')
check('分类过滤：只显示所选分类', catText.includes('整理书桌') && !catText.includes('准备周会材料'))
const flashTree = renderWith({ 13: 'td-1' })
const flashRow = collect(flashTree, (node) => node.props && node.props['data-todo-id'] === 'td-1')[0]
check('新增 / 对话新增高亮：使用品牌浅底而非左侧色条', Boolean(flashRow) && String(flashRow.props.className).includes('is-flash'))
const viewEmpty = renderWith({
  4: 'today',
  0: { ...fixture, todos: [fixture.todos[2]], stats: { total: 1, open: 1, done: 0, today: 0, week: 0, overdue: 0, doneToday: 0 } },
})
const viewEmptyText = textOf(viewEmpty).join('\n')
check('「今天」页签无结果：视图空态 + 查看全部未完成 CTA', viewEmptyText.includes('当前视图没有待办') && buttonsWithText(viewEmpty).includes('查看全部未完成'))

// ============================================================
// MindLink v2.0：设计 token / 禁用项 / 自绘控件 / 状态反馈断言
// ============================================================
const styleNodes = collect(first, (node) => node.type === 'style')
const css = styleNodes.length ? String(styleNodes[0].props.children) : ''
check('样式以 React 元素渲染在 root 内', styleNodes.length === 1 && css.length > 4000, `style=${styleNodes.length}, css=${css.length}`)
check('根节点 class 为 todo-wb-root', Boolean(first && first.props && first.props.className === 'todo-wb-root'), first && first.props && first.props.className)

// 这些字符串在源码 / 测试里以拼接或转义形式出现，避免被简单的 grep 误判。
const TOKENS = {
  oldAlias: ['--', 'dsw', '-alias-'].join(''),
  borderLeft: ['border', 'left'].join('-'),
  borderLeftCamel: ['border', 'Left'].join(''),
  inset: ['in', 'set'].join(''),
}
check('已移除旧 --dsw-alias-* 主题变量', !source.includes(TOKENS.oldAlias) && !css.includes(TOKENS.oldAlias))
check(
  '单一品牌色 #3662EC（含 hover / press）',
  /--du-brand:\s*#3662EC/.test(css) && /--du-brand-hover:\s*#4A74F0/.test(css) && /--du-brand-press:\s*#2753D9/.test(css) && !/#2563eb|#b91c1c|#15803d/i.test(source),
)
check('三层背景 token（#F7F9FD / #FFFFFF / #F5F8FF）', /--du-page-bg:\s*#F7F9FD/.test(css) && /--du-card-bg:\s*#FFFFFF/.test(css) && /--du-brand-tint:\s*#F5F8FF/.test(css))
check('字体双通道 Noto Sans SC + Inter + tabular-nums', css.includes('"Noto Sans SC"') && css.includes('"Inter"') && css.includes('font-variant-numeric: tabular-nums'))
check(
  '无左侧装饰色条（border-left / borderLeft / inset 竖条）',
  !new RegExp([TOKENS.borderLeft, TOKENS.borderLeftCamel, TOKENS.inset].join('|')).test(source),
)
const classTokens = Array.from(new Set(css.match(/\.[a-zA-Z][\w-]*/g) || []))
const foreignClasses = classTokens.filter((name) => !name.startsWith('.todo-wb-') && !/^\.is-[a-z-]+$/.test(name))
check('所有 CSS 类均在 todo-wb- 作用域内', foreignClasses.length === 0, foreignClasses.join(','))
const cssNoKeyframes = css.replace(/@keyframes[\s\S]*?\}\s*\}/g, '').replace(/\/\*[\s\S]*?\*\//g, '')
const selectorTexts = []
cssNoKeyframes.replace(/([^{}]+)\{/g, (whole, selector) => {
  const value = String(selector).trim()
  if (value && !value.startsWith('@')) selectorTexts.push(...value.split(',').map((item) => item.trim()))
  return whole
})
check(
  '所有 CSS 选择器以 .todo-wb- 开头',
  selectorTexts.length > 40 && selectorTexts.every((item) => item.startsWith('.todo-wb-')),
  selectorTexts.filter((item) => !item.startsWith('.todo-wb-')).slice(0, 5).join(' | '),
)
check('桌面最小字号 12px（CSS / 内联均无 9/10/11px）', !/font-size:\s*(?:[0-9]|1[01])px/.test(css) && !/fontSize:\s*(?:[0-9]|1[01])\b/.test(source))
check('placeholder 使用 --du-text-4', /::placeholder[^{]*\{[^}]*var\(--du-text-4\)/.test(css))
check(
  '输入框 36px 高 / 8px 圆角 / focus 品牌色 + 焦点环',
  /\.todo-wb-input, \.todo-wb-textarea \{[^}]*height: 36px[^}]*border-radius: 8px/.test(css) && /\.todo-wb-input:focus, \.todo-wb-textarea:focus \{[^}]*border-color: var\(--du-brand\)[^}]*var\(--du-sh-focus\)/.test(css),
)
check(
  '按钮四态（hover / active / focus-visible / disabled）',
  ['.todo-wb-btn--primary:hover:not(:disabled)', '.todo-wb-btn--primary:active:not(:disabled)', '.todo-wb-btn--primary:disabled', '.todo-wb-btn:focus-visible'].every((sel) => css.includes(sel)),
)
check('危险实心按钮 hover 使用红色阴影 rgba(255,66,69,.28)', css.includes('box-shadow: 0 6px 16px rgba(255,66,69,.28)'))
check('动效三档 120 / 200 / 320ms + ease-out', /--du-dur-fast:\s*120ms/.test(css) && /--du-dur-normal:\s*200ms/.test(css) && /--du-dur-slow:\s*320ms/.test(css) && /--du-ease-out:/.test(css))
check('focus-visible 与 prefers-reduced-motion 降级', /:focus-visible/.test(css) && /prefers-reduced-motion:\s*reduce/.test(css))
check('确认弹窗：backdrop blur + 320ms spring 入场', /backdrop-filter: blur\(8px\)/.test(css) && /todo-wb-modal-in var\(--du-dur-slow\) var\(--du-ease-spring\)/.test(css))
check('页签滑块 200ms ease-default', /todo-wb-tab-indicator \{[^}]*transition: transform var\(--du-dur-normal\) var\(--du-ease-default\), width var\(--du-dur-normal\) var\(--du-ease-default\)/.test(css))
check('源码不含 emoji 功能图标与箭头字符', !/[\u2190-\u2193\u2039\u203A\u25B8\u25BE\u2713]/.test(source) && !/[\u{1F300}-\u{1FAFF}\u{2700}-\u{27BF}]/u.test(source))
check('渲染文本不含功能字符图标（箭头等）', !/[\u2190-\u2193\u2039\u203A\u25B8\u25BE\u2713]/.test(text))

// ---- 原生控件禁用 + 自绘下拉 / 日期面板
const nativeSelectTag = ['<', 'select'].join('')
const nativeDateAttr = ['type', '=', '"date"'].join('')
check(
  '源码不保留 native select / date 输入',
  !source.includes(nativeSelectTag) && !source.includes(nativeDateAttr) && !/h\(\s*['"]select['"]/.test(source) && !/type:\s*['"]date['"]/.test(source),
)
const renderedSelects = collect(first, (node) => node.type === 'select')
const renderedDates = collect(first, (node) => node.type === 'input' && node.props.type === 'date')
check('渲染树不含 native select / input[type=date]', renderedSelects.length === 0 && renderedDates.length === 0, `${renderedSelects.length}/${renderedDates.length}`)
const combos = collect(first, (node) => node.type === 'button' && node.props.role === 'combobox')
check('自绘下拉：新增分类 / 优先级 / 分类筛选共 3 个触发器', combos.length === 3, String(combos.length))
check(
  '下拉触发器：aria-haspopup=listbox / aria-expanded=false / 可键盘操作',
  combos.every(
    (node) =>
      node.props['aria-haspopup'] === 'listbox' &&
      node.props['aria-expanded'] === false &&
      typeof node.props.onKeyDown === 'function' &&
      typeof node.props.onClick === 'function',
  ),
)
check('下拉触发器显示当前值文本', text.includes('优先级 中') && text.includes('全部分类') && text.includes('工作'))
const dateTriggers = collect(first, (node) => node.type === 'button' && node.props['aria-haspopup'] === 'dialog')
check(
  '自绘日期触发器：aria-haspopup=dialog / aria-expanded=false / 可键盘操作',
  dateTriggers.length === 1 && dateTriggers[0].props['aria-expanded'] === false && typeof dateTriggers[0].props.onKeyDown === 'function' && text.includes('选择日期'),
)
check('日期面板样式：fixed 浮层 / min 280 / max 360 / 12px 圆角', /\.todo-wb-date-panel \{[^}]*min-width: 280px; max-width: 360px;[^}]*border-radius: 12px/.test(css))
const editControls = renderWith({ 9: 'td-1', 10: draft })
const editCombos = collect(editControls, (node) => node.type === 'button' && node.props.role === 'combobox')
const editDates = collect(editControls, (node) => node.type === 'button' && node.props['aria-haspopup'] === 'dialog')
check('编辑态：分类 / 优先级自绘下拉 + 日期触发器', editCombos.length === 5 && editDates.length === 2, `${editCombos.length}/${editDates.length}`)

// ---- 空 / 错 / 加载态
const emptyFresh = renderWith({ 0: { ...fixture, todos: [], stats: { total: 0, open: 0, done: 0, today: 0, week: 0, overdue: 0, doneToday: 0 } } })
const emptyFreshText = textOf(emptyFresh).join('\n')
check(
  '空态：72px 图标容器 + 标题 + 描述 + 单一 CTA',
  /\.todo-wb-empty-icon \{ width: 72px; height: 72px;/.test(css) &&
    collect(emptyFresh, (node) => node.props && node.props.className === 'todo-wb-empty-icon').length === 1 &&
    emptyFreshText.includes('还没有待办') &&
    emptyFreshText.includes('记一条待办') &&
    buttonsWithText(emptyFresh).includes('添加第一条待办'),
)
check('空态只有一个 CTA 按钮', collect(emptyFresh, (node) => node.props && node.props.className === 'todo-wb-empty-action').length === 1)
const filteredTree = renderWith({ 5: '不存在的关键词' })
const filteredText = textOf(filteredTree).join('\n')
check('筛选无结果空态 + 清除筛选 CTA', filteredText.includes('没有符合条件的待办') && filteredText.includes('换个关键词或分类试试') && buttonsWithText(filteredTree).includes('清除筛选'))
const loadingTree = renderWith({ 0: null })
const loadingText = textOf(loadingTree).join('\n')
const loadingStatus = collect(loadingTree, (node) => node.props && node.props.role === 'status' && node.props['aria-busy'] === 'true')
check(
  '加载态：shimmer 骨架屏 + aria-busy + 加载中…',
  loadingText.includes('加载中…') && loadingStatus.length === 1 && collect(loadingTree, (node) => node.props && node.props.className === 'todo-wb-skel todo-wb-skel-kpi').length === 4,
  `text=${loadingText.includes('加载中…')} status=${loadingStatus.length} kpi=${collect(loadingTree, (node) => node.props && node.props.className === 'todo-wb-skel todo-wb-skel-kpi').length}`,
)
const errorTree = renderWith({ 0: null, 1: '无法连接面板接口，请稍后重试。' })
const errorText = textOf(errorTree).join('\n')
check('错误态：可读文案 + 重试 + 错误详情', errorText.includes('待办加载失败') && errorText.includes('未能读取本机待办数据') && errorText.includes('面板接口暂时不可用') && buttonsWithText(errorTree).includes('重试'))
const staleError = renderWith({ 1: '连接失败' })
const staleText = textOf(staleError).join('\n')
check('刷新失败：行内 Alert + 重试，已有列表仍可读', staleText.includes('面板接口暂时不可用：连接失败') && staleText.includes('周五前把报价单发给王总') && buttonsWithText(staleError).includes('重试'))

// ---- 展开新增表单 / 确认弹窗
const expanded = renderWith({ 7: true })
const expandedText = textOf(expanded).join('\n')
check(
  '「备注 / 标签」展开态：备注、标签输入 + 收起按钮',
  Boolean(inputByPlaceholder(expanded, '备注（可选）')) && Boolean(inputByPlaceholder(expanded, '标签：客户、报价')) && buttonsWithText(expanded).includes('收起'),
  buttonsWithText(expanded).join('|').slice(0, 200),
)
const del = renderWith({ 11: 'td-1' })
const delText = textOf(del).join('\n')
const delDialogs = collect(del, (node) => node.props && node.props.role === 'dialog')
check(
  '删除确认弹窗：role=dialog / aria-modal / labelledby / describedby',
  delDialogs.length === 1 && delDialogs[0].props['aria-modal'] === 'true' && Boolean(delDialogs[0].props['aria-labelledby']) && Boolean(delDialogs[0].props['aria-describedby']),
)
check('删除确认弹窗：标题、待办名、取消 / 确认删除按钮', delText.includes('删除这条待办') && delText.includes('后无法恢复') && buttonsWithText(del).includes('取消') && buttonsWithText(del).includes('确认删除'))
const clearDlg = renderWith({ 4: 'done', 12: true })
const clearDlgText = textOf(clearDlg).join('\n')
check('清理全部已完成确认弹窗', clearDlgText.includes('清理全部已完成？') && clearDlgText.includes('确认清理全部（1）') && buttonsWithText(clearDlg).includes('取消'))
const plainAfter = renderWith({})
check('默认无弹窗（确认弹窗只在打开时渲染）', collect(plainAfter, (node) => node.props && node.props.role === 'dialog').length === 0)

// ---- 可访问性与页签语义
check(
  '页签 role=tablist / tab / tabpanel 语义完整',
  collect(first, (node) => node.props && node.props.role === 'tablist').length === 1 &&
    collect(first, (node) => node.props && node.props.role === 'tab').every((node) => node.props.id && node.props['aria-controls'] && node.props['aria-selected'] !== undefined && node.props.tabIndex !== undefined) &&
    collect(first, (node) => node.props && node.props.role === 'tabpanel').length === 1,
)
check('KPI 数字使用 count-up 组件（todo-wb-num）', collect(first, (node) => node.type === 'span' && node.props && node.props.className === 'todo-wb-num').length >= 4)
check('复选框为自绘 role=checkbox 按钮', collect(first, (node) => node.type === 'button' && node.props.role === 'checkbox').length >= 3)

if (failures.length > 0) {
  console.error(`\n${failures.length} 项失败：${failures.join('、')}`)
  process.exitCode = 1
} else {
  console.log('\nclient-render 全部通过')
}
