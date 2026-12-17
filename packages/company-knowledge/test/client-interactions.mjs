/**
 * 客户端交互流程测试（Node 内置 vm + 假 React 运行时 + 假 Host 路由；不需要浏览器 / 不装依赖）。
 *
 * 用一个最小 hooks 运行时（useState / useRef / useMemo / useCallback / useEffect）把
 * client.js 真正跑起来，mock fetch 的 /company-kb/* 路由，验证：
 *   - 加载状态 → 点击「知识库路径」展开 → 修改路径并「保存并重建索引」→ POST /company-kb/settings
 *   - 「重新索引」→ POST /company-kb/reindex + 行内成功反馈
 *   - 点击目录树打开文档（GET /company-kb/doc）、富文本编辑器 change → 未保存 → 保存（POST /company-kb/doc/save，
 *     front matter 拼回、baseMtime、reindexed 提示）
 *   - 切换「源码」→ 富文本销毁、格式栏出现、格式按钮修改文本
 *   - 脏文档切换 / 还原：MindLink 确认弹窗；ESC 关闭并归还焦点；遮罩关闭；取消；确认后继续
 *   - 右键菜单 → 新建文档 → POST /company-kb/fs（create-doc）；右键 → 删除 → 内联确认 → POST delete
 *   - 目录筛选空态与清除、刷新按钮、4s 轮询注册
 *
 * 运行：node test/client-interactions.mjs
 */

import fs from 'node:fs'
import vm from 'node:vm'

const source = fs.readFileSync(new URL('../client.js', import.meta.url), 'utf8')

const NOW = 1765957000000
const DOC_A = '00-公司/公司概况.md'
const DOC_D = '20-流程/报价流程.md'
const TEXT_A = '---\ntitle: 公司概况\nsummary: 简介\n---\n\n# 公司概况\n\n内蒙古思链科技有限公司，专注人工智能与系统研发。'
const TEXT_D = '---\ntitle: 报价流程\n---\n\n## 报价流程\n\n1. 需求确认\n2. 报价审批\n'
const SAVED_A = '---\ntitle: 公司概况\nsummary: 简介\n---\n\n# 新正文\n\n内容更新'

const fixture = {
  ok: true,
  plugin: { name: '@mindlink-ai/dsh-company-knowledge', version: '2.0.0' },
  settings: { path: '\\\\NAS\\共享\\知识库' },
  root: { path: '\\\\NAS\\共享\\知识库', configured: true, exists: true, error: '', checkedAt: NOW },
  index: { docs: 5, chunks: 42, chars: 12345, building: false, lastScanMs: 321, lastIndexAt: NOW, skipped: 1, errors: [] },
  docs: [
    { relPath: DOC_A, title: '公司概况', summary: '内蒙古思链科技有限公司简介', tags: ['公司'] },
    { relPath: '00-公司/联系方式.md', title: '联系方式', summary: '地址与电话', tags: [] },
    { relPath: '10-产品/星链助手-功能说明.md', title: '星链助手功能说明', summary: '产品功能与价格口径', tags: ['产品'] },
    { relPath: DOC_D, title: '报价流程', summary: '报价与审批流程', tags: ['流程'] },
    { relPath: 'README.md', title: 'README', summary: '知识库说明', tags: [] },
  ],
}

