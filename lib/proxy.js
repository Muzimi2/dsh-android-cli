import { readFileSync } from 'node:fs'
import http from 'node:http'
import { brotliDecompressSync, gunzipSync, inflateSync } from 'node:zlib'
import { API_BASE } from './sidecars.js'

const BRIDGE_SCRIPT = readFileSync(new URL('../assets/bridge.js', import.meta.url), 'utf8')
const INSTALL_URL = 'https://goo.gle/android-cli'

const KINDS = [
  { id: 'device-hub', title: 'Android Device Hub', base: `${API_BASE}/device-hub` },
  { id: 'compose-preview', title: 'Android Compose Preview', base: `${API_BASE}/compose-preview` },
]

const HOP_BY_HOP = new Set([
  'connection',
  'keep-alive',
  'proxy-authenticate',
  'proxy-authorization',
  'te',
  'trailer',
  'transfer-encoding',
  'upgrade',
])

const REQUEST_DROP = new Set([
  'host',
  'origin',
  'referer',
  'cookie',
  'authorization',
  'expect',
  'x-sidecar-conversation',
  'forwarded',
])

function sendJson(res, status, value, headers = {}) {
  const body = Buffer.from(JSON.stringify(value))
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': String(body.length),
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
    ...headers,
  })
  if (status === 204 || status === 304) res.end()
  else res.end(body)
}

function sendText(res, status, text) {
  const body = Buffer.from(text)
  res.writeHead(status, {
    'content-type': 'text/plain; charset=utf-8',
    'content-length': String(body.length),
    'cache-control': 'no-store',
    ...(status === 503 ? { 'retry-after': '1' } : {}),
  })
  res.end(body)
}

function sendJavascript(res, method, source) {
  const body = Buffer.from(source)
  res.writeHead(200, {
    'content-type': 'text/javascript; charset=utf-8',
    'content-length': String(body.length),
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
  })
  res.end(method === 'HEAD' ? undefined : body)
}

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, character => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[character])
}

function parseRequestUrl(req) {
  try {
    return new URL(req.url ?? '/', 'http://dsh.local')
  } catch {
    return null
  }
}

function acceptsHtml(req, upstreamPath) {
  if (req.method !== 'GET' && req.method !== 'HEAD') return false
  const accept = String(req.headers.accept ?? '').toLowerCase()
  return upstreamPath === '/' || accept.includes('text/html')
}

function decodePossiblyCompressed(buffer, encoding) {
  if (!encoding) return buffer
  const normal = String(encoding).toLowerCase().trim()
  try {
    if (normal === 'gzip' || normal === 'x-gzip') return gunzipSync(buffer)
    if (normal === 'deflate') return inflateSync(buffer)
    if (normal === 'br') return brotliDecompressSync(buffer)
  } catch {}
  return null
}

function injectedHtml(html, kind, base, webOrigin) {
  const originAttribute = webOrigin ? ` data-dsh-origin="${escapeHtml(webOrigin)}"` : ''
  const tags = `<base href="${base}/"><script src="${base}/__dsh/bridge.js" data-sidecar="${kind}" data-mount="${base}"${originAttribute}></script>`
  if (/<head\b[^>]*>/i.test(html)) {
    return html.replace(/<head\b[^>]*>/i, match => `${match}${tags}`)
  }
  return `${tags}${html}`
}

function localOrigin(port) {
  return `http://127.0.0.1:${port}`
}

function rewriteLocation(location, base, port) {
  if (typeof location !== 'string' || !location) return location
  try {
    const target = new URL(location, `${localOrigin(port)}/`)
    if (target.port === String(port)
      && (target.hostname === '127.0.0.1' || target.hostname === 'localhost')) {
      return `${base}${target.pathname}${target.search}${target.hash}`
    }
    if (location.startsWith('/') && !location.startsWith('//')) return `${base}${location}`
  } catch {}
  return location
}

function sanitizeResponseHeaders(headers, base, port) {
  const out = {}
  for (const [name, value] of Object.entries(headers)) {
    const lower = name.toLowerCase()
    if (HOP_BY_HOP.has(lower) || lower === 'set-cookie') continue
    if (lower === 'location' && typeof value === 'string') {
      out[lower] = rewriteLocation(value, base, port)
    } else if (value !== undefined) {
      out[lower] = value
    }
  }
  return out
}

