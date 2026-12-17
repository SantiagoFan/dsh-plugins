/**
 * 客户端渲染冒烟 + 静态规范测试（不需要浏览器、不需要 React 安装）。
 *
 * 做法：用 Node 内置 vm 加载 client.js，喂一个假 React（createElement / useState / useRef /
 * useCallback / useMemo / useEffect），拿到注册到 main / settings.section 的组件，用真实结构的
 * fixture 渲染组件树，检查：
 *   1. 原有功能文案与结构都在（目录树、编辑器、索引状态、作者信息、路径设置、右键菜单、目录操作表单）
 *   2. 两种宿主形态：独立主面板（顶栏 + 内部滚动）与设置分区（embedded，无顶栏 + 索引/作者信息）
 *   3. 空态 / 加载骨架 / 错误态 / 行内反馈 / 确认弹窗 / 搜索筛选
 *   4. MindLink v2.0 设计规范落地：Token、字体、动效、无左侧色条 / emoji 图标、最小字号、无原生控件
 *   5. 交互与可访问性：按钮 type=button、tablist/tab/tabpanel、dialog aria-modal、aria-expanded 等
 *
 * 运行：node test/client-render.mjs
 */

import fs from 'node:fs'
import vm from 'node:vm'

const source = fs.readFileSync(new URL('../client.js', import.meta.url), 'utf8')

const NOW = 1765957000000
const DOC_A = '00-公司/公司概况.md'
const DOC_B = '00-公司/联系方式.md'
const DOC_C = '10-产品/星链助手-功能说明.md'
const DOC_D = '20-流程/报价流程.md'
const DOC_E = 'README.md'

const fixture = {
  ok: true,
  plugin: { name: '@mindlink-ai/dsh-company-knowledge', version: '2.0.0' },
  settings: { path: '\\\\NAS\\共享\\知识库' },
  root: { path: '\\\\NAS\\共享\\知识库', configured: true, exists: true, error: '', checkedAt: NOW },
  index: { docs: 5, chunks: 42, chars: 12345, building: false, lastScanMs: 321, lastIndexAt: NOW, skipped: 1, errors: [] },
  docs: [
    { relPath: DOC_A, title: '公司概况', summary: '内蒙古思链科技有限公司简介', tags: ['公司'] },
    { relPath: DOC_B, title: '联系方式', summary: '地址与电话', tags: [] },
    { relPath: DOC_C, title: '星链助手功能说明', summary: '产品功能与价格口径', tags: ['产品'] },
    { relPath: DOC_D, title: '报价流程', summary: '报价与审批流程', tags: ['流程'] },
    { relPath: DOC_E, title: 'README', summary: '知识库说明', tags: [] },
  ],
}

const TEXT_A =
  '---\ntitle: 公司概况\nsummary: 简介\n---\n\n# 公司概况\n\n内蒙古思链科技有限公司，专注人工智能与系统研发。'
const FM_A = 'title: 公司概况\nsummary: 简介'

const ERROR_STATUS = {
  ...fixture,
  index: {
    ...fixture.index,
    errors: Array.from({ length: 7 }, (_, i) => ({ path: `20-流程/坏文件${i + 1}.md`, message: `解析失败 ${i + 1}` })),
  },
}