function createHarness() {
  const fakeEditors = []
  const calls = []
  const intervals = []
  const windowListeners = new Map()
  const docListeners = new Map()
  const docTexts = { [DOC_A]: TEXT_A, [DOC_D]: TEXT_D }
  let statusPayload = JSON.parse(JSON.stringify(fixture))

  const addListener = (map, type, cb) => {
    if (!map.has(type)) map.set(type, [])
    map.get(type).push(cb)
  }
  const removeListener = (map, type, cb) => {
    const arr = map.get(type) || []
    const index = arr.indexOf(cb)
    if (index >= 0) arr.splice(index, 1)
  }

  class FakeEditor {
    constructor(options) {
      this.options = options
      this.markdown = options.initialValue || ''
      this.handlers = {}
      this.destroyed = false
      this.height = options.height
      fakeEditors.push(this)
    }
    on(event, cb) {
      this.handlers[event] = cb
    }
    getMarkdown() {
      return this.markdown
    }
    setHeight(height) {
      this.height = height
    }
    destroy() {
      this.destroyed = true
    }
    emitChange(next) {
      this.markdown = next
      if (typeof this.handlers.change === 'function') this.handlers.change()
    }
  }

  const fakeWindow = {
    __ModuleLoader__: {
      load(definition) {
        fakeWindow.__def = definition
      },
    },
    toastui: { Editor: FakeEditor },
    innerWidth: 1280,
    innerHeight: 900,
    addEventListener: (type, cb) => addListener(windowListeners, type, cb),
    removeEventListener: (type, cb) => removeListener(windowListeners, type, cb),
  }

  const fakeDocument = {
    activeElement: null,
    querySelector: () => null,
    getElementById: () => null,
    createElement: () => ({ style: {}, setAttribute() {}, addEventListener() {} }),
    head: { appendChild() {} },
    body: { appendChild() {}, removeChild() {} },
    addEventListener: (type, cb) => addListener(docListeners, type, cb),
    removeEventListener: (type, cb) => removeListener(docListeners, type, cb),
  }

  const jsonResponse = (payload, ok = true, status = 200, statusText = 'OK') => ({
    ok,
    status,
    statusText,
    json: async () => payload,
  })

  const fetchImpl = async (url, options = {}) => {
    const target = String(url)
    const method = String(options.method || 'GET').toUpperCase()
    let body = null
    if (options.body) {
      try {
        body = JSON.parse(options.body)
      } catch {
        body = null
      }
    }
    calls.push({ url: target, method, body })
    if (target === '/company-kb/status') return jsonResponse(statusPayload)
    if (target.startsWith('/company-kb/doc?path=')) {
      const relPath = decodeURIComponent(target.slice('/company-kb/doc?path='.length))
      if (typeof docTexts[relPath] !== 'string') return jsonResponse({ ok: false, error: '文件不存在' }, false, 404, 'Not Found')
      return jsonResponse({ ok: true, text: docTexts[relPath], mtime: 111, size: docTexts[relPath].length })
    }
    if (target === '/company-kb/doc/save') {
      docTexts[body.path] = body.text
      return jsonResponse({ ok: true, mtime: 222, size: body.text.length, reindexed: true, status: statusPayload })
    }
    if (target === '/company-kb/reindex') return jsonResponse({ ok: true, status: statusPayload })
    if (target === '/company-kb/settings') {
      statusPayload = {
        ...statusPayload,
        settings: { ...(statusPayload.settings || {}), path: body.path },
        root: { ...statusPayload.root, path: body.path },
      }
      return jsonResponse({ ok: true, status: statusPayload })
    }
    if (target === '/company-kb/fs') {
      if (body.action === 'create-doc') {
        const base = String(body.name || '').replace(/\.md$/i, '') || '未命名'
        const relPath = body.dir ? `${body.dir}/${base}.md` : `${base}.md`
        docTexts[relPath] = `---\ntitle: ${base}\n---\n\n`
        statusPayload = {
          ...statusPayload,
          docs: [...statusPayload.docs, { relPath, title: base, summary: '', tags: [] }],
          index: { ...statusPayload.index, docs: (statusPayload.index.docs || 0) + 1 },
        }
        return jsonResponse({ ok: true, status: statusPayload, relPath })
      }
      if (body.action === 'delete') {
        delete docTexts[body.path]
        statusPayload = {
          ...statusPayload,
          docs: statusPayload.docs.filter((doc) => doc.relPath !== body.path),
          index: { ...statusPayload.index, docs: Math.max(0, (statusPayload.index.docs || 0) - 1) },
        }
        return jsonResponse({ ok: true, status: statusPayload })
      }
      return jsonResponse({ ok: true, status: statusPayload })
    }
    return jsonResponse({ ok: false, error: 'unknown route' }, false, 404, 'Not Found')
  }

  // ---------------------------------------------------------- 最小 hooks 运行时
  const runtime = {
    instances: new Map(),
    counters: new Map(),
    current: null,
    dirty: false,
    scheduled: false,
    tree: null,
  }

  const depsChanged = (prev, next) => !prev || !next || prev.length !== next.length || prev.some((value, i) => !Object.is(value, next[i]))

  const fakeReact = {
    createElement(type, props, ...children) {
      const merged = { ...(props || {}) }
      const flat = children.flat(Infinity).filter((c) => c !== null && c !== undefined && c !== false)
      if (flat.length) merged.children = flat.length === 1 ? flat[0] : flat
      return { type, props: merged }
    },
    useState(initial) {
      const inst = runtime.current
      const index = inst.cursor++
      if (index >= inst.hooks.length) inst.hooks.push(typeof initial === 'function' ? initial() : initial)
      const setter = (value) => {
        const prev = inst.hooks[index]
        const next = typeof value === 'function' ? value(prev) : value
        if (Object.is(next, prev)) return
        inst.hooks[index] = next
        schedule()
      }
      return [inst.hooks[index], setter]
    },
    useRef(initial) {
      const inst = runtime.current
      const index = inst.cursor++
      if (index >= inst.hooks.length) inst.hooks.push({ current: initial })
      return inst.hooks[index]
    },
    useCallback(fn, deps) {
      const inst = runtime.current
      const index = inst.cursor++
      const prev = inst.hooks[index]
      if (!prev || depsChanged(prev.deps, deps)) inst.hooks[index] = { fn, deps }
      return inst.hooks[index].fn
    },
    useMemo(fn, deps) {
      const inst = runtime.current
      const index = inst.cursor++
      const prev = inst.hooks[index]
      if (!prev || depsChanged(prev.deps, deps)) inst.hooks[index] = { value: fn(), deps }
      return inst.hooks[index].value
    },
    useEffect(fn, deps) {
      const inst = runtime.current
      const index = inst.cursor++
      const prev = inst.hooks[index]
      if (!prev || depsChanged(prev.deps, deps)) {
        inst.hooks[index] = { fn, deps, pending: true, cleanup: prev ? prev.cleanup : null }
      }
    },
  }

  function renderNode(node) {
    if (node === null || node === undefined || node === false || node === true) return null
    if (typeof node === 'string' || typeof node === 'number') return String(node)
    if (Array.isArray(node)) return node.map(renderNode)
    if (!node || typeof node !== 'object') return null
    const { type, props } = node
    if (typeof type === 'function') {
      const name = type.name || 'Anonymous'
      const index = runtime.counters.get(name) || 0
      runtime.counters.set(name, index + 1)
      const key = `${name}#${index}`
      let inst = runtime.instances.get(key)
      if (!inst) {
        inst = { hooks: [] }
        runtime.instances.set(key, inst)
      }
      inst.cursor = 0
      const prev = runtime.current
      runtime.current = inst
      let out
      try {
        out = type(props || {})
      } finally {
        runtime.current = prev
      }
      return renderNode(out)
    }
    const outProps = { ...(props || {}) }
    const children = renderNode((props || {}).children)
    if (children !== null && children !== undefined) outProps.children = children
    const element = { tag: type, props: outProps }
    // 模拟 React ref 挂载，让富文本编辑器 effect 能拿到宿主节点
    const ref = (props || {}).ref
    if (ref && typeof ref === 'object' && !ref.current) {
      ref.current = { tag: type, clientHeight: 400, focus() {}, setSelectionRange() {}, style: {}, props: outProps }
    }
    return element
  }

  function commitEffects() {
    for (const inst of [...runtime.instances.values()]) {
      for (const hook of inst.hooks) {
        if (!hook || hook.pending !== true) continue
        hook.pending = false
        if (typeof hook.cleanup === 'function') {
          const cleanup = hook.cleanup
          hook.cleanup = null
          cleanup()
        }
        const result = hook.fn()
        hook.cleanup = typeof result === 'function' ? result : null
      }
    }
  }

  function flush() {
    let guard = 0
    do {
      runtime.dirty = false
      runtime.counters = new Map()
      runtime.current = null
      runtime.tree = renderNode({ type: rootComponent, props: rootProps })
      commitEffects()
      guard += 1
    } while (runtime.dirty && guard < 40)
    if (guard >= 40) throw new Error('render loop did not settle')
  }

  function schedule() {
    runtime.dirty = true
    if (runtime.scheduled) return
    runtime.scheduled = true
    queueMicrotask(() => {
      runtime.scheduled = false
      if (runtime.dirty) flush()
    })
  }

  // ---------------------------------------------------------- 模块加载（独立 sandbox）
  const registered = []
  let rootComponent = null
  let rootProps = null
  const fakeCtx = {
    slots: {
      inject(name, callback) {
        callback()
      },
      register(options, component) {
        registered.push({ name: options.name, id: options.id || options.key })
        if (options.name === 'main') {
          rootComponent = component
          rootProps = {}
        }
        return () => {}
      },
    },
  }
  const sandbox = {
    window: fakeWindow,
    console,
    navigator: {},
    document: fakeDocument,
    setInterval: (fn, ms) => {
      intervals.push(ms)
      return intervals.length
    },
    clearInterval: () => {},
    setTimeout: () => 0,
    clearTimeout: () => {},
    fetch: fetchImpl,
    queueMicrotask,
    requestAnimationFrame: (fn) => {
      try {
        fn(0)
      } catch {
        /* noop */
      }
      return 0
    },
    cancelAnimationFrame: () => {},
    performance: { now: () => Date.now() },
  }
  sandbox.globalThis = sandbox
  vm.createContext(sandbox)
  vm.runInContext(source, sandbox)
  const definition = fakeWindow.__def
  if (!definition || definition.id !== '@mindlink-ai/dsh-company-knowledge') throw new Error('module not loaded')
  const mod = definition.factory((name) => {
    if (name === 'react') return fakeReact
    throw new Error(`unexpected require(${name})`)
  })
  mod.apply(fakeCtx)

  // ---------------------------------------------------------- DOM 查询 / 事件辅助
  const textOf = (node) => {
    if (node === null || node === undefined || node === false || node === true) return ''
    if (typeof node === 'string' || typeof node === 'number') return String(node)
    if (Array.isArray(node)) return node.map(textOf).join('')
    if (typeof node !== 'object') return ''
    return textOf(node.props ? node.props.children : '')
  }
  const all = (predicate) => {
    const out = []
    const walk = (node) => {
      if (node === null || node === undefined || node === false || node === true) return
      if (Array.isArray(node)) {
        node.forEach(walk)
        return
      }
      if (typeof node !== 'object') return
      if (predicate(node)) out.push(node)
      walk(node.props ? node.props.children : undefined)
    }
    walk(runtime.tree)
    return out
  }
  const tick = () => new Promise((resolve) => setTimeout(resolve, 0))
  const settle = async () => {
    for (let i = 0; i < 6; i += 1) await tick()
  }
  const text = () => textOf(runtime.tree)
  const buttons = () => all((node) => node.tag === 'button')
  const buttonTexts = () => buttons().map((node) => textOf(node).trim())
  const findButton = (label) => {
    const found = buttons().find((node) => textOf(node).trim() === label)
    if (!found) throw new Error(`button not found: ${label}; available: ${buttonTexts().join(' | ')}`)
    return found
  }
  const buttonByTitle = (title) => {
    const found = buttons().find((node) => node.props.title === title || node.props['aria-label'] === title)
    if (!found) throw new Error(`button by title not found: ${title}`)
    return found
  }
  const rows = () => buttons().filter((node) => String(node.props.className || '').split(/\s+/).includes('cw-tree-row'))
  const rowByText = (label) => {
    const found = rows().find((node) => textOf(node).trim().includes(label))
    if (!found) throw new Error(`tree row not found: ${label}; rows: ${rows().map((n) => textOf(n).trim()).join(' | ')}`)
    return found
  }
  const rejections = []
  // 不 await 事件处理函数的返回值：弹窗确认类操作会一直 pending 到用户点确认，await 会死锁。
  const fire = (node, handler, event) => {
    const result = node.props[handler](event || { preventDefault() {}, stopPropagation() {} })
    if (result && typeof result.then === 'function') {
      result.catch((error) => {
        rejections.push(error)
        console.error('[handler rejected]', error)
      })
    }
  }
  const click = async (label) => {
    const node = findButton(label)
    fire(node, 'onClick')
    await settle()
  }
  const clickNode = async (node) => {
    fire(node, 'onClick')
    await settle()
  }
  const menuEvent = () => ({ preventDefault() {}, stopPropagation() {}, clientX: 120, clientY: 140 })
  const openMenu = async (row) => {
    row.props.onContextMenu(menuEvent())
    await settle()
  }
  const inputs = () => all((node) => node.tag === 'input' || node.tag === 'textarea')
  const inputByLabel = (label) => {
    const found = inputs().find((node) => node.props['aria-label'] === label)
    if (!found) throw new Error(`input not found: ${label}; inputs: ${inputs().map((n) => n.props['aria-label']).join(' | ')}`)
    return found
  }
  const type = async (node, value) => {
    node.props.onChange({ target: { value } })
    await settle()
  }
  const editorTitle = () => {
    const node = all((n) => n.tag === 'h2' && String(n.props.className || '').split(/\s+/).includes('cw-editor-title'))[0]
    return node ? textOf(node) : ''
  }
  const modalOverlay = () => all((node) => String(node.props.className || '') === 'cw-modal-overlay')[0] || null
  const modalDesc = () => {
    const node = all((n) => n.props.id === 'cw-confirm-desc')[0]
    return node ? textOf(node) : ''
  }
  const modalTitle = () => {
    const node = all((n) => n.props.id === 'cw-confirm-title')[0]
    return node ? textOf(node) : ''
  }
  const pressEscape = async () => {
    const listeners = [...(windowListeners.get('keydown') || [])]
    for (const listener of listeners) listener({ key: 'Escape', preventDefault() {} })
    await settle()
  }
  const docCalls = (relPath) => calls.filter((c) => c.url.startsWith('/company-kb/doc?path=') && decodeURIComponent(c.url.split('path=')[1]) === relPath)
  const postCalls = (target) => calls.filter((c) => c.method === 'POST' && c.url === target)
  const focusSpy = {
    count: 0,
    focus() {
      this.count += 1
    },
  }

  return {
    registered,
    calls,
    intervals,
    rejections,
    fakeEditors,
    fakeDocument,
    focusSpy,
    runtime,
    text,
    textOf,
    all,
    buttons,
    buttonTexts,
    findButton,
    buttonByTitle,
    rows,
    rowByText,
    click,
    clickNode,
    openMenu,
    inputByLabel,
    inputs,
    type,
    settle,
    editorTitle,
    modalOverlay,
    modalDesc,
    modalTitle,
    pressEscape,
    docCalls,
    postCalls,
    mount: async () => {
      flush()
      await settle()
    },
    unmount: () => {
      for (const inst of runtime.instances.values()) {
        for (const hook of inst.hooks) {
          if (hook && typeof hook.cleanup === 'function') {
            const cleanup = hook.cleanup
            hook.cleanup = null
            cleanup()
          }
        }
      }
    },
  }
}

