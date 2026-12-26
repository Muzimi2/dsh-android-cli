import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import http from 'node:http'
import { installAndroidRoutes } from '../lib/proxy.js'

class TestWebServer {
  constructor() {
    this.exact = new Map()
    this.prefix = new Map()
    this.upgrades = new Map()
    this.server = null
  }

  register(route) {
    const table = route.kind === 'exact' ? this.exact : this.prefix
    if (table.has(route.path)) throw new Error(`duplicate test route ${route.path}`)
    table.set(route.path, route.handler)
    return () => table.delete(route.path)
  }

  registerUpgrade(route) {
    if (this.upgrades.has(route.path)) throw new Error(`duplicate test upgrade ${route.path}`)
    this.upgrades.set(route.path, route.handler)
    return () => this.upgrades.delete(route.path)
  }

  async listen() {
    this.server = http.createServer((req, res) => {
      const pathname = new URL(req.url, 'http://test.local').pathname
      let handler = this.exact.get(pathname)
      if (!handler) {
        const prefix = [...this.prefix.keys()].filter(key => pathname.startsWith(key)).sort((a, b) => b.length - a.length)[0]
        handler = prefix === undefined ? undefined : this.prefix.get(prefix)
      }
      if (!handler) {
        res.writeHead(404).end()
        return
      }
      Promise.resolve().then(() => handler(req, res)).catch(error => {
        if (!res.headersSent) res.writeHead(502).end(String(error))
        else res.destroy()
      })
    })
    this.server.on('upgrade', (req, socket, head) => {
      const pathname = new URL(req.url, 'http://test.local').pathname
      const handler = this.upgrades.get(pathname)
      if (!handler) {
        socket.destroy()
        return
      }
      Promise.resolve().then(() => handler(req, socket, head)).catch(() => socket.destroy())
    })
    await new Promise(resolve => this.server.listen(0, '127.0.0.1', resolve))
    this.port = this.server.address().port
  }

  close() {
    this.server?.closeAllConnections?.()
    return new Promise(resolve => this.server?.close(resolve) ?? resolve())
  }
}

function snapshot(sidecar) {
  return {
    id: sidecar.id,
    title: sidecar.title,
    state: sidecar.state,
    stage: sidecar.state,
    port: sidecar.port,
    localUrl: sidecar.localUrl,
    proxyBase: sidecar.proxyBase,
    error: null,
    logTail: '',
  }
}

function fakeManager(ports) {
  const sidecars = {
    'device-hub': {
      id: 'device-hub',
      title: 'Android Device Hub',
      state: 'ready',
      port: ports.hub,
      localUrl: `http://127.0.0.1:${ports.hub}`,
      proxyBase: '/api/plugins/android/device-hub',
    },
    'compose-preview': {
      id: 'compose-preview',
      title: 'Android Compose Preview',
      state: 'ready',
      port: ports.preview,
      localUrl: `http://127.0.0.1:${ports.preview}`,
      proxyBase: '/api/plugins/android/compose-preview',
    },
  }
  const calls = []
  const closers = new Map()
  return {
    calls,
    disposed: false,
    androidCli: { found: true, path: 'C:/fake/android.exe', source: 'path' },
    adb: { found: true, path: 'C:/fake/adb.exe', source: 'path' },
    get(kind) {
      const sidecar = sidecars[kind]
      return sidecar ? { ...sidecar, snapshot: () => snapshot(sidecar) } : undefined
    },
    isReady(kind) { return sidecars[kind]?.state === 'ready' },
    status() {
      return {
        name: 'android-cli-plugin',
        updatedAt: Date.now(),
        cli: { android: this.androidCli, adb: this.adb },
        sidecars: Object.fromEntries(Object.entries(sidecars).map(([id, sidecar]) => [id, snapshot(sidecar)])),
      }
    },
    ensure(kind) { calls.push(`ensure:${kind}`); return Promise.resolve(true) },
    retry(kind) { calls.push(`retry:${kind}`); return Promise.resolve(true) },
    log() {},
    registerCloser(kind, closer) {
      if (!closers.has(kind)) closers.set(kind, new Set())
      closers.get(kind).add(closer)
      return () => closers.get(kind)?.delete(closer)
    },
    closeTunnels(kind) {
      for (const closer of [...(closers.get(kind) ?? [])]) closer()
    },
  }
}

const requests = []
const previewUpstream = http.createServer((req, res) => {
  requests.push({ url: req.url, method: req.method, headers: req.headers })
  if (req.url.startsWith('/api/session')) {
    const body = JSON.stringify({ session: { project_dir: '/tmp/app' } })
    res.writeHead(200, { 'content-type': 'application/json', 'content-length': Buffer.byteLength(body) })
    res.end(body)
    return
  }
  const body = '<!doctype html><html><head><link rel="stylesheet" href="preview.css"></head><body><div id="root"></div><script src="preview.bundle.js"></script></body></html>'
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'content-length': Buffer.byteLength(body) })
  res.end(body)
})
await new Promise(resolve => previewUpstream.listen(0, '127.0.0.1', resolve))
const previewPort = previewUpstream.address().port
const hubUpstream = http.createServer((req, res) => {
  const body = '<!doctype html><html><head><script src="hub.bundle.js"></script></head><body></body></html>'
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'content-length': Buffer.byteLength(body) })
  res.end(body)
})
await new Promise(resolve => hubUpstream.listen(0, '127.0.0.1', resolve))
const hubPort = hubUpstream.address().port

