/**
 * Client half of @local/wechat-bot.
 *
 * 在左侧边栏注册「微信bot」入口（sidebar.panellist），并在主面板注册同名页面（main）。
 * 面板通过同源 /wechat-bot/* 路由与 Host 通信，不依赖任何 @deepseek-ai Client 包。
 *
 * MindLink v2.0 视觉改造：只调整页面结构、样式与交互反馈；登录、二维码、预设切换、
 * 测试推送、失败记录等业务逻辑与 Host 路由调用保持原样。
 */
window.__ModuleLoader__.load({
  id: '@mindlink-ai/dsh-wechat-bot',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useCallback, useEffect, useRef, useState } = React

    const STATE_TEXT = {
      online: '在线',
      connecting: '连接中',
      unpaired: '未登录',
      expired: '连接失效',
      error: '连接异常',
    }

    const STATE_TONE = {
      online: 'success',
      connecting: 'brand',
      unpaired: 'neutral',
      expired: 'warning',
      error: 'danger',
    }

    // ---------------------------------------------------------------- 内联 SVG 图标
    // 统一 24 viewBox、fill:none、stroke:currentColor、2px 圆角描边；尺寸只用 16 / 18 / 20 / 26 / 32。
    const ICONS = {
      'chevron-right': [['path', { d: 'm9 18 6-6-6-6' }]],
      'chevron-down': [['path', { d: 'm6 9 6 6 6-6' }]],
      refresh: [
        ['path', { d: 'M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8' }],
        ['path', { d: 'M21 3v5h-5' }],
        ['path', { d: 'M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16' }],
        ['path', { d: 'M8 16H3v5' }],
      ],
      copy: [
        ['rect', { x: 8, y: 8, width: 14, height: 14, rx: 2, ry: 2 }],
        ['path', { d: 'M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2' }],
      ],
      check: [['path', { d: 'M20 6 9 17l-5-5' }]],
      'check-circle': [['circle', { cx: 12, cy: 12, r: 10 }], ['path', { d: 'm8.5 12.5 2.5 2.5 4.5-5.5' }]],
      x: [['path', { d: 'M18 6 6 18' }], ['path', { d: 'm6 6 12 12' }]],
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
      'wifi-off': [
        ['path', { d: 'M2 2l20 20' }],
        ['path', { d: 'M8.5 16.5a5 5 0 0 1 7 0' }],
        ['path', { d: 'M5 12.55a10 10 0 0 1 5.17-2.69' }],
        ['path', { d: 'M19 12.55a10 10 0 0 0-5.5-2.74' }],
        ['path', { d: 'M2 8.82a15 15 0 0 1 4.17-2.65' }],
        ['path', { d: 'M22 8.82a15 15 0 0 0-11.28-4.6' }],
        ['path', { d: 'M12 20h.01' }],
      ],
      'log-in': [
        ['path', { d: 'M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4' }],
        ['path', { d: 'm10 17 5-5-5-5' }],
        ['path', { d: 'M15 12H3' }],
      ],
      'log-out': [
        ['path', { d: 'M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4' }],
        ['path', { d: 'm16 17 5-5-5-5' }],
        ['path', { d: 'M21 12H9' }],
      ],
      share: [
        ['path', { d: 'M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8' }],
        ['path', { d: 'm16 6-4-4-4 4' }],
        ['path', { d: 'M12 2v13' }],
      ],
      terminal: [['path', { d: 'm4 17 6-6-6-6' }], ['path', { d: 'M12 19h8' }]],
      send: [['path', { d: 'm22 2-7 20-4-9-9-4Z' }], ['path', { d: 'M22 2 11 13' }]],
      inbox: [
        ['path', { d: 'M22 12h-6l-2 3h-4l-2-3H2' }],
        ['path', { d: 'M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z' }],
      ],
      link: [
        ['path', { d: 'M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71' }],
        ['path', { d: 'M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71' }],
      ],
      'external-link': [
        ['path', { d: 'M15 3h6v6' }],
        ['path', { d: 'M10 14 21 3' }],
        ['path', { d: 'M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6' }],
      ],
      'qr-code': [
        ['rect', { x: 3, y: 3, width: 7, height: 7, rx: 1, ry: 1 }],
        ['rect', { x: 14, y: 3, width: 7, height: 7, rx: 1, ry: 1 }],
        ['rect', { x: 3, y: 14, width: 7, height: 7, rx: 1, ry: 1 }],
        ['path', { d: 'M14 14h3v3h-3z' }],
        ['path', { d: 'M20 14h1v1h-1z' }],
        ['path', { d: 'M14 20h1v1h-1z' }],
        ['path', { d: 'M20 20h1v1h-1z' }],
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
      user: [['circle', { cx: 12, cy: 8, r: 5 }], ['path', { d: 'M20 21a8 8 0 0 0-16 0' }]],
      bot: [
        ['rect', { x: 3, y: 11, width: 18, height: 10, rx: 2, ry: 2 }],
        ['circle', { cx: 12, cy: 5, r: 2 }],
        ['path', { d: 'M12 7v4' }],
        ['path', { d: 'M8 16h.01' }],
        ['path', { d: 'M16 16h.01' }],
      ],
      activity: [['path', { d: 'M22 12h-4l-3 9L9 3l-3 9H2' }]],
      gauge: [['path', { d: 'm12 14 4-4' }], ['path', { d: 'M3.34 19a10 10 0 1 1 17.32 0' }]],
      clock: [['circle', { cx: 12, cy: 12, r: 10 }], ['path', { d: 'M12 6v6l4 2' }]],
      'file-text': [
        ['path', { d: 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z' }],
        ['path', { d: 'M14 2v6h6' }],
        ['path', { d: 'M16 13H8' }],
        ['path', { d: 'M16 17H8' }],
        ['path', { d: 'M10 9H8' }],
      ],
      'message-square': [['path', { d: 'M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z' }]],
      trash: [
        ['path', { d: 'M3 6h18' }],
        ['path', { d: 'M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6' }],
        ['path', { d: 'M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2' }],
        ['path', { d: 'M10 11v6' }],
        ['path', { d: 'M14 11v6' }],
      ],
      'shield-check': [
        [
          'path',
          {
            d: 'M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z',
          },
        ],
        ['path', { d: 'm9 12 2 2 4-4' }],
      ],
    }

    function Icon({ name, size = 16, strokeWidth = 2 }) {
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
          style: { flex: 'none', display: 'inline-block' },
        },
        parts.map(([tag, attrs], index) => h(tag, { key: index, ...attrs })),
      )
    }

    /** 左侧边栏入口图标：聊天气泡，2px 描边。 */
    function WeChatBotIcon({ size = 16 }) {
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
        h('path', { d: 'M4 5.5A2.5 2.5 0 0 1 6.5 3h11A2.5 2.5 0 0 1 20 5.5v8a2.5 2.5 0 0 1-2.5 2.5H9l-4 4v-4H6.5A2.5 2.5 0 0 1 4 13.5z' }),
        h('path', { d: 'M8.5 8.5h7M8.5 11.5h4.5' }),
      )
    }

    // ---------------------------------------------------------------- 设计 Token
    // MindLink v2.0：作用域限定在 .wb-root，不污染宿主 DSH 页面。
    const CSS = `
.wb-root {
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
.wb-root *, .wb-root *::before, .wb-root *::after { box-sizing: border-box; }
.wb-root button { font-family: inherit; }
.wb-root ::selection { background: #D5DFFA; color: #0F1B3C; }
.wb-root ::-webkit-scrollbar { width: 10px; height: 10px; }
.wb-root ::-webkit-scrollbar-track { background: transparent; }
.wb-root ::-webkit-scrollbar-thumb { background: #D5DFFA; border: 2px solid transparent; background-clip: content-box; border-radius: 999px; }
.wb-root ::-webkit-scrollbar-thumb:hover { background: #ADBDED; border: 2px solid transparent; background-clip: content-box; }
.wb-root input::placeholder, .wb-root textarea::placeholder { color: var(--du-text-4); }
.wb-mono, .wb-num { font-family: var(--du-font-mono); font-variant-numeric: tabular-nums; }
.wb-flex-1 { flex: 1 1 auto; }
.wb-sr-only { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0,0,0,0); white-space: nowrap; border: 0; }

/* ---------- Top bar (64px) ---------- */
.wb-topbar { flex: none; height: 64px; background: var(--du-card-bg); border-bottom: 1px solid var(--du-line); display: flex; align-items: center; padding: 0; }
.wb-topbar-inner { width: 100%; max-width: 1180px; margin: 0 auto; padding: 0 32px; display: flex; align-items: center; gap: 12px; min-width: 0; }
.wb-brandmark { width: 30px; height: 30px; border-radius: 8px; background: linear-gradient(135deg, #3662EC 0%, #4A74F0 100%); color: #fff; display: inline-flex; align-items: center; justify-content: center; flex: none; box-shadow: 0 2px 6px rgba(54,98,236,.24); }
.wb-breadcrumb { display: inline-flex; align-items: center; gap: 6px; font-size: 13px; color: var(--du-text-3); min-width: 0; white-space: nowrap; }
.wb-breadcrumb-root { color: var(--du-text-3); font-weight: 400; }
.wb-breadcrumb-current { color: var(--du-text-2); font-weight: 500; }
.wb-breadcrumb svg { color: var(--du-text-4); }

/* ---------- Scroll & page ---------- */
.wb-scroll { flex: 1 1 auto; min-height: 0; overflow-y: auto; overflow-x: hidden; scrollbar-gutter: stable; }
.wb-page { width: 100%; max-width: 1180px; margin: 0 auto; padding: 28px 32px 40px; }

/* ---------- Hero ---------- */
.wb-hero { display: flex; align-items: flex-start; justify-content: space-between; gap: 24px; margin-bottom: 20px; animation: wb-rise var(--du-dur-normal) var(--du-ease-out) backwards; }
.wb-hero-main { min-width: 0; }
.wb-h1 { margin: 0; font-family: var(--du-font-zh); font-size: 32px; font-weight: 600; line-height: 1.25; letter-spacing: -.005em; color: var(--du-text-1); }
.wb-sub { margin: 8px 0 0; max-width: 780px; font-size: 14px; line-height: 1.6; color: var(--du-text-2); }
.wb-hero-side { display: flex; flex-direction: column; align-items: flex-end; gap: 8px; flex: none; padding-top: 4px; }
.wb-chip { display: inline-flex; align-items: center; gap: 6px; height: 28px; padding: 0 10px; border-radius: 999px; background: var(--du-brand-tint); border: 1px solid var(--du-line-brand); color: var(--du-brand); font-family: var(--du-font-mono); font-variant-numeric: tabular-nums; font-size: 12px; font-weight: 500; line-height: 1; max-width: 260px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.wb-chip svg { color: var(--du-brand); }

/* ---------- KPI ---------- */
.wb-kpis { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 16px; margin-bottom: 16px; }
.wb-kpi { display: flex; align-items: center; gap: 14px; min-width: 0; padding: 18px 20px; background: var(--du-card-bg); border: 1px solid var(--du-line-soft); border-radius: 12px; box-shadow: var(--du-sh); animation: wb-rise var(--du-dur-normal) var(--du-ease-out) backwards; }
.wb-kpi:nth-child(2) { animation-delay: 40ms; }
.wb-kpi:nth-child(3) { animation-delay: 80ms; }
.wb-kpi-icon { width: 40px; height: 40px; border-radius: 10px; display: inline-flex; align-items: center; justify-content: center; flex: none; background: var(--du-brand-bg); color: var(--du-brand); }
.wb-kpi-icon.is-success { background: var(--du-success-bg); color: var(--du-success); }
.wb-kpi-icon.is-warning { background: var(--du-warning-bg); color: var(--du-warning); }
.wb-kpi-icon.is-danger { background: var(--du-danger-bg); color: var(--du-danger); }
.wb-kpi-icon.is-neutral { background: var(--du-page-bg); color: var(--du-text-3); }
.wb-kpi-body { min-width: 0; flex: 1 1 auto; }
.wb-kpi-label { font-size: 12px; line-height: 1.5; color: var(--du-text-3); letter-spacing: .01em; }
.wb-kpi-value { display: flex; align-items: baseline; gap: 4px; font-family: var(--du-font-mono); font-variant-numeric: tabular-nums; font-size: 26px; font-weight: 600; line-height: 1.15; letter-spacing: -.01em; color: var(--du-text-1); }
.wb-kpi-value .unit { font-family: var(--du-font-zh); font-size: 13px; font-weight: 400; color: var(--du-text-3); letter-spacing: 0; }
.wb-kpi-sub { margin-top: 2px; font-size: 12px; line-height: 1.5; color: var(--du-text-3); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }

/* ---------- Grid ---------- */
.wb-grid { display: grid; grid-template-columns: minmax(0, 1.55fr) minmax(300px, 1fr); gap: 16px; align-items: start; }
.wb-col { display: flex; flex-direction: column; gap: 16px; min-width: 0; }

/* ---------- Cards & typography ---------- */
.wb-card { min-width: 0; padding: 20px; background: var(--du-card-bg); border: 1px solid var(--du-line-soft); border-radius: 12px; box-shadow: var(--du-sh); animation: wb-rise var(--du-dur-normal) var(--du-ease-out) backwards; }
.wb-card--primary { padding: 22px 22px 20px; }
/* 含下拉的卡片需要压住后续卡片，避免自绘菜单被后一张卡片遮挡 */
.wb-card--menu { position: relative; z-index: 30; }
.wb-col > .wb-card:nth-child(2) { animation-delay: 40ms; }
.wb-col > .wb-card:nth-child(3) { animation-delay: 80ms; }
.wb-col > .wb-card:nth-child(4) { animation-delay: 120ms; }
.wb-card-head { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; min-width: 0; margin-bottom: 12px; }
.wb-tile { width: 36px; height: 36px; border-radius: 10px; display: inline-flex; align-items: center; justify-content: center; flex: none; background: var(--du-brand-bg); color: var(--du-brand); }
.wb-tile--success { background: var(--du-success-bg); color: var(--du-success); }
.wb-tile--warning { background: var(--du-warning-bg); color: var(--du-warning); }
.wb-tile--danger { background: var(--du-danger-bg); color: var(--du-danger); }
.wb-tile--neutral { background: var(--du-page-bg); color: var(--du-text-3); }
.wb-card-title { margin: 0; min-width: 0; font-family: var(--du-font-zh); font-size: 16px; font-weight: 600; line-height: 1.4; color: var(--du-text-1); }
.wb-card-title--lg { font-size: 18px; }
.wb-card-head-extra { margin-left: auto; display: inline-flex; align-items: center; gap: 8px; flex: none; }
.wb-card-desc { margin: 0 0 14px; font-size: 13px; line-height: 1.7; color: var(--du-text-2); overflow-wrap: anywhere; }
.wb-card-desc b { color: var(--du-text-1); font-weight: 500; }

/* ---------- Tags ---------- */
.wb-tag { display: inline-flex; align-items: center; gap: 5px; height: 22px; padding: 0 8px; border-radius: 4px; font-size: 12px; font-weight: 500; line-height: 1; white-space: nowrap; }
.wb-tag--brand { color: var(--du-brand); background: var(--du-brand-bg); }
.wb-tag--success { color: var(--du-success); background: var(--du-success-bg); }
.wb-tag--warning { color: var(--du-warning); background: var(--du-warning-bg); }
.wb-tag--danger { color: var(--du-danger); background: var(--du-danger-bg); }
.wb-tag--neutral { color: var(--du-text-3); background: var(--du-page-bg); }
.wb-tag-dot { width: 6px; height: 6px; border-radius: 50%; background: currentColor; flex: none; }

/* ---------- Buttons ---------- */
.wb-btn { display: inline-flex; align-items: center; justify-content: center; gap: 6px; height: 36px; padding: 0 16px; border-radius: 8px; border: 1px solid transparent; background: transparent; color: var(--du-text-2); font-size: 13px; font-weight: 500; line-height: 1; white-space: nowrap; cursor: pointer; user-select: none; text-decoration: none; box-sizing: border-box; transition: background-color var(--du-dur-fast) var(--du-ease-default), border-color var(--du-dur-fast) var(--du-ease-default), color var(--du-dur-fast) var(--du-ease-default), box-shadow var(--du-dur-fast) var(--du-ease-default), transform var(--du-dur-fast) var(--du-ease-default); }
.wb-btn--sm { height: 32px; padding: 0 12px; font-size: 12px; }
.wb-btn:focus-visible { outline: none; box-shadow: var(--du-sh-focus); }
.wb-btn--primary { background: var(--du-brand); border-color: var(--du-brand); color: #fff; }
.wb-btn--primary:hover:not(:disabled) { background: var(--du-brand-hover); border-color: var(--du-brand-hover); box-shadow: 0 6px 16px rgba(54,98,236,.28); transform: translateY(-1px); }
.wb-btn--primary:active:not(:disabled) { background: var(--du-brand-press); border-color: var(--du-brand-press); box-shadow: none; transform: translateY(0); }
.wb-btn--primary:disabled { background: var(--du-brand-disable); border-color: var(--du-brand-disable); color: #fff; opacity: .7; cursor: not-allowed; }
.wb-btn--secondary { background: #fff; border-color: var(--du-brand); color: var(--du-brand); }
.wb-btn--secondary:hover:not(:disabled) { background: var(--du-brand-bg); }
.wb-btn--secondary:active:not(:disabled) { background: var(--du-brand-bg); transform: scale(.98); }
.wb-btn--secondary:disabled { color: var(--du-brand-disable); border-color: var(--du-line); background: #fff; opacity: .7; cursor: not-allowed; }
.wb-btn--ghost { background: transparent; border-color: transparent; color: var(--du-text-2); }
.wb-btn--ghost:hover:not(:disabled) { background: var(--du-brand-tint); color: var(--du-brand); }
.wb-btn--ghost:active:not(:disabled) { background: var(--du-brand-bg); transform: scale(.98); }
.wb-btn--ghost:disabled { color: var(--du-text-4); opacity: .7; cursor: not-allowed; }
.wb-btn--danger-ghost { background: #fff; border-color: var(--du-line-danger); color: var(--du-danger); }
.wb-btn--danger-ghost:hover:not(:disabled) { background: var(--du-danger-bg); }
.wb-btn--danger-ghost:active:not(:disabled) { background: var(--du-danger-bg); transform: scale(.98); }
.wb-btn--danger-ghost:disabled { color: var(--du-text-4); border-color: var(--du-line); opacity: .7; cursor: not-allowed; }
.wb-btn--danger { background: var(--du-danger); border-color: var(--du-danger); color: #fff; }
.wb-btn--danger:hover:not(:disabled) { background: var(--du-danger-hover); border-color: var(--du-danger-hover); box-shadow: 0 6px 16px rgba(255,66,69,.28); transform: translateY(-1px); }
.wb-btn--danger:active:not(:disabled) { background: var(--du-danger-press); border-color: var(--du-danger-press); box-shadow: none; transform: translateY(0); }
.wb-btn--danger:disabled { opacity: .7; cursor: not-allowed; }
.wb-spinner { width: 14px; height: 14px; border: 2px solid currentColor; border-right-color: transparent; border-radius: 50%; display: inline-block; flex: none; animation: wb-spin .8s linear infinite; }

/* ---------- Alerts ---------- */
.wb-alert { display: flex; align-items: flex-start; gap: 9px; padding: 12px 14px; border-radius: 10px; font-size: 13px; line-height: 1.6; color: var(--du-text-1); word-break: break-word; }
.wb-alert > svg { margin-top: 2px; }
.wb-alert-body { flex: 1 1 auto; min-width: 0; overflow-wrap: anywhere; }
.wb-alert-action { flex: none; align-self: center; }
.wb-alert--info { background: var(--du-brand-bg); }
.wb-alert--info > svg { color: var(--du-brand); }
.wb-alert--success { background: var(--du-success-bg); }
.wb-alert--success > svg { color: var(--du-success); }
.wb-alert--danger { background: var(--du-danger-bg); }
.wb-alert--danger > svg { color: var(--du-danger); }
.wb-alert--warning { background: var(--du-warning-bg); }
.wb-alert--warning > svg { color: var(--du-warning); }
.wb-card .wb-alert { margin-top: 12px; }
.wb-card .wb-alert:first-child { margin-top: 0; }
.wb-page > .wb-alert { margin-bottom: 16px; }

/* ---------- Empty state ---------- */
.wb-empty { display: flex; flex-direction: column; align-items: center; text-align: center; padding: 32px 20px 24px; }
.wb-empty-icon { width: 72px; height: 72px; border-radius: 16px; display: flex; align-items: center; justify-content: center; flex: none; background: var(--du-brand-bg); color: var(--du-brand); margin-bottom: 12px; }
.wb-empty-icon.is-success { background: var(--du-success-bg); color: var(--du-success); }
.wb-empty-icon.is-warning { background: var(--du-warning-bg); color: var(--du-warning); }
.wb-empty-icon.is-danger { background: var(--du-danger-bg); color: var(--du-danger); }
.wb-empty-icon.is-neutral { background: var(--du-page-bg); color: var(--du-text-3); }
.wb-empty-title { font-size: 16px; font-weight: 600; line-height: 1.5; color: var(--du-text-1); }
.wb-empty-desc { margin-top: 8px; max-width: 360px; font-size: 13px; line-height: 1.6; color: var(--du-text-3); }
.wb-empty-action { margin-top: 20px; }
.wb-hint { display: flex; align-items: flex-start; gap: 9px; padding: 12px 14px; border-radius: 10px; background: var(--du-brand-tint); border: 1px solid var(--du-line-brand); font-size: 13px; line-height: 1.65; color: var(--du-text-2); overflow-wrap: anywhere; }
.wb-hint > svg { color: var(--du-brand); margin-top: 3px; }
.wb-state-card { max-width: 600px; margin: 24px auto 0; padding: 20px 24px 20px; }
.wb-error-detail { margin-top: 8px; padding: 10px 12px; border-radius: 8px; background: var(--du-page-bg); border: 1px solid var(--du-line-soft); font-size: 12px; line-height: 1.6; color: var(--du-text-3); word-break: break-all; text-align: left; }

/* ---------- Loading skeleton ---------- */
.wb-skeleton { padding-top: 0; }
.wb-skel { border-radius: 8px; background: linear-gradient(90deg, #EEF2FA 0%, #F7F9FD 40%, #EEF2FA 80%); background-size: 800px 100%; animation: wb-shimmer 1.4s linear infinite; }
.wb-skel-h1 { width: 200px; max-width: 60%; height: 36px; border-radius: 10px; }
.wb-skel-sub { width: min(560px, 80%); height: 16px; margin-top: 14px; }
.wb-skel-kpi { height: 80px; border-radius: 12px; }
.wb-skel-card { height: 220px; border-radius: 12px; }
.wb-skel-card.is-tall { height: 320px; }
.wb-skel-grid { display: grid; grid-template-columns: minmax(0, 1.55fr) minmax(300px, 1fr); gap: 16px; align-items: start; margin-top: 16px; }
.wb-skel-col { display: flex; flex-direction: column; gap: 16px; min-width: 0; }
.wb-loading-label { display: inline-flex; align-items: center; gap: 8px; margin-top: 20px; font-size: 13px; line-height: 1.5; color: var(--du-text-3); }

/* ---------- Connection info ---------- */
.wb-info-list { display: flex; flex-direction: column; margin: 0 0 14px; }
.wb-info-row { display: flex; align-items: flex-start; gap: 9px; padding: 8px 0; border-bottom: 1px solid var(--du-line-soft); font-size: 13px; line-height: 1.65; color: var(--du-text-2); overflow-wrap: anywhere; }
.wb-info-row:first-child { padding-top: 0; }
.wb-info-row:last-child { padding-bottom: 0; border-bottom: none; }
.wb-info-row.is-strong { color: var(--du-text-1); font-weight: 500; }
.wb-info-ico { display: inline-flex; color: var(--du-text-4); flex: none; margin-top: 2px; }
.wb-actions { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin-top: 14px; }
.wb-actions--flush { margin-top: 0; }

/* ---------- Custom select ---------- */
.wb-select { position: relative; width: 100%; max-width: 380px; }
.wb-select-trigger { display: flex; align-items: center; justify-content: space-between; gap: 10px; width: 100%; height: 36px; padding: 0 12px; border-radius: 8px; border: 1px solid var(--du-line); background: var(--du-card-bg); color: var(--du-text-1); font-size: 13px; line-height: 1.4; text-align: left; cursor: pointer; outline: none; transition: border-color var(--du-dur-fast) var(--du-ease-default), box-shadow var(--du-dur-fast) var(--du-ease-default), background-color var(--du-dur-fast) var(--du-ease-default); }
.wb-select-trigger:hover:not(:disabled) { border-color: var(--du-text-4); }
.wb-select-trigger:focus-visible { border-color: var(--du-brand); box-shadow: var(--du-sh-focus); }
.wb-select-trigger.is-open { border-color: var(--du-brand); box-shadow: var(--du-sh-focus); }
.wb-select-trigger:disabled { background: var(--du-page-bg); color: var(--du-text-4); border-color: var(--du-line); cursor: not-allowed; }
.wb-select-value { flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.wb-select-caret { display: inline-flex; align-items: center; justify-content: center; color: var(--du-text-3); flex: none; transition: transform var(--du-dur-fast) var(--du-ease-default), color var(--du-dur-fast) var(--du-ease-default); }
.wb-select-trigger.is-open .wb-select-caret { transform: rotate(180deg); color: var(--du-brand); }
.wb-select-panel { position: absolute; left: 0; right: 0; top: calc(100% + 4px); z-index: 1000; padding: 4px; max-height: 240px; overflow-y: auto; background: var(--du-card-bg); border: 1px solid var(--du-line); border-radius: 8px; box-shadow: var(--du-sh-lg); animation: wb-pop var(--du-dur-fast) var(--du-ease-default) both; }
.wb-select-option { display: flex; align-items: center; justify-content: space-between; gap: 8px; min-height: 32px; padding: 6px 8px; border-radius: 6px; font-size: 13px; line-height: 1.45; color: var(--du-text-1); cursor: pointer; transition: background-color var(--du-dur-fast) var(--du-ease-default), color var(--du-dur-fast) var(--du-ease-default); }
.wb-select-option:hover, .wb-select-option.is-active { background: var(--du-brand-tint); }
.wb-select-option.is-selected { background: var(--du-brand-bg); color: var(--du-brand); font-weight: 500; }
.wb-select-option.is-disabled { color: var(--du-text-4); background: transparent; cursor: not-allowed; }
.wb-select-option-label { min-width: 0; overflow-wrap: anywhere; }
.wb-select-check { display: inline-flex; align-items: center; color: var(--du-brand); flex: none; }
.wb-field-label { display: block; margin: 0 0 6px; font-size: 12px; line-height: 1.5; color: var(--du-text-3); }

/* ---------- QR login ---------- */
.wb-qr-layout { display: flex; align-items: flex-start; gap: 18px; flex-wrap: wrap; }
.wb-qr-frame { flex: none; padding: 10px; background: #fff; border: 1px solid var(--du-line); border-radius: 12px; box-shadow: var(--du-sh-sm); line-height: 0; }
.wb-qr-img { display: block; width: 220px; height: 220px; border-radius: 6px; background: #fff; }
.wb-qr-side { flex: 1 1 220px; min-width: 0; display: flex; flex-direction: column; gap: 10px; }
.wb-link-box { padding: 10px 12px; border-radius: 8px; background: var(--du-page-bg); border: 1px solid var(--du-line-soft); font-family: var(--du-font-mono); font-variant-numeric: tabular-nums; font-size: 12px; line-height: 1.55; color: var(--du-text-2); word-break: break-all; user-select: all; }
.wb-qr-actions { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; }
.wb-copy-wrap { position: relative; display: inline-flex; }
.wb-anchored-toast { position: absolute; left: 50%; bottom: calc(100% + 12px); transform: translate3d(-50%, 4px, 0) scale(.98); transform-origin: 50% 100%; opacity: 0; pointer-events: none; display: inline-flex; align-items: center; gap: 7px; padding: 8px 12px 8px 9px; border-radius: 10px; background: #fff; border: 1px solid var(--du-line-soft); box-shadow: var(--du-sh-lg); font-size: 12px; line-height: 1.4; color: var(--du-text-1); white-space: nowrap; z-index: 30; transition: opacity 180ms var(--du-ease-out), transform 280ms var(--du-ease-out); }
.wb-anchored-toast.is-show { opacity: 1; transform: translate3d(-50%, 0, 0) scale(1); }
.wb-toast-icon { width: 24px; height: 24px; border-radius: 50%; background: var(--du-success); color: #fff; display: inline-flex; align-items: center; justify-content: center; flex: none; }

/* ---------- Failure records ---------- */
.wb-failure-list { max-height: 460px; overflow-y: auto; overflow-x: hidden; margin: 0 -4px; padding: 0 4px; }
.wb-failure-item { padding: 14px 0; border-bottom: 1px solid var(--du-line-soft); }
.wb-failure-item:first-child { padding-top: 4px; }
.wb-failure-item:last-child { padding-bottom: 4px; border-bottom: none; }
.wb-failure-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; }
.wb-failure-agent { display: inline-flex; align-items: center; gap: 6px; min-width: 0; font-size: 13px; font-weight: 600; line-height: 1.5; color: var(--du-text-1); overflow-wrap: anywhere; }
.wb-failure-agent svg { color: var(--du-text-3); }
.wb-failure-time { display: inline-flex; align-items: center; gap: 5px; flex: none; font-size: 12px; line-height: 1.5; color: var(--du-text-3); white-space: nowrap; font-variant-numeric: tabular-nums; }
.wb-failure-time svg { color: var(--du-text-4); }
.wb-failure-error { display: flex; align-items: flex-start; gap: 7px; margin-top: 6px; font-size: 13px; line-height: 1.6; color: var(--du-danger); overflow-wrap: anywhere; }
.wb-failure-error svg { margin-top: 2px; }
.wb-failure-file { display: flex; align-items: flex-start; gap: 6px; margin-top: 5px; font-size: 12px; line-height: 1.6; color: var(--du-text-3); overflow-wrap: anywhere; }
.wb-failure-file svg { margin-top: 3px; color: var(--du-text-4); }
.wb-failure-note { margin-top: 4px; font-size: 12px; line-height: 1.5; color: var(--du-text-3); }
.wb-details { margin-top: 8px; }
.wb-details-summary { display: inline-flex; align-items: center; gap: 5px; margin-left: -4px; padding: 2px 4px; border-radius: 6px; list-style: none; cursor: pointer; font-size: 12px; line-height: 1.6; color: var(--du-brand); transition: background-color var(--du-dur-fast) var(--du-ease-default); }
.wb-details-summary::-webkit-details-marker { display: none; }
.wb-details-summary:hover { background: var(--du-brand-tint); }
.wb-details-summary:focus-visible { outline: none; box-shadow: var(--du-sh-focus); }
.wb-details-chevron { display: inline-flex; color: var(--du-text-3); transition: transform var(--du-dur-normal) var(--du-ease-default), color var(--du-dur-normal) var(--du-ease-default); }
.wb-details[open] .wb-details-chevron { transform: rotate(90deg); color: var(--du-brand); }
.wb-pre { margin: 8px 0 0; padding: 12px 14px; border-radius: 8px; background: var(--du-page-bg); border: 1px solid var(--du-line-soft); font-family: var(--du-font-en), var(--du-font-zh); font-size: 13px; line-height: 1.7; color: var(--du-text-1); white-space: pre-wrap; overflow-wrap: anywhere; max-height: 260px; overflow: auto; }
.wb-card-foot { display: flex; align-items: center; justify-content: flex-end; gap: 8px; flex-wrap: wrap; margin-top: 14px; padding-top: 14px; border-top: 1px solid var(--du-line-soft); }

/* ---------- Recent messages ---------- */
.wb-msg-list { list-style: none; margin: 0; padding: 0; max-height: 280px; overflow-y: auto; overflow-x: hidden; }
.wb-msg { display: flex; align-items: flex-start; gap: 10px; padding: 10px 0; border-bottom: 1px solid var(--du-line-soft); }
.wb-msg:first-child { padding-top: 0; }
.wb-msg:last-child { padding-bottom: 0; border-bottom: none; }
.wb-msg-avatar { width: 28px; height: 28px; border-radius: 8px; display: inline-flex; align-items: center; justify-content: center; flex: none; background: var(--du-brand-tint); color: var(--du-brand); }
.wb-msg-body { flex: 1 1 auto; min-width: 0; }
.wb-msg-text { font-size: 13px; line-height: 1.6; color: var(--du-text-1); overflow-wrap: anywhere; }
.wb-msg-time { margin-top: 2px; font-size: 12px; line-height: 1.5; color: var(--du-text-3); }

/* ---------- Key/value & author ---------- */
.wb-kv { display: grid; grid-template-columns: 74px minmax(0, 1fr); gap: 4px 10px; align-items: start; padding: 7px 0; border-bottom: 1px solid var(--du-line-soft); }
.wb-kv:first-child { padding-top: 0; }
.wb-kv:last-child { padding-bottom: 0; border-bottom: none; }
.wb-kv-label { font-size: 12px; line-height: 1.75; color: var(--du-text-3); }
.wb-kv-value { font-family: var(--du-font-mono); font-variant-numeric: tabular-nums; font-size: 12px; line-height: 1.75; color: var(--du-text-1); overflow-wrap: anywhere; }
.wb-author { display: flex; flex-direction: column; gap: 6px; font-size: 12px; line-height: 1.7; color: var(--du-text-3); overflow-wrap: anywhere; }
.wb-author b { color: var(--du-text-1); font-weight: 600; }
.wb-author-code { font-family: var(--du-font-mono); font-size: 12px; color: var(--du-text-2); }

/* ---------- Textarea ---------- */
.wb-textarea { display: block; width: 100%; min-height: 96px; padding: 10px 12px; border: 1px solid var(--du-line); border-radius: 8px; background: var(--du-card-bg); color: var(--du-text-1); font-family: var(--du-font-en), var(--du-font-zh); font-size: 13px; line-height: 1.65; resize: vertical; outline: none; transition: border-color var(--du-dur-fast) var(--du-ease-default), box-shadow var(--du-dur-fast) var(--du-ease-default); }
.wb-textarea:hover { border-color: var(--du-text-4); }
.wb-textarea:focus { border-color: var(--du-brand); box-shadow: var(--du-sh-focus); }
.wb-textarea::placeholder { color: var(--du-text-4); }

/* ---------- Modal (MindLink Confirm) ---------- */
.wb-modal-overlay { position: fixed; inset: 0; z-index: 2000; display: flex; align-items: center; justify-content: center; padding: 24px; background: rgba(15,27,60,.35); backdrop-filter: blur(8px); -webkit-backdrop-filter: blur(8px); animation: wb-fade var(--du-dur-normal) var(--du-ease-out) both; }
.wb-modal { width: 100%; max-width: 360px; padding: 28px 24px 20px; background: #fff; border-radius: 14px; box-shadow: var(--du-sh-xl); text-align: center; animation: wb-modal-in var(--du-dur-slow) var(--du-ease-spring) both; }
.wb-modal-icon { width: 56px; height: 56px; margin: 0 auto 14px; border-radius: 14px; display: flex; align-items: center; justify-content: center; background: var(--du-danger-bg); color: var(--du-danger); }
.wb-modal-title { margin: 0; font-family: var(--du-font-zh); font-size: 18px; font-weight: 600; line-height: 1.4; color: var(--du-text-1); }
.wb-modal-desc { margin: 8px auto 0; max-width: 280px; font-size: 13px; line-height: 1.6; color: var(--du-text-2); overflow-wrap: anywhere; }
.wb-modal-actions { display: flex; justify-content: center; gap: 10px; margin-top: 22px; }
.wb-modal-actions .wb-btn { flex: 1 1 0; }

/* ---------- Motion ---------- */
@keyframes wb-rise {
  from { opacity: 0; transform: translateY(8px); }
  to { opacity: 1; transform: translateY(0); }
}
@keyframes wb-fade {
  from { opacity: 0; }
  to { opacity: 1; }
}
@keyframes wb-modal-in {
  from { opacity: 0; transform: scale(.85); }
  to { opacity: 1; transform: scale(1); }
}
@keyframes wb-spin {
  to { transform: rotate(360deg); }
}
@keyframes wb-shimmer {
  0% { background-position: -400px 0; }
  100% { background-position: 400px 0; }
}
@keyframes wb-pop {
  from { opacity: 0; transform: translateY(-4px) scale(.98); }
  to { opacity: 1; transform: translateY(0) scale(1); }
}

/* ---------- Responsive ---------- */
@media (max-width: 1040px) {
  .wb-grid { grid-template-columns: minmax(0, 1fr); }
  .wb-skel-grid { grid-template-columns: minmax(0, 1fr); }
}
@media (max-width: 760px) {
  .wb-topbar-inner { padding: 0 20px; }
  .wb-page { padding: 22px 20px 32px; }
  .wb-hero { flex-direction: column; gap: 10px; }
  .wb-hero-side { align-items: flex-start; padding-top: 0; }
  .wb-kpis { grid-template-columns: minmax(0, 1fr); gap: 12px; }
  .wb-qr-layout { flex-direction: column; align-items: stretch; }
  .wb-qr-frame { align-self: flex-start; }
}
@media (max-width: 640px) {
  .wb-topbar { height: auto; min-height: 64px; padding: 10px 0; }
  .wb-topbar-inner { flex-wrap: wrap; row-gap: 8px; padding: 0 16px; }
  .wb-breadcrumb { display: none; }
  .wb-page { padding: 20px 16px 32px; }
  .wb-h1 { font-size: 26px; }
  .wb-card { padding: 16px; }
  .wb-card--primary { padding: 18px 16px 16px; }
  .wb-btn { height: 44px; }
  .wb-btn--sm { height: 36px; }
  .wb-select-trigger { height: 44px; }
  .wb-empty { padding: 24px 12px 16px; }
  .wb-modal-actions { flex-direction: column-reverse; }
  .wb-modal-actions .wb-btn { width: 100%; flex: none; }
  .wb-kv { grid-template-columns: 64px minmax(0, 1fr); }
}
@media (prefers-reduced-motion: reduce) {
  .wb-root *, .wb-root *::before, .wb-root *::after { animation-duration: .01ms !important; animation-iteration-count: 1 !important; transition-duration: .01ms !important; scroll-behavior: auto !important; }
}
@media (prefers-reduced-transparency: reduce) {
  .wb-modal-overlay { backdrop-filter: none; -webkit-backdrop-filter: none; background: rgba(15,27,60,.6); }
}
`

    // ---------------------------------------------------------------- 基础工具
    const cx = (...parts) => parts.filter(Boolean).join(' ')

    const fmtTime = (ts) => {
      if (!ts) return '—'
      const d = new Date(ts)
      return `${d.toLocaleDateString()} ${d.toLocaleTimeString()}`
    }

    const NOTICE_ACTIONS = ['开始登录', '换一个二维码', '退出登录', '取消登录', '切换预设']

    const noticeTone = (text) => {
      if (!text) return 'info'
      if (text === '推送失败记录已清空') return 'success'
      if (/失败|不可用|错误/.test(text)) return 'danger'
      if (/完成$/.test(text) || text.startsWith('已发送到微信')) return 'success'
      if (NOTICE_ACTIONS.some((name) => text.startsWith(`${name}：`))) return 'danger'
      return 'info'
    }

    const noticeIcon = (tone) => (tone === 'success' ? 'check-circle' : tone === 'danger' ? 'alert-circle' : 'info')

    const noticeZone = (text) => {
      if (!text) return ''
      if (text.startsWith('已发送到微信') || text.startsWith('发送失败')) return 'push'
      if (text.startsWith('切换预设')) return 'preset'
      if (text.startsWith('推送失败记录已清空') || text.startsWith('清空失败记录失败')) return 'failures'
      if (text.startsWith('复制')) return 'qr'
      if (NOTICE_ACTIONS.some((name) => text.startsWith(name))) return 'connection'
      return 'page'
    }

    const get = (url) =>
      fetch(url, { credentials: 'same-origin', cache: 'no-store' }).then((response) => {
        if (!response.ok) throw new Error(`${response.status} ${response.statusText}`)
        return response.json()
      })

    const post = (url, body) =>
      fetch(url, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body ?? {}),
      }).then(async (response) => {
        const data = await response.json().catch(() => ({}))
        if (!response.ok) throw new Error(data.error || `${response.status} ${response.statusText}`)
        return data
      })

    // ---------------------------------------------------------------- 基础组件
    function Tag({ tone = 'neutral', dot = false, children }) {
      return h(
        'span',
        { className: `wb-tag wb-tag--${tone}` },
        dot ? h('span', { className: 'wb-tag-dot' }) : null,
        children,
      )
    }

    function Button({ variant = 'ghost', size = 'md', icon, loading = false, disabled = false, onClick, title, children, autoFocus }) {
      return h(
        'button',
        {
          type: 'button',
          title,
          disabled: disabled || loading,
          onClick,
          autoFocus: Boolean(autoFocus),
          'aria-busy': loading || undefined,
          className: cx('wb-btn', `wb-btn--${variant}`, size === 'sm' && 'wb-btn--sm'),
        },
        loading
          ? h('span', { className: 'wb-spinner', 'aria-hidden': true })
          : icon
            ? h(Icon, { name: icon, size: 16 })
            : null,
        children ? h('span', null, children) : null,
      )
    }

    function Alert({ tone = 'info', icon, children, action }) {
      return h(
        'div',
        { className: `wb-alert wb-alert--${tone}`, role: tone === 'danger' ? 'alert' : 'status' },
        h(Icon, { name: icon || noticeIcon(tone), size: 18 }),
        h('div', { className: 'wb-alert-body' }, children),
        action ? h('div', { className: 'wb-alert-action' }, action) : null,
      )
    }

    function EmptyState({ icon = 'inbox', tone = 'brand', title, desc, action }) {
      return h(
        'div',
        { className: 'wb-empty' },
        h('div', { className: cx('wb-empty-icon', tone !== 'brand' && `is-${tone}`) }, h(Icon, { name: icon, size: 32 })),
        h('div', { className: 'wb-empty-title' }, title),
        desc ? h('div', { className: 'wb-empty-desc' }, desc) : null,
        action ? h('div', { className: 'wb-empty-action' }, action) : null,
      )
    }

    function CardHead({ icon, title, tone = 'brand', extra, large = false, id }) {
      return h(
        'div',
        { className: 'wb-card-head' },
        h('div', { className: cx('wb-tile', tone !== 'brand' && `wb-tile--${tone}`) }, h(Icon, { name: icon, size: 20 })),
        h('h2', { id, className: cx('wb-card-title', large && 'wb-card-title--lg') }, title),
        extra ? h('div', { className: 'wb-card-head-extra' }, extra) : null,
      )
    }

    /** 数字 count-up：渲染最终值作为首帧，effect 里从 0 滚到目标值（1.2s ease-out）。 */
    function AnimatedNumber({ value }) {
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
          el.textContent = String(target)
          return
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
      return h('span', { ref, className: 'wb-num' }, String(Number(value) || 0))
    }

    function StatCard({ label, value, icon, tone = 'brand', sub }) {
      return h(
        'div',
        { className: 'wb-kpi' },
        h('div', { className: cx('wb-kpi-icon', tone !== 'brand' && `is-${tone}`) }, h(Icon, { name: icon, size: 20 })),
        h(
          'div',
          { className: 'wb-kpi-body' },
          h('div', { className: 'wb-kpi-label' }, label),
          h('div', { className: 'wb-kpi-value' }, h(AnimatedNumber, { value }), h('span', { className: 'unit' }, '条')),
          sub ? h('div', { className: 'wb-kpi-sub' }, sub) : null,
        ),
      )
    }

    function TopBar({ statusTone, statusText, refreshing = false, onRefresh }) {
      return h(
        'header',
        { className: 'wb-topbar' },
        h(
          'div',
          { className: 'wb-topbar-inner' },
          h('div', { className: 'wb-brandmark' }, h(WeChatBotIcon, { size: 20 })),
          h(
            'nav',
            { className: 'wb-breadcrumb', 'aria-label': '面包屑' },
            h('span', { className: 'wb-breadcrumb-root' }, '思链科技'),
            h(Icon, { name: 'chevron-right', size: 16 }),
            h('span', { className: 'wb-breadcrumb-current' }, '微信 bot'),
          ),
          h('span', { className: 'wb-flex-1' }),
          statusText ? h(Tag, { tone: statusTone || 'neutral', dot: true }, statusText) : null,
          onRefresh
            ? h(
                Button,
                {
                  variant: 'ghost',
                  size: 'sm',
                  icon: 'refresh',
                  loading: refreshing,
                  disabled: refreshing,
                  onClick: onRefresh,
                  title: '刷新状态',
                },
                refreshing ? '刷新中…' : '刷新',
              )
            : null,
        ),
      )
    }

    /** 自绘下拉：支持点击外部关闭、ESC、方向键 / Home / End / Enter / Space，保留原值与 onChange 回调。 */
    function DropdownSelect({ id, value, options, onChange, disabled = false, ariaLabel = '选择' }) {
      const [open, setOpen] = useState(false)
      const [activeIndex, setActiveIndex] = useState(-1)
      const rootRef = useRef(null)
      const triggerRef = useRef(null)
      const optionRefs = useRef([])

      const selectedIndex = options.findIndex((option) => option.value === value)
      const selected = selectedIndex >= 0 ? options[selectedIndex] : null

      const focusTrigger = () => {
        const node = triggerRef.current
        if (node && typeof node.focus === 'function') {
          try {
            node.focus()
          } catch {
            /* focus restore is best effort */
          }
        }
      }
      const closeMenu = (restoreFocus = false) => {
        setOpen(false)
        setActiveIndex(-1)
        if (restoreFocus) focusTrigger()
      }
      const openMenu = (index = selectedIndex) => {
        if (disabled) return
        const fallback = options.findIndex((option) => !option.disabled)
        const start = index >= 0 && options[index] && !options[index].disabled ? index : fallback >= 0 ? fallback : 0
        setActiveIndex(start)
        setOpen(true)
      }
      const choose = (option) => {
        if (!option || option.disabled) return
        closeMenu(true)
        if (option.value !== value && typeof onChange === 'function') onChange(option.value)
      }
      const moveActive = (step) => {
        if (!options.length) return -1
        let next = activeIndex
        for (let count = 0; count < options.length; count += 1) {
          next = (next + step + options.length) % options.length
          if (!options[next].disabled) return next
        }
        return activeIndex
      }
      const onKeyDown = (event) => {
        if (disabled) return
        const key = event.key
        if (!open) {
          if (key === 'ArrowDown' || key === 'ArrowUp' || key === 'Enter' || key === ' ') {
            event.preventDefault()
            openMenu(key === 'ArrowUp' && selectedIndex < 0 ? options.length - 1 : selectedIndex)
          }
          return
        }
        if (key === 'Escape') {
          event.preventDefault()
          closeMenu(true)
          return
        }
        if (key === 'Tab') {
          closeMenu(false)
          return
        }
        if (key === 'ArrowDown' || key === 'ArrowUp') {
          event.preventDefault()
          const next = moveActive(key === 'ArrowDown' ? 1 : -1)
          if (next >= 0) setActiveIndex(next)
          return
        }
        if (key === 'Home' || key === 'End') {
          event.preventDefault()
          if (!options.length) return
          let next = key === 'Home' ? options.findIndex((option) => !option.disabled) : options.length - 1
          if (key === 'End') {
            for (let count = options.length - 1; count >= 0; count -= 1) {
              if (!options[count].disabled) {
                next = count
                break
              }
            }
          }
          if (next >= 0) setActiveIndex(next)
          return
        }
        if (key === 'Enter' || key === ' ') {
          event.preventDefault()
          const option = options[activeIndex]
          if (option && !option.disabled) choose(option)
        }
      }

      useEffect(() => {
        if (!open) return
        const onDocMouseDown = (event) => {
          const root = rootRef.current
          if (root && typeof root.contains === 'function' && event && event.target && root.contains(event.target)) return
          setOpen(false)
          setActiveIndex(-1)
        }
        const onDocKeyDown = (event) => {
          if (event.key === 'Escape') {
            setOpen(false)
            setActiveIndex(-1)
            focusTrigger()
          }
        }
        if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
          document.addEventListener('mousedown', onDocMouseDown)
          document.addEventListener('keydown', onDocKeyDown)
        }
        return () => {
          if (typeof document !== 'undefined' && typeof document.removeEventListener === 'function') {
            document.removeEventListener('mousedown', onDocMouseDown)
            document.removeEventListener('keydown', onDocKeyDown)
          }
        }
      }, [open])

      useEffect(() => {
        if (!open || activeIndex < 0) return
        const node = optionRefs.current[activeIndex]
        if (node && typeof node.scrollIntoView === 'function') {
          try {
            node.scrollIntoView({ block: 'nearest' })
          } catch {
            /* scrollIntoView is best effort */
          }
        }
      }, [open, activeIndex])

      useEffect(() => {
        if (disabled && open) {
          setOpen(false)
          setActiveIndex(-1)
        }
      }, [disabled, open])

      return h(
        'div',
        { className: 'wb-select', ref: rootRef },
        h(
          'button',
          {
            type: 'button',
            id,
            ref: triggerRef,
            className: cx('wb-select-trigger', open && 'is-open'),
            disabled,
            role: 'combobox',
            'aria-haspopup': 'listbox',
            'aria-expanded': open,
            'aria-controls': `${id}-listbox`,
            'aria-label': ariaLabel,
            'aria-activedescendant': open && activeIndex >= 0 ? `${id}-option-${activeIndex}` : undefined,
            onClick: () => (open ? closeMenu(true) : openMenu()),
            onKeyDown,
          },
          h('span', { className: cx('wb-select-value', !selected && 'is-placeholder') }, selected ? selected.label : '请选择'),
          h('span', { className: 'wb-select-caret' }, h(Icon, { name: 'chevron-down', size: 16 })),
        ),
        open
          ? h(
              'div',
              { className: 'wb-select-panel', id: `${id}-listbox`, role: 'listbox', 'aria-label': ariaLabel },
              options.map((option, index) =>
                h(
                  'div',
                  {
                    key: option.value || '__default__',
                    id: `${id}-option-${index}`,
                    ref: (node) => {
                      optionRefs.current[index] = node
                    },
                    role: 'option',
                    'aria-selected': option.value === value,
                    'aria-disabled': option.disabled ? 'true' : undefined,
                    className: cx(
                      'wb-select-option',
                      option.value === value && 'is-selected',
                      index === activeIndex && 'is-active',
                      option.disabled && 'is-disabled',
                    ),
                    onMouseEnter: () => {
                      if (!option.disabled) setActiveIndex(index)
                    },
                    onMouseDown: (event) => event.preventDefault(),
                    onClick: () => {
                      if (!option.disabled) choose(option)
                    },
                  },
                  h('span', { className: 'wb-select-option-label' }, option.label),
                  option.value === value
                    ? h('span', { className: 'wb-select-check' }, h(Icon, { name: 'check', size: 16, strokeWidth: 2.5 }))
                    : null,
                ),
              ),
            )
          : null,
      )
    }

    function trapFocus(event) {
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

    function WeChatBotPanel() {
      const [state, setState] = useState(null)
      const [error, setError] = useState('')
      const [busy, setBusy] = useState('')
      const [notice, setNotice] = useState('')
      const [testText, setTestText] = useState('这是一条来自 DSH 微信 bot 的测试消息')
      const [copied, setCopied] = useState(false)
      const [failures, setFailures] = useState([])
      const [failuresError, setFailuresError] = useState('')
      const [confirmClear, setConfirmClear] = useState(false)
      const [refreshing, setRefreshing] = useState(false)
      const previousFocus = useRef(null)
      const testRef = useRef(null)

      const refresh = useCallback(async () => {
        try {
          const next = await get('/wechat-bot/state')
          setState(next)
          setError('')
        } catch (cause) {
          setError(String(cause?.message || cause))
        }
      }, [])

      // 失败记录单独拉取：单条内容可达数 KB，不塞进 2s 轮询的状态里
      const loadFailures = useCallback(async () => {
        try {
          const value = await get('/wechat-bot/failures')
          setFailures(Array.isArray(value?.items) ? value.items : [])
          setFailuresError('')
        } catch (cause) {
          setFailuresError(String(cause?.message || cause))
        }
      }, [])

      const manualRefresh = useCallback(async () => {
        setRefreshing(true)
        try {
          await refresh()
        } finally {
          setRefreshing(false)
        }
      }, [refresh])

      useEffect(() => {
        let alive = true
        const tick = () => {
          if (alive) refresh()
        }
        tick()
        const timer = setInterval(tick, 2000)
        return () => {
          alive = false
          clearInterval(timer)
        }
      }, [refresh])

      useEffect(() => {
        let alive = true
        const tick = () => {
          if (alive) loadFailures()
        }
        tick()
        const timer = setInterval(tick, 10000)
        return () => {
          alive = false
          clearInterval(timer)
        }
      }, [loadFailures])

      // 清空失败记录确认弹窗：ESC 关闭，关闭后把焦点还给触发按钮。
      useEffect(() => {
        if (!confirmClear) return
        const onKey = (event) => {
          if (event.key === 'Escape') setConfirmClear(false)
        }
        if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
          window.addEventListener('keydown', onKey)
        }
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
              /* focus restore is best effort */
            }
          }
        }
      }, [confirmClear])

      const act = (name, fn) => async () => {
        setBusy(name)
        setNotice('')
        try {
          const result = await fn()
          if (result?.state) setState(result.state)
          setNotice(`${name}：完成`)
        } catch (cause) {
          setNotice(`${name}：${String(cause?.message || cause)}`)
        } finally {
          setBusy('')
        }
      }

      const copyQr = async () => {
        try {
          await navigator.clipboard.writeText(state?.qr?.url || '')
          setCopied(true)
          setTimeout(() => setCopied(false), 1800)
        } catch {
          setNotice('复制失败，请手动选中链接复制')
        }
      }

      const sendTest = async () => {
        setBusy('send')
        setNotice('')
        try {
          const result = await post('/wechat-bot/send', { text: testText })
          if (result?.ok) setNotice(`已发送到微信（${result.chunks ?? 1} 条 / ${result.chars ?? 0} 字）`)
          else setNotice(`发送失败：${result?.error || '未知错误'}${result?.message ? ` · ${result.message}` : ''}`)
        } catch (cause) {
          setNotice(`发送失败：${String(cause?.message || cause)}`)
        } finally {
          setBusy('')
          loadFailures()
        }
      }

      const requestClearFailures = () => {
        if (typeof document !== 'undefined') previousFocus.current = document.activeElement
        setConfirmClear(true)
      }

      const doClearFailures = async () => {
        setConfirmClear(false)
        setBusy('clear-failures')
        setNotice('')
        try {
          await post('/wechat-bot/failures/clear', {})
          setFailures([])
          setNotice('推送失败记录已清空')
        } catch (cause) {
          setNotice(`清空失败记录失败：${String(cause?.message || cause)}`)
        } finally {
          setBusy('')
        }
      }

      const focusTestPush = () => {
        const node = testRef.current
        if (node && typeof node.focus === 'function') {
          try {
            node.focus()
          } catch {
            /* focus is best effort */
          }
        }
      }

      // ------------------------------------------------------------ 加载 / 错误态
      // 尚未取到数据：同一套滚动容器与顶栏，避免布局跳动。
      if (!state) {
        const loadingTop = h(TopBar, { refreshing, onRefresh: manualRefresh })
        if (error) {
          return h(
            'div',
            { className: 'wb-root' },
            h('style', null, CSS),
            loadingTop,
            h(
              'div',
              { className: 'wb-scroll' },
              h(
                'div',
                { className: 'wb-page' },
                h(
                  'div',
                  { className: 'wb-card wb-state-card' },
                  h(EmptyState, {
                    icon: 'wifi-off',
                    tone: 'warning',
                    title: '微信 bot 不可用',
                    desc: '暂时无法读取微信 bot 状态，请检查连接后重试。',
                    action: h(Button, { variant: 'primary', icon: 'refresh', loading: refreshing, onClick: manualRefresh }, '重试'),
                  }),
                  h('div', { className: 'wb-error-detail' }, `错误详情：${error}`),
                ),
              ),
            ),
          )
        }
        return h(
          'div',
          { className: 'wb-root' },
          h('style', null, CSS),
          loadingTop,
          h(
            'div',
            { className: 'wb-scroll' },
            h(
              'div',
              { className: 'wb-page wb-skeleton', role: 'status', 'aria-live': 'polite' },
              h('div', { className: 'wb-skel wb-skel-h1' }),
              h('div', { className: 'wb-skel wb-skel-sub' }),
              h(
                'div',
                { className: 'wb-kpis', style: { marginTop: 24 } },
                h('div', { className: 'wb-skel wb-skel-kpi' }),
                h('div', { className: 'wb-skel wb-skel-kpi' }),
                h('div', { className: 'wb-skel wb-skel-kpi' }),
              ),
              h(
                'div',
                { className: 'wb-skel-grid' },
                h(
                  'div',
                  { className: 'wb-skel-col' },
                  h('div', { className: 'wb-skel wb-skel-card is-tall' }),
                  h('div', { className: 'wb-skel wb-skel-card' }),
                ),
                h(
                  'div',
                  { className: 'wb-skel-col' },
                  h('div', { className: 'wb-skel wb-skel-card' }),
                  h('div', { className: 'wb-skel wb-skel-card' }),
                ),
              ),
              h('div', { className: 'wb-loading-label' }, h('span', { className: 'wb-spinner', 'aria-hidden': true }), '正在读取微信 bot 状态…'),
            ),
          ),
        )
      }

      // ------------------------------------------------------------ 数据解构
      const { connection, account, qr, counters, lastPush, recent, settings, session, preset, presets } = state
      const online = connection.state === 'online'
      const connLabel = STATE_TEXT[connection.state] || connection.state
      const connTone = STATE_TONE[connection.state] || 'neutral'
      const qrUrl = qr?.url || ''
      const recentList = Array.isArray(recent) ? recent : []
      const failureList = Array.isArray(failures) ? failures : []
      const presetList = Array.isArray(presets) ? presets : []
      const failureCount = failureList.length
      const noticeKind = noticeTone(notice)
      const noticePlace = noticeZone(notice)
      // 二维码卡片在登录成功后消失：此时复制失败提示退回页面级，避免反馈丢失。
      const effectiveNoticePlace = noticePlace === 'qr' && !qrUrl ? 'page' : noticePlace

      const noticeAlert = (zone) =>
        notice && effectiveNoticePlace === zone
          ? h(Alert, { tone: noticeKind, icon: noticeIcon(noticeKind) }, notice)
          : null

      const lastPushText = lastPush?.at
        ? `${fmtTime(lastPush.at)}${lastPush.ok ? ` 成功（${lastPush.chunks} 条 / ${lastPush.chars} 字）` : ` 失败（${lastPush.error || '未知错误'}）`}`
        : '尚未推送'

      const presetOptions = [
        { value: '', label: '跟随 DSH 默认预设' },
        ...presetList.map((item) => ({
          value: item.id,
          label: `${item.name && item.name !== item.id ? `${item.name}（${item.id}）` : item.id}${item.isDefault ? ' · 默认' : ''}${item.broken ? ' · 加载失败' : ''}`,
        })),
      ]

      const changePreset = (nextId) => act('切换预设', () => post('/wechat-bot/preset', { id: nextId }))()

      // ------------------------------------------------------------ 卡片：连接状态
      const connectionCard = h(
        'section',
        { className: 'wb-card wb-card--primary', 'aria-labelledby': 'wb-conn-title' },
        h(CardHead, {
          icon: 'link',
          title: '连接状态',
          large: true,
          id: 'wb-conn-title',
          extra: h(Tag, { tone: connTone, dot: true }, connLabel),
        }),
        h(
          'div',
          { className: 'wb-info-list' },
          h(
            'div',
            { className: 'wb-info-row is-strong' },
            h('span', { className: 'wb-info-ico' }, h(Icon, { name: 'activity', size: 16 })),
            h('span', null, `状态：${connLabel}（${connection.state}）`),
          ),
          h(
            'div',
            { className: 'wb-info-row' },
            h('span', { className: 'wb-info-ico' }, h(Icon, { name: 'send', size: 16 })),
            h('span', null, `最近推送：${lastPushText}`),
          ),
          h(
            'div',
            { className: 'wb-info-row' },
            h('span', { className: 'wb-info-ico' }, h(Icon, { name: 'share', size: 16 })),
            h('span', null, `会话转发：${settings?.chatForward ? '开启' : '关闭'}${settings?.chatSessionId ? `（${settings.chatSessionId}）` : ''}`),
          ),
          h(
            'div',
            { className: 'wb-info-row' },
            h('span', { className: 'wb-info-ico' }, h(Icon, { name: 'bot', size: 16 })),
            h(
              'span',
              null,
              `专用会话：预设 ${session?.agentPreset || settings?.agentPreset || '部署默认'} · 模型 ${session?.model || '会话默认'} · 权限 ${session?.permission || '部署默认'}`,
            ),
          ),
          h(
            'div',
            { className: 'wb-info-row' },
            h('span', { className: 'wb-info-ico' }, h(Icon, { name: 'gauge', size: 16 })),
            h(
              'span',
              null,
              `进度回传：${settings?.stream?.enabled ? `按步骤流式（静默 ${Math.round((settings.stream.progressEveryMs || 0) / 1000)}s 回进度）` : '整轮结束一次性回传'}`,
            ),
          ),
          h(
            'div',
            { className: 'wb-info-row' },
            h('span', { className: 'wb-info-ico' }, h(Icon, { name: 'terminal', size: 16 })),
            h('span', null, '微信指令：/help /status /login /logout /recent /news /new'),
          ),
        ),
        connection.error ? h(Alert, { tone: 'danger', icon: 'alert-circle' }, connection.error) : null,
        h(
          'div',
          { className: 'wb-actions' },
          h(
            Button,
            {
              variant: 'primary',
              icon: 'log-in',
              loading: busy === '开始登录',
              disabled: Boolean(busy),
              onClick: act('开始登录', () => post('/wechat-bot/login', { action: 'start' })),
            },
            '开始 / 刷新登录',
          ),
          qrUrl
            ? h(
                Button,
                {
                  variant: 'secondary',
                  icon: 'refresh',
                  loading: busy === '换一个二维码',
                  disabled: Boolean(busy),
                  onClick: act('换一个二维码', () => post('/wechat-bot/login', { action: 'start' })),
                },
                '换一个二维码',
              )
            : null,
          h(
            Button,
            {
              variant: 'danger-ghost',
              icon: 'log-out',
              loading: busy === '退出登录',
              disabled: Boolean(busy) || !account?.botId,
              onClick: act('退出登录', () => post('/wechat-bot/login', { action: 'logout' })),
            },
            '退出登录',
          ),
        ),
        noticeAlert('connection'),
      )

      // ------------------------------------------------------------ 卡片：扫码登录
      const qrCard = qrUrl
        ? h(
            'section',
            { className: 'wb-card', 'aria-labelledby': 'wb-qr-title' },
            h(CardHead, { icon: 'qr-code', title: '扫码登录', id: 'wb-qr-title', extra: h(Tag, { tone: 'brand' }, '等待确认') }),
            h(
              'div',
              { className: 'wb-card-desc' },
              qr.hasQr
                ? '用手机微信扫描下方二维码确认登录（二维码约 2 分钟自动更换）。'
                : '用手机微信打开下方链接并确认登录（二维码约 2 分钟过期）。',
            ),
            h(
              'div',
              { className: 'wb-qr-layout' },
              qr.hasQr
                ? h(
                    'div',
                    { className: 'wb-qr-frame' },
                    h('img', { src: qr.dataUrl, alt: '微信登录二维码', width: 220, height: 220, className: 'wb-qr-img' }),
                  )
                : null,
              h(
                'div',
                { className: 'wb-qr-side' },
                h('div', { className: 'wb-link-box' }, qrUrl),
                h(
                  'div',
                  { className: 'wb-qr-actions' },
                  h(
                    'span',
                    { className: 'wb-copy-wrap' },
                    h(Button, { variant: 'primary', icon: copied ? 'check' : 'copy', onClick: copyQr }, copied ? '已复制' : '复制链接'),
                    h(
                      'span',
                      { className: `wb-anchored-toast${copied ? ' is-show' : ''}`, role: 'status', 'aria-hidden': copied ? undefined : 'true' },
                      h('span', { className: 'wb-toast-icon' }, h(Icon, { name: 'check', size: 16, strokeWidth: 3.2 })),
                      '已复制到剪贴板',
                    ),
                  ),
                  h(
                    'a',
                    { href: qrUrl, target: '_blank', rel: 'noreferrer', className: 'wb-btn wb-btn--secondary' },
                    h(Icon, { name: 'external-link', size: 16 }),
                    h('span', null, '在新标签页打开'),
                  ),
                  h(
                    Button,
                    {
                      variant: 'ghost',
                      icon: 'x',
                      loading: busy === '取消登录',
                      disabled: Boolean(busy),
                      onClick: act('取消登录', () => post('/wechat-bot/login', { action: 'cancel' })),
                    },
                    '取消登录',
                  ),
                ),
              ),
            ),
            noticeAlert('qr'),
          )
        : null

      // ------------------------------------------------------------ 卡片：推送失败记录
      const failureItems = failureList.map((item) => {
        const agentLabel = item?.agent?.label || '未识别来源'
        const failedAt = item?.at || item?.startedAt
        const errorText = `${item.error || 'send_failed'}${item.message ? ` · ${item.message}` : ''}${item.chunksSent ? `（已发出 ${item.chunksSent} 片后才失败）` : ''}`
        return h(
          'div',
          { key: item.id || `${failedAt}-${item.chars}`, className: 'wb-failure-item' },
          h(
            'div',
            { className: 'wb-failure-head' },
            h('span', { className: 'wb-failure-agent' }, h(Icon, { name: 'bot', size: 16 }), h('span', null, agentLabel)),
            h('span', { className: 'wb-failure-time' }, h(Icon, { name: 'clock', size: 16 }), h('span', { className: 'wb-mono' }, fmtTime(failedAt))),
          ),
          h('div', { className: 'wb-failure-error' }, h(Icon, { name: 'alert-circle', size: 16 }), h('span', null, errorText)),
          item.file
            ? h('div', { className: 'wb-failure-file' }, h(Icon, { name: 'file-text', size: 16 }), h('span', { className: 'wb-mono' }, `文件：${item.file}`))
            : null,
          h(
            'details',
            { className: 'wb-details' },
            h(
              'summary',
              { className: 'wb-details-summary' },
              h('span', { className: 'wb-details-chevron' }, h(Icon, { name: 'chevron-right', size: 16 })),
              `查看发送内容（${item.chars ?? 0} 字）`,
            ),
            h('pre', { className: 'wb-pre' }, item.content || '（内容为空）'),
            item.truncated ? h('div', { className: 'wb-failure-note' }, '内容过长，仅保留前 4000 字。') : null,
          ),
        )
      })

      const failuresCard = h(
        'section',
        { className: 'wb-card', 'aria-labelledby': 'wb-failures-title' },
        h(CardHead, {
          icon: 'alert-triangle',
          title: `推送失败记录${failureCount ? `（${failureCount}）` : ''}`,
          tone: failureCount ? 'danger' : 'neutral',
          id: 'wb-failures-title',
        }),
        h(
          'div',
          { className: 'wb-card-desc' },
          '只要推送失败（未登录、连接失效、没有会话凭证、发送失败），这里自动记录：哪个智能体、发送了什么内容、发送时间与失败原因。只保留最近 50 条。',
        ),
        failuresError ? h(Alert, { tone: 'danger', icon: 'alert-circle' }, `读取失败记录出错：${failuresError}`) : null,
        failureCount === 0
          ? h(EmptyState, {
              icon: 'shield-check',
              tone: 'success',
              title: '暂无推送失败记录',
              desc: '推送失败时会自动记录来源、发送内容与失败原因，最多保留最近 50 条。',
            })
          : h('div', { className: 'wb-failure-list' }, failureItems),
        failureCount
          ? h(
              'div',
              { className: 'wb-card-foot' },
              h(
                Button,
                {
                  variant: 'danger-ghost',
                  icon: 'trash',
                  loading: busy === 'clear-failures',
                  disabled: Boolean(busy),
                  onClick: requestClearFailures,
                },
                busy === 'clear-failures' ? '清空中…' : '清空记录',
              ),
            )
          : null,
        noticeAlert('failures'),
      )

      // ------------------------------------------------------------ 卡片：回答预设
      const presetsEmpty = presetList.length === 0
      const presetCard = h(
        'section',
        { className: 'wb-card wb-card--menu', 'aria-labelledby': 'wb-preset-title' },
        h(CardHead, { icon: 'sliders', title: '回答预设', id: 'wb-preset-title' }),
        h(
          'div',
          { className: 'wb-card-desc' },
          '微信消息交给哪个 Agent 预设处理（决定人设与可用工具）。切换后旧会话解绑，下一条微信消息按新预设新建会话；已建会话的预设是创建时固化的，不会就地改变。',
          h('br'),
          `当前生效：${session?.agentPreset || (preset?.followDefault ? '跟随 DSH 默认' : '尚未建会话')}`,
          preset?.configured ? ` · 已配置 ${preset.configured}` : ' · 跟随 DSH 默认',
        ),
        h(DropdownSelect, {
          id: 'wb-preset-select',
          value: settings?.agentPreset || '',
          options: presetOptions,
          onChange: changePreset,
          disabled: Boolean(busy) || presetsEmpty,
          ariaLabel: '回答预设',
        }),
        presetsEmpty
          ? h('div', { className: 'wb-card-desc', style: { margin: '10px 0 0' } }, '暂无可选预设（agentPresets 服务不可用或未注册任何预设）')
          : null,
        noticeAlert('preset'),
      )

      // ------------------------------------------------------------ 卡片：测试推送
      const pushCard = h(
        'section',
        { className: 'wb-card', 'aria-labelledby': 'wb-push-title' },
        h(CardHead, { icon: 'send', title: '测试推送', id: 'wb-push-title' }),
        h(
          'div',
          { className: 'wb-card-desc' },
          '推送到你本人的微信（1:1 会话）。首次使用前，请在微信里给机器人发一条任意消息，让 bot 记录会话上下文。',
        ),
        h('label', { className: 'wb-field-label', htmlFor: 'wb-test-text' }, '消息内容'),
        h('textarea', {
          id: 'wb-test-text',
          ref: testRef,
          className: 'wb-textarea',
          value: testText,
          onChange: (event) => setTestText(event.target.value),
        }),
        h(
          'div',
          { className: 'wb-actions' },
          h(
            Button,
            {
              variant: 'primary',
              icon: 'send',
              loading: busy === 'send',
              disabled: Boolean(busy) || !testText.trim(),
              onClick: sendTest,
            },
            busy === 'send' ? '发送中…' : '发送到微信',
          ),
        ),
        noticeAlert('push'),
      )

      // ------------------------------------------------------------ 卡片：账号信息
      const accountCard = h(
        'section',
        { className: 'wb-card', 'aria-labelledby': 'wb-account-title' },
        h(CardHead, { icon: 'user', title: '账号信息', id: 'wb-account-title' }),
        account?.botId
          ? h(
              'div',
              { className: 'wb-kv-list' },
              h('div', { className: 'wb-kv' }, h('span', { className: 'wb-kv-label' }, 'bot ID'), h('span', { className: 'wb-kv-value' }, account.botId)),
              h('div', { className: 'wb-kv' }, h('span', { className: 'wb-kv-label' }, '用户 ID'), h('span', { className: 'wb-kv-value' }, account.userId || '—')),
              h('div', { className: 'wb-kv' }, h('span', { className: 'wb-kv-label' }, '网关'), h('span', { className: 'wb-kv-value' }, account.baseUrl || '—')),
              h(
                'div',
                { className: 'wb-kv' },
                h('span', { className: 'wb-kv-label' }, '登录时间'),
                h('span', { className: 'wb-kv-value' }, account.savedAt ? fmtTime(Date.parse(account.savedAt)) : '—'),
              ),
            )
          : h(
              'div',
              { className: 'wb-hint' },
              h(Icon, { name: 'log-in', size: 18 }),
              h('span', null, '尚未登录。点上面的「开始 / 刷新登录」，然后用手机微信扫码确认。'),
            ),
      )

      // ------------------------------------------------------------ 卡片：作者信息
      const authorCard = h(
        'section',
        { className: 'wb-card', 'aria-labelledby': 'wb-author-title' },
        h(CardHead, { icon: 'info', title: '作者信息', id: 'wb-author-title' }),
        h(
          'div',
          { className: 'wb-author' },
          h('div', null, '作者：', h('b', null, '思链科技（MindLink）')),
            h(
              'div',
              null,
              '插件：',
              h('span', { className: 'wb-author-code' }, '@mindlink-ai/dsh-wechat-bot'),
              state && state.plugin && state.plugin.version ? ` · v${state.plugin.version}` : '',
            ),
          h('div', null, '通道：微信官方 iLink（ClawBot） · 本地优先，聊天数据只留在本机'),
          h('div', null, '许可：MIT · 反馈与定制请联系插件维护者'),
        ),
      )

      // ------------------------------------------------------------ 卡片：最近消息
      const recentCard = h(
        'section',
        { className: 'wb-card', 'aria-labelledby': 'wb-recent-title' },
        h(CardHead, { icon: 'message-square', title: `最近收到的消息（${recentList.length}）`, id: 'wb-recent-title' }),
        recentList.length === 0
          ? h(EmptyState, {
              icon: 'message-square',
              tone: 'brand',
              title: '暂无最近消息',
              desc: '给机器人发一条消息后，这里会显示记录并刷新推送上下文。',
              action: h(Button, { variant: 'secondary', icon: 'send', onClick: focusTestPush }, '去测试推送'),
            })
          : h(
              'ul',
              { className: 'wb-msg-list' },
              recentList
                .slice()
                .reverse()
                .map((item, index) =>
                  h(
                    'li',
                    { key: `${item.at}-${index}`, className: 'wb-msg' },
                    h('span', { className: 'wb-msg-avatar' }, h(Icon, { name: 'message-square', size: 16 })),
                    h(
                      'div',
                      { className: 'wb-msg-body' },
                      h('div', { className: 'wb-msg-text' }, item.text || '[非文本]'),
                      h('div', { className: 'wb-msg-time wb-mono' }, fmtTime(item.at)),
                    ),
                  ),
                ),
            ),
      )

      // ------------------------------------------------------------ 确认弹窗
      const modal = confirmClear
        ? h(
            'div',
            {
              className: 'wb-modal-overlay',
              onMouseDown: (event) => {
                if (event.target === event.currentTarget) setConfirmClear(false)
              },
            },
            h(
              'div',
              {
                className: 'wb-modal',
                role: 'dialog',
                'aria-modal': 'true',
                'aria-labelledby': 'wb-confirm-title',
                'aria-describedby': 'wb-confirm-desc',
                onKeyDown: trapFocus,
              },
              h('div', { className: 'wb-modal-icon' }, h(Icon, { name: 'trash', size: 26 })),
              h('h3', { id: 'wb-confirm-title', className: 'wb-modal-title' }, '清空推送失败记录'),
              h('p', { id: 'wb-confirm-desc', className: 'wb-modal-desc' }, '确定清空全部推送失败记录？'),
              h(
                'div',
                { className: 'wb-modal-actions' },
                h(Button, { variant: 'secondary', onClick: () => setConfirmClear(false), autoFocus: true }, '取消'),
                h(Button, { variant: 'danger', icon: 'trash', onClick: doClearFailures }, '确认清空'),
              ),
            ),
          )
        : null

      const failedCount = Number(counters?.failed) || 0

      return h(
        'div',
        { className: 'wb-root' },
        h('style', null, CSS),
        h(TopBar, { statusTone: connTone, statusText: connLabel, refreshing, onRefresh: manualRefresh }),
        h(
          'div',
          { className: 'wb-scroll' },
          h(
            'div',
            { className: 'wb-page' },
            // 页头
            h(
              'div',
              { className: 'wb-hero' },
              h(
                'div',
                { className: 'wb-hero-main' },
                h('h1', { className: 'wb-h1' }, '微信 bot'),
                h(
                  'p',
                  { className: 'wb-sub' },
                  '通过微信官方 iLink（ClawBot）通道连接你的个人微信，把日报与消息推送到你本人的 1:1 会话。本地优先，聊天数据只留在本机。',
                ),
              ),
              h(
                'div',
                { className: 'wb-hero-side' },
                online && account?.botId
                  ? h('span', { className: 'wb-chip', title: `bot ${account.botId}` }, h(Icon, { name: 'bot', size: 16 }), `bot ${account.botId}`)
                  : null,
              ),
            ),
            // 统计
            h(
              'div',
              { className: 'wb-kpis' },
              h(StatCard, { label: '收到消息', value: Number(counters?.received) || 0, icon: 'inbox', tone: 'brand', sub: '来自微信的消息' }),
              h(StatCard, { label: '已发送', value: Number(counters?.sent) || 0, icon: 'send', tone: 'brand', sub: '成功推送到微信' }),
              h(StatCard, {
                label: '推送失败',
                value: failedCount,
                icon: 'alert-triangle',
                tone: failedCount > 0 ? 'danger' : 'neutral',
                sub: failedCount > 0 ? '失败记录已自动留存' : '暂无推送失败',
              }),
            ),
            // 页面级错误 / 反馈
            error
              ? h(
                  Alert,
                  {
                    tone: 'danger',
                    icon: 'alert-circle',
                    action: h(Button, { size: 'sm', variant: 'ghost', icon: 'refresh', loading: refreshing, onClick: manualRefresh }, '重试'),
                  },
                  `读取状态失败：${error}`,
                )
              : null,
            noticeAlert('page'),
            // 工作台主体
            h(
              'div',
              { className: 'wb-grid' },
              h(
                'div',
                { className: 'wb-col wb-col-main' },
                connectionCard,
                qrCard,
                failuresCard,
                recentCard,
              ),
              h(
                'div',
                { className: 'wb-col wb-col-side' },
                presetCard,
                pushCard,
                accountCard,
                authorCard,
              ),
            ),
          ),
        ),
        modal,
      )
    }

    return {
      inject: ['slots'],
      apply(ctx) {
        ctx.slots.inject('sidebar.panellist', () =>
          ctx.slots.register(
            { name: 'sidebar.panellist', id: 'wechat-bot', order: 5, label: () => '微信bot' },
            WeChatBotIcon,
          ),
        )
        ctx.slots.inject('main', () =>
          ctx.slots.register({ name: 'main', key: 'wechat-bot' }, WeChatBotPanel),
        )
      },
    }
  },
})