// ------------------------------------------------------------------ 断言
let failed = 0
function check(label, ok, detail) {
  if (!ok) {
    failed += 1
    console.log(`FAIL ${label}${detail ? ` :: ${detail}` : ''}`)
  } else {
    console.log(`PASS ${label}`)
  }
}
const includes = (text, needle) => text.includes(needle)

const h = createHarness()
await h.mount()

check('注册 main 面板', h.registered.some((r) => r.name === 'main' && r.id === 'company-kb'))
check('初始加载：GET /company-kb/status', h.calls.some((c) => c.method === 'GET' && c.url === '/company-kb/status'))
check('初始加载后显示已连接与文档计数', includes(h.text(), '已连接') && includes(h.text(), '文档 5 篇'), h.text().slice(0, 200))
check('注册 4s 轮询', h.intervals.includes(4000))
check('初始视图：目录树 + 编辑器空态', h.text().includes('文档目录') && h.text().includes('从左侧目录选一篇文档'))

// ---- 1. 重新索引（Host 调用 + 行内反馈）
const reindexBefore = h.postCalls('/company-kb/reindex').length
await h.click('重新索引')
check('点击「重新索引」→ POST /company-kb/reindex', h.postCalls('/company-kb/reindex').length === reindexBefore + 1)
check('重新索引成功 → 行内 success 反馈', includes(h.text(), '重新索引完成。'))
check('重新索引后按钮恢复为「重新索引」', h.buttonTexts().includes('重新索引'))

