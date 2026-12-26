(function () {
  'use strict'
  if (window.__dshAndroidBridgeInstalled) return
  window.__dshAndroidBridgeInstalled = true

  var script = document.currentScript
  var sidecar = (script && script.getAttribute('data-sidecar')) || (
    location.pathname.indexOf('/compose-preview/') >= 0 ? 'compose-preview' : 'device-hub'
  )
  var webOrigin = (script && script.getAttribute('data-dsh-origin')) || ''
  var mount = ''
  if (script) mount = script.getAttribute('data-mount') || ''
  try {
    if (!mount) mount = new URL(script.src).pathname.replace(/\/__dsh\/bridge\.js$/, '')
  } catch (error) {}
  if (!mount) return

  // The shipped builds use relative asset and API URLs but Compose Preview uses
  // root-absolute `/api/...` calls and Device Hub uses a root-absolute `/mirror/ws`
  // WebSocket. The prefix adapter is intentionally about those stable URL roots,
  // not minified variable names, so future sidecar bundles keep working.
  var rootPrefixes = sidecar === 'compose-preview' ? ['/api/'] : ['/api/', '/mirror/']

  function rewriteUrl(value) {
    var original = String(value)
    var url
    try {
      url = new URL(original, window.location.href)
    } catch (error) {
      return value
    }
    // In the Desktop custom-scheme document (dsh-app://app) the Device Hub
    // bundle's non-http fallback asks /api/status for the sidecar port and
    // builds ws://127.0.0.1:<sidecar-port>/mirror/ws directly. That socket
    // carries the custom-scheme Origin and no DSH Desktop credential. Route
    // the fallback through the Host HTTP proxy instead: Desktop's main process
    // authenticates ws://<Host>/ paths for its own document.
    if (sidecar === 'device-hub' && webOrigin
      && (url.protocol === 'ws:' || url.protocol === 'wss:')
      && (url.hostname === '127.0.0.1' || url.hostname === 'localhost')
      && url.pathname === '/mirror/ws') {
      try {
        var hostUrl = new URL(webOrigin)
        var proxied = new URL(mount + '/mirror/ws', hostUrl)
        proxied.protocol = hostUrl.protocol === 'https:' ? 'wss:' : 'ws:'
        proxied.search = url.search
        return proxied.href
      } catch (error) {}
    }
    // Compare hosts rather than origins so ws:// and http:// on this DSH origin
    // are both treated as local. Cross-origin, data:, and blob: URLs are untouched.
    if (url.host !== window.location.host) return value
    var pathname = url.pathname
    if (pathname === mount || pathname.indexOf(mount + '/') === 0) return value
    var matched = false
    for (var i = 0; i < rootPrefixes.length; i += 1) {
      var prefix = rootPrefixes[i]
      if (pathname === prefix.slice(0, -1) || pathname.indexOf(prefix) === 0) {
        matched = true
        break
      }
    }
    if (!matched) return value
    url.pathname = mount + pathname
    if (/^[a-z][a-z0-9+.-]*:/i.test(original)) return url.href
    return url.pathname + url.search + url.hash
  }

  var nativeFetch = window.fetch
  if (typeof nativeFetch === 'function') {
    window.fetch = function dshAndroidFetch(input, init) {
      try {
        if (typeof Request !== 'undefined' && input instanceof Request) {
          var nextUrl = rewriteUrl(input.url)
          if (nextUrl !== input.url) {
            try {
              input = new Request(nextUrl, input)
            } catch (error) {
              input = nextUrl
            }
          }
        } else {
          input = rewriteUrl(input)
        }
      } catch (error) {}
      return nativeFetch.call(this, input, init)
    }
  }

  if (typeof XMLHttpRequest !== 'undefined' && XMLHttpRequest.prototype) {
    var nativeOpen = XMLHttpRequest.prototype.open
    XMLHttpRequest.prototype.open = function dshAndroidOpen() {
      var args = Array.prototype.slice.call(arguments)
      if (args.length >= 2) {
        try { args[1] = rewriteUrl(args[1]) } catch (error) {}
      }
      return nativeOpen.apply(this, args)
    }
  }

  var NativeWebSocket = window.WebSocket
  if (typeof NativeWebSocket === 'function') {
    var AndroidWebSocket = function WebSocket(url, protocols) {
      var rewritten = rewriteUrl(url)
      if (protocols === undefined) return new NativeWebSocket(rewritten)
      return new NativeWebSocket(rewritten, protocols)
    }
    AndroidWebSocket.prototype = NativeWebSocket.prototype
    try {
      Object.defineProperties(AndroidWebSocket, {
        CONNECTING: { value: NativeWebSocket.CONNECTING },
        OPEN: { value: NativeWebSocket.OPEN },
        CLOSING: { value: NativeWebSocket.CLOSING },
        CLOSED: { value: NativeWebSocket.CLOSED },
      })
    } catch (error) {}
    window.WebSocket = AndroidWebSocket
  }

  // Compose Preview renders its PNGs with <img src="/api/image/...">. Those
  // attribute requests bypass fetch(), so rewrite connected image/video sources
  // as they enter the DOM (React sets src after the element is inserted).
  function rewriteAttribute(element, name) {
    if (!element || element.nodeType !== 1) return
    var value = element.getAttribute(name)
    if (!value) return
    var next = rewriteUrl(value)
    if (next !== value) element.setAttribute(name, next)
  }

  function scanNode(node) {
    if (!node || node.nodeType !== 1) return
    var tag = node.tagName
    if (tag === 'IMG' || tag === 'VIDEO' || tag === 'AUDIO' || tag === 'SOURCE') {
      rewriteAttribute(node, 'src')
    }
    if (node.querySelectorAll) {
      var nodes = node.querySelectorAll('img[src], video[src], audio[src], source[src]')
      for (var i = 0; i < nodes.length; i += 1) rewriteAttribute(nodes[i], 'src')
    }
  }

  if (typeof MutationObserver !== 'undefined'
    && typeof document !== 'undefined'
    && document.documentElement) {
    var observer = new MutationObserver(function (mutations) {
      for (var i = 0; i < mutations.length; i += 1) {
        var mutation = mutations[i]
        if (mutation.type === 'attributes') {
          rewriteAttribute(mutation.target, 'src')
        } else {
          for (var j = 0; j < mutation.addedNodes.length; j += 1) scanNode(mutation.addedNodes[j])
        }
      }
    })
    observer.observe(document.documentElement, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ['src'],
    })
    scanNode(document.documentElement)
  }
})()
