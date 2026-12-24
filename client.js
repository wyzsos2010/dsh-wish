// 输入区的许愿控件：有愿望时在输入框上方显示一条许愿条（状态 + 主操作），没有愿望时在工具行显示「许个愿」。
// 数据每次从 Host 现读；「开始做」由 Host 记授权并通知模型，其余操作只把一句话填进输入框，由用户按发送。
window.__ModuleLoader__.load({
  id: 'dsh-wish',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const ReactDOM = (() => { try { return require('react-dom') } catch { return null } })()

    const TX = {
      primary: 'var(--dsw-alias-label-primary)',
      secondary: 'var(--dsw-alias-label-secondary)',
      tertiary: 'var(--dsw-alias-label-tertiary)',
    }
    const TONE = {
      success: 'var(--dsw-alias-state-success-primary)',
      error: 'var(--dsw-alias-state-error-primary)',
      warn: 'var(--dsw-alias-state-warn-label)',
      brand: 'var(--dsw-alias-state-business-primary)',
      muted: 'var(--dsw-alias-label-tertiary)',
    }
    const SURFACE = 'var(--dsw-alias-bg-layer-1)'
    const RAISED = 'var(--dsw-alias-bg-layer-2)'
    const LINE = '1px solid var(--dsw-alias-border-l1)'
    const ITEM = { padding: '6px 0', borderTop: LINE }
    const WRAP = { wordBreak: 'break-word', whiteSpace: 'pre-wrap' }

    const CSS = `
.dshw-entry{display:inline-flex;align-items:center;gap:6px;flex:none;height:30px;padding:0 11px 0 10px;border-radius:999px;border:1px solid color-mix(in srgb,var(--dsw-alias-state-business-primary) 24%,transparent);background:color-mix(in srgb,var(--dsw-alias-state-business-primary) 7%,transparent);color:var(--dsw-alias-state-business-primary);font:inherit;font-size:12px;font-weight:550;line-height:16px;white-space:nowrap;cursor:pointer;transition:background .15s ease}
.dshw-entry:hover{background:color-mix(in srgb,var(--dsw-alias-state-business-primary) 14%,transparent)}
.dshw-entry:active{transform:scale(.98)}
.dshw-entry svg{display:block;flex:none}
.dshw-entry:focus-visible,.dshw-strip button:focus-visible,.dshw-board button:focus-visible{outline:2px solid var(--dsw-alias-state-business-primary);outline-offset:2px}
.dshw-wrap{box-sizing:border-box;flex:none;margin:0 auto;width:calc(100% - var(--dsh-composer-side-clearance,0px) - var(--dsh-composer-side-clearance,0px));max-width:var(--dsh-composer-card-max-width,760px);container-type:inline-size}
.dshw-strip{--dshw-text:var(--dsw-alias-state-business-primary);box-sizing:border-box;display:flex;flex-direction:column;gap:4px;padding:5px 6px 5px 8px;border-radius:calc(var(--dsw-radius-panel,28px) - 8px);background:color-mix(in srgb,var(--dsw-alias-state-business-primary) 8%,var(--dsw-alias-bg-layer-1));box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--dsw-alias-state-business-primary) 18%,transparent);color:var(--dsw-alias-label-primary);font-size:12px;line-height:18px}
.dshw-strip[data-tone="warn"]{background:color-mix(in srgb,var(--dsw-alias-state-warn-primary) 9%,var(--dsw-alias-bg-layer-1));box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--dsw-alias-state-warn-primary) 24%,transparent);--dshw-text:var(--dsw-alias-state-warn-label)}
.dshw-strip[data-tone="success"]{background:color-mix(in srgb,var(--dsw-alias-state-success-primary) 8%,var(--dsw-alias-bg-layer-1));box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--dsw-alias-state-success-primary) 22%,transparent);--dshw-text:var(--dsw-alias-state-success-primary)}
.dshw-strip[data-tone="error"]{background:color-mix(in srgb,var(--dsw-alias-state-error-primary) 7%,var(--dsw-alias-bg-layer-1));box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--dsw-alias-state-error-primary) 22%,transparent);--dshw-text:var(--dsw-alias-state-error-primary)}
.dshw-cta[data-tone="error"],.dshw-strip[data-tone="error"] .dshw-cta{background:var(--dsw-alias-state-error-primary);color:var(--dsw-alias-label-primary-inverted)}
.dshw-main{display:flex;align-items:center;gap:6px;min-width:0}
.dshw-info{display:flex;align-items:center;gap:8px;flex:1 1 auto;min-width:0;padding:2px 4px 2px 0;border:0;border-radius:999px;background:transparent;color:inherit;font:inherit;text-align:left;cursor:pointer}
.dshw-info:hover .dshw-title{text-decoration:underline;text-decoration-color:var(--dsw-alias-border-l4,var(--dsw-alias-border-l3));text-underline-offset:3px}
.dshw-icon{display:grid;place-items:center;flex:none;width:26px;height:26px;border-radius:8px;color:var(--dshw-text);background:color-mix(in srgb,var(--dshw-text) 14%,transparent)}
.dshw-title{flex:0 1 auto;min-width:0;max-width:220px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--dsw-alias-label-primary);font-size:13px;line-height:20px;font-weight:650}
.dshw-tag{display:inline-flex;align-items:center;flex:none;height:20px;padding:0 7px;border-radius:999px;font-size:11px;line-height:18px;font-weight:600;white-space:nowrap;color:var(--dshw-text,var(--dsw-alias-label-secondary));background:color-mix(in srgb,var(--dshw-text,var(--dsw-alias-label-tertiary)) 12%,transparent)}
.dshw-summary{flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--dsw-alias-label-secondary);font-size:12px;line-height:18px}
.dshw-prog{display:inline-flex;align-items:center;gap:5px;flex:none}
.dshw-track{display:inline-block;width:38px;height:4px;border-radius:2px;overflow:hidden;background:color-mix(in srgb,var(--dsw-alias-label-primary) 10%,transparent);vertical-align:middle}
.dshw-track>i{display:block;height:100%;border-radius:2px;background:var(--dsw-alias-state-success-primary)}
.dshw-frac{color:var(--dsw-alias-label-tertiary);font-size:11px;line-height:16px;font-variant-numeric:tabular-nums;white-space:nowrap}
.dshw-actions{position:relative;display:flex;align-items:center;gap:3px;flex:none;margin-left:auto}
@container (max-width:560px){.dshw-main{flex-wrap:wrap;row-gap:6px}.dshw-info{flex:1 1 100%}.dshw-summary{white-space:normal;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;line-height:17px}.dshw-title{max-width:55vw}}
.dshw-cta{display:inline-flex;align-items:center;justify-content:center;gap:5px;flex:none;height:28px;padding:0 12px;border:0;border-radius:999px;background:var(--dsw-alias-button-primary-fill);color:var(--dsw-alias-label-primary-inverted);font:inherit;font-size:12px;line-height:16px;font-weight:650;white-space:nowrap;cursor:pointer;transition:filter .15s ease,transform .06s ease}
.dshw-cta:hover:not(:disabled){filter:brightness(1.1)}
.dshw-cta:active:not(:disabled){transform:scale(.975)}
.dshw-cta:disabled{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-tertiary);opacity:1;cursor:not-allowed;filter:none;transform:none}
.dshw-cta svg{display:block;flex:none}
.dshw-more{display:grid;place-items:center;flex:none;width:28px;height:28px;padding:0;border:0;border-radius:50%;background:transparent;color:var(--dsw-alias-label-secondary);cursor:pointer;transition:background .15s ease}
.dshw-more:hover,.dshw-more[aria-expanded="true"]{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}
.dshw-add{display:grid;place-items:center;flex:none;width:28px;height:28px;padding:0;border:0;border-radius:50%;background:transparent;color:var(--dsw-alias-label-secondary);cursor:pointer;transition:background .15s ease}
.dshw-add:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}
.dshw-add:active{transform:scale(.94)}
.dshw-menu{position:absolute;right:0;bottom:calc(100% + 8px);z-index:80;min-width:176px;display:flex;flex-direction:column;gap:1px;padding:5px;border-radius:12px;background:var(--dsw-alias-bg-layer-3,var(--dsw-alias-bg-layer-2));box-shadow:var(--dsw-elevation-panel,0 0 0 1px var(--dsw-alias-border-l2))}
.dshw-menu button{display:flex;align-items:center;gap:8px;width:100%;padding:7px 9px;border:0;border-radius:8px;background:transparent;color:var(--dsw-alias-label-primary);font:inherit;font-size:12.5px;line-height:18px;text-align:left;white-space:nowrap;cursor:pointer}
.dshw-menu button:hover{background:var(--dsw-alias-interactive-bg-hover)}
.dshw-menu button.dshw-danger{color:var(--dsw-alias-state-error-primary)}
.dshw-confirm{width:208px;padding:8px 8px 4px}
.dshw-confirm p{margin:0 0 8px;color:var(--dsw-alias-label-secondary);font-size:12px;line-height:18px;white-space:normal}
.dshw-confirm-row{display:flex;justify-content:flex-end;gap:6px}
.dshw-menu .dshw-confirm-row button{width:auto;justify-content:center;padding:5px 10px;border-radius:8px;background:var(--dsw-alias-interactive-bg-hover);white-space:nowrap}
.dshw-menu .dshw-confirm-row button.dshw-danger-solid{background:var(--dsw-alias-state-error-primary);color:#fff}
.dshw-menu .dshw-confirm-row button.dshw-danger-solid:hover{filter:brightness(1.08)}
.dshw-menu .dshw-confirm-row button:disabled{opacity:.6;cursor:default}
.dshw-note{padding:0 8px 3px 42px;font-size:11.5px;line-height:17px;color:var(--dsw-alias-label-secondary);word-break:break-word}
.dshw-note[data-kind="error"]{color:var(--dsw-alias-state-error-primary)}
.dshw-retry{display:inline-flex;align-items:center;height:26px;padding:0 10px;border:1px solid var(--dsw-alias-border-l2);border-radius:999px;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-tertiary);font:inherit;font-size:11.5px;cursor:pointer}
.dshw-retry:hover{color:var(--dsw-alias-label-secondary)}
.dshw-mask{position:fixed;top:var(--dshw-pane-top,0px);left:var(--dshw-pane-left,0px);width:var(--dshw-pane-width,100vw);height:var(--dshw-pane-height,100vh);z-index:1000;display:flex;align-items:center;justify-content:center;padding:24px;background:var(--dsw-alias-bg-mask-1);animation:dshw-fade .12s ease-out}
.dshw-board{box-sizing:border-box;display:flex;flex-direction:column;width:min(820px,100%);max-height:min(86%,760px);overflow:hidden;border-radius:18px;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);box-shadow:var(--dsw-elevation-prominent,var(--dsw-elevation-panel,0 0 0 1px var(--dsw-alias-border-l2)));text-align:left;font-size:12px;line-height:18px;outline:none;animation:dshw-pop .15s ease-out}
.dshw-board-scroll{flex:1 1 auto;min-height:0;overflow-y:auto;padding:0 16px 16px}
.dshw-pillbtn{display:inline-flex;align-items:center;justify-content:center;flex:none;height:28px;padding:0 12px;border-radius:999px;border:1px solid var(--dsw-alias-border-l2);background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:12px;line-height:16px;white-space:nowrap;cursor:pointer;transition:background .15s ease,color .15s ease,border-color .15s ease}
.dshw-pillbtn:hover{background:var(--dsw-alias-interactive-bg-hover);border-color:var(--dsw-alias-border-l3);color:var(--dsw-alias-label-primary)}
.dshw-pillbtn:active{transform:scale(.975)}
.dshw-status{display:flex;align-items:flex-start;gap:6px;margin-top:10px;padding:9px 11px;border-radius:10px;background:color-mix(in srgb,var(--dshw-status-tone,var(--dsw-alias-label-tertiary)) 7%,var(--dsw-alias-bg-layer-1));box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--dshw-status-tone,var(--dsw-alias-label-tertiary)) 18%,transparent)}
.dshw-status[data-tone="brand"]{--dshw-status-tone:var(--dsw-alias-state-business-primary)}
.dshw-status[data-tone="warn"]{--dshw-status-tone:var(--dsw-alias-state-warn-primary)}
.dshw-status[data-tone="success"]{--dshw-status-tone:var(--dsw-alias-state-success-primary)}
.dshw-status[data-tone="error"]{--dshw-status-tone:var(--dsw-alias-state-error-primary)}
.dshw-stale{margin-top:10px;padding:7px 10px;border-radius:9px;background:color-mix(in srgb,var(--dsw-alias-state-error-primary) 8%,var(--dsw-alias-bg-layer-1));box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--dsw-alias-state-error-primary) 22%,transparent);color:var(--dsw-alias-state-error-primary);font-size:11.5px;line-height:17px}
.dshw-dossier-toggle{display:inline-flex;align-items:center;gap:5px;padding:5px 0;border:0;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:12px;line-height:18px;cursor:pointer}
.dshw-dossier-toggle::before{content:"▸";font-size:10px;color:var(--dsw-alias-label-tertiary)}
.dshw-dossier-toggle[aria-expanded="true"]::before{content:"▾"}
.dshw-dossier-toggle:hover{color:var(--dsw-alias-label-primary);text-decoration:underline;text-underline-offset:3px}
@keyframes dshw-fade{from{opacity:0}to{opacity:1}}
@keyframes dshw-pop{from{opacity:0;transform:translateY(6px) scale(.985)}to{opacity:1;transform:none}}
@media (prefers-reduced-motion:reduce){.dshw-mask,.dshw-board{animation:none}.dshw-cta,.dshw-entry,.dshw-more,.dshw-add,.dshw-pillbtn{transition:none}}
.dshw-entry-wrap{position:relative;display:inline-flex;flex:none}
.dshw-entry[aria-expanded="true"]{background:color-mix(in srgb,var(--dsw-alias-state-business-primary) 15%,transparent);box-shadow:0 0 0 3px color-mix(in srgb,var(--dsw-alias-state-business-primary) 13%,transparent)}
.dshw-pop{position:absolute;right:-8px;left:auto;bottom:calc(100% + 16px);z-index:90;width:min(392px,calc(100vw - 40px));padding:15px 16px 14px;border-radius:20px;background:var(--dsw-alias-bg-layer-3,var(--dsw-alias-bg-layer-2));color:var(--dsw-alias-label-primary);text-align:left;font-weight:400;box-shadow:0 0 0 1px var(--dsw-alias-border-l2),0 24px 48px -16px rgba(15,23,42,.30),0 4px 12px rgba(15,23,42,.06);animation:dshw-rise .17s cubic-bezier(.2,.8,.3,1);transform-origin:calc(100% - 30px) calc(100% + 10px)}
.dshw-pop::after{content:"";position:absolute;left:var(--dshw-arrow-x,calc(100% - 36px));bottom:-6px;width:12px;height:12px;border-radius:0 0 3px 0;background:inherit;transform:rotate(45deg);box-shadow:2px 2px 3px -1px rgba(15,23,42,.08)}
.dshw-pop :focus-visible{outline:2px solid var(--dsw-alias-state-business-primary);outline-offset:2px}
.dshw-pop textarea:focus-visible{outline:none}
.dshw-pop-head{display:flex;align-items:center;justify-content:space-between;min-height:26px}
.dshw-pop-eyebrow{display:inline-flex;align-items:center;gap:5px;color:var(--dsw-alias-label-tertiary);font-size:11px;font-weight:650;line-height:16px;letter-spacing:.5px}
.dshw-pop-eyebrow svg{color:var(--dsw-alias-state-business-primary)}
.dshw-pop-x{display:grid;place-items:center;width:26px;height:26px;margin:-3px -5px -3px 0;padding:0;border:0;border-radius:50%;background:transparent;color:var(--dsw-alias-label-tertiary);cursor:pointer}
.dshw-pop-x:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}
.dshw-pop-title{margin:7px 0 0;font-size:19px;line-height:26px;font-weight:650;letter-spacing:.1px;color:var(--dsw-alias-label-primary)}
.dshw-pop-lead{margin:4px 0 0;color:var(--dsw-alias-label-secondary);font-size:12.5px;line-height:20px}
.dshw-field{margin-top:12px;padding:10px 12px 9px;border-radius:14px;background:var(--dsw-alias-interactive-bg-hover);box-shadow:inset 0 0 0 1px transparent;cursor:text;transition:background .15s ease,box-shadow .15s ease}
.dshw-field:focus-within{background:transparent;box-shadow:inset 0 0 0 1.5px color-mix(in srgb,var(--dsw-alias-state-business-primary) 55%,transparent)}
.dshw-field textarea{display:block;box-sizing:border-box;width:100%;height:44px;min-height:44px;max-height:88px;margin:0;padding:0;border:0;outline:0;resize:none;background:transparent;color:var(--dsw-alias-label-primary);font:inherit;font-size:13.5px;line-height:21px;caret-color:var(--dsw-alias-state-business-primary)}
.dshw-field textarea::placeholder{color:var(--dsw-alias-label-tertiary);opacity:1}
.dshw-field-foot{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-top:3px;color:var(--dsw-alias-label-tertiary);font-size:10.5px;line-height:15px}
.dshw-kbd{padding:1px 5px;border-radius:4px;border:1px solid var(--dsw-alias-border-l2);font:inherit}
.dshw-samples{margin-top:11px}
.dshw-samples-label{display:block;margin-bottom:6px;color:var(--dsw-alias-label-tertiary);font-size:11px;line-height:16px}
.dshw-chips{display:flex;flex-wrap:wrap;gap:6px}
.dshw-chip{display:inline-flex;align-items:center;gap:3px;height:26px;padding:0 10px;border-radius:999px;border:1px solid var(--dsw-alias-border-l2);background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:12px;line-height:16px;white-space:nowrap;cursor:pointer;transition:background .15s,color .15s,border-color .15s}
.dshw-chip:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary);border-color:var(--dsw-alias-border-l3)}
.dshw-chip-plus{color:var(--dsw-alias-label-tertiary);font-size:12px;line-height:1}
.dshw-help{margin-top:11px;padding:10px 12px;border-radius:13px;background:var(--dsw-alias-interactive-bg-hover);animation:dshw-fade .16s ease-out}
.dshw-help-title{margin-bottom:6px;color:var(--dsw-alias-label-tertiary);font-size:11px;font-weight:600;line-height:16px;letter-spacing:.3px}
.dshw-help-steps{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:6px}
.dshw-help-steps li{display:flex;align-items:flex-start;gap:8px;color:var(--dsw-alias-label-secondary);font-size:12px;line-height:18px}
.dshw-help-steps i{display:grid;place-items:center;flex:none;width:17px;height:17px;margin-top:.5px;border-radius:50%;font-style:normal;font-size:10px;font-weight:650;color:var(--dsw-alias-state-business-primary);background:color-mix(in srgb,var(--dsw-alias-state-business-primary) 12%,transparent)}
.dshw-help-steps b{margin-right:2px;color:var(--dsw-alias-label-primary);font-weight:600}
.dshw-pop-foot{display:flex;align-items:center;gap:8px;margin-top:14px}
.dshw-link{padding:5px 2px;border:0;border-radius:6px;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:12px;line-height:18px;white-space:nowrap;cursor:pointer}
.dshw-link:hover{color:var(--dsw-alias-label-primary);text-decoration:underline;text-decoration-color:var(--dsw-alias-border-l4,var(--dsw-alias-border-l3));text-underline-offset:3px}
.dshw-cta.lg{height:34px;padding:0 15px;font-size:13px;gap:6px}
.dshw-pop-foot .dshw-cta{margin-left:auto}
.dshw-pop-note{margin:9px 0 0;color:var(--dsw-alias-state-error-primary);font-size:11.5px;line-height:17px;word-break:break-word}
@keyframes dshw-rise{from{opacity:0;transform:translateY(6px) scale(.975)}to{opacity:1;transform:none}}
@media (prefers-reduced-motion:reduce){.dshw-pop{animation:none}}
`

    // ---------- 图标（装饰性，随文字颜色） ----------
    function Star({ size = 14 }) {
      return h('svg', { viewBox: '0 0 16 16', width: size, height: size, fill: 'currentColor', 'aria-hidden': true },
        h('path', { d: 'M8 1.1c.5 3.25 1.95 4.7 5.2 5.2-3.25.5-4.7 1.95-5.2 5.2-.5-3.25-1.95-4.7-5.2-5.2 3.25-.5 4.7-1.95 5.2-5.2Z' }),
        h('path', { d: 'M12.6 10.4c.22 1.3.8 1.9 2.1 2.1-1.3.22-1.88.8-2.1 2.1-.22-1.3-.8-1.88-2.1-2.1 1.3-.2 1.88-.8 2.1-2.1Z', opacity: '.65' }))
    }
    function Icon({ children, size = 12 }) {
      return h('svg', { viewBox: '0 0 16 16', width: size, height: size, fill: 'none', 'aria-hidden': true, style: { display: 'block', flexShrink: 0 } }, children)
    }
    const Play = ({ size = 11 }) => h(Icon, { size }, h('path', { d: 'M5 3.4v9.2a.6.6 0 0 0 .92.5l7.1-4.6a.6.6 0 0 0 0-1l-7.1-4.6A.6.6 0 0 0 5 3.4Z', fill: 'currentColor' }))
    const Arrow = ({ size = 11 }) => h(Icon, { size }, h('path', { d: 'M3 8h10M9 4l4 4-4 4', stroke: 'currentColor', strokeWidth: '1.6', strokeLinecap: 'round', strokeLinejoin: 'round' }))
    const More = () => h(Icon, { size: 16 }, h('circle', { cx: '3.2', cy: '8', r: '1.25', fill: 'currentColor' }), h('circle', { cx: '8', cy: '8', r: '1.25', fill: 'currentColor' }), h('circle', { cx: '12.8', cy: '8', r: '1.25', fill: 'currentColor' }))
    const Plus = ({ size = 14 }) => h(Icon, { size }, h('path', { d: 'M8 3.2v9.6M3.2 8h9.6', stroke: 'currentColor', strokeWidth: '1.6', strokeLinecap: 'round' }))
    const XIcon = ({ size = 13 }) => h(Icon, { size }, h('path', { d: 'm4 4 8 8M12 4l-8 8', stroke: 'currentColor', strokeWidth: '1.5', strokeLinecap: 'round' }))

    // ---------- 会话级数据：同一个会话只开一个轮询，工具行按钮与许愿条共用 ----------
    const EMPTY = { board: undefined, error: '' }
    const snaps = new Map()
    const subs = new Map()
    const watchers = new Map()

    function snapshotOf(id) { return snaps.get(id) || EMPTY }
    function publish(id, next) {
      snaps.set(id, next)
      for (const fn of [...(subs.get(id) || [])]) { try { fn(next) } catch { /* 单个订阅者出错不影响其他 */ } }
    }
    async function refresh(id) {
      try {
        const r = await fetch('api/wish/board?sessionId=' + encodeURIComponent(id), { cache: 'no-store' })
        const j = await r.json()
        if (j && j.ok) publish(id, { board: j.board || null, error: '' })
        else publish(id, { ...snapshotOf(id), error: (j && j.error) || '读取失败' })
      } catch {
        publish(id, { ...snapshotOf(id), error: '读取失败' })
      }
    }
    function subscribe(id, fn) {
      let set = subs.get(id)
      if (!set) { set = new Set(); subs.set(id, set) }
      set.add(fn)
      if (!watchers.has(id)) {
        const load = () => { if (typeof document === 'undefined' || document.visibilityState !== 'hidden') refresh(id) }
        const timer = setInterval(load, 2500)
        const onFocus = () => load()
        window.addEventListener('focus', onFocus)
        watchers.set(id, { timer, onFocus })
        load()
      }
      return () => {
        const s = subs.get(id)
        if (s) { s.delete(fn); if (!s.size) subs.delete(id) }
        const w = watchers.get(id)
        if (w && !subs.has(id)) { clearInterval(w.timer); window.removeEventListener('focus', w.onFocus); watchers.delete(id) }
      }
    }
    function useWishSnapshot(sessionId) {
      const [snap, setSnap] = React.useState(() => snapshotOf(sessionId))
      React.useEffect(() => {
        if (!sessionId) return undefined
        setSnap(snapshotOf(sessionId))
        return subscribe(sessionId, setSnap)
      }, [sessionId])
      return snap
    }

    // ---------- 动作：直连 Host，或把一句话填进宿主的输入框 ----------
    let host = null
    function composerInput(sessionId) {
      if (!host || !sessionId) return undefined
      try {
        const sessions = host.get?.('sessions')
        const actx = sessions?.scope?.(sessionId)
        if (!actx) return undefined
        const conversation = actx.get?.('conversation') || host.get?.('conversation')
        const input = conversation?.input?.for?.(actx)
        return input || undefined
      } catch { return undefined }
    }
    // 只在草稿与附件都为空时填入，避免覆盖用户已经写的内容。
    function putDraft(sessionId, text) {
      const input = composerInput(sessionId)
      if (!input || typeof input.setDraft !== 'function') return { ok: false, error: '现在没法自动填入输入框，请直接输入：' + text }
      let st
      try { st = input.state?.getSnapshot?.() } catch { st = undefined }
      if (!st) return { ok: false, error: '现在没法确认输入框是否为空，请直接输入：' + text }
      if (st.phase && st.phase !== 'plain') return { ok: false, error: '输入框正在发送上一条，稍等一下再点。' }
      const hasText = typeof st.draft === 'string' && st.draft.trim() !== ''
      const hasAttach = Array.isArray(st.attachmentIds) && st.attachmentIds.length > 0
      if (hasText || hasAttach) { try { input.focus?.() } catch { /* 焦点不是必需 */ } return { ok: false, error: '输入框里已有草稿，没有覆盖。可以直接发送：' + text } }
      try { input.setDraft(text); input.focus?.() } catch { return { ok: false, error: '没能填入输入框，请直接输入：' + text } }
      return { ok: true, text }
    }
    async function authorizeFromUi(sessionId) {
      try {
        const r = await fetch('api/wish/authorize', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ sessionId }) })
        const j = await r.json()
        return j || { ok: false, error: '服务返回异常，请重试。' }
      } catch {
        return { ok: false, error: '网络异常，没能开始，请重试。' }
      }
    }
    async function closeWishFromUi(sessionId) {
      try {
        const r = await fetch('api/wish/close', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ sessionId }) })
        const j = await r.json()
        return j || { ok: false, error: '服务返回异常，请重试。' }
      } catch {
        return { ok: false, error: '网络异常，没能清除，请重试。' }
      }
    }
    // 把弹层里写的愿望作为一条用户消息发进当前会话；走宿主自己的会话发送入口，不碰输入框草稿。
    async function sendWish(sessionId, text) {
      if (!host || !sessionId) return { ok: false, error: '现在没法发送，请在下方输入框里写下你的愿望。' }
      let conversation
      try {
        const scoped = host.get?.('sessions')?.scope?.(sessionId)
        conversation = scoped?.get?.('conversation')
      } catch { conversation = undefined }
      if (!conversation || typeof conversation.send !== 'function') return { ok: false, error: '当前环境不支持从弹层直接发送，请在下方输入框里写下你的愿望。' }
      try {
        // 前端许愿框的显式触发标记：后端只认这个前缀或用户自己输入的触发词。
        await conversation.send('使用dsh-wish：' + text)
      } catch (e) {
        return { ok: false, error: '没发出去：' + ((e && e.message) || String(e)) + '。愿望还在框里，可以再试一次。' }
      }
      return { ok: true }
    }

    // ---------- 视图模型：把愿望单状态变成一句现状 + 一个主操作 ----------
    const okText = (t) => '“' + t + '”'
    function viewOf(b) {
      const done = b.progress.done, total = b.progress.total
      const stalled = b.tickets.filter(t => t.stalled)
      if (stalled.length) {
        const names = stalled.map(t => t.title).join('、')
        return {
          tone: 'error', phase: '先核对前提', summary: stalled.length === 1 ? stalled[0].title + ' 连续失败' : stalled.length + ' 片连续失败',
          title: '有切片连续失败，先停下核对共同前提', detail: names + ' 连续失败两次以上。先看看板里的证据，或在对话里请 DSH 查原因，不要继续叠补丁。',
          primary: { label: '先核对前提', kind: 'draft', text: '先停下核对失败的前提，再决定怎么继续。' },
        }
      }
      if (b.phase === 'clarify' || b.phase === 'draft') {
        const open = b.cases.filter(c => c.status === 'open').length
        if (open > 0) return {
          tone: 'brand', phase: '澄清中', summary: '还有 ' + open + ' 个场景没定',
          title: '还有 ' + open + ' 个场景没定', detail: '回答对话里的场景选择题就行。选答案只定需求，说“开始做”才动工。',
          primary: { label: '继续回答', kind: 'draft', text: '继续问下一个场景吧。' },
        }
        return {
          tone: 'brand', phase: '澄清中', summary: '场景都定了，可以定稿',
          title: '场景都定了，可以生成愿望单', detail: '生成愿望单给你确认。确认后明确说“开始做”才动工。',
          primary: { label: '生成愿望单', kind: 'draft', text: '场景都定了，生成愿望单给我确认。' },
        }
      }
      if (b.phase === 'ready') return {
        tone: 'warn', phase: '等你开始做', summary: '愿望单已定稿',
        title: '愿望单已定稿，等你点头', detail: '需求已经写清楚。只有你明确说“开始做”，DSH 才会动代码。',
        primary: { label: '开始做', kind: 'authorize' },
      }
      if (b.phase === 'build') {
        if (!total) return {
          tone: 'brand', phase: '实现中', summary: '已授权，等切片',
          title: '已获授权开工', detail: '把愿望单切成可独立验收的纵向切片，就能逐片推进。',
          primary: { label: '继续', kind: 'draft', text: '继续把愿望单落成纵向切片并开始实现。' },
        }
        const readyTickets = b.tickets.filter(t => t.ready)
        if (readyTickets.length) {
          const next = readyTickets[0]
          const waiting = b.tickets.filter(t => t.status !== 'done' && !t.ready).length
          return {
            tone: 'brand', phase: '实现中', summary: '下一片：' + next.title,
            title: '已通过 ' + done + '/' + total + ' 片', detail: '下一片：' + next.title + '。一次只做一片，先写会失败的检查，再最小实现。' + (waiting ? '另有 ' + waiting + ' 片在等前置。' : ''),
            primary: { label: '继续做下一片', kind: 'draft', text: '继续做下一片。' },
          }
        }
        return {
          tone: 'brand', phase: '实现中', summary: '当前没有可开工的切片',
          title: '当前没有可开工的切片', detail: '其余切片在等前置通过。看看板确认依赖，或在对话里请 DSH 核对切片。',
          primary: { label: '查看看板', kind: 'board' },
        }
      }
      if (b.phase === 'accepted') return {
        tone: 'success', phase: '已验收', summary: '你已验收，可以交付',
        title: '你已验收，可以交付', detail: '交付时给出愿望单与证据路径、评审结论、验收时确认的暂按建议项和没验证到的部分，再做一句复盘。',
        primary: { label: '收尾交付', kind: 'draft', text: '按最终评审结论收尾并交付，给出证据路径和复盘。' },
      }
      if (b.reviewIssues) return {
        tone: 'error', phase: '评审待修', summary: '评审发现 ' + b.reviewIssues + ' 个问题',
        title: '最终评审还有问题要修', detail: '修完重跑整套检查并记一条新证据（会清空旧评审），再逐轴重评。',
        primary: { label: '去修复', kind: 'draft', text: '先修掉最终评审发现的问题，重跑检查后再重新评审。' },
      }
      if (b.reviewMissing) return {
        tone: 'warn', phase: '最终评审', summary: '评审还差 ' + b.reviewMissing + ' 项',
        title: '切片全部通过，最终评审还差 ' + b.reviewMissing + ' 项', detail: '按规格、规范、影响范围逐轴记录真实结论。',
        primary: { label: '去评审', kind: 'draft', text: '继续完成最终评审，逐轴给出结论。' },
      }
      return {
        tone: 'warn', phase: '等你验收', summary: '三轴评审通过，等你验收',
        title: '三轴评审通过，等你验收', detail: '看过证据和评审结论，觉得是你要的结果，就说一声“验收通过”；不满意可以指出要改的地方。',
        primary: { label: '验收通过', kind: 'draft', text: '验收通过，可以交付了。' },
      }
    }

    // ---------- 看板里的各个区块（沿用只读数据） ----------
    const fmt = (at) => {
      const d = new Date(at)
      if (!at || Number.isNaN(d.getTime())) return ''
      const p = (n) => String(n).padStart(2, '0')
      return `${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`
    }
    function Pill({ tone = 'muted', children }) {
      return h('span', {
        style: {
          display: 'inline-flex', alignItems: 'center', flexShrink: 0, height: 18, padding: '0 6px', borderRadius: 9,
          border: '1px solid var(--dsw-alias-border-l2)', background: RAISED, color: TONE[tone] || TONE.muted,
          fontSize: 11, lineHeight: '16px', whiteSpace: 'nowrap',
        },
      }, children)
    }
    function Section({ title, extra, children }) {
      return h('section', { style: { marginTop: 12 } },
        h('div', { style: { display: 'flex', alignItems: 'center', gap: 6, marginBottom: 2 } },
          h('h4', { style: { margin: 0, fontSize: 12, fontWeight: 600, color: TX.secondary } }, title),
          extra != null ? h('span', { style: { color: TX.tertiary, fontSize: 11 } }, extra) : null),
        h('div', { style: { borderBottom: LINE } }, children))
    }
    function Stages({ stages }) {
      return h('ol', { style: { display: 'flex', listStyle: 'none', margin: '12px 0 0', padding: 0, gap: 4 } },
        stages.map((s, i) => h('li', {
          key: s.key, 'aria-current': s.state === 'active' ? 'step' : undefined,
          style: { flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', gap: 4 },
        },
        h('span', {
          'aria-hidden': true,
          style: {
            boxSizing: 'border-box', width: 18, height: 18, flexShrink: 0, borderRadius: 9, display: 'inline-flex',
            alignItems: 'center', justifyContent: 'center', fontSize: 10, fontWeight: 600,
            color: s.state === 'done' ? TONE.success : s.state === 'active' ? TONE.brand : TX.tertiary,
            // 完成态用浅绿底配深绿勾：直接拿 success-secondary 当底色时与勾同色，勾会看不见。
            background: s.state === 'done' ? 'color-mix(in srgb, var(--dsw-alias-state-success-primary) 16%, transparent)' : SURFACE,
            border: s.state === 'active' ? `1.5px solid ${TONE.brand}` : s.state === 'done' ? '1px solid transparent' : '1px solid var(--dsw-alias-border-l2)',
          },
        }, s.state === 'done' ? '✓' : String(i + 1)),
        h('span', {
          style: {
            fontSize: 11, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
            color: s.state === 'active' ? TX.primary : s.state === 'done' ? TX.secondary : TX.tertiary,
            fontWeight: s.state === 'active' ? 600 : 400,
          },
        }, s.label)))
      )
    }
    function Cases({ cases }) {
      return h(Section, { title: '场景决定', extra: `${cases.length} 个` },
        cases.map(c => h('div', { key: c.id, style: ITEM },
          h('div', { style: { display: 'flex', alignItems: 'flex-start', gap: 6 } },
            h(Pill, { tone: c.status === 'decided' ? 'success' : c.status === 'assumed' ? 'warn' : 'muted' },
              c.status === 'decided' ? '已定' : c.status === 'assumed' ? '假设' : '待定'),
            h('span', { style: { flex: 1, minWidth: 0, color: TX.primary } }, c.question)),
          c.rule ? h('div', { style: { marginTop: 3, marginLeft: 2, color: TX.secondary } },
            (c.label && c.label !== '（自己写的）' ? c.label + '：' : '') + c.rule) : null)))
    }
    function Tickets({ b }) {
      if (!b.tickets.length) {
        return h(Section, { title: '纵向切片' },
          h('div', { style: { padding: '6px 0', color: TX.tertiary } },
            b.started ? '还没有切片。' : '还没开始实现；澄清和定稿之后再登记切片。'))
      }
      return h(Section, { title: '纵向切片', extra: `${b.progress.done}/${b.progress.total} 已通过` },
        b.tickets.map(t => {
          const tone = t.status === 'done' ? 'success' : t.stalled ? 'error' : t.ready ? 'brand' : 'muted'
          const label = t.status === 'done' ? '已通过' : t.stalled ? '停手核对' : t.ready ? '可开工' : '等前置'
          return h('div', { key: t.id, style: ITEM },
            h('div', { style: { display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' } },
              h(Pill, { tone }, label),
              h('span', { style: { color: TX.tertiary, fontSize: 11 } }, t.kindLabel),
              h('span', { style: { color: TX.primary, fontWeight: 500 } }, t.title)),
            h('div', { style: { marginTop: 2, color: TX.tertiary, fontSize: 11, ...WRAP } }, '验收：' + t.check),
            t.interfaces && (t.interfaces.produces?.length || t.interfaces.consumes?.length) ? h('div', { 'data-wish-interfaces': '1', style: { marginTop: 2, color: TX.tertiary, fontSize: 11, ...WRAP } },
              [t.interfaces.produces?.length ? '产出：' + t.interfaces.produces.join('；') : '', t.interfaces.consumes?.length ? '消费：' + t.interfaces.consumes.join('；') : ''].filter(Boolean).join(' · ')) : null,
            t.stalled ? h('div', { style: { marginTop: 2, color: TONE.error } }, `连续失败 ${t.failures} 次：先停下核对共同前提，别继续叠补丁。`) : null,
            t.waiting.length ? h('div', { style: { marginTop: 2, color: TX.secondary, fontSize: 11 } }, '等前置通过：' + t.waiting.join('、')) : null,
            t.status !== 'done' && t.evidence ? h('div', {
              style: { marginTop: 4, padding: '4px 8px', borderRadius: 6, background: RAISED, color: TX.secondary, fontSize: 11, ...WRAP },
            }, h('span', { style: { color: t.evidence.pass ? TONE.success : TONE.error, fontWeight: 600 } }, t.evidence.pass ? '最近通过 ' : '最近失败 '), fmt(t.evidence.at) + ' · ' + t.evidence.observed) : null)
        }))
    }
    function Evidence({ list }) {
      const PREVIEW = 3
      const [all, setAll] = React.useState(false)
      const shown = all ? list : list.slice(-PREVIEW)
      const passed = list.filter(e => e.pass).length
      return h(Section, { title: '证据记录', extra: list.length ? `${list.length} 条 · 通过 ${passed} · 失败 ${list.length - passed}` : '0 条' },
        list.length === 0
          ? h('div', { style: { padding: '6px 0', color: TX.tertiary } }, '还没有实跑证据。')
          : shown.map((e, i) => h('div', { key: i, 'data-wish-evidence': '1', style: { ...ITEM, display: 'flex', gap: 6 } },
            h('span', { style: { flexShrink: 0, fontWeight: 600, color: e.pass ? TONE.success : TONE.error } }, e.pass ? '通过' : '失败'),
            h('div', { style: { flex: 1, minWidth: 0 } },
              h('div', { style: { color: TX.tertiary, fontSize: 11, ...WRAP } }, [e.ticketId || '整体', fmt(e.at), e.check].filter(Boolean).join(' · ')),
              h('div', { style: { color: TX.secondary, ...WRAP } }, e.observed)))),
        list.length > PREVIEW ? h('div', { style: { padding: '4px 0 2px' } },
          h('button', {
            type: 'button', className: 'dshw-link', 'data-wish-evidence-toggle': '1', 'aria-expanded': all,
            onClick: () => setAll(!all),
          }, all ? `收起，只看最近 ${PREVIEW} 条` : `展开全部 ${list.length} 条`)) : null)
    }
    function Notes({ notes }) {
      return h(Section, { title: '决策留痕', extra: `${notes.length} 条` },
        notes.map((n, i) => h('div', { key: i, style: ITEM },
          h('div', { style: { color: TX.primary, fontWeight: 500, ...WRAP } }, n.decision),
          h('div', { style: { color: TX.secondary, ...WRAP } }, n.why),
          h('div', { style: { marginTop: 2, color: TX.tertiary, fontSize: 11, ...WRAP } },
            [n.ticketId, fmt(n.at), n.evidence ? '证据：' + n.evidence : '', n.result ? '结果：' + n.result : ''].filter(Boolean).join(' · ')))))
    }
    function Reviews({ list }) {
      return h(Section, { title: '最终评审', extra: `${list.filter(r => r.verdict === 'pass').length}/${list.length} 通过` },
        list.map(r => h('div', { key: r.axis, style: ITEM },
          h('div', { style: { display: 'flex', alignItems: 'center', gap: 6 } },
            h(Pill, { tone: r.verdict === 'pass' ? 'success' : r.verdict === 'issues' ? 'error' : 'muted' }, r.verdict === 'pass' ? '通过' : r.verdict === 'issues' ? '有问题' : '待评审'),
            h('span', { style: { color: TX.primary, fontWeight: 500 } }, r.label),
            r.extra ? h('span', { style: { color: TX.tertiary, fontSize: 11 } }, '专项') : null,
            h('span', { style: { marginLeft: 'auto', color: TX.tertiary, fontSize: 11 } }, r.at ? fmt(r.at) : '')),
          r.summary ? h('div', { style: { marginTop: 2, color: TX.secondary, ...WRAP } }, r.summary) : null)))
    }
    function Lessons({ list }) {
      return h(Section, { title: '项目教训', extra: `${list.length} 条` },
        list.map((l, i) => h('div', { key: i, style: ITEM },
          h('div', { style: { color: TX.primary, ...WRAP } }, l.mistake),
          h('div', { style: { color: TONE.success, ...WRAP } }, '→ ' + l.fix),
          l.evidence ? h('div', { style: { color: TX.tertiary, fontSize: 11, ...WRAP } }, '证据：' + l.evidence) : null)))
    }

    // 愿望底稿：把后端已经记下、但看板默认不展开的信息（前提、野心、验尸、复用、设计规范）摊给用户看。
    function Dossier({ b }) {
      const [open, setOpen] = React.useState(false)
      const premises = b.premises || []
      const risks = b.premortem?.risks || []
      const reuse = b.reuse || []
      const design = b.design
      const ambition = b.ambition
      const facts = [
        premises.length ? '前提 ' + premises.length + ' 条' : '',
        risks.length ? '风险 ' + risks.length + ' 条' : '',
        reuse.length ? '复用调研 ' + reuse.length + ' 条' : '',
        design ? '设计规范' : '',
        ambition ? '野心 ' + ambition.multiplier : '',
      ].filter(Boolean)
      if (!facts.length) return null
      const label = (t) => h('div', { style: { marginBottom: 2, color: TX.tertiary, fontSize: 11, fontWeight: 600 } }, t)
      return h(Section, { title: '愿望底稿', extra: facts.join(' · ') },
        h('button', {
          type: 'button', className: 'dshw-dossier-toggle', 'aria-expanded': open, 'data-wish-dossier-toggle': '1',
          onClick: () => setOpen(!open),
        }, open ? '收起' : '展开看 DSH 先想清楚的事'),
        open ? h('div', null,
          ambition ? h('div', { style: { ...ITEM, paddingTop: 8 } },
            h('div', { style: { display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' } },
              h(Pill, { tone: 'brand' }, ambition.multiplier),
              h('span', { style: { fontWeight: 600 } }, ambition.label || ambition.multiplier)),
            h('div', { style: { marginTop: 3, color: TX.secondary, ...WRAP } }, '更大的版本：' + ambition.bigger),
            h('div', { style: { color: TX.secondary, ...WRAP } }, '第一个瓶颈：' + ambition.bottleneck)) : null,
          premises.length ? h('div', { style: { ...ITEM } },
            label('前提与假设（不是用户的要求；哪条不成立要先说明）'),
            premises.map((p, i) => h('div', { key: i, style: { display: 'flex', gap: 6, marginTop: 2 } },
              h('span', { 'aria-hidden': true, style: { color: TONE.warn, flexShrink: 0 } }, '•'),
              h('span', { style: { flex: 1, minWidth: 0, color: TX.primary, ...WRAP } }, p)))) : null,
          risks.length ? h('div', { style: { ...ITEM } },
            label('事前验尸：如果 90 天后失败了，最可能的原因'),
            risks.map(r => h('div', { key: r.kind, style: { marginTop: 6 } },
              h('div', { style: { display: 'flex', alignItems: 'flex-start', gap: 6 } },
                h(Pill, { tone: 'warn' }, r.kindLabel),
                h('span', { style: { flex: 1, minWidth: 0, color: TX.primary, fontWeight: 500, ...WRAP } }, r.what)),
              h('div', { style: { marginTop: 2, color: TX.secondary, fontSize: 11, ...WRAP } }, '为什么：' + r.why),
              h('div', { style: { color: TONE.error, fontSize: 11, ...WRAP } }, '第一个预警信号：' + r.signal)))) : null,
          reuse.length ? h('div', { style: { ...ITEM } },
            label('复用调研：先看有没有现成的'),
            reuse.map((r, i) => h('div', { key: i, style: { marginTop: 6 } },
              h('div', { style: { display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' } },
                h(Pill, { tone: r.decision === 'build' ? 'muted' : 'success' }, r.decisionLabel),
                h('span', { style: { color: TX.primary, fontWeight: 500, ...WRAP } }, r.need)),
              h('div', { style: { marginTop: 2, color: TX.secondary, ...WRAP } }, r.why),
              r.found?.length ? h('div', { style: { marginTop: 2, color: TX.secondary, fontSize: 11, ...WRAP } }, '找到：' + r.found.map(f => f.name + '（' + f.fitLabel + '）').join('、')) : null,
              h('div', { style: { marginTop: 2, color: TX.tertiary, fontSize: 11, ...WRAP } }, '搜了：' + r.searched)))) : null,
          design ? h('div', { style: { ...ITEM } }, label('设计规范'),
            h('div', { style: { color: TX.primary, ...WRAP } }, '方向：' + design.direction),
            h('div', { style: { marginTop: 2, color: TX.secondary, ...WRAP } }, '签名元素：' + design.signature),
            design.tokens?.length ? h('div', { style: { marginTop: 2, color: TX.tertiary, fontSize: 11, ...WRAP } }, '令牌：' + design.tokens.join('；')) : null,
            design.avoid?.length ? h('div', { style: { marginTop: 2, color: TX.tertiary, fontSize: 11, ...WRAP } }, '避开：' + design.avoid.join('；')) : null) : null
        ) : null)
    }

    // 范围与验收：把用户故事、测试接缝和明确不做的事摊给用户看，默认收起，旧习惯不变。
    function Scope({ b }) {
      const [open, setOpen] = React.useState(false)
      const stories = b.stories || []
      const testing = b.testing || []
      const nonGoals = b.nonGoals || []
      const reviewFocus = b.reviewFocus || []
      const acceptance = b.acceptanceCriteria || []
      const states = b.states || []
      const facts = [
        acceptance.length ? '验收条目 ' + acceptance.length + ' 条' : '',
        stories.length ? '用户故事 ' + stories.length + ' 条' : '',
        testing.length ? '测试接缝 ' + testing.length + ' 条' : '',
        nonGoals.length ? '非目标 ' + nonGoals.length + ' 条' : '',
        reviewFocus.length ? '评审重点 ' + reviewFocus.length + ' 条' : '',
      ].filter(Boolean)
      if (!facts.length) return null
      const label = (t) => h('div', { style: { marginBottom: 2, color: TX.tertiary, fontSize: 11, fontWeight: 600 } }, t)
      const lines = (items, color) => items.map((s, i) => h('div', { key: i, style: { display: 'flex', gap: 6, marginTop: 2 } },
        h('span', { 'aria-hidden': true, style: { color, flexShrink: 0 } }, '•'),
        h('span', { style: { flex: 1, minWidth: 0, color: TX.primary, ...WRAP } }, s)))
      return h(Section, { title: '范围与验收', extra: facts.join(' · ') },
        h('button', {
          type: 'button', className: 'dshw-dossier-toggle', 'aria-expanded': open, 'data-wish-scope-toggle': '1',
          onClick: () => setOpen(!open),
        }, open ? '收起' : '展开看这次要做什么、怎么算做对了'),
        open ? h('div', null,
          acceptance.length ? h('div', { style: { ...ITEM } }, label('验收条目（每条只有一种读法）'),
            acceptance.map((a, i) => h('div', { key: i, 'data-wish-ac': '1', style: { marginTop: 4 } },
              h('div', { style: { color: TX.primary, ...WRAP } }, 'AC-' + String(i + 1).padStart(2, '0') + ' ' + (a.criterion || '')),
              a.counterexample ? h('div', { style: { marginTop: 1, color: TONE.warn, fontSize: 11, ...WRAP } }, '反例：' + a.counterexample) : null)),
            states.length ? h('div', { style: { marginTop: 4, color: TX.tertiary, fontSize: 11, ...WRAP } }, '状态枚举：' + states.join('、')) : null) : null,
          stories.length ? h('div', { style: { ...ITEM } }, label('用户故事'), lines(stories, TONE.brand)) : null,
          testing.length ? h('div', { style: { ...ITEM } }, label('测试接缝（在哪一层、通过什么接口观察、什么结果算对）'), lines(testing, TONE.success)) : null,
          nonGoals.length ? h('div', { style: { ...ITEM } }, label('这次明确不做'), lines(nonGoals, TONE.muted)) : null,
          reviewFocus.length ? h('div', { style: { ...ITEM } }, label('评审重点（规格暗示但测试还没覆盖的输入或失败模式）'), lines(reviewFocus, TONE.warn)) : null) : null)
    }

    // 完整看板：以弹层显示在当前窗口上，内容与只读数据一致。
    function Board({ b, onRefresh, onClose, onPrimary, primary, busy, stale }) {
      const v = viewOf(b)
      const showTickets = b.started || b.tickets.length > 0
      const showReviews = b.phase === 'verify' || b.phase === 'accepted' || b.reviews.some(r => r.verdict !== 'pending')
      const meta = [b.createdAt ? '创建 ' + fmt(b.createdAt) : '', b.authorizedAt ? '授权 ' + fmt(b.authorizedAt) : '', b.acceptedAt ? '验收 ' + fmt(b.acceptedAt) : ''].filter(Boolean).join(' · ')
      const dialogRef = React.useRef(null)
      // 打开时把焦点移进看板并在内部循环 Tab；关闭后还给打开它的那个按钮。
      React.useEffect(() => {
        const el = dialogRef.current
        if (!el || typeof el.focus !== 'function' || typeof document === 'undefined') return undefined
        const prev = document.activeElement
        const focusTo = (node) => { try { node.focus({ preventScroll: true }) } catch { try { node.focus() } catch { /* 焦点不是必需 */ } } }
        focusTo(el)
        const onKey = (e) => {
          if (e.key !== 'Tab') return
          let nodes = []
          try { nodes = Array.from(el.querySelectorAll('button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])')) } catch { nodes = [] }
          if (!nodes.length) { e.preventDefault(); return }
          const first = nodes[0], last = nodes[nodes.length - 1]
          if (e.shiftKey) { if (document.activeElement === first || document.activeElement === el) { e.preventDefault(); focusTo(last) } }
          else if (document.activeElement === last) { e.preventDefault(); focusTo(first) }
        }
        document.addEventListener('keydown', onKey)
        return () => {
          document.removeEventListener('keydown', onKey)
          if (prev && prev !== el && typeof prev.focus === 'function') focusTo(prev)
        }
      }, [])
      return h('div', { className: 'dshw-board', role: 'dialog', 'aria-modal': 'true', 'aria-label': '许愿看板', 'data-wish-board': '1', ref: dialogRef, tabIndex: -1 },
        h('div', { style: { display: 'flex', alignItems: 'flex-start', gap: 6, padding: '16px 16px 8px' } },
          h('div', { style: { flex: 1, minWidth: 0 } },
            h('div', { style: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6 } },
              h('strong', { style: { fontSize: 16, lineHeight: '22px', fontWeight: 650 } }, b.title),
              h(Pill, { tone: v.tone === 'brand' ? 'brand' : v.tone }, b.modeLabel),
              h(Pill, { tone: v.tone === 'brand' ? 'brand' : v.tone }, v.phase)),
            h('div', { style: { marginTop: 4, color: TX.secondary, ...WRAP } }, b.goal),
            meta ? h('div', { 'data-wish-meta': '1', style: { marginTop: 4, color: TX.tertiary, fontSize: 11, lineHeight: '16px', fontVariantNumeric: 'tabular-nums' } }, meta) : null),
          onPrimary && primary ? h('button', {
            type: 'button', className: 'dshw-cta', 'data-wish-board-primary': primary.kind, 'data-tone': v.tone,
            disabled: Boolean(busy) || undefined, 'aria-busy': busy || undefined, onClick: onPrimary,
          }, primary.kind === 'authorize' ? h(Play, { size: 11 }) : h(Arrow, { size: 11 }), busy ? '正在开工…' : primary.label) : null,
          h('button', { type: 'button', className: 'dshw-pillbtn', onClick: onRefresh, 'aria-label': '重新读取愿望单' }, '刷新'),
          h('button', { type: 'button', className: 'dshw-pillbtn', onClick: onClose, 'aria-label': '关闭许愿看板' }, '关闭')),
        h('div', { className: 'dshw-board-scroll' },
          b.wish && b.wish !== b.goal ? h('div', {
            style: { borderLeft: '2px solid var(--dsw-alias-border-l3)', padding: '2px 0 2px 10px', color: TX.secondary, maxHeight: 96, overflowY: 'auto', ...WRAP },
          }, '“' + b.wish + '”') : null,
          stale ? h('div', { className: 'dshw-stale', role: 'status', 'data-wish-stale': '1' }, '读取失败，正在显示上次结果') : null,
          h('div', { className: 'dshw-status', 'data-tone': v.tone },
            h('span', { 'aria-hidden': true, style: { width: 6, height: 6, marginTop: 6, borderRadius: 3, flexShrink: 0, background: TONE[v.tone] || TONE.muted } }),
            h('div', { style: { flex: 1, minWidth: 0 } },
              h('div', { style: { color: TX.primary, fontWeight: 600, ...WRAP } }, v.title),
              h('div', { style: { marginTop: 2, color: TX.secondary, ...WRAP } }, v.detail))),
          h(Dossier, { b }),
          h(Scope, { b }),
          b.stages.length ? h(Stages, { stages: b.stages }) : null,
          b.progress.total > 0 ? h('div', { style: { display: 'flex', alignItems: 'center', gap: 8, marginTop: 10 } },
            h('div', {
              role: 'progressbar', 'aria-label': '切片进度', 'aria-valuemin': 0, 'aria-valuemax': b.progress.total, 'aria-valuenow': b.progress.done,
              style: { flex: 1, height: 4, borderRadius: 2, background: RAISED, overflow: 'hidden' },
            }, h('div', { style: { width: `${Math.round(100 * b.progress.done / b.progress.total)}%`, height: '100%', borderRadius: 2, background: TONE.success } })),
            h('span', { style: { color: TX.secondary, fontSize: 11, fontVariantNumeric: 'tabular-nums' } }, `${b.progress.done}/${b.progress.total} 片通过`)) : null,
          b.cases.length ? h(Cases, { cases: b.cases }) : null,
          showTickets ? h(Tickets, { b }) : null,
          b.started ? h(Evidence, { list: b.evidence }) : null,
          b.notes.length ? h(Notes, { notes: b.notes }) : null,
          showReviews ? h(Reviews, { list: b.reviews }) : null,
          b.lessons.length ? h(Lessons, { list: b.lessons }) : null))
    }

    // 当前会话窗格：从本插件许愿条往上找 DSH 真实的 [data-conversation-content]（量不到就返回 null，退回全窗口）。
    function paneRect(doc, win) {
      try {
        if (!doc || typeof doc.querySelector !== 'function') return null
        const anchor = doc.querySelector('[data-wish-strip]')
        const pane = anchor && typeof anchor.closest === 'function' ? anchor.closest('[data-conversation-content]') : null
        const node = pane || doc.querySelector('[data-conversation-content]')
        if (!node || typeof node.getBoundingClientRect !== 'function') return null
        const r = node.getBoundingClientRect()
        if (!r || r.width < 240 || r.height < 240) return null
        const vw = (win && win.innerWidth) || 0, vh = (win && win.innerHeight) || 0
        if (vw && vh && (r.right <= 0 || r.bottom <= 0 || r.left >= vw || r.top >= vh)) return null
        const top = Math.max(0, Math.round(r.top)), left = Math.max(0, Math.round(r.left))
        return { top, left, width: Math.round(vw ? Math.min(r.width, vw - left) : r.width), height: Math.round(vh ? Math.min(r.height, vh - top) : r.height) }
      } catch { /* 量不到就用全窗口 */ }
      return null
    }
    WishStrip.__paneRect = paneRect // 供自检从已注册的许愿条组件直接验证
    function Sheet({ b, onRefresh, onClose, onPrimary, primary, busy, stale }) {
      const [pane, setPane] = React.useState(null)
      React.useEffect(() => {
        const measure = () => setPane(paneRect(typeof document !== 'undefined' ? document : null, typeof window !== 'undefined' ? window : null))
        measure()
        if (typeof window === 'undefined' || typeof window.addEventListener !== 'function') return undefined
        window.addEventListener('resize', measure)
        return () => window.removeEventListener('resize', measure)
      }, [])
      const paneStyle = pane ? { '--dshw-pane-top': pane.top + 'px', '--dshw-pane-left': pane.left + 'px', '--dshw-pane-width': pane.width + 'px', '--dshw-pane-height': pane.height + 'px' } : undefined
      const el = h('div', {
        className: 'dshw-mask', style: paneStyle, 'data-wish-pane': pane ? '1' : '0',
        onMouseDown: (e) => { if (e.target === e.currentTarget) onClose() },
      }, h(Board, { b, onRefresh, onClose, onPrimary, primary, busy, stale }))
      if (ReactDOM && typeof ReactDOM.createPortal === 'function' && typeof document !== 'undefined' && document.body) return ReactDOM.createPortal(el, document.body)
      return el
    }
    Sheet.__paneRect = paneRect // 供自检直接验证窗格选择与回退

    // 弹层贴着胶囊展开：默认右对齐（胶囊在工具栏偏右）；两侧都放不下时夹在视口内，箭头始终指向胶囊中线。
    const POP_WIDTH = 392
    function placePopover(wrap, popWidth, vw) {
      const width = Math.min(popWidth || POP_WIDTH, vw - 40)
      const margin = 12
      const rightAligned = wrap.right + 8 - width
      const leftAligned = wrap.left - 8
      let left
      if (rightAligned >= margin) left = rightAligned
      else if (leftAligned + width <= vw - margin) left = leftAligned
      else left = Math.min(Math.max(rightAligned, margin), Math.max(margin, vw - margin - width))
      left = Math.min(Math.max(left, margin), Math.max(margin, vw - margin - width))
      const center = (wrap.left + wrap.right) / 2
      const arrow = Math.min(Math.max(center - left - 6, 14), Math.max(14, width - 28))
      return { left: Math.round(left - wrap.left), arrow: Math.round(arrow) }
    }

    // ---------- 还没有愿望时：工具行里的「许个愿」，点开就地写愿望 ----------
    const SAMPLES = ['做个记账小工具', '登录一直转圈，帮我查查', '把旧接口都换成新的']
    const WISH_MAX = 200
    const HELP_STEPS = [
      ['说一句愿望', '像聊天一样，说你想做成什么、给谁用。'],
      ['回答场景题', '每次一个小选择，只定你要的结果。'],
      ['你说“开始做”才动工', '先写成愿望单；你点头后，才写代码、逐片验证。'],
    ]
    function WishEntry(props) {
      const sessionId = props.sessionId || ''
      const snap = useWishSnapshot(sessionId)
      const [open, setOpen] = React.useState(false)
      const [text, setText] = React.useState('')
      const [help, setHelp] = React.useState(false)
      const [busy, setBusy] = React.useState(false)
      const [error, setError] = React.useState('')
      const [focusSeq, setFocusSeq] = React.useState(0)
      const [pos, setPos] = React.useState(null)
      const taRef = React.useRef(null)
      const wrapRef = React.useRef(null)
      const popRef = React.useRef(null)
      const triggerRef = React.useRef(null)

      // 关弹层：用键盘或 × 关时把焦点还给「许个愿」胶囊；点外面关时不抢用户刚点的地方。
      const closePop = (refocus) => {
        setOpen(false); setError('')
        if (!refocus) return
        const el = triggerRef.current
        if (el && typeof el.focus === 'function') { try { el.focus() } catch { /* 焦点不是必需 */ } }
      }

      // 用真实位置算弹层的左偏移与箭头位置；量不到（例如自检里没有布局）就沿用 CSS 默认的右对齐。
      const measure = () => {
        const el = wrapRef.current
        if (!el || typeof el.getBoundingClientRect !== 'function') return
        if (typeof window === 'undefined' || !window.innerWidth) return
        const r = el.getBoundingClientRect()
        if (!r || !r.width) return
        const pop = popRef.current
        const w = pop && pop.offsetWidth ? pop.offsetWidth : 0
        setPos(placePopover(r, w, window.innerWidth))
      }

      React.useEffect(() => {
        if (!open) return undefined
        const onKey = (e) => { if (e.key === 'Escape') closePop(true) }
        const onDown = (e) => {
          const t = e.target
          if (t && typeof t.closest === 'function' && (t.closest('[data-wish-pop]') || t.closest('[data-wish-entry]'))) return
          closePop(false)
        }
        document.addEventListener('keydown', onKey)
        document.addEventListener('mousedown', onDown)
        return () => { document.removeEventListener('keydown', onKey); document.removeEventListener('mousedown', onDown) }
      }, [open])

      // 打开时以及点示例句后，把光标放进输入框末尾。
      React.useEffect(() => {
        if (!open) return
        const el = taRef.current
        if (el && typeof el.focus === 'function') {
          try { el.focus(); if (typeof el.setSelectionRange === 'function' && el.value) el.setSelectionRange(el.value.length, el.value.length) } catch { /* 焦点不是必需 */ }
        }
      }, [open, focusSeq])

      React.useEffect(() => {
        if (!open) return undefined
        measure()
        if (typeof window.addEventListener !== 'function') return undefined
        window.addEventListener('resize', measure)
        return () => window.removeEventListener('resize', measure)
      }, [open])

      if (!sessionId || snap.board !== null) return null

      const shut = () => closePop(true)
      const submit = async () => {
        const wish = text.trim()
        if (!wish || busy) return
        setBusy(true); setError('')
        const res = await sendWish(sessionId, wish)
        setBusy(false)
        if (res.ok) { setOpen(false); setText(''); setHelp(false) } else setError(res.error)
      }
      return h(React.Fragment, null,
        h('style', null, CSS),
        h('span', { className: 'dshw-entry-wrap', ref: wrapRef },
          h('button', {
            type: 'button', className: 'dshw-entry', 'data-wish-entry': '1', ref: triggerRef,
            'aria-haspopup': 'dialog', 'aria-expanded': open,
            title: '许个愿：说说你想要的结果',
            onClick: () => { if (open) { shut() } else { setError(''); setPos(null); measure(); setOpen(true); setFocusSeq(n => n + 1) } },
          }, h(Star, { size: 14 }), '许个愿'),
          !open ? null : h('div', {
            className: 'dshw-pop', role: 'dialog', 'aria-label': '许个愿', 'data-wish-pop': '1', ref: popRef,
            'data-align': pos ? 'measured' : undefined,
            style: pos ? { left: pos.left, right: 'auto', transformOrigin: `${pos.arrow + 6}px calc(100% + 10px)`, '--dshw-arrow-x': `${pos.arrow}px` } : undefined,
          },
            h('div', { className: 'dshw-pop-head' },
              h('span', { className: 'dshw-pop-eyebrow' }, h(Star, { size: 12 }), '许愿式实现'),
              h('button', { type: 'button', className: 'dshw-pop-x', 'aria-label': '收起', onClick: shut }, h(XIcon, { size: 13 }))),
            h('h2', { className: 'dshw-pop-title' }, '许个愿'),
            h('p', { className: 'dshw-pop-lead' }, '用一句话说出你想要的结果，DSH 会先问你几道场景题，再写成愿望单。'),
            h('div', {
              className: 'dshw-field',
              onMouseDown: (e) => { if (e.target === e.currentTarget) { e.preventDefault(); try { taRef.current?.focus() } catch { /* 焦点不是必需 */ } } },
            },
              h('textarea', {
                ref: taRef, rows: 2, maxLength: WISH_MAX, spellCheck: false, 'aria-label': '你的愿望',
                placeholder: '比如：做一个能收钱的收银台，先能收钱就行',
                value: text,
                onChange: (e) => { setText(e.target.value); if (error) setError('') },
                onKeyDown: (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && !e.nativeEvent?.isComposing) { e.preventDefault(); submit() } },
              }),
              h('div', { className: 'dshw-field-foot' },
                h('span', null, h('span', { className: 'dshw-kbd' }, 'Enter'), ' 许下 · ', h('span', { className: 'dshw-kbd' }, 'Shift'), '+', h('span', { className: 'dshw-kbd' }, 'Enter'), ' 换行'),
                h('span', { 'aria-hidden': true, style: { fontVariantNumeric: 'tabular-nums' } }, text.length + ' / ' + WISH_MAX))),
            h('div', { className: 'dshw-samples' },
              h('span', { className: 'dshw-samples-label' }, '没想好？点一句试试，改改就算你的：'),
              h('div', { className: 'dshw-chips' }, SAMPLES.map(s => h('button', {
                key: s, type: 'button', className: 'dshw-chip',
                onClick: () => { setText(s); setError(''); setFocusSeq(n => n + 1) },
              }, h('span', { className: 'dshw-chip-plus', 'aria-hidden': true }, '＋'), s)))),
            help ? h('div', { className: 'dshw-help', id: 'dshw-help' },
              h('div', { className: 'dshw-help-title' }, '它是怎么工作的'),
              h('ol', { className: 'dshw-help-steps' },
                HELP_STEPS.map(([t, d], i) => h('li', { key: t }, h('i', null, String(i + 1)), h('span', null, h('b', null, t), d))))) : null,
            error ? h('div', { className: 'dshw-pop-note', role: 'alert' }, error) : null,
            h('div', { className: 'dshw-pop-foot' },
              h('button', { type: 'button', className: 'dshw-link', 'aria-expanded': help, 'aria-controls': 'dshw-help', onClick: () => setHelp(!help) }, help ? '收起说明' : '它是怎么工作的？'),
              h('button', {
                type: 'button', className: 'dshw-cta lg', 'data-wish-send': '1', disabled: busy || text.trim() === '', 'aria-busy': busy || undefined,
                onClick: submit,
              }, busy ? '正在许下…' : '许下愿望', busy ? null : h(Arrow, { size: 12 }))))))
    }

    WishEntry.__placePopover = placePopover // 供自检直接验证边界计算

    // ---------- 有愿望时：输入框上方的许愿条 ----------
    function WishStrip(props) {
      const sessionId = props.sessionId || ''
      const snap = useWishSnapshot(sessionId)
      const [open, setOpen] = React.useState(false)
      const [menu, setMenu] = React.useState(false)
      const [busy, setBusy] = React.useState(false)
      const [confirming, setConfirming] = React.useState(false)
      const [clearing, setClearing] = React.useState(false)
      const [notice, setNotice] = React.useState(null)
      const moreRef = React.useRef(null)

      React.useEffect(() => {
        if (!open && !menu) return undefined
        const onKey = (e) => {
          if (e.key !== 'Escape') return
          setOpen(false)
          if (menu) {
            setMenu(false)
            setConfirming(false)
            const el = moreRef.current
            if (el && typeof el.focus === 'function') { try { el.focus() } catch { /* 焦点不是必需 */ } }
          }
        }
        document.addEventListener('keydown', onKey)
        return () => document.removeEventListener('keydown', onKey)
      }, [open, menu])

      React.useEffect(() => {
        if (!menu) return undefined
        const onDown = (e) => { const t = e.target; if (t && typeof t.closest === 'function' && t.closest('[data-wish-menu]')) return; setMenu(false) }
        document.addEventListener('mousedown', onDown)
        return () => document.removeEventListener('mousedown', onDown)
      }, [menu])

      React.useEffect(() => {
        if (!notice) return undefined
        const timer = setTimeout(() => setNotice(null), 6000)
        return () => clearTimeout(timer)
      }, [notice])

      if (!sessionId) return null
      const b = snap.board
      if (!b) {
        if (!snap.error) return null
        return h(React.Fragment, null, h('style', null, CSS),
          h('div', { className: 'dshw-wrap', style: { display: 'flex', justifyContent: 'center' } },
            h('button', { type: 'button', className: 'dshw-retry', 'data-wish-retry': '1', title: snap.error, onClick: () => refresh(sessionId) }, '许愿状态读取失败，点此重试')))
      }

      const v = viewOf(b)
      const p = v.primary
      const busyNow = busy && p && p.kind === 'authorize'
      const say = (text, kind) => setNotice({ text, kind: kind || 'info' })
      const runPrimary = async () => {
        if (!p || busy) return
        setMenu(false)
        if (p.kind === 'board') { setOpen(true); return }
        if (p.kind === 'authorize') {
          setBusy(true); setNotice(null)
          const j = await authorizeFromUi(sessionId)
          setBusy(false)
          refresh(sessionId)
          if (j.ok) say(j.already ? '已经开工了，DSH 会接着按愿望单推进。' : '已开始。DSH 正在接着按愿望单推进。')
          else say(j.error || '没能开始，请重试。', 'error')
          return
        }
        const res = putDraft(sessionId, p.text)
        say(res.ok ? '已填进输入框，按发送就开始。' : res.error, res.ok ? 'info' : 'error')
      }
      const menuAction = (fn) => () => { setMenu(false); fn() }
      const discard = async () => {
        if (clearing) return
        setClearing(true); setNotice(null)
        const j = await closeWishFromUi(sessionId)
        setClearing(false)
        if (!j.ok) { say(j.error || '没能清除，请重试。', 'error'); return }
        setConfirming(false); setMenu(false)
        if (j.warning) say(j.warning, 'error')
        refresh(sessionId)
      }
      const draftNewWish = () => {
        setMenu(false) // ＋ 按钮也在菜单的点击忽略区里，不主动收起会留下悬空的菜单
        const r = putDraft(sessionId, '我想再许一个新的愿望。')
        say(r.ok ? '已在输入框里起草新愿望，改成你要的后按发送。' : r.error, r.ok ? 'info' : 'error')
      }

      return h(React.Fragment, null,
        h('style', null, CSS),
        h('div', { className: 'dshw-wrap', 'data-wish-strip': '1' },
          h('div', { className: 'dshw-strip', 'data-tone': v.tone },
            h('div', { className: 'dshw-main' },
              h('button', {
                type: 'button', className: 'dshw-info', title: '查看完整许愿看板',
                onClick: () => { setMenu(false); setOpen(true) }, 'aria-haspopup': 'dialog', 'aria-expanded': open,
              },
              h('span', { className: 'dshw-icon', 'aria-hidden': true }, h(Star, { size: 15 })),
              h('strong', { className: 'dshw-title' }, b.title),
              h('span', { className: 'dshw-tag' }, v.phase),
              v.tone === 'error' ? null : h('span', { className: 'dshw-summary' }, v.summary),
              v.tone === 'error' ? h('span', { className: 'dshw-summary', style: { color: TONE.error } }, v.summary) : null,
              b.progress.total > 0 ? h('span', { className: 'dshw-prog' },
                h('span', { className: 'dshw-track', role: 'progressbar', 'aria-label': '切片进度', 'aria-valuemin': 0, 'aria-valuemax': b.progress.total, 'aria-valuenow': b.progress.done },
                  h('i', { style: { width: Math.round(100 * b.progress.done / b.progress.total) + '%' } })),
                h('span', { className: 'dshw-frac' }, b.progress.done + '/' + b.progress.total)) : null),
              h('div', { className: 'dshw-actions', 'data-wish-menu': '1' },
                p ? h('button', { type: 'button', className: 'dshw-cta', onClick: runPrimary, disabled: busyNow, 'aria-busy': busyNow || undefined, 'data-wish-primary': p.kind },
                  p.kind === 'authorize' ? h(Play, { size: 11 }) : p.kind === 'board' ? null : h(Arrow, { size: 11 }),
                  busyNow ? '正在开工…' : p.label) : null,
                h('button', { type: 'button', className: 'dshw-add', 'aria-label': '新愿望', title: '新愿望：在输入框里起草', onClick: draftNewWish }, h(Plus, { size: 14 })),
                h('button', {
                  type: 'button', className: 'dshw-more', 'aria-label': '更多许愿操作', 'aria-haspopup': 'menu', 'aria-expanded': menu, ref: moreRef,
                  onClick: () => { setNotice(null); setConfirming(false); setMenu(!menu) },
                }, h(More)),
                menu && !confirming ? h('div', { className: 'dshw-menu', role: 'menu' },
                  h('button', { type: 'button', role: 'menuitem', onClick: menuAction(() => setOpen(true)) }, '查看完整看板'),
                  h('button', { type: 'button', role: 'menuitem', onClick: menuAction(draftNewWish) }, '新愿望'),
                  h('button', { type: 'button', role: 'menuitem', onClick: menuAction(() => { const r = putDraft(sessionId, '帮我写一份交接单。'); say(r.ok ? '已填进输入框，按发送就开始写交接单。' : r.error, r.ok ? 'info' : 'error') }) }, '写交接单'),
                  h('button', { type: 'button', role: 'menuitem', className: 'dshw-danger', 'data-wish-discard': '1', onClick: () => { setNotice(null); setConfirming(true) } }, '放弃这个愿望…')) : null,
                menu && confirming ? h('div', { className: 'dshw-menu', role: 'menu', 'data-wish-confirm': '1' },
                  h('div', { className: 'dshw-confirm', role: 'group', 'aria-label': '确认放弃愿望' },
                    h('p', null, '放弃后看板会清空，可以重新许愿。已经写进项目的文件不会删除。'),
                    h('div', { className: 'dshw-confirm-row' },
                      h('button', { type: 'button', role: 'menuitem', disabled: clearing || undefined, onClick: () => setConfirming(false) }, '再想想'),
                      h('button', { type: 'button', role: 'menuitem', className: 'dshw-danger-solid', 'data-wish-discard-confirm': '1', disabled: clearing || undefined, 'aria-busy': clearing || undefined, onClick: discard }, clearing ? '正在放弃…' : '确认放弃')))) : null)),
            notice ? h('div', { className: 'dshw-note', role: 'status', 'data-kind': notice.kind }, notice.text) : null)),
        open ? h(Sheet, {
          b, primary: p, busy: busyNow, stale: snap.error || '',
          onPrimary: p && p.kind !== 'board' ? () => { setOpen(false); runPrimary() } : null,
          onRefresh: () => refresh(sessionId), onClose: () => setOpen(false),
        }) : null)
    }

    return {
      inject: ['slots'],
      apply(ctx) {
        host = ctx
        ctx.slots.inject('conversation.input.left', () => ctx.slots.register({
          name: 'conversation.input.left', id: 'wish-entry', order: 40, label: () => '许个愿',
        }, WishEntry))
        ctx.slots.inject('conversation.input.dock', () => ctx.slots.register({
          name: 'conversation.input.dock', id: 'wish-strip', order: 20, label: () => '许愿进度',
        }, WishStrip))
      },
    }
  },
})