function resolveConversation(req, url) {
  const values = []
  for (const key of ['conversation', 'conversationId']) {
    const value = url.searchParams.get(key)
    if (value) values.push(value)
  }
  const header = req.headers['x-sidecar-conversation']
  if (typeof header === 'string' && header) values.push(header)
  const unique = [...new Set(values)]
  if (unique.length > 1) {
    return { error: 'Conflicting conversation identifiers in the URL and X-Sidecar-Conversation header.' }
  }
  const value = unique[0]
  if (value !== undefined && (value.length > 512 || /[\u0000-\u001f\u007f]/.test(value))) {
    return { error: 'The conversation identifier is not a valid header value.' }
  }
  return { value }
}

function upstreamRequestHeaders(req, port, conversation, connectionTokens) {
  const headers = {}
  for (const [name, value] of Object.entries(req.headers)) {
    const lower = name.toLowerCase()
    if (value === undefined) continue
    if (HOP_BY_HOP.has(lower) || REQUEST_DROP.has(lower)) continue
    if (lower.startsWith('x-forwarded-') || lower.startsWith('x-dsh-')) continue
    if (connectionTokens.has(lower)) continue
    headers[lower] = value
  }
  headers.host = `127.0.0.1:${port}`
  headers.origin = localOrigin(port)
  headers['accept-encoding'] = 'identity'
  if (conversation !== undefined) headers['x-sidecar-conversation'] = conversation
  return headers
}

function connectionTokens(req) {
  const tokens = new Set()
  const raw = req.headers.connection
  if (typeof raw === 'string') {
    for (const token of raw.split(',')) {
      const trimmed = token.trim().toLowerCase()
      if (trimmed) tokens.add(trimmed)
    }
  }
  return tokens
}

function formatLogs(logTail) {
  const text = String(logTail ?? '').trim()
  return text ? `<pre class="output">${escapeHtml(text.slice(-4000))}</pre>` : ''
}

