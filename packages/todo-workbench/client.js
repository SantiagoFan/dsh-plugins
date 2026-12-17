/**
 * Client half of @mindlink-ai/dsh-todo-workbench.
 *
 * 左侧边栏注册「待办事项」入口（sidebar.panellist），主面板挂同名页面
 * （main，key 必须与侧边栏 id 一致）。面板只通过同源 /todo-workbench/* 路由
 * 与 Host 通信，不依赖任何 @deepseek-ai Client 包。
 *
 * 数据由 Host 持久化；面板每 8 秒静默同步一次，所以对话里让 Agent 记的待办
 * 会自动出现在列表里。
 *
 * 视觉：按《Design System: 思链科技 MindLink v2.0》落地。
 *   - 根作用域 .todo-wb-root，样式只作用于本面板
 *   - 单一品牌色 #3662EC；页面 #F7F9FD / 卡片 #FFFFFF / 品牌区 #F5F8FF
 *   - 圆角 4/8/12/999；微蓝阴影；内联 SVG 图标（2px 描边）
 *   - 200ms ease-out 默认节奏；120ms 交互；320ms 模态；尊重 prefers-reduced-motion
 *   - 不保留 native select / date input：使用自绘下拉与日期选择面板
 *   - 不使用左侧装饰色条、emoji 功能图标、9/10/11px 桌面字号
 */