// ---- 2. 路径设置：展开 → 修改 → 保存
check('初始（已配置）路径卡收起', !includes(h.text(), '知识库位置'))
await h.click('知识库路径')
check('点击「知识库路径」→ 展开路径卡', includes(h.text(), '知识库位置') && includes(h.text(), '保存并重建索引') && h.buttonTexts().includes('收起路径'))
const pathInput = h.inputByLabel('知识库路径')
await h.type(pathInput, 'Z:\\测试知识库')
const settingsBefore = h.postCalls('/company-kb/settings').length
await h.click('保存并重建索引')
const settingsCall = h.postCalls('/company-kb/settings')[h.postCalls('/company-kb/settings').length - 1]
check('点击「保存并重建索引」→ POST /company-kb/settings {path}', h.postCalls('/company-kb/settings').length === settingsBefore + 1 && settingsCall && settingsCall.body && settingsCall.body.path === 'Z:\\测试知识库', JSON.stringify(settingsCall && settingsCall.body))
check('保存成功提示「保存成功。」', includes(h.text(), '保存成功。'))
check('保存后输入框跟随服务端路径', h.inputByLabel('知识库路径').props.value === 'Z:\\测试知识库')
await h.click('收起路径')
check('点击「收起路径」→ 路径卡收起', !includes(h.text(), '知识库位置') && h.buttonTexts().includes('知识库路径'))