function fallbackPage({ req, kind, title, base, status }) {
  const zh = String(req.headers['accept-language'] ?? '').toLowerCase().includes('zh')
  const error = status.error
  const code = error?.code
  let body
  if (code === 'cli-missing') {
    body = zh
      ? `<h1>未检测到 Android CLI</h1><p>${escapeHtml(title)} 需要官方 <code>android</code> 命令。请先安装 Android CLI，然后点击 Retry。</p><p><a href="${INSTALL_URL}" target="_blank" rel="noopener noreferrer">${INSTALL_URL}</a></p><p>如果安装在非默认位置，请在 DSH 的 Android CLI 插件配置中填写 <code>cliPath</code>。</p>`
      : `<h1>Android CLI is not installed</h1><p>${escapeHtml(title)} requires the official <code>android</code> command. Install Android CLI, then click Retry.</p><p><a href="${INSTALL_URL}" target="_blank" rel="noopener noreferrer">${INSTALL_URL}</a></p><p>If it is installed elsewhere, set <code>cliPath</code> in the DSH Android CLI plugin settings.</p>`
  } else if (code === 'cli-outdated') {
    body = zh
      ? `<h1>Android CLI 需要更新</h1><p>这个版本的 Android CLI 不支持 <code>sidecar run</code>。请运行下面的命令更新，然后点击 Retry。</p><pre>android update</pre>`
      : `<h1>Android CLI needs an update</h1><p>This Android CLI version does not support <code>sidecar run</code>. Update it with the command below, then click Retry.</p><pre>android update</pre>`
  } else if (code === 'cli-path-invalid') {
    body = zh
      ? `<h1>Android CLI 路径无效</h1><p>${escapeHtml(error?.message ?? '配置的 Android CLI 路径不存在或不可执行。')}</p><p>请在 DSH 的 Android CLI 插件设置中修正 <code>cliPath</code>，然后点击 Retry。</p><p>如果不需要自定义路径，可将其留空，让插件自动查找。</p>`
      : `<h1>The Android CLI path is invalid</h1><p>${escapeHtml(error?.message ?? 'The configured Android CLI path does not exist or is not executable.')}</p><p>Fix <code>cliPath</code> in the DSH Android CLI plugin settings, then click Retry.</p><p>If you do not need a custom path, clear it so the plugin can locate the CLI automatically.</p>`
  } else if (status.state === 'failed') {
    body = zh
      ? `<h1>${escapeHtml(title)} 已停止</h1><p>${escapeHtml(error?.message ?? 'Sidecar 异常退出。')}</p>${formatLogs(status.logTail)}<p>点击 Retry 重新启动。</p>`
      : `<h1>${escapeHtml(title)} stopped</h1><p>${escapeHtml(error?.message ?? 'The sidecar exited unexpectedly.')}</p>${formatLogs(status.logTail)}<p>Click Retry to start it again.</p>`
  } else {
    body = zh
      ? `<h1>正在启动 ${escapeHtml(title)}</h1><p>Android CLI 正在准备或启动 Sidecar。首次运行可能会下载 sidecars pack，页面会在就绪后自动刷新。</p>`
      : `<h1>Starting ${escapeHtml(title)}</h1><p>Android CLI is preparing or starting the sidecar. The first run may download the sidecars pack; this page refreshes when it is ready.</p>`
  }
  const retryLabel = zh ? '重试' : 'Retry'
  const startingLabel = zh ? '正在启动…' : 'Starting…'
  const statusUrl = `${API_BASE}/status`
  const retryUrl = `${API_BASE}/sidecars/${kind}/retry`
  return `<!doctype html>
<html lang="${zh ? 'zh-CN' : 'en'}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)} — Android CLI</title>
<style>
  :root { color-scheme: light dark; font-family: system-ui, sans-serif; font-size: 14px; }
  body { margin: 0; padding: 22px; line-height: 1.5; background: Canvas; color: CanvasText; }
  h1 { font-size: 18px; margin: 0 0 12px; }
  p { margin: 8px 0; }
  code, pre { font-family: ui-monospace, SFMono-Regular, Consolas, monospace; }
  code { font-size: 0.95em; }
  pre { padding: 8px 12px; border-radius: 6px; background: rgba(127,127,127,.15); white-space: pre-wrap; word-break: break-word; }
  pre.output { max-height: 220px; overflow: auto; font-size: 12px; }
  button { font: inherit; padding: 6px 14px; margin-top: 12px; border-radius: 6px; border: 1px solid rgba(127,127,127,.55); background: Canvas; color: CanvasText; cursor: pointer; }
  button:disabled { cursor: default; opacity: .6; }
</style>
</head>
<body>
${body}
<button id="retry">${retryLabel}</button>
<script>
(function () {
  var button = document.getElementById('retry');
  var statusUrl = ${JSON.stringify(statusUrl)};
  var retryUrl = ${JSON.stringify(retryUrl)};
  var kind = ${JSON.stringify(kind)};
  var retryLabel = ${JSON.stringify(retryLabel)};
  var startingLabel = ${JSON.stringify(startingLabel)};
  var pollTimer = null;
  function schedulePoll() {
    clearTimeout(pollTimer);
    pollTimer = setTimeout(poll, 800);
  }
  async function poll() {
    pollTimer = null;
    try {
      var response = await fetch(statusUrl, { cache: 'no-store' });
      if (response.ok) {
        var data = await response.json();
        if (data && data.sidecars && data.sidecars[kind] && data.sidecars[kind].state === 'ready') {
          location.reload();
          return;
        }
      }
    } catch (error) {}
    schedulePoll();
  }
  button.addEventListener('click', async function () {
    button.disabled = true;
    button.textContent = startingLabel;
    try {
      var response = await fetch(retryUrl, { method: 'POST' });
      if (!response.ok) throw new Error('HTTP ' + response.status);
    } catch (error) {}
    button.disabled = false;
    button.textContent = retryLabel;
    schedulePoll();
  });
  schedulePoll();
}());
</script>
</body>
</html>`
}

function writeFallback(req, res, manager, kind, title, base) {
  const status = manager.get(kind)?.snapshot() ?? {
    id: kind, title, state: 'failed', error: { code: 'unknown', message: 'Unknown sidecar.' }, logTail: '',
  }
  const html = fallbackPage({ req, kind, title, base, status })
  const body = Buffer.from(html)
  res.writeHead(503, {
    'content-type': 'text/html; charset=utf-8',
    'content-length': String(body.length),
    'cache-control': 'no-store',
    'retry-after': '1',
  })
  res.end(req.method === 'HEAD' ? undefined : body)
}

