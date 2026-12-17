/**
 * Client half of @mindlink-ai/dsh-newmedia-workbench.
 *
 * 左侧边栏注册「新媒体工作台」入口（sidebar.panellist），
 * 主面板挂同名页面（main，key 必须与侧边栏 id 一致）。
 *
 * 一张定位卡可以关联多个平台账号（抖音 / 视频号 / 小红书 / 公众号 …），
 * 每个平台账号可以一键获取粉丝量（能自动的自动，不能的提示手动填写）。
 *
 * 面板只通过同源 /newmedia-workbench/* 路由与 Host 通信，不依赖任何 @deepseek-ai Client 包：
 *   GET  /newmedia-workbench/state      全部定位卡 + 平台/阶段/能力 + 凭证掩码状态
 *   POST /newmedia-workbench/save       新建或更新一张定位卡（含 platforms 数组）
 *   POST /newmedia-workbench/delete     删除一张定位卡
 *   GET  /newmedia-workbench/context    取某定位卡的口播上下文 Markdown
 *   POST /newmedia-workbench/followers/sync  获取粉丝量（body.id 指定定位卡；不传则全部）
 *   GET/POST /newmedia-workbench/settings    平台凭证 / 代理设置（只回显掩码）
 *
 * 「口播上下文」在 Host 端（buildBrief）与本文件 briefOf() 各生成一份，
 * 两边格式必须一致，改格式时请同时修改 index.js 的 buildBrief()。
 *
 * 页面视觉按《思链科技 MindLink v2.0 设计系统》重做：只改样式 / 组件结构与交互反馈，
 * 业务逻辑、Host 接口、文案含义与全部既有功能保持不变。所有样式以 .nm-root 作用域前缀限定。
 */