window.__ModuleLoader__.load({
  id: '@mindlink-ai/dsh-todo-workbench',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useCallback, useEffect, useMemo, useRef, useState } = React

    const PRIORITIES = [
      { key: 'high', label: '高', tone: 'danger' },
      { key: 'medium', label: '中', tone: 'warning' },
      { key: 'low', label: '低', tone: 'neutral' },
    ]
    const PRIORITY_LABEL = { high: '高', medium: '中', low: '低' }
    const PRIORITY_TONE = { high: 'danger', medium: 'warning', low: 'neutral' }
    const TABS = [
      { key: 'all', label: '未完成', hint: '只看未完成的待办' },
      { key: 'today', label: '今天', hint: '含逾期任务' },
      { key: 'week', label: '本周', hint: '含逾期和今天到期的任务' },
      { key: 'calendar', label: '日历', hint: '按月查看每天到期的待办' },
      { key: 'done', label: '已完成', hint: '已完成的任务' },
    ]
    const GROUP_LABEL = { overdue: '逾期', today: '今天', week: '本周', later: '以后', none: '无截止日期', done: '已完成' }
    const WEEKDAYS = ['一', '二', '三', '四', '五', '六', '日']

    // ---------------------------------------------------------------- 设计 Token
    // MindLink v2.0：作用域限定在 .todo-wb-root，不污染宿主 DSH 页面。
    const CSS = `
.todo-wb-root {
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
  --du-font-mono: "Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", "SF Mono", ui-monospace, Menlo, monospace;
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
.todo-wb-root *, .todo-wb-root *::before, .todo-wb-root *::after { box-sizing: border-box; }
.todo-wb-root button { font-family: inherit; }
.todo-wb-root ::selection { background: #D5DFFA; color: #0F1B3C; }
.todo-wb-root ::-webkit-scrollbar { width: 10px; height: 10px; }
.todo-wb-root ::-webkit-scrollbar-track { background: transparent; }
.todo-wb-root ::-webkit-scrollbar-thumb { background: #D5DFFA; border: 2px solid transparent; background-clip: content-box; border-radius: 999px; }
.todo-wb-root ::-webkit-scrollbar-thumb:hover { background: #ADBDED; border: 2px solid transparent; background-clip: content-box; border-radius: 999px; }
.todo-wb-num { font-family: var(--du-font-mono); font-variant-numeric: tabular-nums; }
.todo-wb-sr-only { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0, 0, 0, 0); white-space: nowrap; border: 0; }

/* ---------- Top bar (64px) ---------- */
.todo-wb-topbar { flex: none; height: 64px; background: var(--du-card-bg); border-bottom: 1px solid var(--du-line); display: flex; align-items: center; padding: 0 32px; }
.todo-wb-topbar-inner { width: 100%; max-width: 1200px; margin: 0 auto; display: flex; align-items: center; gap: 12px; min-width: 0; }
.todo-wb-brandmark { width: 30px; height: 30px; border-radius: 8px; background: linear-gradient(135deg, #3662EC 0%, #4A74F0 100%); color: #fff; display: inline-flex; align-items: center; justify-content: center; flex: none; box-shadow: 0 2px 6px rgba(54,98,236,.24); }
.todo-wb-breadcrumb { display: inline-flex; align-items: center; gap: 6px; font-size: 13px; color: var(--du-text-3); min-width: 0; white-space: nowrap; }
.todo-wb-breadcrumb-root { color: var(--du-text-3); font-weight: 400; }
.todo-wb-breadcrumb-current { color: var(--du-text-2); font-weight: 500; }
.todo-wb-breadcrumb svg { color: var(--du-text-4); }
.todo-wb-topbar-spacer { flex: 1 1 auto; }
.todo-wb-daychip { display: inline-flex; align-items: center; gap: 5px; height: 28px; padding: 0 10px; border-radius: 999px; background: var(--du-brand-bg); color: var(--du-brand); font-size: 12px; font-weight: 500; line-height: 1; font-variant-numeric: tabular-nums; white-space: nowrap; }
.todo-wb-daychip svg { color: var(--du-brand); }

/* ---------- Scroll & page ---------- */
.todo-wb-scroll { flex: 1 1 auto; min-height: 0; overflow-y: auto; overflow-x: hidden; scrollbar-gutter: stable; }
.todo-wb-page { width: 100%; max-width: 1200px; margin: 0 auto; padding: 28px 32px 40px; }
.todo-wb-hero { animation: todo-wb-rise var(--du-dur-normal) var(--du-ease-out) both; }
.todo-wb-h1 { margin: 0; font-family: var(--du-font-zh); font-size: 32px; font-weight: 600; line-height: 1.25; letter-spacing: -.005em; color: var(--du-text-1); }
.todo-wb-sub { margin: 8px 0 0; max-width: 820px; font-size: 14px; line-height: 1.6; color: var(--du-text-2); }

/* ---------- KPI ---------- */
.todo-wb-kpis { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 16px; margin: 20px 0; }
.todo-wb-kpi { background: var(--du-card-bg); border: 1px solid var(--du-line-soft); border-radius: 12px; box-shadow: var(--du-sh); padding: 18px 20px; min-width: 0; animation: todo-wb-rise var(--du-dur-normal) var(--du-ease-out) both; }
.todo-wb-kpi:nth-child(2) { animation-delay: 40ms; }
.todo-wb-kpi:nth-child(3) { animation-delay: 80ms; }
.todo-wb-kpi:nth-child(4) { animation-delay: 120ms; }
.todo-wb-kpi-head { display: flex; align-items: center; gap: 10px; margin-bottom: 10px; }
.todo-wb-kpi-icon { width: 32px; height: 32px; border-radius: 8px; display: inline-flex; align-items: center; justify-content: center; flex: none; background: var(--du-brand-bg); color: var(--du-brand); }
.todo-wb-kpi-icon.is-success { background: var(--du-success-bg); color: var(--du-success); }
.todo-wb-kpi-icon.is-warning { background: var(--du-warning-bg); color: var(--du-warning); }
.todo-wb-kpi-icon.is-danger { background: var(--du-danger-bg); color: var(--du-danger); }
.todo-wb-kpi-icon.is-neutral { background: var(--du-page-bg); color: var(--du-text-3); }
.todo-wb-kpi-label { font-size: 12px; line-height: 1.5; color: var(--du-text-3); letter-spacing: .01em; }
.todo-wb-kpi-value { display: flex; align-items: baseline; gap: 4px; font-family: var(--du-font-mono); font-variant-numeric: tabular-nums; font-size: 28px; font-weight: 600; line-height: 1.15; letter-spacing: -.01em; color: var(--du-text-1); }
.todo-wb-kpi-value.is-danger { color: var(--du-danger); }
.todo-wb-kpi-sub { margin-top: 6px; font-size: 12px; line-height: 1.5; color: var(--du-text-3); }

/* ---------- Cards & headings ---------- */
.todo-wb-card { background: var(--du-card-bg); border: 1px solid var(--du-line-soft); border-radius: 12px; box-shadow: var(--du-sh); }
.todo-wb-section-title { margin: 0; font-family: var(--du-font-zh); font-size: 16px; font-weight: 600; line-height: 1.4; color: var(--du-text-1); }
.todo-wb-card-sub { margin-top: 2px; font-size: 12px; line-height: 1.6; color: var(--du-text-3); }
.todo-wb-tile { width: 34px; height: 34px; border-radius: 10px; display: inline-flex; align-items: center; justify-content: center; flex: none; background: var(--du-brand-bg); color: var(--du-brand); }

/* ---------- Tags ---------- */
.todo-wb-tag { display: inline-flex; align-items: center; gap: 4px; height: 22px; padding: 0 8px; border-radius: 4px; font-size: 12px; font-weight: 500; line-height: 1; white-space: nowrap; flex: none; }
.todo-wb-tag--brand { color: var(--du-brand); background: var(--du-brand-bg); }
.todo-wb-tag--success { color: var(--du-success); background: var(--du-success-bg); }
.todo-wb-tag--warning { color: var(--du-warning); background: var(--du-warning-bg); }
.todo-wb-tag--danger { color: var(--du-danger); background: var(--du-danger-bg); }
.todo-wb-tag--neutral { color: var(--du-text-3); background: var(--du-page-bg); }
.todo-wb-tag-dot { width: 6px; height: 6px; border-radius: 50%; background: currentColor; flex: none; }

/* ---------- Buttons ---------- */
.todo-wb-btn { display: inline-flex; align-items: center; justify-content: center; gap: 6px; height: 36px; padding: 0 16px; border-radius: 8px; border: 1px solid transparent; background: transparent; color: var(--du-text-2); font-size: 13px; font-weight: 500; line-height: 1; white-space: nowrap; cursor: pointer; user-select: none; transition: background-color var(--du-dur-fast) var(--du-ease-default), border-color var(--du-dur-fast) var(--du-ease-default), color var(--du-dur-fast) var(--du-ease-default), box-shadow var(--du-dur-fast) var(--du-ease-default), transform var(--du-dur-fast) var(--du-ease-default); }
.todo-wb-btn--sm { height: 32px; padding: 0 12px; font-size: 12px; }
.todo-wb-btn:focus-visible { outline: none; box-shadow: var(--du-sh-focus); }
.todo-wb-btn--primary { background: var(--du-brand); border-color: var(--du-brand); color: #fff; }
.todo-wb-btn--primary:hover:not(:disabled) { background: var(--du-brand-hover); border-color: var(--du-brand-hover); box-shadow: 0 6px 16px rgba(54,98,236,.28); transform: translateY(-1px); }
.todo-wb-btn--primary:active:not(:disabled) { background: var(--du-brand-press); border-color: var(--du-brand-press); box-shadow: none; transform: translateY(0); }
.todo-wb-btn--primary:disabled { background: var(--du-brand-disable); border-color: var(--du-brand-disable); color: #fff; opacity: .7; cursor: not-allowed; }
.todo-wb-btn--secondary { background: #fff; border-color: var(--du-brand); color: var(--du-brand); }
.todo-wb-btn--secondary:hover:not(:disabled) { background: var(--du-brand-bg); }
.todo-wb-btn--secondary:active:not(:disabled) { background: var(--du-brand-bg); transform: scale(.98); }
.todo-wb-btn--secondary:disabled { color: var(--du-brand-disable); border-color: var(--du-line); background: #fff; opacity: .7; cursor: not-allowed; }
.todo-wb-btn--ghost { background: transparent; border-color: transparent; color: var(--du-text-2); }
.todo-wb-btn--ghost:hover:not(:disabled) { background: var(--du-brand-tint); color: var(--du-brand); }
.todo-wb-btn--ghost:active:not(:disabled) { background: var(--du-brand-bg); transform: scale(.98); }
.todo-wb-btn--ghost:disabled { color: var(--du-text-4); opacity: .7; cursor: not-allowed; }
.todo-wb-btn--danger-ghost { background: #fff; border-color: var(--du-line-danger); color: var(--du-danger); }
.todo-wb-btn--danger-ghost:hover:not(:disabled) { background: var(--du-danger-bg); }
.todo-wb-btn--danger-ghost:active:not(:disabled) { background: var(--du-danger-bg); transform: scale(.98); }
.todo-wb-btn--danger-ghost:disabled { color: var(--du-text-4); border-color: var(--du-line); opacity: .7; cursor: not-allowed; }
.todo-wb-btn--danger { background: var(--du-danger); border-color: var(--du-danger); color: #fff; }
.todo-wb-btn--danger:hover:not(:disabled) { background: var(--du-danger-hover); border-color: var(--du-danger-hover); box-shadow: 0 6px 16px rgba(255,66,69,.28); transform: translateY(-1px); }
.todo-wb-btn--danger:active:not(:disabled) { background: var(--du-danger-press); border-color: var(--du-danger-press); box-shadow: none; transform: translateY(0); }
.todo-wb-btn--danger:disabled { opacity: .7; cursor: not-allowed; }
.todo-wb-btn--row-danger { background: transparent; border-color: transparent; color: var(--du-text-3); }
.todo-wb-btn--row-danger:hover:not(:disabled) { background: var(--du-danger-bg); color: var(--du-danger); }
.todo-wb-btn--row-danger:active:not(:disabled) { background: var(--du-danger-bg); transform: scale(.98); }
.todo-wb-btn--row-danger:disabled { color: var(--du-text-4); opacity: .7; cursor: not-allowed; }
.todo-wb-spinner { width: 14px; height: 14px; border: 2px solid currentColor; border-right-color: transparent; border-radius: 50%; display: inline-block; flex: none; animation: todo-wb-spin .8s linear infinite; }

/* ---------- Alerts ---------- */
.todo-wb-alert { display: flex; align-items: flex-start; gap: 9px; padding: 12px 14px; border-radius: 10px; font-size: 13px; line-height: 1.6; color: var(--du-text-1); word-break: break-word; }
.todo-wb-alert > svg { margin-top: 2px; }
.todo-wb-alert-body { flex: 1 1 auto; min-width: 0; }
.todo-wb-alert-action { flex: none; align-self: center; }
.todo-wb-alert--info { background: var(--du-brand-bg); }
.todo-wb-alert--info > svg { color: var(--du-brand); }
.todo-wb-alert--success { background: var(--du-success-bg); }
.todo-wb-alert--success > svg { color: var(--du-success); }
.todo-wb-alert--danger { background: var(--du-danger-bg); }
.todo-wb-alert--danger > svg { color: var(--du-danger); }
.todo-wb-alert--warning { background: var(--du-warning-bg); }
.todo-wb-alert--warning > svg { color: var(--du-warning); }
.todo-wb-notices { display: flex; flex-direction: column; gap: 8px; margin-top: 12px; }

/* ---------- Empty state ---------- */
.todo-wb-empty { display: flex; flex-direction: column; align-items: center; text-align: center; padding: 48px 24px; }
.todo-wb-empty-icon { width: 72px; height: 72px; border-radius: 16px; display: flex; align-items: center; justify-content: center; flex: none; background: var(--du-brand-bg); color: var(--du-brand); margin-bottom: 12px; }
.todo-wb-empty-icon.is-success { background: var(--du-success-bg); color: var(--du-success); }
.todo-wb-empty-icon.is-warning { background: var(--du-warning-bg); color: var(--du-warning); }
.todo-wb-empty-icon.is-danger { background: var(--du-danger-bg); color: var(--du-danger); }
.todo-wb-empty-icon.is-neutral { background: var(--du-page-bg); color: var(--du-text-3); }
.todo-wb-empty-title { font-size: 16px; font-weight: 600; line-height: 1.5; color: var(--du-text-1); }
.todo-wb-empty-desc { margin-top: 8px; max-width: 360px; font-size: 13px; line-height: 1.6; color: var(--du-text-3); }
.todo-wb-empty-action { margin-top: 20px; }
.todo-wb-empty-card { padding: 0; }
.todo-wb-state-card { max-width: 640px; margin: 24px auto 0; padding: 24px 24px 20px; }
.todo-wb-state-card .todo-wb-empty { padding: 20px 8px 8px; }
.todo-wb-error-detail { margin-top: 12px; padding: 10px 12px; border-radius: 8px; background: var(--du-page-bg); border: 1px solid var(--du-line-soft); font-size: 12px; line-height: 1.6; color: var(--du-text-3); word-break: break-all; text-align: left; }

/* ---------- Loading skeleton ---------- */
.todo-wb-skeleton { display: flex; flex-direction: column; gap: 16px; margin-top: 20px; }
.todo-wb-skel { border-radius: 8px; background: linear-gradient(90deg, #EEF2FA 0%, #F7F9FD 40%, #EEF2FA 80%); background-size: 800px 100%; animation: todo-wb-shimmer 1.4s linear infinite; }
.todo-wb-skel-kpis { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 16px; }
.todo-wb-skel-kpi { height: 124px; border-radius: 12px; }
.todo-wb-skel-card { height: 168px; border-radius: 12px; }
.todo-wb-skel-rows { height: 264px; border-radius: 12px; }

/* ---------- Inputs ---------- */
.todo-wb-input, .todo-wb-textarea { display: block; width: 100%; height: 36px; padding: 0 12px; border: 1px solid var(--du-line); border-radius: 8px; background: var(--du-card-bg); color: var(--du-text-1); font-family: inherit; font-size: 13px; line-height: 1.5; outline: none; transition: border-color var(--du-dur-fast) var(--du-ease-default), box-shadow var(--du-dur-fast) var(--du-ease-default); }
.todo-wb-input:hover, .todo-wb-textarea:hover { border-color: var(--du-text-4); }
.todo-wb-input:focus, .todo-wb-textarea:focus { border-color: var(--du-brand); box-shadow: var(--du-sh-focus); }
.todo-wb-input::placeholder, .todo-wb-textarea::placeholder { color: var(--du-text-4); opacity: 1; }
.todo-wb-textarea { height: auto; min-height: 66px; padding: 9px 12px; resize: vertical; line-height: 1.65; }
.todo-wb-search { position: relative; display: inline-flex; align-items: center; }
.todo-wb-search > svg { position: absolute; left: 10px; top: 50%; transform: translateY(-50%); color: var(--du-text-4); pointer-events: none; }
.todo-wb-search-input { width: 200px; padding-left: 32px; }

/* ---------- Select (custom) ---------- */
.todo-wb-select { position: relative; display: inline-flex; flex-direction: column; flex: none; min-width: 0; }
.todo-wb-select.is-open { z-index: 60; }
.todo-wb-select--category { width: 104px; }
.todo-wb-select--priority { width: 128px; }
.todo-wb-select--filter { width: 136px; }
.todo-wb-select--editcat { width: 112px; }
.todo-wb-select--editprio { width: 128px; }
.todo-wb-select-trigger, .todo-wb-date-trigger { display: flex; align-items: center; justify-content: space-between; gap: 6px; width: 100%; height: 36px; padding: 0 10px 0 12px; border: 1px solid var(--du-line); border-radius: 8px; background: var(--du-card-bg); color: var(--du-text-1); font-family: inherit; font-size: 13px; font-weight: 400; line-height: 1; text-align: left; cursor: pointer; transition: border-color var(--du-dur-fast) var(--du-ease-default), box-shadow var(--du-dur-fast) var(--du-ease-default); }
.todo-wb-select-trigger:hover, .todo-wb-date-trigger:hover { border-color: var(--du-text-4); }
.todo-wb-select-trigger:focus-visible, .todo-wb-date-trigger:focus-visible { outline: none; border-color: var(--du-brand); box-shadow: var(--du-sh-focus); }
.todo-wb-select.is-open .todo-wb-select-trigger, .todo-wb-date.is-open .todo-wb-date-trigger { border-color: var(--du-brand); box-shadow: var(--du-sh-focus); }
.todo-wb-select-value { flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.todo-wb-select-value.is-placeholder { color: var(--du-text-4); }
.todo-wb-select-chevron { flex: none; display: inline-flex; color: var(--du-text-3); transition: transform var(--du-dur-fast) var(--du-ease-default), color var(--du-dur-fast) var(--du-ease-default); }
.todo-wb-select.is-open .todo-wb-select-chevron { transform: rotate(180deg); color: var(--du-brand); }
.todo-wb-select-panel { position: absolute; top: calc(100% + 4px); left: 0; z-index: 100; min-width: 100%; width: max-content; max-width: 300px; max-height: 240px; overflow-y: auto; margin: 0; padding: 4px; background: var(--du-card-bg); border: 1px solid var(--du-line); border-radius: 8px; box-shadow: var(--du-sh-lg); animation: todo-wb-pop var(--du-dur-fast) var(--du-ease-default) both; }
.todo-wb-select--filter .todo-wb-select-panel { left: auto; right: 0; }
.todo-wb-option { display: flex; align-items: center; gap: 8px; height: 32px; padding: 0 8px; border-radius: 6px; font-size: 13px; line-height: 1; color: var(--du-text-1); cursor: pointer; white-space: nowrap; transition: background-color var(--du-dur-fast) var(--du-ease-default), color var(--du-dur-fast) var(--du-ease-default); }
.todo-wb-option:hover, .todo-wb-option.is-active { background: var(--du-brand-tint); }
.todo-wb-option.is-selected { background: var(--du-brand-bg); color: var(--du-brand); font-weight: 500; }
.todo-wb-option-dot { width: 6px; height: 6px; border-radius: 50%; flex: none; background: currentColor; }
.todo-wb-option-dot.is-danger { background: var(--du-danger); }
.todo-wb-option-dot.is-warning { background: var(--du-warning); }
.todo-wb-option-dot.is-neutral { background: var(--du-text-3); }
.todo-wb-option-label { flex: 1 1 auto; min-width: 0; }
.todo-wb-option-check { display: inline-flex; color: var(--du-brand); flex: none; }

/* ---------- Date picker (custom) ---------- */
.todo-wb-date { position: relative; display: inline-flex; flex-direction: column; flex: none; }
.todo-wb-date.is-open { z-index: 70; }
.todo-wb-date--add, .todo-wb-date--edit { width: 156px; }
.todo-wb-date-value { flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-family: var(--du-font-mono); font-variant-numeric: tabular-nums; font-size: 13px; }
.todo-wb-date-value.is-placeholder { font-family: inherit; color: var(--du-text-4); }
.todo-wb-date-icon { flex: none; display: inline-flex; color: var(--du-text-3); transition: color var(--du-dur-fast) var(--du-ease-default); }
.todo-wb-date.is-open .todo-wb-date-icon { color: var(--du-brand); }
.todo-wb-date-panel { position: fixed; z-index: 1500; min-width: 280px; max-width: 360px; padding: 12px; background: var(--du-card-bg); border: 1px solid var(--du-line); border-radius: 12px; box-shadow: var(--du-sh-lg); animation: todo-wb-pop var(--du-dur-fast) var(--du-ease-default) both; }
.todo-wb-date-head { display: flex; align-items: center; justify-content: space-between; gap: 6px; padding-bottom: 8px; border-bottom: 1px solid var(--du-line-soft); }
.todo-wb-date-title { font-size: 14px; font-weight: 600; line-height: 1.5; color: var(--du-text-1); font-variant-numeric: tabular-nums; }
.todo-wb-iconbtn { width: 28px; height: 28px; padding: 0; border: none; border-radius: 6px; background: transparent; color: var(--du-text-3); display: inline-flex; align-items: center; justify-content: center; cursor: pointer; transition: background-color var(--du-dur-fast) var(--du-ease-default), color var(--du-dur-fast) var(--du-ease-default), transform var(--du-dur-fast) var(--du-ease-default); }
.todo-wb-iconbtn:hover { background: var(--du-brand-tint); color: var(--du-brand); }
.todo-wb-iconbtn:active { background: var(--du-brand-bg); transform: scale(.96); }
.todo-wb-iconbtn:focus-visible { outline: none; box-shadow: var(--du-sh-focus); }
.todo-wb-date-weekdays { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); margin-top: 8px; }
.todo-wb-date-weekday { text-align: center; font-size: 12px; line-height: 24px; color: var(--du-text-4); }
.todo-wb-date-grid { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); row-gap: 2px; margin-top: 2px; }
.todo-wb-date-cell { width: 30px; height: 30px; margin: 0 auto; padding: 0; border: 1px solid transparent; border-radius: 50%; background: transparent; color: var(--du-text-1); font-family: var(--du-font-mono); font-variant-numeric: tabular-nums; font-size: 13px; line-height: 1; display: inline-flex; align-items: center; justify-content: center; cursor: pointer; transition: background-color var(--du-dur-fast) var(--du-ease-default), color var(--du-dur-fast) var(--du-ease-default), border-color var(--du-dur-fast) var(--du-ease-default); }
.todo-wb-date-cell:hover { background: var(--du-brand-bg); color: var(--du-brand); }
.todo-wb-date-cell.is-weekend { color: var(--du-text-3); }
.todo-wb-date-cell.is-out { color: var(--du-text-4); }
.todo-wb-date-cell.is-today { border-color: var(--du-brand); color: var(--du-brand); font-weight: 600; }
.todo-wb-date-cell.is-selected, .todo-wb-date-cell.is-selected:hover { background: var(--du-brand); border-color: var(--du-brand); color: #fff; font-weight: 500; }
.todo-wb-date-cell:focus-visible { outline: none; box-shadow: var(--du-sh-focus); }
.todo-wb-date-foot { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-top: 8px; padding-top: 8px; border-top: 1px solid var(--du-line-soft); }
.todo-wb-date-link { height: 28px; padding: 0 8px; border: none; border-radius: 6px; background: transparent; color: var(--du-text-3); font-family: inherit; font-size: 12px; font-weight: 500; line-height: 1; cursor: pointer; transition: background-color var(--du-dur-fast) var(--du-ease-default), color var(--du-dur-fast) var(--du-ease-default); }
.todo-wb-date-link:hover:not(:disabled) { background: var(--du-brand-tint); color: var(--du-brand); }
.todo-wb-date-link.is-primary { color: var(--du-brand); }
.todo-wb-date-link:focus-visible { outline: none; box-shadow: var(--du-sh-focus); }
.todo-wb-date-link:disabled { color: var(--du-text-4); cursor: not-allowed; opacity: .7; }

/* ---------- Add card ---------- */
.todo-wb-add { padding: 18px 20px 16px; }
.todo-wb-add-head { display: flex; align-items: center; gap: 10px; }
.todo-wb-add-heading { min-width: 0; }
.todo-wb-add-row { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin-top: 14px; }
.todo-wb-add-input { flex: 1 1 240px; width: auto; min-width: 190px; font-size: 14px; }
.todo-wb-add-extra { display: grid; grid-template-columns: minmax(0, 2fr) minmax(0, 1fr); gap: 8px; margin-top: 8px; }
.todo-wb-add-extra .todo-wb-textarea { min-height: 58px; }

/* ---------- Tabs ---------- */
.todo-wb-tabbar { position: sticky; top: 0; z-index: 30; display: flex; align-items: center; gap: 8px 16px; flex-wrap: wrap; margin: 20px 0 18px; background: var(--du-page-bg); border-bottom: 1px solid var(--du-line); }
.todo-wb-tabs { position: relative; display: flex; align-items: stretch; gap: 28px; min-width: 0; overflow-x: auto; scrollbar-width: none; }
.todo-wb-tabs::-webkit-scrollbar { display: none; }
.todo-wb-tab { position: relative; display: inline-flex; align-items: center; gap: 7px; height: 46px; padding: 0 1px; border: none; background: transparent; color: var(--du-text-3); font-size: 14px; font-weight: 400; line-height: 1; cursor: pointer; white-space: nowrap; transition: color var(--du-dur-fast) var(--du-ease-default); }
.todo-wb-tab:hover { color: var(--du-text-1); }
.todo-wb-tab.is-active { color: var(--du-brand); font-weight: 600; }
.todo-wb-tab:focus-visible { outline: none; box-shadow: var(--du-sh-focus); border-radius: 6px; }
.todo-wb-tab-badge { display: inline-flex; align-items: center; justify-content: center; min-width: 20px; height: 20px; padding: 0 6px; border-radius: 999px; background: var(--du-brand-bg); color: var(--du-brand); font-family: var(--du-font-mono); font-variant-numeric: tabular-nums; font-size: 12px; font-weight: 500; line-height: 1; transition: background-color var(--du-dur-fast) var(--du-ease-default), color var(--du-dur-fast) var(--du-ease-default); }
.todo-wb-tab.is-active .todo-wb-tab-badge { background: var(--du-brand); color: #fff; }
.todo-wb-tab-indicator { position: absolute; left: 0; bottom: -1px; height: 2px; border-radius: 2px 2px 0 0; background: var(--du-brand); transition: transform var(--du-dur-normal) var(--du-ease-default), width var(--du-dur-normal) var(--du-ease-default); pointer-events: none; }
.todo-wb-tab-tools { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin-left: auto; padding: 6px 0; }
.todo-wb-tab-hint { display: inline-flex; align-items: center; gap: 5px; font-size: 12px; line-height: 1.5; color: var(--du-text-3); white-space: nowrap; }
.todo-wb-tab-hint svg { color: var(--du-text-4); }
.todo-wb-panel-anim { animation: todo-wb-fade var(--du-dur-normal) var(--du-ease-out) both; }

/* ---------- Groups & rows ---------- */
.todo-wb-group { margin-bottom: 18px; animation: todo-wb-fade var(--du-dur-normal) var(--du-ease-out) both; }
.todo-wb-group-head { display: flex; align-items: center; gap: 8px; margin: 0 2px 8px; }
.todo-wb-group-title { font-size: 13px; font-weight: 600; line-height: 1.5; color: var(--du-text-2); }
.todo-wb-group-title.is-danger { color: var(--du-danger); }
.todo-wb-group-count { display: inline-flex; align-items: center; justify-content: center; min-width: 22px; padding: 0 7px; font-size: 12px; line-height: 1.5; color: var(--du-text-3); background: var(--du-page-bg); border: 1px solid var(--du-line-soft); border-radius: 999px; }
.todo-wb-group-line { flex: 1 1 auto; height: 1px; background: var(--du-line-soft); }
.todo-wb-group-hint { margin: 0 2px 8px; font-size: 12px; line-height: 1.6; color: var(--du-text-3); }
.todo-wb-list { overflow: visible; }
.todo-wb-flush-list { border: 1px solid var(--du-line-soft); border-radius: 12px; }
.todo-wb-list > * { border-top: 1px solid var(--du-line-soft); }
.todo-wb-list > :first-child { border-top: 0; border-radius: 12px 12px 0 0; }
.todo-wb-list > :last-child { border-radius: 0 0 12px 12px; }
.todo-wb-list > :only-child { border-radius: 12px; }
.todo-wb-row { display: flex; align-items: flex-start; gap: 8px; padding: 12px 12px 12px 10px; transition: background-color var(--du-dur-fast) var(--du-ease-default); }
.todo-wb-row:hover { background: var(--du-brand-tint); }
.todo-wb-row.is-flash { background: var(--du-brand-bg); }
.todo-wb-row.is-done:hover { background: var(--du-page-bg); }
.todo-wb-row-main { flex: 1 1 auto; min-width: 0; padding-top: 3px; }
.todo-wb-row-titleline { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.todo-wb-row-title { font-size: 14px; font-weight: 500; line-height: 1.6; color: var(--du-text-1); word-break: break-word; }
.todo-wb-row-title.is-done { color: var(--du-text-3); font-weight: 400; text-decoration: line-through; text-decoration-color: var(--du-text-4); }
.todo-wb-row-meta { display: flex; align-items: center; flex-wrap: wrap; gap: 4px 10px; margin-top: 4px; font-size: 12px; line-height: 1.5; color: var(--du-text-3); }
.todo-wb-meta-item { display: inline-flex; align-items: center; gap: 4px; min-width: 0; }
.todo-wb-meta-item svg { color: var(--du-text-4); }
.todo-wb-meta-hash { color: var(--du-text-3); white-space: nowrap; }
.todo-wb-row-note { margin-top: 4px; font-size: 12px; line-height: 1.6; color: var(--du-text-3); display: -webkit-box; -webkit-line-clamp: 1; -webkit-box-orient: vertical; overflow: hidden; word-break: break-word; }
.todo-wb-row-actions { flex: none; display: flex; align-items: center; gap: 2px; }
.todo-wb-row-actions .todo-wb-btn { height: 30px; padding: 0 8px; font-size: 12px; gap: 4px; border-radius: 6px; }
.todo-wb-row-actions .todo-wb-btn--ghost { color: var(--du-text-3); }
.todo-wb-row-actions .todo-wb-btn--ghost:hover:not(:disabled) { background: var(--du-brand-bg); color: var(--du-brand); }
.todo-wb-row-actions .todo-wb-btn--row-danger { color: var(--du-text-3); }

/* ---------- Checkbox ---------- */
.todo-wb-check { flex: none; width: 32px; height: 32px; margin: -2px 0 0 -2px; padding: 0; border: none; border-radius: 8px; background: transparent; color: var(--du-brand); display: inline-flex; align-items: center; justify-content: center; cursor: pointer; transition: background-color var(--du-dur-fast) var(--du-ease-default); }
.todo-wb-check:hover { background: var(--du-brand-tint); }
.todo-wb-check:active { transform: scale(.96); }
.todo-wb-check:focus-visible { outline: none; box-shadow: var(--du-sh-focus); }
.todo-wb-check:disabled { cursor: not-allowed; opacity: .6; }
.todo-wb-check-box { width: 18px; height: 18px; border-radius: 5px; border: 1.5px solid var(--du-text-5); background: #fff; display: inline-flex; align-items: center; justify-content: center; color: #fff; transition: border-color var(--du-dur-fast) var(--du-ease-default), background-color var(--du-dur-fast) var(--du-ease-default); }
.todo-wb-check:hover .todo-wb-check-box { border-color: var(--du-brand); }
.todo-wb-check.is-checked .todo-wb-check-box { background: var(--du-brand); border-color: var(--du-brand); }
.todo-wb-check-mark { opacity: 0; transform: scale(.55); transition: opacity 160ms var(--du-ease-spring), transform 160ms var(--du-ease-spring); }
.todo-wb-check.is-checked .todo-wb-check-mark { opacity: 1; transform: scale(1); }

/* ---------- Inline edit ---------- */
.todo-wb-edit-row { padding: 14px 16px 16px; background: var(--du-page-bg); }
.todo-wb-edit-titleline { display: flex; align-items: center; gap: 8px; margin-bottom: 10px; }
.todo-wb-edit-fields { display: flex; flex-direction: column; gap: 8px; }
.todo-wb-edit-title { font-size: 14px; font-weight: 500; }
.todo-wb-edit-grid { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.todo-wb-edit-tags { flex: 1 1 160px; width: auto; min-width: 140px; }
.todo-wb-edit-actions { display: flex; align-items: center; justify-content: flex-end; gap: 8px; flex-wrap: wrap; margin-top: 2px; }
.todo-wb-edit-hint { margin-right: auto; font-size: 12px; line-height: 1.5; color: var(--du-text-3); }

/* ---------- Calendar ---------- */
.todo-wb-cal-wrap { display: flex; flex-direction: column; gap: 16px; }
.todo-wb-cal-layout { display: flex; gap: 16px; align-items: flex-start; flex-wrap: wrap; }
.todo-wb-cal-card { flex: 1 1 560px; min-width: 0; padding: 18px; }
.todo-wb-cal-side { flex: 1 1 300px; min-width: 0; max-width: 420px; padding: 18px; }
.todo-wb-cal-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; margin-bottom: 12px; }
.todo-wb-cal-nav { display: flex; align-items: center; gap: 4px; flex-wrap: wrap; }
.todo-wb-cal-title { min-width: 96px; text-align: center; font-size: 16px; font-weight: 600; line-height: 1.5; color: var(--du-text-1); font-variant-numeric: tabular-nums; }
.todo-wb-cal-summary { font-size: 12px; line-height: 1.5; color: var(--du-text-3); }
.todo-wb-cal-weekdays { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 4px; }
.todo-wb-cal-weekday { text-align: center; padding: 2px 0 4px; font-size: 12px; line-height: 1.5; color: var(--du-text-3); }
.todo-wb-cal-grid { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 4px; }
.todo-wb-cal-cell { display: flex; flex-direction: column; align-items: stretch; gap: 3px; min-width: 0; min-height: 88px; padding: 6px 6px 5px; border: 1px solid var(--du-line-soft); border-radius: 10px; background: var(--du-card-bg); color: var(--du-text-1); font-family: inherit; text-align: left; cursor: pointer; overflow: hidden; transition: border-color var(--du-dur-fast) var(--du-ease-default), background-color var(--du-dur-fast) var(--du-ease-default), box-shadow var(--du-dur-fast) var(--du-ease-default); }
.todo-wb-cal-cell:hover { border-color: var(--du-line-brand); background: var(--du-brand-tint); }
.todo-wb-cal-cell:focus-visible { outline: none; border-color: var(--du-brand); box-shadow: var(--du-sh-focus); }
.todo-wb-cal-cell.is-out { background: var(--du-page-bg); opacity: .6; }
.todo-wb-cal-cell.is-today { border-color: var(--du-line-brand); }
.todo-wb-cal-cell.is-selected { border-color: var(--du-brand); background: var(--du-brand-tint); box-shadow: var(--du-sh-sm); }
.todo-wb-cal-dayrow { display: flex; align-items: center; justify-content: space-between; gap: 4px; }
.todo-wb-cal-day { width: 24px; height: 24px; border-radius: 50%; display: inline-flex; align-items: center; justify-content: center; flex: none; font-family: var(--du-font-mono); font-variant-numeric: tabular-nums; font-size: 12px; font-weight: 500; line-height: 1; color: var(--du-text-2); }
.todo-wb-cal-cell.is-today .todo-wb-cal-day { background: var(--du-brand); color: #fff; font-weight: 600; }
.todo-wb-cal-cell.is-selected:not(.is-today) .todo-wb-cal-day { color: var(--du-brand); font-weight: 600; }
.todo-wb-cal-count { font-family: var(--du-font-mono); font-variant-numeric: tabular-nums; font-size: 12px; line-height: 1.4; color: var(--du-text-3); }
.todo-wb-cal-chip { display: block; font-size: 12px; line-height: 1.45; padding: 1px 6px; border-radius: 4px; background: var(--du-page-bg); color: var(--du-text-2); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.todo-wb-cal-cell:hover .todo-wb-cal-chip, .todo-wb-cal-cell.is-selected .todo-wb-cal-chip { background: var(--du-card-bg); }
.todo-wb-cal-chip.is-urgent { background: var(--du-danger-bg); color: var(--du-danger); }
.todo-wb-cal-chip.is-done { color: var(--du-text-4); text-decoration: line-through; }
.todo-wb-cal-more { font-family: var(--du-font-mono); font-variant-numeric: tabular-nums; font-size: 12px; line-height: 1.4; color: var(--du-text-3); padding: 0 4px; }
.todo-wb-cal-side-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 10px; flex-wrap: wrap; margin-bottom: 12px; }
.todo-wb-cal-side-title { font-size: 16px; font-weight: 600; line-height: 1.4; color: var(--du-text-1); }
.todo-wb-cal-side-sub { margin-top: 3px; font-size: 12px; line-height: 1.5; color: var(--du-text-3); }
.todo-wb-cal-empty { display: flex; align-items: center; gap: 8px; padding: 16px 12px; border-radius: 8px; background: var(--du-page-bg); font-size: 13px; line-height: 1.6; color: var(--du-text-3); }
.todo-wb-cal-empty svg { color: var(--du-text-4); }
.todo-wb-undated { padding: 18px; }
.todo-wb-undated-head { margin-bottom: 12px; }

/* ---------- Footer ---------- */
.todo-wb-footer { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 6px 16px; margin-top: 20px; padding-top: 16px; border-top: 1px solid var(--du-line-soft); font-size: 12px; line-height: 1.6; color: var(--du-text-3); }
.todo-wb-foot-info { display: inline-flex; align-items: center; gap: 6px; }
.todo-wb-foot-info svg { color: var(--du-text-4); }
.todo-wb-foot-file { color: var(--du-text-4); font-family: var(--du-font-mono), var(--du-font-zh); font-variant-numeric: tabular-nums; word-break: break-all; text-align: right; }

/* ---------- Modal (confirm) ---------- */
.todo-wb-modal-overlay { position: fixed; top: 0; right: 0; bottom: 0; left: 0; z-index: 2000; display: flex; align-items: center; justify-content: center; padding: 24px; background: rgba(15,27,60,.35); backdrop-filter: blur(8px); -webkit-backdrop-filter: blur(8px); animation: todo-wb-fade var(--du-dur-normal) var(--du-ease-out) both; }
.todo-wb-modal { width: 100%; max-width: 360px; background: #fff; border-radius: 14px; padding: 28px 24px 20px; box-shadow: var(--du-sh-xl); text-align: center; animation: todo-wb-modal-in var(--du-dur-slow) var(--du-ease-spring) both; }
.todo-wb-modal-icon { width: 56px; height: 56px; margin: 0 auto 14px; border-radius: 14px; display: flex; align-items: center; justify-content: center; background: var(--du-danger-bg); color: var(--du-danger); }
.todo-wb-modal-title { margin: 0; font-family: var(--du-font-zh); font-size: 18px; font-weight: 600; line-height: 1.4; color: var(--du-text-1); }
.todo-wb-modal-desc { margin: 8px auto 0; max-width: 290px; font-size: 13px; line-height: 1.6; color: var(--du-text-2); word-break: break-word; }
.todo-wb-modal-actions { display: flex; justify-content: center; gap: 10px; margin-top: 22px; }
.todo-wb-modal-actions .todo-wb-btn { flex: 1 1 0; }

/* ---------- Motion ---------- */
@keyframes todo-wb-rise { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: translateY(0); } }
@keyframes todo-wb-fade { from { opacity: 0; } to { opacity: 1; } }
@keyframes todo-wb-pop { from { opacity: 0; transform: translateY(-4px) scale(.98); } to { opacity: 1; transform: translateY(0) scale(1); } }
@keyframes todo-wb-modal-in { from { opacity: 0; transform: scale(.85); } to { opacity: 1; transform: scale(1); } }
@keyframes todo-wb-spin { to { transform: rotate(360deg); } }
@keyframes todo-wb-shimmer { 0% { background-position: -400px 0; } 100% { background-position: 400px 0; } }

/* ---------- Responsive ---------- */
@media (max-width: 1100px) {
  .todo-wb-topbar { padding: 0 24px; }
  .todo-wb-page { padding: 24px 24px 36px; }
  .todo-wb-kpis { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .todo-wb-skel-kpis { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .todo-wb-cal-side { max-width: none; }
}
@media (max-width: 760px) {
  .todo-wb-tab-tools { margin-left: 0; width: 100%; padding: 0 0 8px; }
  .todo-wb-row { flex-wrap: wrap; }
  .todo-wb-row-actions { width: 100%; padding-left: 40px; }
  .todo-wb-add-extra { grid-template-columns: 1fr; }
}
@media (max-width: 640px) {
  .todo-wb-topbar { height: auto; min-height: 64px; padding: 10px 16px; }
  .todo-wb-topbar-inner { flex-wrap: wrap; row-gap: 8px; }
  .todo-wb-breadcrumb { display: none; }
  .todo-wb-page { padding: 20px 16px 32px; }
  .todo-wb-h1 { font-size: 24px; }
  .todo-wb-kpis { grid-template-columns: 1fr; gap: 12px; }
  .todo-wb-skel-kpis { grid-template-columns: 1fr; }
  .todo-wb-kpi-value { font-size: 24px; }
  .todo-wb-tabs { gap: 20px; }
  .todo-wb-btn { height: 44px; }
  .todo-wb-btn--sm { height: 38px; }
  .todo-wb-row-actions .todo-wb-btn { height: 36px; }
  .todo-wb-iconbtn { width: 36px; height: 36px; }
  .todo-wb-select--category, .todo-wb-select--priority, .todo-wb-select--filter, .todo-wb-select--editcat, .todo-wb-select--editprio { width: auto; flex: 1 1 120px; }
  .todo-wb-date--add, .todo-wb-date--edit { flex: 1 1 140px; width: auto; }
  .todo-wb-search { flex: 1 1 160px; }
  .todo-wb-search-input { width: 100%; }
  .todo-wb-cal-cell { min-height: 72px; padding: 4px 3px; }
  .todo-wb-cal-day { width: 20px; height: 20px; }
  .todo-wb-cal-weekdays { gap: 2px; }
  .todo-wb-cal-grid { gap: 3px; }
  .todo-wb-cal-card, .todo-wb-cal-side { padding: 14px; }
  .todo-wb-modal-actions { flex-direction: column-reverse; }
  .todo-wb-modal-actions .todo-wb-btn { width: 100%; flex: none; }
  .todo-wb-footer { flex-direction: column; align-items: flex-start; }
  .todo-wb-foot-file { text-align: left; }
}
@media (prefers-reduced-motion: reduce) {
  .todo-wb-root *, .todo-wb-root *::before, .todo-wb-root *::after { animation-duration: .01ms !important; animation-iteration-count: 1 !important; transition-duration: .01ms !important; scroll-behavior: auto !important; }
}
@media (prefers-reduced-transparency: reduce) {
  .todo-wb-modal-overlay { backdrop-filter: none; -webkit-backdrop-filter: none; background: rgba(15,27,60,.6); }
}
`

    // ---------------------------------------------------------------- 基础工具
    const cx = (...parts) => parts.filter(Boolean).join(' ')

    const pad2 = (value) => String(value).padStart(2, '0')
    const dateKeyOf = (date) => `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`
    const todayKey = () => dateKeyOf(new Date())
    const addDays = (key, days) => {
      const [y, m, d] = key.split('-').map(Number)
      const date = new Date(y, m - 1, d)
      date.setDate(date.getDate() + days)
      return dateKeyOf(date)
    }
    const endOfWeek = (today) => {
      if (!today) return todayKey()
      const [y, m, d] = today.split('-').map(Number)
      const date = new Date(y, m - 1, d)
      const weekday = (date.getDay() + 6) % 7
      return addDays(today, 6 - weekday)
    }
    const daysBetween = (from, to) => {
      const [fy, fm, fd] = from.split('-').map(Number)
      const [ty, tm, td] = to.split('-').map(Number)
      return Math.round((Date.UTC(ty, tm - 1, td) - Date.UTC(fy, fm - 1, fd)) / 86400000)
    }
    const parseKey = (key) => {
      const [y, m, d] = key.split('-').map(Number)
      return { y, m, d }
    }
    const weekdayName = (key) => {
      if (!key) return ''
      const [y, m, d] = key.split('-').map(Number)
      return '日一二三四五六'[new Date(y, m - 1, d).getDay()]
    }
    const dueLabel = (todo, today) => {
      if (!todo.dueDate) return ''
      if (todo.dueDate < today) return `逾期 ${daysBetween(todo.dueDate, today)} 天`
      if (todo.dueDate === today) return '今天'
      if (todo.dueDate === addDays(today, 1)) return '明天'
      const { y, m, d } = parseKey(todo.dueDate)
      return y === new Date().getFullYear() ? `${m}月${d}日` : `${y}年${m}月${d}日`
    }
    const dueTone = (todo, today) => {
      if (!todo.dueDate || todo.status === 'done') return 'neutral'
      if (todo.dueDate < today) return 'danger'
      if (todo.dueDate === today) return 'warning'
      return 'neutral'
    }
    const PRIORITY_RANK = { high: 0, medium: 1, low: 2 }
    const sortDayTodos = (a, b) => {
      if (a.status !== b.status) return a.status === 'open' ? -1 : 1
      return (PRIORITY_RANK[a.priority] ?? 1) - (PRIORITY_RANK[b.priority] ?? 1)
    }
    const monthTitleOf = (monthKey) => {
      const [year, month] = monthKey.split('-').map(Number)
      return `${year}年${month}月`
    }
    /** 以周一为一周第一天，返回 6×7 = 42 个日期格。 */
    const buildMonthCells = (monthKey, today) => {
      const [year, month] = monthKey.split('-').map(Number)
      const first = new Date(year, month - 1, 1)
      const offset = (first.getDay() + 6) % 7
      const cells = []
      for (let index = 0; index < 42; index += 1) {
        const date = new Date(year, month - 1, 1 - offset + index)
        const key = dateKeyOf(date)
        cells.push({ key, day: date.getDate(), inMonth: date.getMonth() === month - 1, isToday: key === today })
      }
      return cells
    }
    const shiftMonthKey = (monthKey, delta) => {
      const [year, month] = monthKey.split('-').map(Number)
      const date = new Date(year, month - 1 + delta, 1)
      return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}`
    }
    /** 保留「日」，把日期移到相邻月份（月末越界时收敛到当月最后一天）。 */
    const shiftMonthDay = (key, delta) => {
      const { y, m, d } = parseKey(key)
      const first = new Date(y, m - 1 + delta, 1)
      const lastDay = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate()
      return dateKeyOf(new Date(first.getFullYear(), first.getMonth(), Math.min(d, lastDay)))
    }
    const completedLabel = (iso) => {
      if (!iso) return ''
      const date = new Date(iso)
      if (Number.isNaN(date.getTime())) return ''
      const sameYear = date.getFullYear() === new Date().getFullYear()
      return `${sameYear ? '' : `${date.getFullYear()}年`}${date.getMonth() + 1}月${date.getDate()}日 ${pad2(date.getHours())}:${pad2(date.getMinutes())}`
    }
    const msgOf = (error) => {
      if (error instanceof TypeError) return '无法连接面板接口，请稍后重试。'
      const message = error && error.message ? error.message : String(error)
      const extra = error && error.hint ? `（${error.hint}）` : ''
      return `${message}${extra}`
    }
    const splitTags = (value) =>
      String(value || '')
        .split(/[\n、,，;；]+/)
        .map((item) => item.trim().replace(/^#+/, ''))
        .filter(Boolean)
        .slice(0, 12)

    async function request(path, init) {
      const response = await fetch(path, init)
      let payload = null
      try {
        payload = await response.json()
      } catch {
        payload = null
      }
      if (!response.ok || !payload || payload.ok === false) {
        const error = new Error((payload && payload.message) || `请求失败（HTTP ${response.status}）`)
        error.hint = payload && payload.hint
        throw error
      }
      return payload
    }

    const post = (path, body) =>
      request(path, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body || {}),
      })

    // ---------------------------------------------------------------- 内联 SVG 图标
    // 统一 24 viewBox、fill:none、stroke:currentColor、2px 圆角描边。
    const ICONS = {
      refresh: [
        ['path', { d: 'M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8' }],
        ['path', { d: 'M21 3v5h-5' }],
        ['path', { d: 'M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16' }],
        ['path', { d: 'M8 16H3v5' }],
      ],
      calendar: [
        ['rect', { x: 3, y: 4, width: 18, height: 18, rx: 2, ry: 2 }],
        ['path', { d: 'M16 2v4' }],
        ['path', { d: 'M8 2v4' }],
        ['path', { d: 'M3 10h18' }],
      ],
      check: [['path', { d: 'M20 6 9 17l-5-5' }]],
      'check-circle': [['circle', { cx: 12, cy: 12, r: 10 }], ['path', { d: 'm8.5 12.5 2.5 2.5 4.5-5.5' }]],
      plus: [['path', { d: 'M12 5v14' }], ['path', { d: 'M5 12h14' }]],
      search: [['circle', { cx: 11, cy: 11, r: 8 }], ['path', { d: 'm21 21-4.35-4.35' }]],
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
      trash: [
        ['path', { d: 'M3 6h18' }],
        ['path', { d: 'M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6' }],
        ['path', { d: 'M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2' }],
        ['path', { d: 'M10 11v6' }],
        ['path', { d: 'M14 11v6' }],
      ],
      pencil: [['path', { d: 'M12 20h9' }], ['path', { d: 'M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4Z' }]],
      x: [['path', { d: 'M18 6 6 18' }], ['path', { d: 'm6 6 12 12' }]],
      'chevron-left': [['path', { d: 'm15 18-6-6 6-6' }]],
      'chevron-right': [['path', { d: 'm9 18 6-6-6-6' }]],
      'chevron-down': [['path', { d: 'm6 9 6 6 6-6' }]],
      'alert-triangle': [
        ['path', { d: 'M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z' }],
        ['path', { d: 'M12 9v4' }],
        ['path', { d: 'M12 17h.01' }],
      ],
      'alert-circle': [['circle', { cx: 12, cy: 12, r: 10 }], ['path', { d: 'M12 8v4' }], ['path', { d: 'M12 16h.01' }]],
      info: [['circle', { cx: 12, cy: 12, r: 10 }], ['path', { d: 'M12 16v-4' }], ['path', { d: 'M12 8h.01' }]],
      flag: [['path', { d: 'M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z' }], ['path', { d: 'M4 22v-7' }]],
      tag: [['path', { d: 'M12 2H2v10l9.29 9.29a1 1 0 0 0 1.42 0l8.58-8.58a1 1 0 0 0 0-1.42L12 2z' }], ['path', { d: 'M7 7h.01' }]],
      folder: [['path', { d: 'M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z' }]],
      'message-square': [['path', { d: 'M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z' }]],
      clock: [['circle', { cx: 12, cy: 12, r: 10 }], ['path', { d: 'M12 6v6l4 2' }]],
      list: [['path', { d: 'M8 6h13' }], ['path', { d: 'M8 12h13' }], ['path', { d: 'M8 18h13' }], ['path', { d: 'M3 6h.01' }], ['path', { d: 'M3 12h.01' }], ['path', { d: 'M3 18h.01' }]],
      'rotate-ccw': [['path', { d: 'M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8' }], ['path', { d: 'M3 3v5h5' }]],
      'wifi-off': [
        ['path', { d: 'M2 2l20 20' }],
        ['path', { d: 'M8.5 16.5a5 5 0 0 1 7 0' }],
        ['path', { d: 'M5 12.55a10 10 0 0 1 5.17-2.69' }],
        ['path', { d: 'M19 12.55a10 10 0 0 0-5.5-2.74' }],
        ['path', { d: 'M2 8.82a15 15 0 0 1 4.17-2.65' }],
        ['path', { d: 'M22 8.82a15 15 0 0 0-11.28-4.6' }],
        ['path', { d: 'M12 20h.01' }],
      ],
      inbox: [
        ['path', { d: 'M22 12h-6l-2 3h-4l-2-3H2' }],
        ['path', { d: 'M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z' }],
      ],
      lock: [['rect', { x: 3, y: 11, width: 18, height: 11, rx: 2, ry: 2 }], ['path', { d: 'M7 11V7a5 5 0 0 1 10 0v4' }]],
      save: [
        ['path', { d: 'M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z' }],
        ['path', { d: 'M17 21v-8H7v8' }],
        ['path', { d: 'M7 3v5h8' }],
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

    /** 左侧边栏图标：DSH 传入 size 等 owner props；2px 描边内联 SVG。 */
    function TodoIcon({ size = 16 }) {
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
          'aria-hidden': true,
          focusable: 'false',
        },
        h('rect', { x: 4.2, y: 4.6, width: 15.6, height: 16.2, rx: 2.6 }),
        h('path', { d: 'M9 2.9h6a1 1 0 0 1 1 1v1.7H8V3.9a1 1 0 0 1 1-1z' }),
        h('path', { d: 'M8.2 11.4l1.6 1.6 3.1-3.4' }),
        h('path', { d: 'M8.2 16.4l1.6 1.6 3.1-3.4' }),
        h('path', { d: 'M15.2 11.8h2.2M15.2 16.8h2.2' }),
      )
    }

    // ---------------------------------------------------------------- 基础组件
    function Tag({ tone = 'neutral', children, icon, title, dot = false, style }) {
      return h(
        'span',
        { className: `todo-wb-tag todo-wb-tag--${tone}`, title, style },
        dot ? h('span', { className: 'todo-wb-tag-dot', 'aria-hidden': true }) : null,
        icon ? h(Icon, { name: icon, size: 16 }) : null,
        children,
      )
    }

    function Button({ variant = 'ghost', size = 'md', icon, loading = false, disabled = false, onClick, title, children, autoFocus, ariaExpanded, ariaControls }) {
      return h(
        'button',
        {
          type: 'button',
          title,
          disabled: disabled || loading,
          onClick,
          autoFocus: Boolean(autoFocus),
          'aria-busy': loading || undefined,
          'aria-expanded': ariaExpanded,
          'aria-controls': ariaControls,
          className: cx('todo-wb-btn', `todo-wb-btn--${variant}`, size === 'sm' && 'todo-wb-btn--sm'),
        },
        loading ? h('span', { className: 'todo-wb-spinner', 'aria-hidden': true }) : icon ? h(Icon, { name: icon, size: 16 }) : null,
        children ? h('span', null, children) : null,
      )
    }

    function Alert({ tone = 'info', icon, children, action, style }) {
      const fallback = tone === 'success' ? 'check-circle' : tone === 'danger' ? 'alert-circle' : tone === 'warning' ? 'alert-triangle' : 'info'
      return h(
        'div',
        { className: `todo-wb-alert todo-wb-alert--${tone}`, role: tone === 'danger' ? 'alert' : 'status', style },
        h(Icon, { name: icon || fallback, size: 18 }),
        h('div', { className: 'todo-wb-alert-body' }, children),
        action ? h('div', { className: 'todo-wb-alert-action' }, action) : null,
      )
    }

    function EmptyState({ icon = 'inbox', tone = 'brand', title, desc, action }) {
      return h(
        'div',
        { className: 'todo-wb-empty' },
        h('div', { className: `todo-wb-empty-icon${tone === 'brand' ? '' : ` is-${tone}`}` }, h(Icon, { name: icon, size: 32 })),
        h('div', { className: 'todo-wb-empty-title' }, title),
        desc ? h('div', { className: 'todo-wb-empty-desc' }, desc) : null,
        action ? h('div', { className: 'todo-wb-empty-action' }, action) : null,
      )
    }

    /** 数字 count-up：渲染最终值作为首帧，effect 里从 0 滚到目标值（1.2s ease-out）。 */
    function AnimatedNumber({ value }) {
      const ref = useRef(null)
      useEffect(() => {
        const el = ref.current
        if (!el) return undefined
        const target = Number(value) || 0
        const reduced =
          typeof window !== 'undefined' &&
          typeof window.matchMedia === 'function' &&
          window.matchMedia('(prefers-reduced-motion: reduce)').matches
        if (reduced || typeof window === 'undefined' || typeof window.requestAnimationFrame !== 'function') {
          el.textContent = String(target)
          return undefined
        }
        let raf = 0
        const start = typeof performance !== 'undefined' ? performance.now() : Date.now()
        const duration = 1200
        const tick = (now) => {
          const progress = Math.min(1, Math.max(0, (now - start) / duration))
          const eased = 1 - Math.pow(1 - progress, 3)
          el.textContent = String(Math.round(target * eased))
          if (progress < 1) raf = window.requestAnimationFrame(tick)
          else el.textContent = String(target)
        }
        raf = window.requestAnimationFrame(tick)
        return () => {
          if (raf && typeof window.cancelAnimationFrame === 'function') window.cancelAnimationFrame(raf)
        }
      }, [value])
      return h('span', { ref, className: 'todo-wb-num' }, String(Number(value) || 0))
    }

    function StatCard({ label, value, icon, tone = 'brand', sub }) {
      return h(
        'div',
        { className: 'todo-wb-kpi', role: 'group', 'aria-label': label },
        h(
          'div',
          { className: 'todo-wb-kpi-head' },
          h('div', { className: `todo-wb-kpi-icon${tone === 'brand' ? '' : ` is-${tone}`}` }, h(Icon, { name: icon, size: 20 })),
          h('div', { className: 'todo-wb-kpi-label' }, label),
        ),
        h('div', { className: `todo-wb-kpi-value${tone === 'danger' ? ' is-danger' : ''}` }, h(AnimatedNumber, { value })),
        sub ? h('div', { className: 'todo-wb-kpi-sub' }, sub) : null,
      )
    }

    /**
     * 自绘下拉：trigger 按钮 + listbox 面板。
     * 键盘：ArrowUp/Down 移动高亮，Enter/Space 选择，Home/End 首尾，Esc 关闭，Tab 关闭；
     * 点击面板外或焦点离开时关闭；选中后回调 onChange(value) 并关闭。
     */
    function Select({ id, label, value, options, onChange, className, placeholder }) {
      const [open, setOpen] = useState(false)
      const [active, setActive] = useState(-1)
      const wrapRef = useRef(null)
      const triggerRef = useRef(null)
      const selectedIndex = options.findIndex((item) => item.value === value)
      const selected = selectedIndex >= 0 ? options[selectedIndex] : null
      const listId = `${id}-list`

      useEffect(() => {
        if (!open) return undefined
        if (typeof document === 'undefined' || typeof document.addEventListener !== 'function') return undefined
        const onDown = (event) => {
          const wrap = wrapRef.current
          if (wrap && typeof wrap.contains === 'function' && wrap.contains(event.target)) return
          setOpen(false)
          setActive(-1)
        }
        document.addEventListener('mousedown', onDown)
        return () => document.removeEventListener('mousedown', onDown)
      }, [open])

      const openPanel = () => {
        setActive(selectedIndex >= 0 ? selectedIndex : 0)
        setOpen(true)
      }
      const closePanel = () => {
        setOpen(false)
        setActive(-1)
      }
      const choose = (item) => {
        closePanel()
        if (item.value !== value) onChange(item.value)
        const trigger = triggerRef.current
        if (trigger && typeof trigger.focus === 'function') trigger.focus()
      }
      const onKeyDown = (event) => {
        if (event.nativeEvent && event.nativeEvent.isComposing) return
        if (event.ctrlKey || event.metaKey) return
        const key = event.key
        if (key === 'ArrowDown' || key === 'ArrowUp') {
          event.preventDefault()
          if (!open) {
            openPanel()
            return
          }
          const delta = key === 'ArrowDown' ? 1 : -1
          setActive((current) => {
            const base = current < 0 ? selectedIndex : current
            return (base + delta + options.length) % options.length
          })
          return
        }
        if (key === 'Enter' || key === ' ') {
          event.preventDefault()
          if (!open) {
            openPanel()
            return
          }
          const item = options[active]
          if (item) choose(item)
          return
        }
        if (key === 'Escape') {
          if (open) {
            event.preventDefault()
            event.stopPropagation()
            closePanel()
            const trigger = triggerRef.current
            if (trigger && typeof trigger.focus === 'function') trigger.focus()
          }
          return
        }
        if (key === 'Home' && open) {
          event.preventDefault()
          setActive(0)
          return
        }
        if (key === 'End' && open) {
          event.preventDefault()
          setActive(options.length - 1)
          return
        }
        if (key === 'Tab' && open) closePanel()
      }
      const onBlur = (event) => {
        if (!open) return
        const wrap = wrapRef.current
        const next = event.relatedTarget
        if (next && wrap && typeof wrap.contains === 'function' && wrap.contains(next)) return
        closePanel()
      }

      return h(
        'div',
        { ref: wrapRef, className: cx('todo-wb-select', className, open && 'is-open'), onBlur },
        h(
          'button',
          {
            ref: triggerRef,
            id,
            type: 'button',
            className: 'todo-wb-select-trigger',
            role: 'combobox',
            'aria-haspopup': 'listbox',
            'aria-expanded': open,
            'aria-controls': open ? listId : undefined,
            'aria-label': label,
            'aria-activedescendant': open && active >= 0 && options[active] ? `${id}-opt-${active}` : undefined,
            title: label,
            onClick: () => {
              if (open) closePanel()
              else openPanel()
            },
            onKeyDown,
          },
          h('span', { className: cx('todo-wb-select-value', !selected && 'is-placeholder') }, selected ? selected.label : placeholder || '请选择'),
          h('span', { className: 'todo-wb-select-chevron', 'aria-hidden': true }, h(Icon, { name: 'chevron-down', size: 16 })),
        ),
        open
          ? h(
              'div',
              { className: 'todo-wb-select-panel', id: listId, role: 'listbox', 'aria-label': label },
              options.map((item, index) =>
                h(
                  'div',
                  {
                    key: item.value,
                    id: `${id}-opt-${index}`,
                    role: 'option',
                    'aria-selected': item.value === value,
                    className: cx('todo-wb-option', index === active && 'is-active', item.value === value && 'is-selected'),
                    onMouseDown: (event) => event.preventDefault(),
                    onMouseEnter: () => setActive(index),
                    onClick: () => choose(item),
                  },
                  item.tone ? h('span', { className: `todo-wb-option-dot is-${item.tone === 'neutral' ? 'neutral' : item.tone}`, 'aria-hidden': true }) : null,
                  h('span', { className: 'todo-wb-option-label' }, item.label),
                  item.value === value ? h('span', { className: 'todo-wb-option-check', 'aria-hidden': true }, h(Icon, { name: 'check', size: 16, strokeWidth: 2.5 })) : null,
                ),
              ),
            )
          : null,
      )
    }

    /**
     * 自绘日期选择面板：显示 YYYY-MM-DD，回调 onChange(YYYY-MM-DD | '')。
     * 键盘：Enter/Space/ArrowDown 打开；面板内方向键移动日期、PageUp/PageDown 切月、
     * Home 回今天、Enter 选中、Esc 关闭并归还焦点；点击外部 / 滚动 / 失焦时关闭。
     */
    function DatePicker({ id, label, value, today, onChange, className }) {
      const baseToday = today || todayKey()
      const [open, setOpen] = useState(false)
      const [viewMonth, setViewMonth] = useState(() => (value ? value.slice(0, 7) : baseToday.slice(0, 7)))
      const [focusKey, setFocusKey] = useState(() => value || baseToday)
      const [pos, setPos] = useState(null)
      const wrapRef = useRef(null)
      const triggerRef = useRef(null)
      const panelRef = useRef(null)
      const openedAtRef = useRef(0)
      const panelId = `${id}-panel`
      const cells = useMemo(() => buildMonthCells(viewMonth, baseToday), [viewMonth, baseToday])

      const openPanel = () => {
        openedAtRef.current = Date.now()
        const initial = value || baseToday
        setViewMonth(initial.slice(0, 7))
        setFocusKey(initial)
        let next = null
        const trigger = triggerRef.current
        if (trigger && typeof trigger.getBoundingClientRect === 'function' && typeof window !== 'undefined') {
          const rect = trigger.getBoundingClientRect()
          const viewportW = typeof window.innerWidth === 'number' && window.innerWidth > 0 ? window.innerWidth : 1024
          const viewportH = typeof window.innerHeight === 'number' && window.innerHeight > 0 ? window.innerHeight : 768
          const width = Math.min(300, Math.max(280, viewportW - 16))
          const left = Math.min(Math.max(8, rect.left), Math.max(8, viewportW - width - 8))
          const estimated = 344
          const below = rect.bottom + 4
          const above = rect.top - estimated - 4
          const canAbove = below + estimated > viewportH && above >= 8
          next = { top: Math.round(canAbove ? above : below), left: Math.round(left), width: Math.round(width) }
        }
        setPos(next)
        setOpen(true)
      }
      const closePanel = (restoreFocus) => {
        setOpen(false)
        if (restoreFocus) {
          const trigger = triggerRef.current
          if (trigger && typeof trigger.focus === 'function') trigger.focus()
        }
      }
      const pickDate = (key) => {
        setOpen(false)
        if (key !== value) onChange(key)
        const trigger = triggerRef.current
        if (trigger && typeof trigger.focus === 'function') trigger.focus()
      }
      const changeMonth = (delta) => {
        const anchor = focusKey || value || baseToday
        const nextKey = shiftMonthDay(anchor, delta)
        setViewMonth(nextKey.slice(0, 7))
        setFocusKey(nextKey)
      }

      // 打开后把焦点放到选中日 / 今天；方向键切换后跟随。
      useEffect(() => {
        if (!open) return undefined
        const panel = panelRef.current
        if (!panel || typeof panel.querySelector !== 'function' || !focusKey) return undefined
        const target = panel.querySelector(`[data-date="${focusKey}"]`)
        if (target && typeof target.focus === 'function') target.focus()
        return undefined
      }, [open, focusKey, viewMonth])

      // 点击外部关闭；滚动 / 窗口缩放时关闭（面板是 fixed 定位，避免与触发器错位）。
      useEffect(() => {
        if (!open) return undefined
        if (typeof document === 'undefined' || typeof document.addEventListener !== 'function') return undefined
        const onDown = (event) => {
          const wrap = wrapRef.current
          if (wrap && typeof wrap.contains === 'function' && wrap.contains(event.target)) return
          setOpen(false)
        }
        // 打开瞬间把焦点移到日期格可能触发浏览器滚动，短暂忽略，避免面板刚开就被关掉。
        const onMove = () => {
          if (Date.now() - openedAtRef.current < 150) return
          setOpen(false)
        }
        document.addEventListener('mousedown', onDown)
        if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
          window.addEventListener('resize', onMove)
          window.addEventListener('scroll', onMove, true)
          return () => {
            document.removeEventListener('mousedown', onDown)
            window.removeEventListener('resize', onMove)
            window.removeEventListener('scroll', onMove, true)
          }
        }
        return () => document.removeEventListener('mousedown', onDown)
      }, [open])

      const onTriggerKeyDown = (event) => {
        if (event.nativeEvent && event.nativeEvent.isComposing) return
        if (event.ctrlKey || event.metaKey) return
        if (event.key === 'ArrowDown' || event.key === 'Enter' || event.key === ' ') {
          event.preventDefault()
          if (open) closePanel(true)
          else openPanel()
          return
        }
        if (event.key === 'Escape' && open) {
          event.preventDefault()
          event.stopPropagation()
          closePanel(true)
        }
      }
      const onPanelKeyDown = (event) => {
        if (event.key === 'Escape') {
          event.preventDefault()
          event.stopPropagation()
          closePanel(true)
        }
      }
      const onDayKeyDown = (event, key) => {
        if (event.nativeEvent && event.nativeEvent.isComposing) return
        let nextKey = ''
        if (event.key === 'ArrowLeft') nextKey = addDays(key, -1)
        else if (event.key === 'ArrowRight') nextKey = addDays(key, 1)
        else if (event.key === 'ArrowUp') nextKey = addDays(key, -7)
        else if (event.key === 'ArrowDown') nextKey = addDays(key, 7)
        else if (event.key === 'PageUp') nextKey = shiftMonthDay(key, -1)
        else if (event.key === 'PageDown') nextKey = shiftMonthDay(key, 1)
        else if (event.key === 'Home') nextKey = baseToday
        else if (event.key === 'Enter') {
          event.preventDefault()
          event.stopPropagation()
          pickDate(key)
          return
        } else if (event.key === 'Escape') {
          event.preventDefault()
          event.stopPropagation()
          closePanel(true)
          return
        }
        if (!nextKey) return
        event.preventDefault()
        event.stopPropagation()
        setFocusKey(nextKey)
        setViewMonth(nextKey.slice(0, 7))
      }
      const onBlur = (event) => {
        if (!open) return
        const wrap = wrapRef.current
        const next = event.relatedTarget
        if (next && wrap && typeof wrap.contains === 'function' && wrap.contains(next)) return
        setOpen(false)
      }

      return h(
        'div',
        { ref: wrapRef, className: cx('todo-wb-date', className, open && 'is-open'), onBlur },
        h(
          'button',
          {
            ref: triggerRef,
            id,
            type: 'button',
            className: 'todo-wb-date-trigger',
            'aria-haspopup': 'dialog',
            'aria-expanded': open,
            'aria-controls': open ? panelId : undefined,
            'aria-label': label,
            title: label || '截止日期',
            onClick: () => {
              if (open) closePanel(false)
              else openPanel()
            },
            onKeyDown: onTriggerKeyDown,
          },
          h('span', { className: cx('todo-wb-date-value', !value && 'is-placeholder') }, value || '选择日期'),
          h('span', { className: 'todo-wb-date-icon', 'aria-hidden': true }, h(Icon, { name: 'calendar', size: 16 })),
        ),
        open
          ? h(
              'div',
              {
                ref: panelRef,
                id: panelId,
                className: 'todo-wb-date-panel',
                role: 'dialog',
                'aria-label': '选择日期',
                style: pos || undefined,
                onKeyDown: onPanelKeyDown,
              },
              h(
                'div',
                { className: 'todo-wb-date-head' },
                h('button', { type: 'button', className: 'todo-wb-iconbtn', onClick: () => changeMonth(-1), 'aria-label': '上一月', title: '上一月' }, h(Icon, { name: 'chevron-left', size: 16 })),
                h('div', { className: 'todo-wb-date-title', 'aria-live': 'polite' }, monthTitleOf(viewMonth)),
                h('button', { type: 'button', className: 'todo-wb-iconbtn', onClick: () => changeMonth(1), 'aria-label': '下一月', title: '下一月' }, h(Icon, { name: 'chevron-right', size: 16 })),
              ),
              h('div', { className: 'todo-wb-date-weekdays', 'aria-hidden': true }, WEEKDAYS.map((item) => h('span', { key: item, className: 'todo-wb-date-weekday' }, item))),
              h(
                'div',
                { className: 'todo-wb-date-grid' },
                cells.map((cell, index) => {
                  const weekend = index % 7 >= 5
                  const selected = cell.key === value
                  const isTodayCell = cell.key === baseToday
                  return h(
                    'button',
                    {
                      key: cell.key,
                      type: 'button',
                      'data-date': cell.key,
                      tabIndex: -1,
                      className: cx(
                        'todo-wb-date-cell',
                        selected && 'is-selected',
                        isTodayCell && !selected && 'is-today',
                        !cell.inMonth && 'is-out',
                        weekend && 'is-weekend',
                      ),
                      'aria-label': cell.key,
                      'aria-pressed': selected,
                      onClick: () => pickDate(cell.key),
                      onKeyDown: (event) => onDayKeyDown(event, cell.key),
                    },
                    String(cell.day),
                  )
                }),
              ),
              h(
                'div',
                { className: 'todo-wb-date-foot' },
                h('button', { type: 'button', className: 'todo-wb-date-link', onClick: () => pickDate(''), disabled: !value }, '清除'),
                h('button', { type: 'button', className: 'todo-wb-date-link is-primary', onClick: () => pickDate(baseToday) }, '今天'),
              ),
            )
          : null,
      )
    }

    /** 确认弹窗：360px 居中、56px 图标容器、backdrop blur、spring 入场、ESC / Tab 焦点圈 / 焦点归还。 */
    function ConfirmDialog({ idPrefix, icon = 'trash', title, desc, confirmLabel, busyLabel, busy = false, onCancel, onConfirm }) {
      const panelRef = useRef(null)
      const cancelRef = useRef(onCancel)
      cancelRef.current = onCancel
      useEffect(() => {
        // 打开时把焦点放到「取消」（默认安全项），并记住触发元素；关闭后优先还回原处，
        // 原触发按钮已随行被删 / 被禁用时退回到当前页签，避免焦点掉到 body。
        const prev = typeof document !== 'undefined' ? document.activeElement : null
        const panel = panelRef.current
        if (panel && typeof panel.querySelector === 'function') {
          const first = panel.querySelector('button:not([disabled])')
          if (first && typeof first.focus === 'function') {
            try {
              first.focus()
            } catch {
              /* focus is best-effort */
            }
          }
        }
        const onKey = (event) => {
          if (event.key === 'Escape') {
            event.preventDefault()
            if (typeof cancelRef.current === 'function') cancelRef.current()
          }
        }
        if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') window.addEventListener('keydown', onKey)
        return () => {
          if (typeof window !== 'undefined' && typeof window.removeEventListener === 'function') window.removeEventListener('keydown', onKey)
          try {
            let restored = false
            if (prev && prev.isConnected !== false && !prev.disabled && typeof prev.focus === 'function') {
              prev.focus()
              restored = typeof document !== 'undefined' && document.activeElement === prev
            }
            if (!restored && typeof document !== 'undefined') {
              const fallback = document.querySelector('[role="tab"][aria-selected="true"]')
              if (fallback && typeof fallback.focus === 'function') fallback.focus()
            }
          } catch {
            /* focus restore is best-effort */
          }
        }
      }, [])
      return h(
        'div',
        {
          className: 'todo-wb-modal-overlay',
          onMouseDown: (event) => {
            if (event.target === event.currentTarget) onCancel()
          },
        },
        h(
          'div',
          {
            ref: panelRef,
            className: 'todo-wb-modal',
            role: 'dialog',
            'aria-modal': 'true',
            'aria-labelledby': `${idPrefix}-title`,
            'aria-describedby': `${idPrefix}-desc`,
            onKeyDown: (event) => {
              if (event.key !== 'Tab') return
              const scope = event.currentTarget
              if (!scope || typeof scope.querySelectorAll !== 'function') return
              const nodes = scope.querySelectorAll('button:not([disabled])')
              if (!nodes.length) return
              const first = nodes[0]
              const last = nodes[nodes.length - 1]
              const activeEl = typeof document !== 'undefined' ? document.activeElement : null
              if (event.shiftKey && activeEl === first) {
                event.preventDefault()
                last.focus()
              } else if (!event.shiftKey && activeEl === last) {
                event.preventDefault()
                first.focus()
              }
            },
          },
          h('div', { className: 'todo-wb-modal-icon' }, h(Icon, { name: icon, size: 26 })),
          h('h3', { id: `${idPrefix}-title`, className: 'todo-wb-modal-title' }, title),
          h('p', { id: `${idPrefix}-desc`, className: 'todo-wb-modal-desc' }, desc),
          h(
            'div',
            { className: 'todo-wb-modal-actions' },
            h(Button, { variant: 'secondary', onClick: onCancel, disabled: busy }, '取消'),
            h(Button, { variant: 'danger', icon: 'trash', loading: busy, onClick: onConfirm }, busy ? busyLabel : confirmLabel),
          ),
        ),
      )
    }

    function LoadingSkeleton() {
      return h(
        'div',
        { className: 'todo-wb-skeleton', role: 'status', 'aria-busy': 'true', 'aria-label': '加载中…' },
        h('span', { className: 'todo-wb-sr-only' }, '加载中…'),
        h('div', { className: 'todo-wb-skel-kpis' }, [0, 1, 2, 3].map((item) => h('div', { key: item, className: 'todo-wb-skel todo-wb-skel-kpi' }))),
        h('div', { className: 'todo-wb-skel todo-wb-skel-card' }),
        h('div', { className: 'todo-wb-skel todo-wb-skel-rows' }),
      )
    }

    function Check({ done, busy, label, onToggle }) {
      return h(
        'button',
        {
          type: 'button',
          role: 'checkbox',
          'aria-checked': done,
          'aria-label': label,
          title: label,
          disabled: Boolean(busy),
          onClick: onToggle,
          className: cx('todo-wb-check', done && 'is-checked'),
        },
        h(
          'span',
          { className: 'todo-wb-check-box', 'aria-hidden': true },
          h(
            'svg',
            {
              width: 14,
              height: 14,
              viewBox: '0 0 24 24',
              fill: 'none',
              stroke: 'currentColor',
              strokeWidth: 3.2,
              strokeLinecap: 'round',
              strokeLinejoin: 'round',
              className: 'todo-wb-check-mark',
            },
            h('path', { d: 'M5 12.5l4.6 4.6L19 7.4' }),
          ),
        ),
      )
    }

    function TodoRow({
      todo,
      today,
      categories,
      busy,
      flash,
      editing,
      draft,
      confirmDelete,
      onStartEdit,
      onCancelEdit,
      onChangeDraft,
      onSaveEdit,
      onToggle,
      onComplete,
      onRestore,
      onDelete,
      hideDue = false,
    }) {
      if (editing) {
        const categoryOptions = categories.concat(draft.category && !categories.includes(draft.category) ? [draft.category] : [])
        const saving = busy === `save:${todo.id}`
        return h(
          'div',
          {
            className: 'todo-wb-edit-row',
            onKeyDown: (event) => {
              if (event.nativeEvent && event.nativeEvent.isComposing) return
              if (event.key === 'Escape') {
                event.stopPropagation()
                onCancelEdit()
              }
              if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
                event.preventDefault()
                event.stopPropagation()
                onSaveEdit()
              }
            },
          },
          h('div', { className: 'todo-wb-edit-titleline' }, h(Tag, { tone: 'brand', icon: 'pencil' }, '编辑待办')),
          h(
            'div',
            { className: 'todo-wb-edit-fields' },
            h('input', {
              className: 'todo-wb-input todo-wb-edit-title',
              value: draft.title,
              maxLength: 200,
              autoFocus: true,
              'aria-label': '待办内容',
              placeholder: '要做什么？',
              onChange: (event) => onChangeDraft({ title: event.target.value }),
            }),
            h(
              'div',
              { className: 'todo-wb-edit-grid' },
              h(Select, {
                id: 'todo-wb-edit-category',
                label: '分类',
                value: draft.category,
                className: 'todo-wb-select--editcat',
                options: categoryOptions.map((item) => ({ value: item, label: item })),
                onChange: (value) => onChangeDraft({ category: value }),
              }),
              h(Select, {
                id: 'todo-wb-edit-priority',
                label: '优先级',
                value: draft.priority,
                className: 'todo-wb-select--editprio',
                options: PRIORITIES.map((item) => ({ value: item.key, label: `优先级 ${item.label}`, tone: item.tone })),
                onChange: (value) => onChangeDraft({ priority: value }),
              }),
              h(DatePicker, {
                id: 'todo-wb-edit-due',
                label: '截止日期',
                value: draft.dueDate,
                today,
                className: 'todo-wb-date--edit',
                onChange: (value) => onChangeDraft({ dueDate: value }),
              }),
              h('input', {
                className: 'todo-wb-input todo-wb-edit-tags',
                value: draft.tags,
                placeholder: '标签，用逗号分隔',
                'aria-label': '标签',
                onChange: (event) => onChangeDraft({ tags: event.target.value }),
              }),
            ),
            h('textarea', {
              className: 'todo-wb-textarea',
              value: draft.note,
              maxLength: 4000,
              rows: 3,
              placeholder: '备注（可选）：补充细节、链接或上下文',
              'aria-label': '备注',
              onChange: (event) => onChangeDraft({ note: event.target.value }),
            }),
            h(
              'div',
              { className: 'todo-wb-edit-actions' },
              h('span', { className: 'todo-wb-edit-hint' }, 'Ctrl / ⌘ + Enter 保存，Esc 取消'),
              h(Button, { variant: 'ghost', size: 'sm', disabled: Boolean(busy), onClick: onCancelEdit }, '取消'),
              h(Button, { variant: 'primary', size: 'sm', icon: 'save', loading: saving, disabled: Boolean(busy), onClick: onSaveEdit }, saving ? '保存中…' : '保存'),
            ),
          ),
        )
      }

      const done = todo.status === 'done'
      const tone = dueTone(todo, today)
      const priority = todo.priority || 'medium'
      const toggling = busy === `toggle:${todo.id}`
      const restoring = busy === `restore:${todo.id}`
      const deleting = busy === `delete:${todo.id}`
      return h(
        'div',
        {
          'data-todo-id': todo.id,
          className: cx('todo-wb-row', done && 'is-done', flash && 'is-flash'),
        },
        h(Check, {
          done,
          busy: Boolean(busy),
          label: done ? `恢复未完成：${todo.title}` : `标记完成：${todo.title}`,
          onToggle,
        }),
        h(
          'div',
          { className: 'todo-wb-row-main' },
          h(
            'div',
            { className: 'todo-wb-row-titleline' },
            h('span', { className: cx('todo-wb-row-title', done && 'is-done'), onDoubleClick: done ? undefined : onStartEdit }, todo.title),
            !done ? h(Tag, { tone: PRIORITY_TONE[priority] || 'neutral', icon: 'flag', title: `优先级：${PRIORITY_LABEL[priority] || '中'}` }, PRIORITY_LABEL[priority] || '中') : null,
            !done && !hideDue && todo.dueDate ? h(Tag, { tone, icon: 'calendar', title: `截止日期：${todo.dueDate}` }, dueLabel(todo, today)) : null,
          ),
          h(
            'div',
            { className: 'todo-wb-row-meta' },
            h('span', { className: 'todo-wb-meta-item' }, h(Icon, { name: 'folder', size: 16 }), todo.category || '其他'),
            (todo.tags || []).map((tag) => h('span', { key: tag, className: 'todo-wb-meta-hash' }, `#${tag}`)),
            todo.source === 'agent' ? h(Tag, { tone: 'brand', icon: 'message-square', title: '这条是从对话里记录的' }, '对话') : null,
            done && todo.completedAt ? h('span', { className: 'todo-wb-meta-item' }, h(Icon, { name: 'clock', size: 16 }), `${completedLabel(todo.completedAt)} 完成`) : null,
          ),
          todo.note ? h('div', { className: 'todo-wb-row-note', title: todo.note }, todo.note) : null,
        ),
        h(
          'div',
          { className: 'todo-wb-row-actions' },
          done
            ? h(Button, { variant: 'ghost', size: 'sm', icon: 'rotate-ccw', loading: restoring, disabled: Boolean(busy), title: '撤回为未完成', onClick: onRestore }, restoring ? '恢复中…' : '恢复')
            : h(Button, { variant: 'ghost', size: 'sm', icon: 'check', loading: toggling, disabled: Boolean(busy), title: '标记为已完成', onClick: onComplete }, toggling ? '完成中…' : '完成'),
          h(Button, { variant: 'ghost', size: 'sm', icon: 'pencil', disabled: Boolean(busy), title: '编辑', onClick: onStartEdit }, '编辑'),
          h(Button, { variant: 'row-danger', size: 'sm', icon: 'trash', loading: deleting, disabled: Boolean(busy), title: confirmDelete ? '确认删除' : '删除', onClick: onDelete }, deleting ? '删除中…' : '删除'),
        ),
      )
    }

    function TodoPanel() {
      const [data, setData] = useState(null)
      const [loadError, setLoadError] = useState('')
      const [notice, setNotice] = useState(null)
      const [busy, setBusy] = useState('')
      const [tab, setTab] = useState('all')
      const [query, setQuery] = useState('')
      const [categoryFilter, setCategoryFilter] = useState('all')
      const [expandedAdd, setExpandedAdd] = useState(false)
      const [draft, setDraft] = useState({ title: '', note: '', category: '工作', priority: 'medium', dueDate: '', tags: '' })
      const [editingId, setEditingId] = useState('')
      const [editDraft, setEditDraft] = useState({ title: '', note: '', category: '其他', priority: 'medium', dueDate: '', tags: '' })
      const [confirmDelete, setConfirmDelete] = useState('')
      const [confirmClear, setConfirmClear] = useState(false)
      const [flashId, setFlashId] = useState('')
      const [calendarMonth, setCalendarMonth] = useState(() => todayKey().slice(0, 7))
      const [selectedDate, setSelectedDate] = useState(() => todayKey())
      const [indicator, setIndicator] = useState({ left: 0, width: 0 })

      const titleRef = useRef(null)
      const busyRef = useRef('')
      const confirmTimer = useRef(null)
      const clearTimer = useRef(null)
      const silentFailRef = useRef(0)
      const loadedRef = useRef(false)
      const prevIdsRef = useRef(new Set())
      const editBaselineRef = useRef('')
      const calendarInitRef = useRef(false)
      const tabsRef = useRef(null)
      const tabRefs = useRef([])
      useEffect(() => {
        busyRef.current = busy
      }, [busy])
      useEffect(
        () => () => {
          if (confirmTimer.current) clearTimeout(confirmTimer.current)
          if (clearTimer.current) clearTimeout(clearTimer.current)
        },
        [],
      )

      const refresh = useCallback(async (options) => {
        const silent = Boolean(options && options.silent)
        try {
          const next = await request('/todo-workbench/state')
          setData(next)
          setLoadError('')
          silentFailRef.current = 0
          if (loadedRef.current) {
            const fresh = next.todos.filter((todo) => !prevIdsRef.current.has(todo.id) && todo.source === 'agent')
            if (fresh.length > 0) {
              setNotice({ tone: 'ok', text: `对话里新增 ${fresh.length} 条待办。` })
              setFlashId(fresh[0].id)
            }
          }
          loadedRef.current = true
          prevIdsRef.current = new Set(next.todos.map((todo) => todo.id))
          return true
        } catch (error) {
          if (silent) {
            silentFailRef.current += 1
            if (silentFailRef.current >= 3) setLoadError(msgOf(error))
          } else {
            setLoadError(msgOf(error))
          }
          return false
        }
      }, [])

      useEffect(() => {
        refresh()
        const timer = setInterval(() => {
          if (busyRef.current) return
          if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return
          refresh({ silent: true })
        }, 8000)
        const onFocus = () => {
          if (!busyRef.current) refresh({ silent: true })
        }
        window.addEventListener('focus', onFocus)
        return () => {
          clearInterval(timer)
          window.removeEventListener('focus', onFocus)
        }
      }, [refresh])

      useEffect(() => {
        if (!notice) return undefined
        const timer = setTimeout(() => setNotice(null), 4200)
        return () => clearTimeout(timer)
      }, [notice])

      useEffect(() => {
        if (!flashId) return undefined
        const el = typeof document !== 'undefined' ? document.querySelector(`[data-todo-id="${flashId}"]`) : null
        if (el && typeof el.scrollIntoView === 'function') el.scrollIntoView({ block: 'center', behavior: 'smooth' })
        const timer = setTimeout(() => setFlashId(''), 2600)
        return () => clearTimeout(timer)
      }, [flashId])

      // 第一次拿到 Host 的「今天」后，把日历定位到当月与今天。
      useEffect(() => {
        if (calendarInitRef.current || !data || !data.today) return
        calendarInitRef.current = true
        setCalendarMonth(data.today.slice(0, 7))
        setSelectedDate(data.today)
      }, [data])

      // 页签滑动指示器：量当前选中项相对 .todo-wb-tabs 的位置与宽度。
      useEffect(() => {
        const measure = () => {
          const wrap = tabsRef.current
          const list = tabRefs.current || []
          const index = TABS.findIndex((item) => item.key === tab)
          const el = index >= 0 ? list[index] : null
          if (!wrap || !el || typeof wrap.getBoundingClientRect !== 'function') return
          let next
          if (typeof el.offsetLeft === 'number' && el.offsetWidth) {
            next = { left: el.offsetLeft, width: el.offsetWidth }
          } else {
            const wrapRect = wrap.getBoundingClientRect()
            const elRect = el.getBoundingClientRect()
            next = { left: elRect.left - wrapRect.left, width: elRect.width }
          }
          setIndicator((prev) => (prev && Math.abs(prev.left - next.left) < 0.5 && Math.abs(prev.width - next.width) < 0.5 ? prev : next))
        }
        measure()
        let observer = null
        if (typeof ResizeObserver === 'function' && tabsRef.current) {
          observer = new ResizeObserver(measure)
          observer.observe(tabsRef.current)
        }
        if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
          window.addEventListener('resize', measure)
          return () => {
            window.removeEventListener('resize', measure)
            if (observer) observer.disconnect()
          }
        }
        return () => {
          if (observer) observer.disconnect()
        }
      }, [tab, data, query, categoryFilter])

      const setDraftField = (patch) => setDraft((current) => ({ ...current, ...patch }))
      const setEditField = (patch) => setEditDraft((current) => ({ ...current, ...patch }))

      const applyPayload = (payload) => {
        if (payload && payload.state) setData(payload.state)
        else refresh({ silent: true })
      }

      const flashConfirmDelete = (id) => {
        setConfirmDelete(id)
        if (confirmTimer.current) clearTimeout(confirmTimer.current)
        confirmTimer.current = setTimeout(() => setConfirmDelete(''), 5000)
      }

      const closeDeleteConfirm = () => {
        if (confirmTimer.current) clearTimeout(confirmTimer.current)
        setConfirmDelete('')
      }

      const submitAdd = async () => {
        const title = draft.title.trim()
        if (!title || busy) return
        setBusy('add')
        setNotice(null)
        try {
          const payload = await post('/todo-workbench/add', {
            title,
            note: draft.note,
            category: draft.category,
            priority: draft.priority,
            dueDate: draft.dueDate,
            tags: splitTags(draft.tags),
          })
          applyPayload(payload)
          if (payload.duplicate) {
            setNotice({ tone: 'warn', text: '已有同名未完成待办，没有重复添加。' })
          } else {
            setNotice({ tone: 'ok', text: `已添加「${title.length > 24 ? `${title.slice(0, 24)}…` : title}」。` })
            if (payload.todo && payload.todo.id) setFlashId(payload.todo.id)
          }
          setDraft((current) => ({ ...current, title: '', note: '', dueDate: '', tags: '' }))
          setExpandedAdd(false)
          if (titleRef.current) titleRef.current.focus()
        } catch (error) {
          setNotice({ tone: 'error', text: msgOf(error) })
        } finally {
          setBusy('')
        }
      }

      const startEdit = (todo) => {
        if (editingId && editingId !== todo.id) {
          const current = JSON.stringify(editDraft)
          if (current !== editBaselineRef.current) {
            setNotice({ tone: 'warn', text: '另一条待办还有未保存的修改，请先保存或取消。' })
            return
          }
        }
        const next = {
          title: todo.title,
          note: todo.note || '',
          category: todo.category || '其他',
          priority: todo.priority || 'medium',
          dueDate: todo.dueDate || '',
          tags: (todo.tags || []).join('、'),
        }
        setEditingId(todo.id)
        setEditDraft(next)
        editBaselineRef.current = JSON.stringify(next)
        setConfirmDelete('')
        setNotice(null)
      }

      const cancelEdit = () => {
        setEditingId('')
        editBaselineRef.current = ''
      }

      const saveEdit = async () => {
        if (!editingId || busy) return
        if (!editDraft.title.trim()) {
          setNotice({ tone: 'error', text: '待办内容不能为空。' })
          return
        }
        setBusy(`save:${editingId}`)
        try {
          const payload = await post('/todo-workbench/update', {
            id: editingId,
            data: {
              title: editDraft.title,
              note: editDraft.note,
              category: editDraft.category,
              priority: editDraft.priority,
              dueDate: editDraft.dueDate,
              tags: splitTags(editDraft.tags),
            },
          })
          applyPayload(payload)
          setEditingId('')
          editBaselineRef.current = ''
          setNotice({ tone: 'ok', text: '已保存修改。' })
        } catch (error) {
          setNotice({ tone: 'error', text: msgOf(error) })
        } finally {
          setBusy('')
        }
      }

      const toggleTodo = async (todo) => {
        if (busy) return
        const done = todo.status !== 'done'
        setBusy(`toggle:${todo.id}`)
        try {
          const payload = await post('/todo-workbench/complete', { id: todo.id, done })
          applyPayload(payload)
          if (done) setNotice({ tone: 'ok', text: `完成了「${todo.title.length > 20 ? `${todo.title.slice(0, 20)}…` : todo.title}」。` })
          else setNotice({ tone: 'ok', text: `已恢复「${todo.title.length > 20 ? `${todo.title.slice(0, 20)}…` : todo.title}」为未完成。` })
        } catch (error) {
          setNotice({ tone: 'error', text: msgOf(error) })
        } finally {
          setBusy('')
        }
      }

      const restoreTodo = async (todo) => {
        if (busy) return
        setBusy(`restore:${todo.id}`)
        setNotice(null)
        try {
          const payload = await post('/todo-workbench/complete', { id: todo.id, done: false })
          applyPayload(payload)
          setNotice({ tone: 'ok', text: `已恢复「${todo.title.length > 20 ? `${todo.title.slice(0, 20)}…` : todo.title}」为未完成。` })
        } catch (error) {
          setNotice({ tone: 'error', text: msgOf(error) })
        } finally {
          setBusy('')
        }
      }

      const deleteTodo = async (todo) => {
        if (busy) return
        if (confirmDelete !== todo.id) {
          flashConfirmDelete(todo.id)
          return
        }
        setBusy(`delete:${todo.id}`)
        setConfirmDelete('')
        try {
          const payload = await post('/todo-workbench/delete', { id: todo.id })
          applyPayload(payload)
          if (editingId === todo.id) cancelEdit()
          setNotice({ tone: 'ok', text: `已删除「${todo.title}」。` })
        } catch (error) {
          setNotice({ tone: 'error', text: msgOf(error) })
        } finally {
          setBusy('')
        }
      }

      const flashClearConfirm = () => {
        setConfirmClear(true)
        if (clearTimer.current) clearTimeout(clearTimer.current)
        clearTimer.current = setTimeout(() => setConfirmClear(false), 5000)
      }

      const closeClearConfirm = () => {
        if (clearTimer.current) clearTimeout(clearTimer.current)
        setConfirmClear(false)
      }

      const clearCompleted = async () => {
        if (busy) return
        if (!confirmClear) {
          flashClearConfirm()
          return
        }
        if (clearTimer.current) clearTimeout(clearTimer.current)
        setBusy('clear')
        setConfirmClear(false)
        try {
          const payload = await post('/todo-workbench/clear-completed', {})
          applyPayload(payload)
          setNotice({ tone: 'ok', text: payload.removed > 0 ? `已清理 ${payload.removed} 条已完成待办。` : '没有已完成的待办需要清理。' })
        } catch (error) {
          setNotice({ tone: 'error', text: msgOf(error) })
        } finally {
          setBusy('')
        }
      }

      const today = (data && data.today) || todayKey()
      const weekEnd = useMemo(() => endOfWeek(today), [today])
      const todos = useMemo(() => (data && Array.isArray(data.todos) ? data.todos : []), [data])
      const stats = (data && data.stats) || { open: 0, today: 0, week: 0, overdue: 0, done: 0, total: 0 }
      const categories = data && Array.isArray(data.categories) ? data.categories : ['工作', '生活', '学习', '其他']

      const calendarCells = useMemo(() => buildMonthCells(calendarMonth, today), [calendarMonth, today])
      const todosByDate = useMemo(() => {
        const map = new Map()
        for (const todo of todos) {
          if (!todo.dueDate) continue
          const list = map.get(todo.dueDate) || []
          list.push(todo)
          map.set(todo.dueDate, list)
        }
        for (const [key, list] of map) map.set(key, list.slice().sort(sortDayTodos))
        return map
      }, [todos])
      const monthTodos = useMemo(
        () => todos.filter((todo) => todo.dueDate && todo.dueDate.slice(0, 7) === calendarMonth),
        [todos, calendarMonth],
      )
      const monthOpen = monthTodos.filter((todo) => todo.status === 'open').length
      const selectedTodos = todosByDate.get(selectedDate) || []

      const goMonth = (delta) => {
        const next = shiftMonthKey(calendarMonth, delta)
        setCalendarMonth(next)
        setSelectedDate(next === today.slice(0, 7) ? today : `${next}-01`)
      }
      const goToday = () => {
        setCalendarMonth(today.slice(0, 7))
        setSelectedDate(today)
      }
      const selectCalendarDate = (key) => {
        setSelectedDate(key)
        if (key.slice(0, 7) !== calendarMonth) setCalendarMonth(key.slice(0, 7))
      }
      const addOnDate = (key) => {
        const { m, d } = parseKey(key)
        setDraft((current) => ({ ...current, dueDate: key }))
        setExpandedAdd(false)
        setNotice({ tone: 'ok', text: `截止日期已设为 ${m}月${d}日，在上方输入内容后回车即可。` })
        if (titleRef.current) titleRef.current.focus()
      }

      const renderTodoRow = (todo, hideDue) =>
        h(TodoRow, {
          key: todo.id,
          todo,
          today,
          categories,
          busy,
          flash: flashId === todo.id,
          editing: editingId === todo.id,
          draft: editDraft,
          confirmDelete: confirmDelete === todo.id,
          onStartEdit: () => startEdit(todo),
          onCancelEdit: cancelEdit,
          onChangeDraft: setEditField,
          onSaveEdit: () => saveEdit(),
          onToggle: () => toggleTodo(todo),
          onComplete: () => toggleTodo(todo),
          onRestore: () => restoreTodo(todo),
          onDelete: () => deleteTodo(todo),
          hideDue,
        })

      const undatedOpen = useMemo(
        () => todos.filter((todo) => !todo.dueDate && todo.status === 'open').slice().sort(sortDayTodos),
        [todos],
      )

      const renderCalendar = () => {
        const selectedOpen = selectedTodos.filter((todo) => todo.status === 'open').length
        const selectedDone = selectedTodos.filter((todo) => todo.status === 'done').length
        return h(
          'div',
          { className: 'todo-wb-cal-wrap' },
          h(
            'div',
            { className: 'todo-wb-cal-layout' },
            h(
              'section',
              { className: 'todo-wb-card todo-wb-cal-card', 'aria-label': '月历' },
              h(
                'div',
                { className: 'todo-wb-cal-head' },
                h(
                  'div',
                  { className: 'todo-wb-cal-nav' },
                  h('button', { type: 'button', className: 'todo-wb-iconbtn', onClick: () => goMonth(-1), 'aria-label': '上个月', title: '上个月' }, h(Icon, { name: 'chevron-left', size: 16 })),
                  h('div', { className: 'todo-wb-cal-title' }, monthTitleOf(calendarMonth)),
                  h('button', { type: 'button', className: 'todo-wb-iconbtn', onClick: () => goMonth(1), 'aria-label': '下个月', title: '下个月' }, h(Icon, { name: 'chevron-right', size: 16 })),
                  h(Button, { variant: 'ghost', size: 'sm', icon: 'calendar', onClick: goToday }, '回到今天'),
                ),
                h(
                  'div',
                  { className: 'todo-wb-cal-summary' },
                  monthTodos.length === 0
                    ? '这个月还没有带截止日期的待办'
                    : `本月 ${monthOpen} 条未完成${monthTodos.length > monthOpen ? ` · ${monthTodos.length - monthOpen} 条已完成` : ''}`,
                ),
              ),
              h('div', { className: 'todo-wb-cal-weekdays' }, WEEKDAYS.map((label) => h('div', { key: label, className: 'todo-wb-cal-weekday' }, label))),
              h(
                'div',
                { className: 'todo-wb-cal-grid' },
                calendarCells.map((cell) => {
                  const items = todosByDate.get(cell.key) || []
                  const selected = cell.key === selectedDate
                  return h(
                    'button',
                    {
                      key: cell.key,
                      type: 'button',
                      onClick: () => selectCalendarDate(cell.key),
                      'aria-label': `${cell.key}，${items.length} 条待办`,
                      'aria-pressed': selected,
                      className: cx('todo-wb-cal-cell', selected && 'is-selected', cell.isToday && 'is-today', !cell.inMonth && 'is-out'),
                    },
                    h(
                      'span',
                      { className: 'todo-wb-cal-dayrow' },
                      h('span', { className: 'todo-wb-cal-day' }, String(cell.day)),
                      items.length > 0 ? h('span', { className: 'todo-wb-cal-count' }, String(items.length)) : null,
                    ),
                    items.slice(0, 2).map((todo) =>
                      h(
                        'span',
                        {
                          key: todo.id,
                          title: todo.title,
                          className: cx(
                            'todo-wb-cal-chip',
                            todo.status === 'done' && 'is-done',
                            todo.status !== 'done' && (todo.priority === 'high' || todo.dueDate < today) && 'is-urgent',
                          ),
                        },
                        todo.title,
                      ),
                    ),
                    items.length > 2 ? h('span', { className: 'todo-wb-cal-more' }, `+${items.length - 2}`) : null,
                  )
                }),
              ),
            ),
            h(
              'section',
              { className: 'todo-wb-card todo-wb-cal-side' },
              h(
                'div',
                { className: 'todo-wb-cal-side-head' },
                h(
                  'div',
                  null,
                  h('div', { className: 'todo-wb-cal-side-title' }, `${Number(selectedDate.slice(5, 7))}月${Number(selectedDate.slice(8, 10))}日 周${weekdayName(selectedDate)}`),
                  h(
                    'div',
                    { className: 'todo-wb-cal-side-sub' },
                    selectedTodos.length === 0 ? '这天没有待办' : `${selectedOpen} 条未完成 · ${selectedDone} 条已完成`,
                  ),
                ),
                h(Button, { variant: 'secondary', size: 'sm', icon: 'plus', onClick: () => addOnDate(selectedDate), title: '把上方快速添加的截止日期设为这天' }, '在这天添加'),
              ),
              selectedTodos.length === 0
                ? h('div', { className: 'todo-wb-cal-empty' }, h(Icon, { name: 'calendar', size: 20 }), h('span', null, '点日期可以查看当天待办，也可以点「在这天添加」。'))
                : h('div', { className: 'todo-wb-list todo-wb-flush-list' }, selectedTodos.map((todo) => renderTodoRow(todo, true))),
            ),
          ),
          undatedOpen.length > 0
            ? h(
                'section',
                { className: 'todo-wb-card todo-wb-undated' },
                h(
                  'div',
                  { className: 'todo-wb-undated-head' },
                  h('h2', { className: 'todo-wb-section-title' }, '未安排日期'),
                  h('div', { className: 'todo-wb-card-sub' }, `还有 ${undatedOpen.length} 条没设截止日期，点「编辑」补上日期就会出现在日历里。`),
                ),
                h('div', { className: 'todo-wb-list todo-wb-flush-list' }, undatedOpen.map((todo) => renderTodoRow(todo, true))),
              )
            : null,
        )
      }

      const visible = useMemo(() => {
        let list = todos
        if (tab === 'done') list = list.filter((todo) => todo.status === 'done')
        else if (tab === 'today') list = list.filter((todo) => todo.status === 'open' && todo.dueDate && todo.dueDate <= today)
        else if (tab === 'week') list = list.filter((todo) => todo.status === 'open' && todo.dueDate && todo.dueDate <= weekEnd)
        else list = list.filter((todo) => todo.status === 'open')
        if (categoryFilter !== 'all') list = list.filter((todo) => (todo.category || '其他') === categoryFilter)
        const q = query.trim().toLowerCase()
        if (q) {
          list = list.filter((todo) =>
            [todo.title, todo.note, todo.category, ...(todo.tags || [])]
              .join('\n')
              .toLowerCase()
              .includes(q),
          )
        }
        return list
      }, [todos, tab, today, weekEnd, categoryFilter, query])

      const groups = useMemo(() => {
        if (tab === 'done') return visible.length ? [{ key: 'done', label: GROUP_LABEL.done, items: visible }] : []
        const order = tab === 'all' ? ['overdue', 'today', 'week', 'later', 'none'] : tab === 'today' ? ['overdue', 'today'] : ['overdue', 'today', 'week']
        return order
          .map((key) => ({ key, label: GROUP_LABEL[key], items: visible.filter((todo) => todo.bucket === key) }))
          .filter((group) => group.items.length > 0)
      }, [visible, tab])

      const tabCount = {
        all: stats.open,
        today: stats.overdue + stats.today,
        week: stats.overdue + stats.today + stats.week,
        calendar: monthOpen,
        done: stats.done,
      }
      const filteredActive = Boolean(query.trim()) || categoryFilter !== 'all'
      const categoryOptions = categoryFilter === 'all' || categories.includes(categoryFilter) ? categories : categories.concat([categoryFilter])

      const dayLine = data
        ? `${Number(today.slice(5, 7))}月${Number(today.slice(8, 10))}日 周${weekdayName(today)}`
        : ''

      const onTabKeyDown = (event, index) => {
        let next = -1
        if (event.key === 'ArrowRight') next = (index + 1) % TABS.length
        else if (event.key === 'ArrowLeft') next = (index - 1 + TABS.length) % TABS.length
        else if (event.key === 'Home') next = 0
        else if (event.key === 'End') next = TABS.length - 1
        if (next < 0) return
        event.preventDefault()
        const target = TABS[next]
        setTab(target.key)
        setConfirmClear(false)
        const el = tabRefs.current[next]
        if (el && typeof el.focus === 'function') el.focus()
      }

      // ---- 顶部信息条
      const topbar = h(
        'header',
        { className: 'todo-wb-topbar' },
        h(
          'div',
          { className: 'todo-wb-topbar-inner' },
          h('div', { className: 'todo-wb-brandmark' }, h(TodoIcon, { size: 20 })),
          h(
            'nav',
            { className: 'todo-wb-breadcrumb', 'aria-label': '面包屑' },
            h('span', { className: 'todo-wb-breadcrumb-root' }, '个人工作台'),
            h(Icon, { name: 'chevron-right', size: 16 }),
            h('span', { className: 'todo-wb-breadcrumb-current' }, '待办事项'),
          ),
          h('span', { className: 'todo-wb-topbar-spacer' }),
          dayLine ? h('span', { className: 'todo-wb-daychip' }, h(Icon, { name: 'calendar', size: 16 }), dayLine) : null,
          h(
            Button,
            {
              variant: 'secondary',
              size: 'sm',
              icon: 'refresh',
              loading: busy === 'refresh',
              disabled: Boolean(busy),
              title: '刷新',
              onClick: async () => {
                setBusy('refresh')
                try {
                  const ok = await refresh()
                  if (ok) setNotice({ tone: 'ok', text: '已刷新。' })
                } finally {
                  setBusy('')
                }
              },
            },
            busy === 'refresh' ? '刷新中…' : '刷新',
          ),
        ),
      )

      // ---- 页面标题
      const hero = h(
        'div',
        { className: 'todo-wb-hero' },
        h('h1', { className: 'todo-wb-h1' }, '待办事项'),
        h('p', { className: 'todo-wb-sub' }, '把要做的事放在这里；对话里让我记录待办，也会自动出现在清单里。'),
      )

      // ---- 空状态
      const emptyKind =
        tab === 'done'
          ? 'done'
          : filteredActive
            ? 'filtered'
            : tab === 'all'
              ? stats.open === 0 && stats.done > 0
                ? 'open'
                : 'none'
              : 'view'
      const emptyCopy =
        emptyKind === 'done'
          ? {
              icon: 'check-circle',
              tone: 'neutral',
              title: '还没有已完成的待办',
              desc: '完成一条待办后，它会出现在这里。',
              cta: '查看未完成待办',
              ctaIcon: 'list',
              ctaVariant: 'ghost',
              onCta: () => {
                setTab('all')
                setConfirmClear(false)
              },
            }
          : emptyKind === 'open'
            ? {
                icon: 'check-circle',
                tone: 'success',
                title: '没有未完成的待办',
                desc: `已完成 ${stats.done} 条，可以在「已完成」页签查看。`,
                cta: '查看已完成',
                ctaIcon: 'check-circle',
                ctaVariant: 'secondary',
                onCta: () => {
                  setTab('done')
                  setConfirmClear(false)
                },
              }
            : emptyKind === 'filtered'
              ? {
                  icon: 'search',
                  tone: 'neutral',
                  title: '没有符合条件的待办',
                  desc: '换个关键词或分类试试。',
                  cta: '清除筛选',
                  ctaIcon: 'x',
                  ctaVariant: 'secondary',
                  onCta: () => {
                    setQuery('')
                    setCategoryFilter('all')
                    setConfirmClear(false)
                  },
                }
              : emptyKind === 'view'
                ? {
                    icon: 'list',
                    tone: 'neutral',
                    title: '没有符合条件的待办',
                    desc: '当前视图没有待办，可以看看全部未完成。',
                    cta: '查看全部未完成',
                    ctaIcon: 'list',
                    ctaVariant: 'secondary',
                    onCta: () => {
                      setTab('all')
                      setConfirmClear(false)
                    },
                  }
                : {
                  icon: 'inbox',
                  tone: 'brand',
                  title: '还没有待办',
                  desc: '在上面输入一件事，回车就能添加；也可以在对话里直接对我说「记一条待办：…」。',
                  cta: '添加第一条待办',
                  ctaIcon: 'plus',
                  ctaVariant: 'primary',
                  onCta: () => {
                    const el = titleRef.current
                    if (el && typeof el.focus === 'function') el.focus()
                    if (el && typeof el.scrollIntoView === 'function') el.scrollIntoView({ block: 'center', behavior: 'smooth' })
                  },
                }
      const emptyCard = h(
        'div',
        { className: 'todo-wb-card todo-wb-empty-card' },
        h(EmptyState, {
          icon: emptyCopy.icon,
          tone: emptyCopy.tone,
          title: emptyCopy.title,
          desc: emptyCopy.desc,
          action: h(Button, { variant: emptyCopy.ctaVariant, icon: emptyCopy.ctaIcon, onClick: emptyCopy.onCta }, emptyCopy.cta),
        }),
      )

      // ---- 加载 / 错误（尚未拿到 state）
      const errorCard = h(
        'div',
        { className: 'todo-wb-card todo-wb-state-card' },
        h(EmptyState, {
          icon: 'wifi-off',
          tone: 'warning',
          title: '待办加载失败',
          desc: '未能读取本机待办数据，请稍后重试。',
          action: h(Button, { variant: 'primary', icon: 'refresh', onClick: () => refresh() }, '重试'),
        }),
        loadError ? h('div', { className: 'todo-wb-error-detail' }, `面板接口暂时不可用：${loadError}`) : null,
      )

      // ---- KPI
      const kpiRow = h(
        'div',
        { key: 'kpis', className: 'todo-wb-kpis' },
        h(StatCard, { label: '待办中', value: stats.open, icon: 'list', tone: 'brand', sub: '全部未完成待办' }),
        h(StatCard, { label: '今天到期', value: stats.today, icon: 'calendar', tone: 'warning', sub: '今天需要处理' }),
        h(StatCard, {
          label: '逾期',
          value: stats.overdue,
          icon: 'alert-triangle',
          tone: stats.overdue > 0 ? 'danger' : 'neutral',
          sub: stats.overdue > 0 ? '已超过截止日期' : '没有逾期任务',
        }),
        h(StatCard, { label: '已完成', value: stats.done, icon: 'check-circle', tone: 'success', sub: '累计完成' }),
      )

      // ---- 新增表单卡
      const addCard = h(
        'section',
        { key: 'add', className: 'todo-wb-card todo-wb-add', 'aria-label': '添加待办' },
        h(
          'div',
          { className: 'todo-wb-add-head' },
          h('div', { className: 'todo-wb-tile' }, h(Icon, { name: 'plus', size: 20 })),
          h(
            'div',
            { className: 'todo-wb-add-heading' },
            h('h2', { className: 'todo-wb-section-title' }, '添加待办'),
            h('p', { className: 'todo-wb-card-sub' }, '回车快速添加。也可以直接对我说「记一条待办：……」。'),
          ),
        ),
        h(
          'div',
          { className: 'todo-wb-add-row' },
          h('input', {
            ref: titleRef,
            className: 'todo-wb-input todo-wb-add-input',
            value: draft.title,
            maxLength: 200,
            placeholder: '要做什么？例如：周五前把报价单发给王总',
            'aria-label': '新待办内容',
            onChange: (event) => setDraftField({ title: event.target.value }),
            onKeyDown: (event) => {
              if (event.key === 'Enter' && !(event.nativeEvent && event.nativeEvent.isComposing)) {
                event.preventDefault()
                submitAdd()
              }
            },
          }),
          h(Select, {
            id: 'todo-wb-add-category',
            label: '分类',
            value: draft.category,
            className: 'todo-wb-select--category',
            options: categories.map((item) => ({ value: item, label: item })),
            onChange: (value) => setDraftField({ category: value }),
          }),
          h(Select, {
            id: 'todo-wb-add-priority',
            label: '优先级',
            value: draft.priority,
            className: 'todo-wb-select--priority',
            options: PRIORITIES.map((item) => ({ value: item.key, label: `优先级 ${item.label}`, tone: item.tone })),
            onChange: (value) => setDraftField({ priority: value }),
          }),
          h(DatePicker, {
            id: 'todo-wb-add-due',
            label: '截止日期',
            value: draft.dueDate,
            today,
            className: 'todo-wb-date--add',
            onChange: (value) => setDraftField({ dueDate: value }),
          }),
          h(
            Button,
            {
              variant: 'primary',
              icon: 'plus',
              loading: busy === 'add',
              disabled: !draft.title.trim() || Boolean(busy),
              onClick: submitAdd,
            },
            busy === 'add' ? '添加中…' : '添加',
          ),
          h(
            Button,
            {
              variant: 'ghost',
              icon: 'sliders',
              ariaExpanded: expandedAdd,
              ariaControls: 'todo-wb-add-extra',
              onClick: () => setExpandedAdd((value) => !value),
            },
            expandedAdd ? '收起' : '备注 / 标签',
          ),
        ),
        expandedAdd
          ? h(
              'div',
              { id: 'todo-wb-add-extra', className: 'todo-wb-add-extra' },
              h('textarea', {
                className: 'todo-wb-textarea',
                value: draft.note,
                rows: 2,
                maxLength: 4000,
                placeholder: '备注（可选）',
                'aria-label': '新待办备注',
                onChange: (event) => setDraftField({ note: event.target.value }),
              }),
              h('input', {
                className: 'todo-wb-input',
                value: draft.tags,
                placeholder: '标签：客户、报价',
                'aria-label': '新待办标签',
                onChange: (event) => setDraftField({ tags: event.target.value }),
              }),
            )
          : null,
      )

      // ---- 行内反馈（贴近触发点，位于新增表单下方 / 列表上方）
      const noticeTone = notice ? (notice.tone === 'ok' ? 'success' : notice.tone === 'warn' ? 'warning' : 'danger') : 'info'
      const feedback =
        notice || (data && data.warning) || loadError
          ? h(
              'div',
              { key: 'feedback', className: 'todo-wb-notices' },
              notice ? h(Alert, { key: 'notice', tone: noticeTone }, notice.text) : null,
              data && data.warning ? h(Alert, { key: 'warning', tone: 'warning' }, data.warning) : null,
              loadError
                ? h(
                    Alert,
                    {
                      key: 'error',
                      tone: 'danger',
                      action: h(Button, { variant: 'secondary', size: 'sm', icon: 'refresh', onClick: () => refresh() }, '重试'),
                    },
                    `面板接口暂时不可用：${loadError}`,
                  )
                : null,
            )
          : null

      // ---- 页签 + 搜索 / 筛选工具条
      const tabbar = h(
        'div',
        { key: 'tabs', className: 'todo-wb-tabbar' },
        h(
          'div',
          { className: 'todo-wb-tabs', role: 'tablist', 'aria-label': '待办视图', ref: tabsRef },
          TABS.map((item, index) => {
            const active = item.key === tab
            const count = tabCount[item.key] || 0
            return h(
              'button',
              {
                key: item.key,
                type: 'button',
                role: 'tab',
                id: `todo-wb-tab-${item.key}`,
                'aria-selected': active,
                'aria-controls': 'todo-wb-panel',
                tabIndex: active ? 0 : -1,
                title: item.hint || undefined,
                className: cx('todo-wb-tab', active && 'is-active'),
                ref: (el) => {
                  tabRefs.current[index] = el
                },
                onClick: () => {
                  setTab(item.key)
                  setConfirmClear(false)
                },
                onKeyDown: (event) => onTabKeyDown(event, index),
              },
              h('span', { className: 'todo-wb-tab-label' }, item.label),
              count > 0 ? h('span', { className: 'todo-wb-tab-badge' }, String(count)) : null,
            )
          }),
          h('span', { className: 'todo-wb-tab-indicator', 'aria-hidden': true, style: { width: indicator.width || 0, transform: `translateX(${indicator.left || 0}px)` } }),
        ),
        h(
          'div',
          { className: 'todo-wb-tab-tools' },
          tab === 'calendar'
            ? h('span', { className: 'todo-wb-tab-hint' }, h(Icon, { name: 'calendar', size: 16 }), '点日期查看当天待办')
            : [
                h(
                  'div',
                  { key: 'search', className: 'todo-wb-search' },
                  h(Icon, { name: 'search', size: 16 }),
                  h('input', {
                    className: 'todo-wb-input todo-wb-search-input',
                    value: query,
                    placeholder: '搜索待办',
                    'aria-label': '搜索待办',
                    onChange: (event) => {
                      setQuery(event.target.value)
                      setConfirmClear(false)
                    },
                  }),
                ),
                h(Select, {
                  key: 'filter',
                  id: 'todo-wb-filter-category',
                  label: '按分类过滤',
                  value: categoryFilter,
                  className: 'todo-wb-select--filter',
                  options: [{ value: 'all', label: '全部分类' }].concat(categoryOptions.map((item) => ({ value: item, label: item }))),
                  onChange: (value) => {
                    setCategoryFilter(value)
                    setConfirmClear(false)
                  },
                }),
                tab === 'done' && stats.done > 0
                  ? h(
                      Button,
                      {
                        key: 'clear',
                        variant: 'danger-ghost',
                        size: 'sm',
                        icon: 'trash',
                        disabled: busy === 'clear',
                        title: '清理所有已完成的待办（不受搜索和分类筛选影响）',
                        onClick: clearCompleted,
                      },
                      '清理全部已完成',
                    )
                  : null,
              ],
        ),
      )

      // ---- 列表主体
      const panelBody =
        tab === 'calendar'
          ? renderCalendar()
          : groups.length === 0
            ? emptyCard
            : groups.map((group) =>
                h(
                  'section',
                  { key: group.key, className: 'todo-wb-group' },
                  h(
                    'div',
                    { className: 'todo-wb-group-head' },
                    h('span', { className: `todo-wb-group-title${group.key === 'overdue' ? ' is-danger' : ''}` }, group.label),
                    h('span', { className: 'todo-wb-group-count todo-wb-num' }, String(group.items.length)),
                    h('span', { className: 'todo-wb-group-line', 'aria-hidden': true }),
                  ),
                  group.key === 'done'
                    ? h('div', { className: 'todo-wb-group-hint' }, '已完成的待办可以点「恢复」或左侧圆圈，撤回为未完成。')
                    : null,
                  h('div', { className: 'todo-wb-card todo-wb-list' }, group.items.map((todo) => renderTodoRow(todo, false))),
                ),
              )

      // ---- 页脚
      const footer = h(
        'footer',
        { key: 'footer', className: 'todo-wb-footer' },
        h(
          'div',
          { className: 'todo-wb-foot-info' },
          h(Icon, { name: 'lock', size: 16 }),
          `共 ${stats.total} 条待办 · ${stats.open} 条未完成 · 数据在本机保存`,
        ),
        data && data.dataFile ? h('div', { className: 'todo-wb-foot-file' }, data.dataFile) : null,
      )

      // ---- 确认弹窗（删除单条 / 清理全部已完成）
      const deleteTarget = confirmDelete ? todos.find((todo) => todo.id === confirmDelete) : null
      const deleteModal = deleteTarget
        ? h(ConfirmDialog, {
            key: 'delete-modal',
            idPrefix: 'todo-wb-delete',
            icon: 'trash',
            title: '删除这条待办？',
            desc: `删除「${deleteTarget.title.length > 40 ? `${deleteTarget.title.slice(0, 40)}…` : deleteTarget.title}」后无法恢复。`,
            confirmLabel: '确认删除',
            busyLabel: '删除中…',
            busy: busy === `delete:${deleteTarget.id}`,
            onCancel: closeDeleteConfirm,
            onConfirm: () => deleteTodo(deleteTarget),
          })
        : null
      const clearModal =
        confirmClear && data
          ? h(ConfirmDialog, {
              key: 'clear-modal',
              idPrefix: 'todo-wb-clear',
              icon: 'trash',
              title: '清理全部已完成？',
              desc: `将清理 ${stats.done} 条已完成待办，操作不可恢复。`,
              confirmLabel: `确认清理全部（${stats.done}）`,
              busyLabel: '清理中…',
              busy: busy === 'clear',
              onCancel: closeClearConfirm,
              onConfirm: clearCompleted,
            })
          : null

      const content =
        data === null
          ? loadError
            ? errorCard
            : h(LoadingSkeleton)
          : [
              kpiRow,
              addCard,
              feedback,
              tabbar,
              h(
                'div',
                {
                  key: `panel-${tab}`,
                  id: 'todo-wb-panel',
                  role: 'tabpanel',
                  'aria-labelledby': `todo-wb-tab-${tab}`,
                  className: 'todo-wb-panel-anim',
                },
                panelBody,
              ),
              footer,
            ]

      return h(
        'div',
        { className: 'todo-wb-root' },
        h('style', null, CSS),
        topbar,
        h('div', { className: 'todo-wb-scroll' }, h('div', { className: 'todo-wb-page' }, hero, content)),
        deleteModal,
        clearModal,
      )
    }

    return {
      inject: ['slots'],
      apply(ctx) {
        // 左侧菜单栏入口（图标）与对应的主面板；id 必须与 main 的 key 一致。
        ctx.slots.inject('sidebar.panellist', () =>
          ctx.slots.register({ name: 'sidebar.panellist', id: 'todo-workbench', order: 8.5, label: () => '待办事项' }, TodoIcon),
        )
        ctx.slots.inject('main', () => ctx.slots.register({ name: 'main', key: 'todo-workbench' }, TodoPanel))
      },
    }
  },
})