// ---- 3. 打开文档（富文本），编辑后保存
const docACallsBefore = h.docCalls(DOC_A).length
await h.clickNode(h.rowByText('公司概况'))
check('点击目录文档 → GET /company-kb/doc?path=…', h.docCalls(DOC_A).length === docACallsBefore + 1)
check('打开后编辑器显示标题与富文本模式', h.editorTitle() === '公司概况' && includes(h.text(), '修改于 ') && includes(h.text(), '富文本（所见即所得）· Ctrl+S 保存'))
check('富文本编辑器已挂载（FakeEditor）', h.fakeEditors.length === 1 && !h.fakeEditors[0].destroyed)
check('front matter 预览来自文档', includes(h.text(), 'title: 公司概况 · summary: 简介'))
check('刚打开时无未保存标记', !includes(h.text(), '未保存'))
h.fakeEditors[0].emitChange('# 新正文\n\n内容更新')
await h.settle()
check('编辑器 change → 出现未保存标记', includes(h.text(), '未保存'))
const saveBefore = h.postCalls('/company-kb/doc/save').length
await h.click('保存')
const saveCall = h.postCalls('/company-kb/doc/save')[h.postCalls('/company-kb/doc/save').length - 1]
check('点击「保存」→ POST /company-kb/doc/save', h.postCalls('/company-kb/doc/save').length === saveBefore + 1)
check('保存请求体：path + front matter 拼回 + baseMtime', Boolean(saveCall) && saveCall.body.path === DOC_A && saveCall.body.text === SAVED_A && saveCall.body.baseMtime === 111, JSON.stringify(saveCall && saveCall.body))
check('保存成功 → 编辑器内提示（已保存，索引已更新）', includes(h.text(), '已保存，本篇索引已更新（AI 可立即检索）。'))
check('保存成功后未保存标记消失', !includes(h.text(), '未保存'))

