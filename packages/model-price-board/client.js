/**
 * Client half of @mindlink-ai/dsh-model-price-board.
 *
 * 左侧边栏注册「模型价格」入口（sidebar.panellist），主面板挂同名页面（main，key 必须一致）。
 * 面板只通过同源 /model-price/* 路由与 Host 通信，不依赖任何 @deepseek-ai Client 包。
 *
 * 数据由 Host 持久化；面板每 8 秒静默同步一次，所以在对话里让 Agent 改的价也会出现在表里。
 *
 * 视觉：按《Design System: 思链科技 MindLink v2.0》落地——
 *   - 单一品牌色 #3662EC，只用于交互元素；语义色只表达状态
 *   - 三层背景：页面 #F7F9FD / 卡片 #FFFFFF / 品牌区 #F5F8FF
 *   - Noto Sans SC（中文）+ Inter（英文 / 数字，tabular-nums）
 *   - 圆角 4/8/12/999；微蓝单层阴影；内联 SVG 图标（2px 描边，16/20/24）
 *   - 200ms ease-out 默认节奏；120ms 交互；尊重 prefers-reduced-motion
 *   - 不出现左侧装饰色条、emoji 功能图标、9/10/11px 字号
 *
 * 布局要点：DSH 的主面板容器是 overflow:hidden 的 flex 列，面板必须自己撑满并内部滚动：
 * 外层 flex:1 + min-height:0 + overflow:hidden，内层 overflow:auto + scrollbar-gutter:stable。
 * 顶部 64px 信息条固定；页头、KPI、用量输入与结果表格在内部滚动，结果筛选条吸顶。
 *
 * 业务逻辑（日成本公式、过滤排序、改价、快照、8 秒静默同步）与 Host 接口保持不变；
 * 本次只重做视觉、组件结构与交互反馈。
 */

