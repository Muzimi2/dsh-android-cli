import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'

const source = readFileSync(new URL('../assets/bridge.js', import.meta.url), 'utf8')

function loadBridge({ pageUrl, scriptUrl, attrs, withObserver = false }) {
  const calls = []
  let lastObserver = null
  class NativeWebSocket {
    static CONNECTING = 0
    static OPEN = 1
    static CLOSING = 2
    static CLOSED = 3
    constructor(url, protocols) {
      this.url = url
      this.protocols = protocols
      calls.push({ kind: 'websocket', url })
    }
  }
  class FakeXHR {
    open(method, url) {
      this.method = method
      this.url = url
      calls.push({ kind: 'xhr', method, url })
    }
  }
  const sandbox = {
    console,
    URL,
    URLSearchParams,
    Request,
    Response,
    Headers,
    fetch(input, init) {
      const url = typeof input === 'string' || input instanceof URL
        ? String(input)
        : input instanceof Request ? input.url : String(input)
      calls.push({ kind: 'fetch', url })
      return Promise.resolve(new Response('ok'))
    },
    WebSocket: NativeWebSocket,
    XMLHttpRequest: FakeXHR,
    location: new URL(pageUrl),
  }
  sandbox.window = sandbox
  sandbox.document = {
    currentScript: {
      src: scriptUrl,
      getAttribute(name) { return attrs[name] ?? null },
    },
  }
  if (withObserver) {
    sandbox.MutationObserver = class {
      constructor(callback) {
        this.callback = callback
        lastObserver = this
      }
      observe() {}
    }
    sandbox.document.documentElement = {
      nodeType: 1,
      querySelectorAll() { return [] },
    }
  }
  vm.createContext(sandbox)
  vm.runInContext(source, sandbox)
  return { sandbox, calls, NativeWebSocket, FakeXHR, getObserver: () => lastObserver }
}

{
  const { getObserver } = loadBridge({
    pageUrl: 'https://dsh.example/api/plugins/android/compose-preview/',
    scriptUrl: 'https://dsh.example/api/plugins/android/compose-preview/__dsh/bridge.js',
    attrs: {
      'data-sidecar': 'compose-preview',
      'data-mount': '/api/plugins/android/compose-preview',
      'data-dsh-origin': 'https://dsh.example',
    },
    withObserver: true,
  })
  const attrs = { src: '/api/image/0/0?conversation=session-a' }
  const image = {
    nodeType: 1,
    tagName: 'IMG',
    getAttribute(name) { return attrs[name] ?? null },
    setAttribute(name, value) { attrs[name] = value },
    querySelectorAll() { return [] },
  }
  getObserver().callback([{ type: 'childList', addedNodes: [image] }])
  assert.equal(attrs.src, '/api/plugins/android/compose-preview/api/image/0/0?conversation=session-a')
}

{
  const { sandbox, calls, FakeXHR } = loadBridge({
    pageUrl: 'https://dsh.example/api/plugins/android/compose-preview/?conversationId=session-a',
    scriptUrl: 'https://dsh.example/api/plugins/android/compose-preview/__dsh/bridge.js',
    attrs: {
      'data-sidecar': 'compose-preview',
      'data-mount': '/api/plugins/android/compose-preview',
      'data-dsh-origin': 'https://dsh.example',
    },
  })
  await sandbox.fetch('/api/session?conversation=session-a')
  await sandbox.fetch('api/status')
  await sandbox.fetch('https://dsh.example/api/state?conversation=session-a')
  assert.deepEqual(calls.map(call => call.url), [
    '/api/plugins/android/compose-preview/api/session?conversation=session-a',
    'api/status',
    'https://dsh.example/api/plugins/android/compose-preview/api/state?conversation=session-a',
  ])
  const xhr = new FakeXHR()
  xhr.open('GET', '/api/status')
  assert.equal(xhr.url, '/api/plugins/android/compose-preview/api/status')
}

{
  const { sandbox, calls } = loadBridge({
    pageUrl: 'https://dsh.example/api/plugins/android/device-hub/',
    scriptUrl: 'https://dsh.example/api/plugins/android/device-hub/__dsh/bridge.js',
    attrs: {
      'data-sidecar': 'device-hub',
      'data-mount': '/api/plugins/android/device-hub',
      'data-dsh-origin': 'https://dsh.example',
    },
  })
  await sandbox.fetch('api/devices')
  await sandbox.fetch('/api/devices')
  new sandbox.WebSocket('wss://dsh.example/mirror/ws')
  new sandbox.WebSocket('ws://127.0.0.1:5555/mirror/ws')
  assert.equal(calls[0].url, 'api/devices')
  assert.equal(calls[1].url, '/api/plugins/android/device-hub/api/devices')
  assert.equal(calls[2].url, 'wss://dsh.example/api/plugins/android/device-hub/mirror/ws')
  assert.equal(calls[3].url, 'wss://dsh.example/api/plugins/android/device-hub/mirror/ws')
}

{
  const { sandbox, calls } = loadBridge({
    pageUrl: 'dsh-app://app/api/plugins/android/device-hub/',
    scriptUrl: 'dsh-app://app/api/plugins/android/device-hub/__dsh/bridge.js',
    attrs: {
      'data-sidecar': 'device-hub',
      'data-mount': '/api/plugins/android/device-hub',
      'data-dsh-origin': 'http://127.0.0.1:10572',
    },
  })
  await sandbox.fetch('/api/devices')
  await sandbox.fetch('api/status')
  new sandbox.WebSocket('ws://127.0.0.1:5555/mirror/ws')
  assert.equal(calls[0].url, '/api/plugins/android/device-hub/api/devices')
  assert.equal(calls[1].url, 'api/status')
  assert.equal(calls[2].url, 'ws://127.0.0.1:10572/api/plugins/android/device-hub/mirror/ws')
}

console.log('bridge smoke OK: prefix mount, root-API rewrite, ws rewrite, and Desktop custom-scheme fallback')