// ---- 4. 切换源码模式、格式按钮
await h.click('源码')
check('点击「源码」→ 源码模式与格式栏出现', includes(h.text(), '源码模式 · Ctrl+S 保存') && includes(h.text(), 'H2') && includes(h.text(), '引用'))
check('切换源码后富文本编辑器销毁', h.fakeEditors[0].destroyed === true)
let codeArea = h.all((node) => node.tag === 'textarea' && String(node.props.className || '').includes('cw-code'))[0]
check('源码 textarea 回显已保存内容', Boolean(codeArea) && codeArea.props.value === SAVED_A)
await h.type(codeArea, '## 源码改动\n\n正文')
check('源码输入 → 未保存标记', includes(h.text(), '未保存'))
await h.click('B')
codeArea = h.all((node) => node.tag === 'textarea' && String(node.props.className || '').includes('cw-code'))[0]
check('格式按钮 B 在光标处追加加粗语法', Boolean(codeArea) && codeArea.props.value === '## 源码改动\n\n正文**加粗文字**', codeArea && codeArea.props.value)

// ---- 5. 还原：确认弹窗 → 取消；再确认 → 重新读取
await h.click('还原')
check('脏文档点「还原」→ 打开 MindLink 确认弹窗', Boolean(h.modalOverlay()))
check('还原确认标题 / 说明文案', h.modalTitle() === '放弃未保存的修改？' && h.modalDesc() === '放弃当前未保存的修改，重新从磁盘读取？', `${h.modalTitle()} / ${h.modalDesc()}`)
const docACountBeforeCancel = h.docCalls(DOC_A).length
await h.click('取消')
check('弹窗点「取消」→ 关闭且不重新读取', !h.modalOverlay() && h.docCalls(DOC_A).length === docACountBeforeCancel && includes(h.text(), '未保存'))
await h.click('还原')
await h.click('放弃并重新读取')
check('弹窗确认「放弃并重新读取」→ 重新 GET 文档', h.docCalls(DOC_A).length === docACountBeforeCancel + 1)
codeArea = h.all((node) => node.tag === 'textarea' && String(node.props.className || '').includes('cw-code'))[0]
check('重新读取后源码恢复为磁盘内容', Boolean(codeArea) && codeArea.props.value === SAVED_A && !includes(h.text(), '未保存'))

