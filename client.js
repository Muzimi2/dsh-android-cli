window.__ModuleLoader__.load({
  id: '@local/dsh-android-cli',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useCallback, useEffect, useRef, useState } = React

    const PLUGIN_ID = '@local/dsh-android-cli'
    const NS = 'androidCli'
    const API_BASE = '/api/plugins/android'
    // Included in the iframe URL so a client HMR update replaces a mounted
    // sidecar document instead of keeping an older injected bridge alive.
    const UI_REV = '0.1.0'

    const EN = {
      'deviceHub.title': 'Android Device Hub',
      'deviceHub.description': 'List, start and control devices, with live Android mirroring.',
      'deviceHub.open': 'Open or hide Android Device Hub',
      'composePreview.title': 'Android Compose Preview',
      'composePreview.description': 'Render Jetpack Compose @Preview functions and review the results.',
      'composePreview.open': 'Open or hide Android Compose Preview',
      'status.starting': 'Starting sidecar…',
      'status.startingDetail': 'The Android CLI is starting a local sidecar for this panel.',
      'status.preparingPack': 'Preparing the Sidecars pack…',
      'status.preparingPackDetail': 'The Android CLI is downloading or preparing its Sidecars pack. This can take a few minutes on first use.',
      'status.stopping': 'Stopping sidecar…',
      'status.loading': 'Checking sidecar status…',
      'status.fetchError': 'Cannot reach the DSH Android CLI plugin.',
      'status.fetchErrorDetail': 'Make sure the plugin is enabled, then retry. If it was just updated, reload the page.',
      'status.missingCli': 'Android CLI not found',
      'status.missingCliDetail': 'Install the official Android CLI, then click Retry.',
      'status.outdatedCli': 'Android CLI needs an update',
      'status.outdatedCliDetail': 'Run the update command below, then click Retry.',
      'status.invalidCliPath': 'The configured Android CLI path is invalid',
      'status.invalidCliPathDetail': 'Fix or clear cliPath in the DSH Android CLI plugin settings, then click Retry.',
      'status.retrying': 'Retrying…',
      'status.failed': 'The sidecar could not start',
      'status.failedDetail': 'Read the sidecar output below and click Retry after fixing the cause.',
      'status.exited': 'The sidecar closed unexpectedly',
      'status.exitedDetail': 'Click Retry to start it again. If it keeps failing, read the output below.',
      'status.installLink': 'Installation guide',
      'status.updateCommand': 'Update command',
      'status.retry': 'Retry',
      'status.refresh': 'Refresh',
      'status.logs': 'Sidecar output',
      'status.sessionMissing': 'No active conversation',
      'status.sessionMissingDetail': 'Open this panel from an active DSH conversation.',
      'warning.insecureTitle': 'The mirror needs a secure context',
      'warning.insecureBody': 'Open DSH through http://localhost, http://127.0.0.1, or HTTPS. WebCodecs is only available in a secure context.',
      'warning.noDecoderTitle': 'WebCodecs is not available',
      'warning.noDecoderBody': 'This browser does not provide VideoDecoder. Use a current Chromium-based browser to mirror devices.',
      'error.title': 'Android panel error',
      'error.detail': 'The panel could not render. Retry to mount it again.',
    }

    const ZH = {
      'deviceHub.title': 'Android Device Hub',
      'deviceHub.description': '查看、启动和控制设备，并实时镜像 Android 屏幕。',
      'deviceHub.open': '打开或收起 Android Device Hub',
      'composePreview.title': 'Android Compose Preview',
      'composePreview.description': '渲染 Jetpack Compose @Preview 函数并查看结果。',
      'composePreview.open': '打开或收起 Android Compose Preview',
      'status.starting': '正在启动 Sidecar…',
      'status.startingDetail': 'Android CLI 正在为此面板启动本地 Sidecar。',
      'status.preparingPack': '正在准备 Sidecars pack…',
      'status.preparingPackDetail': 'Android CLI 正在下载或准备 Sidecars pack。首次使用时可能需要几分钟。',
      'status.stopping': '正在停止 Sidecar…',
      'status.loading': '正在检查 Sidecar 状态…',
      'status.fetchError': '无法访问 DSH Android CLI 插件。',
      'status.fetchErrorDetail': '请确认插件已启用后重试；如果刚刚更新过，请刷新页面。',
      'status.missingCli': '未检测到 Android CLI',
      'status.missingCliDetail': '请先安装官方 Android CLI，然后点击重试。',
      'status.outdatedCli': 'Android CLI 需要更新',
      'status.outdatedCliDetail': '请运行下面的更新命令，然后点击重试。',
      'status.invalidCliPath': '配置的 Android CLI 路径无效',
      'status.invalidCliPathDetail': '请修正或清空 DSH Android CLI 插件设置中的 cliPath，然后点击重试。',
      'status.retrying': '正在重试…',
      'status.failed': 'Sidecar 无法启动',
      'status.failedDetail': '请查看下面的 Sidecar 输出，解决问题后点击重试。',
      'status.exited': 'Sidecar 意外退出',
      'status.exitedDetail': '点击重试重新启动。如果反复失败，请查看下面的输出。',
      'status.installLink': '安装指南',
      'status.updateCommand': '更新命令',
      'status.retry': '重试',
      'status.refresh': '刷新',
      'status.logs': 'Sidecar 输出',
      'status.sessionMissing': '没有活动会话',
      'status.sessionMissingDetail': '请从活动的 DSH 对话中打开此面板。',
      'warning.insecureTitle': '投屏需要安全上下文',
      'warning.insecureBody': '请通过 http://localhost、http://127.0.0.1 或 HTTPS 打开 DSH。WebCodecs 仅在安全上下文中可用。',
      'warning.noDecoderTitle': 'WebCodecs 不可用',
      'warning.noDecoderBody': '此浏览器没有提供 VideoDecoder。请使用较新的 Chromium 浏览器来镜像设备。',
      'error.title': 'Android 面板出错',
      'error.detail': '面板无法渲染。点击重试可重新挂载。',
    }

    const TABS = [
      {
        key: 'device-hub',
        id: `${PLUGIN_ID}/device-hub`,
        kind: 'android-cli:device-hub',
        titleKey: 'deviceHub.title',
        descriptionKey: 'deviceHub.description',
        openKey: 'deviceHub.open',
        icon: DeviceHubIcon,
        guideOrder: 101,
        launcherOrder: 40,
        panelOrder: 0,
        iframePath(sessionId) { return `${API_BASE}/device-hub/?rev=${encodeURIComponent(UI_REV)}` },
      },
      {
        key: 'compose-preview',
        id: `${PLUGIN_ID}/compose-preview`,
        kind: 'android-cli:compose-preview',
        titleKey: 'composePreview.title',
        descriptionKey: 'composePreview.description',
        openKey: 'composePreview.open',
        icon: ComposePreviewIcon,
        guideOrder: 111,
        launcherOrder: 41,
        panelOrder: 1,
        iframePath(sessionId) {
          return `${API_BASE}/compose-preview/?conversationId=${encodeURIComponent(sessionId ?? '')}&rev=${encodeURIComponent(UI_REV)}`
        },
      },
    ]
    const TAB_BY_KEY = Object.fromEntries(TABS.map(tab => [tab.key, tab]))

    function DeviceHubIcon({ size = 16 }) {
      return h('svg', {
        width: size, height: size, viewBox: '0 0 24 24', fill: 'none',
        stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round',
        strokeLinejoin: 'round', 'aria-hidden': true,
      },
      h('rect', { x: 6.2, y: 2.6, width: 11.6, height: 18.8, rx: 2.6 }),
      h('path', { d: 'M9.5 18.2h5' }),
      h('path', { d: 'M9.4 5.7h5.2' }))
    }

    function ComposePreviewIcon({ size = 16 }) {
      return h('svg', {
        width: size, height: size, viewBox: '0 0 24 24', fill: 'none',
        stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round',
        strokeLinejoin: 'round', 'aria-hidden': true,
      },
      h('rect', { x: 3.2, y: 4.3, width: 17.6, height: 15.4, rx: 2.7 }),
      h('path', { d: 'M3.5 8.9h17' }),
      h('rect', { x: 6.7, y: 11.8, width: 10.6, height: 4.8, rx: 1.2 }))
    }

    function fallbackTranslate(t, key) {
      let value
      try { value = t(key) } catch {}
      if (typeof value === 'string' && value && value !== key) return value
      return EN[key] ?? key
    }

    function WindowIcon({ icon: Icon, size = 20 }) {
      return h('span', {
        style: {
          width: 36, height: 36, borderRadius: 11, display: 'inline-flex',
          alignItems: 'center', justifyContent: 'center', flex: '0 0 auto',
          color: 'var(--dsw-alias-label-secondary)',
          background: 'var(--dsw-alias-bg-layer-2)',
          border: '1px solid var(--dsw-alias-border-l1)',
        },
      }, h(Icon, { size }))
    }

    const SHELL_CSS = `
      .dsh-android-panel { width: 100%; height: 100%; min-height: 0; display: flex; flex-direction: column; overflow: hidden; background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-primary); font-family: inherit; font-size: inherit; }
      .dsh-android-frame { display: block; width: 100%; height: 100%; flex: 1 1 auto; min-height: 0; border: 0; background: var(--dsw-alias-bg-base); }
      .dsh-android-state { flex: 1 1 auto; min-height: 0; overflow: auto; display: flex; align-items: flex-start; justify-content: flex-start; padding: 28px 22px; text-align: left; }
      .dsh-android-card { width: min(430px, 100%); margin: auto; display: flex; flex-direction: column; align-items: stretch; gap: 11px; }
      .dsh-android-card-head { display: flex; align-items: center; gap: 11px; }
      .dsh-android-card h2 { margin: 0; font-size: 15px; line-height: 1.35; font-weight: 600; letter-spacing: 0; }
      .dsh-android-card .dsh-android-state-title { margin: 4px 0 0; font-size: 13px; line-height: 1.4; font-weight: 600; color: var(--dsw-alias-label-primary); }
      .dsh-android-card p { margin: 0; font-size: 13px; line-height: 1.55; color: var(--dsw-alias-label-secondary); }
      .dsh-android-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; margin-top: 3px; }
      .dsh-android-button { appearance: none; border: 0; border-radius: 8px; padding: 6px 14px; font: inherit; font-size: 13px; line-height: 1.35; font-weight: 500; cursor: pointer; color: var(--dsw-alias-bg-base); background: var(--dsw-alias-brand-primary); }
      .dsh-android-button:hover { filter: brightness(1.06); }
      .dsh-android-button:disabled { cursor: default; opacity: .55; }
      .dsh-android-link { color: var(--dsw-alias-brand-primary); text-decoration: none; font-size: 13px; }
      .dsh-android-link:hover { text-decoration: underline; }
      .dsh-android-command { margin: 0; padding: 9px 11px; max-height: 240px; overflow: auto; border-radius: 7px; border: 1px solid var(--dsw-alias-border-l1); background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary); font-family: ui-monospace, SFMono-Regular, Consolas, monospace; font-size: 12px; line-height: 1.45; white-space: pre-wrap; overflow-wrap: anywhere; }
      .dsh-android-details { margin-top: 3px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 8px; background: var(--dsw-alias-bg-layer-1); overflow: hidden; }
      .dsh-android-details summary { cursor: pointer; padding: 8px 11px; font-size: 12px; color: var(--dsw-alias-label-secondary); user-select: none; }
      .dsh-android-details pre { margin: 0; padding: 0 11px 10px; max-height: 190px; overflow: auto; color: var(--dsw-alias-label-secondary); font-family: ui-monospace, SFMono-Regular, Consolas, monospace; font-size: 11.5px; line-height: 1.5; white-space: pre-wrap; overflow-wrap: anywhere; }
      .dsh-android-progress { width: 100%; height: 3px; overflow: hidden; border-radius: 3px; background: var(--dsw-alias-bg-layer-2); }
      .dsh-android-progress > span { display: block; width: 36%; height: 100%; border-radius: inherit; background: var(--dsw-alias-brand-primary); animation: dsh-android-progress 1.15s ease-in-out infinite; }
      @keyframes dsh-android-progress { 0% { transform: translateX(-110%); } 100% { transform: translateX(320%); } }
      @media (prefers-reduced-motion: reduce) { .dsh-android-progress > span { animation: none; width: 60%; margin-left: 20%; } }
    `

    const INSTALL_URL = 'https://goo.gle/android-cli'
    const THEME_VARIABLES = {
      '--background': ['--dsw-alias-bg-base'],
      '--foreground': ['--dsw-alias-label-primary'],
      '--card': ['--dsw-alias-bg-layer-1'],
      '--sidebar': ['--dsw-specific-sidebar-fill', '--dsw-alias-bg-layer-1'],
      '--muted': ['--dsw-alias-bg-layer-2'],
      '--muted-foreground': ['--dsw-alias-label-secondary'],
      '--placeholder': ['--dsw-alias-state-idle-primary', '--dsw-alias-label-secondary'],
      '--border': ['--dsw-alias-border-l1'],
      '--card-border': ['--dsw-alias-border-l2'],
      '--error': ['--dsw-alias-state-error-primary'],
    }

    function getHostThemeVariables() {
      // DSH defines its alias tokens on <body> (design-platform.css), not on
      // <html>. Read body first, then fall back to the document element so a
      // third-party theme that defines tokens higher up still works.
      const styles = []
      if (document.body) styles.push(window.getComputedStyle(document.body))
      styles.push(window.getComputedStyle(document.documentElement))
      const vars = {}
      for (const [target, sources] of Object.entries(THEME_VARIABLES)) {
        for (const style of styles) {
          let found = ''
          for (const source of sources) {
            const value = style.getPropertyValue(source).trim()
            if (value) {
              found = value
              break
            }
          }
          if (found) {
            vars[target] = found
            break
          }
        }
      }
      return vars
    }

    function syncIframeTheme(iframe, theme) {
      if (!iframe) return
      const dark = theme?.active?.colorScheme === 'dark'
      try {
        const doc = iframe.contentDocument
        if (doc?.body) {
          doc.body.classList.toggle('vscode-dark', dark)
          doc.body.classList.toggle('vscode-light', !dark)
        }
      } catch {}
      try {
        iframe.contentWindow?.postMessage({
          type: 'theme-change',
          payload: { cssVariables: getHostThemeVariables() },
        }, window.location.origin)
      } catch {}
    }

    function SidecarPanel({ sidecar, sessionId, useTheme, t }) {
      const tab = TAB_BY_KEY[sidecar]
      // DSH's standard selector hooks take a selector even when the whole
      // snapshot is wanted; an identity selector is the documented snapshot read.
      const theme = typeof useTheme === 'function' ? useTheme(state => state) : null
      const [data, setData] = useState(null)
      const [fetchError, setFetchError] = useState(null)
      const [reloadToken, setReloadToken] = useState(0)
      const [busy, setBusy] = useState(false)
      const [decoderOk, setDecoderOk] = useState(true)
      const iframeRef = useRef(null)

      useEffect(() => {
        setDecoderOk(typeof window === 'undefined'
          ? false
          : Boolean(window.isSecureContext && typeof window.VideoDecoder !== 'undefined'))
      }, [])

      // `ensure` is the on-demand path for autoStart:false. It is a no-op for a
      // running sidecar and does not retry an already-failed one; Retry is explicit.
      useEffect(() => {
        fetch(`${API_BASE}/sidecars/${sidecar}/ensure`, { method: 'POST' })
          .catch(() => {})
      }, [sidecar])

      useEffect(() => {
        let stopped = false
        let timer
        let latestState = null
        const tick = async () => {
          try {
            const response = await fetch(`${API_BASE}/status`, { cache: 'no-store' })
            if (!response.ok) throw new Error(`HTTP ${response.status}`)
            const next = await response.json()
            if (stopped) return
            latestState = next?.sidecars?.[sidecar]?.state ?? null
            setData(next)
            setFetchError(null)
          } catch (error) {
            if (stopped) return
            setFetchError(error instanceof Error ? error.message : String(error))
          } finally {
            if (!stopped) timer = setTimeout(tick, latestState === 'ready' ? 1500 : 650)
          }
        }
        tick()
        return () => {
          stopped = true
          clearTimeout(timer)
        }
      }, [sidecar, reloadToken])

      const state = data?.sidecars?.[sidecar]
      const ready = state?.state === 'ready'

      useEffect(() => {
        if (ready && iframeRef.current) syncIframeTheme(iframeRef.current, theme)
      }, [ready, theme?.revision, theme?.active?.colorScheme])

      const refreshStatus = useCallback(() => {
        setReloadToken(value => value + 1)
      }, [])

      const retry = useCallback(async () => {
        setBusy(true)
        try {
          await fetch(`${API_BASE}/sidecars/${sidecar}/retry`, { method: 'POST' })
        } catch {}
        setBusy(false)
        setReloadToken(value => value + 1)
      }, [sidecar])

      const title = fallbackTranslate(t, tab.titleKey)
      const supportsSecureMirror = Boolean(window.isSecureContext) && decoderOk

      let body
      let stateTitle
      let stateDetail
      let isLoading = false
      let showRetry = false
      let showRefresh = false
      let errorCode
      let logs
      let technicalError
      let warning = null

      if (fetchError) {
        stateTitle = fallbackTranslate(t, 'status.fetchError')
        stateDetail = fallbackTranslate(t, 'status.fetchErrorDetail')
        showRefresh = true
        errorCode = fetchError
        technicalError = fetchError
      } else if (!state) {
        stateTitle = fallbackTranslate(t, 'status.loading')
        stateDetail = ''
        isLoading = true
      } else if (sidecar === 'compose-preview' && !sessionId) {
        stateTitle = fallbackTranslate(t, 'status.sessionMissing')
        stateDetail = fallbackTranslate(t, 'status.sessionMissingDetail')
      } else if (state.state === 'ready' && sidecar === 'device-hub' && !supportsSecureMirror) {
        warning = window.isSecureContext ? {
          title: fallbackTranslate(t, 'warning.noDecoderTitle'),
          body: fallbackTranslate(t, 'warning.noDecoderBody'),
        } : {
          title: fallbackTranslate(t, 'warning.insecureTitle'),
          body: fallbackTranslate(t, 'warning.insecureBody'),
        }
      } else if (state.state === 'ready') {
        body = 'iframe'
      } else if (state.state === 'failed') {
        errorCode = state.error?.code
        logs = state.logTail
        technicalError = state.error?.message
        showRetry = true
        if (errorCode === 'cli-missing') {
          stateTitle = fallbackTranslate(t, 'status.missingCli')
          stateDetail = fallbackTranslate(t, 'status.missingCliDetail')
        } else if (errorCode === 'cli-outdated') {
          stateTitle = fallbackTranslate(t, 'status.outdatedCli')
          stateDetail = fallbackTranslate(t, 'status.outdatedCliDetail')
        } else if (errorCode === 'cli-path-invalid') {
          stateTitle = fallbackTranslate(t, 'status.invalidCliPath')
          stateDetail = fallbackTranslate(t, 'status.invalidCliPathDetail')
        } else if (errorCode === 'exited' || errorCode === 'spawn-failed') {
          stateTitle = fallbackTranslate(t, 'status.exited')
          stateDetail = fallbackTranslate(t, 'status.exitedDetail')
        } else {
          stateTitle = fallbackTranslate(t, 'status.failed')
          stateDetail = fallbackTranslate(t, 'status.failedDetail')
        }
      } else if (state.state === 'stopping') {
        stateTitle = fallbackTranslate(t, 'status.stopping')
        stateDetail = ''
        isLoading = true
      } else {
        if (state.stage === 'preparing-pack') {
          stateTitle = fallbackTranslate(t, 'status.preparingPack')
          stateDetail = fallbackTranslate(t, 'status.preparingPackDetail')
        } else {
          stateTitle = fallbackTranslate(t, 'status.starting')
          stateDetail = fallbackTranslate(t, 'status.startingDetail')
        }
        isLoading = true
      }

      const iframe = body === 'iframe' ? h('iframe', {
        ref: iframeRef,
        key: `${tab.key}:${sessionId ?? 'no-session'}`,
        className: 'dsh-android-frame',
        title,
        src: tab.iframePath(sessionId),
        onLoad: () => syncIframeTheme(iframeRef.current, theme),
      }) : null

      return h('div', { className: 'dsh-android-panel', 'data-android-sidecar': sidecar },
        h('style', { key: 'shell-style' }, SHELL_CSS),
        iframe ?? h('div', { className: 'dsh-android-state', role: 'status', 'aria-live': 'polite', 'aria-busy': isLoading },
          h('div', { className: 'dsh-android-card' },
            h('div', { className: 'dsh-android-card-head' },
              h(WindowIcon, { icon: tab.icon, size: 20 }),
              h('div', { style: { minWidth: 0 } },
                h('h2', null, title),
                stateTitle ? h('div', { className: 'dsh-android-state-title' }, stateTitle) : null)),
            stateDetail ? h('p', null, stateDetail) : null,
            warning ? h(React.Fragment, null,
              h('div', { className: 'dsh-android-state-title' }, warning.title),
              h('p', null, warning.body)) : null,
            technicalError && !warning && errorCode !== 'cli-missing' && errorCode !== 'cli-outdated'
              ? h('p', { style: { fontFamily: 'ui-monospace, SFMono-Regular, Consolas, monospace', fontSize: 12, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' } }, technicalError)
              : null,
            errorCode === 'cli-missing' ? h('a', {
              className: 'dsh-android-link', href: INSTALL_URL, target: '_blank', rel: 'noopener noreferrer',
            }, fallbackTranslate(t, 'status.installLink')) : null,
            errorCode === 'cli-outdated' ? h(React.Fragment, null,
              h('div', { style: { fontSize: 12, color: 'var(--dsw-alias-label-secondary)' } }, fallbackTranslate(t, 'status.updateCommand')),
              h('pre', { className: 'dsh-android-command' }, 'android update')) : null,
            isLoading ? h('div', { className: 'dsh-android-progress', role: 'progressbar', 'aria-label': stateTitle },
              h('span', null)) : null,
            (showRetry || showRefresh) ? h('div', { className: 'dsh-android-actions' },
              h('button', {
                type: 'button', className: 'dsh-android-button', disabled: busy,
                'aria-busy': busy ? 'true' : undefined,
                onClick: showRetry ? retry : refreshStatus,
              }, showRetry
                ? (busy ? fallbackTranslate(t, 'status.retrying') : fallbackTranslate(t, 'status.retry'))
                : fallbackTranslate(t, 'status.refresh'))) : null,
            logs ? h('details', { className: 'dsh-android-details' },
              h('summary', null, fallbackTranslate(t, 'status.logs')),
              h('pre', null, logs)) : null)))
    }

    class PanelErrorBoundary extends React.Component {
      constructor(props) {
        super(props)
        this.state = { error: null }
      }

      static getDerivedStateFromError(error) {
        return { error }
      }

      componentDidCatch(error, info) {
        try { console.error('[android-cli] panel error', error, info) } catch {}
      }

      render() {
        if (!this.state.error) return this.props.children
        return h('div', { className: 'dsh-android-panel', 'data-android-panel-error': 'true' },
          h('style', null, SHELL_CSS),
          h('div', { className: 'dsh-android-state', role: 'alert', 'aria-live': 'assertive' },
            h('div', { className: 'dsh-android-card' },
              h('div', { className: 'dsh-android-state-title' }, fallbackTranslate(this.props.t, 'error.title')),
              h('p', null, fallbackTranslate(this.props.t, 'error.detail')),
              h('pre', { className: 'dsh-android-command' }, String(this.state.error?.stack ?? this.state.error)),
              h('div', { className: 'dsh-android-actions' },
                h('button', {
                  type: 'button', className: 'dsh-android-button',
                  onClick: () => this.setState({ error: null }),
                }, fallbackTranslate(this.props.t, 'status.retry'))))))
      }
    }

    function TabTitle({ tab, t }) {
      return h('span', {
        style: { display: 'inline-flex', alignItems: 'center', gap: 6, minWidth: 0 },
      },
      h(tab.icon, { size: 14 }),
      h('span', {
        style: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
      }, fallbackTranslate(t, tab.titleKey)))
    }

    function HeaderLauncher({ tab, t, onToggle }) {
      const [hover, setHover] = useState(false)
      const label = fallbackTranslate(t, tab.openKey)
      return h('button', {
        type: 'button',
        title: label,
        'aria-label': label,
        'data-android-launcher': tab.key,
        onClick: onToggle,
        onMouseEnter: () => setHover(true),
        onMouseLeave: () => setHover(false),
        style: {
          display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
          width: 28, height: 28, flex: '0 0 auto', padding: 0, border: 0,
          borderRadius: 8, cursor: 'pointer', color: 'var(--dsw-alias-label-secondary)',
          background: hover ? 'var(--dsw-alias-bg-layer-2)' : 'transparent',
          transition: 'background-color 120ms ease',
        },
      }, h(tab.icon, { size: 16 }))
    }

    function toggleSidebarTab(ctx, tab) {
      try {
        const active = ctx.sidebarRight.active()
        if (active?.kind === tab.kind && ctx.sidebarRight.isExpanded()) {
          ctx.sidebarRight.hide(active.id)
          return
        }
      } catch {}
      ctx.sidebarRight.openTab(tab.kind)
    }

    return {
      inject: ['slots', 'locale', 'sidebarRight', 'sidebarRightTabs'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, 'en', EN), 'android-cli: English dictionary')
        ctx.effect(() => ctx.locale.register(NS, 'zh', ZH), 'android-cli: Chinese dictionary')
        const t = ctx.locale.bind(NS)

        const definitions = TABS.map(tab => ({
          id: tab.id,
          kind: tab.kind,
          title: () => fallbackTranslate(t, tab.titleKey),
          guide: [{
            id: 'open',
            order: tab.guideOrder,
            title: () => fallbackTranslate(t, tab.titleKey),
            description: () => fallbackTranslate(t, tab.descriptionKey),
            icon: tab.icon,
          }],
        }))

        ctx.effect(() => {
          const disposers = definitions.map(definition => ctx.sidebarRightTabs.register(definition))
          return () => {
            for (const dispose of disposers.reverse()) {
              try { dispose() } catch {}
            }
          }
        }, 'android-cli: right-sidebar tab types')

        for (const tab of TABS) {
          const Panel = props => h(PanelErrorBoundary, { t }, h(SidecarPanel, {
            sidecar: tab.key,
            sessionId: props.sessionId,
            useTheme: props.useTheme,
            t,
          }))
          ctx.slots.inject('sidebar.right.pane.tab', () => ctx.slots.register({
            name: 'sidebar.right.pane.tab',
            key: tab.id,
          }, Panel))

          const Title = () => h(TabTitle, { tab, t })
          ctx.slots.inject('sidebar.right.pane.tab.title', () => ctx.slots.register({
            name: 'sidebar.right.pane.tab.title',
            key: tab.id,
          }, Title))

          const Launcher = () => h(HeaderLauncher, {
            tab,
            t,
            onToggle: () => toggleSidebarTab(ctx, tab),
          })
          ctx.slots.inject('conversation.session.header.actions', () => ctx.slots.register({
            name: 'conversation.session.header.actions',
            id: `android-cli:${tab.key}:launcher`,
            order: tab.launcherOrder,
          }, Launcher))
        }
      },
    }
  },
})