// A barebones WebSocket echo: complete the handshake, send one text frame, and
// record the headers the upstream actually received.
let upgradeHeaders = null
let upgradePath = null
const upgradeSockets = new Set()
hubUpstream.on('upgrade', (req, socket) => {
  console.log('ws stub upgrade', req.url, req.headers.origin)
  upgradeHeaders = req.headers
  upgradePath = req.url
  upgradeSockets.add(socket)
  socket.on('close', () => upgradeSockets.delete(socket))
  const key = req.headers['sec-websocket-key']
  const accept = createHash('sha1')
    .update(`${key}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`)
    .digest('base64')
  socket.write(
    'HTTP/1.1 101 Switching Protocols\r\n'
    + 'Upgrade: websocket\r\n'
    + 'Connection: Upgrade\r\n'
    + `Sec-WebSocket-Accept: ${accept}\r\n\r\n`,
  )
  socket.write(Buffer.from([0x81, 0x05, 0x68, 0x65, 0x6c, 0x6c, 0x6f]))
})
const manager = fakeManager({ preview: previewPort, hub: hubPort })
const web = new TestWebServer()
const disposeRoutes = installAndroidRoutes(web, manager)
await web.listen()
const base = `http://127.0.0.1:${web.port}`
const watchdog = setTimeout(() => {
  console.error('proxy smoke timed out')
  process.exit(2)
}, 12_000)

try {
  console.log('step: status')
  const statusResponse = await fetch(`${base}/api/plugins/android/status`)
  assert.equal(statusResponse.status, 200)
  assert.equal((await statusResponse.json()).sidecars['device-hub'].state, 'ready')

  console.log('step: compose HTML')
  const html = await fetch(`${base}/api/plugins/android/compose-preview/?conversationId=session-a`, {
    headers: {
      cookie: 'dsh-session=secret',
      origin: 'http://dsh.example',
      accept: 'text/html',
    },
  })
  assert.equal(html.status, 200)
  const htmlText = await html.text()
  assert.match(htmlText, /<base href="\/api\/plugins\/android\/compose-preview\/">/)
  assert.match(htmlText, /__dsh\/bridge\.js/)
  const pageRequest = requests.at(-1)
  assert.equal(pageRequest.url, '/?conversationId=session-a')
  assert.equal(pageRequest.headers['x-sidecar-conversation'], 'session-a')
  assert.equal(pageRequest.headers.origin, `http://127.0.0.1:${previewPort}`)
  assert.equal(pageRequest.headers.cookie, undefined)

  console.log('step: bridge')
  const bridge = await fetch(`${base}/api/plugins/android/device-hub/__dsh/bridge.js`)
  assert.equal(bridge.status, 200)
  assert.match(await bridge.text(), /__dshAndroidBridgeInstalled/)

  console.log('step: compose session')
  const sessionResponse = await fetch(`${base}/api/plugins/android/compose-preview/api/session?conversation=session-a`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      cookie: 'dsh-session=secret',
      origin: 'http://dsh.example',
    },
    body: JSON.stringify({ project_dir: '/tmp/app' }),
  })
  assert.equal(sessionResponse.status, 200)
  const apiRequest = requests.at(-1)
  assert.equal(apiRequest.url, '/api/session?conversation=session-a')
  assert.equal(apiRequest.headers['x-sidecar-conversation'], 'session-a')
  assert.equal(apiRequest.headers.origin, `http://127.0.0.1:${previewPort}`)
  assert.equal(apiRequest.headers.cookie, undefined)

  console.log('step: conflict')
  const conflict = await fetch(`${base}/api/plugins/android/compose-preview/api/session?conversation=session-a`, {
    headers: { 'x-sidecar-conversation': 'session-b' },
  })
  assert.equal(conflict.status, 400)

  console.log('step: ensure')
  const ensure = await fetch(`${base}/api/plugins/android/sidecars/compose-preview/ensure`, { method: 'POST' })
  assert.equal(ensure.status, 202)
  await new Promise(resolve => setTimeout(resolve, 0))
  assert.deepEqual(manager.calls, ['ensure:compose-preview'])

  console.log('step: hub HTML')
  const hubHtml = await fetch(`${base}/api/plugins/android/device-hub/`, { headers: { accept: 'text/html' } })
  assert.equal(hubHtml.status, 200)
  assert.match(await hubHtml.text(), /<base href="\/api\/plugins\/android\/device-hub\/">/)

  console.log('step: websocket')
  const wsResult = await new Promise((resolve, reject) => {
    const socket = new WebSocket(`ws://127.0.0.1:${web.port}/api/plugins/android/device-hub/mirror/ws`)
    const timer = setTimeout(() => reject(new Error('WebSocket proxy test timed out')), 5000)
    socket.addEventListener('message', event => {
      clearTimeout(timer)
      resolve(String(event.data))
      socket.close()
    })
    socket.addEventListener('error', event => {
      clearTimeout(timer)
      reject(event.error ?? new Error('WebSocket connection error'))
    })
  })
  assert.equal(wsResult, 'hello')
  assert.equal(upgradePath, '/mirror/ws')
  assert.equal(upgradeHeaders.origin, `http://127.0.0.1:${hubPort}`)
  assert.equal(upgradeHeaders.cookie, undefined)

  console.log('proxy smoke OK: status, HTML injection, bridge, header translation, conflict guard, ensure, and WebSocket tunnel')
} finally {
  clearTimeout(watchdog)
  console.log('cleanup: routes')
  disposeRoutes()
  console.log('cleanup: web')
  await web.close()
  console.log('cleanup: upstreams')
  for (const socket of upgradeSockets) socket.destroy()
  await Promise.all([previewUpstream, hubUpstream].map(server => {
    server.closeAllConnections?.()
    return new Promise(resolve => server.close(resolve))
  }))
  console.log('cleanup: done')
}