// ---- 6. 脏文档切换另一篇：ESC 关闭 + 焦点归还；取消；确认切换
codeArea = h.all((node) => node.tag === 'textarea' && String(node.props.className || '').includes('cw-code'))[0]
await h.type(codeArea, '临时改动')
check('切换前文档为脏', includes(h.text(), '未保存'))
h.fakeDocument.activeElement = h.focusSpy
const focusBefore = h.focusSpy.count
const docDCallsBefore = h.docCalls(DOC_D).length
await h.clickNode(h.rowByText('报价流程'))
check('脏文档切换 → 弹窗（放弃并切换）', Boolean(h.modalOverlay()) && h.modalDesc() === '当前文档有未保存的修改，确定放弃并切换？', h.modalDesc())
check('弹窗打开时尚未读取新文档', h.docCalls(DOC_D).length === docDCallsBefore)
await h.pressEscape()
check('ESC 关闭确认弹窗', !h.modalOverlay())
check('ESC 取消后停留在原文档且仍为未保存', h.docCalls(DOC_D).length === docDCallsBefore && includes(h.text(), '未保存'))
check('ESC 关闭后焦点归还触发元素', h.focusSpy.count === focusBefore + 1, `focus count ${h.focusSpy.count}`)

h.fakeDocument.activeElement = h.focusSpy
await h.clickNode(h.rowByText('报价流程'))
check('再次切换 → 弹窗再次出现', Boolean(h.modalOverlay()) && h.modalDesc() === '当前文档有未保存的修改，确定放弃并切换？')
await h.click('取消')
check('弹窗「取消」→ 留在原文档', !h.modalOverlay() && h.docCalls(DOC_D).length === docDCallsBefore && includes(h.text(), '未保存'))

h.fakeDocument.activeElement = h.focusSpy
await h.clickNode(h.rowByText('报价流程'))
await h.click('放弃并切换')
codeArea = h.all((node) => node.tag === 'textarea' && String(node.props.className || '').includes('cw-code'))[0]
check('确认「放弃并切换」→ GET 新文档并打开', h.docCalls(DOC_D).length === docDCallsBefore + 1 && Boolean(codeArea) && codeArea.props.value === TEXT_D)
check('切换后未保存标记消失', !includes(h.text(), '未保存') && h.modalOverlay() === null)

// ---- 7. 遮罩点击关闭
codeArea = h.all((node) => node.tag === 'textarea' && String(node.props.className || '').includes('cw-code'))[0]
await h.type(codeArea, '再改一下')
const docACallsBeforeMask = h.docCalls(DOC_A).length
await h.clickNode(h.rowByText('公司概况'))
check('脏文档切换再次弹窗（遮罩测试）', Boolean(h.modalOverlay()))
const overlay = h.modalOverlay()
overlay.props.onMouseDown({ target: overlay, currentTarget: overlay })
await h.settle()
check('点击遮罩 → 关闭弹窗且不切换', h.modalOverlay() === null && h.docCalls(DOC_A).length === docACallsBeforeMask && includes(h.text(), '未保存'))

// 还原一次，清掉未保存改动，避免后续「新建文档后自动打开」时再次触发放弃确认
await h.click('还原')
await h.click('放弃并重新读取')
check('还原后文档回到干净状态', !includes(h.text(), '未保存') && h.modalOverlay() === null)