function notReady(req, res, manager, kind, title, base, upstreamPath) {
  if (acceptsHtml(req, upstreamPath)) {
    writeFallback(req, res, manager, kind, title, base)
    return
  }
  const sidecar = manager.get(kind)?.snapshot()
  sendJson(res, 503, {
    error: sidecar?.error?.message ?? `${title} is not ready.`,
    state: sidecar?.state ?? 'unknown',
    stage: sidecar?.stage ?? 'unknown',
    code: sidecar?.error?.code ?? 'sidecar-not-ready',
  }, { 'retry-after': '1' })
}

function proxyHttpRequest(req, res, manager, spec, webOrigin) {
  const url = parseRequestUrl(req)
  if (!url) {
    sendText(res, 400, 'Invalid request URL.')
    return
  }
  const { id: kind, title, base } = spec

  if (url.pathname === base) {
    res.writeHead(308, {
      location: `${base}/${url.search}`,
      'cache-control': 'no-store',
      'content-length': '0',
    })
    res.end()
    return
  }
  if (!url.pathname.startsWith(`${base}/`)) {
    sendText(res, 404, 'Android sidecar route not found.')
    return
  }

  const relative = url.pathname.slice(base.length) || '/'
  const upstreamPath = relative + url.search
  if (relative === '/__dsh/bridge.js') {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      sendJson(res, 405, { error: 'Method not allowed.' }, { allow: 'GET, HEAD' })
      return
    }
    sendJavascript(res, req.method, BRIDGE_SCRIPT)
    return
  }

  if (!manager.isReady(kind)) {
    notReady(req, res, manager, kind, title, base, relative)
    return
  }

  const sidecar = manager.get(kind)
  const port = sidecar?.port
  if (!Number.isInteger(port)) {
    notReady(req, res, manager, kind, title, base, relative)
    return
  }

  let conversation
  if (kind === 'compose-preview') {
    const resolved = resolveConversation(req, url)
    if (resolved.error) {
      sendJson(res, 400, { error: resolved.error })
      return
    }
    conversation = resolved.value
  }

  const headers = upstreamRequestHeaders(req, port, conversation, connectionTokens(req))
  let finished = false
  try {
    const upstream = http.request({
      host: '127.0.0.1',
      port,
      method: req.method,
      path: upstreamPath,
      headers,
      agent: false,
    }, upstreamRes => {
      if (finished) {
        upstreamRes.resume()
        return
      }
      const statusCode = upstreamRes.statusCode ?? 502
      const contentType = String(upstreamRes.headers['content-type'] ?? '').toLowerCase()
      const injectable = statusCode !== 204 && statusCode !== 304
        && contentType.startsWith('text/html')
        && (req.method === 'GET' || req.method === 'HEAD')

      if (!injectable) {
        const responseHeaders = sanitizeResponseHeaders(upstreamRes.headers, base, port)
        res.writeHead(statusCode, responseHeaders)
        upstreamRes.pipe(res)
        return
      }

      const chunks = []
      upstreamRes.on('data', chunk => {
        chunks.push(chunk)
      })
      upstreamRes.on('end', () => {
        const original = Buffer.concat(chunks)
        const decoded = decodePossiblyCompressed(original, upstreamRes.headers['content-encoding'])
        if (decoded === null) {
          const responseHeaders = sanitizeResponseHeaders(upstreamRes.headers, base, port)
          res.writeHead(statusCode, responseHeaders)
          res.end(original)
          return
        }
        const body = Buffer.from(injectedHtml(decoded.toString('utf8'), kind, base, webOrigin))
        const responseHeaders = sanitizeResponseHeaders(upstreamRes.headers, base, port)
        delete responseHeaders['content-encoding']
        delete responseHeaders['content-length']
        responseHeaders['content-length'] = String(body.length)
        responseHeaders['cache-control'] = 'no-store'
        res.writeHead(statusCode, responseHeaders)
        res.end(req.method === 'HEAD' ? undefined : body)
      })
      upstreamRes.on('error', () => {
        if (!res.headersSent) sendJson(res, 502, { error: 'The sidecar HTML response was interrupted.' })
        else res.destroy()
      })
    })

    upstream.on('error', error => {
      if (finished) return
      finished = true
      if (!res.headersSent) {
        if (acceptsHtml(req, relative)) writeFallback(req, res, manager, kind, title, base)
        else sendJson(res, 502, { error: `Cannot reach ${title} at 127.0.0.1:${port}: ${error.message}` })
      } else {
        res.destroy()
      }
    })
    res.on('close', () => {
      if (!res.writableEnded) upstream.destroy()
    })
    req.on('aborted', () => upstream.destroy())
    req.pipe(upstream)
  } catch (error) {
    if (!res.headersSent) sendJson(res, 502, { error: `Proxy request failed: ${error.message}` })
    else res.destroy()
  }
}