window.__ModuleLoader__.load({
  id: '@mindlink-ai/dsh-model-price-board',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useCallback, useEffect, useMemo, useRef, useState } = React

    const CSS = `
.mpb-root {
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
.mpb-root *, .mpb-root *::before, .mpb-root *::after { box-sizing: border-box; }
.mpb-root button { font-family: inherit; }
.mpb-root input { font-family: inherit; }
.mpb-root ::selection { background: #D5DFFA; color: #0F1B3C; }
.mpb-root ::-webkit-scrollbar { width: 10px; height: 10px; }
.mpb-root ::-webkit-scrollbar-track { background: transparent; }
.mpb-root ::-webkit-scrollbar-thumb { background: #D5DFFA; border: 2px solid transparent; background-clip: content-box; border-radius: 999px; }
.mpb-root ::-webkit-scrollbar-thumb:hover { background: #ADBDED; border: 2px solid transparent; background-clip: content-box; }
.mpb-num { font-family: var(--du-font-mono); font-variant-numeric: tabular-nums; }
.mpb-flex-1 { flex: 1 1 auto; }
.mpb-sr-only { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0,0,0,0); white-space: nowrap; border: 0; }

/* ---------- Top bar (64px) ---------- */
.mpb-topbar { flex: none; height: 64px; background: var(--du-card-bg); border-bottom: 1px solid var(--du-line); display: flex; align-items: center; padding: 0 32px; }
.mpb-topbar-inner { width: 100%; max-width: 1240px; margin: 0 auto; display: flex; align-items: center; gap: 12px; min-width: 0; }
.mpb-brandmark { width: 30px; height: 30px; border-radius: 8px; background: linear-gradient(135deg, #3662EC 0%, #4A74F0 100%); color: #fff; display: inline-flex; align-items: center; justify-content: center; flex: none; box-shadow: 0 2px 6px rgba(54,98,236,.24); }
.mpb-breadcrumb { display: inline-flex; align-items: center; gap: 6px; font-size: 13px; color: var(--du-text-3); min-width: 0; white-space: nowrap; }
.mpb-breadcrumb-root { color: var(--du-text-3); font-weight: 400; }
.mpb-breadcrumb-current { color: var(--du-text-2); font-weight: 500; }
.mpb-breadcrumb svg { color: var(--du-text-4); }
.mpb-topbar-actions { display: flex; align-items: center; gap: 8px; flex: none; }

/* ---------- Scroll & page ---------- */
.mpb-scroll { flex: 1 1 auto; min-height: 0; overflow-y: auto; overflow-x: hidden; scrollbar-gutter: stable; }
.mpb-page { width: 100%; max-width: 1240px; margin: 0 auto; padding: 28px 32px 40px; }

/* ---------- Hero ---------- */
.mpb-hero { display: flex; align-items: flex-start; justify-content: space-between; gap: 24px; margin-bottom: 20px; animation: mpb-rise var(--du-dur-normal) var(--du-ease-out) backwards; }
.mpb-hero-main { min-width: 0; }
.mpb-h1 { margin: 0; font-family: var(--du-font-zh); font-size: 32px; font-weight: 600; line-height: 1.25; letter-spacing: -.005em; color: var(--du-text-1); }
.mpb-sub { margin: 8px 0 0; max-width: 860px; font-size: 14px; line-height: 1.6; color: var(--du-text-2); font-variant-numeric: tabular-nums; }
.mpb-hero-side { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; flex: none; padding-top: 4px; }

/* ---------- KPI ---------- */
.mpb-kpis { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 16px; margin-bottom: 20px; }
.mpb-kpi { background: var(--du-card-bg); border: 1px solid var(--du-line-soft); border-radius: 12px; box-shadow: var(--du-sh); padding: 18px 20px; min-width: 0; animation: mpb-rise var(--du-dur-normal) var(--du-ease-out) backwards; }
.mpb-kpi:nth-child(2) { animation-delay: 40ms; }
.mpb-kpi:nth-child(3) { animation-delay: 80ms; }
.mpb-kpi:nth-child(4) { animation-delay: 120ms; }
.mpb-kpi-head { display: flex; align-items: center; gap: 10px; margin-bottom: 10px; }
.mpb-kpi-icon { width: 32px; height: 32px; border-radius: 8px; display: inline-flex; align-items: center; justify-content: center; flex: none; background: var(--du-brand-bg); color: var(--du-brand); }
.mpb-kpi-icon.is-success { background: var(--du-success-bg); color: var(--du-success); }
.mpb-kpi-icon.is-warning { background: var(--du-warning-bg); color: var(--du-warning); }
.mpb-kpi-icon.is-neutral { background: var(--du-page-bg); color: var(--du-text-3); }
.mpb-kpi-label { font-size: 12px; line-height: 1.5; color: var(--du-text-3); letter-spacing: .01em; }
.mpb-kpi-value { display: flex; align-items: baseline; gap: 4px; font-family: var(--du-font-mono); font-variant-numeric: tabular-nums; font-size: 28px; font-weight: 600; line-height: 1.15; letter-spacing: -.01em; color: var(--du-text-1); }
.mpb-kpi-value .unit { font-family: var(--du-font-zh); font-size: 16px; font-weight: 400; color: var(--du-text-3); letter-spacing: 0; }
.mpb-kpi-prefix { font-family: var(--du-font-mono); font-size: 18px; font-weight: 500; color: var(--du-text-3); }
.mpb-kpi-sub { margin-top: 6px; font-size: 12px; line-height: 1.5; color: var(--du-text-3); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

/* ---------- Cards & typography ---------- */
.mpb-card { background: var(--du-card-bg); border: 1px solid var(--du-line-soft); border-radius: 12px; box-shadow: var(--du-sh); }
.mpb-card-title { margin: 0; font-family: var(--du-font-zh); font-size: 18px; font-weight: 600; line-height: 1.4; color: var(--du-text-1); }
.mpb-card-sub { margin-top: 2px; font-size: 12px; line-height: 1.5; color: var(--du-text-3); font-variant-numeric: tabular-nums; }
.mpb-tile { width: 36px; height: 36px; border-radius: 10px; display: inline-flex; align-items: center; justify-content: center; flex: none; background: var(--du-brand-bg); color: var(--du-brand); }

/* ---------- Usage input card ---------- */
.mpb-usage { padding: 20px 24px; margin-bottom: 20px; animation: mpb-rise var(--du-dur-normal) var(--du-ease-out) 160ms backwards; }
.mpb-usage-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; flex-wrap: wrap; margin-bottom: 16px; }
.mpb-usage-title { display: flex; align-items: center; gap: 12px; min-width: 0; }
.mpb-presets { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.mpb-presets-label { font-size: 12px; line-height: 1.5; color: var(--du-text-3); white-space: nowrap; }
.mpb-seg { display: inline-flex; align-items: center; gap: 2px; padding: 3px; border-radius: 10px; background: var(--du-page-bg); border: 1px solid var(--du-line-soft); }
.mpb-seg-btn { appearance: none; border: none; background: transparent; color: var(--du-text-3); height: 30px; min-width: 44px; padding: 0 14px; border-radius: 8px; font-family: inherit; font-size: 13px; font-weight: 500; line-height: 1; cursor: pointer; white-space: nowrap; transition: background-color var(--du-dur-fast) var(--du-ease-default), color var(--du-dur-fast) var(--du-ease-default), box-shadow var(--du-dur-fast) var(--du-ease-default), transform var(--du-dur-fast) var(--du-ease-default); }
.mpb-seg-btn:hover { color: var(--du-text-1); }
.mpb-seg-btn.is-active { background: #fff; color: var(--du-brand); box-shadow: var(--du-sh-sm); }
.mpb-seg-btn:active { transform: scale(.97); }
.mpb-seg-btn:focus-visible { outline: none; box-shadow: var(--du-sh-focus); }
.mpb-fields { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 12px; }
.mpb-field { display: flex; flex-direction: column; gap: 6px; min-width: 0; }
.mpb-field-label { font-size: 12px; line-height: 1.5; color: var(--du-text-3); }
.mpb-input { box-sizing: border-box; width: 100%; height: 36px; padding: 0 12px; border: 1px solid var(--du-line); border-radius: 8px; background: #fff; color: var(--du-text-1); font-family: var(--du-font-mono); font-variant-numeric: tabular-nums; font-size: 13px; line-height: 1.5; outline: none; transition: border-color var(--du-dur-fast) var(--du-ease-default), box-shadow var(--du-dur-fast) var(--du-ease-default); }
.mpb-input:hover { border-color: var(--du-text-4); }
.mpb-input:focus { border-color: var(--du-brand); box-shadow: var(--du-sh-focus); }
.mpb-root input::placeholder { color: var(--du-text-4); }
.mpb-usage-hint { display: flex; align-items: flex-start; gap: 6px; margin-top: 14px; padding-top: 12px; border-top: 1px solid var(--du-line-soft); font-size: 12px; line-height: 1.7; color: var(--du-text-3); }
.mpb-usage-hint > svg { margin-top: 3px; flex: none; color: var(--du-text-4); }

/* ---------- Results card & sticky toolbar ---------- */
.mpb-results { margin-bottom: 0; animation: mpb-rise var(--du-dur-normal) var(--du-ease-out) 240ms backwards; }
.mpb-results-head { position: sticky; top: 0; z-index: 20; background: var(--du-card-bg); border-radius: 12px 12px 0 0; border-bottom: 1px solid var(--du-line-soft); padding: 16px 20px 0; }
.mpb-results-top { display: flex; align-items: center; justify-content: space-between; gap: 14px; flex-wrap: wrap; }
.mpb-results-title { min-width: 0; }
.mpb-filters { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.mpb-search { position: relative; display: inline-flex; align-items: center; }
.mpb-search-icon { position: absolute; left: 11px; top: 50%; transform: translateY(-50%); color: var(--du-text-4); pointer-events: none; display: inline-flex; }
.mpb-search-input { width: 220px; height: 36px; padding: 0 34px; border: 1px solid var(--du-line); border-radius: 8px; background: #fff; color: var(--du-text-1); font-family: inherit; font-size: 13px; line-height: 1.5; outline: none; transition: border-color var(--du-dur-fast) var(--du-ease-default), box-shadow var(--du-dur-fast) var(--du-ease-default); }
.mpb-search-input:hover { border-color: var(--du-text-4); }
.mpb-search-input:focus { border-color: var(--du-brand); box-shadow: var(--du-sh-focus); }
.mpb-search-clear { position: absolute; right: 3px; top: 50%; transform: translateY(-50%); width: 28px; height: 28px; }

/* ---------- Custom select ---------- */
.mpb-select { position: relative; display: inline-block; min-width: 150px; }
.mpb-select-trigger { appearance: none; display: flex; align-items: center; justify-content: space-between; gap: 8px; width: 100%; height: 36px; padding: 0 12px; border: 1px solid var(--du-line); border-radius: 8px; background: #fff; color: var(--du-text-1); font-family: inherit; font-size: 13px; line-height: 1; cursor: pointer; transition: border-color var(--du-dur-fast) var(--du-ease-default), box-shadow var(--du-dur-fast) var(--du-ease-default); }
.mpb-select-trigger:hover { border-color: var(--du-text-4); }
.mpb-select-trigger:focus-visible, .mpb-select.is-open .mpb-select-trigger { outline: none; border-color: var(--du-brand); box-shadow: var(--du-sh-focus); }
.mpb-select-label { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.mpb-select-chevron { color: var(--du-text-3); display: inline-flex; transition: transform var(--du-dur-normal) var(--du-ease-default), color var(--du-dur-fast) var(--du-ease-default); }
.mpb-select.is-open .mpb-select-chevron { transform: rotate(180deg); color: var(--du-brand); }
.mpb-select-panel { position: absolute; top: calc(100% + 4px); left: 0; width: 100%; min-width: 160px; max-height: 260px; overflow-y: auto; padding: 4px; background: #fff; border: 1px solid var(--du-line); border-radius: 8px; box-shadow: var(--du-sh-lg); z-index: 1000; animation: mpb-pop 120ms var(--du-ease-default) both; }
.mpb-select-option { appearance: none; display: flex; align-items: center; justify-content: space-between; gap: 8px; width: 100%; min-height: 32px; padding: 6px 8px; border: none; border-radius: 6px; background: transparent; color: var(--du-text-1); font-family: inherit; font-size: 13px; line-height: 1.4; text-align: left; cursor: pointer; transition: background-color var(--du-dur-fast) var(--du-ease-default), color var(--du-dur-fast) var(--du-ease-default); }
.mpb-select-option:hover, .mpb-select-option.is-active { background: var(--du-brand-tint); }
.mpb-select-option.is-selected { background: var(--du-brand-bg); color: var(--du-brand); font-weight: 500; }
.mpb-select-option:focus-visible { outline: none; box-shadow: var(--du-sh-focus); }
.mpb-select-check { color: var(--du-brand); display: inline-flex; flex: none; }

/* ---------- Tabs (underline + sliding indicator) ---------- */
.mpb-tabs { position: relative; display: flex; align-items: flex-end; gap: 28px; margin-top: 8px; overflow-x: auto; scrollbar-width: none; }
.mpb-tabs::-webkit-scrollbar { display: none; }
.mpb-tab { position: relative; display: inline-flex; align-items: center; gap: 7px; height: 42px; padding: 0 1px; border: none; background: transparent; color: var(--du-text-3); font-size: 14px; font-weight: 400; line-height: 1; cursor: pointer; white-space: nowrap; transition: color var(--du-dur-fast) var(--du-ease-default); }
.mpb-tab:hover { color: var(--du-text-1); }
.mpb-tab.is-active { color: var(--du-brand); font-weight: 600; }
.mpb-tab:focus-visible { outline: none; box-shadow: var(--du-sh-focus); border-radius: 6px; }
.mpb-tab-badge { display: inline-flex; align-items: center; justify-content: center; min-width: 20px; height: 20px; padding: 0 6px; border-radius: 999px; background: var(--du-brand-bg); color: var(--du-brand); font-family: var(--du-font-mono); font-variant-numeric: tabular-nums; font-size: 12px; font-weight: 500; line-height: 1; transition: background-color var(--du-dur-fast) var(--du-ease-default), color var(--du-dur-fast) var(--du-ease-default); }
.mpb-tab.is-active .mpb-tab-badge { background: var(--du-brand); color: #fff; }
.mpb-tab-indicator { position: absolute; left: 0; bottom: 0; height: 2px; border-radius: 2px 2px 0 0; background: var(--du-brand); transition: transform var(--du-dur-normal) var(--du-ease-default), width var(--du-dur-normal) var(--du-ease-default); pointer-events: none; }

/* ---------- Banners ---------- */
.mpb-banners { display: flex; flex-direction: column; gap: 8px; padding: 14px 20px 0; }
.mpb-alert { display: flex; align-items: flex-start; gap: 9px; padding: 12px 14px; border-radius: 10px; font-size: 13px; line-height: 1.6; color: var(--du-text-1); word-break: break-word; }
.mpb-alert > svg { margin-top: 2px; flex: none; }
.mpb-alert-body { flex: 1 1 auto; min-width: 0; }
.mpb-alert-action { flex: none; margin-top: -3px; }
.mpb-alert--info { background: var(--du-brand-bg); }
.mpb-alert--info > svg { color: var(--du-brand); }
.mpb-alert--success { background: var(--du-success-bg); }
.mpb-alert--success > svg { color: var(--du-success); }
.mpb-alert--danger { background: var(--du-danger-bg); }
.mpb-alert--danger > svg { color: var(--du-danger); }
.mpb-alert--warning { background: var(--du-warning-bg); }
.mpb-alert--warning > svg { color: var(--du-warning); }

/* ---------- Table ---------- */
.mpb-table-scroll { overflow-x: auto; border-radius: 0 0 12px 12px; }
.mpb-banners + .mpb-table-scroll .mpb-table-head { border-top: 1px solid var(--du-line-soft); }
.mpb-table { min-width: 780px; }
.mpb-table-head, .mpb-row { display: grid; grid-template-columns: 40px minmax(180px, 1fr) 132px 104px 136px 84px; column-gap: 12px; align-items: center; padding-left: 20px; padding-right: 20px; }
.mpb-table-head { min-height: 40px; background: var(--du-page-bg); border-bottom: 1px solid var(--du-line-soft); font-size: 12px; font-weight: 600; line-height: 1.5; color: var(--du-text-2); }
.mpb-table-head span { white-space: nowrap; }
.mpb-col-price, .mpb-col-cost, .mpb-col-delta { text-align: right; }
.mpb-col-action { text-align: right; }
.mpb-row-wrap { border-bottom: 1px solid var(--du-line-soft); transition: background-color var(--du-dur-fast) var(--du-ease-default); }
.mpb-row-wrap:last-child { border-bottom: none; }
.mpb-row-wrap:hover { background: var(--du-brand-tint); }
.mpb-row-wrap.is-editing { background: var(--du-brand-bg); }
.mpb-row { min-height: 48px; padding-top: 6px; padding-bottom: 6px; }
.mpb-row-wrap.has-note .mpb-row { padding-bottom: 4px; }
.mpb-cell { min-width: 0; }
.mpb-cell-price, .mpb-cell-cost, .mpb-cell-delta, .mpb-cell-action { text-align: right; }
.mpb-cell-delta { display: flex; justify-content: flex-end; }
.mpb-rank { font-family: var(--du-font-mono); font-variant-numeric: tabular-nums; font-size: 12px; line-height: 1.5; color: var(--du-text-4); }
.mpb-rank.is-top { color: var(--du-text-2); font-weight: 600; }
.mpb-model { min-width: 0; }
.mpb-model-top { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.mpb-model-name { font-size: 14px; font-weight: 600; line-height: 1.45; color: var(--du-text-1); word-break: break-word; }
.mpb-tier { font-size: 12px; line-height: 1.5; color: var(--du-text-3); white-space: nowrap; }
.mpb-model-meta { display: flex; align-items: center; flex-wrap: wrap; gap: 2px 6px; margin-top: 1px; font-size: 12px; line-height: 1.5; color: var(--du-text-3); }
.mpb-dot-sep { width: 3px; height: 3px; border-radius: 50%; background: var(--du-text-5); flex: none; }
.mpb-src { display: inline-flex; align-items: center; gap: 2px; color: var(--du-brand); font-size: 12px; line-height: 1.5; text-decoration: none; border-radius: 4px; transition: color var(--du-dur-fast) var(--du-ease-default); }
.mpb-src:hover { color: var(--du-brand-hover); text-decoration: underline; }
.mpb-src:focus-visible { outline: none; box-shadow: var(--du-sh-focus); }
.mpb-price { font-family: var(--du-font-mono); font-variant-numeric: tabular-nums; font-size: 12px; line-height: 1.5; color: var(--du-text-2); white-space: nowrap; }
.mpb-cost-main { font-family: var(--du-font-mono); font-variant-numeric: tabular-nums; font-size: 15px; font-weight: 600; line-height: 1.35; color: var(--du-text-1); white-space: nowrap; }
.mpb-cost-sub { font-family: var(--du-font-mono); font-variant-numeric: tabular-nums; font-size: 12px; line-height: 1.4; color: var(--du-text-3); white-space: nowrap; }
.mpb-delta-group { display: flex; flex-direction: column; align-items: flex-end; gap: 2px; }
.mpb-delta { display: inline-flex; align-items: center; gap: 3px; font-family: var(--du-font-mono); font-variant-numeric: tabular-nums; font-size: 12px; font-weight: 500; line-height: 1.4; white-space: nowrap; }
.mpb-delta.is-up { color: var(--du-danger); }
.mpb-delta.is-down { color: var(--du-success); }
.mpb-delta.is-flat { color: var(--du-text-3); }
.mpb-delta svg { flex: none; }

/* ---------- Row note & inline editor ---------- */
.mpb-row-note { display: flex; align-items: flex-start; gap: 6px; padding: 0 20px 10px 72px; font-size: 12px; line-height: 1.6; color: var(--du-text-3); }
.mpb-row-note > svg { margin-top: 2px; flex: none; color: var(--du-text-4); }
.mpb-editor { display: flex; flex-wrap: wrap; align-items: flex-end; gap: 10px 12px; padding: 4px 20px 16px 72px; }
.mpb-edit-field { display: flex; flex-direction: column; gap: 6px; }
.mpb-edit-input { width: 112px; }
.mpb-editor-actions { display: flex; align-items: center; gap: 8px; }
.mpb-editor-hint { width: 100%; display: flex; align-items: center; gap: 5px; font-size: 12px; line-height: 1.6; color: var(--du-text-3); }
.mpb-editor-hint > svg { flex: none; color: var(--du-text-4); }

/* ---------- Tags ---------- */
.mpb-tag { display: inline-flex; align-items: center; gap: 4px; height: 22px; padding: 0 8px; border-radius: 4px; font-size: 12px; font-weight: 500; line-height: 1; white-space: nowrap; }
.mpb-tag--brand { color: var(--du-brand); background: var(--du-brand-bg); }
.mpb-tag--success { color: var(--du-success); background: var(--du-success-bg); }
.mpb-tag--warning { color: var(--du-warning); background: var(--du-warning-bg); }
.mpb-tag--danger { color: var(--du-danger); background: var(--du-danger-bg); }
.mpb-tag--neutral { color: var(--du-text-3); background: var(--du-page-bg); }
.mpb-tag-dot { width: 6px; height: 6px; border-radius: 50%; background: currentColor; flex: none; }

/* ---------- Buttons ---------- */
.mpb-btn { appearance: none; display: inline-flex; align-items: center; justify-content: center; gap: 6px; height: 36px; padding: 0 16px; border-radius: 8px; border: 1px solid transparent; background: transparent; color: var(--du-text-2); font-family: inherit; font-size: 13px; font-weight: 500; line-height: 1; white-space: nowrap; cursor: pointer; user-select: none; transition: background-color var(--du-dur-fast) var(--du-ease-default), border-color var(--du-dur-fast) var(--du-ease-default), color var(--du-dur-fast) var(--du-ease-default), box-shadow var(--du-dur-fast) var(--du-ease-default), transform var(--du-dur-fast) var(--du-ease-default); }
.mpb-btn--sm { height: 32px; padding: 0 12px; font-size: 12px; }
.mpb-btn:focus-visible { outline: none; box-shadow: var(--du-sh-focus); }
.mpb-btn--primary { background: var(--du-brand); border-color: var(--du-brand); color: #fff; }
.mpb-btn--primary:hover:not(:disabled) { background: var(--du-brand-hover); border-color: var(--du-brand-hover); box-shadow: 0 6px 16px rgba(54,98,236,.28); transform: translateY(-1px); }
.mpb-btn--primary:active:not(:disabled) { background: var(--du-brand-press); border-color: var(--du-brand-press); box-shadow: none; transform: translateY(0); }
.mpb-btn--primary:disabled { background: var(--du-brand-disable); border-color: var(--du-brand-disable); color: #fff; opacity: .7; cursor: not-allowed; }
.mpb-btn--secondary { background: #fff; border-color: var(--du-brand); color: var(--du-brand); }
.mpb-btn--secondary:hover:not(:disabled) { background: var(--du-brand-bg); }
.mpb-btn--secondary:active:not(:disabled) { background: var(--du-brand-bg); transform: scale(.98); }
.mpb-btn--secondary:disabled { color: var(--du-brand-disable); border-color: var(--du-line); background: #fff; opacity: .7; cursor: not-allowed; }
.mpb-btn--outline { background: #fff; border-color: var(--du-line); color: var(--du-text-2); }
.mpb-btn--outline:hover:not(:disabled) { border-color: var(--du-line-brand); background: #fff; color: var(--du-brand); }
.mpb-btn--outline:active:not(:disabled) { background: var(--du-brand-tint); transform: scale(.98); }
.mpb-btn--outline:disabled { color: var(--du-text-4); background: #fff; border-color: var(--du-line); opacity: .7; cursor: not-allowed; }
.mpb-btn--ghost { background: transparent; border-color: transparent; color: var(--du-text-2); }
.mpb-btn--ghost:hover:not(:disabled) { background: var(--du-brand-tint); color: var(--du-brand); }
.mpb-btn--ghost:active:not(:disabled) { background: var(--du-brand-bg); transform: scale(.98); }
.mpb-btn--ghost:disabled { color: var(--du-text-4); opacity: .7; cursor: not-allowed; }
.mpb-btn--danger { background: var(--du-danger); border-color: var(--du-danger); color: #fff; }
.mpb-btn--danger:hover:not(:disabled) { background: var(--du-danger-hover); border-color: var(--du-danger-hover); box-shadow: 0 6px 16px rgba(255,66,69,.28); transform: translateY(-1px); }
.mpb-btn--danger:active:not(:disabled) { background: var(--du-danger-press); border-color: var(--du-danger-press); box-shadow: none; transform: translateY(0); }
.mpb-btn--danger:disabled { opacity: .7; cursor: not-allowed; }
.mpb-icon-btn { appearance: none; display: inline-flex; align-items: center; justify-content: center; width: 32px; height: 32px; padding: 0; border: none; border-radius: 6px; background: transparent; color: var(--du-text-3); cursor: pointer; transition: background-color var(--du-dur-fast) var(--du-ease-default), color var(--du-dur-fast) var(--du-ease-default); }
.mpb-icon-btn:hover { background: var(--du-brand-tint); color: var(--du-brand); }
.mpb-icon-btn:active { background: var(--du-brand-bg); }
.mpb-icon-btn:focus-visible { outline: none; box-shadow: var(--du-sh-focus); }
.mpb-icon-btn:disabled { opacity: .55; cursor: not-allowed; }
.mpb-spinner { width: 14px; height: 14px; border: 2px solid currentColor; border-right-color: transparent; border-radius: 50%; display: inline-block; flex: none; animation: mpb-spin .8s linear infinite; }

/* ---------- Empty state & state cards ---------- */
.mpb-empty { display: flex; flex-direction: column; align-items: center; text-align: center; padding: 48px 24px; }
.mpb-empty-icon { width: 72px; height: 72px; border-radius: 16px; display: flex; align-items: center; justify-content: center; flex: none; background: var(--du-brand-bg); color: var(--du-brand); margin-bottom: 12px; }
.mpb-empty-icon.is-warning { background: var(--du-warning-bg); color: var(--du-warning); }
.mpb-empty-icon.is-danger { background: var(--du-danger-bg); color: var(--du-danger); }
.mpb-empty-icon.is-neutral { background: var(--du-page-bg); color: var(--du-text-3); }
.mpb-empty-title { font-size: 16px; font-weight: 600; line-height: 1.5; color: var(--du-text-1); }
.mpb-empty-desc { margin-top: 8px; max-width: 360px; font-size: 13px; line-height: 1.6; color: var(--du-text-3); }
.mpb-empty-action { margin-top: 20px; }
.mpb-state-card { max-width: 640px; margin: 24px auto 0; padding: 24px 24px 20px; }
.mpb-state-card .mpb-empty { padding: 20px 8px 8px; }
.mpb-error-detail { margin-top: 12px; padding: 10px 12px; border-radius: 8px; background: var(--du-page-bg); border: 1px solid var(--du-line-soft); font-size: 12px; line-height: 1.6; color: var(--du-text-3); word-break: break-all; text-align: left; }

/* ---------- Loading skeleton ---------- */
.mpb-loading-note { display: flex; align-items: center; gap: 8px; margin-bottom: 12px; font-size: 13px; line-height: 1.5; color: var(--du-text-3); }
.mpb-loading-note .mpb-spinner { color: var(--du-brand); }
.mpb-skel { border-radius: 12px; background: linear-gradient(90deg, #EEF2FA 0%, #F7F9FD 40%, #EEF2FA 80%); background-size: 800px 100%; animation: mpb-shimmer 1.4s linear infinite; }
.mpb-skel-kpi { height: 118px; }
.mpb-skel-usage { height: 190px; margin-bottom: 20px; }
.mpb-skel-results { height: 360px; }

/* ---------- Toast ---------- */
.mpb-toast { position: absolute; top: 76px; right: 28px; z-index: 60; display: flex; align-items: center; gap: 9px; max-width: min(440px, calc(100% - 32px)); padding: 9px 10px; background: #fff; border: 1px solid var(--du-line-soft); border-radius: 10px; box-shadow: var(--du-sh-lg); animation: mpb-toast-in var(--du-dur-normal) var(--du-ease-out) both; }
.mpb-toast-icon { width: 24px; height: 24px; border-radius: 50%; display: inline-flex; align-items: center; justify-content: center; flex: none; background: var(--du-success); color: #fff; }
.mpb-toast--danger .mpb-toast-icon { background: var(--du-danger); }
.mpb-toast-text { font-size: 13px; line-height: 1.5; color: var(--du-text-1); word-break: break-word; }
.mpb-toast-close { width: 26px; height: 26px; flex: none; }

/* ---------- Footer ---------- */
.mpb-footer { display: flex; justify-content: space-between; align-items: flex-start; gap: 8px 16px; flex-wrap: wrap; margin-top: 16px; padding-top: 16px; border-top: 1px solid var(--du-line-soft); font-size: 12px; line-height: 1.6; color: var(--du-text-3); }
.mpb-foot-hint { display: inline-flex; align-items: flex-start; gap: 6px; min-width: 0; flex: 1 1 420px; }
.mpb-foot-hint > svg { margin-top: 3px; flex: none; color: var(--du-text-4); }
.mpb-datafile { flex: 0 1 auto; font-family: var(--du-font-mono); font-variant-numeric: tabular-nums; font-size: 12px; line-height: 1.6; color: var(--du-text-4); word-break: break-all; text-align: right; }

/* ---------- Motion ---------- */
@keyframes mpb-rise { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: translateY(0); } }
@keyframes mpb-pop { from { opacity: 0; transform: translateY(-4px) scale(.98); } to { opacity: 1; transform: translateY(0) scale(1); } }
@keyframes mpb-toast-in { from { opacity: 0; transform: translateY(-8px) scale(.98); } to { opacity: 1; transform: translateY(0) scale(1); } }
@keyframes mpb-spin { to { transform: rotate(360deg); } }
@keyframes mpb-shimmer { 0% { background-position: -400px 0; } 100% { background-position: 400px 0; } }

/* ---------- Responsive ---------- */
@media (max-width: 1100px) {
  .mpb-topbar { padding: 0 24px; }
  .mpb-page { padding: 24px 24px 36px; }
  .mpb-kpis { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
@media (max-width: 820px) {
  .mpb-topbar { padding: 0 16px; }
  .mpb-page { padding: 20px 16px 32px; }
  .mpb-hero { flex-direction: column; gap: 12px; }
  .mpb-hero-side { padding-top: 0; }
  .mpb-fields { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .mpb-results-head { position: static; }
  .mpb-filters { width: 100%; }
  .mpb-search { flex: 1 1 180px; }
  .mpb-search-input { width: 100%; }
  .mpb-select { flex: 1 1 140px; }
}
@media (max-width: 640px) {
  .mpb-topbar { height: auto; min-height: 64px; padding: 10px 16px; }
  .mpb-topbar-inner { flex-wrap: wrap; row-gap: 8px; }
  .mpb-breadcrumb { display: none; }
  .mpb-h1 { font-size: 24px; }
  .mpb-kpis { grid-template-columns: 1fr; gap: 12px; }
  .mpb-kpi-value { font-size: 24px; }
  .mpb-usage { padding: 16px; }
  .mpb-fields { grid-template-columns: 1fr; }
  .mpb-tabs { gap: 20px; }
  .mpb-card-title { font-size: 16px; }
  .mpb-results-head { padding: 14px 14px 0; }
  .mpb-table-head, .mpb-row { padding-left: 14px; padding-right: 14px; }
  .mpb-row-note { padding-left: 66px; padding-right: 14px; }
  .mpb-editor { padding-left: 66px; padding-right: 14px; }
  .mpb-banners { padding: 12px 14px 0; }
  .mpb-btn { height: 44px; }
  .mpb-btn--sm { height: 36px; }
  .mpb-toast { top: 112px; right: 12px; left: 12px; max-width: none; }
  .mpb-empty { padding: 32px 12px; }
  .mpb-datafile { text-align: left; }
}
@media (prefers-reduced-motion: reduce) {
  .mpb-root *, .mpb-root *::before, .mpb-root *::after { animation-duration: .01ms !important; animation-iteration-count: 1 !important; transition-duration: .01ms !important; scroll-behavior: auto !important; }
}
`

    // ---------------------------------------------------------------- 基础工具
    const cx = (...parts) => parts.filter(Boolean).join(' ')

    const TABS = [
      { key: 'all', label: '全部', hint: '文本与视觉模型一起比较' },
      { key: 'text', label: '文本', hint: '只看文本模型' },
      { key: 'vision', label: '视觉', hint: '只看视觉理解 / OCR 模型' },
    ]

    const PRESETS = [
      { key: 'light', label: '轻', input: 300000, output: 80000, images: 300 },
      { key: 'mid', label: '中', input: 2000000, output: 500000, images: 2000 },
      { key: 'heavy', label: '重', input: 10000000, output: 2500000, images: 10000 },
    ]

    const fmtMoney = (value) => {
      const n = Number(value)
      if (!Number.isFinite(n)) return '—'
      if (n >= 1000) return n.toLocaleString('zh-CN', { maximumFractionDigits: 0 })
      return n.toFixed(2).replace(/\.00$/, '')
    }
    const fmtPrice = (value) => {
      if (value === null || value === undefined || value === '') return '—'
      const n = Number(value)
      if (!Number.isFinite(n)) return '—'
      return n < 1 ? n.toFixed(2) : String(Math.round(n * 100) / 100)
    }

    const msgOf = (error) => {
      if (error instanceof TypeError) return '无法连接面板接口，请稍后重试。'
      const message = error && error.message ? error.message : String(error)
      const extra = error && error.hint ? `（${error.hint}）` : ''
      return `${message}${extra}`
    }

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

    /** 日成本：与 Host 的算法一致，图片 token 只对能看图的模型计入。 */
    function dailyCost(model, usage) {
      const imageTokens = model.capability === 'text' ? 0 : usage.images * usage.tokensPerImage
      const cost = (usage.inputTokens * model.inPrice + usage.outputTokens * model.outPrice + imageTokens * model.inPrice) / 1e6
      return Math.round(cost * 100) / 100
    }

    // ---------------------------------------------------------------- 内联 SVG 图标
    // 统一 24 viewBox、fill:none、stroke:currentColor、2px 圆角描边；尺寸只用 16 / 18 / 20 / 32。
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
      camera: [
        ['path', { d: 'M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z' }],
        ['circle', { cx: 12, cy: 13, r: 3 }],
      ],
      layers: [
        ['path', { d: 'M12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83Z' }],
        ['path', { d: 'm22 17.65-9.17 4.16a2 2 0 0 1-1.66 0L2 17.65' }],
        ['path', { d: 'm22 12.65-9.17 4.16a2 2 0 0 1-1.66 0L2 12.65' }],
      ],
      building: [
        ['rect', { x: 4, y: 2, width: 16, height: 20, rx: 2, ry: 2 }],
        ['path', { d: 'M9 22v-4h6v4' }],
        ['path', { d: 'M8 6h.01' }],
        ['path', { d: 'M16 6h.01' }],
        ['path', { d: 'M12 6h.01' }],
        ['path', { d: 'M12 10h.01' }],
        ['path', { d: 'M12 14h.01' }],
        ['path', { d: 'M16 10h.01' }],
        ['path', { d: 'M16 14h.01' }],
        ['path', { d: 'M8 10h.01' }],
        ['path', { d: 'M8 14h.01' }],
      ],
      coins: [
        ['circle', { cx: 12, cy: 12, r: 9 }],
        ['path', { d: 'M12 7v10' }],
        ['path', { d: 'M15 9.6c-.6-.6-1.6-1-2.8-1-2 0-3.2.9-3.2 2s1 1.7 3 2 3.2 1 3.2 2-1.3 2-3.2 2c-1.3 0-2.4-.4-3.1-1.1' }],
      ],
      activity: [['path', { d: 'M22 12h-4l-3 9L9 3l-3 9H2' }]],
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
      info: [
        ['circle', { cx: 12, cy: 12, r: 10 }],
        ['path', { d: 'M12 16v-4' }],
        ['path', { d: 'M12 8h.01' }],
      ],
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
      'check-circle': [['circle', { cx: 12, cy: 12, r: 10 }], ['path', { d: 'm8.5 12.5 2.5 2.5 4.5-5.5' }]],
      check: [['path', { d: 'M20 6 9 17l-5-5' }]],
      x: [['path', { d: 'M18 6 6 18' }], ['path', { d: 'm6 6 12 12' }]],
      search: [['circle', { cx: 11, cy: 11, r: 8 }], ['path', { d: 'm21 21-4.35-4.35' }]],
      'chevron-down': [['path', { d: 'm6 9 6 6 6-6' }]],
      'chevron-up': [['path', { d: 'm18 15-6-6-6 6' }]],
      'chevron-right': [['path', { d: 'm9 18 6-6-6-6' }]],
      edit: [
        ['path', { d: 'M12 20h9' }],
        ['path', { d: 'M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z' }],
      ],
      'external-link': [
        ['path', { d: 'M15 3h6v6' }],
        ['path', { d: 'M10 14 21 3' }],
        ['path', { d: 'M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6' }],
      ],
      'arrow-up': [['path', { d: 'M12 19V5' }], ['path', { d: 'm5 12 7-7 7 7' }]],
      'arrow-down': [['path', { d: 'M12 5v14' }], ['path', { d: 'm19 12-7 7-7-7' }]],
      'wifi-off': [
        ['path', { d: 'M2 2l20 20' }],
        ['path', { d: 'M8.5 16.5a5 5 0 0 1 7 0' }],
        ['path', { d: 'M5 12.55a10 10 0 0 1 5.17-2.69' }],
        ['path', { d: 'M19 12.55a10 10 0 0 0-5.5-2.74' }],
        ['path', { d: 'M2 8.82a15 15 0 0 1 4.17-2.65' }],
        ['path', { d: 'M22 8.82a15 15 0 0 0-11.28-4.6' }],
        ['path', { d: 'M12 20h.01' }],
      ],
      filter: [['path', { d: 'M22 3H2l8 9.46V19l4 2v-8.54L22 3z' }]],
      'rotate-ccw': [
        ['path', { d: 'M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8' }],
        ['path', { d: 'M3 3v5h5' }],
      ],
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

    /** 左侧边栏入口图标：价目柱状图，2px 描边（DSH 传入 size / active）。 */
    function PriceIcon({ size = 16 }) {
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
        h('path', { d: 'M4 19.5V9.2M9.3 19.5V4.8M14.7 19.5v-6.7M20 19.5V7.4' }),
        h('path', { d: 'M3.2 19.5h17.6' }),
      )
    }

    // ---------------------------------------------------------------- 基础组件
    function Pill({ tone = 'neutral', children, icon, dot = false, style }) {
      return h(
        'span',
        { className: `mpb-tag mpb-tag--${tone}`, style },
        dot ? h('span', { className: 'mpb-tag-dot', 'aria-hidden': true }) : null,
        icon ? h(Icon, { name: icon, size: 16 }) : null,
        children,
      )
    }

    function Button({ variant = 'ghost', size = 'md', icon, loading = false, disabled = false, onClick, title, children, autoFocus, ...rest }) {
      return h(
        'button',
        {
          type: 'button',
          title,
          disabled: disabled || loading,
          onClick,
          autoFocus: Boolean(autoFocus),
          'aria-busy': loading || undefined,
          ...rest,
          className: cx('mpb-btn', `mpb-btn--${variant}`, size === 'sm' && 'mpb-btn--sm'),
        },
        loading
          ? h('span', { className: 'mpb-spinner', 'aria-hidden': true })
          : icon
            ? h(Icon, { name: icon, size: 16 })
            : null,
        children ? h('span', null, children) : null,
      )
    }

    function Alert({ tone = 'info', icon, children, action, style }) {
      const fallback =
        tone === 'success' ? 'check-circle' : tone === 'danger' ? 'alert-circle' : tone === 'warning' ? 'alert-triangle' : 'info'
      return h(
        'div',
        {
          className: `mpb-alert mpb-alert--${tone}`,
          role: tone === 'danger' ? 'alert' : 'status',
          style,
        },
        h(Icon, { name: icon || fallback, size: 18 }),
        h('div', { className: 'mpb-alert-body' }, children),
        action ? h('div', { className: 'mpb-alert-action' }, action) : null,
      )
    }

    function EmptyState({ icon = 'search', tone = 'brand', title, desc, action }) {
      return h(
        'div',
        { className: 'mpb-empty' },
        h('div', { className: `mpb-empty-icon${tone === 'brand' ? '' : ` is-${tone}`}` }, h(Icon, { name: icon, size: 32 })),
        h('div', { className: 'mpb-empty-title' }, title),
        desc ? h('div', { className: 'mpb-empty-desc' }, desc) : null,
        action ? h('div', { className: 'mpb-empty-action' }, action) : null,
      )
    }

    /** 数字 count-up：首帧渲染最终值，effect 里从 0 滚到目标值（1.2s ease-out）；尊重 reduced-motion。 */
    function AnimatedNumber({ value, money = false }) {
      const ref = useRef(null)
      const format = money ? fmtMoney : (n) => String(Math.round(n))
      useEffect(() => {
        const el = ref.current
        if (!el) return undefined
        const target = Number(value) || 0
        const reduced =
          typeof window !== 'undefined' &&
          typeof window.matchMedia === 'function' &&
          window.matchMedia('(prefers-reduced-motion: reduce)').matches
        if (reduced || typeof window === 'undefined' || typeof window.requestAnimationFrame !== 'function') {
          el.textContent = format(target)
          return undefined
        }
        let raf = 0
        const start = typeof performance !== 'undefined' ? performance.now() : Date.now()
        const duration = 1200
        const tick = (now) => {
          const progress = Math.min(1, Math.max(0, (now - start) / duration))
          const eased = 1 - Math.pow(1 - progress, 3)
          el.textContent = format(target * eased)
          if (progress < 1) raf = window.requestAnimationFrame(tick)
          else el.textContent = format(target)
        }
        raf = window.requestAnimationFrame(tick)
        return () => {
          if (raf && typeof window.cancelAnimationFrame === 'function') window.cancelAnimationFrame(raf)
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
      }, [value, money])
      return h('span', { ref, className: 'mpb-num' }, format(Number(value) || 0))
    }

    function StatCard({ label, value, unit, prefix, icon, tone = 'brand', sub, money = false }) {
      const hasValue = value !== null && value !== undefined && value !== ''
      return h(
        'div',
        { className: 'mpb-kpi' },
        h(
          'div',
          { className: 'mpb-kpi-head' },
          h('div', { className: `mpb-kpi-icon${tone === 'brand' ? '' : ` is-${tone}`}` }, h(Icon, { name: icon, size: 20 })),
          h('div', { className: 'mpb-kpi-label' }, label),
        ),
        h(
          'div',
          { className: 'mpb-kpi-value' },
          prefix && hasValue ? h('span', { className: 'mpb-kpi-prefix' }, prefix) : null,
          hasValue ? h(AnimatedNumber, { value, money }) : '—',
          unit ? h('span', { className: 'unit' }, unit) : null,
        ),
        sub ? h('div', { className: 'mpb-kpi-sub', title: sub }, sub) : null,
      )
    }

    /** 自绘下拉：键盘可操作、点击外部 / ESC 关闭、选中态清晰；不使用原生 select。 */
    function Select({ value, options, onChange, ariaLabel, id }) {
      const [open, setOpen] = useState(false)
      const [activeIndex, setActiveIndex] = useState(0)
      const rootRef = useRef(null)
      const triggerRef = useRef(null)
      const list = Array.isArray(options) ? options : []
      const found = list.findIndex((item) => item.value === value)
      const selectedIndex = found >= 0 ? found : 0
      const selected = list[selectedIndex] || null

      const focusTrigger = () => {
        const el = triggerRef.current
        if (el && typeof el.focus === 'function') {
          try {
            el.focus()
          } catch {
            /* focus is best-effort */
          }
        }
      }

      useEffect(() => {
        if (!open) return undefined
        const onDocDown = (event) => {
          const root = rootRef.current
          if (root && event && event.target && typeof root.contains === 'function' && !root.contains(event.target)) {
            setOpen(false)
          }
        }
        const onKey = (event) => {
          if (event && event.key === 'Escape') {
            setOpen(false)
            focusTrigger()
          }
        }
        if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
          document.addEventListener('mousedown', onDocDown)
        }
        if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
          window.addEventListener('keydown', onKey)
        }
        return () => {
          if (typeof document !== 'undefined' && typeof document.removeEventListener === 'function') {
            document.removeEventListener('mousedown', onDocDown)
          }
          if (typeof window !== 'undefined' && typeof window.removeEventListener === 'function') {
            window.removeEventListener('keydown', onKey)
          }
        }
      }, [open])

      const openPanel = () => {
        setActiveIndex(selectedIndex)
        setOpen(true)
      }

      const choose = (index) => {
        const option = list[index]
        if (!option) return
        if (option.value !== value && typeof onChange === 'function') onChange(option.value)
        setOpen(false)
        focusTrigger()
      }

      const onTriggerKeyDown = (event) => {
        if (!event) return
        const key = event.key
        if (key === 'ArrowDown' || key === 'ArrowUp') {
          if (typeof event.preventDefault === 'function') event.preventDefault()
          if (!open) {
            openPanel()
            return
          }
          const step = key === 'ArrowDown' ? 1 : -1
          setActiveIndex((prev) => (prev + step + list.length) % Math.max(1, list.length))
        } else if (key === 'Enter' || key === ' ') {
          if (typeof event.preventDefault === 'function') event.preventDefault()
          if (!open) openPanel()
          else choose(activeIndex)
        } else if (key === 'Escape') {
          if (open) {
            if (typeof event.preventDefault === 'function') event.preventDefault()
            setOpen(false)
          }
        } else if (key === 'Home' && open) {
          if (typeof event.preventDefault === 'function') event.preventDefault()
          setActiveIndex(0)
        } else if (key === 'End' && open) {
          if (typeof event.preventDefault === 'function') event.preventDefault()
          setActiveIndex(Math.max(0, list.length - 1))
        } else if (key === 'Tab') {
          setOpen(false)
        }
      }

      return h(
        'div',
        { className: `mpb-select${open ? ' is-open' : ''}`, ref: rootRef },
        h(
          'button',
          {
            type: 'button',
            ref: triggerRef,
            className: 'mpb-select-trigger',
            'aria-haspopup': 'listbox',
            'aria-expanded': open,
            'aria-label': ariaLabel,
            'aria-controls': id ? `${id}-panel` : undefined,
            onClick: () => {
              if (open) setOpen(false)
              else openPanel()
            },
            onKeyDown: onTriggerKeyDown,
          },
          h('span', { className: 'mpb-select-label' }, selected ? selected.label : ''),
          h('span', { className: 'mpb-select-chevron', 'aria-hidden': true }, h(Icon, { name: 'chevron-down', size: 16 })),
        ),
        open
          ? h(
              'div',
              {
                className: 'mpb-select-panel',
                role: 'listbox',
                id: id ? `${id}-panel` : undefined,
                'aria-label': ariaLabel,
                tabIndex: -1,
              },
              list.map((option, index) =>
                h(
                  'button',
                  {
                    key: option.value,
                    type: 'button',
                    role: 'option',
                    'aria-selected': option.value === value,
                    className: `mpb-select-option${option.value === value ? ' is-selected' : ''}${index === activeIndex ? ' is-active' : ''}`,
                    onMouseEnter: () => setActiveIndex(index),
                    onClick: () => choose(index),
                  },
                  h('span', null, option.label),
                  option.value === value
                    ? h('span', { className: 'mpb-select-check', 'aria-hidden': true }, h(Icon, { name: 'check', size: 16 }))
                    : null,
                ),
              ),
            )
          : null,
      )
    }

    /** 涨跌：用内联 SVG 箭头 + 语义色表达，不使用箭头字符。 */
    function Delta({ delta }) {
      if (!delta) return h('span', { className: 'mpb-delta is-flat' }, '—')
      const parts = []
      if (Math.abs(delta.inPct) >= 0.05) parts.push({ key: 'in', label: '入', pct: delta.inPct })
      if (Math.abs(delta.outPct) >= 0.05) parts.push({ key: 'out', label: '出', pct: delta.outPct })
      if (parts.length === 0) return h('span', { className: 'mpb-delta is-flat' }, '持平')
      return h(
        'span',
        { className: 'mpb-delta-group', title: delta.since ? `较 ${delta.since} 快照` : undefined },
        parts.map((part) => {
          const up = part.pct > 0
          return h(
            'span',
            { key: part.key, className: `mpb-delta ${up ? 'is-up' : 'is-down'}` },
            h(Icon, { name: up ? 'arrow-up' : 'arrow-down', size: 16 }),
            h('span', { className: 'mpb-sr-only' }, up ? '上涨' : '下降'),
            h('span', null, `${part.label} ${Math.abs(part.pct).toFixed(1)}%`),
          )
        }),
      )
    }

    // ---------------------------------------------------------------- 主面板
    function PricePanel() {
      const [data, setData] = useState(null)
      const [loadError, setLoadError] = useState('')
      const [notice, setNotice] = useState(null)
      const [busy, setBusy] = useState('')
      const [tab, setTab] = useState('all')
      const [vendor, setVendor] = useState('all')
      const [query, setQuery] = useState('')
      const [usage, setUsage] = useState({ inputTokens: 2000000, outputTokens: 500000, images: 2000, tokensPerImage: 1500 })
      const [editing, setEditing] = useState(null)
      const [refreshing, setRefreshing] = useState(false)
      const [indicator, setIndicator] = useState({ left: 0, width: 0 })
      const tabsRef = useRef(null)
      const tabRefs = useRef([])
      const draftRef = useRef(null)

      const setNoticeLater = useCallback((value) => {
        setNotice(value)
        window.clearTimeout(setNoticeLater.timer)
        if (value) setNoticeLater.timer = window.setTimeout(() => setNotice(null), 4000)
      }, [])

      const load = useCallback(async (silent) => {
        try {
          const payload = await request('/model-price/state')
          setData(payload)
          setLoadError('')
          // 用量只由用户在面板里改；同步时不要覆盖，否则刷新会把手填的数字冲掉。
          void silent
        } catch (error) {
          setLoadError(msgOf(error))
        }
      }, [])

      const refresh = useCallback(async () => {
        setRefreshing(true)
        try {
          await load(false)
        } finally {
          setRefreshing(false)
        }
      }, [load])

      useEffect(() => {
        load(false)
        const timer = window.setInterval(() => load(true), 8000)
        return () => window.clearInterval(timer)
      }, [load])

      const models = useMemo(() => {
        const items = (data && data.items) || []
        return items.map((item) => {
          const cost = dailyCost(item, usage)
          return { ...item, dailyCost: cost, monthlyCost: Math.round(cost * 30 * 100) / 100 }
        })
      }, [data, usage])

      const filtered = useMemo(() => {
        const keyword = query.trim().toLowerCase()
        return models
          .filter((m) => (tab === 'all' ? true : m.kind === tab))
          .filter((m) => (vendor === 'all' ? true : m.vendor === vendor))
          .filter((m) =>
            keyword ? [m.name, m.vendor, m.tier, m.note].join(' ').toLowerCase().includes(keyword) : true,
          )
          .sort((a, b) => a.dailyCost - b.dailyCost || a.name.localeCompare(b.name))
          .map((m, index) => ({ ...m, rank: index + 1 }))
      }, [models, tab, vendor, query])

      const stats = (data && data.stats) || { models: 0, vendors: 0, text: 0, vision: 0, changed: 0, snapshots: 0 }
      const vendors = (data && data.vendors) || []
      const changedList = models.filter((m) => m.delta && (m.delta.inPct !== 0 || m.delta.outPct !== 0))
      const loading = data === null && !loadError
      const lastSnapshot = (stats && stats.lastSnapshot) || (changedList[0] && changedList[0].delta.since) || ''
      const statsLine = `${stats.models} 个模型 · ${stats.vendors} 家厂商 · 文本 ${stats.text} / 视觉 ${stats.vision} · 快照 ${stats.snapshots} 份`
      const cheapest = filtered[0] || null
      const hasFilter = tab !== 'all' || vendor !== 'all' || query.trim() !== ''

      // 页签滑动指示器：量当前选中项相对 tab 容器的位置与宽度。
      useEffect(() => {
        const measure = () => {
          const wrap = tabsRef.current
          const list = tabRefs.current || []
          const index = TABS.findIndex((item) => item.key === tab)
          const el = index >= 0 ? list[index] : null
          if (!wrap || !el || typeof wrap.getBoundingClientRect !== 'function' || typeof el.getBoundingClientRect !== 'function') return
          let next
          if (typeof el.offsetLeft === 'number' && el.offsetWidth) {
            next = { left: el.offsetLeft, width: el.offsetWidth }
          } else {
            const wrapRect = wrap.getBoundingClientRect()
            const elRect = el.getBoundingClientRect()
            next = { left: elRect.left - wrapRect.left, width: elRect.width }
          }
          setIndicator((prev) =>
            prev && Math.abs(prev.left - next.left) < 0.5 && Math.abs(prev.width - next.width) < 0.5 ? prev : next,
          )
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
      }, [tab, data])

      const savePrice = useCallback(
        async (model, patch) => {
          setBusy(model.id)
          try {
            await post('/model-price/update', { id: model.id, ...patch })
            setEditing(null)
            setNoticeLater({ tone: 'ok', text: `已更新「${model.name}」并记下今天的快照。` })
            await load(true)
          } catch (error) {
            setNoticeLater({ tone: 'error', text: msgOf(error) })
          } finally {
            setBusy('')
          }
        },
        [load, setNoticeLater],
      )

      const takeSnapshot = useCallback(async () => {
        setBusy('snapshot')
        try {
          const result = await post('/model-price/snapshot', {})
          setNoticeLater({ tone: 'ok', text: `已记录今天的快照（${result.count} 个模型）。` })
          await load(true)
        } catch (error) {
          setNoticeLater({ tone: 'error', text: msgOf(error) })
        } finally {
          setBusy('')
        }
      }, [load, setNoticeLater])

      const selectTab = (next) => {
        if (next !== tab) setTab(next)
      }

      const onTabKeyDown = (event, index) => {
        if (!event) return
        const count = TABS.length
        let next = -1
        if (event.key === 'ArrowRight') next = (index + 1) % count
        else if (event.key === 'ArrowLeft') next = (index - 1 + count) % count
        else if (event.key === 'Home') next = 0
        else if (event.key === 'End') next = count - 1
        if (next < 0) return
        if (typeof event.preventDefault === 'function') event.preventDefault()
        const target = TABS[next]
        if (!target) return
        setTab(target.key)
        const el = (tabRefs.current || [])[next]
        if (el && typeof el.focus === 'function') el.focus()
      }

      const usageField = (key, label, step) =>
        h(
          'label',
          { className: 'mpb-field' },
          h('span', { className: 'mpb-field-label' }, label),
          h('input', {
            className: 'mpb-input',
            type: 'number',
            min: 0,
            step: step || 1,
            value: usage[key],
            'aria-label': label,
            onChange: (event) => {
              const next = Number(event.target.value)
              setUsage((prev) => ({ ...prev, [key]: Number.isFinite(next) && next >= 0 ? next : 0 }))
            },
          }),
        )

      const presetActive = (preset) =>
        usage.inputTokens === preset.input &&
        usage.outputTokens === preset.output &&
        usage.images === preset.images &&
        usage.tokensPerImage === 1500

      function renderEditor(model) {
        // 草稿放进 ref：8 秒静默同步重渲染时不会把手填的数字冲回模型原价。
        if (!draftRef.current || draftRef.current.id !== model.id) {
          draftRef.current = {
            id: model.id,
            inPrice: model.inPrice,
            outPrice: model.outPrice,
            cachePrice: model.cachePrice === null ? '' : model.cachePrice,
          }
        }
        const draft = draftRef.current
        const field = (key, label) =>
          h(
            'label',
            { className: 'mpb-edit-field' },
            h('span', { className: 'mpb-field-label' }, label),
            h('input', {
              className: 'mpb-input mpb-edit-input',
              type: 'number',
              step: 0.01,
              min: 0,
              defaultValue: draft[key],
              autoFocus: key === 'inPrice',
              'aria-label': `${model.name} ${label}价`,
              onChange: (event) => {
                draft[key] = event.target.value
              },
            }),
          )
        return h(
          'div',
          {
            className: 'mpb-editor',
            id: `mpb-editor-${model.id}`,
            onKeyDown: (event) => {
              if (event && event.key === 'Escape') {
                if (typeof event.stopPropagation === 'function') event.stopPropagation()
                setEditing(null)
              }
            },
          },
          field('inPrice', '输入'),
          field('outPrice', '输出'),
          field('cachePrice', '缓存'),
          h(
            'div',
            { className: 'mpb-editor-actions' },
            h(
              Button,
              {
                variant: 'primary',
                size: 'sm',
                icon: 'save',
                loading: busy === model.id,
                disabled: busy === model.id,
                onClick: () => {
                  const patch = { inPrice: Number(draft.inPrice), outPrice: Number(draft.outPrice) }
                  if (String(draft.cachePrice).trim() !== '') patch.cachePrice = Number(draft.cachePrice)
                  else patch.cachePrice = null
                  if (!Number.isFinite(patch.inPrice) || !Number.isFinite(patch.outPrice)) {
                    setNoticeLater({ tone: 'error', text: '输入价和输出价都要填数字。' })
                    return
                  }
                  savePrice(model, patch)
                },
              },
              busy === model.id ? '保存中…' : '保存',
            ),
            h(Button, { variant: 'ghost', size: 'sm', onClick: () => setEditing(null) }, '取消'),
          ),
          h(
            'div',
            { className: 'mpb-editor-hint' },
            h(Icon, { name: 'info', size: 16 }),
            h('span', null, '单位：元 / 百万 tokens；缓存留空表示无缓存价'),
          ),
        )
      }

      function renderRow(model) {
        const isEditing = editing === model.id
        const meta = [
          h('span', { key: 'vendor' }, model.vendor),
          h('span', { key: 'sep-1', className: 'mpb-dot-sep', 'aria-hidden': true }),
          h('span', { key: 'context' }, `上下文 ${model.context}`),
        ]
        if (model.sourceUrl) {
          meta.push(
            h('span', { key: 'sep-2', className: 'mpb-dot-sep', 'aria-hidden': true }),
            h(
              'a',
              {
                key: 'source',
                className: 'mpb-src',
                href: model.sourceUrl,
                target: '_blank',
                rel: 'noopener noreferrer',
                title: `打开 ${model.vendor} 官网定价页`,
                'aria-label': `在官网核对 ${model.name} 的价格（新窗口打开）`,
              },
              h(Icon, { name: 'external-link', size: 16 }),
              h('span', null, '来源'),
            ),
          )
        }
        return h(
          'div',
          {
            key: model.id,
            className: `mpb-row-wrap${isEditing ? ' is-editing' : ''}${model.note && !isEditing ? ' has-note' : ''}`,
          },
          h(
            'div',
            { className: 'mpb-row' },
            h(
              'span',
              { className: `mpb-cell mpb-cell-rank mpb-rank${model.rank <= 3 ? ' is-top' : ''}` },
              String(model.rank),
            ),
            h(
              'div',
              { className: 'mpb-cell mpb-cell-model mpb-model' },
              h(
                'div',
                { className: 'mpb-model-top' },
                h('span', { className: 'mpb-model-name' }, model.name),
                h(Pill, { tone: model.kind === 'vision' ? 'brand' : 'neutral' }, model.kind === 'vision' ? '视觉' : '文本'),
                model.tier ? h('span', { className: 'mpb-tier' }, model.tier) : null,
              ),
              h('div', { className: 'mpb-model-meta' }, meta),
            ),
            h(
              'div',
              { className: 'mpb-cell mpb-cell-price mpb-price' },
              `入 ${fmtPrice(model.inPrice)} / 出 ${fmtPrice(model.outPrice)}`,
            ),
            h(
              'div',
              { className: 'mpb-cell mpb-cell-cost mpb-cost' },
              h('div', { className: 'mpb-cost-main' }, fmtMoney(model.dailyCost)),
              h('div', { className: 'mpb-cost-sub' }, `月 ${fmtMoney(model.monthlyCost)}`),
            ),
            h('div', { className: 'mpb-cell mpb-cell-delta' }, h(Delta, { delta: model.delta })),
            h(
              'div',
              { className: 'mpb-cell mpb-cell-action' },
              h(
                Button,
                {
                  variant: 'outline',
                  size: 'sm',
                  icon: isEditing ? 'chevron-up' : 'edit',
                  title: isEditing ? '收起改价' : '修改价格',
                  'aria-expanded': isEditing,
                  'aria-controls': isEditing ? `mpb-editor-${model.id}` : undefined,
                  onClick: () => {
                    if (isEditing) {
                      setEditing(null)
                    } else {
                      draftRef.current = null
                      setEditing(model.id)
                    }
                  },
                },
                isEditing ? '收起' : '改价',
              ),
            ),
          ),
          model.note && !isEditing
            ? h(
                'div',
                { className: 'mpb-row-note' },
                h(Icon, { name: 'info', size: 16 }),
                h('span', null, model.note),
              )
            : null,
          isEditing ? renderEditor(model) : null,
        )
      }

      // ---- 顶部固定 64px 信息条
      const statusTone = loadError ? 'danger' : loading ? 'neutral' : 'success'
      const statusText = loadError ? '连接异常' : loading ? '同步中…' : '已同步'
      const topbar = h(
        'header',
        { className: 'mpb-topbar' },
        h(
          'div',
          { className: 'mpb-topbar-inner' },
          h('div', { className: 'mpb-brandmark', 'aria-hidden': true }, h(PriceIcon, { size: 20 })),
          h(
            'nav',
            { className: 'mpb-breadcrumb', 'aria-label': '面包屑' },
            h('span', { className: 'mpb-breadcrumb-root' }, '工作台'),
            h(Icon, { name: 'chevron-right', size: 16 }),
            h('span', { className: 'mpb-breadcrumb-current' }, '模型价格'),
          ),
          h('span', { className: 'mpb-flex-1' }),
          h('div', { className: 'mpb-topbar-actions' },
            h(Pill, { tone: statusTone, dot: true }, statusText),
            h(
              Button,
              {
                variant: 'primary',
                size: 'sm',
                icon: 'camera',
                loading: busy === 'snapshot',
                disabled: busy === 'snapshot',
                onClick: takeSnapshot,
                title: '把今天各模型的刊例价记成一份快照',
              },
              busy === 'snapshot' ? '记录中…' : '记录今日快照',
            ),
            h(
              Button,
              {
                variant: 'ghost',
                size: 'sm',
                icon: 'refresh',
                loading: refreshing,
                disabled: refreshing,
                onClick: refresh,
                title: '重新读取价目',
              },
              refreshing ? '刷新中…' : '刷新',
            ),
          ),
        ),
      )

      // ---- 页头：32px 标题 + 原统计副标题
      const hero = h(
        'div',
        { className: 'mpb-hero' },
        h(
          'div',
          { className: 'mpb-hero-main' },
          h('h1', { className: 'mpb-h1' }, '模型价格'),
          h(
            'p',
            { className: 'mpb-sub' },
            data ? statsLine : loadError ? '面板接口暂时不可用，请稍后重试。' : '正在加载模型价目…',
          ),
        ),
        data && data.today
          ? h('div', { className: 'mpb-hero-side' }, h(Pill, { tone: 'neutral', icon: 'calendar' }, `今日 ${data.today}`))
          : null,
      )

      // ---- KPI 概览
      const kpis = h(
        'section',
        { className: 'mpb-kpis', 'aria-label': '价目概览' },
        h(StatCard, {
          label: '在比模型',
          value: stats.models,
          unit: '个',
          icon: 'layers',
          sub: `文本 ${stats.text} · 视觉 ${stats.vision}`,
        }),
        h(StatCard, {
          label: '覆盖厂商',
          value: stats.vendors,
          unit: '家',
          icon: 'building',
          sub: '官网刊例价，统一折日成本',
        }),
        h(StatCard, {
          label: '最低日成本',
          value: cheapest ? cheapest.dailyCost : null,
          prefix: '¥',
          money: true,
          icon: 'coins',
          sub: cheapest ? `当前结果最便宜：${cheapest.name}` : hasFilter ? '当前筛选无结果' : '暂无模型',
        }),
        h(StatCard, {
          label: '价格变动',
          value: changedList.length,
          unit: '个',
          icon: 'activity',
          tone: changedList.length > 0 ? 'warning' : 'neutral',
          sub: lastSnapshot ? `较 ${lastSnapshot} 快照` : '暂无历史快照可对比',
        }),
      )

      // ---- 用量输入卡
      const usageCard = h(
        'section',
        { className: 'mpb-card mpb-usage', 'aria-label': '日用量设置' },
        h(
          'div',
          { className: 'mpb-usage-head' },
          h(
            'div',
            { className: 'mpb-usage-title' },
            h('div', { className: 'mpb-tile', 'aria-hidden': true }, h(Icon, { name: 'sliders', size: 20 })),
            h(
              'div',
              null,
              h('h2', { className: 'mpb-card-title' }, '每天用多少'),
              h('div', { className: 'mpb-card-sub' }, '改完四个数，下面所有模型的日成本立刻重算。'),
            ),
          ),
          h(
            'div',
            { className: 'mpb-presets' },
            h('span', { className: 'mpb-presets-label' }, '常用用量'),
            h(
              'div',
              { className: 'mpb-seg', role: 'group', 'aria-label': '常用用量预设' },
              PRESETS.map((preset) =>
                h(
                  'button',
                  {
                    key: preset.key,
                    type: 'button',
                    title: `${preset.label}量：${preset.input} 输入 / ${preset.output} 输出 / ${preset.images} 图`,
                    className: `mpb-seg-btn${presetActive(preset) ? ' is-active' : ''}`,
                    'aria-pressed': presetActive(preset),
                    onClick: () =>
                      setUsage({
                        inputTokens: preset.input,
                        outputTokens: preset.output,
                        images: preset.images,
                        tokensPerImage: 1500,
                      }),
                  },
                  preset.label,
                ),
              ),
            ),
          ),
        ),
        h(
          'div',
          { className: 'mpb-fields' },
          usageField('inputTokens', '输入 token', 100000),
          usageField('outputTokens', '输出 token', 100000),
          usageField('images', '图片张', 100),
          usageField('tokensPerImage', '每图 token', 100),
        ),
        h(
          'div',
          { className: 'mpb-usage-hint' },
          h(Icon, { name: 'info', size: 16 }),
          h(
            'span',
            null,
            '日成本 = 输入 token × 输入价 + 输出 token × 输出价 + 图片 token × 输入价（只有支持看图的模型计入图片）。按你的实际量改上面四个数即可。',
          ),
        ),
      )

      // ---- 结果卡：吸顶工具栏（标题 + 搜索 + 厂商下拉 + 页签）与表格
      const tabItems = [
        { key: 'all', label: '全部', hint: '文本与视觉模型一起比较', badge: stats.models },
        { key: 'text', label: '文本', hint: '只看文本模型', badge: stats.text },
        { key: 'vision', label: '视觉', hint: '只看视觉理解 / OCR 模型', badge: stats.vision },
      ]
      const vendorOptions = [{ value: 'all', label: '全部厂商' }].concat(vendors.map((item) => ({ value: item, label: item })))

      const resultsHead = h(
        'div',
        { className: 'mpb-results-head' },
        h(
          'div',
          { className: 'mpb-results-top' },
          h(
            'div',
            { className: 'mpb-results-title' },
            h('h2', { className: 'mpb-card-title' }, '比价结果'),
            h('div', { className: 'mpb-card-sub' }, `按日成本从低到高排序，当前显示 ${filtered.length} 个`),
          ),
          h(
            'div',
            { className: 'mpb-filters' },
            h(
              'div',
              { className: 'mpb-search' },
              h('span', { className: 'mpb-search-icon', 'aria-hidden': true }, h(Icon, { name: 'search', size: 16 })),
              h('input', {
                className: 'mpb-search-input',
                type: 'text',
                value: query,
                placeholder: '搜索模型 / 厂商',
                'aria-label': '搜索模型',
                onChange: (event) => setQuery(event.target.value),
              }),
              query
                ? h(
                    'button',
                    {
                      type: 'button',
                      className: 'mpb-icon-btn mpb-search-clear',
                      'aria-label': '清空搜索',
                      title: '清空搜索',
                      onClick: () => setQuery(''),
                    },
                    h(Icon, { name: 'x', size: 16 }),
                  )
                : null,
            ),
            h(Select, {
              id: 'mpb-vendor',
              value: vendor,
              options: vendorOptions,
              onChange: setVendor,
              ariaLabel: '按厂商过滤',
            }),
          ),
        ),
        h(
          'div',
          { className: 'mpb-tabs', role: 'tablist', 'aria-label': '模型类型', ref: tabsRef },
          tabItems.map((item, index) => {
            const active = item.key === tab
            return h(
              'button',
              {
                key: item.key,
                type: 'button',
                role: 'tab',
                id: `mpb-tab-${item.key}`,
                'aria-selected': active,
                'aria-controls': 'mpb-results-panel',
                tabIndex: active ? 0 : -1,
                ref: (el) => {
                  if (!tabRefs.current) tabRefs.current = []
                  tabRefs.current[index] = el
                },
                className: `mpb-tab${active ? ' is-active' : ''}`,
                title: item.hint,
                onClick: () => selectTab(item.key),
                onKeyDown: (event) => onTabKeyDown(event, index),
              },
              h('span', null, item.label),
              h('span', { className: 'mpb-tab-badge' }, String(item.badge)),
            )
          }),
          h('span', {
            className: 'mpb-tab-indicator',
            'aria-hidden': true,
            style: { width: indicator.width || 0, transform: `translateX(${indicator.left || 0}px)` },
          }),
        ),
      )

      const banners = []
      if (loadError) {
        banners.push(
          h(
            Alert,
            {
              key: 'load-error',
              tone: 'danger',
              action: h(Button, { variant: 'ghost', size: 'sm', icon: 'refresh', onClick: () => load(false) }, '重试'),
            },
            `面板接口暂时不可用：${loadError}`,
          ),
        )
      }
      if (changedList.length > 0) {
        banners.push(
          h(
            Alert,
            { key: 'price-changed', tone: 'warning', icon: 'alert-triangle' },
            `较 ${changedList[0].delta.since} 有 ${changedList.length} 个模型价格变动：` +
              changedList
                .slice(0, 4)
                .map((m) => `${m.name}（${m.delta.inPct > 0 ? '涨' : '降'}${Math.abs(m.delta.inPct).toFixed(1)}%）`)
                .join('、'),
          ),
        )
      }

      const table =
        filtered.length === 0
          ? h(
              'div',
              null,
              h(EmptyState, {
                icon: hasFilter ? 'filter' : 'search',
                tone: 'neutral',
                title: hasFilter ? '没有符合条件的模型' : '价目里还没有模型',
                desc: hasFilter ? '换个筛选或清空搜索试试。' : '先用 add 新增一个，再回来比价。',
                action: hasFilter
                  ? h(
                      Button,
                      {
                        variant: 'secondary',
                        icon: 'rotate-ccw',
                        onClick: () => {
                          setTab('all')
                          setVendor('all')
                          setQuery('')
                        },
                      },
                      '清空筛选',
                    )
                  : h(Button, { variant: 'secondary', icon: 'refresh', onClick: () => load(false) }, '刷新'),
              }),
            )
          : h(
              'div',
              { className: 'mpb-table-scroll' },
              h(
                'div',
                { className: 'mpb-table' },
                h(
                  'div',
                  { className: 'mpb-table-head' },
                  h('span', { className: 'mpb-col-rank' }, '#'),
                  h('span', { className: 'mpb-col-model' }, '模型'),
                  h('span', { className: 'mpb-col-price' }, '刊例价'),
                  h('span', { className: 'mpb-col-cost' }, '日成本'),
                  h('span', { className: 'mpb-col-delta' }, '较上次'),
                  h('span', { className: 'mpb-col-action', 'aria-hidden': true }, ''),
                ),
                filtered.map((model) => renderRow(model)),
              ),
            )

      const results = h(
        'section',
        { className: 'mpb-card mpb-results', 'aria-label': '模型比价' },
        resultsHead,
        h(
          'div',
          { className: 'mpb-results-body', role: 'tabpanel', id: 'mpb-results-panel', 'aria-labelledby': `mpb-tab-${tab}` },
          banners.length > 0 ? h('div', { className: 'mpb-banners' }, banners) : null,
          table,
        ),
      )

      const footer = h(
        'footer',
        { className: 'mpb-footer' },
        h(
          'div',
          { className: 'mpb-foot-hint' },
          h(Icon, { name: 'info', size: 16 }),
          h(
            'span',
            null,
            '价格是各厂商官网刊例价，改价 / 记快照都会留痕；阶梯、缓存、时段与折扣口径以模型备注和官网为准。',
          ),
        ),
        data && data.dataFile ? h('div', { className: 'mpb-datafile', title: '本机数据文件' }, data.dataFile) : null,
      )

      // ---- 加载 / 错误态
      const loadingBody = h(
        'div',
        { 'aria-busy': true },
        h(
          'div',
          { className: 'mpb-loading-note', role: 'status' },
          h('span', { className: 'mpb-spinner', 'aria-hidden': true }),
          '加载中…',
        ),
        h(
          'div',
          { className: 'mpb-kpis' },
          [0, 1, 2, 3].map((index) => h('div', { key: index, className: 'mpb-skel mpb-skel-kpi' })),
        ),
        h('div', { className: 'mpb-skel mpb-skel-usage' }),
        h('div', { className: 'mpb-skel mpb-skel-results' }),
      )

      const errorBody = h(
        'div',
        { className: 'mpb-card mpb-state-card' },
        h(EmptyState, {
          icon: 'wifi-off',
          tone: 'warning',
          title: '面板接口暂时不可用',
          desc: loadError || '无法连接面板接口，请稍后重试。',
          action: h(Button, { variant: 'primary', icon: 'refresh', onClick: () => load(false) }, '重试'),
        }),
        h('div', { className: 'mpb-error-detail' }, `面板接口暂时不可用：${loadError}`),
      )

      const toast =
        notice && notice.text
          ? h(
              'div',
              {
                className: `mpb-toast${notice.tone === 'error' ? ' mpb-toast--danger' : ''}`,
                role: notice.tone === 'error' ? 'alert' : 'status',
              },
              h(
                'span',
                { className: 'mpb-toast-icon', 'aria-hidden': true },
                h(Icon, { name: notice.tone === 'error' ? 'x' : 'check', size: 16, strokeWidth: 3.5 }),
              ),
              h('span', { className: 'mpb-toast-text' }, notice.text),
              h(
                'button',
                {
                  type: 'button',
                  className: 'mpb-icon-btn mpb-toast-close',
                  'aria-label': '关闭提示',
                  title: '关闭提示',
                  onClick: () => setNoticeLater(null),
                },
                h(Icon, { name: 'x', size: 16 }),
              ),
            )
          : null

      return h(
        'div',
        { className: 'mpb-root' },
        h('style', null, CSS),
        topbar,
        h(
          'div',
          { className: 'mpb-scroll' },
          h(
            'div',
            { className: 'mpb-page' },
            hero,
            loading ? loadingBody : !data ? errorBody : null,
            data ? kpis : null,
            data ? usageCard : null,
            data ? results : null,
            data ? footer : null,
          ),
        ),
        toast,
      )
    }

    return {
      inject: ['slots'],
      apply(ctx) {
        ctx.slots.inject('sidebar.panellist', () =>
          ctx.slots.register({ name: 'sidebar.panellist', id: 'model-price-board', order: 9.5, label: () => '模型价格' }, PriceIcon),
        )
        ctx.slots.inject('main', () => ctx.slots.register({ name: 'main', key: 'model-price-board' }, PricePanel))
      },
    }
  },
})