const EMPTY_STATUS = {
  ...fixture,
  docs: [],
  index: { docs: 0, chunks: 0, chars: 0, building: false, lastScanMs: null, lastIndexAt: null, skipped: 0, errors: [] },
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
const components = {}

const fakeCtx = {
  slots: {
    inject(name, callback) {
      callback()
    },
    register(options, component) {
      registered.push({ name: options.name, id: options.id || options.key })
      if (options.name === 'main') components.main = component
      if (options.name === 'settings.section') components.settings = component
      if (options.name === 'sidebar.panellist') components.sidebar = component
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
if (!def || def.id !== '@mindlink-ai/dsh-company-knowledge') throw new Error('module id mismatch or not loaded')
const mod = def.factory((name) => {
  if (name === 'react') return fakeReact
  throw new Error(`unexpected require(${name})`)
})
mod.apply(fakeCtx)

if (!components.main) throw new Error('main panel was not registered')
if (!components.settings) throw new Error('settings.section was not registered')
if (!components.sidebar) throw new Error('sidebar.panellist was not registered')
console.log('registered slots:', registered.map((r) => `${r.name}:${r.id}`).join(', '))

// ------------------------------------------------------- 渲染组件树并收集
function collect(tree) {
  const texts = []
  const tags = []
  const classNames = []
  const elements = []
  function walk(node) {
    if (node === null || node === undefined || node === false || node === true) return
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
    if (typeof type === 'string') {
      tags.push(type)
      elements.push({ tag: type, props: props || {} })
      if (props && typeof props.className === 'string') classNames.push(props.className)
    }
    if (type === 'style') return
    walk(props ? props.children : undefined)
  }
  walk(tree)
  return { text: texts.join('\n'), texts, tags, classNames, elements }
}

// CompanyKbView 的 useState 顺序（与 client.js 保持一致）：
// status / loadError / draft / busy / notice / pickerHint / pathOpen / selected / fileText /
// fileMeta / docLoading / docError / dirty / saving / viewMode / fmText / fmOpen / richError /
// richLoading / selection / fsAction / fsBusy / fsError / menu / refreshing / confirmState
const STATE_DEFAULTS = [
  ['status', fixture],
  ['loadError', ''],
  ['draft', '\\\\NAS\\共享\\知识库'],
  ['busy', ''],
  ['notice', null],
  ['pickerHint', ''],
  ['pathOpen', false],
  ['selected', ''],
  ['fileText', ''],
  ['fileMeta', null],
  ['docLoading', ''],
  ['docError', ''],
  ['dirty', false],
  ['saving', false],
  ['viewMode', 'rich'],
  ['fmText', ''],
  ['fmOpen', false],
  ['richError', ''],
  ['richLoading', false],
  ['selection', null],
  ['fsAction', null],
  ['fsBusy', false],
  ['fsError', ''],
  ['menu', null],
  ['refreshing', false],
  ['confirmState', null],
]

function render(component, overrides = {}, treeState = []) {
  stateQueue.length = 0
  for (const [key, fallback] of STATE_DEFAULTS) {
    stateQueue.push(Object.prototype.hasOwnProperty.call(overrides, key) ? overrides[key] : fallback)
  }
  for (const value of treeState) stateQueue.push(value)
  return collect(component())
}

const standalone = (overrides = {}, treeState = []) => render(components.main, overrides, treeState)
const embedded = (overrides = {}, treeState = []) => render(components.settings, { pathOpen: true, ...overrides }, treeState)

let failed = 0
function check(label, ok) {
  if (!ok) failed += 1
  console.log(`${ok ? 'PASS' : 'FAIL'} ${label}`)
}
function checkText(view, label, needle) {
  check(`${label}: ${needle}`, view.text.includes(needle))
}
function checkNoText(view, label, needle) {
  check(`${label}（不应出现）: ${needle}`, !view.text.includes(needle))
}
function hasClass(view, cls) {
  return view.classNames.some((value) => String(value).split(/\s+/).includes(cls))
}
function hasElement(view, tag, predicate) {
  return view.elements.some((el) => el.tag === tag && (!predicate || predicate(el.props, el)))
}
function hasTextEq(view, needle) {
  return view.texts.includes(needle)
}

// =====================================================================
// 1. 注册与副作用面（不动 Host 接口）
// =====================================================================
check(
  '注册 3 个 slot（settings.section / sidebar.panellist / main）',
  registered.length === 3 &&
    registered[0].name === 'settings.section' &&
    registered[0].id === 'company-kb' &&
    registered[1].name === 'sidebar.panellist' &&
    registered[1].id === 'company-kb' &&
    registered[2].name === 'main' &&
    registered[2].id === 'company-kb',
)

const sidebarIcon = collect({ type: components.sidebar, props: { size: 18 } })
check('侧栏图标是内联 SVG（2px 描边、无填充）', sidebarIcon.tags.includes('svg') && hasElement(sidebarIcon, 'svg', (p) => p.fill === 'none' && p.stroke === 'currentColor' && p.strokeWidth === 2))

// =====================================================================
// 2. 独立主面板 · 默认视图
// =====================================================================
const base = standalone()
checkText(base, '顶栏面包屑', 'MindLink')
checkText(base, '页标题', '企业知识库')
checkText(base, '副标题', '按目录树浏览、编辑本地 / NAS 上的公司 Markdown 知识库；保存后自动重索引本篇，AI 可立即检索。')
checkText(base, '状态标签', '已连接')
checkText(base, '文档计数', '文档 5 篇')
checkText(base, '最近索引', '最近索引 ')
checkText(base, '按钮 · 知识库路径', '知识库路径')
checkText(base, '按钮 · 重新索引', '重新索引')
checkNoText(base, '路径卡默认收起（standalone）', '知识库位置')
checkText(base, '目录树标题', '文档目录')
checkText(base, '目录树计数', '5 篇')
checkText(base, '根目录行', '知识库根目录')
for (const label of ['00-公司', '10-产品', '20-流程', '公司概况', '联系方式', '星链助手-功能说明', '报价流程', 'README']) {
  checkText(base, '目录树节点', label)
}
checkText(base, '编辑器空态标题', '从左侧目录选一篇文档')
checkText(base, '编辑器空态说明', '默认富文本（所见即所得）编辑，可切「源码」改全文。保存（Ctrl+S）后自动重索引这一篇。')
checkText(base, '编辑器未选择提示', '未选择文档')
checkNoText(base, 'standalone 不渲染索引卡', '索引状态')
checkNoText(base, 'standalone 不渲染作者信息卡', '作者信息')
checkNoText(base, '未选择文档时不渲染未保存标签', '未保存')

check('根容器类名 cw-root', hasClass(base, 'cw-root'))
check('嵌入式类名不出现于独立面板', !hasClass(base, 'cw-root--embedded'))
check('64px 顶栏 cw-topbar', hasClass(base, 'cw-topbar'))
check('内部滚动容器 cw-scroll', hasClass(base, 'cw-scroll'))
check('内容页 cw-page / 标题 cw-h1', hasClass(base, 'cw-page') && hasClass(base, 'cw-h1'))
check('两栏结构 cw-browser（cw-tree + cw-editor）', hasClass(base, 'cw-browser') && hasClass(base, 'cw-tree') && hasClass(base, 'cw-editor'))
check('状态为品牌语义 tag（success）', base.classNames.some((c) => c === 'cw-tag cw-tag--success'))
check('空态使用 EmptyState（cw-empty / 72 图标容器）', hasClass(base, 'cw-empty') && hasClass(base, 'cw-empty-icon'))
check('主操作按钮为 Primary', base.classNames.some((c) => c.includes('cw-btn--primary')))
check('刷新按钮为纯图标按钮且有 aria-label', hasElement(base, 'button', (p) => p['aria-label'] === '刷新状态' && String(p.className).includes('cw-btn--icon')))
check('目录筛选输入框存在且带 aria-label', hasElement(base, 'input', (p) => p['aria-label'] === '筛选文档' && p.placeholder === '筛选 5 篇文档…'))
check('所有 button 都是 type=button', base.elements.filter((e) => e.tag === 'button').every((e) => e.props.type === 'button'))

// =====================================================================
// 3. 路径设置卡（展开）
// =====================================================================
const pathView = standalone({ pathOpen: true })
checkText(pathView, '路径卡标题', '知识库位置')
checkText(pathView, '路径卡说明', '填写公司 Markdown 知识库所在的本地或 NAS 文件夹。目录（含子目录）里的每个 .md 文件就是一篇文档，左侧按目录树展示。')
check('路径输入框带 NAS placeholder / aria-label', hasElement(pathView, 'input', (p) => String(p.placeholder).includes('NAS') && p['aria-label'] === '知识库路径'))
checkText(pathView, '浏览按钮', '浏览…')
checkText(pathView, '保存按钮', '保存并重建索引')
checkText(pathView, '路径状态', '路径可用')
checkText(pathView, '最近检查时间', '最近检查')
checkText(pathView, '按钮文案切换为收起路径', '收起路径')
check('路径卡 cw-card cw-card--path', hasClass(pathView, 'cw-card--path'))
check('路径输入框 cw-input cw-path-input', pathView.classNames.some((c) => c.includes('cw-input') && c.includes('cw-path-input')))
check('路径按钮 aria-expanded=true 且 aria-controls 指向路径卡', hasElement(pathView, 'button', (p) => p['aria-expanded'] === true && p['aria-controls'] === 'cw-path-card'))
check('路径卡 id=cw-path-card', hasElement(pathView, 'section', (p) => p.id === 'cw-path-card'))

// =====================================================================
// 4. 状态变体（未配置 / 路径不可用 / 索引中 / 重新索引忙碌）
// =====================================================================
const unconfigured = standalone({ status: { ...fixture, root: { configured: false, exists: false, error: '' }, docs: [], index: { ...fixture.index, docs: 0, lastIndexAt: null } }, pathOpen: true })
checkText(unconfigured, '未配置状态', '未配置')
checkText(unconfigured, '未配置说明', '尚未配置知识库路径。')
checkText(unconfigured, '未配置时编辑器空态', '从左侧目录选一篇文档')

const missingRoot = standalone({ status: { ...fixture, root: { configured: true, exists: false, error: 'ENOENT', path: 'Z:\\知识库' } }, pathOpen: true })
checkText(missingRoot, '路径不可用状态', '路径不可用')
checkText(missingRoot, '路径不可用说明', '路径不可用：ENOENT')

const building = standalone({ status: { ...fixture, index: { ...fixture.index, building: true } }, pathOpen: true })
checkText(building, '索引中状态', '索引中')
checkText(building, '扫描提示', '正在扫描 NAS…')
check('扫描提示带 spinner', building.classNames.some((c) => c.includes('cw-scan-line')) && building.classNames.some((c) => c === 'cw-spinner'))

const busyView = standalone({ busy: 'reindex' })
checkText(busyView, '重新索引中按钮文案', '索引中…')
check('忙碌时重新索引按钮 aria-busy 且 disabled', hasElement(busyView, 'button', (p) => p['aria-busy'] === true && p.disabled === true))
check('忙碌时其它操作按钮 disabled', hasElement(busyView, 'button', (p) => p.disabled === true && String(p.className).includes('cw-btn--secondary')))

// =====================================================================
// 5. 设置分区（embedded）：索引状态 + 作者信息 + 路径卡 + 只读目录树
// =====================================================================
const emb = embedded()
checkText(emb, '嵌入式标题', '企业知识库')
check('嵌入式根类名 cw-root--embedded / cw-embedded', hasClass(emb, 'cw-root') && hasClass(emb, 'cw-root--embedded') && hasClass(emb, 'cw-embedded'))
check('嵌入式不渲染 64px 顶栏', !hasClass(emb, 'cw-topbar'))
check('嵌入式展示路径卡', hasClass(emb, 'cw-card--path') && hasTextEq(emb, '知识库位置'))
check('嵌入式展示索引卡', hasClass(emb, 'cw-card--index') && hasTextEq(emb, '索引状态'))
check('嵌入式展示作者卡', hasClass(emb, 'cw-card--author') && hasTextEq(emb, '作者信息'))
checkText(emb, '索引 · 切块', '切块')
checkText(emb, '索引 · 字符数', '字符数')
checkText(emb, '索引 · 扫描耗时', '扫描耗时')
checkText(emb, '索引 · 最近索引', '最近索引')
checkText(emb, '索引 · 跳过文件', '跳过文件')
checkText(emb, '索引 · 错误', '错误')
check('索引数值与单位（文档 5 篇 / 切块 42 块 / 字符数 12345 / 扫描耗时 321 ms / 跳过 1 个 / 错误 0 条）', ['5', '42', '12345', '321', 'ms', '1', '个', '0', '条'].every((v) => emb.texts.includes(v)))
checkText(emb, '作者', '思链科技（MindLink）')
checkText(emb, '插件名', '@mindlink-ai/dsh-company-knowledge')
checkText(emb, '插件版本', 'v2.0.0')
checkText(emb, '能力说明', '本地 / NAS Markdown 企业知识库索引与检索；面板内按目录树浏览、编辑并保存文档（保存后自动重索引本篇）')
checkText(emb, '许可说明', 'MIT · 不上传数据；写操作只作用于知识库目录内的 .md 文件，并做路径与 mtime 冲突校验')
checkText(emb, '嵌入式操作 · 收起路径', '收起路径')
checkText(emb, '嵌入式操作 · 重新索引', '重新索引')
check('嵌入式不展示目录新增/删除表单', !hasClass(emb, 'cw-fsform'))
check('嵌入式目录树为只读（无根目录行、无右键菜单）', !hasTextEq(emb, '知识库根目录') && !hasClass(emb, 'cw-menu'))

const embErrors = embedded({ status: ERROR_STATUS })
checkText(embErrors, '错误列表标题', '索引错误（共 7 条，最多显示 5 条）')
checkText(embErrors, '错误 1', '20-流程/坏文件1.md')
checkText(embErrors, '错误 5', '20-流程/坏文件5.md')
checkNoText(embErrors, '错误 6 不展示', '坏文件6.md')
checkText(embErrors, '错误截断提示', '另有 2 条错误未显示。')
checkText(embErrors, '浏览器上方错误摘要', '索引错误 7 条：解析失败 1')
check('错误列表仅渲染 5 条', embErrors.classNames.filter((c) => c === 'cw-index-error').length === 5)
check('错误统计为 danger 态', embErrors.classNames.some((c) => c === 'cw-stat is-danger'))
check('错误摘要使用 warning Alert', embErrors.classNames.some((c) => c === 'cw-alert cw-alert--warning'))

// =====================================================================
// 6. 选中文档 · 富文本模式
// =====================================================================
const rich = standalone({ selected: DOC_A, fileText: TEXT_A, fmText: FM_A, fileMeta: { mtime: NOW, size: 120 } })
checkText(rich, '编辑器标题', '公司概况')
checkText(rich, '文档路径', DOC_A)
checkText(rich, '修改时间', '修改于 ')
checkText(rich, '保存按钮', '保存')
checkText(rich, '还原按钮', '还原')
checkText(rich, '模式 · 富文本', '富文本')
checkText(rich, '模式 · 源码', '源码')
checkText(rich, '文档属性按钮', '文档属性')
checkText(rich, 'front matter 预览', 'title: 公司概况 · summary: 简介')
check('富文本宿主 cw-rich-host', hasClass(rich, 'cw-rich-host'))
check('源码格式栏在富文本模式隐藏', !hasClass(rich, 'cw-formatbar'))
check('保存按钮未修改时 disabled', hasElement(rich, 'button', (p) => p.title === '保存（Ctrl+S）' && p.disabled === true))
check('还原按钮可用', hasElement(rich, 'button', (p) => p.title === '放弃未保存的修改，重新从磁盘读取' && p.disabled === false))
checkText(rich, '页脚 · 富文本', `${TEXT_A.split('\n').length} 行 · ${TEXT_A.length} 字符 · 富文本（所见即所得）· Ctrl+S 保存`)

const tablists = rich.elements.filter((e) => e.props.role === 'tablist')
const tabs = rich.elements.filter((e) => e.props.role === 'tab')
const tabpanel = rich.elements.find((e) => e.props.id === 'cw-editor-panel')
check('编辑模式 role=tablist', tablists.length === 1 && tablists[0].props['aria-label'] === '编辑模式')
check('两个 role=tab（富文本 / 源码）', tabs.length === 2 && tabs[0].props.id === 'cw-mode-rich' && tabs[1].props.id === 'cw-mode-source')
check('当前 tab aria-selected=true、tabIndex=0；另一个为 false/-1', tabs[0].props['aria-selected'] === true && tabs[0].props.tabIndex === 0 && tabs[1].props['aria-selected'] === false && tabs[1].props.tabIndex === -1)
check('tabpanel 关联 cw-editor-panel', Boolean(tabpanel) && tabpanel.props.role === 'tabpanel' && tabpanel.props['aria-labelledby'] === 'cw-mode-rich')
check('模式滑块初始在富文本（translateX(0px)）', hasElement(rich, 'span', (p) => String(p.className) === 'cw-seg-thumb' && p.style && p.style.transform === 'translateX(0px)'))

const dirty = standalone({ selected: DOC_A, fileText: TEXT_A, fmText: FM_A, dirty: true })
checkText(dirty, '未保存标签', '未保存')
check('脏文档时保存按钮可用', hasElement(dirty, 'button', (p) => p.title === '保存（Ctrl+S）' && p.disabled === false))
check('目录树标出未保存文档的圆点', dirty.classNames.some((c) => c === 'cw-tree-dirty'))

const saving = standalone({ selected: DOC_A, fileText: TEXT_A, fmText: FM_A, dirty: true, saving: true })
checkText(saving, '保存中按钮文案', '保存中…')
check('保存中按钮 aria-busy 且 disabled', hasElement(saving, 'button', (p) => p.title === '保存（Ctrl+S）' && p['aria-busy'] === true && p.disabled === true))
check('保存中还原按钮 disabled', hasElement(saving, 'button', (p) => p.title === '放弃未保存的修改，重新从磁盘读取' && p.disabled === true))

const fmOpenView = standalone({ selected: DOC_A, fileText: TEXT_A, fmText: FM_A, fmOpen: true })
check('文档属性展开：aria-expanded=true 且 textarea#cw-fm-editor 回显 fmText', hasElement(fmOpenView, 'button', (p) => p['aria-expanded'] === true && p['aria-controls'] === 'cw-fm-editor') && hasElement(fmOpenView, 'textarea', (p) => p.id === 'cw-fm-editor' && p.value === FM_A && String(p.className).includes('cw-fm-editor')))
check('文档属性 textarea 带 aria-label 与 placeholder', hasElement(fmOpenView, 'textarea', (p) => p['aria-label'] === '文档属性（YAML front matter）' && String(p.placeholder).includes('title: 文档标题')))

// =====================================================================
// 7. 选中文档 · 源码模式 + Markdown 格式栏
// =====================================================================
const sourceView = standalone({ selected: DOC_A, fileText: TEXT_A, fmText: FM_A, viewMode: 'source', dirty: true })
const sourceArea = sourceView.elements.find((e) => e.tag === 'textarea' && e.props.className === 'cw-code')
check('源码 textarea 回显 fileText 且带 aria-label', Boolean(sourceArea) && sourceArea.props.value === TEXT_A && String(sourceArea.props['aria-label']).startsWith('源码：'))
checkText(sourceView, '页脚 · 源码模式', `${TEXT_A.split('\n').length} 行 · ${TEXT_A.length} 字符 · 源码模式 · Ctrl+S 保存`)
check('格式栏 role=toolbar', sourceView.elements.some((e) => e.props.role === 'toolbar' && e.props['aria-label'] === 'Markdown 格式'))
const formatButtons = sourceView.elements.filter((e) => e.tag === 'button' && String(e.props.className).startsWith('cw-format-btn'))
check('格式栏 7 个按钮（B / I / H2 / 列表 / 引用 / 代码 / 链接）', formatButtons.length === 7 && ['B', 'I', 'H2', '列表', '引用', '代码', '链接'].every((label, i) => formatButtons[i].props.children === label))
check('格式按钮有 title / aria-label', hasElement(sourceView, 'button', (p) => p.title === '加粗（**文字**）' && p['aria-label'] === '加粗（**文字**）') && hasElement(sourceView, 'button', (p) => p.title === '斜体（*文字*）'))
checkText(sourceView, '源码模式显示未保存', '未保存')
checkNoText(sourceView, '源码模式不显示文档属性行', '文档属性')
check('源码模式滑块在右侧（translateX(62px)）', hasElement(sourceView, 'span', (p) => String(p.className) === 'cw-seg-thumb' && p.style && p.style.transform === 'translateX(62px)'))
check('源码模式不渲染富文本宿主', !hasClass(sourceView, 'cw-rich-host'))

// =====================================================================
// 8. 读取中 / 打开失败 / 富文本加载与失败
// =====================================================================
const docLoadingView = standalone({ selected: DOC_A, docLoading: DOC_A })
checkText(docLoadingView, '文档读取中提示', '正在读取…')
check('读取中为 loading block（非空态）', hasClass(docLoadingView, 'cw-loading-block') && !hasClass(docLoadingView, 'cw-empty'))

const docErrorView = standalone({ selected: DOC_A, docError: '打开失败：文件不存在' })
checkText(docErrorView, '打开失败文案', '打开失败：文件不存在')
check('文档错误使用 danger Alert', docErrorView.classNames.some((c) => c === 'cw-alert cw-alert--danger'))

const richErrorView = standalone({ selected: DOC_A, fileText: TEXT_A, richError: '编辑器脚本加载失败' })
checkText(richErrorView, '富文本不可用文案', '富文本编辑器不可用：编辑器脚本加载失败')
checkText(richErrorView, '富文本切换源码按钮', '改用源码模式')
check('富文本错误使用 danger Alert', richErrorView.classNames.some((c) => c === 'cw-alert cw-alert--danger'))

const richLoadingView = standalone({ selected: DOC_A, fileText: TEXT_A, richLoading: true })
checkText(richLoadingView, '富文本加载中文案', '正在加载富文本编辑器…')
check('富文本加载行 cw-rich-status', hasClass(richLoadingView, 'cw-rich-status'))

// =====================================================================
// 9. 行内反馈（按触发点就近展示）
// =====================================================================
const pageNotice = standalone({ notice: { kind: 'ok', where: 'page', text: '重新索引完成。' } })
checkText(pageNotice, '页面级成功反馈', '重新索引完成。')
check('页面级成功反馈使用 success Alert 且只出现一次', pageNotice.classNames.some((c) => c === 'cw-alert cw-alert--success') && pageNotice.texts.filter((t) => t === '重新索引完成。').length === 1)

const pathNotice = standalone({ pathOpen: true, notice: { kind: 'err', where: 'path', text: '保存失败：目录无权限' } })
checkText(pathNotice, '路径卡错误反馈', '保存失败：目录无权限')
check('路径卡内反馈带 cw-path-notice', hasClass(pathNotice, 'cw-path-notice') && pathNotice.classNames.some((c) => c === 'cw-alert cw-alert--danger'))
check('路径卡错误反馈只出现一次', pathNotice.texts.filter((t) => t === '保存失败：目录无权限').length === 1)

const pathNoticeCollapsed = standalone({ pathOpen: false, notice: { kind: 'ok', where: 'path', text: '保存成功。' } })
check('路径卡收起时路径反馈回退到页面级', hasTextEq(pathNoticeCollapsed, '保存成功。') && pathNoticeCollapsed.texts.filter((t) => t === '保存成功。').length === 1)

const workNotice = standalone({ notice: { kind: 'ok', where: 'work', text: '操作完成，索引已更新。' } })
checkText(workNotice, '目录操作成功反馈', '操作完成，索引已更新。')
check('目录操作反馈只出现一次', workNotice.texts.filter((t) => t === '操作完成，索引已更新。').length === 1)

const editorNotice = standalone({ selected: DOC_A, fileText: TEXT_A, fmText: FM_A, notice: { kind: 'ok', where: 'editor', text: '已保存；索引将在下次扫描时更新。' } })
checkText(editorNotice, '编辑器内保存反馈', '已保存；索引将在下次扫描时更新。')
check('编辑器内反馈位于 cw-editor-alert 且只出现一次', hasClass(editorNotice, 'cw-editor-alert') && editorNotice.texts.filter((t) => t === '已保存；索引将在下次扫描时更新。').length === 1)

const editorErrNotice = standalone({ selected: DOC_A, fileText: TEXT_A, fmText: FM_A, notice: { kind: 'err', where: 'editor', text: '保存失败：磁盘只读' } })
checkText(editorErrNotice, '编辑器内保存失败反馈', '保存失败：磁盘只读')
check('编辑器内失败反馈使用 danger Alert', editorErrNotice.classNames.some((c) => c === 'cw-alert cw-alert--danger'))

const pickerHintView = standalone({ pathOpen: true, pickerHint: '当前环境弹不出目录选择框，请手动粘贴知识库路径。' })
checkText(pickerHintView, '目录选择不可用提示', '当前环境弹不出目录选择框')
check('pickerHint 使用 warning Alert', pickerHintView.classNames.some((c) => c === 'cw-alert cw-alert--warning'))

// =====================================================================
// 10. 目录操作内联表单（新建 / 重命名 / 删除 / 递归删除 / 错误）
// =====================================================================
const fsNew = standalone({ fsAction: { kind: 'newdoc', dir: '10-产品', value: '', recursive: false } })
checkText(fsNew, '新建文档表单标题', '在「10-产品」新建文档')
checkText(fsNew, '新建文档表单按钮', '确定')
checkText(fsNew, '新建文档表单取消', '取消')
check('新建文档输入框 placeholder / aria-label', hasElement(fsNew, 'input', (p) => p.placeholder === '名称（文档可省略 .md）' && p['aria-label'] === '名称'))
check('新建文档表单容器 cw-fsform', hasClass(fsNew, 'cw-fsform'))

const fsNewDir = standalone({ fsAction: { kind: 'newdir', dir: '', value: '', recursive: false } })
checkText(fsNewDir, '新建文件夹表单标题', '在「知识库根目录」新建文件夹')

const fsRename = standalone({ fsAction: { kind: 'rename', path: DOC_D, kindOf: 'file', value: '报价流程-v2.md', recursive: false } })
checkText(fsRename, '重命名表单标题', '重命名「报价流程.md」为')
check('重命名输入框回显原名称', hasElement(fsRename, 'input', (p) => p.value === '报价流程-v2.md' && p.placeholder === '新名称' && p['aria-label'] === '新名称'))

const fsDelete = standalone({ fsAction: { kind: 'delete', path: DOC_D, kindOf: 'file', value: '', recursive: false } })
checkText(fsDelete, '删除确认标题', '删除「20-流程/报价流程.md」')
checkText(fsDelete, '删除确认按钮', '确认删除')
check('删除确认是危险实心按钮', fsDelete.elements.some((e) => e.tag === 'button' && String(e.props.className).includes('cw-btn--danger') && String(e.props.className).includes('cw-btn--sm')))
check('删除表单容器 role=alertdialog', hasElement(fsDelete, 'div', (p) => p.role === 'alertdialog' && String(p.className).includes('cw-fsform')))

const fsRecursive = standalone({ fsAction: { kind: 'delete', path: '10-产品/旧资料', kindOf: 'dir', value: '', recursive: true } })
checkText(fsRecursive, '递归删除提示', '（含子目录）')
checkText(fsRecursive, '递归删除按钮', '确认递归删除')

const fsBusyView = standalone({ fsAction: { kind: 'delete', path: DOC_D, kindOf: 'file', value: '', recursive: false }, fsBusy: true })
checkText(fsBusyView, '删除中按钮文案', '删除中…')
check('删除中危险按钮 aria-busy 且 disabled', hasElement(fsBusyView, 'button', (p) => String(p.className).includes('cw-btn--danger') && p['aria-busy'] === true && p.disabled === true))

const fsErrorOnly = standalone({ fsError: '当前文档有未保存的修改，请先保存或「还原」后再重命名 / 删除。' })
checkText(fsErrorOnly, '目录操作错误（无进行中动作）', '当前文档有未保存的修改，请先保存或「还原」后再重命名 / 删除。')
check('目录操作错误带 cw-fsform-error 与 role=alert', hasClass(fsErrorOnly, 'cw-fsform-error') && hasElement(fsErrorOnly, 'div', (p) => p.role === 'alert' && String(p.className).includes('cw-fsform-error')))

// =====================================================================
// 11. 右键菜单
// =====================================================================
const fileMenu = standalone({ menu: { x: 120, y: 140, target: { kind: 'file', relPath: DOC_A } } })
check('右键菜单容器 role=menu / cw-menu / 定位', hasElement(fileMenu, 'div', (p) => p.role === 'menu' && String(p.className) === 'cw-menu' && p.style && p.style.left === 120 && p.style.top === 140))
check('文件菜单 3 项（打开 / 重命名 / 删除）', fileMenu.elements.filter((e) => e.props.role === 'menuitem').length === 3)
for (const label of ['打开', '重命名', '删除']) checkText(fileMenu, '文件菜单项', label)
check('文件菜单含危险项 is-danger', fileMenu.classNames.some((c) => c === 'cw-menu-item is-danger'))
checkNoText(fileMenu, '文件菜单不含新建项', '新建文档')

const dirMenu = standalone({ menu: { x: 10, y: 10, target: { kind: 'dir', relPath: '10-产品' } } })
check('目录菜单 4 项（新建文档 / 新建文件夹 / 重命名 / 删除）', dirMenu.elements.filter((e) => e.props.role === 'menuitem').length === 4)
for (const label of ['新建文档', '新建文件夹', '重命名', '删除']) checkText(dirMenu, '目录菜单项', label)

const rootMenu = standalone({ menu: { x: 10, y: 10, target: { kind: 'dir', relPath: '' } } })
check('根目录菜单仅 2 项（新建文档 / 新建文件夹）', rootMenu.elements.filter((e) => e.props.role === 'menuitem').length === 2)

// =====================================================================
// 12. MindLink 确认弹窗（替换两个 window.confirm）
// =====================================================================
const MODAL_STATE = {
  title: '放弃未保存的修改？',
  desc: '当前文档有未保存的修改，确定放弃并切换？',
  confirmLabel: '放弃并切换',
}
const modalView = standalone({ selected: DOC_A, fileText: TEXT_A, fmText: FM_A, dirty: true, confirmState: MODAL_STATE })
check('确认弹窗遮罩 cw-modal-overlay', hasClass(modalView, 'cw-modal-overlay'))
check('确认弹窗卡片 cw-modal', hasClass(modalView, 'cw-modal'))
check('确认弹窗 56px 图标容器 cw-modal-icon', hasClass(modalView, 'cw-modal-icon'))
checkText(modalView, '确认弹窗标题', '放弃未保存的修改？')
checkText(modalView, '确认弹窗说明（切换）', '当前文档有未保存的修改，确定放弃并切换？')
checkText(modalView, '确认弹窗取消', '取消')
checkText(modalView, '确认弹窗危险确认', '放弃并切换')
const dialog = modalView.elements.find((e) => e.props.role === 'dialog')
check('dialog role/aria-modal/aria-labelledby/aria-describedby', Boolean(dialog) && dialog.props['aria-modal'] === 'true' && dialog.props['aria-labelledby'] === 'cw-confirm-title' && dialog.props['aria-describedby'] === 'cw-confirm-desc')
check('确认弹窗标题/说明 id 对齐', hasElement(modalView, 'h3', (p) => p.id === 'cw-confirm-title') && hasElement(modalView, 'p', (p) => p.id === 'cw-confirm-desc'))
const cancelBtn = modalView.elements.find((e) => e.tag === 'button' && e.props.autoFocus === true)
const dangerBtn = modalView.elements.find((e) => e.tag === 'button' && String(e.props.className).includes('cw-btn--danger'))
check('确认弹窗按钮：取消（自动聚焦，文案「取消」）', Boolean(cancelBtn) && cancelBtn.props.children && cancelBtn.props.children.props.children === '取消')
check('确认弹窗按钮：危险实心确认（文案「放弃并切换」）', Boolean(dangerBtn) && dangerBtn.props.children && dangerBtn.props.children.props.children === '放弃并切换')
check('确认弹窗自身只有 2 个操作按钮且均 type=button', modalView.elements.filter((e) => e.tag === 'button' && (e.props.autoFocus === true || String(e.props.className).includes('cw-btn--danger'))).length === 2 && modalView.elements.filter((e) => e.tag === 'button').every((e) => e.props.type === 'button'))
check('遮罩支持点击外部关闭 / 弹窗支持键盘事件', hasElement(modalView, 'div', (p) => String(p.className) === 'cw-modal-overlay' && typeof p.onMouseDown === 'function') && Boolean(dialog) && typeof dialog.props.onKeyDown === 'function')

const reloadModal = standalone({ selected: DOC_A, fileText: TEXT_A, dirty: true, confirmState: { title: '放弃未保存的修改？', desc: '放弃当前未保存的修改，重新从磁盘读取？', confirmLabel: '放弃并重新读取' } })
checkText(reloadModal, '确认弹窗说明（还原）', '放弃当前未保存的修改，重新从磁盘读取？')
checkText(reloadModal, '确认弹窗危险确认（还原）', '放弃并重新读取')

// =====================================================================
// 13. 空态与搜索筛选
// =====================================================================
const emptyDocs = standalone({ status: EMPTY_STATUS })
checkText(emptyDocs, '目录空态标题', '知识库还没有文档')
checkText(emptyDocs, '目录空态说明', '把 Markdown 文件放进知识库目录，或在目录上右键新建文档。')
checkText(emptyDocs, '目录空态 CTA', '新建文档')
check('目录空态使用 EmptyState（72 图标容器）', hasClass(emptyDocs, 'cw-tree-empty') && hasClass(emptyDocs, 'cw-empty') && hasClass(emptyDocs, 'cw-empty-icon'))
checkText(emptyDocs, '无文档状态', '暂无文档')

const noMatch = standalone({}, ['zzz', {}])
checkText(noMatch, '搜索空态标题', '未找到匹配文档')
checkText(noMatch, '搜索空态说明', '没有匹配「zzz」的文档，换个关键词试试。')
checkText(noMatch, '搜索空态 CTA', '清除筛选')
check('搜索空态使用 neutral 图标容器', noMatch.classNames.some((c) => c === 'cw-empty-icon is-neutral'))
check('搜索空态时目录节点不渲染', noMatch.texts.includes('未找到匹配文档') && !noMatch.text.includes('公司概况'))
check('筛选有值时显示清除按钮（icon button）', hasElement(noMatch, 'button', (p) => p['aria-label'] === '清除筛选' && String(p.className).includes('cw-search-clear')))

const matched = standalone({}, ['公司', {}])
for (const label of ['公司概况', '联系方式', '00-公司']) checkText(matched, '筛选命中', label)
for (const label of ['星链助手-功能说明', '报价流程', '10-产品', '20-流程']) checkNoText(matched, '筛选未命中', label)
check('筛选时目录总数保持 5 篇', hasTextEq(matched, '5 篇'))

const embeddedEmpty = embedded({ status: EMPTY_STATUS })
checkText(embeddedEmpty, '嵌入式目录空态说明', '把 Markdown 文件放进知识库目录，然后重新索引。')
checkText(embeddedEmpty, '嵌入式目录空态 CTA', '重新索引')

// =====================================================================
// 14. 加载骨架 / 初始错误 / 已有数据时的刷新错误
// =====================================================================
const loadingView = standalone({ status: null })
checkText(loadingView, '加载态可读文案（sr-only）', '正在读取企业知识库状态…')
check('加载态为 shimmer 骨架屏', hasClass(loadingView, 'cw-skeleton') && hasClass(loadingView, 'cw-skel') && !hasClass(loadingView, 'cw-empty'))
check('加载态保留顶栏（standalone）', hasClass(loadingView, 'cw-topbar'))
checkNoText(loadingView, '加载态不渲染操作按钮', '重新索引')

const initialError = standalone({ status: null, loadError: '连接被拒绝' })
checkText(initialError, '初始错误标题', '企业知识库暂时不可用')
checkText(initialError, '初始错误说明', '插件服务可能尚未启动，或开发服务器还没重启；稍后可再点「重试」。')
checkText(initialError, '初始错误详情', '读取状态失败：连接被拒绝')
checkText(initialError, '初始错误重试按钮', '重试')
check('初始错误使用 EmptyState（warning 图标容器）+ 错误详情块', hasClass(initialError, 'cw-state-card') && initialError.classNames.some((c) => c === 'cw-empty-icon is-warning') && hasClass(initialError, 'cw-error-detail'))

const refreshError = standalone({ loadError: '网关超时' })
checkText(refreshError, '已有数据时刷新错误提示', '读取状态失败：网关超时')
checkText(refreshError, '刷新错误重试按钮', '重试')
check('刷新错误时页面主体仍然渲染', hasClass(refreshError, 'cw-browser') && refreshError.classNames.some((c) => c === 'cw-alert cw-alert--danger'))

// =====================================================================
// 15. MindLink v2.0 设计规范落地（静态断言源码）
// =====================================================================
const requiredTokens = [
  '--du-brand: #3662EC',
  '--du-page-bg: #F7F9FD',
  '--du-card-bg: #FFFFFF',
  '--du-brand-tint: #F5F8FF',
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
  '--du-font-zh: "Noto Sans SC"',
  '"Inter"',
  'tabular-nums',
  'prefers-reduced-motion',
  'prefers-reduced-transparency',
  'backdrop-filter: blur',
  'animation: cw-shimmer 1.4s linear infinite',
  'cubic-bezier(0.16, 1, 0.3, 1)',
  'cubic-bezier(0.4, 0, 0.2, 1)',
  'cubic-bezier(0.34, 1.56, 0.64, 1)',
]
for (const token of requiredTokens) check(`设计 Token：${token}`, source.includes(token))
check('不再引用宿主旧主题变量 --dsw-alias', !source.includes('--dsw-alias'))
check('不出现旧的紫/青第二强调色（#2563eb / #7c3aed / #06b6d4）', !/#2563eb|#7c3aed|#06b6d4/i.test(source))
check('不使用左侧装饰色条（无 border-left / borderLeft）', !/border-left\s*:/.test(source) && !source.includes('borderLeft'))
check('不使用 inset 左侧色条 / 伪元素竖条', !/box-shadow:\s*inset/.test(source) && !/::before\s*\{[^}]*width:\s*[234]px/.test(source))
check('不使用 emoji / 箭头字符作为功能图标', !/[▸▾✓✔→←↑↓●•]|[\u{1F300}-\u{1FAFF}]/u.test(source))
check('不使用 9/10/11px 字号', !/font-size:\s*(9|10|11)(\.\d+)?px/.test(source))
check('桌面最小字号 12px', /font-size:\s*12px/.test(source))
check('不使用 700 及以上字重', !/font-weight:\s*(700|800|900)/.test(source))
check('不使用 native select / date input', !/<select|<input[^>]*type=["']date/.test(source))
check('不使用原生 window.confirm', !source.includes('window.confirm'))
check('危险按钮 hover 使用红色阴影', source.includes('rgba(255,66,69,.28)'))
check('确认弹窗 360px / 56px 图标容器 / 14px 圆角 / XL 阴影', /\.cw-modal \{[^}]*max-width: 360px/.test(source) && /\.cw-modal-icon \{[^}]*width: 56px; height: 56px/.test(source) && /\.cw-modal-icon \{[^}]*border-radius: 14px/.test(source) && /\.cw-modal \{[^}]*box-shadow: var\(--du-sh-xl\)/.test(source))
check('确认弹窗带 spring 320ms 入场', /\.cw-modal \{[^}]*animation: cw-modal-in var\(--du-dur-slow\) var\(--du-ease-spring\)/.test(source))
check('ESC 关闭 + 焦点归还逻辑存在', source.includes("event.key === 'Escape'") && source.includes('previousFocus.current') && source.includes('prev.focus()') && source.includes('addEventListener(\'keydown\', onKey)'))
check('遮罩点击关闭逻辑存在', source.includes('event.target === event.currentTarget'))
check('两个原 window.confirm 的文案保留为弹窗说明', source.includes('当前文档有未保存的修改，确定放弃并切换？') && source.includes('放弃当前未保存的修改，重新从磁盘读取？'))

// 作用域：CSS 里所有 class 选择器都必须以 cw- 开头
const cssStart = source.indexOf('const CSS = `') + 'const CSS = `'.length
const cssEnd = source.indexOf('`\n\n    // ---------------------------------------------------------------- 基础工具', cssStart)
const css = cssEnd > cssStart ? source.slice(cssStart, cssEnd) : ''
check('CSS 块可定位', css.length > 2000 && css.includes('.cw-root {'))
// 每条规则的选择器（逗号分隔）都必须包含至少一个 .cw- 作用域类；@media / @keyframes 与 keyframe 帧除外。
const unscopedSelectors = []
for (const rawLine of css.split('\n')) {
  const line = rawLine.trim()
  if (!line.endsWith('{')) continue
  if (line.startsWith('@media') || line.startsWith('@keyframes') || line.startsWith('from ') || line.startsWith('to ') || /^(0|100)%\s*\{/.test(line)) continue
  const selector = line.slice(0, -1).trim()
  for (const part of selector.split(',')) {
    if (!part.includes('.cw-')) unscopedSelectors.push(part.trim())
  }
}
check('所有 CSS 规则选择器都在 .cw- 作用域内（无全局污染）', unscopedSelectors.length === 0 && css.includes('.cw-root {'))
if (unscopedSelectors.length) console.log('  unscoped selectors:', unscopedSelectors.join(' | '))
const classTokens = [...css.matchAll(/\.(cw-[a-zA-Z0-9_-]+)/g)].map((m) => m[1])
check('CSS 中 cw- 前缀的 class 数量 > 80', new Set(classTokens).size > 80)
check('keyframes 均以 cw- 命名', ['cw-rise', 'cw-fade', 'cw-modal-in', 'cw-spin', 'cw-shimmer'].every((name) => css.includes(`@keyframes ${name}`)))
for (const cls of ['cw-root', 'cw-topbar', 'cw-scroll', 'cw-page', 'cw-card', 'cw-tree', 'cw-editor', 'cw-browser', 'cw-modal-overlay', 'cw-modal', 'cw-empty', 'cw-alert', 'cw-tag', 'cw-btn', 'cw-seg', 'cw-formatbar', 'cw-fm', 'cw-rich-host', 'cw-code', 'cw-skel', 'cw-menu', 'cw-fsform', 'cw-stats', 'cw-info-row', 'cw-tree-row']) {
  check(`CSS 包含 .${cls}`, css.includes(`.${cls}`))
}
check('hover 动效不超过 200ms（默认 120 / 200 / 320 三档）', /--du-dur-fast: 120ms/.test(css) && /--du-dur-normal: 200ms/.test(css) && /--du-dur-slow: 320ms/.test(css))
check('reduced-motion 全局降级', /@media \(prefers-reduced-motion: reduce\) \{[^}]*\.cw-root \*, \.cw-root \*::before, \.cw-root \*::after/.test(css))
check('reduced-transparency 下移除遮罩模糊', /@media \(prefers-reduced-transparency: reduce\)/.test(css) && /backdrop-filter: none/.test(css))
check('输入框 focus 使用品牌色 + 焦点环', /\.cw-input:focus \{[^}]*border-color: var\(--du-brand\); box-shadow: var\(--du-sh-focus\)/.test(css))
check('输入框 placeholder 颜色为 --du-text-4（全局基线）', /\.cw-root input::placeholder, \.cw-root textarea::placeholder \{ color: var\(--du-text-4\); \}/.test(css))
check('主按钮 hover #4A74F0 / active #2753D9', /\.cw-btn--primary:hover:not\(:disabled\) \{[^}]*var\(--du-brand-hover\)/.test(css) && /\.cw-btn--primary:active:not\(:disabled\) \{[^}]*var\(--du-brand-press\)/.test(css))
check('危险实心按钮 hover 阴影为红色 .28', /\.cw-btn--danger:hover:not\(:disabled\) \{[^}]*rgba\(255,66,69,\.28\)/.test(css))
check('focus-visible 焦点环样式存在', /\.cw-btn:focus-visible \{[^}]*box-shadow: var\(--du-sh-focus\)/.test(css))

// 保留全部 Host 路由与接口调用（不改 index.js）
const endpoints = [
  '/company-kb/status',
  '/company-kb/doc?path=',
  '/company-kb/doc/save',
  '/company-kb/fs',
  '/company-kb/settings',
  '/company-kb/reindex',
  '/company-kb/vendor/toastui/toastui-editor.css',
  '/company-kb/vendor/toastui/toastui-editor.js',
  "hostCtx.get('uiWorkspace')",
  'pickDirectory',
]
for (const endpoint of endpoints) check(`保留 Host 调用/能力：${endpoint}`, source.includes(endpoint))
check('保留 front matter 拆分/拼回逻辑', source.includes('splitFrontMatter') && source.includes('joinFrontMatter'))
check('保留写作动作协议（create-doc / mkdir / rename / delete / recursive）', ["'create-doc'", "'mkdir'", "'rename'", "'delete'", 'recursive'].every((s) => source.includes(s)))
check('保留保存冲突校验字段 baseMtime 与 reindexed 提示', source.includes('baseMtime') && source.includes('result.reindexed'))
check('保留轮询（POLL_MS = 4000）', source.includes('const POLL_MS = 4000') && source.includes('setInterval'))
check('保留 Ctrl+S / Ctrl+B / Ctrl+I 快捷键', source.includes("key === 's'") && source.includes("key === 'b' || key === 'i'"))
check('保留 Toast UI 编辑器配置（Toolbar / 中文 / 离线 vendor）', source.includes("language: 'zh-CN'") && source.includes("initialEditType: 'wysiwyg'") && source.includes('toolbarItems'))
check('保留右键菜单键盘入口（ContextMenu / Shift+F10）', source.includes("event.key !== 'ContextMenu'") && source.includes("event.key === 'F10'"))
check('保留编辑模式 tab 键盘左右切换', source.includes("event.key !== 'ArrowLeft' && event.key !== 'ArrowRight'"))
check('保留全部关键按钮文案', ['保存并重建索引', '浏览…', '重新索引', '收起路径', '知识库路径', '保存', '还原', '富文本', '源码', '文档属性', '确定', '取消', '确认删除', '确认递归删除', '重试', '改用源码模式'].every((s) => source.includes(s)))
check('保留全部关键提示文案', ['正在读取…', '正在扫描 NAS…', '正在加载富文本编辑器…', '未选择文档', '未保存', '已选择目录，点「保存并重建索引」生效。', '操作完成，索引已更新。', '已开始重新索引，正在扫描 NAS…'].every((s) => source.includes(s)))

console.log(`\n渲染节点（默认视图）: ${base.tags.length} 个元素 / ${base.texts.length} 段文本`)
console.log(failed === 0 ? 'ALL PASS' : `${failed} FAILED`)
process.exit(failed === 0 ? 0 : 1)