function writeRawHttpResponse(socket, statusCode, statusMessage, rawHeaders, body = Buffer.alloc(0)) {
  if (!socket.writable) return
  let head = `HTTP/1.1 ${statusCode} ${statusMessage || http.STATUS_CODES[statusCode] || 'Response'}\r\n`
  for (let i = 0; i < rawHeaders.length; i += 2) {
    head += `${rawHeaders[i]}: ${rawHeaders[i + 1]}\r\n`
  }
  if (!rawHeaders.some((name, index) => index % 2 === 0 && name.toLowerCase() === 'connection')) {
    head += 'Connection: close\r\n'
  }
  head += '\r\n'
  socket.write(head)
  if (body.length) socket.write(body)
}

/**
 * Install the exact upgrade route. DSH's upgrade table is exact-path only, so
 * the Device Hub's root-absolute `/mirror/ws` is reached through the bridge's
 * URL adapter at this prefixed path.
 */
function installDeviceHubUpgrade(webServer, manager) {
  const base = `${API_BASE}/device-hub`
  const tunnels = new Set()

  const closeAll = () => {
    for (const tunnel of [...tunnels]) {
      try { tunnel.client.destroy() } catch {}
      try { tunnel.upstream.destroy() } catch {}
      tunnels.delete(tunnel)
    }
  }
  const unregisterCloser = manager.registerCloser('device-hub', closeAll)

  const disposeUpgrade = webServer.registerUpgrade({
    path: `${base}/mirror/ws`,
    handler(req, socket, head) {
      socket.on('error', () => {})
      const url = parseRequestUrl(req)
      if (!url || url.pathname !== `${base}/mirror/ws`) {
        writeRawHttpResponse(socket, 404, 'Not Found', ['Content-Type', 'text/plain', 'Content-Length', '0'])
        socket.destroy()
        return
      }
      if (req.headers.upgrade?.toLowerCase() !== 'websocket') {
        writeRawHttpResponse(socket, 400, 'Bad Request', ['Content-Type', 'text/plain', 'Content-Length', '0'])
        socket.destroy()
        return
      }
      const sidecar = manager.get('device-hub')
      if (!sidecar || sidecar.state !== 'ready' || !Number.isInteger(sidecar.port)) {
        const body = Buffer.from('Device Hub is not ready.\n')
        writeRawHttpResponse(socket, 503, 'Service Unavailable', [
          'Content-Type', 'text/plain; charset=utf-8',
          'Content-Length', String(body.length),
          'Cache-Control', 'no-store',
          'Retry-After', '1',
        ], body)
        socket.destroy()
        return
      }

      const port = sidecar.port
      const headers = upstreamRequestHeaders(req, port, undefined, connectionTokens(req))
      headers.connection = 'Upgrade'
      headers.upgrade = 'websocket'

      const upstream = http.request({
        host: '127.0.0.1',
        port,
        method: 'GET',
        path: `${url.pathname.slice(base.length)}${url.search}`,
        headers,
        agent: false,
      })
      const tunnel = { client: socket, upstream: null }
      tunnels.add(tunnel)

      let settled = false
      const cleanup = () => {
        tunnels.delete(tunnel)
        try { upstream.destroy() } catch {}
        try { socket.destroy() } catch {}
      }
      socket.once('close', cleanup)
      socket.once('error', cleanup)

      upstream.once('upgrade', (upstreamRes, upstreamSocket, upstreamHead) => {
        if (settled) {
          upstreamSocket.destroy()
          return
        }
        settled = true
        tunnel.upstream = upstreamSocket
        upstreamSocket.on('error', cleanup)
        upstreamSocket.once('close', () => {
          try { socket.destroy() } catch {}
          tunnels.delete(tunnel)
        })

        let headLines = ''
        for (let i = 0; i < upstreamRes.rawHeaders.length; i += 2) {
          headLines += `${upstreamRes.rawHeaders[i]}: ${upstreamRes.rawHeaders[i + 1]}\r\n`
        }
        socket.write(`HTTP/1.1 101 Switching Protocols\r\n${headLines}\r\n`)
        if (upstreamHead?.length) socket.write(upstreamHead)
        if (head?.length) upstreamSocket.write(head)
        socket.pipe(upstreamSocket)
        upstreamSocket.pipe(socket)
      })

      upstream.once('response', upstreamRes => {
        // A non-101 answer (for example a sidecar 403) is forwarded verbatim so
        // browser tooling sees the actual status instead of a generic socket close.
        if (settled) {
          upstreamRes.resume()
          return
        }
        settled = true
        const chunks = []
        let bytes = 0
        upstreamRes.on('data', chunk => {
          bytes += chunk.length
          if (bytes <= 1024 * 1024) chunks.push(chunk)
        })
        upstreamRes.on('end', () => {
          const body = Buffer.concat(chunks)
          writeRawHttpResponse(
            socket,
            upstreamRes.statusCode ?? 502,
            upstreamRes.statusMessage,
            upstreamRes.rawHeaders,
            body,
          )
          socket.destroy()
          tunnels.delete(tunnel)
        })
        upstreamRes.on('error', cleanup)
      })

      upstream.once('error', error => {
        if (settled) return
        settled = true
        const body = Buffer.from(`Cannot connect to Device Hub at 127.0.0.1:${port}: ${error.message}\n`)
        writeRawHttpResponse(socket, 502, 'Bad Gateway', [
          'Content-Type', 'text/plain; charset=utf-8',
          'Content-Length', String(body.length),
          'Cache-Control', 'no-store',
        ], body)
        socket.destroy()
        tunnels.delete(tunnel)
      })
      upstream.end()
    },
  })

  return () => {
    closeAll()
    unregisterCloser()
    disposeUpgrade()
  }
}