// ---- 8. 目录筛选空态与清除
const filterInput = h.inputByLabel('筛选文档')
await h.type(filterInput, 'zzz')
check('筛选无命中 → 搜索空态 + 清除筛选 CTA', includes(h.text(), '未找到匹配文档') && includes(h.text(), '清除筛选'))
check('筛选无命中时目录不渲染文件行', !h.rows().some((node) => h.textOf(node).includes('公司概况')))
await h.click('清除筛选')
check('点击「清除筛选」→ 目录恢复', h.rows().some((node) => h.textOf(node).includes('公司概况')) && !includes(h.text(), '未找到匹配文档'))

// ---- 9. 刷新按钮
const statusBefore = h.calls.filter((c) => c.method === 'GET' && c.url === '/company-kb/status').length
await h.clickNode(h.buttonByTitle('刷新状态'))
check('点击刷新按钮 → GET /company-kb/status', h.calls.filter((c) => c.method === 'GET' && c.url === '/company-kb/status').length === statusBefore + 1)

// ---- 10. 右键根目录 → 新建文档 → 内联表单 → POST /company-kb/fs
await h.openMenu(h.rowByText('知识库根目录'))
check('右键根目录 → 菜单 2 项（新建文档 / 新建文件夹）', h.text().includes('新建文档') && h.text().includes('新建文件夹') && h.all((node) => node.props.role === 'menuitem').length === 2)
await h.click('新建文档')
check('点击「新建文档」→ 目录内联表单', includes(h.text(), '在「知识库根目录」新建文档') && h.inputByLabel('名称').props.placeholder === '名称（文档可省略 .md）')
await h.type(h.inputByLabel('名称'), '测试文档')
const fsBefore = h.postCalls('/company-kb/fs').length
await h.click('确定')
const createCall = h.postCalls('/company-kb/fs')[h.postCalls('/company-kb/fs').length - 1]
check('提交新建文档 → POST /company-kb/fs {action:create-doc, dir, name}', h.postCalls('/company-kb/fs').length === fsBefore + 1 && Boolean(createCall) && createCall.body.action === 'create-doc' && createCall.body.dir === '' && createCall.body.name === '测试文档', JSON.stringify(createCall && createCall.body))
check('新建后自动打开新文档（GET + 编辑器标题）', h.docCalls('测试文档.md').length === 1 && h.editorTitle() === '测试文档')
check('新建文档出现在目录树中', h.rows().some((node) => h.textOf(node).trim() === '测试文档'))

// ---- 11. 右键新文档 → 删除 → 内联二次确认 → POST delete → 清空编辑器 + 行内反馈
await h.openMenu(h.rowByText('测试文档'))
check('右键文件 → 菜单 3 项（打开 / 重命名 / 删除）', h.all((node) => node.props.role === 'menuitem').length === 3 && includes(h.text(), '打开') && includes(h.text(), '重命名'))
await h.click('删除')
check('点击「删除」→ 内联确认（不弹原生 confirm）', includes(h.text(), '删除「测试文档.md」') && includes(h.text(), '确认删除') && h.modalOverlay() === null)
const fsBeforeDelete = h.postCalls('/company-kb/fs').length
await h.click('确认删除')
const deleteCall = h.postCalls('/company-kb/fs')[h.postCalls('/company-kb/fs').length - 1]
check('确认删除 → POST /company-kb/fs {action:delete, path, recursive:false}', h.postCalls('/company-kb/fs').length === fsBeforeDelete + 1 && Boolean(deleteCall) && deleteCall.body.action === 'delete' && deleteCall.body.path === '测试文档.md' && deleteCall.body.recursive === false, JSON.stringify(deleteCall && deleteCall.body))
check('删除后编辑器清空并回到空态', includes(h.text(), '从左侧目录选一篇文档') && h.editorTitle() === '' && !h.rows().some((node) => h.textOf(node).trim() === '测试文档'))
check('目录操作成功 → 行内反馈「操作完成，索引已更新。」', includes(h.text(), '操作完成，索引已更新。'))

// ---- 12. 事件处理函数没有未捕获的 rejection；卸载清理
check('交互过程中没有未处理的 Promise rejection', h.rejections.length === 0, h.rejections.map((e) => String(e && e.message)).join(' ; '))
let unmountOk = true
try {
  h.unmount()
} catch {
  unmountOk = false
}
check('卸载时清理 effect 不抛错', unmountOk)

console.log(failed === 0 ? '\nALL PASS' : `\n${failed} FAILED`)
process.exit(failed === 0 ? 0 : 1)