window.__ModuleLoader__.load({
  id: '@mindlink-ai/dsh-newmedia-workbench',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useCallback, useEffect, useMemo, useRef, useState } = React

    /** 平台顺序与 Host 端 index.js 的 PLATFORMS 保持一致。 */
    const PLATFORMS = [
      { key: 'douyin', label: '抖音' },
      { key: 'shipinhao', label: '视频号' },
      { key: 'xiaohongshu', label: '小红书' },
      { key: 'wechat', label: '公众号' },
      { key: 'bilibili', label: 'B站' },
      { key: 'kuaishou', label: '快手' },
      { key: 'youtube', label: 'YouTube' },
      { key: 'tiktok', label: 'TikTok' },
      { key: 'other', label: '其他' },
    ]
    const STAGES = ['冷启动', '成长期', '成熟期', '转型期', '矩阵号']
    const TAB_IDS = ['cards', 'accounts', 'settings']
    /** 平台账号列表的图标（全部为内联 SVG 名称）。 */
    const PLATFORM_ICONS = {
      douyin: 'video',
      shipinhao: 'video',
      xiaohongshu: 'heart',
      wechat: 'message-circle',
      bilibili: 'tv',
      kuaishou: 'zap',
      youtube: 'play',
      tiktok: 'music',
      other: 'at-sign',
    }

    // ---------------------------------------------------------------- 样式
    // 所有 token 与组件类都在 .nm-root 作用域内；单一品牌色 #3662EC，语义色仅用于状态。
    const CSS = `
.nm-root {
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
.nm-root *, .nm-root *::before, .nm-root *::after { box-sizing: border-box; }
.nm-root button, .nm-root input, .nm-root textarea { font-family: inherit; }
.nm-root ::selection { background: #D5DFFA; color: #0F1B3C; }
.nm-root ::-webkit-scrollbar { width: 10px; height: 10px; }
.nm-root ::-webkit-scrollbar-track { background: transparent; }
.nm-root ::-webkit-scrollbar-thumb { background: #D5DFFA; border: 2px solid transparent; background-clip: content-box; border-radius: 999px; }
.nm-root ::-webkit-scrollbar-thumb:hover { background: #ADBDED; border: 2px solid transparent; background-clip: content-box; }
.nm-root .nm-mono, .nm-root .nm-num { font-family: var(--du-font-mono); font-variant-numeric: tabular-nums; }
.nm-root .nm-flex-1 { flex: 1 1 auto; }
.nm-root .nm-sr-only { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0,0,0,0); white-space: nowrap; border: 0; }
.nm-root input::placeholder, .nm-root textarea::placeholder { color: var(--du-text-4); opacity: 1; }

/* ---------- 顶栏（64px 白底 + 底分割线） ---------- */
.nm-root .nm-topbar { flex: none; height: 64px; background: var(--du-card-bg); border-bottom: 1px solid var(--du-line); display: flex; align-items: center; padding: 0 32px; }
.nm-root .nm-topbar-inner { width: 100%; max-width: 1400px; margin: 0 auto; display: flex; align-items: center; gap: 12px; min-width: 0; }
.nm-root .nm-brandmark { width: 30px; height: 30px; border-radius: 8px; background: linear-gradient(135deg, #3662EC 0%, #4A74F0 100%); color: #fff; display: inline-flex; align-items: center; justify-content: center; flex: none; box-shadow: 0 2px 6px rgba(54,98,236,.24); }
.nm-root .nm-breadcrumb { display: inline-flex; align-items: center; gap: 6px; font-size: 13px; color: var(--du-text-3); min-width: 0; white-space: nowrap; }
.nm-root .nm-breadcrumb-root { color: var(--du-text-3); font-weight: 400; }
.nm-root .nm-breadcrumb-current { color: var(--du-text-2); font-weight: 500; }
.nm-root .nm-breadcrumb svg { color: var(--du-text-4); }
.nm-root .nm-version { display: inline-flex; align-items: center; height: 24px; padding: 0 8px; border-radius: 999px; background: var(--du-page-bg); border: 1px solid var(--du-line-soft); color: var(--du-text-3); font-family: var(--du-font-mono); font-variant-numeric: tabular-nums; font-size: 12px; line-height: 1; white-space: nowrap; }

/* ---------- 滚动区 & 页面 ---------- */
.nm-root .nm-scroll { flex: 1 1 auto; min-height: 0; overflow-y: auto; overflow-x: hidden; scrollbar-gutter: stable; }
.nm-root .nm-page { width: 100%; max-width: 1400px; margin: 0 auto; padding: 28px 32px 40px; }

/* ---------- Hero：32px 页标题 + 副标题 ---------- */
.nm-root .nm-hero { display: flex; align-items: flex-start; justify-content: space-between; gap: 24px; margin-bottom: 24px; animation: nm-rise var(--du-dur-normal) var(--du-ease-out) both; }
.nm-root .nm-hero-main { min-width: 0; }
.nm-root .nm-h1 { margin: 0; font-family: var(--du-font-zh); font-size: 32px; font-weight: 600; line-height: 1.25; letter-spacing: -.005em; color: var(--du-text-1); }
.nm-root .nm-sub { margin: 8px 0 0; max-width: 860px; font-size: 14px; line-height: 1.6; color: var(--du-text-2); }
.nm-root .nm-hero-side { display: flex; flex-direction: column; align-items: flex-end; gap: 8px; flex: none; padding-top: 4px; }

/* ---------- 概览数字（KPI） ---------- */
.nm-root .nm-kpis { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 16px; margin-bottom: 20px; }
.nm-root .nm-kpi { background: var(--du-card-bg); border: 1px solid var(--du-line-soft); border-radius: 12px; box-shadow: var(--du-sh); padding: 20px; min-width: 0; animation: nm-rise var(--du-dur-normal) var(--du-ease-out) both; }
.nm-root .nm-kpi:nth-child(2) { animation-delay: 40ms; }
.nm-root .nm-kpi:nth-child(3) { animation-delay: 80ms; }
.nm-root .nm-kpi:nth-child(4) { animation-delay: 120ms; }
.nm-root .nm-kpi-head { display: flex; align-items: center; gap: 10px; margin-bottom: 10px; }
.nm-root .nm-kpi-icon { width: 32px; height: 32px; border-radius: 8px; display: inline-flex; align-items: center; justify-content: center; flex: none; background: var(--du-brand-bg); color: var(--du-brand); }
.nm-root .nm-kpi-label { font-size: 12px; line-height: 1.5; color: var(--du-text-3); letter-spacing: .01em; }
.nm-root .nm-kpi-value { display: flex; align-items: baseline; gap: 4px; font-family: var(--du-font-mono); font-variant-numeric: tabular-nums; font-size: 28px; font-weight: 600; line-height: 1.15; letter-spacing: -.01em; color: var(--du-text-1); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.nm-root .nm-kpi-value.is-compact { font-size: 20px; line-height: 1.4; letter-spacing: 0; }

/* ---------- 页签（下划线 + 滑动指示器） ---------- */
.nm-root .nm-tabs-wrap { position: sticky; top: 0; z-index: 20; background: var(--du-page-bg); border-bottom: 1px solid var(--du-line); margin-bottom: 16px; }
.nm-root .nm-tabs { position: relative; display: flex; align-items: flex-end; gap: 28px; overflow-x: auto; scrollbar-width: none; }
.nm-root .nm-tabs::-webkit-scrollbar { display: none; }
.nm-root .nm-tab { position: relative; display: inline-flex; align-items: center; gap: 7px; height: 46px; padding: 0 1px; border: none; background: transparent; color: var(--du-text-3); font-size: 14px; font-weight: 400; line-height: 1; cursor: pointer; white-space: nowrap; transition: color var(--du-dur-fast) var(--du-ease-default); }
.nm-root .nm-tab:hover { color: var(--du-text-1); }
.nm-root .nm-tab.is-active { color: var(--du-brand); font-weight: 600; }
.nm-root .nm-tab:focus-visible { outline: none; box-shadow: var(--du-sh-focus); border-radius: 6px; }
.nm-root .nm-tab-badge { display: inline-flex; align-items: center; justify-content: center; min-width: 20px; height: 20px; padding: 0 6px; border-radius: 999px; background: var(--du-brand-bg); color: var(--du-brand); font-family: var(--du-font-mono); font-variant-numeric: tabular-nums; font-size: 12px; font-weight: 500; line-height: 1; transition: background-color var(--du-dur-fast) var(--du-ease-default), color var(--du-dur-fast) var(--du-ease-default); }
.nm-root .nm-tab:hover .nm-tab-badge { background: var(--du-brand-bg); color: var(--du-brand-press); }
.nm-root .nm-tab.is-active .nm-tab-badge { background: var(--du-brand); color: #fff; }
.nm-root .nm-tab-indicator { position: absolute; left: 0; bottom: 0; height: 2px; border-radius: 2px 2px 0 0; background: var(--du-brand); transition: transform var(--du-dur-normal) var(--du-ease-default), width var(--du-dur-normal) var(--du-ease-default); pointer-events: none; }
.nm-root .nm-panel-anim { animation: nm-fade var(--du-dur-normal) var(--du-ease-out) both; }

/* ---------- 工具条 ---------- */
.nm-root .nm-toolbar { display: flex; align-items: center; justify-content: space-between; gap: 10px 16px; flex-wrap: wrap; margin-bottom: 14px; }
.nm-root .nm-toolbar-hint { display: flex; align-items: flex-start; gap: 8px; flex: 1 1 280px; min-width: 0; font-size: 13px; line-height: 1.6; color: var(--du-text-3); }
.nm-root .nm-toolbar-hint svg { color: var(--du-text-4); margin-top: 3px; }
.nm-root .nm-toolbar-actions { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; margin-left: auto; }
.nm-root .nm-notice { margin-bottom: 12px; }

/* ---------- 卡片 & 标题 ---------- */
.nm-root .nm-card { background: var(--du-card-bg); border: 1px solid var(--du-line-soft); border-radius: 12px; box-shadow: var(--du-sh); }
.nm-root .nm-editor-card { padding: 20px; margin-bottom: 16px; }
.nm-root .nm-card-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 10px 12px; flex-wrap: wrap; }
.nm-root .nm-card-heading { display: flex; align-items: flex-start; gap: 10px; flex: 1 1 220px; min-width: 0; }
.nm-root .nm-card-heading > div { min-width: 0; }
.nm-root .nm-card-title { margin: 0; font-family: var(--du-font-zh); font-size: 16px; font-weight: 600; line-height: 1.45; color: var(--du-text-1); }
.nm-root .nm-card-desc { margin-top: 3px; font-size: 13px; line-height: 1.65; color: var(--du-text-3); word-break: break-word; }
.nm-root .nm-title-row { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; min-width: 0; }
.nm-root .nm-tile { width: 36px; height: 36px; border-radius: 10px; display: inline-flex; align-items: center; justify-content: center; flex: none; background: var(--du-brand-bg); color: var(--du-brand); }
.nm-root .nm-tile--neutral { background: var(--du-page-bg); color: var(--du-text-3); }
.nm-root .nm-tile--warning { background: var(--du-warning-bg); color: var(--du-warning); }
.nm-root .nm-tile--sm { width: 32px; height: 32px; border-radius: 8px; }
.nm-root .nm-note { font-size: 12px; line-height: 1.7; color: var(--du-text-3); word-break: break-word; }
.nm-root .nm-inline-code { font-family: var(--du-font-mono); font-variant-numeric: tabular-nums; font-size: 12px; line-height: 1.5; color: var(--du-text-3); background: var(--du-page-bg); border: 1px solid var(--du-line-soft); border-radius: 4px; padding: 1px 5px; word-break: break-all; }
.nm-root .nm-row { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.nm-root .nm-tag-row { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }

/* ---------- 状态标签 ---------- */
.nm-root .nm-tag { display: inline-flex; align-items: center; gap: 4px; height: 22px; padding: 0 8px; border-radius: 4px; font-size: 12px; font-weight: 500; line-height: 1; white-space: nowrap; max-width: 100%; overflow: hidden; text-overflow: ellipsis; }
.nm-root .nm-tag--brand { color: var(--du-brand); background: var(--du-brand-bg); }
.nm-root .nm-tag--success { color: var(--du-success); background: var(--du-success-bg); }
.nm-root .nm-tag--warning { color: var(--du-warning); background: var(--du-warning-bg); }
.nm-root .nm-tag--danger { color: var(--du-danger); background: var(--du-danger-bg); }
.nm-root .nm-tag--neutral { color: var(--du-text-3); background: var(--du-page-bg); }
.nm-root .nm-dot { width: 6px; height: 6px; border-radius: 50%; background: currentColor; flex: none; }

/* ---------- 按钮（hover / active / focus-visible / disabled 四态） ---------- */
.nm-root .nm-btn { display: inline-flex; align-items: center; justify-content: center; gap: 6px; height: 36px; padding: 0 16px; border-radius: 8px; border: 1px solid transparent; background: transparent; color: var(--du-text-2); font-size: 13px; font-weight: 500; line-height: 1; white-space: nowrap; cursor: pointer; user-select: none; transition: background-color var(--du-dur-fast) var(--du-ease-default), border-color var(--du-dur-fast) var(--du-ease-default), color var(--du-dur-fast) var(--du-ease-default), box-shadow var(--du-dur-fast) var(--du-ease-default), transform var(--du-dur-fast) var(--du-ease-default); }
.nm-root .nm-btn--sm { height: 32px; padding: 0 12px; font-size: 12px; }
.nm-root .nm-btn--icon { width: 36px; padding: 0; }
.nm-root .nm-btn--icon.nm-btn--sm { width: 32px; }
.nm-root .nm-btn:focus-visible { outline: none; box-shadow: var(--du-sh-focus); }
.nm-root .nm-btn--primary { background: var(--du-brand); border-color: var(--du-brand); color: #fff; }
.nm-root .nm-btn--primary:hover:not(:disabled) { background: var(--du-brand-hover); border-color: var(--du-brand-hover); box-shadow: 0 6px 16px rgba(54,98,236,.28); transform: translateY(-1px); }
.nm-root .nm-btn--primary:active:not(:disabled) { background: var(--du-brand-press); border-color: var(--du-brand-press); box-shadow: none; transform: translateY(0); }
.nm-root .nm-btn--primary:disabled { background: var(--du-brand-disable); border-color: var(--du-brand-disable); color: #fff; opacity: .7; cursor: not-allowed; }
.nm-root .nm-btn--secondary { background: #fff; border-color: var(--du-brand); color: var(--du-brand); }
.nm-root .nm-btn--secondary:hover:not(:disabled) { background: var(--du-brand-bg); }
.nm-root .nm-btn--secondary:active:not(:disabled) { background: var(--du-brand-bg); transform: scale(.98); }
.nm-root .nm-btn--secondary:disabled { color: var(--du-brand-disable); border-color: var(--du-line); background: #fff; opacity: .7; cursor: not-allowed; }
.nm-root .nm-btn--ghost { background: transparent; border-color: transparent; color: var(--du-text-2); }
.nm-root .nm-btn--ghost:hover:not(:disabled) { background: var(--du-brand-tint); color: var(--du-brand); }
.nm-root .nm-btn--ghost:active:not(:disabled) { background: var(--du-brand-bg); transform: scale(.98); }
.nm-root .nm-btn--ghost:disabled { color: var(--du-text-4); opacity: .7; cursor: not-allowed; }
.nm-root .nm-btn--danger-ghost { background: #fff; border-color: var(--du-line-danger); color: var(--du-danger); }
.nm-root .nm-btn--danger-ghost:hover:not(:disabled) { background: var(--du-danger-bg); }
.nm-root .nm-btn--danger-ghost:active:not(:disabled) { background: var(--du-danger-bg); transform: scale(.98); }
.nm-root .nm-btn--danger-ghost:disabled { color: var(--du-text-4); border-color: var(--du-line); opacity: .7; cursor: not-allowed; }
.nm-root .nm-btn--danger { background: var(--du-danger); border-color: var(--du-danger); color: #fff; }
.nm-root .nm-btn--danger:hover:not(:disabled) { background: var(--du-danger-hover); border-color: var(--du-danger-hover); box-shadow: 0 6px 16px rgba(255,66,69,.28); transform: translateY(-1px); }
.nm-root .nm-btn--danger:active:not(:disabled) { background: var(--du-danger-press); border-color: var(--du-danger-press); box-shadow: none; transform: translateY(0); }
.nm-root .nm-btn--danger:disabled { opacity: .7; cursor: not-allowed; }
.nm-root .nm-spinner { width: 14px; height: 14px; border: 2px solid currentColor; border-right-color: transparent; border-radius: 50%; display: inline-block; flex: none; animation: nm-spin .8s linear infinite; }
.nm-root .nm-spinner--brand { color: var(--du-brand); }

/* ---------- 表单 ---------- */
.nm-root .nm-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(250px, 1fr)); gap: 14px 16px; margin-top: 14px; }
.nm-root .nm-field { display: flex; flex-direction: column; gap: 6px; min-width: 0; }
.nm-root .nm-field-label { display: flex; flex-direction: column; gap: 6px; min-width: 0; }
.nm-root .nm-field-label-text { font-size: 12px; font-weight: 500; line-height: 1.5; color: var(--du-text-2); }
.nm-root .nm-field-hint { font-size: 12px; line-height: 1.55; color: var(--du-text-3); word-break: break-word; }
.nm-root .nm-input, .nm-root .nm-textarea { display: block; width: 100%; height: 36px; padding: 0 12px; border: 1px solid var(--du-line); border-radius: 8px; background: #fff; color: var(--du-text-1); font-size: 13px; line-height: 1.5; outline: none; transition: border-color var(--du-dur-fast) var(--du-ease-default), box-shadow var(--du-dur-fast) var(--du-ease-default); }
.nm-root .nm-input:hover, .nm-root .nm-textarea:hover { border-color: var(--du-text-4); }
.nm-root .nm-input:focus, .nm-root .nm-textarea:focus { border-color: var(--du-brand); box-shadow: var(--du-sh-focus); }
.nm-root .nm-input:disabled, .nm-root .nm-textarea:disabled { background: var(--du-page-bg); color: var(--du-text-4); cursor: not-allowed; }
.nm-root .nm-textarea { height: auto; min-height: 96px; padding: 10px 12px; line-height: 1.65; resize: vertical; }
.nm-root .nm-input--num { max-width: 160px; }
.nm-root .nm-search { position: relative; display: flex; align-items: center; min-width: 0; }
.nm-root .nm-search > svg { position: absolute; left: 12px; color: var(--du-text-4); pointer-events: none; }
.nm-root .nm-search-input { padding-left: 34px; }

/* ---------- 自绘下拉（替代 native select） ---------- */
.nm-root .nm-select { position: relative; width: 100%; min-width: 0; }
.nm-root .nm-select-trigger { display: flex; align-items: center; justify-content: space-between; gap: 8px; width: 100%; height: 36px; padding: 0 10px 0 12px; border: 1px solid var(--du-line); border-radius: 8px; background: #fff; color: var(--du-text-1); font-size: 13px; line-height: 1; text-align: left; cursor: pointer; transition: border-color var(--du-dur-fast) var(--du-ease-default), box-shadow var(--du-dur-fast) var(--du-ease-default), background-color var(--du-dur-fast) var(--du-ease-default); }
.nm-root .nm-select-trigger:hover:not(:disabled) { border-color: var(--du-text-4); }
.nm-root .nm-select-trigger:focus-visible, .nm-root .nm-select-trigger.is-open { outline: none; border-color: var(--du-brand); box-shadow: var(--du-sh-focus); }
.nm-root .nm-select-trigger:disabled { background: var(--du-page-bg); color: var(--du-text-4); opacity: .7; cursor: not-allowed; }
.nm-root .nm-select-value { flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.nm-root .nm-select-trigger > svg { color: var(--du-text-3); transition: transform var(--du-dur-fast) var(--du-ease-default), color var(--du-dur-fast) var(--du-ease-default); }
.nm-root .nm-select-trigger.is-open > svg { transform: rotate(180deg); color: var(--du-brand); }
.nm-root .nm-select-panel { position: absolute; left: 0; right: 0; top: calc(100% + 4px); z-index: 1000; padding: 4px; background: var(--du-card-bg); border: 1px solid var(--du-line); border-radius: 8px; box-shadow: var(--du-sh-lg); max-height: 240px; overflow-y: auto; animation: nm-pop var(--du-dur-fast) var(--du-ease-default) both; }
.nm-root .nm-select-option { display: flex; align-items: center; justify-content: space-between; gap: 8px; height: 32px; padding: 0 8px; border-radius: 6px; font-size: 13px; line-height: 1; color: var(--du-text-1); cursor: pointer; }
.nm-root .nm-select-option.is-active { background: var(--du-brand-tint); }
.nm-root .nm-select-option.is-selected { background: var(--du-brand-bg); color: var(--du-brand); font-weight: 500; }
.nm-root .nm-select-option.is-selected svg { color: var(--du-brand); }
.nm-root .nm-select-option-label { flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

/* ---------- 行内提示 Alert ---------- */
.nm-root .nm-alert { display: flex; align-items: flex-start; gap: 9px; padding: 12px 14px; border-radius: 10px; font-size: 13px; line-height: 1.6; color: var(--du-text-1); word-break: break-word; }
.nm-root .nm-alert > svg { margin-top: 2px; }
.nm-root .nm-alert-body { flex: 1 1 auto; min-width: 0; }
.nm-root .nm-alert-text { font-size: 13px; line-height: 1.6; }
.nm-root .nm-alert-action { margin-top: 8px; }
.nm-root .nm-alert--info { background: var(--du-brand-bg); }
.nm-root .nm-alert--info > svg { color: var(--du-brand); }
.nm-root .nm-alert--success { background: var(--du-success-bg); }
.nm-root .nm-alert--success > svg { color: var(--du-success); }
.nm-root .nm-alert--danger { background: var(--du-danger-bg); }
.nm-root .nm-alert--danger > svg { color: var(--du-danger); }
.nm-root .nm-alert--warning { background: var(--du-warning-bg); }
.nm-root .nm-alert--warning > svg { color: var(--du-warning); }

/* ---------- 空态（72px 图标容器 + 标题 + 描述 + 单一 CTA） ---------- */
.nm-root .nm-empty { display: flex; flex-direction: column; align-items: center; text-align: center; padding: 48px 24px; }
.nm-root .nm-empty-icon { width: 72px; height: 72px; border-radius: 16px; display: flex; align-items: center; justify-content: center; flex: none; background: var(--du-brand-bg); color: var(--du-brand); margin-bottom: 12px; }
.nm-root .nm-empty-icon.is-warning { background: var(--du-warning-bg); color: var(--du-warning); }
.nm-root .nm-empty-icon.is-danger { background: var(--du-danger-bg); color: var(--du-danger); }
.nm-root .nm-empty-icon.is-neutral { background: var(--du-page-bg); color: var(--du-text-3); }
.nm-root .nm-empty-title { font-size: 16px; font-weight: 600; line-height: 1.5; color: var(--du-text-1); }
.nm-root .nm-empty-desc { margin-top: 8px; max-width: 360px; font-size: 13px; line-height: 1.6; color: var(--du-text-3); }
.nm-root .nm-empty-action { margin-top: 20px; }
.nm-root .nm-state-card { max-width: 640px; margin: 24px auto 0; padding: 24px 24px 20px; }
.nm-root .nm-state-card .nm-empty { padding: 20px 8px 8px; }
.nm-root .nm-error-detail { margin-top: 12px; padding: 10px 12px; border-radius: 8px; background: var(--du-page-bg); border: 1px solid var(--du-line-soft); font-size: 12px; line-height: 1.6; color: var(--du-text-3); word-break: break-all; text-align: left; }

/* ---------- 骨架屏 ---------- */
.nm-root .nm-skeleton { display: flex; flex-direction: column; gap: 16px; }
.nm-root .nm-skeleton-text { display: inline-flex; align-items: center; gap: 8px; font-size: 13px; line-height: 1.5; color: var(--du-text-3); }
.nm-root .nm-skel-grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 16px; }
.nm-root .nm-skel { border-radius: 8px; background: linear-gradient(90deg, #EEF2FA 0%, #F7F9FD 40%, #EEF2FA 80%); background-size: 800px 100%; animation: nm-shimmer 1.4s linear infinite; }
.nm-root .nm-skel-kpi { height: 108px; border-radius: 12px; }
.nm-root .nm-skel-block { height: 320px; border-radius: 12px; }

/* ---------- 双栏：列表 + 详情/编辑 ---------- */
.nm-root .nm-split { display: flex; gap: 16px; align-items: flex-start; flex-wrap: wrap; }
.nm-root .nm-list-pane { flex: 0 0 320px; min-width: 260px; max-width: 360px; position: sticky; top: 62px; display: flex; flex-direction: column; gap: 12px; align-self: flex-start; }
.nm-root .nm-detail-pane { flex: 2 1 460px; min-width: 300px; display: flex; flex-direction: column; gap: 12px; }
.nm-root .nm-list-tools { padding: 12px; display: flex; flex-direction: column; gap: 10px; }
.nm-root .nm-list-tools-head { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.nm-root .nm-list-tools-title { margin-right: auto; font-size: 15px; font-weight: 600; line-height: 1.4; color: var(--du-text-1); }
.nm-root .nm-filter-row { display: flex; align-items: center; gap: 8px; }
.nm-root .nm-filter-row .nm-select { flex: 1 1 auto; }
.nm-root .nm-count { flex: none; font-size: 12px; line-height: 1.5; color: var(--du-text-3); white-space: nowrap; }
.nm-root .nm-list { display: flex; flex-direction: column; gap: 8px; }
.nm-root .nm-list-row { display: flex; align-items: flex-start; gap: 10px; width: 100%; padding: 12px; background: var(--du-card-bg); border: 1px solid var(--du-line-soft); border-radius: 12px; box-shadow: var(--du-sh-sm); text-align: left; cursor: pointer; color: var(--du-text-1); transition: border-color var(--du-dur-fast) var(--du-ease-default), background-color var(--du-dur-fast) var(--du-ease-default), box-shadow var(--du-dur-normal) var(--du-ease-out), transform var(--du-dur-normal) var(--du-ease-out); animation: nm-rise var(--du-dur-normal) var(--du-ease-out) both; }
.nm-root .nm-list-row:nth-child(2) { animation-delay: 40ms; }
.nm-root .nm-list-row:nth-child(3) { animation-delay: 80ms; }
.nm-root .nm-list-row:nth-child(4) { animation-delay: 120ms; }
.nm-root .nm-list-row:nth-child(5) { animation-delay: 160ms; }
.nm-root .nm-list-row:nth-child(6) { animation-delay: 200ms; }
.nm-root .nm-list-row:hover { border-color: var(--du-line-brand); background: var(--du-brand-tint); transform: translateY(-1px); box-shadow: var(--du-sh); }
.nm-root .nm-list-row.is-selected { border-color: var(--du-brand); background: var(--du-brand-bg); box-shadow: 0 0 0 3px rgba(54,98,236,.10); }
.nm-root .nm-list-row:focus-visible { outline: none; box-shadow: var(--du-sh-focus); }
.nm-root .nm-list-icon { width: 34px; height: 34px; border-radius: 9px; display: inline-flex; align-items: center; justify-content: center; flex: none; background: var(--du-page-bg); color: var(--du-text-3); }
.nm-root .nm-list-row.is-selected .nm-list-icon { background: #fff; color: var(--du-brand); }
.nm-root .nm-list-body { flex: 1 1 auto; min-width: 0; display: flex; flex-direction: column; gap: 4px; }
.nm-root .nm-list-head { display: flex; align-items: center; gap: 8px; min-width: 0; flex-wrap: wrap; }
.nm-root .nm-list-name { flex: 1 1 auto; min-width: 0; font-size: 14px; font-weight: 600; line-height: 1.45; color: var(--du-text-1); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.nm-root .nm-list-meta { display: flex; flex-wrap: wrap; gap: 4px 10px; align-items: baseline; font-size: 12px; line-height: 1.5; color: var(--du-text-3); }
.nm-root .nm-list-date { margin-left: auto; font-size: 12px; color: var(--du-text-4); }
.nm-root .nm-list-cap { font-size: 12px; line-height: 1.5; color: var(--du-text-3); }
.nm-root .nm-list-chevron { flex: none; margin-top: 8px; color: var(--du-text-5); display: inline-flex; transition: color var(--du-dur-fast) var(--du-ease-default), transform var(--du-dur-normal) var(--du-ease-default); }
.nm-root .nm-list-row:hover .nm-list-chevron { color: var(--du-brand); transform: translateX(2px); }
.nm-root .nm-list-row.is-selected .nm-list-chevron { color: var(--du-brand); }

/* ---------- 详情条 / 编辑区 ---------- */
.nm-root .nm-detail-bar { padding: 14px 16px; display: flex; align-items: center; justify-content: space-between; gap: 10px 12px; flex-wrap: wrap; }
.nm-root .nm-detail-bar-main { display: flex; align-items: flex-start; gap: 10px; flex: 1 1 220px; min-width: 0; }
.nm-root .nm-detail-bar-text { min-width: 0; }
.nm-root .nm-detail-title { font-size: 16px; font-weight: 600; line-height: 1.45; color: var(--du-text-1); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.nm-root .nm-detail-sub { margin-top: 2px; font-size: 12px; line-height: 1.5; color: var(--du-text-3); }
.nm-root .nm-detail-actions { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; margin-left: auto; }
.nm-root .nm-linked-list { display: flex; flex-direction: column; gap: 8px; margin-top: 12px; }
.nm-root .nm-linked-row { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; border: 1px solid var(--du-line-soft); border-radius: 10px; background: var(--du-page-bg); padding: 8px 10px; }
.nm-root .nm-linked-name { font-size: 13px; font-weight: 600; line-height: 1.5; color: var(--du-text-1); }
.nm-root .nm-linked-meta { flex: 1 1 auto; min-width: 0; font-size: 12px; line-height: 1.5; color: var(--du-text-3); word-break: break-word; }
.nm-root .nm-preview { margin: 10px 0 0; padding: 12px 14px; border: 1px solid var(--du-line-soft); border-radius: 8px; background: var(--du-page-bg); white-space: pre-wrap; word-break: break-word; font-family: var(--du-font-en), var(--du-font-zh); font-size: 13px; line-height: 1.75; color: var(--du-text-1); max-height: 320px; overflow: auto; }
.nm-root .nm-editor-foot { margin-bottom: 18px; }
.nm-root .nm-editor-notice { margin-bottom: 12px; }
.nm-root .nm-editor-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.nm-root .nm-follower-exact { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; }

/* ---------- 页脚（本机文件路径） ---------- */
.nm-root .nm-footer { margin-top: 24px; padding-top: 16px; border-top: 1px solid var(--du-line-soft); display: flex; flex-direction: column; gap: 6px; font-size: 12px; line-height: 1.65; color: var(--du-text-3); }
.nm-root .nm-foot-row { display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px; min-width: 0; }
.nm-root .nm-foot-note { line-height: 1.7; }

/* ---------- 确认弹窗（360px / 56px 图标容器 / backdrop blur / ESC + 焦点归还） ---------- */
.nm-root .nm-modal-overlay { position: fixed; inset: 0; z-index: 2000; display: flex; align-items: center; justify-content: center; padding: 24px; background: rgba(15,27,60,.35); backdrop-filter: blur(8px); -webkit-backdrop-filter: blur(8px); animation: nm-fade var(--du-dur-normal) var(--du-ease-out) both; }
.nm-root .nm-modal { width: 100%; max-width: 360px; background: #fff; border-radius: 14px; padding: 28px 24px 20px; box-shadow: var(--du-sh-xl); text-align: center; animation: nm-modal-in var(--du-dur-slow) var(--du-ease-spring) both; }
.nm-root .nm-modal-icon { width: 56px; height: 56px; margin: 0 auto 14px; border-radius: 14px; display: flex; align-items: center; justify-content: center; background: var(--du-brand-bg); color: var(--du-brand); }
.nm-root .nm-modal-icon.is-danger { background: var(--du-danger-bg); color: var(--du-danger); }
.nm-root .nm-modal-title { margin: 0; font-family: var(--du-font-zh); font-size: 18px; font-weight: 600; line-height: 1.4; color: var(--du-text-1); }
.nm-root .nm-modal-desc { margin: 8px auto 0; max-width: 290px; font-size: 13px; line-height: 1.6; color: var(--du-text-2); word-break: break-word; }
.nm-root .nm-modal-actions { display: flex; justify-content: center; gap: 10px; margin-top: 22px; }
.nm-root .nm-modal-actions .nm-btn { flex: 1 1 0; }

/* ---------- 动效 ---------- */
@keyframes nm-rise { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: translateY(0); } }
@keyframes nm-fade { from { opacity: 0; } to { opacity: 1; } }
@keyframes nm-pop { from { opacity: 0; transform: translateY(-4px) scale(.98); } to { opacity: 1; transform: translateY(0) scale(1); } }
@keyframes nm-modal-in { from { opacity: 0; transform: scale(.85); } to { opacity: 1; transform: scale(1); } }
@keyframes nm-spin { to { transform: rotate(360deg); } }
@keyframes nm-shimmer { 0% { background-position: -400px 0; } 100% { background-position: 400px 0; } }

/* ---------- 响应式 ---------- */
@media (max-width: 1100px) {
  .nm-root .nm-topbar { padding: 0 24px; }
  .nm-root .nm-page { padding: 24px 24px 36px; }
  .nm-root .nm-kpis { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .nm-root .nm-skel-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
@media (max-width: 760px) {
  .nm-root .nm-hero { flex-direction: column; gap: 12px; }
  .nm-root .nm-hero-side { flex-direction: row; align-items: center; flex-wrap: wrap; padding-top: 0; }
  .nm-root .nm-list-pane { position: static; flex: 1 1 100%; max-width: none; min-width: 0; width: 100%; }
  .nm-root .nm-detail-pane { flex: 1 1 100%; min-width: 0; width: 100%; }
}
@media (max-width: 640px) {
  .nm-root .nm-topbar { height: auto; min-height: 64px; padding: 10px 16px; }
  .nm-root .nm-breadcrumb { display: none; }
  .nm-root .nm-page { padding: 20px 16px 32px; }
  .nm-root .nm-h1 { font-size: 24px; }
  .nm-root .nm-kpis { grid-template-columns: 1fr; gap: 12px; }
  .nm-root .nm-kpi-value { font-size: 24px; }
  .nm-root .nm-kpi-value.is-compact { font-size: 20px; }
  .nm-root .nm-tabs { gap: 20px; }
  .nm-root .nm-btn { height: 44px; }
  .nm-root .nm-btn--sm { height: 36px; }
  .nm-root .nm-input, .nm-root .nm-select-trigger { height: 44px; }
  .nm-root .nm-empty { padding: 32px 12px; }
  .nm-root .nm-skel-grid { grid-template-columns: 1fr; }
  .nm-root .nm-detail-actions { width: 100%; }
  .nm-root .nm-modal-actions { flex-direction: column-reverse; }
  .nm-root .nm-modal-actions .nm-btn { width: 100%; flex: none; }
}
@media (prefers-reduced-motion: reduce) {
  .nm-root *, .nm-root *::before, .nm-root *::after { animation-duration: .01ms !important; animation-iteration-count: 1 !important; transition-duration: .01ms !important; scroll-behavior: auto !important; }
}
@media (prefers-reduced-transparency: reduce) {
  .nm-root .nm-modal-overlay { backdrop-filter: none; -webkit-backdrop-filter: none; background: rgba(15,27,60,.6); }
}
`

    // ---------------------------------------------------------------- 基础工具
    const cx = (...parts) => parts.filter(Boolean).join(' ')

    const platformLabel = (key) => {
      const found = PLATFORMS.find((item) => item.key === key)
      return found ? found.label : '其他'
    }

    const splitList = (value) => {
      if (Array.isArray(value)) return value.map((item) => String(item).trim()).filter(Boolean)
      return String(value || '')
        .split(/[\n、，,;；]+/)
        .map((item) => item.trim())
        .filter(Boolean)
    }

    const fmtTime = (value) => {
      if (!value) return '—'
      const date = new Date(value)
      if (Number.isNaN(date.getTime())) return String(value)
      const pad = (n) => String(n).padStart(2, '0')
      return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`
    }

    const fmtDateOnly = (value) => {
      if (!value) return ''
      const date = new Date(value)
      if (Number.isNaN(date.getTime())) return ''
      const pad = (n) => String(n).padStart(2, '0')
      return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
    }

    /** 与 Host 端 lib/followers.js 的 formatCount() 保持同一格式。 */
    const fmtCount = (value) => {
      const num = Number(value)
      if (!Number.isFinite(num)) return ''
      const trim = (text) => String(text).replace(/\.0$/, '')
      if (num >= 1e8) return `${trim((num / 1e8).toFixed(1))}亿`
      if (num >= 1e4) return `${trim((num / 1e4).toFixed(1))}万`
      return String(Math.max(0, Math.round(num)))
    }

    /** 与 Host 端 describeFollowers() 保持同一格式。 */
    const followersBrief = (account) => {
      const rawCount = account && account.followersCount
      if (rawCount === null || rawCount === undefined || rawCount === '') return String((account && account.followers) || '')
      const count = Number(rawCount)
      if (!Number.isFinite(count)) return String((account && account.followers) || '')
      const exact = count.toLocaleString('zh-CN')
      const display = String((account && account.followers) || '')
      const summarized = display && display !== fmtCount(count) ? `${display}（${exact}）` : exact
      const when = account.followersUpdatedAt ? `，${fmtDateOnly(account.followersUpdatedAt)} 采集` : ''
      const source = account.followersSource === 'auto' ? '自动采集' : account.followersSource === 'manual' ? '手动填写' : ''
      return `${summarized}${when}${source ? `，${source}` : ''}`
    }

    /** 与 Host 端 describePlatformAccount() 保持同一格式。 */
    const platformAccountBrief = (account) => {
      const parts = [platformLabel(account.platform)]
      if (account.name) parts.push(`账号 ${account.name}`)
      if (account.handle) parts.push(String(account.handle))
      if (account.uid) parts.push(`ID ${account.uid}`)
      if (account.homepage) parts.push(`主页 ${account.homepage}`)
      const followers = followersBrief(account)
      if (followers) parts.push(`粉丝量 ${followers}`)
      if (account.note) parts.push(`备注 ${account.note}`)
      return parts.join('｜')
    }

    /** 与 Host 端 buildBrief() 保持同一格式。platforms 由「平台账号」页签里关联的账号提供。 */
    const briefOf = (source, platforms) => {
      const cardData = source || {}
      const name = String(cardData.name || '').trim() || '未命名定位卡'
      const lines = []
      lines.push(`# 账号定位卡：${name}`)
      lines.push('')
      lines.push('> 以下为该定位卡的信息，用于生成口播文案 / 短视频脚本。请严格遵循；未填写的信息视为未知，不要编造。')
      lines.push('')
      lines.push(`- 定位卡：${name}`)
      if (cardData.stage) lines.push(`- 账号阶段：${cardData.stage}`)
      const linked = Array.isArray(platforms) ? platforms : []
      if (linked.length === 0) {
        lines.push('- 关联平台账号：未关联')
      } else {
        lines.push('- 关联平台账号：')
        linked.forEach((account, index) => lines.push(`  ${index + 1}. ${platformAccountBrief(account)}`))
      }
      if (cardData.niche) lines.push(`- 内容赛道：${cardData.niche}`)
      if (cardData.audience) lines.push(`- 目标受众：${cardData.audience}`)
      if (cardData.persona) lines.push(`- 人设标签：${cardData.persona}`)
      if (cardData.value) lines.push(`- 核心价值主张：${cardData.value}`)
      const pillars = splitList(cardData.pillars)
      if (pillars.length > 0) {
        lines.push('- 内容支柱：')
        pillars.forEach((item, index) => lines.push(`  ${index + 1}. ${item}`))
      }
      if (cardData.tone) lines.push(`- 语气风格：${cardData.tone}`)
      if (cardData.hookStyle) lines.push(`- 开场钩子偏好：${cardData.hookStyle}`)
      if (cardData.differentiator) lines.push(`- 差异化记忆点：${cardData.differentiator}`)
      if (cardData.goal) lines.push(`- 当前阶段目标：${cardData.goal}`)
      if (cardData.monetization) lines.push(`- 变现方式：${cardData.monetization}`)
      const taboo = splitList(cardData.taboo)
      if (taboo.length > 0) lines.push(`- 禁忌与红线：${taboo.join('；')}`)
      const keywords = splitList(cardData.keywords)
      if (keywords.length > 0) lines.push(`- 关键词 / 标签：${keywords.join('、')}`)
      if (cardData.references) lines.push(`- 对标账号：${cardData.references}`)
      if (cardData.notes) lines.push(`- 补充说明：${cardData.notes}`)
      return lines.join('\n')
    }

    const msg = (cause) => {
      if (!cause) return '未知错误'
      if (typeof cause === 'string') return cause
      return String(cause.message || cause)
    }

    const getJson = async (path) => {
      const response = await fetch(path, { credentials: 'same-origin', cache: 'no-store' })
      const data = await response.json().catch(() => null)
      if (!response.ok || !data || data.ok === false) throw new Error((data && (data.message || data.error)) || `${response.status} ${response.statusText}`)
      return data
    }

    const postJson = async (path, body) => {
      const response = await fetch(path, {
        method: 'POST',
        credentials: 'same-origin',
        cache: 'no-store',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body === undefined ? {} : body),
      })
      const data = await response.json().catch(() => null)
      if (!response.ok || !data || data.ok === false) {
        const detail = data && (data.hint ? `${data.message || data.error}（${data.hint}）` : data.message || data.error)
        const error = new Error(detail || `${response.status} ${response.statusText}`)
        // 保留错误码与 hint，面板可以按错误码给用户能执行的文案，而不是把工具参数写法抛给用户。
        error.code = (data && data.error) || 'http_error'
        error.hint = (data && data.hint) || ''
        throw error
      }
      return data
    }

    const copyText = async (text) => {
      if (!navigator.clipboard || typeof navigator.clipboard.writeText !== 'function') {
        throw new Error('当前浏览器不支持自动复制，请在预览框里手动选中复制')
      }
      await navigator.clipboard.writeText(text)
    }

    const emptyForm = () => ({
      id: '',
      name: '',
      stage: '冷启动',
      niche: '',
      audience: '',
      persona: '',
      value: '',
      pillars: '',
      tone: '',
      hookStyle: '',
      differentiator: '',
      goal: '',
      monetization: '',
      taboo: '',
      keywords: '',
      references: '',
      notes: '',
    })

    const formOf = (source) => {
      const next = emptyForm()
      for (const key of Object.keys(next)) {
        if (source && source[key] !== undefined && source[key] !== null) next[key] = String(source[key])
      }
      if (!next.stage) next.stage = '冷启动'
      return next
    }

    /** 平台账号表单（独立实体，cardId 表示关联到哪张定位卡）。 */
    const emptyAccountForm = (cardId = '') => ({
      id: '',
      cardId,
      platform: 'douyin',
      name: '',
      uid: '',
      homepage: '',
      handle: '',
      note: '',
      followers: '',
      followersCount: null,
      followersUpdatedAt: '',
      followersSource: '',
    })

    const accountFormOf = (source) => {
      const next = emptyAccountForm()
      if (!source) return next
      for (const key of Object.keys(next)) {
        if (source[key] !== undefined && source[key] !== null) next[key] = String(source[key])
      }
      if (!next.platform) next.platform = 'douyin'
      return next
    }

    /** 账号表单是否填了关键信息（平台 + 至少一个标识）。 */
    const hasAccountContent = (item) =>
      Boolean(
        String(item.platform || '').trim() &&
          (String(item.name || '').trim() ||
            String(item.uid || '').trim() ||
            String(item.homepage || '').trim() ||
            String(item.handle || '').trim()),
      )

    const SAMPLE_FORM = {
      ...emptyForm(),
      name: '老板IP',
      stage: '成长期',
      niche: '企业管理 / 老板心法',
      audience: '30-45 岁中小企业老板，公司 20-100 人，最头疼招人和现金流',
      persona: '干了 15 年实业的老板，踩过坑、现在带 80 人团队',
      value: '用自己踩过的坑讲管理，不给正确的废话，只给能落地的动作',
      pillars: '招人用人\n现金流管理\n老板该不该亲自下场',
      tone: '口语化、直接，像跟朋友喝茶时聊天',
      hookStyle: '开头用一句反常识结论或自己的失败经历抓注意力',
      differentiator: '每条视频都讲一个自己真实踩过的坑，并给出具体做法',
      goal: '3 个月抖音涨到 5 万粉，视频号跑通私域',
      monetization: '企业咨询 + 老板私董会',
      taboo: '不承诺保过、不贩卖焦虑、不聊具体公司八卦',
      keywords: '管理、招人、现金流、老板',
      references: '@某某老板IP',
      notes: '示例数据，可直接改成自己账号的内容',
    }

    // ---------------------------------------------------------------- 内联 SVG 图标
    // 统一 24 viewBox、fill:none、stroke:currentColor、2px 圆角描边；尺寸只用 16 / 20 / 24 / 26 / 32。
    const ICONS = {
      refresh: [
        ['path', { d: 'M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8' }],
        ['path', { d: 'M21 3v5h-5' }],
        ['path', { d: 'M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16' }],
        ['path', { d: 'M8 16H3v5' }],
      ],
      clock: [['circle', { cx: 12, cy: 12, r: 10 }], ['path', { d: 'M12 6v6l4 2' }]],
      layers: [
        ['path', { d: 'M12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83Z' }],
        ['path', { d: 'm22 17.65-9.17 4.16a2 2 0 0 1-1.66 0L2 17.65' }],
        ['path', { d: 'm22 12.65-9.17 4.16a2 2 0 0 1-1.66 0L2 12.65' }],
      ],
      'id-card': [
        ['rect', { x: 2, y: 5, width: 20, height: 14, rx: 2, ry: 2 }],
        ['circle', { cx: 8, cy: 12, r: 2 }],
        ['path', { d: 'M16 10h4' }],
        ['path', { d: 'M16 14h4' }],
      ],
      'at-sign': [
        ['circle', { cx: 12, cy: 12, r: 4 }],
        ['path', { d: 'M16 8v5a3 3 0 0 0 6 0v-1a10 10 0 1 0-4 8' }],
      ],
      'trending-up': [
        ['polyline', { points: '22 7 13.5 15.5 8.5 10.5 2 17' }],
        ['polyline', { points: '16 7 22 7 22 13' }],
      ],
      'chevron-down': [['path', { d: 'm6 9 6 6 6-6' }]],
      'chevron-right': [['path', { d: 'm9 18 6-6-6-6' }]],
      'arrow-left': [['path', { d: 'M19 12H5' }], ['path', { d: 'm12 19-7-7 7-7' }]],
      check: [['path', { d: 'M20 6 9 17l-5-5' }]],
      plus: [['path', { d: 'M5 12h14' }], ['path', { d: 'M12 5v14' }]],
      'plus-circle': [['circle', { cx: 12, cy: 12, r: 10 }], ['path', { d: 'M12 8v8' }], ['path', { d: 'M8 12h8' }]],
      search: [['circle', { cx: 11, cy: 11, r: 8 }], ['path', { d: 'm21 21-4.35-4.35' }]],
      trash: [
        ['path', { d: 'M3 6h18' }],
        ['path', { d: 'M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6' }],
        ['path', { d: 'M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2' }],
        ['path', { d: 'M10 11v6' }],
        ['path', { d: 'M14 11v6' }],
      ],
      copy: [
        ['rect', { x: 8, y: 8, width: 14, height: 14, rx: 2, ry: 2 }],
        ['path', { d: 'M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2' }],
      ],
      save: [
        ['path', { d: 'M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z' }],
        ['path', { d: 'M17 21v-8H7v8' }],
        ['path', { d: 'M7 3v5h8' }],
      ],
      download: [
        ['path', { d: 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4' }],
        ['polyline', { points: '7 10 12 15 17 10' }],
        ['line', { x1: 12, y1: 15, x2: 12, y2: 3 }],
      ],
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
      lock: [
        ['rect', { x: 3, y: 11, width: 18, height: 11, rx: 2, ry: 2 }],
        ['path', { d: 'M7 11V7a5 5 0 0 1 10 0v4' }],
      ],
      info: [
        ['circle', { cx: 12, cy: 12, r: 10 }],
        ['path', { d: 'M12 16v-4' }],
        ['path', { d: 'M12 8h.01' }],
      ],
      'alert-circle': [
        ['circle', { cx: 12, cy: 12, r: 10 }],
        ['path', { d: 'M12 8v4' }],
        ['path', { d: 'M12 16h.01' }],
      ],
      'alert-triangle': [
        ['path', { d: 'M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z' }],
        ['path', { d: 'M12 9v4' }],
        ['path', { d: 'M12 17h.01' }],
      ],
      'check-circle': [['circle', { cx: 12, cy: 12, r: 10 }], ['path', { d: 'm8.5 12.5 2.5 2.5 4.5-5.5' }]],
      'wifi-off': [
        ['path', { d: 'M2 2l20 20' }],
        ['path', { d: 'M8.5 16.5a5 5 0 0 1 7 0' }],
        ['path', { d: 'M5 12.55a10 10 0 0 1 5.17-2.69' }],
        ['path', { d: 'M19 12.55a10 10 0 0 0-5.5-2.74' }],
        ['path', { d: 'M2 8.82a15 15 0 0 1 4.17-2.65' }],
        ['path', { d: 'M22 8.82a15 15 0 0 0-11.28-4.6' }],
        ['path', { d: 'M12 20h.01' }],
      ],
      sparkles: [
        ['path', { d: 'M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3z' }],
        ['path', { d: 'M19 15l.9 2.1L22 18l-2.1.9L19 21l-.9-2.1L16 18l2.1-.9L19 15z' }],
        ['path', { d: 'M5 3v4' }],
        ['path', { d: 'M3 5h4' }],
      ],
      'message-square': [['path', { d: 'M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z' }]],
      target: [
        ['circle', { cx: 12, cy: 12, r: 10 }],
        ['circle', { cx: 12, cy: 12, r: 6 }],
        ['circle', { cx: 12, cy: 12, r: 2 }],
      ],
      lightbulb: [
        ['path', { d: 'M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5' }],
        ['path', { d: 'M9 18h6' }],
        ['path', { d: 'M10 22h4' }],
      ],
      shield: [
        ['path', { d: 'M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z' }],
      ],
      link: [
        ['path', { d: 'M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71' }],
        ['path', { d: 'M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71' }],
      ],
      video: [
        ['rect', { x: 2, y: 6, width: 14, height: 12, rx: 2, ry: 2 }],
        ['path', { d: 'm22 8-6 4 6 4V8Z' }],
      ],
      heart: [
        ['path', { d: 'M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z' }],
      ],
      tv: [
        ['rect', { x: 2, y: 3, width: 20, height: 14, rx: 2, ry: 2 }],
        ['path', { d: 'M8 21h8' }],
        ['path', { d: 'M12 17v4' }],
      ],
      play: [['polygon', { points: '6 3 20 12 6 21 6 3' }]],
      zap: [['path', { d: 'M4 14a1 1 0 0 1-.78-1.63l9.9-10.2a.5.5 0 0 1 .86.46l-1.92 6.02A1 1 0 0 0 13 10h7a1 1 0 0 1 .78 1.63l-9.9 10.2a.5.5 0 0 1-.86-.46l1.92-6.02A1 1 0 0 0 11 14z' }]],
      music: [
        ['path', { d: 'M9 18V5l12-2v13' }],
        ['circle', { cx: 6, cy: 18, r: 3 }],
        ['circle', { cx: 18, cy: 16, r: 3 }],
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

    /** 左侧边栏图标 / 品牌标：扩音器，2px 描边。 */
    function WorkbenchIcon({ size = 16, active = false }) {
      return h(
        'svg',
        {
          width: size,
          height: size,
          viewBox: '0 0 24 24',
          fill: 'none',
          stroke: 'currentColor',
          strokeWidth: active ? 2.2 : 2,
          strokeLinecap: 'round',
          strokeLinejoin: 'round',
          'aria-hidden': true,
          focusable: 'false',
        },
        h('path', { d: 'M4 9.6v4.8a1.4 1.4 0 0 0 1.4 1.4h2.3l6.6 3.9V4.3L7.7 8.2H5.4A1.4 1.4 0 0 0 4 9.6z' }),
        h('path', { d: 'M17.4 8.7a4.8 4.8 0 0 1 0 6.6' }),
      )
    }

    // ---------------------------------------------------------------- 基础组件
    function Pill({ tone = 'neutral', icon, dot = false, children, style }) {
      return h(
        'span',
        { className: `nm-tag nm-tag--${tone}`, style },
        dot ? h('span', { className: 'nm-dot' }) : null,
        icon ? h(Icon, { name: icon, size: 16 }) : null,
        children,
      )
    }

    function Button({ variant = 'ghost', size = 'md', icon, loading = false, disabled = false, onClick, title, children, autoFocus, ariaLabel, className, id }) {
      const hasText = children !== undefined && children !== null && children !== ''
      return h(
        'button',
        {
          type: 'button',
          id,
          title,
          'aria-label': ariaLabel || (hasText ? undefined : title),
          disabled: disabled || loading,
          onClick,
          autoFocus: Boolean(autoFocus),
          'aria-busy': loading || undefined,
          className: cx('nm-btn', `nm-btn--${variant}`, size === 'sm' && 'nm-btn--sm', !hasText && 'nm-btn--icon', className),
        },
        loading ? h('span', { className: 'nm-spinner', 'aria-hidden': true }) : icon ? h(Icon, { name: icon, size: 16 }) : null,
        hasText ? h('span', null, children) : null,
      )
    }

    function Alert({ tone = 'info', icon, children, style, action }) {
      const fallback = tone === 'success' ? 'check-circle' : tone === 'danger' ? 'alert-circle' : tone === 'warning' ? 'alert-triangle' : 'info'
      return h(
        'div',
        { className: `nm-alert nm-alert--${tone}`, role: tone === 'danger' ? 'alert' : 'status', style },
        h(Icon, { name: icon || fallback, size: 18 }),
        h(
          'div',
          { className: 'nm-alert-body' },
          h('div', { className: 'nm-alert-text' }, children),
          action ? h('div', { className: 'nm-alert-action' }, action) : null,
        ),
      )
    }

    function EmptyState({ icon = 'plus-circle', tone = 'brand', title, desc, action }) {
      return h(
        'div',
        { className: 'nm-empty' },
        h('div', { className: `nm-empty-icon${tone === 'brand' ? '' : ` is-${tone}`}` }, h(Icon, { name: icon, size: 32 })),
        h('div', { className: 'nm-empty-title' }, title),
        desc ? h('div', { className: 'nm-empty-desc' }, desc) : null,
        action ? h('div', { className: 'nm-empty-action' }, action) : null,
      )
    }

    /** 数字 count-up：首帧渲染最终值，effect 里从 0 滚到目标值（1200ms ease-out）。 */
    function AnimatedNumber({ value, format }) {
      const ref = useRef(null)
      useEffect(() => {
        const el = ref.current
        if (!el) return
        const target = Number(value) || 0
        const reduced =
          typeof window !== 'undefined' &&
          typeof window.matchMedia === 'function' &&
          window.matchMedia('(prefers-reduced-motion: reduce)').matches
        if (reduced || typeof window === 'undefined' || typeof window.requestAnimationFrame !== 'function') {
          el.textContent = format ? format(target) : String(target)
          return
        }
        let raf = 0
        const start = typeof performance !== 'undefined' ? performance.now() : Date.now()
        const duration = 1200
        const tick = (now) => {
          const progress = Math.min(1, Math.max(0, (now - start) / duration))
          const eased = 1 - Math.pow(1 - progress, 3)
          el.textContent = format ? format(Math.round(target * eased)) : String(Math.round(target * eased))
          if (progress < 1) raf = window.requestAnimationFrame(tick)
          else el.textContent = format ? format(target) : String(target)
        }
        raf = window.requestAnimationFrame(tick)
        return () => {
          if (raf && typeof window.cancelAnimationFrame === 'function') window.cancelAnimationFrame(raf)
        }
      }, [value])
      const initial = format ? format(Number(value) || 0) : String(Number(value) || 0)
      return h('span', { ref, className: 'nm-num' }, initial)
    }

    function StatCard({ label, value, icon, numeric = false, format, compact = false }) {
      return h(
        'div',
        { className: 'nm-kpi' },
        h(
          'div',
          { className: 'nm-kpi-head' },
          h('div', { className: 'nm-kpi-icon' }, h(Icon, { name: icon, size: 20 })),
          h('div', { className: 'nm-kpi-label' }, label),
        ),
        h(
          'div',
          { className: `nm-kpi-value${compact ? ' is-compact' : ''}` },
          numeric ? h(AnimatedNumber, { value, format }) : String(value),
        ),
      )
    }

    /**
     * 表单项：label 包住控件，点标签即可聚焦；hint 在标签外，不混进可访问名称。
     * plain 用于自绘下拉（下拉面板不是表单控件，避免嵌套在 label 里触发 label 激活行为）。
     */
    function Field({ label, hint: hintText, children, plain = false }) {
      const labelNode = plain ? 'div' : 'label'
      return h(
        'div',
        { className: 'nm-field' },
        h(labelNode, { className: 'nm-field-label' }, h('span', { className: 'nm-field-label-text' }, label), children),
        hintText ? h('div', { className: 'nm-field-hint' }, hintText) : null,
      )
    }

    /**
     * 自绘下拉：替代 native select。触发按钮支持 Enter / Space / 方向键 / Home / End / ESC，
     * 点击外部关闭，选中项带品牌底与对勾；回调仍按原 onChange({ target: { value } }) 约定。
     */
    function Select({ value, options, onChange, ariaLabel, disabled = false, className, id }) {
      const [open, setOpen] = useState(false)
      const [active, setActive] = useState(-1)
      const wrapRef = useRef(null)
      const listId = `nm-listbox-${id || 'select'}`
      const list = Array.isArray(options) ? options : []
      let currentIndex = -1
      for (let i = 0; i < list.length; i += 1) {
        if (String(list[i].value) === String(value)) {
          currentIndex = i
          break
        }
      }
      if (currentIndex < 0) currentIndex = 0
      const current = list[currentIndex] || { value: '', label: '请选择' }

      const commit = (index) => {
        const option = list[index]
        if (!option) return
        setOpen(false)
        setActive(-1)
        if (typeof onChange === 'function') onChange({ target: { value: option.value } })
      }
      const close = () => {
        setOpen(false)
        setActive(-1)
      }
      const openAt = (index) => {
        setOpen(true)
        setActive(index)
      }
      const onKeyDown = (event) => {
        if (disabled) return
        const key = event.key
        if (key === 'ArrowDown') {
          event.preventDefault()
          if (!open) openAt(currentIndex)
          else setActive((active + 1 + list.length) % Math.max(1, list.length))
          return
        }
        if (key === 'ArrowUp') {
          event.preventDefault()
          if (!open) openAt(currentIndex)
          else setActive((active - 1 + list.length) % Math.max(1, list.length))
          return
        }
        if (key === 'Home' && open) {
          event.preventDefault()
          setActive(0)
          return
        }
        if (key === 'End' && open) {
          event.preventDefault()
          setActive(list.length - 1)
          return
        }
        if (key === 'Enter' || key === ' ') {
          if (open) {
            event.preventDefault()
            commit(active >= 0 ? active : currentIndex)
          }
          return
        }
        if (key === 'Escape' && open) {
          event.preventDefault()
          close()
          return
        }
        if (key === 'Tab' && open) close()
      }

      useEffect(() => {
        if (!open) return
        const onDoc = (event) => {
          const wrap = wrapRef.current
          if (wrap && event && event.target && typeof wrap.contains === 'function' && wrap.contains(event.target)) return
          setOpen(false)
          setActive(-1)
        }
        if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') document.addEventListener('mousedown', onDoc)
        return () => {
          if (typeof document !== 'undefined' && typeof document.removeEventListener === 'function') document.removeEventListener('mousedown', onDoc)
        }
      }, [open])

      return h(
        'div',
        { className: cx('nm-select', className), ref: wrapRef },
        h(
          'button',
          {
            type: 'button',
            id,
            className: cx('nm-select-trigger', open && 'is-open'),
            role: 'combobox',
            'aria-haspopup': 'listbox',
            'aria-expanded': open,
            'aria-controls': listId,
            'aria-label': ariaLabel,
            'aria-activedescendant': open && active >= 0 ? `${listId}-opt-${active}` : undefined,
            disabled,
            onClick: (event) => {
              // 阻止 label 激活行为二次触发按钮，避免点选项后又被重新打开。
              if (event && typeof event.preventDefault === 'function') event.preventDefault()
              if (disabled) return
              if (open) close()
              else openAt(currentIndex)
            },
            onKeyDown,
          },
          h('span', { className: 'nm-select-value' }, current.label),
          h(Icon, { name: 'chevron-down', size: 16 }),
        ),
        open
          ? h(
              'div',
              { className: 'nm-select-panel', id: listId, role: 'listbox', 'aria-label': ariaLabel },
              list.map((option, index) => {
                const selected = String(option.value) === String(value)
                return h(
                  'div',
                  {
                    key: `${String(option.value)}-${index}`,
                    id: `${listId}-opt-${index}`,
                    role: 'option',
                    'aria-selected': selected,
                    className: cx('nm-select-option', selected && 'is-selected', index === active && 'is-active'),
                    onMouseDown: (event) => {
                      if (event && typeof event.preventDefault === 'function') event.preventDefault()
                    },
                    onMouseEnter: () => setActive(index),
                    onClick: (event) => {
                      if (event && typeof event.preventDefault === 'function') event.preventDefault()
                      if (event && typeof event.stopPropagation === 'function') event.stopPropagation()
                      commit(index)
                    },
                  },
                  h('span', { className: 'nm-select-option-label' }, option.label),
                  selected ? h(Icon, { name: 'check', size: 14, strokeWidth: 3 }) : null,
                )
              }),
            )
          : null,
      )
    }

    /** MindLink Confirm：360px 卡片、56px 图标容器、危险实心按钮、Tab 焦点圈定。 */
    function ConfirmDialog({ tone = 'danger', icon = 'trash', title, description, cancelLabel = '取消', confirmLabel, confirmVariant = 'danger', loading = false, onCancel, onConfirm }) {
      return h(
        'div',
        {
          className: 'nm-modal-overlay',
          onMouseDown: (event) => {
            if (event && event.target === event.currentTarget) onCancel()
          },
        },
        h(
          'div',
          {
            className: 'nm-modal',
            role: 'dialog',
            'aria-modal': 'true',
            'aria-labelledby': 'nm-confirm-title',
            'aria-describedby': 'nm-confirm-desc',
            onKeyDown: (event) => {
              if (event.key !== 'Tab') return
              const scope = event.currentTarget
              if (!scope || typeof scope.querySelectorAll !== 'function') return
              const nodes = scope.querySelectorAll('button:not([disabled])')
              if (!nodes.length) return
              const first = nodes[0]
              const last = nodes[nodes.length - 1]
              const focused = typeof document !== 'undefined' ? document.activeElement : null
              if (event.shiftKey && focused === first) {
                event.preventDefault()
                last.focus()
              } else if (!event.shiftKey && focused === last) {
                event.preventDefault()
                first.focus()
              }
            },
          },
          h('div', { className: `nm-modal-icon${tone === 'danger' ? ' is-danger' : ''}` }, h(Icon, { name: icon, size: 26 })),
          h('h3', { id: 'nm-confirm-title', className: 'nm-modal-title' }, title),
          h('p', { id: 'nm-confirm-desc', className: 'nm-modal-desc' }, description),
          h(
            'div',
            { className: 'nm-modal-actions' },
            h(Button, { variant: 'secondary', onClick: onCancel, disabled: loading, autoFocus: true }, cancelLabel),
            h(Button, { variant: confirmVariant, icon: confirmVariant === 'danger' ? 'trash' : undefined, loading, onClick: onConfirm }, confirmLabel),
          ),
        ),
      )
    }

    function LoadingSkeleton() {
      return h(
        'div',
        { className: 'nm-skeleton', role: 'status', 'aria-live': 'polite' },
        h('div', { className: 'nm-skeleton-text' }, h('span', { className: 'nm-spinner nm-spinner--brand', 'aria-hidden': true }), h('span', null, '加载中…')),
        h(
          'div',
          { className: 'nm-skel-grid', 'aria-hidden': true },
          [0, 1, 2, 3].map((index) => h('div', { key: index, className: 'nm-skel nm-skel-kpi' })),
        ),
        h('div', { className: 'nm-skel nm-skel-block', 'aria-hidden': true }),
      )
    }

    /** 左侧定位卡列表的一行：点一下就在右侧打开这张卡。linked 是它关联的平台账号。 */
    function CardListRow({ item, linked = [], selected, onSelect }) {
      const platforms = Array.isArray(linked) ? linked : []
      const followers = platforms.reduce((sum, account) => {
        const count = Number(account && account.followersCount)
        return sum + (Number.isFinite(count) ? count : 0)
      }, 0)
      return h(
        'button',
        {
          type: 'button',
          className: cx('nm-list-row', selected && 'is-selected'),
          'aria-pressed': selected,
          onClick: onSelect,
        },
        h('span', { className: 'nm-list-icon' }, h(Icon, { name: 'id-card', size: 20 })),
        h(
          'span',
          { className: 'nm-list-body' },
          h(
            'span',
            { className: 'nm-list-head' },
            h('span', { className: 'nm-list-name' }, item.name || '未命名定位卡'),
            item.stage ? h(Pill, { tone: selected ? 'brand' : 'neutral' }, item.stage) : null,
          ),
          h(
            'span',
            { className: 'nm-list-meta' },
            h('span', null, `${platforms.length} 个平台账号`),
            followers ? h('span', null, `粉丝 ${fmtCount(followers)}`) : null,
            h('span', { className: 'nm-list-date nm-mono' }, fmtDateOnly(item.updatedAt)),
          ),
        ),
        h('span', { className: 'nm-list-chevron' }, h(Icon, { name: 'chevron-right', size: 16 })),
      )
    }

    /** 账号列表的一行：点一下就在右侧打开这个账号。 */
    function AccountListRow({ item, cardName, capability, selected, onSelect }) {
      return h(
        'button',
        {
          type: 'button',
          className: cx('nm-list-row', 'nm-list-row--account', selected && 'is-selected'),
          'aria-pressed': selected,
          onClick: onSelect,
        },
        h('span', { className: 'nm-list-icon' }, h(Icon, { name: PLATFORM_ICONS[item.platform] || 'at-sign', size: 20 })),
        h(
          'span',
          { className: 'nm-list-body' },
          h(
            'span',
            { className: 'nm-list-head' },
            h(Pill, { tone: selected ? 'brand' : 'neutral' }, platformLabel(item.platform)),
            h('span', { className: 'nm-list-name' }, item.name || item.handle || item.uid || '未命名账号'),
          ),
          h(
            'span',
            { className: 'nm-list-meta' },
            h('span', { className: 'nm-mono' }, followersBrief(item) || '未采集'),
            h('span', { className: 'nm-list-card' }, cardName ? `定位卡：${cardName}` : '未关联'),
          ),
          h('span', { className: 'nm-list-cap' }, capability.autoLabel || '仅手动填写'),
        ),
        h('span', { className: 'nm-list-chevron' }, h(Icon, { name: 'chevron-right', size: 16 })),
      )
    }

    function WorkbenchPanel() {
      const [data, setData] = useState(null)
      const [loadError, setLoadError] = useState('')
      const [notice, setNotice] = useState(null)
      const [busy, setBusy] = useState('')
      // 定位卡页签：'' 未选 / 'new' 新建中 / 定位卡 id
      const [selected, setSelected] = useState('')
      const [form, setForm] = useState(emptyForm)
      // 平台账号页签：'' 未选 / 'new' 新建中 / 平台账号 id
      const [accountSelected, setAccountSelected] = useState('')
      const [accountForm, setAccountForm] = useState(() => emptyAccountForm())
      const [query, setQuery] = useState('')
      const [platformFilter, setPlatformFilter] = useState('all')
      // 删除确认改为 MindLink 弹窗：confirmId 存「待删除的定位卡 id」，accountConfirmId 存「待删除的账号 id」
      const [confirmId, setConfirmId] = useState('')
      const [accountConfirmId, setAccountConfirmId] = useState('')
      const [syncingId, setSyncingId] = useState('')
      const [syncingAll, setSyncingAll] = useState(false)
      const [settingsDraft, setSettingsDraft] = useState(null)
      const [tab, setTab] = useState('cards')
      // MindLink v2.0 新增状态：页签滑动指示器位置 / 「填入示例」覆盖确认弹窗
      const [indicator, setIndicator] = useState({ left: 0, width: 0 })
      const [sampleConfirm, setSampleConfirm] = useState(false)

      const busyRef = useRef('')
      const tabRef = useRef('cards')
      const tabsRef = useRef(null)
      const tabRefs = useRef([])
      const scrollRef = useRef(null)
      const previousFocus = useRef(null)
      const modalOpen = Boolean(confirmId || accountConfirmId || sampleConfirm)
      useEffect(() => {
        busyRef.current = busy
      }, [busy])
      useEffect(() => {
        tabRef.current = tab
      }, [tab])

      const refresh = useCallback(async (options) => {
        const silent = Boolean(options && options.silent)
        try {
          const next = await getJson('/newmedia-workbench/state')
          setData(next)
          setLoadError('')
        } catch (cause) {
          if (!silent) setLoadError(msg(cause))
        }
      }, [])

      useEffect(() => {
        refresh()
        const timer = setInterval(() => {
          if (busyRef.current) return
          if (tabRef.current === 'settings') return
          if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return
          refresh({ silent: true })
        }, 8000)
        return () => clearInterval(timer)
      }, [refresh])

      // 页签滑动指示器：量当前选中项在页签容器里的位置与宽度（与战略企划部工作台同构）。
      useEffect(() => {
        const measure = () => {
          const wrap = tabsRef.current
          const list = tabRefs.current || []
          const index = TAB_IDS.indexOf(tab)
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

      // 确认弹窗：ESC / 遮罩关闭在组件内；这里负责 ESC 与关闭后的焦点归还。
      useEffect(() => {
        if (!modalOpen) return
        if (typeof document !== 'undefined') previousFocus.current = document.activeElement
        const onKey = (event) => {
          if (event.key === 'Escape') {
            setConfirmId('')
            setAccountConfirmId('')
            setSampleConfirm(false)
          }
        }
        if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') window.addEventListener('keydown', onKey)
        return () => {
          if (typeof window !== 'undefined' && typeof window.removeEventListener === 'function') window.removeEventListener('keydown', onKey)
          const prev = previousFocus.current
          if (prev && typeof prev.focus === 'function') {
            try {
              prev.focus()
            } catch {
              /* focus restore is best-effort */
            }
          }
        }
      }, [modalOpen])

      const doRefresh = async () => {
        if (busy) return
        setBusy('refresh')
        try {
          await refresh()
        } finally {
          setBusy('')
        }
      }

      const cards = useMemo(() => {
        const list = (data && Array.isArray(data.cards) ? data.cards : []).slice()
        list.sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')))
        return list
      }, [data])

      const accounts = useMemo(() => {
        const list = (data && Array.isArray(data.accounts) ? data.accounts : []).slice()
        list.sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')))
        return list
      }, [data])

      /** 某张定位卡关联的平台账号。 */
      const linkedOf = (cardId) => accounts.filter((item) => item.cardId === cardId)
      const cardNameOf = (cardId) => {
        const card = cards.find((item) => item.id === cardId)
        return card ? card.name : ''
      }

      const filtered = useMemo(() => {
        const q = query.trim().toLowerCase()
        return cards.filter((card) => {
          const linked = accounts.filter((item) => item.cardId === card.id)
          if (platformFilter !== 'all' && !linked.some((item) => item.platform === platformFilter)) return false
          if (!q) return true
          const haystack = [
            card.name,
            card.niche,
            card.audience,
            card.persona,
            card.value,
            card.keywords,
            card.references,
            ...linked.map((item) => `${item.name} ${item.uid} ${item.homepage}`),
          ]
            .map((value) => String(value || '').toLowerCase())
            .join('\n')
          return haystack.includes(q)
        })
      }, [cards, accounts, platformFilter, query])

      /** 平台能力表：来自 Host 的 capabilities，取不到时退回「仅手动填写」。 */
      const capabilityMap = useMemo(() => {
        const map = {}
        const list = data && Array.isArray(data.capabilities) ? data.capabilities : []
        for (const item of list) if (item && item.key) map[item.key] = item
        return map
      }, [data])
      const capabilityOf = (platform) => capabilityMap[platform] || { key: platform, auto: 'manual', autoLabel: '仅手动填写', note: '', needs: [] }
      const platformFields = (data && data.platformFields) || {}

      const startCreate = () => {
        setForm(emptyForm())
        setSelected('new')
        setNotice(null)
        setConfirmId('')
        setSampleConfirm(false)
      }
      const startEdit = (item) => {
        setForm(formOf(item))
        setSelected(String(item.id))
        setNotice(null)
        setConfirmId('')
        setSampleConfirm(false)
      }
      const clearSelection = () => {
        setSelected('')
        setNotice(null)
        setConfirmId('')
        setSampleConfirm(false)
      }
      /** 从凭证设置回到定位卡页签 */
      const backToCards = () => {
        setTab('cards')
        setNotice(null)
        setConfirmId('')
        setSampleConfirm(false)
      }
      const change = (field) => (event) => {
        const value = event && event.target ? event.target.value : ''
        setForm((prev) => ({ ...prev, [field]: value }))
      }

      // ---- 平台账号（独立页签）：选中 / 新建 / 修改
      const startCreateAccount = (cardId = '') => {
        setAccountForm(emptyAccountForm(cardId))
        setAccountSelected('new')
        setNotice(null)
        setAccountConfirmId('')
      }
      const startEditAccount = (item) => {
        setAccountForm(accountFormOf(item))
        setAccountSelected(String(item.id))
        setNotice(null)
        setAccountConfirmId('')
      }
      const clearAccountSelection = () => {
        setAccountSelected('')
        setNotice(null)
        setAccountConfirmId('')
      }
      /** 「新增平台账号」：如果定位卡页签正选中一张卡，就顺手预关联它。 */
      const startCreateAccountFromToolbar = () => startCreateAccount(selected && selected !== 'new' ? selected : '')
      const changeAccount = (field) => (event) => {
        const value = event && event.target ? event.target.value : ''
        setAccountForm((prev) => {
          const next = { ...prev, [field]: value }
          if (field === 'platform') {
            // 换平台后原来的账号 ID / 粉丝量都不再适用
            next.uid = ''
            next.homepage = ''
            next.followers = ''
            next.followersCount = null
            next.followersUpdatedAt = ''
            next.followersSource = ''
          }
          if (field === 'followers') {
            next.followersCount = null
            next.followersSource = 'manual'
            next.followersUpdatedAt = ''
          }
          return next
        })
      }

      const save = async (options) => {
        if (busy) return null
        if (!String(form.name || '').trim()) {
          setNotice({ kind: 'err', text: '请先填写定位卡名（例如「老板IP」）。' })
          return null
        }
        const keep = Boolean(options && options.keep)
        setBusy('save')
        setNotice(null)
        try {
          // 定位卡只保存人设字段；平台账号在「平台账号」页签单独维护并关联。
          const result = await postJson('/newmedia-workbench/save', { account: { ...form } })
          if (result.state) setData(result.state)
          setBusy('')
          if (!keep) {
            // 保存后仍留在右侧编辑区：新建的卡切换成「已保存」的 id，继续改还是同一条。
            const savedAccount = result && result.account ? result.account : null
            if (savedAccount && savedAccount.id) {
              setSelected(String(savedAccount.id))
              setForm(formOf(savedAccount))
            }
            setConfirmId('')
            setNotice({ kind: 'ok', text: `已保存定位卡「${String(form.name).trim()}」。之后在对话里说「按这个账号写口播文案」，AI 会读到它。` })
          }
          return result
        } catch (cause) {
          setBusy('')
          const duplicate = cause && cause.code === 'duplicate_name'
          setNotice({
            kind: 'err',
            text: duplicate ? '已有同名定位卡：换个名字，或在左侧选中那张卡直接改。' : `保存失败：${msg(cause)}`,
          })
          return null
        }
      }

      /** 把同步结果映射成通知样式：视频号/公众号「需手动填写」不算失败，用 warn 而不是红。 */
      const syncNotice = (result) => {
        if (!result || !result.total) return { kind: 'err', text: '还没有平台账号：到「平台账号」页签新增一个，再获取粉丝量。' }
        if (result.failed > 0) return { kind: result.synced > 0 || result.manual > 0 ? 'warn' : 'err', text: result.hint }
        return { kind: result.manual > 0 ? 'warn' : 'ok', text: result.hint }
      }

      /** 保存并立即获取这张卡下所有平台账号的粉丝量。 */
      const saveAndSync = async () => {
        if (busy) return
        if (!String(form.name || '').trim()) {
          setNotice({ kind: 'err', text: '请先填写定位卡名。' })
          return
        }
        const saved = await save({ keep: true })
        if (!saved || !saved.account) return
        setBusy('')
        setSyncingAll(true)
        try {
          const result = await postJson('/newmedia-workbench/followers/sync', { id: saved.account.id })
          if (result.state) setData(result.state)
          setSelected(String(saved.account.id))
          setForm(formOf(saved.account))
          setConfirmId('')
          setNotice(syncNotice(result))
        } catch (cause) {
          setNotice({ kind: 'err', text: `获取粉丝量失败：${msg(cause)}` })
        } finally {
          setSyncingAll(false)
          setBusy('')
        }
      }

      const remove = async (id) => {
        if (busy) return
        setBusy('delete')
        setNotice(null)
        try {
          const result = await postJson('/newmedia-workbench/delete', { id })
          if (result.state) setData(result.state)
          setBusy('')
          setConfirmId('')
          setSelected((current) => (String(current) === String(id) ? '' : current))
          setAccountForm((prev) => (prev.cardId === String(id) ? { ...prev, cardId: '' } : prev))
          setNotice({ kind: 'ok', text: '定位卡已删除；它关联的平台账号保留在「平台账号」页签，可重新关联。' })
        } catch (cause) {
          setBusy('')
          setConfirmId('')
          setNotice({ kind: 'err', text: `删除失败：${msg(cause)}` })
        }
      }

      const copy = async (source) => {
        try {
          await copyText(briefOf(source, linkedOf(String(source && source.id))))
          const label = String((source && source.name) || '').trim() || '未命名定位卡'
          setNotice({ kind: 'ok', text: `已复制「${label}」的口播上下文，可直接粘贴到对话里。` })
        } catch (cause) {
          setNotice({ kind: 'err', text: `复制失败：${msg(cause)}` })
        }
      }

      /** 单张定位卡：刷新它关联的所有平台账号的粉丝量。 */
      const syncCard = async (id) => {
        if (syncingId || syncingAll || busy) return
        const linked = linkedOf(String(id))
        if (linked.length === 0) {
          setNotice({ kind: 'err', text: '这张定位卡还没有关联平台账号：到「平台账号」页签新增或选中账号，把「关联定位卡」选成这张卡。' })
          return
        }
        setSyncingId(String(id))
        setNotice(null)
        try {
          const result = await postJson('/newmedia-workbench/followers/sync', { id })
          if (result.state) setData(result.state)
          setNotice(syncNotice(result))
        } catch (cause) {
          setNotice({ kind: 'err', text: `获取粉丝量失败：${msg(cause)}` })
        } finally {
          setSyncingId('')
        }
      }

      /** 单个平台账号：只刷这一个。 */
      const syncAccount = async (id) => {
        if (syncingId || syncingAll || busy) return
        setSyncingId(String(id))
        setNotice(null)
        try {
          const result = await postJson('/newmedia-workbench/followers/sync', { id })
          if (result.state) setData(result.state)
          setNotice(syncNotice(result))
        } catch (cause) {
          setNotice({ kind: 'err', text: `获取粉丝量失败：${msg(cause)}` })
        } finally {
          setSyncingId('')
        }
      }

      /** 一键获取全部平台账号的粉丝量。 */
      const syncAllFollow = async () => {
        if (syncingAll || syncingId || busy) return
        setSyncingAll(true)
        setNotice(null)
        try {
          const result = await postJson('/newmedia-workbench/followers/sync', {})
          if (result.state) setData(result.state)
          if (!result.total) setNotice({ kind: 'err', text: '还没有平台账号：到「平台账号」页签新增一个，再获取粉丝量。' })
          else setNotice(syncNotice(result))
        } catch (cause) {
          setNotice({ kind: 'err', text: `一键获取失败：${msg(cause)}` })
        } finally {
          setSyncingAll(false)
        }
      }

      // ---- 平台账号保存 / 删除 / 解除关联
      const saveAccountForm = async () => {
        if (busy) return null
        if (!hasAccountContent(accountForm)) {
          setNotice({ kind: 'err', text: '平台账号至少要选平台，并填「账号名 / 账号 ID / 主页」之一。' })
          return null
        }
        setBusy('account')
        setNotice(null)
        try {
          const payload = { ...accountForm }
          if (!payload.id) delete payload.id
          const result = await postJson('/newmedia-workbench/accounts/save', { account: payload })
          if (result.state) setData(result.state)
          if (result.account && result.account.id) {
            setAccountSelected(String(result.account.id))
            setAccountForm(accountFormOf(result.account))
          }
          setBusy('')
          setAccountConfirmId('')
          setNotice({ kind: 'ok', text: `平台账号已保存${accountForm.cardId ? `，并关联到「${cardNameOf(accountForm.cardId) || '定位卡'}」` : '（当前未关联定位卡）'}。` })
          return result
        } catch (cause) {
          setBusy('')
          setNotice({ kind: 'err', text: `保存平台账号失败：${msg(cause)}` })
          return null
        }
      }

      const removeAccount = async (id) => {
        if (busy) return
        setBusy('account-delete')
        setNotice(null)
        try {
          const result = await postJson('/newmedia-workbench/accounts/delete', { id })
          if (result.state) setData(result.state)
          setBusy('')
          setAccountConfirmId('')
          setAccountSelected((current) => (String(current) === String(id) ? '' : current))
          setNotice({ kind: 'ok', text: '平台账号已删除。' })
        } catch (cause) {
          setBusy('')
          setAccountConfirmId('')
          setNotice({ kind: 'err', text: `删除平台账号失败：${msg(cause)}` })
        }
      }

      /** 解除某张定位卡与某个账号的关联（账号保留）。 */
      const unlinkAccount = async (accountId) => {
        if (busy) return
        setBusy('unlink')
        setNotice(null)
        try {
          const result = await postJson('/newmedia-workbench/accounts/save', { account: { id: accountId, cardId: '' } })
          if (result.state) setData(result.state)
          setBusy('')
          setNotice({ kind: 'ok', text: '已解除关联；账号仍在「平台账号」页签，可重新关联。' })
        } catch (cause) {
          setBusy('')
          setNotice({ kind: 'err', text: `解除关联失败：${msg(cause)}` })
        }
      }

      /** 凭证设置：草稿里空值表示「不改动」。 */
      const openSettings = () => {
        const credentials = {}
        for (const item of (data && data.capabilities) || []) credentials[item.key] = { cookie: '', apiKey: '' }
        setSettingsDraft({
          timeoutMs: String((data && data.settings && data.settings.timeoutMs) || 12000),
          proxy: (data && data.settings && data.settings.proxy) || '',
          credentials,
        })
        setTab('settings')
        setNotice(null)
        setConfirmId('')
        setSampleConfirm(false)
      }
      const changeSettingsField = (field) => (event) => {
        const value = event && event.target ? event.target.value : ''
        setSettingsDraft((prev) => ({ ...prev, [field]: value }))
      }
      const changeCredential = (platform, field) => (event) => {
        const value = event && event.target ? event.target.value : ''
        setSettingsDraft((prev) => ({
          ...prev,
          credentials: { ...prev.credentials, [platform]: { ...(prev.credentials[platform] || {}), [field]: value } },
        }))
      }
      const saveCredentials = async () => {
        if (busy || !settingsDraft) return
        setBusy('settings')
        setNotice(null)
        try {
          const result = await postJson('/newmedia-workbench/settings', {
            timeoutMs: Number(settingsDraft.timeoutMs) || 12000,
            proxy: settingsDraft.proxy,
            credentials: settingsDraft.credentials,
          })
          if (result.state) setData(result.state)
          const credentials = {}
          for (const item of (data && data.capabilities) || []) credentials[item.key] = { cookie: '', apiKey: '' }
          setSettingsDraft({ timeoutMs: String(Number(settingsDraft.timeoutMs) || 12000), proxy: settingsDraft.proxy || '', credentials })
          setBusy('')
          setNotice({ kind: 'ok', text: '凭证与代理已保存到本机（只回显掩码）。现在回列表就能一键获取粉丝量。' })
        } catch (cause) {
          setBusy('')
          setNotice({ kind: 'err', text: `保存凭证失败：${msg(cause)}` })
        }
      }
      const clearCredential = async (platform) => {
        if (busy) return
        setBusy('settings')
        setNotice(null)
        try {
          const result = await postJson('/newmedia-workbench/settings', { clear: [platform] })
          if (result.state) setData(result.state)
          setBusy('')
          setNotice({ kind: 'ok', text: `已清除「${platformLabel(platform)}」的本机凭证。` })
        } catch (cause) {
          setBusy('')
          setNotice({ kind: 'err', text: `清除凭证失败：${msg(cause)}` })
        }
      }

      /** 真正把示例填进表单（不落盘，不动已保存数据）。 */
      const applySample = () => {
        setForm({ ...SAMPLE_FORM })
        setNotice({ kind: 'ok', text: '已填入示例定位卡（老板IP），改成自己账号的信息后保存；平台账号到「平台账号」页签新增并关联。' })
      }
      /** 填入示例：表单里已有内容时不直接覆盖，先弹 MindLink 确认弹窗。 */
      const fillSample = () => {
        const dirty = Boolean(String(form.name || '').trim())
        if (dirty) {
          setSampleConfirm(true)
          return
        }
        applySample()
      }

      /** 关闭任一确认弹窗（请求进行中不允许关闭）。 */
      const closeDialogs = () => {
        if (busy) return
        setConfirmId('')
        setAccountConfirmId('')
        setSampleConfirm(false)
      }

      const preview = briefOf(form, linkedOf(String(form.id)))

      const editorBusy = Boolean(busy) || syncingAll
      const anySyncing = syncingAll || Boolean(syncingId)

      // ---------------------------------------------------------------- 顶栏
      const renderTopbar = (activeLabel) =>
        h(
          'header',
          { className: 'nm-topbar' },
          h(
            'div',
            { className: 'nm-topbar-inner' },
            h('div', { className: 'nm-brandmark' }, h(WorkbenchIcon, { size: 20 })),
            h(
              'nav',
              { className: 'nm-breadcrumb', 'aria-label': '面包屑' },
              h('span', { className: 'nm-breadcrumb-root' }, '新媒体工作台'),
              h(Icon, { name: 'chevron-right', size: 16 }),
              h('span', { className: 'nm-breadcrumb-current' }, activeLabel || '工作台'),
            ),
            h('span', { className: 'nm-flex-1' }),
            data
              ? h(Pill, { tone: loadError ? 'warning' : 'success', dot: true }, loadError ? '数据未同步' : '本机数据')
              : null,
          ),
        )

      // 尚未取到数据：同一套顶栏 + 滚动容器，加载用骨架屏，失败用 EmptyState + 重试（不裸露错误码）。
      if (!data) {
        return h(
          'div',
          { className: 'nm-root' },
          h('style', null, CSS),
          renderTopbar(''),
          h(
            'div',
            { className: 'nm-scroll' },
            h(
              'div',
              { className: 'nm-page' },
              h(
                'section',
                { className: 'nm-hero' },
                h(
                  'div',
                  { className: 'nm-hero-main' },
                  h('h1', { className: 'nm-h1' }, '新媒体工作台'),
                  h(
                    'p',
                    { className: 'nm-sub' },
                    '一张定位卡可以关联多个平台账号，并一键获取粉丝量；写口播文案前 AI 会自动读取定位卡——只有一张卡直接使用，多张会在对话里弹出选择。',
                  ),
                ),
              ),
              loadError
                ? h(
                    'div',
                    { className: 'nm-card nm-state-card' },
                    h(EmptyState, {
                      icon: 'wifi-off',
                      tone: 'warning',
                      title: '面板数据加载失败',
                      desc: '可在对话里让 Agent 检查插件状态',
                      action: h(
                        Button,
                        { variant: 'primary', icon: 'refresh', loading: busy === 'refresh', disabled: Boolean(busy), onClick: doRefresh },
                        busy === 'refresh' ? '刷新中…' : '重试',
                      ),
                    }),
                    h('div', { className: 'nm-error-detail nm-mono' }, `面板数据加载失败：${loadError}`),
                  )
                : h(LoadingSkeleton),
            ),
          ),
        )
      }

      const noticeBar = notice
        ? h(
            Alert,
            {
              tone: notice.kind === 'ok' ? 'success' : notice.kind === 'warn' ? 'warning' : 'danger',
              icon: notice.kind === 'ok' ? 'check-circle' : notice.kind === 'warn' ? 'alert-triangle' : 'alert-circle',
            },
            notice.text,
          )
        : null

      // 每个页签独有的按钮，渲染在页签内容区顶部（不放到全局顶栏）。
      const refreshButton = h(
        Button,
        { variant: 'ghost', icon: 'refresh', loading: busy === 'refresh', disabled: Boolean(busy), onClick: doRefresh, title: '刷新数据' },
        busy === 'refresh' ? '刷新中…' : '刷新',
      )
      const tabActions =
        tab === 'settings'
          ? [
              h(Button, { key: 'back', variant: 'ghost', icon: 'arrow-left', disabled: Boolean(busy), onClick: backToCards }, '返回定位卡'),
              h(
                Button,
                { key: 'save', variant: 'primary', icon: 'save', loading: busy === 'settings', disabled: Boolean(busy), onClick: saveCredentials },
                busy === 'settings' ? '保存中…' : '保存设置',
              ),
            ]
          : tab === 'accounts'
            ? [
                h(Button, { key: 'settings', variant: 'ghost', icon: 'sliders', disabled: Boolean(busy), onClick: openSettings }, '凭证设置'),
                h(
                  Button,
                  {
                    key: 'sync',
                    variant: 'primary',
                    icon: 'download',
                    loading: syncingAll,
                    disabled: Boolean(busy) || anySyncing || accounts.length === 0,
                    onClick: syncAllFollow,
                  },
                  syncingAll ? '获取中…' : '一键获取粉丝量',
                ),
                h(
                  Button,
                  { key: 'new', variant: 'secondary', icon: 'plus', disabled: Boolean(busy) || anySyncing, onClick: startCreateAccountFromToolbar },
                  '新增平台账号',
                ),
              ]
            : [
                h(Button, { key: 'settings', variant: 'ghost', icon: 'sliders', disabled: Boolean(busy), onClick: openSettings }, '凭证设置'),
                h(
                  Button,
                  {
                    key: 'sync',
                    variant: 'primary',
                    icon: 'download',
                    loading: syncingAll,
                    disabled: Boolean(busy) || anySyncing || accounts.length === 0,
                    onClick: syncAllFollow,
                  },
                  syncingAll ? '获取中…' : '一键获取粉丝量',
                ),
                h(Button, { key: 'new', variant: 'secondary', icon: 'plus', disabled: Boolean(busy) || anySyncing, onClick: startCreate }, '新建定位卡'),
              ]

      // ---------------------------------------------------------------- 定位卡编辑区
      const editor = h(
        React.Fragment,
        null,
        h(
          'section',
          { className: 'nm-card nm-editor-card' },
          h(
            'div',
            { className: 'nm-card-head' },
            h(
              'div',
              { className: 'nm-card-heading' },
              h('span', { className: 'nm-tile' }, h(Icon, { name: 'id-card', size: 20 })),
              h(
                'div',
                null,
                h('h3', { className: 'nm-card-title' }, form.id ? `编辑定位卡：${form.name || '未命名'}` : '新建定位卡'),
                h(
                  'div',
                  { className: 'nm-card-desc' },
                  '一张定位卡代表一个「账号人设」（例如老板IP），可以关联多个平台的账号。定位卡会作为「口播上下文」提供给 AI：赛道决定选题，受众决定表达方式，人设与语气决定怎么说，禁忌决定不能碰什么。',
                ),
              ),
            ),
          ),
          h(
            'div',
            { className: 'nm-grid', style: { maxWidth: 640 } },
            h(
              Field,
              { label: '定位卡名 *', hint: '例如：老板IP / 职场学姐 / 思链科技官方' },
              h('input', { className: 'nm-input', value: form.name, placeholder: '例如：老板IP', onChange: change('name') }),
            ),
            h(
              Field,
              { label: '账号阶段', plain: true },
              h(Select, {
                id: 'nm-card-stage',
                value: form.stage || '',
                ariaLabel: '账号阶段',
                onChange: change('stage'),
                options: ['']
                  .concat(STAGES.includes(form.stage) || !form.stage ? STAGES : [form.stage].concat(STAGES))
                  .map((item) => ({ value: item, label: item || '未填写' })),
              }),
            ),
          ),
        ),
        h(
          'section',
          { className: 'nm-card nm-editor-card' },
          h(
            'div',
            { className: 'nm-card-head' },
            h(
              'div',
              { className: 'nm-card-heading' },
              h('span', { className: 'nm-tile' }, h(Icon, { name: 'link', size: 20 })),
              h(
                'div',
                null,
                h('h3', { className: 'nm-card-title' }, '关联的平台账号'),
                h('div', { className: 'nm-card-desc' }, '定位卡只放人设；平台账号在「平台账号」页签单独维护，选中账号后把「关联定位卡」选成这张即可。'),
              ),
            ),
            h(
              Button,
              {
                variant: 'secondary',
                size: 'sm',
                icon: 'sliders',
                onClick: () => {
                  setTab('accounts')
                  setNotice(null)
                },
              },
              '去平台账号页签管理',
            ),
          ),
          (() => {
            const linked = linkedOf(String(form.id))
            if (linked.length === 0) {
              return h('div', { className: 'nm-note', style: { marginTop: 12 } }, '这张卡还没有关联平台账号。')
            }
            return h(
              'div',
              { className: 'nm-linked-list' },
              linked.map((account) =>
                h(
                  'div',
                  { key: account.id, className: 'nm-linked-row' },
                  h(Pill, { tone: 'brand' }, platformLabel(account.platform)),
                  h('span', { className: 'nm-linked-name' }, account.name || account.uid || '未命名账号'),
                  h('span', { className: 'nm-linked-meta' }, followersBrief(account) || '未采集'),
                  h(
                    Button,
                    { variant: 'danger-ghost', size: 'sm', icon: 'trash', disabled: Boolean(busy), onClick: () => unlinkAccount(account.id) },
                    '解除关联',
                  ),
                ),
              ),
            )
          })(),
        ),
        h(
          'section',
          { className: 'nm-card nm-editor-card' },
          h(
            'div',
            { className: 'nm-card-head' },
            h(
              'div',
              { className: 'nm-card-heading' },
              h('span', { className: 'nm-tile nm-tile--neutral' }, h(Icon, { name: 'target', size: 20 })),
              h('div', null, h('h3', { className: 'nm-card-title' }, '定位核心')),
            ),
          ),
          h(
            'div',
            { className: 'nm-grid' },
            h(
              Field,
              { label: '内容赛道 / 领域' },
              h('input', { className: 'nm-input', value: form.niche, placeholder: '例如：企业管理 / 老板心法', onChange: change('niche') }),
            ),
            h(
              Field,
              { label: '人设标签' },
              h('input', { className: 'nm-input', value: form.persona, placeholder: '例如：干了 15 年实业的老板', onChange: change('persona') }),
            ),
            h(
              Field,
              { label: '目标受众' },
              h('textarea', {
                className: 'nm-textarea',
                value: form.audience,
                placeholder: '谁在看？年龄、身份、处境、当下最想解决的问题',
                onChange: change('audience'),
              }),
            ),
            h(
              Field,
              { label: '核心价值主张' },
              h('textarea', {
                className: 'nm-textarea',
                value: form.value,
                placeholder: '这个账号帮用户解决什么问题？凭什么信你？',
                onChange: change('value'),
              }),
            ),
          ),
        ),
        h(
          'section',
          { className: 'nm-card nm-editor-card' },
          h(
            'div',
            { className: 'nm-card-head' },
            h(
              'div',
              { className: 'nm-card-heading' },
              h('span', { className: 'nm-tile nm-tile--neutral' }, h(Icon, { name: 'lightbulb', size: 20 })),
              h('div', null, h('h3', { className: 'nm-card-title' }, '内容策略')),
            ),
          ),
          h(
            'div',
            { className: 'nm-grid' },
            h(
              Field,
              { label: '内容支柱（选题方向）', hint: '换行或顿号分隔，2-4 个方向最稳' },
              h('textarea', {
                className: 'nm-textarea',
                value: form.pillars,
                placeholder: '招人用人\n现金流管理\n老板该不该亲自下场',
                onChange: change('pillars'),
              }),
            ),
            h(
              Field,
              { label: '语气风格' },
              h('textarea', { className: 'nm-textarea', value: form.tone, placeholder: '口语化 / 直接 / 犀利 / 温柔陪伴…', onChange: change('tone') }),
            ),
            h(
              Field,
              { label: '开场钩子偏好' },
              h('textarea', {
                className: 'nm-textarea',
                value: form.hookStyle,
                placeholder: '开头 3 秒怎么抓人：反常识、失败案例、利益点…',
                onChange: change('hookStyle'),
              }),
            ),
            h(
              Field,
              { label: '差异化记忆点' },
              h('textarea', {
                className: 'nm-textarea',
                value: form.differentiator,
                placeholder: '同类账号都在讲什么？你不一样在哪？',
                onChange: change('differentiator'),
              }),
            ),
            h(
              Field,
              { label: '当前阶段目标' },
              h('input', { className: 'nm-input', value: form.goal, placeholder: '例如：3 个月抖音涨到 5 万粉', onChange: change('goal') }),
            ),
          ),
        ),
        h(
          'section',
          { className: 'nm-card nm-editor-card' },
          h(
            'div',
            { className: 'nm-card-head' },
            h(
              'div',
              { className: 'nm-card-heading' },
              h('span', { className: 'nm-tile nm-tile--neutral' }, h(Icon, { name: 'shield', size: 20 })),
              h('div', null, h('h3', { className: 'nm-card-title' }, '变现与边界')),
            ),
          ),
          h(
            'div',
            { className: 'nm-grid' },
            h(
              Field,
              { label: '变现方式 / 转化路径' },
              h('textarea', { className: 'nm-textarea', value: form.monetization, placeholder: '咨询、课程、带货、私域…', onChange: change('monetization') }),
            ),
            h(
              Field,
              { label: '禁忌与红线', hint: '换行或顿号分隔；AI 生成文案时会避开' },
              h('textarea', {
                className: 'nm-textarea',
                value: form.taboo,
                placeholder: '不承诺保过\n不贩卖焦虑\n不聊具体公司八卦',
                onChange: change('taboo'),
              }),
            ),
            h(
              Field,
              { label: '关键词 / 标签' },
              h('input', { className: 'nm-input', value: form.keywords, placeholder: '管理、招人、现金流', onChange: change('keywords') }),
            ),
            h(
              Field,
              { label: '对标账号' },
              h('input', { className: 'nm-input', value: form.references, placeholder: '@某某、@某某某', onChange: change('references') }),
            ),
            h(
              Field,
              { label: '补充说明' },
              h('textarea', { className: 'nm-textarea', value: form.notes, placeholder: '其他需要 AI 知道的背景、素材、限制', onChange: change('notes') }),
            ),
          ),
        ),
        h(
          'section',
          { className: 'nm-card nm-editor-card' },
          h(
            'div',
            { className: 'nm-card-head' },
            h(
              'div',
              { className: 'nm-card-heading' },
              h('span', { className: 'nm-tile' }, h(Icon, { name: 'message-square', size: 20 })),
              h(
                'div',
                null,
                h('h3', { className: 'nm-card-title' }, '口播上下文预览'),
                h('div', { className: 'nm-card-desc' }, '下面是 AI 写口播文案时会读到的内容；共 ' + preview.length + ' 字。'),
              ),
            ),
            h(Button, { variant: 'secondary', size: 'sm', icon: 'copy', onClick: () => copy(form) }, '复制上下文'),
          ),
          h('pre', { className: 'nm-preview' }, preview),
        ),
        h(
          'div',
          { className: 'nm-editor-foot' },
          // 页面很长：把提示和操作放在一起，滚到底部也能看到保存结果。
          noticeBar ? h('div', { className: 'nm-editor-notice' }, noticeBar) : null,
          h(
            'div',
            { className: 'nm-editor-actions' },
            h(
              Button,
              { variant: 'secondary', icon: 'save', loading: busy === 'save', disabled: editorBusy, onClick: () => save() },
              busy === 'save' ? '保存中…' : '保存定位卡',
            ),
            h(
              Button,
              { variant: 'ghost', icon: 'download', loading: syncingAll, disabled: editorBusy, onClick: saveAndSync },
              syncingAll ? '获取中…' : '保存并获取粉丝量',
            ),
            h(Button, { variant: 'ghost', disabled: editorBusy, onClick: clearSelection }, '收起'),
          ),
        ),
      )

      // ---------------------------------------------------------------- 凭证设置页
      const settingsView =
        !data || !settingsDraft
          ? h(
              'div',
              { className: 'nm-card nm-editor-card' },
              h('div', { className: 'nm-skeleton-text' }, h('span', { className: 'nm-spinner nm-spinner--brand', 'aria-hidden': true }), h('span', null, '加载中…')),
            )
          : h(
              React.Fragment,
              null,
              h(
                'section',
                { className: 'nm-card nm-editor-card' },
                h(
                  'div',
                  { className: 'nm-card-head' },
                  h(
                    'div',
                    { className: 'nm-card-heading' },
                    h('span', { className: 'nm-tile' }, h(Icon, { name: 'sliders', size: 20 })),
                    h(
                      'div',
                      null,
                      h('h3', { className: 'nm-card-title' }, '采集设置'),
                      h(
                        'div',
                        { className: 'nm-card-desc' },
                        '凭证与代理只保存在本机 settings.json（权限 0600），不上传、不写进对话日志，面板只回显掩码。输入框留空表示不修改，要清除某平台凭证请点「清除该平台凭证」。',
                      ),
                    ),
                  ),
                ),
                h(
                  'div',
                  { className: 'nm-grid' },
                  h(
                    Field,
                    { label: '请求超时（毫秒）', hint: '3000 - 60000；海外平台建议 15000 以上' },
                    h('input', {
                      className: 'nm-input nm-input--num',
                      value: settingsDraft.timeoutMs,
                      inputMode: 'numeric',
                      onChange: changeSettingsField('timeoutMs'),
                    }),
                  ),
                  h(
                    Field,
                    {
                      label: 'HTTP 代理（可选）',
                      hint: '例如 http://127.0.0.1:6696；代理对所有平台生效，配了代理后快手、抖音等国内平台可能反而取不到',
                    },
                    h('input', {
                      className: 'nm-input',
                      value: settingsDraft.proxy,
                      placeholder: 'http://127.0.0.1:6696',
                      onChange: changeSettingsField('proxy'),
                    }),
                  ),
                ),
                data.settings && data.settings.envOverride
                  ? h(
                      Alert,
                      { tone: 'warning', icon: 'alert-triangle', style: { marginTop: 12 } },
                      '检测到环境变量覆盖：当前部分凭证来自 DSH_NMW_* 环境变量，面板里保存的值不会生效，需改环境变量后重启 DSH。',
                    )
                  : null,
              ),
              ((data && data.capabilities) || [])
                .filter((cap) => (cap.needs || []).length > 0)
                .map((cap) => {
                  const masked = (data.settings && data.settings.credentials && data.settings.credentials[cap.key]) || {}
                  const draft = ((settingsDraft && settingsDraft.credentials) || {})[cap.key] || { cookie: '', apiKey: '' }
                  return h(
                    'section',
                    { key: cap.key, className: 'nm-card nm-editor-card' },
                    h(
                      'div',
                      { className: 'nm-card-head' },
                      h(
                        'div',
                        { className: 'nm-card-heading' },
                        h('span', { className: 'nm-tile' }, h(Icon, { name: 'lock', size: 20 })),
                        h(
                          'div',
                          null,
                          h(
                            'div',
                            { className: 'nm-title-row' },
                            h('h3', { className: 'nm-card-title' }, cap.label),
                            h(Pill, { tone: cap.auto === 'free' ? 'success' : 'neutral' }, cap.autoLabel),
                          ),
                          h('div', { className: 'nm-card-desc' }, cap.note),
                        ),
                      ),
                      h(
                        'div',
                        { className: 'nm-tag-row' },
                        masked.hasCookie ? h(Pill, { tone: 'neutral', icon: 'lock' }, `Cookie：${masked.cookieMasked}`) : null,
                        masked.hasApiKey ? h(Pill, { tone: 'neutral', icon: 'lock' }, `API Key：${masked.apiKeyMasked}`) : null,
                      ),
                    ),
                    h(
                      'div',
                      { className: 'nm-grid' },
                      cap.needs.includes('cookie')
                        ? h(
                            Field,
                            { label: 'Cookie', hint: '浏览器登录该平台后，从开发者工具 Console 复制 document.cookie' },
                            h('textarea', {
                              className: 'nm-textarea',
                              value: draft.cookie,
                              placeholder: masked.hasCookie ? '已保存，留空则不修改' : '粘贴 Cookie',
                              onChange: changeCredential(cap.key, 'cookie'),
                            }),
                          )
                        : null,
                      cap.key === 'youtube'
                        ? h(
                            Field,
                            { label: 'YouTube Data API Key', hint: 'Google Cloud 控制台开通 YouTube Data API v3 后创建，免费配额够用' },
                            h('input', {
                              className: 'nm-input',
                              type: 'password',
                              value: draft.apiKey,
                              placeholder: masked.hasApiKey ? '已保存，留空则不修改' : 'AIza...',
                              onChange: changeCredential(cap.key, 'apiKey'),
                            }),
                          )
                        : null,
                    ),
                    masked.hasCookie || masked.hasApiKey
                      ? h(
                          'div',
                          { className: 'nm-row', style: { marginTop: 12 } },
                          h(
                            Button,
                            { variant: 'danger-ghost', size: 'sm', icon: 'trash', disabled: Boolean(busy), onClick: () => clearCredential(cap.key) },
                            '清除该平台凭证',
                          ),
                        )
                      : null,
                  )
                }),
              h(
                'div',
                { className: 'nm-note', style: { lineHeight: 1.9 } },
                '视频号、公众号没有公开接口，粉丝量请在定位卡的平台账号里手动填写；B站、快手免配置即可自动获取；抖音需要 Cookie 但有签名风控，失败就手填；小红书需要 Cookie。',
              ),
            )

      // ------------------------------------------- 定位卡：左侧列表 + 右侧编辑
      const selectedItem =
        selected && selected !== 'new' ? cards.find((item) => String(item.id) === String(selected)) || null : null
      const isCreating = selected === 'new'
      const editing = isCreating || Boolean(selectedItem)

      const listPane = h(
        'aside',
        { className: 'nm-list-pane', 'aria-label': '定位卡列表' },
        h(
          'div',
          { className: 'nm-card nm-list-tools' },
          h(
            'div',
            { className: 'nm-search' },
            h(Icon, { name: 'search', size: 16 }),
            h('input', {
              className: 'nm-input nm-search-input',
              type: 'text',
              value: query,
              placeholder: '搜索定位卡、赛道、人设…',
              'aria-label': '搜索定位卡、赛道、人设',
              onChange: (event) => setQuery(event.target.value),
            }),
          ),
          h(
            'div',
            { className: 'nm-filter-row' },
            h(Select, {
              id: 'nm-filter-platform',
              value: platformFilter,
              ariaLabel: '按平台筛选',
              onChange: (event) => setPlatformFilter(event.target.value),
              options: [{ value: 'all', label: '全部平台' }].concat(PLATFORMS.map((item) => ({ value: item.key, label: item.label }))),
            }),
            h('span', { className: 'nm-count nm-mono' }, `${filtered.length}/${cards.length}`),
          ),
        ),
        cards.length === 0
          ? h(
              'div',
              { className: 'nm-card' },
              h(EmptyState, {
                icon: 'plus-circle',
                tone: 'brand',
                title: '还没有定位卡',
                desc: '点页签上方的「新建定位卡」，在右侧填人设，保存后这里就会列出来；平台账号到「平台账号」页签加。',
                action: h(Button, { variant: 'secondary', size: 'sm', icon: 'plus', onClick: startCreate }, '新建定位卡'),
              }),
            )
          : filtered.length === 0
            ? h(
                'div',
                { className: 'nm-card' },
                h(EmptyState, {
                  icon: 'search',
                  tone: 'neutral',
                  title: '没有匹配的定位卡',
                  desc: '换个关键词，或把平台筛选改成「全部平台」。',
                  action: h(
                    Button,
                    {
                      variant: 'secondary',
                      size: 'sm',
                      icon: 'refresh',
                      onClick: () => {
                        setQuery('')
                        setPlatformFilter('all')
                      },
                    },
                    '清除筛选',
                  ),
                }),
              )
            : h(
                'div',
                { className: 'nm-list' },
                filtered.map((item) =>
                  h(CardListRow, {
                    key: item.id,
                    item,
                    linked: linkedOf(item.id),
                    selected: String(selected) === String(item.id),
                    onSelect: () => startEdit(item),
                  }),
                ),
              ),
      )

      const barActions = [
        isCreating ? h(Button, { key: 'sample', variant: 'ghost', icon: 'sparkles', onClick: fillSample }, '填入示例') : null,
        selectedItem
          ? h(Button, { key: 'copy', variant: 'ghost', icon: 'copy', disabled: Boolean(busy), onClick: () => copy(selectedItem) }, '复制上下文')
          : null,
        selectedItem
          ? h(
              Button,
              {
                key: 'sync',
                variant: 'ghost',
                icon: 'download',
                loading: syncingId === selectedItem.id,
                disabled: Boolean(busy) || Boolean(syncingId) || syncingAll,
                onClick: () => syncCard(selectedItem.id),
              },
              syncingId === selectedItem.id ? '获取中…' : '获取粉丝量',
            )
          : null,
        h(
          Button,
          { key: 'save-sync', variant: 'secondary', icon: 'download', loading: syncingAll, disabled: editorBusy, onClick: saveAndSync },
          syncingAll ? '获取中…' : '保存并获取',
        ),
        h(
          Button,
          { key: 'save', variant: 'primary', icon: 'save', loading: busy === 'save', disabled: editorBusy, onClick: () => save() },
          busy === 'save' ? '保存中…' : '保存',
        ),
        selectedItem
          ? h(
              Button,
              { key: 'delete', variant: 'danger-ghost', icon: 'trash', disabled: Boolean(busy), onClick: () => setConfirmId(selectedItem.id) },
              '删除',
            )
          : null,
      ].filter(Boolean)

      const detailBar = h(
        'div',
        { className: 'nm-card nm-detail-bar' },
        h(
          'div',
          { className: 'nm-detail-bar-main' },
          h('span', { className: 'nm-tile' }, h(Icon, { name: isCreating ? 'plus-circle' : 'id-card', size: 20 })),
          h(
            'div',
            { className: 'nm-detail-bar-text' },
            h('div', { className: 'nm-detail-title' }, isCreating ? '新建定位卡' : `编辑：${(selectedItem && selectedItem.name) || '未命名'}`),
            h('div', { className: 'nm-detail-sub' }, isCreating ? '填写人设后保存，带 * 的为必填。' : '改完点「保存」；点「保存并获取」会顺便刷新粉丝量。'),
          ),
        ),
        h('div', { className: 'nm-detail-actions' }, barActions),
      )

      const detailPane = h(
        'div',
        { className: 'nm-detail-pane' },
        editing
          ? h(React.Fragment, null, detailBar, editor)
          : h(
              'div',
              { className: 'nm-card' },
              h(EmptyState, {
                icon: 'id-card',
                tone: 'brand',
                title: '从左侧选一张定位卡',
                desc: '选中后直接在右侧改并保存，不用跳转页面。想新建就点页签上方的「新建定位卡」；改完点「保存」，或点「保存并获取」顺便刷新粉丝量。',
                action: h(Button, { variant: 'secondary', size: 'sm', icon: 'plus', onClick: startCreate }, '新建定位卡'),
              }),
            ),
      )

      const listView = h('div', { className: 'nm-split' }, listPane, detailPane)

      const fileLine =
        data && data.dataFile
          ? h(
              'footer',
              { className: 'nm-footer' },
              h(
                'div',
                { className: 'nm-foot-row' },
                h('span', null, '数据文件：'),
                h('span', { className: 'nm-inline-code' }, data.dataFile),
              ),
              data.settingsFile
                ? h(
                    'div',
                    { className: 'nm-foot-row' },
                    h('span', null, '凭证 / 代理文件：'),
                    h('span', { className: 'nm-inline-code' }, data.settingsFile),
                  )
                : null,
              h(
                'div',
                { className: 'nm-foot-note' },
                '定位卡与凭证只保存在本机；AI 通过 newmedia_workbench 工具读取定位卡，其他插件可通过 newmediaWorkbench 服务读取。',
              ),
            )
          : null

      // 顶部统计
      const platformAccounts = accounts.length
      const followersTotal = accounts.reduce((sum, item) => {
        const count = Number(item && item.followersCount)
        return sum + (Number.isFinite(count) ? count : 0)
      }, 0)
      const unlinkedCount = accounts.filter((item) => !item.cardId).length
      const lastSync = data && data.settings && data.settings.lastSyncAt ? fmtTime(data.settings.lastSyncAt) : '—'

      // --------------------------- 平台账号页签：左侧账号列表 + 右侧账号编辑
      const accountItem =
        accountSelected && accountSelected !== 'new'
          ? accounts.find((item) => String(item.id) === String(accountSelected)) || null
          : null
      const accountEditing = accountSelected === 'new' || Boolean(accountItem)
      const accountDeleteConfirm = Boolean(accountItem) && accountConfirmId === accountItem.id

      const accountListPane = h(
        'aside',
        { className: 'nm-list-pane', 'aria-label': '平台账号列表' },
        h(
          'div',
          { className: 'nm-card nm-list-tools' },
          h(
            'div',
            { className: 'nm-list-tools-head' },
            h('div', { className: 'nm-list-tools-title' }, `${accounts.length} 个平台账号`),
            unlinkedCount > 0 ? h(Pill, { tone: 'warning' }, `${unlinkedCount} 个未关联`) : null,
          ),
          h('div', { className: 'nm-note' }, '每个账号可以关联一张定位卡；关联后写文案时会一起作为上下文。'),
        ),
        accounts.length === 0
          ? h(
              'div',
              { className: 'nm-card' },
              h(EmptyState, {
                icon: 'at-sign',
                tone: 'brand',
                title: '还没有平台账号',
                desc: '点上方「新增平台账号」，在右侧填平台、账号名与账号 ID，再把「关联定位卡」选好。',
                action: h(Button, { variant: 'secondary', size: 'sm', icon: 'plus', onClick: startCreateAccountFromToolbar }, '新增平台账号'),
              }),
            )
          : h(
              'div',
              { className: 'nm-list' },
              accounts.map((item) =>
                h(AccountListRow, {
                  key: item.id,
                  item,
                  cardName: cardNameOf(item.cardId),
                  capability: capabilityOf(item.platform),
                  selected: String(accountSelected) === String(item.id),
                  onSelect: () => startEditAccount(item),
                }),
              ),
            ),
      )

      const accountDetailBar = h(
        'div',
        { className: 'nm-card nm-detail-bar' },
        h(
          'div',
          { className: 'nm-detail-bar-main' },
          h('span', { className: 'nm-tile' }, h(Icon, { name: 'at-sign', size: 20 })),
          h(
            'div',
            { className: 'nm-detail-bar-text' },
            h(
              'div',
              { className: 'nm-detail-title' },
              accountSelected === 'new' ? '新增平台账号' : `账号：${(accountItem && (accountItem.name || accountItem.uid)) || '未命名'}`,
            ),
            h('div', { className: 'nm-detail-sub' }, '一个平台账号只关联一张定位卡；能自动获取的填好账号 ID 后点「获取粉丝量」。'),
          ),
        ),
        h(
          'div',
          { className: 'nm-detail-actions' },
          accountItem
            ? h(
                Button,
                {
                  variant: 'ghost',
                  icon: 'download',
                  loading: syncingId === accountItem.id,
                  disabled: Boolean(busy) || Boolean(syncingId) || syncingAll,
                  onClick: () => syncAccount(accountItem.id),
                },
                syncingId === accountItem.id ? '获取中…' : '获取粉丝量',
              )
            : null,
          h(
            Button,
            { variant: 'primary', icon: 'save', loading: busy === 'account', disabled: Boolean(busy), onClick: saveAccountForm },
            busy === 'account' ? '保存中…' : '保存账号',
          ),
          accountItem
            ? h(
                Button,
                { variant: 'danger-ghost', icon: 'trash', disabled: Boolean(busy), onClick: () => setAccountConfirmId(accountItem.id) },
                '删除',
              )
            : null,
          accountSelected === 'new' ? h(Button, { variant: 'ghost', disabled: Boolean(busy), onClick: clearAccountSelection }, '取消新增') : null,
        ),
      )

      const accountEditor = h(
        'section',
        { className: 'nm-card nm-editor-card' },
        h(
          'div',
          { className: 'nm-card-head' },
          h(
            'div',
            { className: 'nm-card-heading' },
            h('span', { className: 'nm-tile' }, h(Icon, { name: 'at-sign', size: 20 })),
            h('div', null, h('h3', { className: 'nm-card-title' }, '账号信息')),
          ),
        ),
        h(
          'div',
          { className: 'nm-grid' },
          h(
            Field,
            { label: '平台 *', plain: true },
            h(Select, {
              id: 'nm-account-platform',
              value: accountForm.platform,
              ariaLabel: '平台',
              onChange: changeAccount('platform'),
              options: PLATFORMS.map((item) => ({ value: item.key, label: item.label })),
            }),
          ),
          h(
            Field,
            { label: '关联定位卡', hint: '选一张定位卡；留「未关联」也可以单独维护账号', plain: true },
            h(Select, {
              id: 'nm-account-card',
              value: accountForm.cardId || '',
              ariaLabel: '关联定位卡',
              onChange: changeAccount('cardId'),
              options: [{ value: '', label: '未关联' }].concat(cards.map((item) => ({ value: item.id, label: item.name }))),
            }),
          ),
          h(
            Field,
            { label: '账号名' },
            h('input', { className: 'nm-input', value: accountForm.name, placeholder: '例如：老板账号', onChange: changeAccount('name') }),
          ),
          h(
            Field,
            {
              label: (platformFields[accountForm.platform] || {}).uidLabel || `${platformLabel(accountForm.platform)}账号 ID`,
              hint: (platformFields[accountForm.platform] || {}).uidHint,
            },
            h('input', {
              className: 'nm-input',
              value: accountForm.uid,
              placeholder: (platformFields[accountForm.platform] || {}).uidPlaceholder || '用于自动获取粉丝量的平台 ID',
              onChange: changeAccount('uid'),
            }),
          ),
          h(
            Field,
            { label: '主页链接（可选）', hint: '粘贴主页链接也能自动解析出账号 ID' },
            h('input', {
              className: 'nm-input',
              value: accountForm.homepage,
              placeholder: (platformFields[accountForm.platform] || {}).homepageHint || 'https://...',
              onChange: changeAccount('homepage'),
            }),
          ),
          h(
            Field,
            { label: '平台内 handle（可选）' },
            h('input', { className: 'nm-input', value: accountForm.handle, onChange: changeAccount('handle') }),
          ),
          h(
            Field,
            { label: '粉丝量', hint: '能自动获取的填好账号 ID 后点「获取粉丝量」；不能自动的直接手填（3.2w / 32,000）' },
            h('input', { className: 'nm-input', value: accountForm.followers, placeholder: '例如：1.1万', onChange: changeAccount('followers') }),
          ),
          h(Field, { label: '备注（可选）' }, h('input', { className: 'nm-input', value: accountForm.note, onChange: changeAccount('note') })),
        ),
        h('div', { className: 'nm-note', style: { marginTop: 10 } }, capabilityOf(accountForm.platform).note || ''),
        accountForm.followersCount !== null && accountForm.followersCount !== undefined && accountForm.followersCount !== ''
          ? h(
              'div',
              { className: 'nm-note nm-follower-exact', style: { marginTop: 10 } },
              h(
                Pill,
                { tone: accountForm.followersSource === 'auto' ? 'success' : 'neutral' },
                accountForm.followersSource === 'auto' ? '自动采集' : '手动填写',
              ),
              h(
                'span',
                null,
                `精确粉丝数：${Number(accountForm.followersCount).toLocaleString('zh-CN')}${
                  accountForm.followersUpdatedAt ? `（${fmtTime(accountForm.followersUpdatedAt)} 采集）` : ''
                }`,
              ),
            )
          : null,
      )

      const accountsPane = h(
        'div',
        { className: 'nm-split' },
        accountListPane,
        h(
          'div',
          { className: 'nm-detail-pane' },
          accountEditing
            ? h(React.Fragment, null, accountDetailBar, accountEditor)
            : h(
                'div',
                { className: 'nm-card' },
                h(EmptyState, {
                  icon: 'at-sign',
                  tone: 'brand',
                  title: '从左侧选一个平台账号',
                  desc: '选中后可以在右侧改平台、账号 ID、粉丝量和「关联定位卡」；改完点「保存账号」。点上方「新增平台账号」可以直接加一个。',
                  action: h(Button, { variant: 'secondary', size: 'sm', icon: 'plus', onClick: startCreateAccountFromToolbar }, '新增平台账号'),
                }),
              ),
        ),
      )

      // ---------------------------------------------------------------- 页签
      const tabs = [
        {
          id: 'cards',
          label: '定位卡',
          icon: 'id-card',
          badge: String(cards.length),
          hint: '定位卡只放人设（赛道/受众/人设/语气/支柱/禁忌）；平台账号在「平台账号」页签维护并关联到这里。',
        },
        {
          id: 'accounts',
          label: '平台账号',
          icon: 'at-sign',
          badge: String(platformAccounts),
          hint: '账号存在这里，可以新增 / 编辑 / 删除，并选择关联到哪张定位卡；「一键获取粉丝量」按平台能力更新。',
        },
        {
          id: 'settings',
          label: '凭证设置',
          icon: 'sliders',
          badge: '',
          hint: 'Cookie / API Key / 代理只保存在本机，面板只回显掩码。',
        },
      ]
      const activeTab = tabs.find((item) => item.id === tab) || tabs[0]
      const tabContent = activeTab.id === 'settings' ? settingsView : activeTab.id === 'accounts' ? accountsPane : listView

      // 切页签时回到页面顶部，避免停留在上一个页签的滚动位置读不到新页签开头。
      const selectTab = (nextTab) => {
        if (nextTab === tab) return
        setTab(nextTab)
        setConfirmId('')
        setAccountConfirmId('')
        setSampleConfirm(false)
        const scroller = scrollRef.current
        if (scroller && typeof scroller.scrollTo === 'function') scroller.scrollTo({ top: 0 })
      }

      const onTabKeyDown = (event, index) => {
        const count = tabs.length
        let next = -1
        if (event.key === 'ArrowRight') next = (index + 1) % count
        else if (event.key === 'ArrowLeft') next = (index - 1 + count) % count
        else if (event.key === 'Home') next = 0
        else if (event.key === 'End') next = count - 1
        if (next < 0) return
        event.preventDefault()
        const target = tabs[next]
        if (!target) return
        selectTab(target.id)
        const el = tabRefs.current[next]
        if (el && typeof el.focus === 'function') el.focus()
      }

      const tabStrip = h(
        'div',
        { className: 'nm-tabs-wrap' },
        h(
          'div',
          { className: 'nm-tabs', role: 'tablist', 'aria-label': '新媒体工作台页签', ref: tabsRef },
          tabs.map((item, index) => {
            const active = item.id === activeTab.id
            return h(
              'button',
              {
                key: item.id,
                type: 'button',
                role: 'tab',
                id: `nm-tab-${item.id}`,
                'aria-selected': active,
                'aria-controls': `nm-panel-${item.id}`,
                tabIndex: active ? 0 : -1,
                ref: (el) => {
                  if (!tabRefs.current) tabRefs.current = []
                  tabRefs.current[index] = el
                },
                className: cx('nm-tab', active && 'is-active'),
                onClick: () => selectTab(item.id),
                onKeyDown: (event) => onTabKeyDown(event, index),
              },
              h(Icon, { name: item.icon, size: 16 }),
              h('span', null, item.label),
              item.badge ? h('span', { className: 'nm-tab-badge' }, item.badge) : null,
            )
          }),
          h('span', {
            className: 'nm-tab-indicator',
            'aria-hidden': true,
            style: { width: indicator.width || 0, transform: `translateX(${indicator.left || 0}px)` },
          }),
        ),
      )

      // ---------------------------------------------------------------- Hero + KPI
      const hero = h(
        'section',
        { className: 'nm-hero' },
        h(
          'div',
          { className: 'nm-hero-main' },
          h('h1', { className: 'nm-h1' }, '新媒体工作台'),
          h(
            'p',
            { className: 'nm-sub' },
            '一张定位卡可以关联多个平台账号，并一键获取粉丝量；写口播文案前 AI 会自动读取定位卡——只有一张卡直接使用，多张会在对话里弹出选择。',
          ),
        ),
        h(
          'div',
          { className: 'nm-hero-side' },
          h(Pill, { tone: 'brand', icon: 'id-card' }, `${cards.length} 张定位卡`),
          data.version ? h('span', { className: 'nm-version' }, `v${data.version}`) : null,
        ),
      )

      const kpiRow = h(
        'div',
        { className: 'nm-kpis', role: 'group', 'aria-label': '工作台概览' },
        h(StatCard, { label: '定位卡', value: cards.length, icon: 'id-card', numeric: true }),
        h(StatCard, { label: '平台账号', value: platformAccounts, icon: 'at-sign', numeric: true }),
        h(StatCard, { label: '粉丝合计', value: followersTotal || '—', icon: 'trending-up', numeric: followersTotal > 0, format: fmtCount }),
        h(StatCard, { label: '上次获取', value: lastSync, icon: 'clock', compact: true }),
      )

      // ---------------------------------------------------------------- 确认弹窗
      const cardDeleteConfirm = Boolean(selectedItem) && confirmId === selectedItem.id
      const modal = sampleConfirm
        ? h(ConfirmDialog, {
            tone: 'brand',
            icon: 'sparkles',
            title: '填入示例？',
            description: '填入示例会覆盖当前已填的内容（只填示例文案，不会动已保存的数据），确定继续？',
            confirmLabel: '填入示例',
            confirmVariant: 'primary',
            onCancel: closeDialogs,
            onConfirm: () => {
              setSampleConfirm(false)
              applySample()
            },
          })
        : accountDeleteConfirm
          ? h(ConfirmDialog, {
              tone: 'danger',
              icon: 'trash',
              title: '删除这个平台账号？',
              description: `「${(accountItem && (accountItem.name || accountItem.uid)) || '未命名账号'}」删除后不可恢复；删除平台账号不会影响它关联的定位卡。`,
              confirmLabel: '确认删除',
              confirmVariant: 'danger',
              loading: busy === 'account-delete',
              onCancel: closeDialogs,
              onConfirm: () => removeAccount(accountItem.id),
            })
          : cardDeleteConfirm
            ? h(ConfirmDialog, {
                tone: 'danger',
                icon: 'trash',
                title: '删除这张定位卡？',
                description: `「${(selectedItem && selectedItem.name) || '未命名'}」删除后不可恢复；它关联的平台账号会保留在「平台账号」页签，可重新关联。`,
                confirmLabel: '确认删除',
                confirmVariant: 'danger',
                loading: busy === 'delete',
                onCancel: closeDialogs,
                onConfirm: () => remove(selectedItem.id),
              })
            : null

      return h(
        'div',
        { className: 'nm-root' },
        h('style', null, CSS),
        renderTopbar(activeTab.label),
        h(
          'div',
          { className: 'nm-scroll', ref: scrollRef },
          h(
            'div',
            { className: 'nm-page' },
            hero,
            loadError
              ? h(
                  Alert,
                  {
                    tone: 'danger',
                    icon: 'alert-circle',
                    style: { marginBottom: 16 },
                    action: h(Button, { variant: 'danger-ghost', size: 'sm', icon: 'refresh', onClick: doRefresh, disabled: Boolean(busy) }, '重试'),
                  },
                  `面板数据加载失败：${loadError}（可在对话里让 Agent 检查插件状态）`,
                )
              : null,
            kpiRow,
            tabStrip,
            h(
              'div',
              {
                key: activeTab.id,
                id: `nm-panel-${activeTab.id}`,
                role: 'tabpanel',
                'aria-labelledby': `nm-tab-${activeTab.id}`,
                className: 'nm-panel-anim',
              },
              h(
                'div',
                { className: 'nm-toolbar' },
                h('div', { className: 'nm-toolbar-hint' }, h(Icon, { name: 'info', size: 16 }), h('span', null, activeTab.hint)),
                h('div', { className: 'nm-toolbar-actions' }, refreshButton, tabActions),
              ),
              notice ? h('div', { className: 'nm-notice' }, noticeBar) : null,
              tabContent,
              fileLine,
            ),
          ),
        ),
        modal,
      )
    }

    return {
      inject: ['slots'],
      apply(ctx) {
        // 左侧菜单栏入口（图标）与对应的主面板；id 必须与 main 的 key 一致。
        ctx.slots.inject('sidebar.panellist', () =>
          ctx.slots.register(
            { name: 'sidebar.panellist', id: 'newmedia-workbench', order: 7, label: () => '新媒体工作台' },
            WorkbenchIcon,
          ),
        )
        ctx.slots.inject('main', () => ctx.slots.register({ name: 'main', key: 'newmedia-workbench' }, WorkbenchPanel))
      },
    }
  },
})
