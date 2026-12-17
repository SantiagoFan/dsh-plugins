/**
 * Client half of @mindlink-ai/dsh-company-knowledge.
 *
 * 在「设置」里注册「企业知识库」分区（settings.section），并在左侧边栏注册独立主面板：
 * 填写本地 / NAS 上存放公司 Markdown 知识库的文件夹，查看索引状态与文档目录，并可重建索引、
 * 浏览 / 编辑 / 保存文档。面板通过同源 /company-kb/* 路由与 Host 通信，不依赖任何 Client 包。
 *
 * 视觉：按《Design System: 思链科技 MindLink v2.0》落地——
 *   - 单一品牌色 #3662EC，只用于交互元素；语义色只表达状态
 *   - 三层背景：页面 #F7F9FD / 卡片 #FFFFFF / 品牌区 #F5F8FF
 *   - Noto Sans SC（中文）+ Inter（英文 / 数字，tabular-nums）
 *   - 圆角 4/8/12/999；微蓝单层阴影；内联 SVG 图标（2px 描边，16/20/24）
 *   - 200ms ease-out 默认节奏；120ms 交互；320ms 模态；尊重 prefers-reduced-motion
 *   - 不出现左侧装饰色条、emoji 功能图标、9/10/11px 字号
 *
 * 布局要点：DSH 的主面板容器是 overflow:hidden 的 flex 列，面板必须自己撑满并内部滚动：
 * 外层 flex:1 + min-height:0 + overflow:hidden，内层 overflow:auto + scrollbar-gutter:stable。
 * 独立主面板：64px 顶栏固定，页面主体在内部滚动；左侧目录树 + 右侧编辑器。
 * 设置分区（embedded）：不渲染顶栏，渲染为一块 #F7F9FD 的圆角页面区，保留路径 / 索引 / 作者信息。
 *
 * 交互：所有写操作仍然由用户显式触发；放弃未保存修改的两处确认改为 MindLink 确认弹窗
 * （360px、56px 图标容器、危险按钮、backdrop blur、ESC / 遮罩关闭、焦点归还）。
 */