/**
 * Mount everything that belongs to the Android plugin on the DSH Web carrier.
 * @param {any} webServer - `ctx.webServer` (or a minimal compatible stub in tests).
 * @param {import('./sidecars.js').SidecarManager} manager
 */
export function installAndroidRoutes(webServer, manager) {
  const disposers = []
  let closed = false
  const close = () => {
    if (closed) return
    closed = true
    for (const dispose of disposers.reverse()) {
      try { dispose() } catch {}
    }
  }

  try {
    disposers.push(webServer.register({
      kind: 'exact',
      path: `${API_BASE}/status`,
      handler(req, res) {
        if (req.method !== 'GET' && req.method !== 'HEAD') {
          sendJson(res, 405, { error: 'Method not allowed.' }, { allow: 'GET, HEAD' })
          return
        }
        if (!closed) sendJson(res, 200, manager.status())
      },
    }))

    for (const { id: kind, title } of KINDS) {
      for (const action of ['ensure', 'retry']) {
        disposers.push(webServer.register({
          kind: 'exact',
          path: `${API_BASE}/sidecars/${kind}/${action}`,
          handler(req, res) {
            if (req.method !== 'POST') {
              sendJson(res, 405, { error: 'Method not allowed.' }, { allow: 'POST' })
              return
            }
            req.resume()
            if (closed) {
              sendJson(res, 503, { error: 'Android CLI plugin is shutting down.' })
              return
            }
            const operation = action === 'retry' ? manager.retry(kind) : manager.ensure(kind)
            void operation.catch(error => {
              manager.log('warn', `${action} ${kind} failed: ${error instanceof Error ? error.message : String(error)}`)
            })
            sendJson(res, 202, {
              accepted: true,
              sidecar: manager.get(kind)?.snapshot() ?? { id: kind, title },
            })
          },
        }))
      }
    }

    for (const spec of KINDS) {
      disposers.push(webServer.register({
        kind: 'prefix',
        path: spec.base,
        handler(req, res) {
          if (closed) {
            sendJson(res, 503, { error: 'Android CLI plugin is shutting down.' })
            return
          }
          try {
            let webOrigin
            try { webOrigin = webServer.getOrigin?.() } catch {}
            proxyHttpRequest(req, res, manager, spec, webOrigin)
          } catch (error) {
            if (!res.headersSent) sendJson(res, 502, { error: `Proxy error: ${error.message}` })
            else res.destroy()
          }
        },
      }))
    }

    disposers.push(installDeviceHubUpgrade(webServer, manager))
  } catch (error) {
    close()
    throw error
  }

  return close
}