window.__ModuleLoader__.load({
  id: '@mindlink-ai/dsh-company-knowledge',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useCallback, useEffect, useMemo, useRef, useState } = React

    const POLL_MS = 4000

    const stripMd = (name) => String(name || '').replace(/\.(md|markdown)$/i, '')

    // ------------------------------------------- 富文本编辑器（Toast UI Editor，MIT）
    // 库文件随插件放在 vendor/ 下，由 Host 的 /company-kb/vendor/* 同源提供，离线可用。
    let toastuiPromise = null
    const loadToastui = () => {
      if (typeof window === 'undefined' || typeof document === 'undefined') {
        return Promise.reject(new Error('当前环境没有浏览器 DOM，无法加载富文本编辑器'))
      }
      if (window.toastui && window.toastui.Editor) return Promise.resolve(window.toastui.Editor)
      if (toastuiPromise) return toastuiPromise
      toastuiPromise = new Promise((resolve, reject) => {
        if (!document.querySelector('link[data-company-kb-toastui]')) {
          const link = document.createElement('link')
          link.rel = 'stylesheet'
          link.href = '/company-kb/vendor/toastui/toastui-editor.css'
          link.setAttribute('data-company-kb-toastui', 'css')
          document.head.appendChild(link)
        }
        const done = () => {
          if (window.toastui && window.toastui.Editor) resolve(window.toastui.Editor)
          else reject(new Error('编辑器脚本已加载，但没有注册 toastui.Editor'))
        }
        const existing = document.querySelector('script[data-company-kb-toastui]')
        if (existing) {
          if (window.toastui && window.toastui.Editor) {
            done()
            return
          }
          existing.addEventListener('load', done)
          existing.addEventListener('error', () => reject(new Error('编辑器脚本加载失败')))
          return
        }
        const script = document.createElement('script')
        script.src = '/company-kb/vendor/toastui/toastui-editor.js'
        script.async = true
        script.setAttribute('data-company-kb-toastui', 'js')
        script.addEventListener('load', done)
        script.addEventListener('error', () => reject(new Error('编辑器脚本加载失败（/company-kb/vendor/toastui/toastui-editor.js）')))
        document.head.appendChild(script)
      }).catch((error) => {
        toastuiPromise = null
        throw error
      })
      return toastuiPromise
    }

    /** 拆出 YAML front matter：富文本编辑器只编辑正文，保存时原样拼回 */
    const splitFrontMatter = (text) => {
      const source = String(text ?? '')
      const match = /^---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/.exec(source)
      if (!match) return { fm: '', body: source }
      return { fm: match[1], body: source.slice(match[0].length).replace(/^\n+/, '') }
    }

    const joinFrontMatter = (fm, body) => {
      const meta = String(fm ?? '').trim()
      const text = String(body ?? '').replace(/^\n+/, '')
      return meta ? `---\n${meta}\n---\n\n${text}` : text
    }

    /** relPath（a/b/c.md）转为目录树节点；目录在前、文件按名称排序 */
    function buildDocTree(docs) {
      const root = { dirs: new Map(), files: [] }
      for (const doc of Array.isArray(docs) ? docs : []) {
        if (!doc || typeof doc.relPath !== 'string') continue
        const parts = doc.relPath.split('/').filter(Boolean)
        let node = root
        for (let i = 0; i < parts.length - 1; i += 1) {
          const name = parts[i]
          if (!node.dirs.has(name)) node.dirs.set(name, { name, dirs: new Map(), files: [] })
          node = node.dirs.get(name)
        }
        node.files.push({ name: stripMd(parts[parts.length - 1] || doc.title || '未命名'), doc })
      }
      return root
    }

    const docMatches = (doc, query) => {
      if (!query) return true
      const haystack = [doc && doc.title, doc && doc.relPath, doc && doc.summary, ...(Array.isArray(doc && doc.tags) ? doc.tags : [])]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
      return haystack.includes(query)
    }

    function countDocs(node) {
      let total = node.files.length
      for (const child of node.dirs.values()) total += countDocs(child)
      return total
    }

    // ---------------------------------------------------------------- 设计 Token
    // MindLink v2.0：作用域限定在 .cw-root，不污染宿主 DSH 页面。
    const CSS = `
.cw-root {
  --du-brand: #3662EC;
  --du-brand-press: #2753D9;
  --du-brand-hover: #4A74F0;
  --du-brand-disable: #ADBDED;
  --du-brand-bg: #EAEFFD;
  --du-brand-tint: #F5F8FF;
  --du-brand-deep: #0A34AA;
  --du-success: #2DAC0C;
  --du-success-bg: #EFFFEB;
  --du-danger: #FF4245;
  --du-danger-press: #E3272A;
  --du-danger-hover: #FF6B6E;
  --du-danger-bg: #FFF2F2;
  --du-line-danger: #FCCACB;
  --du-warning: #FF8F1F;
  --du-warning-bg: #FFF7F0;
  --du-warning-soft: #FAC814;
  --du-warning-soft-bg: #FFFBEB;
  --du-text-1: #0F1B3C;
  --du-text-2: #3A4868;
  --du-text-3: #6B7A9C;
  --du-text-4: #9BA7C3;
  --du-text-5: #C8D0E0;
  --du-page-bg: #F7F9FD;
  --du-card-bg: #FFFFFF;
  --du-line: #E5EBF5;
  --du-line-soft: #EEF2FA;
  --du-line-brand: #D5DFFA;
  --du-sh-sm: 0 1px 2px rgba(15,27,60,.04), 0 1px 3px rgba(15,27,60,.06);
  --du-sh: 0 4px 12px rgba(15,27,60,.06), 0 2px 4px rgba(15,27,60,.04);
  --du-sh-lg: 0 12px 32px rgba(15,27,60,.08), 0 4px 12px rgba(15,27,60,.04);
  --du-sh-xl: 0 24px 56px rgba(15,27,60,.14), 0 10px 24px rgba(15,27,60,.08);
  --du-sh-focus: 0 0 0 3px rgba(54,98,236,.15);
  --du-font-zh: "Noto Sans SC", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif;
  --du-font-en: "Inter", -apple-system, BlinkMacSystemFont, "Segoe UI";
  --du-font-mono: "Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", "SF Mono", ui-monospace, Menlo, "Noto Sans SC", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", monospace;
  --du-dur-fast: 120ms;
  --du-dur-normal: 200ms;
  --du-dur-slow: 320ms;
  --du-ease-default: cubic-bezier(0.4, 0, 0.2, 1);
  --du-ease-out: cubic-bezier(0.16, 1, 0.3, 1);
  --du-ease-spring: cubic-bezier(0.34, 1.56, 0.64, 1);

  position: relative;
  box-sizing: border-box;
  flex: 1 1 auto;
  min-height: 0;
  height: 100%;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  background: var(--du-page-bg);
  color: var(--du-text-1);
  font-family: var(--du-font-en), var(--du-font-zh);
  font-size: 14px;
  line-height: 1.6;
  -webkit-font-smoothing: antialiased;
  text-align: left;
}
.cw-root *, .cw-root *::before, .cw-root *::after { box-sizing: border-box; }
.cw-root button { font-family: inherit; }
.cw-root input::placeholder, .cw-root textarea::placeholder { color: var(--du-text-4); }
.cw-root ::selection { background: #D5DFFA; color: #0F1B3C; }
.cw-root ::-webkit-scrollbar { width: 10px; height: 10px; }
.cw-root ::-webkit-scrollbar-track { background: transparent; }
.cw-root ::-webkit-scrollbar-thumb { background: #D5DFFA; border: 2px solid transparent; background-clip: content-box; border-radius: 999px; }
.cw-root ::-webkit-scrollbar-thumb:hover { background: #ADBDED; border: 2px solid transparent; background-clip: content-box; }
.cw-mono, .cw-num { font-family: var(--du-font-mono); font-variant-numeric: tabular-nums; }
.cw-sr-only { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0,0,0,0); white-space: nowrap; border: 0; }

/* ---------- Embedded (settings.section) ---------- */
.cw-root--embedded { display: block; height: auto; flex: none; min-height: 0; overflow: visible; background: var(--du-page-bg); border: 1px solid var(--du-line-soft); border-radius: 16px; padding: 24px 28px 32px; }
.cw-embedded { display: block; }
.cw-root--embedded .cw-page { max-width: 1120px; padding: 0; margin: 0 auto; flex: none; }

/* ---------- Top bar (64px, standalone panel only) ---------- */
.cw-topbar { flex: none; height: 64px; background: var(--du-card-bg); border-bottom: 1px solid var(--du-line); display: flex; align-items: center; padding: 0 32px; }
.cw-topbar-inner { width: 100%; max-width: 1400px; margin: 0 auto; display: flex; align-items: center; gap: 12px; min-width: 0; }
.cw-brandmark { width: 32px; height: 32px; border-radius: 8px; background: linear-gradient(135deg, #3662EC 0%, #4A74F0 100%); color: #fff; display: inline-flex; align-items: center; justify-content: center; flex: none; box-shadow: 0 2px 6px rgba(54,98,236,.24); }
.cw-breadcrumb { display: inline-flex; align-items: center; gap: 6px; font-size: 13px; color: var(--du-text-3); min-width: 0; white-space: nowrap; }
.cw-breadcrumb-root { color: var(--du-text-3); font-weight: 400; }
.cw-breadcrumb-current { color: var(--du-text-2); font-weight: 500; }
.cw-breadcrumb svg { color: var(--du-text-4); }
.cw-topbar-actions { margin-left: auto; display: flex; align-items: center; gap: 8px; flex-wrap: wrap; justify-content: flex-end; }

/* ---------- Scroll & page ---------- */
.cw-scroll { flex: 1 1 auto; min-height: 0; overflow-y: auto; overflow-x: hidden; scrollbar-gutter: stable; display: flex; flex-direction: column; }
.cw-page { width: 100%; max-width: 1400px; margin: 0 auto; padding: 28px 32px 40px; flex: 1 0 auto; display: flex; flex-direction: column; min-width: 0; }

/* ---------- Hero ---------- */
.cw-hero { display: flex; align-items: flex-start; justify-content: space-between; gap: 24px; margin-bottom: 24px; animation: cw-rise var(--du-dur-normal) var(--du-ease-out) both; }
.cw-hero-main { min-width: 0; }
.cw-h1 { margin: 0; font-family: var(--du-font-zh); font-size: 32px; font-weight: 600; line-height: 1.25; letter-spacing: -.005em; color: var(--du-text-1); }
.cw-sub { margin: 8px 0 0; max-width: 780px; font-size: 14px; line-height: 1.6; color: var(--du-text-2); }
.cw-hero-side { display: flex; flex-direction: column; align-items: flex-end; gap: 8px; flex: none; padding-top: 2px; }
.cw-hero-pills { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; justify-content: flex-end; }
.cw-generated { display: inline-flex; align-items: center; gap: 5px; flex-wrap: wrap; justify-content: flex-end; font-size: 12px; line-height: 1.5; color: var(--du-text-3); font-variant-numeric: tabular-nums; }
.cw-generated svg { color: var(--du-text-4); }
.cw-meta-dot { width: 3px; height: 3px; border-radius: 50%; background: var(--du-text-5); flex: none; }
.cw-hero-actions { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; justify-content: flex-end; margin-top: 2px; }

/* ---------- Cards & typography ---------- */
.cw-card { background: var(--du-card-bg); border: 1px solid var(--du-line-soft); border-radius: 12px; box-shadow: var(--du-sh); }
.cw-card--path { padding: 20px 22px; margin-bottom: 16px; animation: cw-rise var(--du-dur-normal) var(--du-ease-out) both; }
.cw-card--index { padding: 20px 22px; margin-bottom: 16px; animation: cw-rise var(--du-dur-normal) var(--du-ease-out) both; animation-delay: 40ms; }
.cw-card--author { padding: 20px 22px; margin-top: 16px; }
.cw-card-head { display: flex; align-items: flex-start; gap: 12px; flex-wrap: wrap; }
.cw-card-heading { flex: 1 1 220px; min-width: 0; }
.cw-card-title-row { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; min-width: 0; }
.cw-card-title { margin: 0; font-family: var(--du-font-zh); font-size: 16px; font-weight: 600; line-height: 1.4; color: var(--du-text-1); }
.cw-card-desc { margin: 4px 0 0; font-size: 13px; line-height: 1.65; color: var(--du-text-3); }
.cw-tile { width: 36px; height: 36px; border-radius: 10px; display: inline-flex; align-items: center; justify-content: center; flex: none; background: var(--du-brand-bg); color: var(--du-brand); }
.cw-tile--sm { width: 32px; height: 32px; border-radius: 8px; }
.cw-tile--neutral { background: var(--du-page-bg); color: var(--du-text-3); }
.cw-code-text { display: inline-block; padding: 1px 6px; border-radius: 4px; background: var(--du-page-bg); border: 1px solid var(--du-line-soft); font-family: var(--du-font-mono); font-size: 12px; color: var(--du-text-2); word-break: break-all; }

/* ---------- Tags (status pills) ---------- */
.cw-tag { display: inline-flex; align-items: center; gap: 5px; height: 22px; padding: 0 9px; border-radius: 999px; font-size: 12px; font-weight: 500; line-height: 1; white-space: nowrap; flex: none; }
.cw-tag--brand { color: var(--du-brand); background: var(--du-brand-bg); }
.cw-tag--success { color: var(--du-success); background: var(--du-success-bg); }
.cw-tag--warning { color: var(--du-warning); background: var(--du-warning-bg); }
.cw-tag--danger { color: var(--du-danger); background: var(--du-danger-bg); }
.cw-tag--neutral { color: var(--du-text-3); background: var(--du-page-bg); }
.cw-dot { width: 6px; height: 6px; border-radius: 50%; background: currentColor; flex: none; }

/* ---------- Buttons ---------- */
.cw-btn { display: inline-flex; align-items: center; justify-content: center; gap: 6px; height: 36px; padding: 0 16px; border-radius: 8px; border: 1px solid transparent; background: transparent; color: var(--du-text-2); font-size: 13px; font-weight: 500; line-height: 1; white-space: nowrap; cursor: pointer; user-select: none; flex: none; transition: background-color var(--du-dur-fast) var(--du-ease-default), border-color var(--du-dur-fast) var(--du-ease-default), color var(--du-dur-fast) var(--du-ease-default), box-shadow var(--du-dur-fast) var(--du-ease-default), transform var(--du-dur-fast) var(--du-ease-default); }
.cw-btn--sm { height: 32px; padding: 0 12px; font-size: 12px; }
.cw-btn--icon { width: 36px; padding: 0; }
.cw-btn--sm.cw-btn--icon { width: 32px; }
.cw-btn-label { display: inline-flex; align-items: center; }
.cw-btn:focus-visible { outline: none; box-shadow: var(--du-sh-focus); }
.cw-btn--primary { background: var(--du-brand); border-color: var(--du-brand); color: #fff; }
.cw-btn--primary:hover:not(:disabled) { background: var(--du-brand-hover); border-color: var(--du-brand-hover); box-shadow: 0 6px 16px rgba(54,98,236,.28); transform: translateY(-1px); }
.cw-btn--primary:active:not(:disabled) { background: var(--du-brand-press); border-color: var(--du-brand-press); box-shadow: none; transform: translateY(0); }
.cw-btn--primary:disabled { background: var(--du-brand-disable); border-color: var(--du-brand-disable); color: #fff; opacity: .7; cursor: not-allowed; }
.cw-btn--secondary { background: #fff; border-color: var(--du-brand); color: var(--du-brand); }
.cw-btn--secondary:hover:not(:disabled) { background: var(--du-brand-bg); }
.cw-btn--secondary:active:not(:disabled) { background: var(--du-brand-bg); transform: scale(.98); }
.cw-btn--secondary:disabled { color: var(--du-brand-disable); border-color: var(--du-line); background: #fff; opacity: .7; cursor: not-allowed; }
.cw-btn--ghost { background: transparent; border-color: transparent; color: var(--du-text-2); }
.cw-btn--ghost:hover:not(:disabled) { background: var(--du-brand-tint); color: var(--du-brand); }
.cw-btn--ghost:active:not(:disabled) { background: var(--du-brand-bg); transform: scale(.98); }
.cw-btn--ghost:disabled { color: var(--du-text-4); opacity: .7; cursor: not-allowed; }
.cw-btn--danger { background: var(--du-danger); border-color: var(--du-danger); color: #fff; }
.cw-btn--danger:hover:not(:disabled) { background: var(--du-danger-hover); border-color: var(--du-danger-hover); box-shadow: 0 6px 16px rgba(255,66,69,.28); transform: translateY(-1px); }
.cw-btn--danger:active:not(:disabled) { background: var(--du-danger-press); border-color: var(--du-danger-press); box-shadow: none; transform: translateY(0); }
.cw-btn--danger:disabled { opacity: .7; cursor: not-allowed; }
.cw-btn--danger-ghost { background: #fff; border-color: var(--du-line-danger); color: var(--du-danger); }
.cw-btn--danger-ghost:hover:not(:disabled) { background: var(--du-danger-bg); }
.cw-btn--danger-ghost:active:not(:disabled) { background: var(--du-danger-bg); transform: scale(.98); }
.cw-btn--danger-ghost:disabled { color: var(--du-text-4); border-color: var(--du-line); opacity: .7; cursor: not-allowed; }
.cw-spinner { width: 14px; height: 14px; border: 2px solid currentColor; border-right-color: transparent; border-radius: 50%; display: inline-block; flex: none; animation: cw-spin .8s linear infinite; }

/* ---------- Inputs ---------- */
.cw-input { height: 36px; width: 100%; padding: 0 12px; border: 1px solid var(--du-line); border-radius: 8px; background: var(--du-card-bg); color: var(--du-text-1); font-family: inherit; font-size: 13px; line-height: 1.5; outline: none; transition: border-color var(--du-dur-fast) var(--du-ease-default), box-shadow var(--du-dur-fast) var(--du-ease-default); }
.cw-input::placeholder { color: var(--du-text-4); }
.cw-input:hover { border-color: var(--du-text-4); }
.cw-input:focus { border-color: var(--du-brand); box-shadow: var(--du-sh-focus); }
.cw-input:disabled { background: var(--du-page-bg); color: var(--du-text-4); cursor: not-allowed; }

/* ---------- Alerts ---------- */
.cw-alert { display: flex; align-items: flex-start; gap: 9px; padding: 12px 14px; border-radius: 10px; font-size: 13px; line-height: 1.6; color: var(--du-text-1); word-break: break-word; }
.cw-alert > svg { margin-top: 2px; }
.cw-alert-body { min-width: 0; flex: 1 1 auto; word-break: break-word; }
.cw-alert--info { background: var(--du-brand-bg); }
.cw-alert--info > svg { color: var(--du-brand); }
.cw-alert--success { background: var(--du-success-bg); }
.cw-alert--success > svg { color: var(--du-success); }
.cw-alert--danger { background: var(--du-danger-bg); }
.cw-alert--danger > svg { color: var(--du-danger); }
.cw-alert--warning { background: var(--du-warning-bg); }
.cw-alert--warning > svg { color: var(--du-warning); }
.cw-alert-action { margin-top: 8px; }

/* ---------- Empty state ---------- */
.cw-empty { display: flex; flex-direction: column; align-items: center; text-align: center; padding: 48px 24px; }
.cw-empty-icon { width: 72px; height: 72px; border-radius: 16px; display: flex; align-items: center; justify-content: center; flex: none; background: var(--du-brand-bg); color: var(--du-brand); margin-bottom: 12px; }
.cw-empty-icon.is-warning { background: var(--du-warning-bg); color: var(--du-warning); }
.cw-empty-icon.is-danger { background: var(--du-danger-bg); color: var(--du-danger); }
.cw-empty-icon.is-neutral { background: var(--du-page-bg); color: var(--du-text-3); }
.cw-empty-title { font-size: 16px; font-weight: 600; line-height: 1.5; color: var(--du-text-1); }
.cw-empty-desc { margin-top: 8px; max-width: 360px; font-size: 13px; line-height: 1.6; color: var(--du-text-3); }
.cw-empty-action { margin-top: 20px; }
.cw-state-card { max-width: 640px; margin: 24px auto 0; padding: 24px 24px 20px; }
.cw-state-card .cw-empty { padding: 20px 8px 8px; }
.cw-error-detail { margin-top: 12px; padding: 10px 12px; border-radius: 8px; background: var(--du-page-bg); border: 1px solid var(--du-line-soft); font-size: 12px; line-height: 1.6; color: var(--du-text-3); word-break: break-all; text-align: left; }

/* ---------- Loading skeleton ---------- */
.cw-skeleton { padding-top: 4px; }
.cw-skel { border-radius: 8px; background: linear-gradient(90deg, #EEF2FA 0%, #F7F9FD 40%, #EEF2FA 80%); background-size: 800px 100%; animation: cw-shimmer 1.4s linear infinite; }
.cw-skel-h1 { width: 220px; max-width: 60%; height: 36px; border-radius: 10px; }
.cw-skel-sub { width: min(560px, 80%); height: 16px; margin-top: 14px; }
.cw-skel-meta { display: flex; gap: 8px; margin-top: 16px; }
.cw-skel-chip { width: 96px; height: 26px; border-radius: 999px; }
.cw-skel-browser { display: flex; gap: 16px; margin-top: 22px; }
.cw-skel-tree { flex: 0 0 300px; height: 420px; border-radius: 12px; }
.cw-skel-editor { flex: 1 1 auto; height: 420px; border-radius: 12px; }

/* ---------- Path card ---------- */
.cw-path-field { display: flex; align-items: center; gap: 8px; margin-top: 14px; flex-wrap: wrap; }
.cw-path-input { flex: 1 1 320px; min-width: 0; }
.cw-path-actions { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin-top: 12px; }
.cw-path-note { display: flex; align-items: flex-start; gap: 6px; margin-top: 12px; font-size: 12px; line-height: 1.6; color: var(--du-text-3); word-break: break-all; }
.cw-path-note > svg { margin-top: 2px; color: var(--du-text-4); }
.cw-path-note.is-ok > svg { color: var(--du-success); }
.cw-path-note.is-warn > svg { color: var(--du-warning); }
.cw-path-note.is-warn { color: var(--du-text-2); }
.cw-scan-line { display: flex; align-items: center; gap: 6px; margin-top: 8px; font-size: 12px; line-height: 1.6; color: var(--du-brand); }
.cw-path-alert { margin-top: 10px; }
.cw-path-notice { margin-top: 10px; }
.cw-notice-row { flex: none; margin-bottom: 12px; }

/* ---------- Index card ---------- */
.cw-stats { display: grid; grid-template-columns: repeat(auto-fit, minmax(148px, 1fr)); gap: 8px; margin-top: 14px; }
.cw-stat { padding: 10px 12px; border-radius: 10px; background: var(--du-page-bg); border: 1px solid var(--du-line-soft); min-width: 0; }
.cw-stat-label { font-size: 12px; line-height: 1.5; color: var(--du-text-3); }
.cw-stat-value { margin-top: 2px; display: flex; align-items: baseline; gap: 4px; font-family: var(--du-font-mono); font-variant-numeric: tabular-nums; font-size: 18px; font-weight: 600; line-height: 1.35; letter-spacing: -.01em; color: var(--du-text-1); word-break: break-all; }
.cw-stat-value .unit { font-family: var(--du-font-zh); font-size: 12px; font-weight: 400; color: var(--du-text-3); letter-spacing: 0; white-space: nowrap; }
.cw-stat-value.is-small { font-size: 13px; font-weight: 500; }
.cw-stat.is-danger .cw-stat-value { color: var(--du-danger); }
.cw-index-errors { margin-top: 14px; padding-top: 12px; border-top: 1px solid var(--du-line-soft); }
.cw-index-errors-head { display: flex; align-items: center; gap: 6px; margin-bottom: 4px; font-size: 12px; font-weight: 500; line-height: 1.6; color: var(--du-danger); }
.cw-index-error-list { list-style: none; margin: 0; padding: 0; }
.cw-index-error { padding: 8px 0; border-top: 1px solid var(--du-line-soft); }
.cw-index-error:first-child { border-top: none; }
.cw-index-error-path { font-family: var(--du-font-mono); font-size: 12px; line-height: 1.6; color: var(--du-text-1); word-break: break-all; }
.cw-index-error-msg { font-size: 12px; line-height: 1.6; color: var(--du-text-3); word-break: break-all; }
.cw-index-errors-foot { margin-top: 6px; font-size: 12px; line-height: 1.6; color: var(--du-text-3); }

/* ---------- Author card ---------- */
.cw-info-rows { margin-top: 12px; display: flex; flex-direction: column; }
.cw-info-row { display: grid; grid-template-columns: 56px minmax(0, 1fr); gap: 10px; padding: 7px 0; font-size: 13px; line-height: 1.65; }
.cw-info-row + .cw-info-row { border-top: 1px solid var(--du-line-soft); }
.cw-info-label { color: var(--du-text-3); font-size: 12px; line-height: 1.8; }
.cw-info-value { color: var(--du-text-2); word-break: break-word; min-width: 0; }
.cw-info-value strong { font-weight: 600; color: var(--du-text-1); }

/* ---------- Browser (tree + editor) ---------- */
.cw-browser { display: flex; align-items: stretch; gap: 16px; flex: 1 1 auto; min-height: 480px; height: clamp(480px, calc(100vh - 330px), 900px); min-width: 0; animation: cw-fade var(--du-dur-normal) var(--du-ease-out) both; animation-delay: 80ms; }
.cw-root--embedded .cw-browser { height: 520px; flex: none; min-height: 0; animation-delay: 60ms; }

/* ---------- Tree ---------- */
.cw-tree { flex: 0 0 300px; min-width: 0; display: flex; flex-direction: column; min-height: 0; background: var(--du-card-bg); border: 1px solid var(--du-line-soft); border-radius: 12px; box-shadow: var(--du-sh); overflow: hidden; }
.cw-tree-head { flex: none; display: flex; flex-direction: column; gap: 10px; padding: 14px 14px 12px; border-bottom: 1px solid var(--du-line-soft); }
.cw-tree-title-row { display: flex; align-items: center; gap: 8px; min-width: 0; }
.cw-tree-title { display: inline-flex; align-items: center; gap: 6px; min-width: 0; font-family: var(--du-font-zh); font-size: 15px; font-weight: 600; line-height: 1.4; color: var(--du-text-1); }
.cw-tree-title > svg { color: var(--du-brand); }
.cw-tree-total { margin-left: auto; padding: 1px 8px; border-radius: 999px; background: var(--du-page-bg); font-family: var(--du-font-mono); font-variant-numeric: tabular-nums; font-size: 12px; line-height: 1.5; color: var(--du-text-3); white-space: nowrap; flex: none; }
.cw-search { position: relative; min-width: 0; }
.cw-search > svg { position: absolute; left: 10px; top: 50%; transform: translateY(-50%); color: var(--du-text-4); pointer-events: none; }
.cw-search-input { padding-left: 32px; padding-right: 32px; }
.cw-search-clear { position: absolute; right: 4px; top: 50%; transform: translateY(-50%); width: 28px; height: 28px; display: inline-flex; align-items: center; justify-content: center; border: none; border-radius: 6px; background: transparent; color: var(--du-text-3); cursor: pointer; transition: background-color var(--du-dur-fast) var(--du-ease-default), color var(--du-dur-fast) var(--du-ease-default); }
.cw-search-clear:hover { background: var(--du-brand-tint); color: var(--du-brand); }
.cw-search-clear:focus-visible { outline: none; box-shadow: var(--du-sh-focus); }
.cw-tree-scroll { flex: 1 1 auto; min-height: 0; overflow-y: auto; overflow-x: hidden; padding: 8px; scrollbar-gutter: stable; display: flex; flex-direction: column; gap: 2px; }
.cw-tree-row { appearance: none; width: 100%; min-height: 32px; display: flex; align-items: center; gap: 6px; padding: 5px 8px; border: none; border-radius: 8px; background: transparent; color: var(--du-text-1); font-size: 13px; line-height: 1.5; text-align: left; cursor: pointer; user-select: none; transition: background-color var(--du-dur-fast) var(--du-ease-default), color var(--du-dur-fast) var(--du-ease-default); }
div.cw-tree-row { cursor: default; }
.cw-tree-row:hover { background: var(--du-brand-tint); }
.cw-tree-row:focus-visible { outline: none; box-shadow: var(--du-sh-focus); }
.cw-tree-row.is-dir, .cw-tree-row.is-root { color: var(--du-text-2); font-weight: 500; }
.cw-tree-row.is-dir:hover, .cw-tree-row.is-root:hover { color: var(--du-brand); }
/* 只读目录树（设置分区）的行不可点：取消按钮式 hover 反馈 */
div.cw-tree-row:hover { background: transparent; }
div.cw-tree-row.is-dir:hover, div.cw-tree-row.is-root:hover { color: var(--du-text-2); }
div.cw-tree-row.is-dir:hover > .cw-tree-icon { color: var(--du-brand); }
.cw-tree-row.is-selected { background: var(--du-brand-bg); color: var(--du-brand); font-weight: 500; }
.cw-tree-row.is-selected:hover { background: var(--du-brand-bg); }
.cw-tree-chevron { display: inline-flex; align-items: center; justify-content: center; width: 16px; color: var(--du-text-4); flex: none; transition: transform var(--du-dur-normal) var(--du-ease-default), color var(--du-dur-fast) var(--du-ease-default); }
.cw-tree-row.is-open .cw-tree-chevron { transform: rotate(90deg); }
.cw-tree-row:hover .cw-tree-chevron { color: currentColor; }
.cw-tree-icon { display: inline-flex; align-items: center; justify-content: center; color: var(--du-text-3); flex: none; }
.cw-tree-row.is-dir > .cw-tree-icon { color: var(--du-brand); }
.cw-tree-row.is-selected > .cw-tree-icon, .cw-tree-row:hover > .cw-tree-icon { color: currentColor; }
.cw-tree-label { flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.cw-tree-count { flex: none; font-family: var(--du-font-mono); font-variant-numeric: tabular-nums; font-size: 12px; line-height: 1.5; color: var(--du-text-4); }
.cw-tree-row.is-selected .cw-tree-count { color: var(--du-brand); }
.cw-tree-dirty { width: 6px; height: 6px; border-radius: 50%; background: var(--du-warning); flex: none; }
.cw-tree-empty { flex: 1 1 auto; display: flex; align-items: center; justify-content: center; min-height: 240px; }
.cw-tree-empty .cw-empty { padding: 28px 8px; }
.cw-tree-empty .cw-empty-desc { max-width: 232px; font-size: 12px; }

/* ---------- Inline file-system form (new / rename / delete) ---------- */
.cw-fsform { flex: none; display: flex; flex-direction: column; gap: 8px; padding: 10px 12px; border-bottom: 1px solid var(--du-line-soft); background: var(--du-brand-tint); }
.cw-fsform-label { display: flex; align-items: flex-start; gap: 6px; font-size: 12px; line-height: 1.6; color: var(--du-text-2); word-break: break-all; }
.cw-fsform-label > svg { margin-top: 2px; color: var(--du-text-3); flex: none; }
.cw-fsform-row { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.cw-fsform-actions { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.cw-fsform-input { flex: 1 1 130px; width: auto; min-width: 0; height: 34px; padding: 0 10px; font-size: 13px; }
.cw-fsform-error { display: flex; align-items: flex-start; gap: 6px; font-size: 12px; line-height: 1.6; color: var(--du-danger); word-break: break-all; }
.cw-fsform-error > svg { margin-top: 2px; flex: none; }

/* ---------- Editor ---------- */
.cw-editor { flex: 1 1 auto; min-width: 0; min-height: 0; display: flex; flex-direction: column; background: var(--du-card-bg); border: 1px solid var(--du-line-soft); border-radius: 12px; box-shadow: var(--du-sh); overflow: hidden; }
.cw-editor-bar { flex: none; display: flex; align-items: center; gap: 10px; flex-wrap: wrap; row-gap: 8px; padding: 12px 16px; border-bottom: 1px solid var(--du-line-soft); }
.cw-editor-heading { flex: 1 1 220px; min-width: 0; display: flex; flex-direction: column; gap: 4px; }
.cw-editor-title-row { display: flex; align-items: center; gap: 8px; min-width: 0; }
.cw-editor-title { margin: 0; min-width: 0; font-family: var(--du-font-zh); font-size: 16px; font-weight: 600; line-height: 1.4; color: var(--du-text-1); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.cw-editor-meta { display: flex; align-items: center; gap: 4px 10px; flex-wrap: wrap; min-width: 0; font-size: 12px; line-height: 1.5; color: var(--du-text-3); }
.cw-editor-meta > svg { color: var(--du-text-4); }
.cw-editor-path { min-width: 0; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-family: var(--du-font-mono); font-size: 12px; line-height: 1.5; color: var(--du-text-3); }
.cw-editor-time { display: inline-flex; align-items: center; gap: 4px; white-space: nowrap; }
.cw-editor-time > svg { color: var(--du-text-4); }
.cw-editor-actions { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; flex: none; margin-left: auto; }
.cw-editor-idle { display: flex; align-items: center; gap: 8px; min-width: 0; flex: 1 1 auto; }
.cw-editor-idle-title { font-family: var(--du-font-zh); font-size: 15px; font-weight: 600; line-height: 1.4; color: var(--du-text-1); }
.cw-editor-panel { flex: 1 1 auto; min-height: 0; display: flex; flex-direction: column; }
.cw-editor-state { flex: 1 1 auto; min-height: 0; display: flex; align-items: center; justify-content: center; }
.cw-editor-state .cw-empty { padding: 32px 24px; }
.cw-loading-block { display: flex; align-items: center; gap: 8px; padding: 32px 16px; font-size: 13px; line-height: 1.6; color: var(--du-text-3); }
.cw-loading-block .cw-spinner { color: var(--du-brand); }
.cw-editor-alert { flex: none; padding: 8px 12px; border-bottom: 1px solid var(--du-line-soft); }
.cw-editor-alert .cw-alert { padding: 10px 12px; }
.cw-editor-foot { flex: none; display: flex; align-items: center; gap: 6px; flex-wrap: wrap; padding: 6px 14px; border-top: 1px solid var(--du-line-soft); background: var(--du-card-bg); font-size: 12px; line-height: 1.5; color: var(--du-text-3); }

/* ---------- Segmented mode switch ---------- */
.cw-seg { position: relative; display: inline-flex; align-items: center; padding: 3px; border-radius: 10px; background: var(--du-page-bg); border: 1px solid var(--du-line-soft); flex: none; }
.cw-seg-thumb { position: absolute; top: 3px; left: 3px; width: 62px; height: 28px; border-radius: 7px; background: #fff; box-shadow: var(--du-sh-sm); transition: transform var(--du-dur-normal) var(--du-ease-default); pointer-events: none; }
.cw-seg-btn { position: relative; z-index: 1; width: 62px; height: 28px; padding: 0; border: none; border-radius: 7px; background: transparent; color: var(--du-text-3); font-size: 12px; font-weight: 500; line-height: 1; cursor: pointer; transition: color var(--du-dur-fast) var(--du-ease-default); }
.cw-seg-btn:hover { color: var(--du-text-1); }
.cw-seg-btn.is-active { color: var(--du-brand); }
.cw-seg-btn:focus-visible { outline: none; box-shadow: var(--du-sh-focus); }

/* ---------- Markdown format bar ---------- */
.cw-formatbar { flex: none; display: flex; align-items: center; gap: 4px; flex-wrap: wrap; padding: 6px 12px; border-bottom: 1px solid var(--du-line-soft); background: var(--du-page-bg); }
.cw-format-sep { width: 1px; height: 16px; margin: 0 4px; background: var(--du-line); flex: none; }
.cw-format-btn { appearance: none; display: inline-flex; align-items: center; justify-content: center; min-width: 30px; height: 28px; padding: 0 8px; border: 1px solid transparent; border-radius: 6px; background: transparent; color: var(--du-text-2); font-size: 12px; font-weight: 500; line-height: 1; cursor: pointer; flex: none; transition: background-color var(--du-dur-fast) var(--du-ease-default), color var(--du-dur-fast) var(--du-ease-default), border-color var(--du-dur-fast) var(--du-ease-default), transform var(--du-dur-fast) var(--du-ease-default); }
.cw-format-btn:hover { background: #fff; border-color: var(--du-line); color: var(--du-brand); }
.cw-format-btn:active { transform: scale(.96); }
.cw-format-btn:focus-visible { outline: none; box-shadow: var(--du-sh-focus); }
.cw-format-btn.is-bold { font-weight: 600; }
.cw-format-btn.is-italic { font-style: italic; }

/* ---------- Front matter row ---------- */
.cw-fm { flex: none; display: flex; align-items: center; gap: 8px; min-width: 0; padding: 6px 12px; border-bottom: 1px solid var(--du-line-soft); }
.cw-fm-btn { appearance: none; display: inline-flex; align-items: center; gap: 5px; height: 28px; padding: 0 8px; border: none; border-radius: 6px; background: transparent; color: var(--du-text-2); font-size: 12px; font-weight: 500; line-height: 1; cursor: pointer; flex: none; transition: background-color var(--du-dur-fast) var(--du-ease-default), color var(--du-dur-fast) var(--du-ease-default); }
.cw-fm-btn:hover { background: var(--du-brand-tint); color: var(--du-brand); }
.cw-fm-btn:focus-visible { outline: none; box-shadow: var(--du-sh-focus); }
.cw-fm-btn > svg { color: var(--du-text-3); transition: transform var(--du-dur-normal) var(--du-ease-default), color var(--du-dur-fast) var(--du-ease-default); }
.cw-fm-btn.is-open > svg { transform: rotate(90deg); color: var(--du-brand); }
.cw-fm-preview { flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 12px; line-height: 1.6; color: var(--du-text-3); }
.cw-fm-editor { flex: none; width: 100%; height: 96px; resize: none; padding: 10px 16px; border: none; border-bottom: 1px solid var(--du-line-soft); outline: none; background: var(--du-page-bg); color: var(--du-text-1); font-family: var(--du-font-mono); font-size: 13px; line-height: 1.65; tab-size: 2; }
.cw-fm-editor:focus-visible { outline: 2px solid var(--du-line-brand); outline-offset: -2px; }

/* ---------- Rich & source editors ---------- */
.cw-rich-wrap { flex: 1 1 auto; min-height: 0; display: flex; flex-direction: column; }
.cw-rich-host { flex: 1 1 auto; min-height: 0; overflow: hidden; position: relative; }
.cw-rich-status { flex: none; display: flex; align-items: center; gap: 6px; padding: 6px 12px; border-top: 1px solid var(--du-line-soft); font-size: 12px; line-height: 1.6; color: var(--du-text-3); }
.cw-rich-status .cw-spinner { color: var(--du-brand); }
.cw-source { display: flex; flex: 1 1 auto; min-height: 0; }
.cw-code { flex: 1 1 auto; width: 100%; min-height: 0; resize: none; border: none; outline: none; padding: 14px 16px; background: var(--du-card-bg); color: var(--du-text-1); font-family: var(--du-font-mono); font-size: 13px; line-height: 1.7; tab-size: 2; white-space: pre; overflow: auto; }
.cw-code:focus-visible { outline: 2px solid var(--du-line-brand); outline-offset: -2px; }

/* ---------- Context menu ---------- */
.cw-menu { position: fixed; z-index: 2000; min-width: 188px; display: flex; flex-direction: column; gap: 2px; padding: 4px; background: var(--du-card-bg); border: 1px solid var(--du-line); border-radius: 10px; box-shadow: var(--du-sh-lg); animation: cw-fade var(--du-dur-fast) var(--du-ease-out) both; }
.cw-menu-item { appearance: none; display: flex; align-items: center; gap: 8px; width: 100%; padding: 7px 10px; border: none; border-radius: 6px; background: transparent; color: var(--du-text-1); font-size: 13px; line-height: 1.5; text-align: left; cursor: pointer; white-space: nowrap; transition: background-color var(--du-dur-fast) var(--du-ease-default), color var(--du-dur-fast) var(--du-ease-default); }
.cw-menu-item > svg { color: var(--du-text-3); }
.cw-menu-item:hover { background: var(--du-brand-tint); color: var(--du-brand); }
.cw-menu-item:hover > svg { color: var(--du-brand); }
.cw-menu-item.is-danger { color: var(--du-danger); }
.cw-menu-item.is-danger > svg { color: var(--du-danger); }
.cw-menu-item.is-danger:hover { background: var(--du-danger-bg); color: var(--du-danger); }
.cw-menu-item:focus-visible { outline: none; box-shadow: var(--du-sh-focus); }

/* ---------- Modal (Confirm) ---------- */
.cw-modal-overlay { position: fixed; inset: 0; z-index: 2000; display: flex; align-items: center; justify-content: center; padding: 24px; background: rgba(15,27,60,.35); backdrop-filter: blur(8px); -webkit-backdrop-filter: blur(8px); animation: cw-fade var(--du-dur-normal) var(--du-ease-out) both; }
.cw-modal { width: 100%; max-width: 360px; background: #fff; border-radius: 14px; padding: 28px 24px 20px; box-shadow: var(--du-sh-xl); text-align: center; animation: cw-modal-in var(--du-dur-slow) var(--du-ease-spring) both; }
.cw-modal-icon { width: 56px; height: 56px; margin: 0 auto 14px; border-radius: 14px; display: flex; align-items: center; justify-content: center; background: var(--du-danger-bg); color: var(--du-danger); }
.cw-modal-title { margin: 0; font-family: var(--du-font-zh); font-size: 18px; font-weight: 600; line-height: 1.4; color: var(--du-text-1); }
.cw-modal-desc { margin: 8px auto 0; max-width: 300px; font-size: 13px; line-height: 1.6; color: var(--du-text-2); }
.cw-modal-actions { display: flex; justify-content: center; gap: 10px; margin-top: 22px; }
.cw-modal-actions .cw-btn { flex: 1 1 0; }

/* ---------- Motion ---------- */
@keyframes cw-rise { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: translateY(0); } }
@keyframes cw-fade { from { opacity: 0; } to { opacity: 1; } }
@keyframes cw-modal-in { from { opacity: 0; transform: scale(.85); } to { opacity: 1; transform: scale(1); } }
@keyframes cw-spin { to { transform: rotate(360deg); } }
@keyframes cw-shimmer { 0% { background-position: -400px 0; } 100% { background-position: 400px 0; } }

/* ---------- Responsive ---------- */
@media (max-width: 1100px) {
  .cw-topbar { padding: 0 24px; }
  .cw-page { padding: 24px 24px 36px; }
}
@media (max-width: 900px) {
  .cw-hero { flex-direction: column; gap: 12px; }
  .cw-hero-side { align-items: flex-start; }
  .cw-hero-pills, .cw-generated, .cw-hero-actions { justify-content: flex-start; }
  .cw-browser { flex-direction: column; flex: none; min-height: 0; height: auto; }
  .cw-root--embedded .cw-browser { height: auto; }
  .cw-tree { flex: none; width: 100%; max-height: 320px; }
  .cw-editor { min-height: 480px; height: 480px; }
  .cw-skel-tree { display: none; }
}
@media (max-width: 640px) {
  .cw-topbar { height: auto; min-height: 64px; padding: 10px 16px; }
  .cw-topbar-inner { flex-wrap: wrap; row-gap: 8px; }
  .cw-breadcrumb { display: none; }
  .cw-topbar-actions { margin-left: 0; width: 100%; }
  .cw-page { padding: 20px 16px 32px; }
  .cw-root--embedded { padding: 16px 14px 24px; border-radius: 12px; }
  .cw-h1 { font-size: 24px; }
  .cw-btn { height: 44px; }
  .cw-btn--sm { height: 36px; }
  .cw-btn--icon { width: 40px; }
  .cw-btn--sm.cw-btn--icon { width: 36px; }
  .cw-card--path, .cw-card--index, .cw-card--author { padding: 16px; }
  .cw-stats { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .cw-empty { padding: 32px 12px; }
  .cw-skel-browser { flex-direction: column; }
  .cw-skel { height: 180px; }
  .cw-skel-h1 { height: 36px; }
  .cw-skel-sub { height: 16px; }
  .cw-skel-chip { height: 26px; }
  .cw-modal-actions { flex-direction: column-reverse; }
  .cw-modal-actions .cw-btn { width: 100%; flex: none; }
}
@media (prefers-reduced-motion: reduce) {
  .cw-root *, .cw-root *::before, .cw-root *::after { animation-duration: .01ms !important; animation-iteration-count: 1 !important; transition-duration: .01ms !important; scroll-behavior: auto !important; }
}
@media (prefers-reduced-transparency: reduce) {
  .cw-modal-overlay { backdrop-filter: none; -webkit-backdrop-filter: none; background: rgba(15,27,60,.6); }
}
`

    // ---------------------------------------------------------------- 基础工具
    const cx = (...parts) => parts.filter(Boolean).join(' ')

    const msg = (cause) => {
      if (!cause) return '未知错误'
      if (typeof cause === 'string') return cause
      return String(cause.message || cause)
    }

    const toNum = (value) => {
      const n = typeof value === 'number' ? value : Number(value)
      return Number.isFinite(n) ? n : 0
    }

    const fmtTime = (ts) => {
      if (ts === null || ts === undefined || ts === '') return '—'
      let value = ts
      if (typeof ts === 'string' && /^\d+$/.test(ts)) value = Number(ts)
      if (typeof value === 'string') value = Date.parse(value)
      if (!Number.isFinite(value)) return String(ts)
      const date = new Date(value)
      if (Number.isNaN(date.getTime())) return String(ts)
      return `${date.toLocaleDateString()} ${date.toLocaleTimeString()}`
    }

    const pathOf = (value) => {
      if (!value || typeof value !== 'object') return ''
      if (value.settings && typeof value.settings.path === 'string') return value.settings.path
      if (value.root && typeof value.root.path === 'string') return value.root.path
      return ''
    }

    const getJson = async (url) => {
      const response = await fetch(url, { credentials: 'same-origin', cache: 'no-store' })
      const data = await response.json().catch(() => null)
      if (!response.ok || !data || data.ok === false) {
        throw new Error((data && data.error) || `${response.status} ${response.statusText}`)
      }
      return data
    }

    const postJson = async (url, body) => {
      const response = await fetch(url, {
        method: 'POST',
        credentials: 'same-origin',
        cache: 'no-store',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body === undefined ? {} : body),
      })
      const data = await response.json().catch(() => null)
      if (!response.ok || !data || data.ok === false) {
        const error = new Error((data && data.error) || `${response.status} ${response.statusText}`)
        if (data && data.code) error.code = data.code
        error.status = response.status
        throw error
      }
      return data
    }

    // apply() 里注入的 ctx，用于调用可选的 uiWorkspace 目录选择器。
    let hostCtx = null

    // ---------------------------------------------------------------- 内联 SVG 图标
    // 统一 24 viewBox、fill:none、stroke:currentColor、2px 圆角描边；尺寸只用 16 / 18 / 20 / 26 / 32。
    const ICONS = {
      refresh: [
        ['path', { d: 'M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8' }],
        ['path', { d: 'M21 3v5h-5' }],
        ['path', { d: 'M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16' }],
        ['path', { d: 'M8 16H3v5' }],
      ],
      'rotate-ccw': [
        ['path', { d: 'M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8' }],
        ['path', { d: 'M3 3v5h5' }],
      ],
      'chevron-right': [['path', { d: 'm9 18 6-6-6-6' }]],
      folder: [['path', { d: 'M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z' }]],
      'folder-plus': [
        ['path', { d: 'M12 10v6' }],
        ['path', { d: 'M9 13h6' }],
        ['path', { d: 'M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z' }],
      ],
      'file-plus': [
        ['path', { d: 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z' }],
        ['path', { d: 'M14 2v6h6' }],
        ['path', { d: 'M12 18v-6' }],
        ['path', { d: 'M9 15h6' }],
      ],
      'file-text': [
        ['path', { d: 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z' }],
        ['path', { d: 'M14 2v6h6' }],
        ['path', { d: 'M16 13H8' }],
        ['path', { d: 'M16 17H8' }],
        ['path', { d: 'M10 9H8' }],
      ],
      'book-open': [
        ['path', { d: 'M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z' }],
        ['path', { d: 'M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z' }],
      ],
      home: [
        ['path', { d: 'M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z' }],
        ['path', { d: 'M9 22V12h6v10' }],
      ],
      search: [['circle', { cx: 11, cy: 11, r: 8 }], ['path', { d: 'm21 21-4.35-4.35' }]],
      x: [['path', { d: 'M18 6 6 18' }], ['path', { d: 'm6 6 12 12' }]],
      check: [['path', { d: 'M20 6 9 17l-5-5' }]],
      'check-circle': [['circle', { cx: 12, cy: 12, r: 10 }], ['path', { d: 'm8.5 12.5 2.5 2.5 4.5-5.5' }]],
      'alert-triangle': [
        ['path', { d: 'M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z' }],
        ['path', { d: 'M12 9v4' }],
        ['path', { d: 'M12 17h.01' }],
      ],
      'alert-circle': [
        ['circle', { cx: 12, cy: 12, r: 10 }],
        ['path', { d: 'M12 8v4' }],
        ['path', { d: 'M12 16h.01' }],
      ],
      info: [
        ['circle', { cx: 12, cy: 12, r: 10 }],
        ['path', { d: 'M12 16v-4' }],
        ['path', { d: 'M12 8h.01' }],
      ],
      'plus-circle': [['circle', { cx: 12, cy: 12, r: 10 }], ['path', { d: 'M12 8v8' }], ['path', { d: 'M8 12h8' }]],
      trash: [
        ['path', { d: 'M3 6h18' }],
        ['path', { d: 'M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6' }],
        ['path', { d: 'M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2' }],
        ['path', { d: 'M10 11v6' }],
        ['path', { d: 'M14 11v6' }],
      ],
      pencil: [
        ['path', { d: 'M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z' }],
        ['path', { d: 'm15 5 4 4' }],
      ],
      save: [
        ['path', { d: 'M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z' }],
        ['path', { d: 'M17 21v-8H7v8' }],
        ['path', { d: 'M7 3v5h8' }],
      ],
      clock: [['circle', { cx: 12, cy: 12, r: 10 }], ['path', { d: 'M12 6v6l4 2' }]],
      lock: [
        ['rect', { x: 3, y: 11, width: 18, height: 11, rx: 2, ry: 2 }],
        ['path', { d: 'M7 11V7a5 5 0 0 1 10 0v4' }],
      ],
      code: [['path', { d: 'M16 18 22 12 16 6' }], ['path', { d: 'M8 6 2 12 8 18' }]],
      sliders: [
        ['path', { d: 'M21 4h-7' }],
        ['path', { d: 'M10 4H3' }],
        ['path', { d: 'M21 12h-9' }],
        ['path', { d: 'M8 12H3' }],
        ['path', { d: 'M21 20h-5' }],
        ['path', { d: 'M12 20H3' }],
        ['path', { d: 'M14 2v4' }],
        ['path', { d: 'M8 10v4' }],
        ['path', { d: 'M16 18v4' }],
      ],
      'bar-chart': [['path', { d: 'M3 3v18h18' }], ['path', { d: 'M18 17V9' }], ['path', { d: 'M13 17V5' }], ['path', { d: 'M8 17v-3' }]],
      'wifi-off': [
        ['path', { d: 'M2 2l20 20' }],
        ['path', { d: 'M8.5 16.5a5 5 0 0 1 7 0' }],
        ['path', { d: 'M5 12.55a10 10 0 0 1 5.17-2.69' }],
        ['path', { d: 'M19 12.55a10 10 0 0 0-5.5-2.74' }],
        ['path', { d: 'M2 8.82a15 15 0 0 1 4.17-2.65' }],
        ['path', { d: 'M22 8.82a15 15 0 0 0-11.28-4.6' }],
        ['path', { d: 'M12 20h.01' }],
      ],
    }

    function Icon({ name, size = 16, strokeWidth = 2, style }) {
      const parts = ICONS[name] || ICONS.info
      return h(
        'svg',
        {
          width: size,
          height: size,
          viewBox: '0 0 24 24',
          fill: 'none',
          stroke: 'currentColor',
          strokeWidth,
          strokeLinecap: 'round',
          strokeLinejoin: 'round',
          'aria-hidden': 'true',
          focusable: 'false',
          style: { flex: 'none', display: 'inline-block', ...(style || {}) },
        },
        parts.map(([tag, attrs], index) => h(tag, { key: index, ...attrs })),
      )
    }

    /** 左侧边栏入口图标：知识库文件夹，2px 描边（DSH 传入 size / active 两个 owner props）。 */
    function CompanyKbIcon({ size = 16 }) {
      return h(
        'svg',
        {
          width: size,
          height: size,
          viewBox: '0 0 24 24',
          fill: 'none',
          stroke: 'currentColor',
          strokeWidth: 2,
          strokeLinecap: 'round',
          strokeLinejoin: 'round',
          'aria-hidden': 'true',
          focusable: 'false',
        },
        h('path', {
          d: 'M4 5.2A2.2 2.2 0 0 1 6.2 3H11l1.6 2H18a2 2 0 0 1 2 2v11.8A2.2 2.2 0 0 1 17.8 21H6.2A2.2 2.2 0 0 1 4 18.8z',
        }),
        h('path', { d: 'M8 10.5h8M8 14h5.5' }),
      )
    }

    // ---------------------------------------------------------------- 基础组件
    function Pill({ tone = 'neutral', children, icon, dot = false, style }) {
      return h(
        'span',
        { className: `cw-tag cw-tag--${tone}`, style },
        dot ? h('span', { className: 'cw-dot', 'aria-hidden': true }) : null,
        icon ? h(Icon, { name: icon, size: 16 }) : null,
        children,
      )
    }

    function Button({ variant = 'ghost', size = 'md', icon, loading = false, disabled = false, onClick, title, children, autoFocus, iconOnly = false, ariaLabel, ariaExpanded, ariaControls, id }) {
      const cls = cx('cw-btn', `cw-btn--${variant}`, size === 'sm' && 'cw-btn--sm', iconOnly && 'cw-btn--icon')
      return h(
        'button',
        {
          type: 'button',
          id,
          title,
          disabled: disabled || loading,
          onClick,
          autoFocus: Boolean(autoFocus),
          'aria-busy': loading || undefined,
          'aria-label': ariaLabel || (iconOnly ? title : undefined),
          'aria-expanded': ariaExpanded,
          'aria-controls': ariaControls,
          className: cls,
        },
        loading ? h('span', { className: 'cw-spinner', 'aria-hidden': true }) : icon ? h(Icon, { name: icon, size: 16 }) : null,
        children ? h('span', { className: 'cw-btn-label' }, children) : null,
      )
    }

    function Alert({ tone = 'info', icon, children, style }) {
      const fallback = tone === 'success' ? 'check-circle' : tone === 'danger' ? 'alert-circle' : tone === 'warning' ? 'alert-triangle' : 'info'
      return h(
        'div',
        { className: `cw-alert cw-alert--${tone}`, role: tone === 'danger' ? 'alert' : 'status', style },
        h(Icon, { name: icon || fallback, size: 18 }),
        h('div', { className: 'cw-alert-body' }, children),
      )
    }

    function EmptyState({ icon = 'plus-circle', tone = 'brand', title, desc, action }) {
      return h(
        'div',
        { className: 'cw-empty' },
        h('div', { className: `cw-empty-icon${tone === 'brand' ? '' : ` is-${tone}`}` }, h(Icon, { name: icon, size: 32 })),
        h('div', { className: 'cw-empty-title' }, title),
        desc ? h('div', { className: 'cw-empty-desc' }, desc) : null,
        action ? h('div', { className: 'cw-empty-action' }, action) : null,
      )
    }

    function Stat({ label, value, unit, small = false, danger = false }) {
      return h(
        'div',
        { className: `cw-stat${danger ? ' is-danger' : ''}` },
        h('div', { className: 'cw-stat-label' }, label),
        h(
          'div',
          { className: `cw-stat-value${small ? ' is-small' : ''}` },
          h('span', null, String(value)),
          unit ? h('span', { className: 'unit' }, unit) : null,
        ),
      )
    }

    /** MindLink Confirm：360px 卡片、56px 图标容器、危险实心按钮；遮罩点击 / ESC 关闭由外层处理。 */
    function ConfirmDialog({ state, onCancel, onConfirm }) {
      const onTrapTab = (event) => {
        if (event.key !== 'Tab') return
        const scope = event.currentTarget
        if (!scope || typeof scope.querySelectorAll !== 'function') return
        const nodes = scope.querySelectorAll('button:not([disabled])')
        if (!nodes.length) return
        const first = nodes[0]
        const last = nodes[nodes.length - 1]
        const active = typeof document !== 'undefined' ? document.activeElement : null
        if (event.shiftKey && active === first) {
          event.preventDefault()
          last.focus()
        } else if (!event.shiftKey && active === last) {
          event.preventDefault()
          first.focus()
        }
      }
      return h(
        'div',
        {
          className: 'cw-modal-overlay',
          onMouseDown: (event) => {
            if (event.target === event.currentTarget) onCancel()
          },
        },
        h(
          'div',
          {
            className: 'cw-modal',
            role: 'dialog',
            'aria-modal': 'true',
            'aria-labelledby': 'cw-confirm-title',
            'aria-describedby': 'cw-confirm-desc',
            onKeyDown: onTrapTab,
          },
          h('div', { className: 'cw-modal-icon' }, h(Icon, { name: 'alert-triangle', size: 26 })),
          h('h3', { id: 'cw-confirm-title', className: 'cw-modal-title' }, state.title),
          h('p', { id: 'cw-confirm-desc', className: 'cw-modal-desc' }, state.desc),
          h(
            'div',
            { className: 'cw-modal-actions' },
            h(Button, { variant: 'secondary', onClick: onCancel, autoFocus: true }, '取消'),
            h(Button, { variant: 'danger', onClick: onConfirm }, state.confirmLabel),
          ),
        ),
      )
    }

    function TopBar({ children }) {
      return h(
        'header',
        { className: 'cw-topbar' },
        h(
          'div',
          { className: 'cw-topbar-inner' },
          h('div', { className: 'cw-brandmark' }, h(CompanyKbIcon, { size: 18 })),
          h(
            'nav',
            { className: 'cw-breadcrumb', 'aria-label': '面包屑' },
            h('span', { className: 'cw-breadcrumb-root' }, 'MindLink'),
            h(Icon, { name: 'chevron-right', size: 16 }),
            h('span', { className: 'cw-breadcrumb-current' }, '企业知识库'),
          ),
          children || null,
        ),
      )
    }

    function LoadingSkeleton() {
      return h(
        'div',
        { className: 'cw-skeleton', role: 'status', 'aria-busy': 'true' },
        h('span', { className: 'cw-sr-only' }, '正在读取企业知识库状态…'),
        h('div', { className: 'cw-skel cw-skel-h1' }),
        h('div', { className: 'cw-skel cw-skel-sub' }),
        h(
          'div',
          { className: 'cw-skel-meta' },
          [0, 1, 2].map((index) => h('div', { key: index, className: 'cw-skel cw-skel-chip' })),
        ),
        h(
          'div',
          { className: 'cw-skel-browser' },
          h('div', { className: 'cw-skel cw-skel-tree' }),
          h('div', { className: 'cw-skel cw-skel-editor' }),
        ),
      )
    }

    /** 文件目录树：目录可折叠，文件可点开；filter 支持按标题/路径/摘要筛选。
     *  可编辑模式下每行是可键盘操作的按钮，右键（或 Shift+F10 / ContextMenu 键）打开操作菜单。 */
    function DocTree({ docs, selected, selection, dirty, onSelect, onSelectDir, onNodeMenu, readOnly, maxHeight, form, contextMenu, emptyAction }) {
      const [filter, setFilter] = useState('')
      const [collapsed, setCollapsed] = useState({})
      const tree = useMemo(() => buildDocTree(docs), [docs])
      const rawQuery = filter.trim()
      const query = rawQuery.toLowerCase()
      const docCount = Array.isArray(docs) ? docs.length : 0

      const toggle = (key) => setCollapsed((prev) => ({ ...prev, [key]: !prev[key] }))

      const openMenuByKey = (event, target) => {
        if (readOnly || !onNodeMenu) return
        if (event.key !== 'ContextMenu' && !(event.shiftKey && event.key === 'F10')) return
        event.preventDefault()
        const node = event.currentTarget
        const rect = node && typeof node.getBoundingClientRect === 'function' ? node.getBoundingClientRect() : null
        if (!rect) return
        onNodeMenu({ preventDefault() {}, stopPropagation() {}, clientX: rect.left + 16, clientY: rect.bottom + 4 }, target)
      }

      const renderNode = (node, depth, prefix) => {
        const rows = []
        const dirNames = [...node.dirs.keys()].sort((a, b) => a.localeCompare(b, 'zh-Hans-CN'))
        for (const name of dirNames) {
          const child = node.dirs.get(name)
          const childPath = prefix ? `${prefix}/${name}` : name
          if (query) {
            const hits = []
            const collect = (current) => {
              hits.push(...current.files.filter((file) => docMatches(file.doc, query)))
              for (const item of current.dirs.values()) collect(item)
            }
            collect(child)
            if (!hits.length) continue
          }
          const isCollapsed = !readOnly && !query && collapsed[childPath] === true
          const isDirSelected = !readOnly && selection && selection.kind === 'dir' && selection.relPath === childPath
          const rowProps = {
            key: `dir-${childPath}`,
            className: cx('cw-tree-row', 'is-dir', !isCollapsed && 'is-open', isDirSelected && 'is-selected'),
            style: { paddingLeft: 8 + depth * 14 },
            title: childPath,
            onClick: readOnly
              ? undefined
              : () => {
                  toggle(childPath)
                  if (onSelectDir) onSelectDir(childPath)
                },
            onContextMenu: readOnly ? undefined : (event) => onNodeMenu(event, { kind: 'dir', relPath: childPath }),
            onKeyDown: readOnly ? undefined : (event) => openMenuByKey(event, { kind: 'dir', relPath: childPath }),
            'aria-expanded': readOnly ? undefined : !isCollapsed,
            'aria-current': isDirSelected ? 'true' : undefined,
          }
          if (!readOnly) rowProps.type = 'button'
          rows.push(
            h(
              readOnly ? 'div' : 'button',
              rowProps,
              readOnly ? null : h('span', { className: 'cw-tree-chevron' }, h(Icon, { name: 'chevron-right', size: 16 })),
              h('span', { className: 'cw-tree-icon' }, h(Icon, { name: 'folder', size: 16 })),
              h('span', { className: 'cw-tree-label' }, name),
              h('span', { className: 'cw-tree-count' }, String(countDocs(child))),
            ),
          )
          if (!isCollapsed) rows.push(...renderNode(child, depth + 1, childPath))
        }
        const files = [...node.files].sort((a, b) => a.name.localeCompare(b.name, 'zh-Hans-CN'))
        for (const file of files) {
          if (!docMatches(file.doc, query)) continue
          const relPath = file.doc.relPath
          const isSelected = !readOnly && selected === relPath
          const isDirty = isSelected && dirty
          const rowProps = {
            key: `doc-${relPath}`,
            className: cx('cw-tree-row', 'is-file', isSelected && 'is-selected'),
            style: { paddingLeft: 8 + depth * 14 + 20 },
            title: `${file.doc.title || file.name}\n${relPath}${file.doc.summary ? `\n${file.doc.summary}` : ''}`,
            onClick: readOnly ? undefined : () => onSelect(relPath),
            onContextMenu: readOnly ? undefined : (event) => onNodeMenu(event, { kind: 'file', relPath }),
            onKeyDown: readOnly ? undefined : (event) => openMenuByKey(event, { kind: 'file', relPath }),
            'aria-current': isSelected ? 'true' : undefined,
          }
          if (!readOnly) rowProps.type = 'button'
          rows.push(
            h(
              readOnly ? 'div' : 'button',
              rowProps,
              h('span', { className: 'cw-tree-icon' }, h(Icon, { name: 'file-text', size: 16 })),
              h('span', { className: 'cw-tree-label' }, file.name),
              isDirty ? h('span', { className: 'cw-tree-dirty', title: '未保存' }) : null,
            ),
          )
        }
        return rows
      }

      const rows = renderNode(tree, 0, '')
      const rootSelected = !readOnly && selection && selection.kind === 'dir' && selection.relPath === ''
      const rootRow = readOnly
        ? null
        : h(
            'button',
            {
              type: 'button',
              key: 'dir-root',
              className: cx('cw-tree-row', 'is-root', rootSelected && 'is-selected'),
              style: { paddingLeft: 8 },
              onClick: () => onSelectDir && onSelectDir(''),
              onContextMenu: (event) => onNodeMenu(event, { kind: 'dir', relPath: '' }),
              onKeyDown: (event) => openMenuByKey(event, { kind: 'dir', relPath: '' }),
              title: '知识库根目录',
              'aria-current': rootSelected ? 'true' : undefined,
            },
            h('span', { className: 'cw-tree-icon' }, h(Icon, { name: 'home', size: 16 })),
            h('span', { className: 'cw-tree-label' }, '知识库根目录'),
            h('span', { className: 'cw-tree-count' }, String(countDocs(tree))),
          )

      const emptyNoQuery = readOnly
        ? '把 Markdown 文件放进知识库目录，然后重新索引。'
        : '把 Markdown 文件放进知识库目录，或在目录上右键新建文档。'
      const emptyTitle = query ? '未找到匹配文档' : '知识库还没有文档'
      const emptyDesc = query ? `没有匹配「${rawQuery}」的文档，换个关键词试试。` : emptyNoQuery
      const emptyCta = query
        ? h(Button, { variant: 'primary', size: 'sm', icon: 'x', onClick: () => setFilter('') }, '清除筛选')
        : emptyAction
          ? h(Button, { variant: 'primary', size: 'sm', icon: emptyAction.icon, onClick: emptyAction.onClick }, emptyAction.label)
          : null

      return h(
        'aside',
        { className: 'cw-tree', style: maxHeight ? { maxHeight } : undefined, 'aria-label': '知识库目录' },
        h(
          'div',
          { className: 'cw-tree-head' },
          h(
            'div',
            { className: 'cw-tree-title-row' },
            h('span', { className: 'cw-tree-title' }, h(Icon, { name: 'folder', size: 16 }), '文档目录'),
            h('span', { className: 'cw-tree-total' }, `${docCount} 篇`),
          ),
          h(
            'div',
            { className: 'cw-search' },
            h(Icon, { name: 'search', size: 16 }),
            h('input', {
              className: 'cw-input cw-search-input',
              type: 'text',
              value: filter,
              placeholder: `筛选 ${docCount} 篇文档…`,
              'aria-label': '筛选文档',
              spellCheck: false,
              autoComplete: 'off',
              onChange: (event) => setFilter(event.target.value),
            }),
            rawQuery
              ? h(
                  'button',
                  { type: 'button', className: 'cw-search-clear', title: '清除筛选', 'aria-label': '清除筛选', onClick: () => setFilter('') },
                  h(Icon, { name: 'x', size: 16 }),
                )
              : null,
          ),
        ),
        form || null,
        h(
          'div',
          {
            className: 'cw-tree-scroll',
            onContextMenu: readOnly ? undefined : (event) => onNodeMenu(event, { kind: 'dir', relPath: '' }),
          },
          rootRow,
          rows.length
            ? rows
            : h(
                'div',
                { className: 'cw-tree-empty' },
                h(EmptyState, {
                  icon: query ? 'search' : 'book-open',
                  tone: query ? 'neutral' : 'brand',
                  title: emptyTitle,
                  desc: emptyDesc,
                  action: emptyCta,
                }),
              ),
        ),
        contextMenu || null,
      )
    }

    function CompanyKbView({ embedded }) {
      const [status, setStatus] = useState(null)
      const [loadError, setLoadError] = useState('')
      const [draft, setDraft] = useState('')
      const [busy, setBusy] = useState('')
      const [notice, setNotice] = useState(null)
      const [pickerHint, setPickerHint] = useState('')
      const [pathOpen, setPathOpen] = useState(Boolean(embedded))
      const [selected, setSelected] = useState('')
      const [fileText, setFileText] = useState('')
      const [fileMeta, setFileMeta] = useState(null)
      const [docLoading, setDocLoading] = useState('')
      const [docError, setDocError] = useState('')
      const [dirty, setDirty] = useState(false)
      const [saving, setSaving] = useState(false)
      const [viewMode, setViewMode] = useState('rich')
      const [fmText, setFmText] = useState('')
      const [fmOpen, setFmOpen] = useState(false)
      const [richError, setRichError] = useState('')
      const [richLoading, setRichLoading] = useState(false)
      const [selection, setSelection] = useState(null)
      const [fsAction, setFsAction] = useState(null)
      const [fsBusy, setFsBusy] = useState(false)
      const [fsError, setFsError] = useState('')
      const [menu, setMenu] = useState(null)
      const [refreshing, setRefreshing] = useState(false)
      const [confirmState, setConfirmState] = useState(null)

      const aliveRef = useRef(true)
      const busyRef = useRef('')
      const editedRef = useRef(false)
      const openToken = useRef(0)
      const textareaRef = useRef(null)
      const richHostRef = useRef(null)
      const richEditorRef = useRef(null)
      const richInitRef = useRef('')
      const fileTextRef = useRef('')
      const previousFocus = useRef(null)
      const confirmResolve = useRef(null)
      fileTextRef.current = fileText

      useEffect(() => {
        busyRef.current = busy || (saving ? 'saving' : '')
      }, [busy, saving])

      const refresh = useCallback(async () => {
        try {
          const next = await getJson('/company-kb/status')
          if (!aliveRef.current) return
          if (next && typeof next === 'object') setStatus(next)
          setLoadError('')
        } catch (cause) {
          if (!aliveRef.current) return
          setLoadError(msg(cause))
        }
      }, [])

      useEffect(() => {
        aliveRef.current = true
        refresh()
        const timer = setInterval(() => {
          if (!aliveRef.current) return
          if (busyRef.current) return
          refresh()
        }, POLL_MS)
        return () => {
          aliveRef.current = false
          clearInterval(timer)
        }
      }, [refresh])

      // 用户未手动编辑时，让输入框跟随服务端保存的路径。
      useEffect(() => {
        if (!status) return
        if (editedRef.current) return
        setDraft(pathOf(status))
      }, [status])

      // 尚未配置知识库时，默认展开路径设置。
      useEffect(() => {
        if (!status) return
        if (!status.root || !status.root.configured) setPathOpen(true)
      }, [status])

      // 确认弹窗：ESC 关闭；关闭后把焦点还给触发元素（在 askConfirm 时记录）。
      useEffect(() => {
        if (!confirmState) return undefined
        const onKey = (event) => {
          if (event.key === 'Escape') {
            if (typeof event.preventDefault === 'function') event.preventDefault()
            settleConfirm(false)
          }
        }
        if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') window.addEventListener('keydown', onKey)
        return () => {
          if (typeof window !== 'undefined' && typeof window.removeEventListener === 'function') {
            window.removeEventListener('keydown', onKey)
          }
          const prev = previousFocus.current
          previousFocus.current = null
          if (prev && typeof prev.focus === 'function') {
            try {
              prev.focus()
            } catch {
              /* focus restore is best-effort */
            }
          }
        }
      }, [confirmState])

      // 卸载时若有挂起的确认，按「取消」处理，避免 await 永远悬空。
      useEffect(
        () => () => {
          const resolve = confirmResolve.current
          confirmResolve.current = null
          if (typeof resolve === 'function') resolve(false)
        },
        [],
      )

      const settleConfirm = (ok) => {
        const resolve = confirmResolve.current
        confirmResolve.current = null
        if (typeof resolve === 'function') resolve(ok)
        setConfirmState(null)
      }

      const askConfirm = (options) =>
        new Promise((resolve) => {
          if (typeof window === 'undefined') {
            resolve(true)
            return
          }
          confirmResolve.current = resolve
          previousFocus.current = typeof document !== 'undefined' ? document.activeElement : null
          setConfirmState(options)
        })

      const readRichBody = () => {
        const editor = richEditorRef.current
        if (!editor) return null
        try {
          return String(editor.getMarkdown() || '')
        } catch {
          return null
        }
      }

      /** 富文本正文回写到 fileText，供源码模式与保存共用 */
      const commitRichToText = () => {
        const body = readRichBody()
        if (body === null) return fileTextRef.current
        const full = joinFrontMatter(fmText, body)
        setFileText(full)
        richInitRef.current = body
        return full
      }

      // 富文本编辑器挂载 / 卸载（Toast UI Editor）
      useEffect(() => {
        if (viewMode !== 'rich' || !selected || docLoading) return undefined
        if (typeof document === 'undefined' || typeof window === 'undefined') {
          setRichError('当前环境没有浏览器 DOM，无法加载富文本编辑器；请切到「源码」模式编辑。')
          return undefined
        }
        const host = richHostRef.current
        if (!host) return undefined
        let disposed = false
        let editor = null
        let onResize = null
        const initial = splitFrontMatter(fileTextRef.current)
        setFmText(initial.fm)
        richInitRef.current = initial.body
        setRichError('')
        setRichLoading(true)
        loadToastui()
          .then((EditorCtor) => {
            if (disposed) return
            const measure = () => Math.max(240, host.clientHeight || 420)
            editor = new EditorCtor({
              el: host,
              height: `${measure()}px`,
              initialEditType: 'wysiwyg',
              previewStyle: 'vertical',
              hideModeSwitch: true,
              usageStatistics: false,
              language: 'zh-CN',
              initialValue: initial.body,
              toolbarItems: [
                ['heading', 'bold', 'italic', 'strike'],
                ['hr', 'quote'],
                ['ul', 'ol', 'task'],
                ['table', 'link'],
                ['code', 'codeblock'],
              ],
            })
            richEditorRef.current = editor
            onResize = () => {
              if (richEditorRef.current) richEditorRef.current.setHeight(`${measure()}px`)
            }
            window.addEventListener('resize', onResize)
            editor.on('change', () => {
              let body = ''
              try {
                body = String(editor.getMarkdown() || '')
              } catch {
                return
              }
              if (body !== richInitRef.current) setDirty(true)
            })
            setRichLoading(false)
          })
          .catch((error) => {
            if (disposed) return
            setRichLoading(false)
            setRichError(msg(error))
          })
        return () => {
          disposed = true
          if (onResize) window.removeEventListener('resize', onResize)
          if (editor) {
            try {
              editor.destroy()
            } catch {
              /* ignore */
            }
          }
          if (richEditorRef.current === editor) richEditorRef.current = null
        }
      }, [selected, viewMode, docLoading])

      // 右键菜单：点击别处或 Esc 关闭
      useEffect(() => {
        if (!menu) return undefined
        if (typeof document === 'undefined') return undefined
        const close = () => setMenu(null)
        const onKey = (event) => {
          if (event.key === 'Escape') setMenu(null)
        }
        document.addEventListener('mousedown', close)
        document.addEventListener('keydown', onKey)
        return () => {
          document.removeEventListener('mousedown', close)
          document.removeEventListener('keydown', onKey)
        }
      }, [menu])

      const openDoc = async (relPath, force = false) => {
        if (!relPath) return
        if (!force && relPath === selected) return
        if (relPath !== selected && dirty) {
          const ok = await askConfirm({
            title: '放弃未保存的修改？',
            desc: '当前文档有未保存的修改，确定放弃并切换？',
            confirmLabel: '放弃并切换',
          })
          if (!ok) return
        }
        const token = openToken.current + 1
        openToken.current = token
        setSelected(relPath)
        setSelection({ kind: 'file', relPath })
        setDocError('')
        setNotice(null)
        setFileText('')
        setFileMeta(null)
        setDirty(false)
        setDocLoading(relPath)
        try {
          const data = await getJson(`/company-kb/doc?path=${encodeURIComponent(relPath)}`)
          if (openToken.current !== token) return
          setFileText(String(data.text || '').replace(/\r\n?/g, '\n'))
          setFileMeta({ mtime: data.mtime, size: data.size })
        } catch (cause) {
          if (openToken.current !== token) return
          setDocError(`打开失败：${msg(cause)}`)
        } finally {
          if (openToken.current === token) setDocLoading('')
        }
      }

      const reloadDoc = async () => {
        if (!selected || docLoading || saving) return
        if (dirty) {
          const ok = await askConfirm({
            title: '放弃未保存的修改？',
            desc: '放弃当前未保存的修改，重新从磁盘读取？',
            confirmLabel: '放弃并重新读取',
          })
          if (!ok) return
        }
        await openDoc(selected, true)
      }

      const saveDoc = async () => {
        if (!selected || saving || docLoading) return
        let text
        let richBody = null
        if (viewMode === 'rich' && richEditorRef.current) {
          richBody = readRichBody()
          text = joinFrontMatter(fmText, richBody === null ? richInitRef.current : richBody)
        } else {
          text = fileText
        }
        setSaving(true)
        setDocError('')
        try {
          const result = await postJson('/company-kb/doc/save', {
            path: selected,
            text,
            baseMtime: fileMeta ? fileMeta.mtime : undefined,
          })
          setFileMeta({ mtime: result.mtime, size: result.size })
          setDirty(false)
          if (richBody !== null) {
            richInitRef.current = richBody
            setFileText(text)
          }
          if (result.status) setStatus(result.status)
          setNotice({
            kind: 'ok',
            where: 'editor',
            text: result.reindexed ? '已保存，本篇索引已更新（AI 可立即检索）。' : '已保存；索引将在下次扫描时更新。',
          })
        } catch (cause) {
          const text = msg(cause)
          setDocError(text)
          setNotice({ kind: 'err', where: 'editor', text: `保存失败：${text}` })
        } finally {
          setSaving(false)
        }
      }

      const clearDoc = () => {
        setSelected('')
        setFileText('')
        setFileMeta(null)
        setDirty(false)
        setDocError('')
      }

      const dirOf = (rel) => {
        const value = String(rel || '')
        const at = value.lastIndexOf('/')
        return at === -1 ? '' : value.slice(0, at)
      }
      const baseName = (rel) => String(rel || '').split('/').pop() || ''
      const affectsOpenDoc = (entryPath, kind) => {
        if (!selected) return false
        if (kind === 'file') return selected === entryPath
        return selected === entryPath || selected.startsWith(`${entryPath}/`)
      }

      const startFsAction = (kind, explicitTarget) => {
        setMenu(null)
        setFsError('')
        setNotice(null)
        const target = explicitTarget || selection
        if (kind === 'newdoc' || kind === 'newdir') {
          const dir = target ? (target.kind === 'dir' ? target.relPath : dirOf(target.relPath)) : ''
          setSelection(target || { kind: 'dir', relPath: '' })
          setFsAction({ kind, dir, value: '', recursive: false })
          return
        }
        if (!target) return
        setSelection(target)
        if (dirty && affectsOpenDoc(target.relPath, target.kind)) {
          setFsError('当前文档有未保存的修改，请先保存或「还原」后再重命名 / 删除。')
          return
        }
        setFsAction({
          kind,
          path: target.relPath,
          kindOf: target.kind,
          value: kind === 'rename' ? baseName(target.relPath) : '',
          recursive: false,
        })
      }

      const cancelFsAction = () => {
        setFsAction(null)
        setFsError('')
      }

      const submitFsAction = async () => {
        if (!fsAction || fsBusy) return
        const action = fsAction
        setFsBusy(true)
        setFsError('')
        try {
          let body
          if (action.kind === 'newdoc' || action.kind === 'newdir') {
            const name = String(action.value || '').trim()
            if (!name) throw new Error('请输入名称')
            body = { action: action.kind === 'newdoc' ? 'create-doc' : 'mkdir', dir: action.dir, name }
          } else if (action.kind === 'rename') {
            const newName = String(action.value || '').trim()
            if (!newName) throw new Error('请输入新名称')
            body = { action: 'rename', path: action.path, newName }
          } else {
            body = { action: 'delete', path: action.path, recursive: action.recursive === true }
          }
          const result = await postJson('/company-kb/fs', body)
          if (result.status) setStatus(result.status)
          setFsAction(null)
          setNotice({ kind: 'ok', where: 'work', text: '操作完成，索引已更新。' })
          if (action.kind === 'newdoc' && result.relPath) {
            setSelection({ kind: 'file', relPath: result.relPath })
            await openDoc(result.relPath)
          } else if (action.kind === 'rename' && result.relPath) {
            setSelection({ kind: action.kindOf, relPath: result.relPath })
            if (action.kindOf === 'file' && selected === action.path) {
              await openDoc(result.relPath)
            } else if (action.kindOf === 'dir' && selected && selected.startsWith(`${action.path}/`)) {
              await openDoc(result.relPath + selected.slice(action.path.length))
            }
          } else if (action.kind === 'delete') {
            if (affectsOpenDoc(action.path, action.kindOf)) clearDoc()
            if (selection && selection.relPath === action.path) setSelection(null)
          }
        } catch (cause) {
          if (cause && cause.code === 'NOT_EMPTY') {
            setFsAction({ ...action, recursive: true })
            setFsError('文件夹非空：再点一次「删除」将连同子目录一起删除。')
          } else {
            setFsError(msg(cause))
          }
        } finally {
          setFsBusy(false)
        }
      }

      /** 在光标/选区处套用 Markdown 语法，或给当前行加前缀（标题、列表、引用） */
      const applyFormat = (kind) => {
        if (!selected || viewMode === 'rich') return
        const el = textareaRef.current
        const value = fileText
        const setValue = setFileText
        const start = el && Number.isFinite(el.selectionStart) ? el.selectionStart : value.length
        const end = el && Number.isFinite(el.selectionEnd) ? el.selectionEnd : value.length
        const picked = value.slice(start, end)
        const restore = (from, to) => {
          const focus = () => {
            if (!el || typeof el.setSelectionRange !== 'function') return
            el.focus()
            el.setSelectionRange(from, to)
          }
          if (typeof requestAnimationFrame === 'function') requestAnimationFrame(focus)
          else setTimeout(focus, 0)
        }
        const replace = (nextText, selStart, selEnd) => {
          setValue(nextText)
          setDirty(true)
          restore(selStart, selEnd)
        }
        if (kind === 'bold') {
          replace(`${value.slice(0, start)}**${picked || '加粗文字'}**${value.slice(end)}`, start + 2, start + 2 + (picked || '加粗文字').length)
          return
        }
        if (kind === 'italic') {
          replace(`${value.slice(0, start)}*${picked || '斜体文字'}*${value.slice(end)}`, start + 1, start + 1 + (picked || '斜体文字').length)
          return
        }
        if (kind === 'link') {
          const label = picked || '链接文字'
          replace(`${value.slice(0, start)}[${label}](https://)${value.slice(end)}`, start + label.length + 3, start + label.length + 12)
          return
        }
        if (kind === 'code') {
          if (picked.includes('\n')) {
            const next = `${value.slice(0, start)}\`\`\`\n${picked}\n\`\`\`${value.slice(end)}`
            replace(next, start + 4, start + 4 + picked.length)
          } else {
            replace(`${value.slice(0, start)}\`${picked || '代码'}\`${value.slice(end)}`, start + 1, start + 1 + (picked || '代码').length)
          }
          return
        }
        // 行级前缀：标题 / 列表 / 引用 / 表格
        const lineStart = value.lastIndexOf('\n', Math.max(0, start - 1)) + 1
        const lineEndRaw = value.indexOf('\n', end)
        const lineEnd = lineEndRaw === -1 ? value.length : lineEndRaw
        const block = value.slice(lineStart, lineEnd)
        const prefix = kind === 'heading' ? '## ' : kind === 'list' ? '- ' : kind === 'quote' ? '> ' : ''
        if (!prefix) return
        const nextBlock = block
          .split('\n')
          .map((line) => (line.startsWith(prefix) ? line : `${prefix}${line}`))
          .join('\n')
        replace(`${value.slice(0, lineStart)}${nextBlock}${value.slice(lineEnd)}`, lineStart + prefix.length, lineEnd + prefix.length * block.split('\n').length)
      }

      const pickDirectory = async () => {
        setPickerHint('')
        setNotice(null)
        try {
          const ui = hostCtx && typeof hostCtx.get === 'function' ? hostCtx.get('uiWorkspace') : null
          const picked = ui && typeof ui.pickDirectory === 'function' ? await ui.pickDirectory() : null
          let pickedPath = ''
          if (typeof picked === 'string') pickedPath = picked
          else if (picked && typeof picked === 'object' && typeof picked.path === 'string') pickedPath = picked.path
          pickedPath = pickedPath.trim()
          if (pickedPath) {
            editedRef.current = true
            setDraft(pickedPath)
            setNotice({ kind: 'ok', where: 'page', text: '已选择目录，点「保存并重建索引」生效。' })
          } else {
            setPickerHint('当前环境弹不出目录选择框，请手动粘贴知识库路径（NAS 路径形如 \\\\NAS\\共享\\知识库）。')
          }
        } catch (cause) {
          setPickerHint(`目录选择不可用（${msg(cause)}）。网络路径通常无法在浏览器中选择，请手动粘贴路径。`)
        }
      }

      const savePath = async () => {
        if (busy) return
        const value = String(draft || '').trim()
        if (!value) {
          setNotice({ kind: 'err', where: 'path', text: '请先填写知识库路径，再保存。' })
          return
        }
        setBusy('save')
        setNotice(null)
        try {
          const result = await postJson('/company-kb/settings', { path: value })
          const next = result && result.status && typeof result.status === 'object' ? result.status : null
          if (next) {
            editedRef.current = false
            setStatus(next)
            setDraft(pathOf(next) || value)
          }
          openToken.current += 1
          setSelected('')
          setFileText('')
          setFileMeta(null)
          setDirty(false)
          setDocError('')
          setLoadError('')
          const building = Boolean(next && next.index && next.index.building)
          setNotice({ kind: 'ok', where: 'path', text: building ? '保存成功，正在重建索引…' : '保存成功。' })
        } catch (cause) {
          setNotice({ kind: 'err', where: 'path', text: `保存失败：${msg(cause)}` })
        } finally {
          setBusy('')
        }
      }

      const reindex = async () => {
        if (busy) return
        setBusy('reindex')
        setNotice(null)
        try {
          const result = await postJson('/company-kb/reindex')
          const next = result && result.status && typeof result.status === 'object' ? result.status : null
          if (next) setStatus(next)
          setLoadError('')
          const building = Boolean(next && next.index && next.index.building)
          setNotice({ kind: 'ok', where: 'page', text: building ? '已开始重新索引，正在扫描 NAS…' : '重新索引完成。' })
        } catch (cause) {
          setNotice({ kind: 'err', where: 'page', text: `重新索引失败：${msg(cause)}` })
        } finally {
          setBusy('')
        }
      }

      const retry = () => {
        setLoadError('')
        refresh()
      }

      const manualRefresh = async () => {
        if (refreshing) return
        setRefreshing(true)
        try {
          await refresh()
        } finally {
          setRefreshing(false)
        }
      }

      const renderNotice = (item, wrapClass) =>
        item ? h('div', { className: wrapClass }, h(Alert, { tone: item.kind === 'ok' ? 'success' : 'danger' }, item.text)) : null

      const frame = (topbarEl, ...pageChildren) =>
        h(
          'div',
          { className: `cw-root${embedded ? ' cw-root--embedded' : ''}` },
          h('style', null, CSS),
          topbarEl || null,
          h(
            'div',
            { className: embedded ? 'cw-embedded' : 'cw-scroll' },
            h('div', { className: 'cw-page' }, ...pageChildren),
          ),
          confirmState
            ? h(ConfirmDialog, {
                state: confirmState,
                onCancel: () => settleConfirm(false),
                onConfirm: () => settleConfirm(true),
              })
            : null,
        )

      if (!status) {
        const idleTopbar = embedded ? null : h(TopBar, null)
        const initialCard = loadError
          ? h(
              'div',
              { className: 'cw-card cw-state-card' },
              h(EmptyState, {
                icon: 'wifi-off',
                tone: 'warning',
                title: '企业知识库暂时不可用',
                desc: '插件服务可能尚未启动，或开发服务器还没重启；稍后可再点「重试」。',
                action: h(Button, { variant: 'primary', icon: 'refresh', onClick: retry }, '重试'),
              }),
              h('div', { className: 'cw-error-detail cw-mono' }, `读取状态失败：${loadError}`),
            )
          : h(LoadingSkeleton)
        return frame(idleTopbar, initialCard)
      }

      try {
        const plugin = status.plugin && typeof status.plugin === 'object' ? status.plugin : {}
        const root = status.root && typeof status.root === 'object' ? status.root : {}
        const index = status.index && typeof status.index === 'object' ? status.index : {}
        const docs = Array.isArray(status.docs) ? status.docs : []
        const indexErrors = Array.isArray(index.errors) ? index.errors : []

        const configured = Boolean(root.configured)
        const exists = Boolean(root.exists)
        const building = Boolean(index.building)
        const docsCount = toNum(index.docs) || docs.length

        let pill
        if (!configured) pill = { tone: 'neutral', text: '未配置' }
        else if (!exists) pill = { tone: 'warning', text: '路径不可用' }
        else if (building) pill = { tone: 'brand', text: '索引中' }
        else if (docsCount > 0) pill = { tone: 'success', text: '已连接' }
        else pill = { tone: 'neutral', text: '暂无文档' }

        const rootLine = !configured
          ? '尚未配置知识库路径。'
          : exists
            ? `路径可用${root.error ? `（提示：${root.error}）` : ''}`
            : `路径不可用${root.error ? `：${root.error}` : '，请检查文件夹是否存在或网络是否可达'}`
        const checkedLine = root.checkedAt ? ` · 最近检查 ${fmtTime(root.checkedAt)}` : ''

        // 行内反馈按触发点就近展示：页面（保存路径 / 重新索引）、路径卡、工作区（目录操作）、编辑器（保存文档）。
        const pageNotice = notice && (notice.where === 'page' || (notice.where === 'path' && !pathOpen)) ? notice : null
        const pathNotice = notice && notice.where === 'path' && pathOpen ? notice : null
        const workNotice = notice && notice.where === 'work' ? notice : null
        const editorNotice = notice && notice.where === 'editor' ? notice : null

        const selectedMeta = docs.find((doc) => doc && doc.relPath === selected)
        const selectedTitle = selected ? String((selectedMeta && selectedMeta.title) || stripMd(String(selected).split('/').pop())) : ''
        const lines = fileText ? fileText.split('\n').length : 0

        const actionButtons = [
          h(Button, {
            key: 'refresh',
            variant: 'ghost',
            iconOnly: true,
            icon: 'refresh',
            loading: refreshing,
            disabled: refreshing,
            title: '刷新状态',
            ariaLabel: '刷新状态',
            onClick: manualRefresh,
          }),
          h(
            Button,
            {
              key: 'path',
              variant: 'secondary',
              icon: 'folder',
              ariaExpanded: pathOpen,
              ariaControls: pathOpen ? 'cw-path-card' : undefined,
              disabled: Boolean(busy),
              onClick: () => setPathOpen((value) => !value),
            },
            pathOpen ? '收起路径' : '知识库路径',
          ),
          h(
            Button,
            {
              key: 'reindex',
              variant: 'primary',
              icon: 'refresh',
              loading: busy === 'reindex',
              disabled: Boolean(busy),
              onClick: reindex,
            },
            busy === 'reindex' ? '索引中…' : '重新索引',
          ),
        ]

        const topbar = embedded ? null : h(TopBar, null, h('div', { className: 'cw-topbar-actions' }, actionButtons))

        const hero = h(
          'section',
          { className: 'cw-hero' },
          h(
            'div',
            { className: 'cw-hero-main' },
            h('h1', { className: 'cw-h1' }, '企业知识库'),
            h('p', { className: 'cw-sub' }, '按目录树浏览、编辑本地 / NAS 上的公司 Markdown 知识库；保存后自动重索引本篇，AI 可立即检索。'),
          ),
          h(
            'div',
            { className: 'cw-hero-side' },
            h('div', { className: 'cw-hero-pills' }, h(Pill, { tone: pill.tone, dot: true }, pill.text)),
            h(
              'span',
              { className: 'cw-generated' },
              h(Icon, { name: 'file-text', size: 16 }),
              h('span', null, `文档 ${docsCount} 篇`),
              h('span', { className: 'cw-meta-dot', 'aria-hidden': true }),
              h(Icon, { name: 'clock', size: 16 }),
              h('span', null, `最近索引 ${fmtTime(index.lastIndexAt)}`),
            ),
            embedded ? h('div', { className: 'cw-hero-actions' }, actionButtons) : null,
          ),
        )

        const pathCard = h(
          'section',
          { className: 'cw-card cw-card--path', id: 'cw-path-card', 'aria-label': '知识库位置' },
          h(
            'div',
            { className: 'cw-card-head' },
            h('div', { className: 'cw-tile' }, h(Icon, { name: 'folder', size: 20 })),
            h(
              'div',
              { className: 'cw-card-heading' },
              h('h2', { className: 'cw-card-title' }, '知识库位置'),
              h('p', { className: 'cw-card-desc' }, '填写公司 Markdown 知识库所在的本地或 NAS 文件夹。目录（含子目录）里的每个 .md 文件就是一篇文档，左侧按目录树展示。'),
            ),
          ),
          h(
            'div',
            { className: 'cw-path-field' },
            h('input', {
              className: 'cw-input cw-path-input',
              value: draft,
              placeholder: '\\\\NAS\\共享\\知识库 或 Z:\\知识库',
              'aria-label': '知识库路径',
              spellCheck: false,
              autoComplete: 'off',
              onChange: (event) => {
                editedRef.current = true
                setDraft(event.target.value)
              },
              onKeyDown: (event) => {
                if (event.key === 'Enter') savePath()
              },
            }),
            h(Button, { variant: 'secondary', icon: 'folder', disabled: Boolean(busy), onClick: pickDirectory }, '浏览…'),
          ),
          h(
            'div',
            { className: 'cw-path-actions' },
            h(
              Button,
              { variant: 'primary', icon: 'save', loading: busy === 'save', disabled: Boolean(busy), onClick: savePath },
              busy === 'save' ? '保存中…' : '保存并重建索引',
            ),
          ),
          pickerHint ? h('div', { className: 'cw-path-alert' }, h(Alert, { tone: 'warning' }, pickerHint)) : null,
          pathNotice ? renderNotice(pathNotice, 'cw-notice-row cw-path-notice') : null,
          h(
            'div',
            { className: `cw-path-note${!configured ? '' : exists ? ' is-ok' : ' is-warn'}` },
            h(Icon, { name: !configured ? 'info' : exists ? 'check-circle' : 'alert-triangle', size: 16 }),
            h('span', null, `${rootLine}${checkedLine}`),
          ),
          building
            ? h('div', { className: 'cw-scan-line', role: 'status' }, h('span', { className: 'cw-spinner', 'aria-hidden': true }), '正在扫描 NAS…')
            : null,
        )

        const scanMsMissing = index.lastScanMs === undefined || index.lastScanMs === null
        const indexCard = h(
          'section',
          { className: 'cw-card cw-card--index', 'aria-label': '索引状态' },
          h(
            'div',
            { className: 'cw-card-head' },
            h('div', { className: 'cw-tile' }, h(Icon, { name: 'bar-chart', size: 20 })),
            h(
              'div',
              { className: 'cw-card-heading' },
              h('h2', { className: 'cw-card-title' }, '索引状态'),
              h('p', { className: 'cw-card-desc' }, '索引在本机生成；保存文档、调整目录或点击「重新索引」后，这里的统计会刷新。'),
            ),
          ),
          h(
            'div',
            { className: 'cw-stats' },
            h(Stat, { label: '文档', value: docsCount, unit: '篇' }),
            h(Stat, { label: '切块', value: toNum(index.chunks), unit: '块' }),
            h(Stat, { label: '字符数', value: toNum(index.chars) }),
            h(Stat, { label: '扫描耗时', value: scanMsMissing ? '—' : toNum(index.lastScanMs), unit: scanMsMissing ? '' : 'ms' }),
            h(Stat, { label: '最近索引', value: fmtTime(index.lastIndexAt), small: true }),
            h(Stat, { label: '跳过文件', value: toNum(index.skipped), unit: '个' }),
            h(Stat, { label: '错误', value: indexErrors.length, unit: '条', danger: indexErrors.length > 0 }),
          ),
          indexErrors.length
            ? h(
                'div',
                { className: 'cw-index-errors' },
                h(
                  'div',
                  { className: 'cw-index-errors-head' },
                  h(Icon, { name: 'alert-circle', size: 16 }),
                  h('span', null, `索引错误（共 ${indexErrors.length} 条，最多显示 5 条）`),
                ),
                h(
                  'ul',
                  { className: 'cw-index-error-list' },
                  indexErrors.slice(0, 5).map((item, itemIndex) =>
                    h(
                      'li',
                      { key: `error-${itemIndex}`, className: 'cw-index-error' },
                      h('div', { className: 'cw-index-error-path' }, String((item && (item.path || item.relPath)) || '（未知文件）')),
                      h('div', { className: 'cw-index-error-msg' }, String((item && (item.message || item.error)) || '未知错误')),
                    ),
                  ),
                ),
                indexErrors.length > 5 ? h('div', { className: 'cw-index-errors-foot' }, `另有 ${indexErrors.length - 5} 条错误未显示。`) : null,
              )
            : null,
        )

        const openNodeMenu = (event, target) => {
          if (!event || typeof event.preventDefault !== 'function' || embedded) return
          event.preventDefault()
          if (typeof event.stopPropagation === 'function') event.stopPropagation()
          const viewportWidth = typeof window !== 'undefined' ? window.innerWidth || 1200 : 1200
          const viewportHeight = typeof window !== 'undefined' ? window.innerHeight || 800 : 800
          const width = 196
          const height = target.kind === 'file' ? 122 : 166
          const x = Math.max(8, Math.min(Number(event.clientX) || 0, viewportWidth - width - 8))
          const y = Math.max(8, Math.min(Number(event.clientY) || 0, viewportHeight - height - 8))
          setSelection(target)
          setMenu({ x, y, target })
        }

        const menuItem = (label, onPress, danger, icon) =>
          h(
            'button',
            {
              key: label,
              type: 'button',
              role: 'menuitem',
              className: `cw-menu-item${danger ? ' is-danger' : ''}`,
              onClick: () => {
                setMenu(null)
                onPress()
              },
            },
            icon ? h(Icon, { name: icon, size: 16 }) : null,
            h('span', null, label),
          )

        const contextMenuEl = menu
          ? h(
              'div',
              {
                className: 'cw-menu',
                role: 'menu',
                'aria-label': '目录操作',
                style: { left: menu.x, top: menu.y },
                onMouseDown: (event) => {
                  if (event && typeof event.stopPropagation === 'function') event.stopPropagation()
                },
              },
              menu.target.kind === 'file'
                ? [
                    menuItem('打开', () => openDoc(menu.target.relPath), false, 'file-text'),
                    menuItem('重命名', () => startFsAction('rename', menu.target), false, 'pencil'),
                    menuItem('删除', () => startFsAction('delete', menu.target), true, 'trash'),
                  ]
                : [
                    menuItem('新建文档', () => startFsAction('newdoc', menu.target), false, 'file-plus'),
                    menuItem('新建文件夹', () => startFsAction('newdir', menu.target), false, 'folder-plus'),
                    menu.target.relPath ? menuItem('重命名', () => startFsAction('rename', menu.target), false, 'pencil') : null,
                    menu.target.relPath ? menuItem('删除', () => startFsAction('delete', menu.target), true, 'trash') : null,
                  ],
            )
          : null

        const fsLabelIcon =
          fsAction && fsAction.kind === 'newdoc'
            ? 'file-plus'
            : fsAction && fsAction.kind === 'newdir'
              ? 'folder-plus'
              : fsAction && fsAction.kind === 'rename'
                ? 'pencil'
                : 'trash'
        const fsLabelText = fsAction
          ? fsAction.kind === 'newdoc'
            ? `在「${fsAction.dir || '知识库根目录'}」新建文档`
            : fsAction.kind === 'newdir'
              ? `在「${fsAction.dir || '知识库根目录'}」新建文件夹`
              : fsAction.kind === 'rename'
                ? `重命名「${baseName(fsAction.path)}」为`
                : `删除「${fsAction.path}」${fsAction.recursive ? '（含子目录）' : ''}`
          : ''
        const fsForm =
          !embedded && (fsAction || fsError)
            ? h(
                'div',
                { className: 'cw-fsform', role: fsAction && fsAction.kind === 'delete' ? 'alertdialog' : 'group', 'aria-label': '目录操作' },
                fsAction
                  ? h(
                      'div',
                      { className: 'cw-fsform-label' },
                      h(Icon, { name: fsLabelIcon, size: 16 }),
                      h('span', null, fsLabelText),
                    )
                  : null,
                fsAction && fsAction.kind === 'delete'
                  ? h(
                      'div',
                      { className: 'cw-fsform-actions' },
                      h(
                        Button,
                        { variant: 'danger', size: 'sm', icon: 'trash', loading: fsBusy, disabled: fsBusy, onClick: submitFsAction },
                        fsBusy ? '删除中…' : fsAction.recursive ? '确认递归删除' : '确认删除',
                      ),
                      h(Button, { variant: 'ghost', size: 'sm', icon: 'x', disabled: fsBusy, onClick: cancelFsAction }, '取消'),
                    )
                  : fsAction
                    ? h(
                        'div',
                        { className: 'cw-fsform-row' },
                        h('input', {
                          className: 'cw-input cw-fsform-input',
                          value: fsAction.value,
                          autoFocus: true,
                          spellCheck: false,
                          'aria-label': fsAction.kind === 'rename' ? '新名称' : '名称',
                          placeholder: fsAction.kind === 'rename' ? '新名称' : '名称（文档可省略 .md）',
                          onChange: (event) => setFsAction({ ...fsAction, value: event.target.value }),
                          onKeyDown: (event) => {
                            if (event.key === 'Enter') submitFsAction()
                            if (event.key === 'Escape') cancelFsAction()
                          },
                        }),
                        h(
                          Button,
                          { variant: 'primary', size: 'sm', icon: 'check', loading: fsBusy, disabled: fsBusy, onClick: submitFsAction },
                          fsBusy ? '处理中…' : '确定',
                        ),
                        h(Button, { variant: 'ghost', size: 'sm', icon: 'x', disabled: fsBusy, onClick: cancelFsAction }, '取消'),
                      )
                    : null,
                fsError
                  ? h('div', { className: 'cw-fsform-error', role: 'alert' }, h(Icon, { name: 'alert-circle', size: 16 }), h('span', null, fsError))
                  : null,
              )
            : null

        const emptyAction = embedded
          ? { label: busy === 'reindex' ? '索引中…' : '重新索引', icon: 'refresh', onClick: reindex }
          : { label: '新建文档', icon: 'file-plus', onClick: () => startFsAction('newdoc', { kind: 'dir', relPath: '' }) }

        const tree = h(DocTree, {
          docs,
          selected,
          selection,
          dirty,
          readOnly: embedded,
          onSelect: openDoc,
          onSelectDir: (relPath) => {
            setFsError('')
            setSelection({ kind: 'dir', relPath })
          },
          onNodeMenu: openNodeMenu,
          form: fsForm,
          emptyAction,
        })

        const modeButton = (key, label) =>
          h(
            'button',
            {
              type: 'button',
              role: 'tab',
              id: `cw-mode-${key}`,
              'aria-selected': viewMode === key,
              'aria-controls': 'cw-editor-panel',
              tabIndex: viewMode === key ? 0 : -1,
              className: `cw-seg-btn${viewMode === key ? ' is-active' : ''}`,
              onClick: () => handleMode(key),
              onKeyDown: onModeKeyDown,
            },
            label,
          )

        const handleMode = (key) => {
          if (key === viewMode) return
          // 离开富文本前先落盘，避免两种编辑状态互相覆盖
          if (viewMode === 'rich' && key !== 'rich') commitRichToText()
          setViewMode(key)
        }

        const onModeKeyDown = (event) => {
          if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
          event.preventDefault()
          const next = viewMode === 'rich' ? 'source' : 'rich'
          handleMode(next)
          const el = typeof document !== 'undefined' && typeof document.getElementById === 'function' ? document.getElementById(`cw-mode-${next}`) : null
          if (el && typeof el.focus === 'function') el.focus()
        }

        const modeSeg = h(
          'div',
          { className: 'cw-seg', role: 'tablist', 'aria-label': '编辑模式' },
          h('span', { className: 'cw-seg-thumb', 'aria-hidden': true, style: { transform: `translateX(${viewMode === 'rich' ? 0 : 62}px)` } }),
          modeButton('rich', '富文本'),
          modeButton('source', '源码'),
        )

        const formatDefs = [
          { kind: 'bold', label: 'B', title: '加粗（**文字**）', cls: ' is-bold' },
          { kind: 'italic', label: 'I', title: '斜体（*文字*）', cls: ' is-italic' },
          { sep: true },
          { kind: 'heading', label: 'H2', title: '把当前行变成二级标题' },
          { kind: 'list', label: '列表', title: '把当前行变成无序列表' },
          { kind: 'quote', label: '引用', title: '把当前行变成引用' },
          { kind: 'code', label: '代码', title: '行内代码或代码块' },
          { kind: 'link', label: '链接', title: '插入 [文字](https://)' },
        ]
        const showFormatBar = Boolean(selected) && viewMode !== 'rich'
        const formatBar = showFormatBar
          ? h(
              'div',
              { className: 'cw-formatbar', role: 'toolbar', 'aria-label': 'Markdown 格式' },
              formatDefs.map((def, index) =>
                def.sep
                  ? h('span', { key: `sep-${index}`, className: 'cw-format-sep', 'aria-hidden': true })
                  : h(
                      'button',
                      {
                        key: def.kind,
                        type: 'button',
                        className: `cw-format-btn${def.cls || ''}`,
                        title: def.title,
                        'aria-label': def.title,
                        onClick: () => applyFormat(def.kind),
                      },
                      def.label,
                    ),
              ),
            )
          : null

        const editorBar = selected
          ? h(
              'div',
              { className: 'cw-editor-bar' },
              h(
                'div',
                { className: 'cw-editor-heading' },
                h(
                  'div',
                  { className: 'cw-editor-title-row' },
                  h('span', { className: 'cw-tile cw-tile--sm' }, h(Icon, { name: 'file-text', size: 16 })),
                  h('h2', { className: 'cw-editor-title', title: selectedTitle }, selectedTitle),
                  dirty ? h(Pill, { tone: 'warning', dot: true }, '未保存') : null,
                ),
                h(
                  'div',
                  { className: 'cw-editor-meta' },
                  h('code', { className: 'cw-editor-path', title: selected }, selected),
                  fileMeta
                    ? h('span', { className: 'cw-editor-time' }, h(Icon, { name: 'clock', size: 16 }), `修改于 ${fmtTime(fileMeta.mtime)}`)
                    : null,
                ),
              ),
              h(
                'div',
                { className: 'cw-editor-actions' },
                h(
                  Button,
                  { variant: 'primary', size: 'sm', icon: 'save', loading: saving, disabled: !dirty || saving, title: '保存（Ctrl+S）', onClick: saveDoc },
                  saving ? '保存中…' : '保存',
                ),
                h(
                  Button,
                  { variant: 'ghost', size: 'sm', icon: 'rotate-ccw', disabled: saving || docLoading, title: '放弃未保存的修改，重新从磁盘读取', onClick: reloadDoc },
                  '还原',
                ),
                modeSeg,
              ),
            )
          : h(
              'div',
              { className: 'cw-editor-bar' },
              h(
                'div',
                { className: 'cw-editor-idle' },
                h('span', { className: 'cw-tile cw-tile--sm cw-tile--neutral' }, h(Icon, { name: 'file-text', size: 16 })),
                h('span', { className: 'cw-editor-idle-title' }, '文档编辑'),
                h(Pill, { tone: 'neutral' }, '未选择文档'),
              ),
            )

        let bodyContent
        if (docLoading) {
          bodyContent = h(
            'div',
            { className: 'cw-editor-state' },
            h('div', { className: 'cw-loading-block', role: 'status' }, h('span', { className: 'cw-spinner', 'aria-hidden': true }), '正在读取…'),
          )
        } else if (!selected) {
          bodyContent = h(
            'div',
            { className: 'cw-editor-state' },
            h(EmptyState, {
              icon: 'book-open',
              title: '从左侧目录选一篇文档',
              desc: '默认富文本（所见即所得）编辑，可切「源码」改全文。保存（Ctrl+S）后自动重索引这一篇。',
            }),
          )
        } else if (viewMode === 'rich') {
          bodyContent = h(
            'div',
            { className: 'cw-rich-wrap' },
            h(
              'div',
              { className: 'cw-fm' },
              h(
                'button',
                {
                  type: 'button',
                  className: `cw-fm-btn${fmOpen ? ' is-open' : ''}`,
                  'aria-expanded': fmOpen,
                  'aria-controls': 'cw-fm-editor',
                  title: '展开 / 收起 front matter（文档属性）',
                  onClick: () => setFmOpen((value) => !value),
                },
                h(Icon, { name: 'chevron-right', size: 16 }),
                h('span', null, '文档属性'),
              ),
              h(
                'span',
                { className: 'cw-fm-preview', title: fmText.trim() ? fmText.replace(/\n/g, ' · ') : undefined },
                fmText.trim() ? fmText.replace(/\n/g, ' · ').slice(0, 70) : '未检测到 front matter（展开可添加）',
              ),
            ),
            fmOpen
              ? h('textarea', {
                  id: 'cw-fm-editor',
                  className: 'cw-fm-editor',
                  value: fmText,
                  spellCheck: false,
                  'aria-label': '文档属性（YAML front matter）',
                  placeholder: 'title: 文档标题\nsummary: 一句话摘要\ncategory: 分类\ntags: 标签1,标签2',
                  onChange: (event) => {
                    setFmText(event.target.value)
                    setDirty(true)
                  },
                })
              : null,
            h('div', { ref: richHostRef, className: 'cw-rich-host' }),
            richLoading
              ? h('div', { className: 'cw-rich-status', role: 'status' }, h('span', { className: 'cw-spinner', 'aria-hidden': true }), '正在加载富文本编辑器…')
              : null,
            richError
              ? h(
                  'div',
                  { className: 'cw-editor-alert' },
                  h(
                    Alert,
                    { tone: 'danger', icon: 'alert-circle' },
                    h('div', null, `富文本编辑器不可用：${richError}`),
                    h(
                      'div',
                      { className: 'cw-alert-action' },
                      h(Button, { variant: 'secondary', size: 'sm', icon: 'code', onClick: () => setViewMode('source') }, '改用源码模式'),
                    ),
                  ),
                )
              : null,
          )
        } else {
          bodyContent = h(
            'div',
            { className: 'cw-source' },
            h('textarea', {
              key: 'source',
              ref: textareaRef,
              className: 'cw-code',
              value: fileText,
              spellCheck: false,
              wrap: 'off',
              'aria-label': selectedTitle ? `源码：${selectedTitle}` : 'Markdown 源码',
              onChange: (event) => {
                setFileText(event.target.value)
                setDirty(true)
              },
              onKeyDown: (event) => {
                const key = String(event.key).toLowerCase()
                if ((event.ctrlKey || event.metaKey) && key === 's') {
                  event.preventDefault()
                  saveDoc()
                  return
                }
                if ((event.ctrlKey || event.metaKey) && (key === 'b' || key === 'i')) {
                  event.preventDefault()
                  applyFormat(key === 'b' ? 'bold' : 'italic')
                }
              },
            }),
          )
        }

        const editorPanel = h(
          'div',
          {
            id: 'cw-editor-panel',
            role: 'tabpanel',
            'aria-labelledby': selected ? `cw-mode-${viewMode}` : undefined,
            className: 'cw-editor-panel',
          },
          bodyContent,
        )

        const footText = !selected
          ? '未选择文档'
          : viewMode === 'rich'
            ? `${lines} 行 · ${fileText.length} 字符 · 富文本（所见即所得）· Ctrl+S 保存`
            : `${lines} 行 · ${fileText.length} 字符 · 源码模式 · Ctrl+S 保存`

        const docErrorEl = docError
          ? h('div', { className: 'cw-editor-alert' }, h(Alert, { tone: 'danger' }, docError))
          : null
        const editorNoticeEl = editorNotice ? renderNotice(editorNotice, 'cw-editor-alert') : null

        const editor = h(
          'section',
          { className: 'cw-editor', 'aria-label': '文档编辑' },
          editorBar,
          formatBar,
          docErrorEl,
          editorNoticeEl,
          editorPanel,
          h('div', { className: 'cw-editor-foot' }, footText),
        )

        const browser = h('div', { className: 'cw-browser' }, tree, editor)

        const authorCard = h(
          'section',
          { className: 'cw-card cw-card--author', 'aria-label': '作者信息' },
          h(
            'div',
            { className: 'cw-card-head' },
            h('div', { className: 'cw-tile cw-tile--sm' }, h(Icon, { name: 'book-open', size: 16 })),
            h('div', { className: 'cw-card-heading' }, h('h2', { className: 'cw-card-title' }, '作者信息')),
          ),
          h(
            'div',
            { className: 'cw-info-rows' },
            h(
              'div',
              { className: 'cw-info-row' },
              h('div', { className: 'cw-info-label' }, '作者'),
              h('div', { className: 'cw-info-value' }, h('strong', null, '思链科技（MindLink）')),
            ),
            h(
              'div',
              { className: 'cw-info-row' },
              h('div', { className: 'cw-info-label' }, '插件'),
              h(
                'div',
                { className: 'cw-info-value' },
                h('span', { className: 'cw-code-text' }, plugin.name || '@mindlink-ai/dsh-company-knowledge'),
                plugin.version ? ` · v${plugin.version}` : '',
              ),
            ),
            h(
              'div',
              { className: 'cw-info-row' },
              h('div', { className: 'cw-info-label' }, '能力'),
              h('div', { className: 'cw-info-value' }, '本地 / NAS Markdown 企业知识库索引与检索；面板内按目录树浏览、编辑并保存文档（保存后自动重索引本篇）'),
            ),
            h(
              'div',
              { className: 'cw-info-row' },
              h('div', { className: 'cw-info-label' }, '许可'),
              h('div', { className: 'cw-info-value' }, 'MIT · 不上传数据；写操作只作用于知识库目录内的 .md 文件，并做路径与 mtime 冲突校验'),
            ),
          ),
        )

        const refreshErrorEl = loadError
          ? h(
              'div',
              { className: 'cw-notice-row' },
              h(
                Alert,
                { tone: 'danger', icon: 'alert-circle' },
                h('div', null, `读取状态失败：${loadError}`),
                h('div', { className: 'cw-alert-action' }, h(Button, { variant: 'secondary', size: 'sm', icon: 'refresh', onClick: retry }, '重试')),
              ),
            )
          : null

        const errorLine = indexErrors.length
          ? h(
              'div',
              { className: 'cw-notice-row' },
              h(Alert, { tone: 'warning' }, `索引错误 ${indexErrors.length} 条：${String((indexErrors[0] && (indexErrors[0].message || indexErrors[0].error)) || '')}`),
            )
          : null

        return frame(
          topbar,
          hero,
          renderNotice(pageNotice, 'cw-notice-row'),
          refreshErrorEl,
          pathOpen ? pathCard : null,
          embedded ? indexCard : null,
          renderNotice(workNotice, 'cw-notice-row'),
          errorLine,
          browser,
          // 右键菜单用 position:fixed 贴视口定位：放在带动画的 cw-browser 之外，避免被 transform 改写包含块后裁切。
          contextMenuEl,
          embedded ? authorCard : null,
        )
      } catch (cause) {
        return frame(
          embedded ? null : h(TopBar, null),
          h(
            'div',
            { className: 'cw-card cw-state-card' },
            h(Alert, { tone: 'danger', icon: 'alert-triangle' }, `企业知识库面板渲染失败：${msg(cause)}，请刷新页面重试。`),
          ),
        )
      }
    }

    /** 设置页里的分区：内边距由外壳提供 */
    function CompanyKbSection() {
      return h(CompanyKbView, { embedded: true })
    }

    /** 左侧菜单栏打开的独立主面板 */
    function CompanyKbPanel() {
      return h(CompanyKbView, { embedded: false })
    }

    return {
      inject: ['slots'],
      apply(ctx) {
        hostCtx = ctx
        // 设置里的「企业知识库」分区（改路径、看索引状态）
        ctx.slots.inject('settings.section', () =>
          ctx.slots.register(
            { name: 'settings.section', id: 'company-kb', order: 25, label: () => '企业知识库' },
            CompanyKbSection,
          ),
        )
        // 左侧菜单栏入口（图标）与对应的主面板；id 必须与 main 的 key 一致
        ctx.slots.inject('sidebar.panellist', () =>
          ctx.slots.register(
            { name: 'sidebar.panellist', id: 'company-kb', order: 6, label: () => '企业知识库' },
            CompanyKbIcon,
          ),
        )
        ctx.slots.inject('main', () =>
          ctx.slots.register({ name: 'main', key: 'company-kb' }, CompanyKbPanel),
        )
      },
    }
  },
})
