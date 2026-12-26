import { spawn, spawnSync } from 'node:child_process'
import http from 'node:http'
import { createServer } from 'node:net'
import { resolveAdb, resolveAndroidCli } from './cli.js'

export const API_BASE = '/api/plugins/android'
export const SIDECAR_BASES = {
  'device-hub': `${API_BASE}/device-hub`,
  'compose-preview': `${API_BASE}/compose-preview`,
}

const PORT_ENV = 'ANTIGRAVITY_SIDECAR_WEB_PORT'
const MAX_LOG_CHARS = 16000
const STATUS_POLL_MS = 500
const SHUTDOWN_GRACE_MS = 5000

const SPECS = [
  {
    id: 'device-hub',
    title: 'Android Device Hub',
    extraEnv: {},
  },
  {
    id: 'compose-preview',
    title: 'Android Compose Preview',
    extraEnv: { ANDROID_CLI_PREVIEW: '1' },
  },
]

function delay(ms) {
  return new Promise(resolve => setTimeout(resolve, ms))
}

function stripAnsi(value) {
  // CSI sequences, OSC sequences, and the single-character escapes used by status UIs.
  return String(value)
    .replace(/\u001b\][^\u0007]*(?:\u0007|\u001b\\)/g, '')
    .replace(/\u001b\[[0-?]*[ -/]*[@-~]/g, '')
    .replace(/\r/g, '')
}

function errorMessage(error) {
  return error instanceof Error ? error.message : String(error)
}

async function allocateLoopbackPort() {
  return new Promise((resolve, reject) => {
    const server = createServer()
    server.once('error', reject)
    server.listen(0, '127.0.0.1', () => {
      const address = server.address()
      const port = address && typeof address === 'object' ? address.port : 0
      server.close(error => {
        if (error) reject(error)
        else resolve(port)
      })
    })
  })
}

/**
 * A short, bounded probe. Requiring the documented `status: "ok"` envelope avoids
 * mistaking an unrelated listener that raced onto the allocated port for a sidecar.
 */
function probeStatus(port, timeoutMs = 1200) {
  return new Promise(resolve => {
    let settled = false
    const finish = value => {
      if (settled) return
      settled = true
      resolve(value)
    }
    let request
    try {
      request = http.get({
        host: '127.0.0.1',
        port,
        path: '/api/status',
        timeout: timeoutMs,
        headers: { accept: 'application/json', 'accept-encoding': 'identity' },
      }, response => {
        let body = ''
        response.setEncoding('utf8')
        response.on('data', chunk => {
          if (body.length < 20000) body += chunk
        })
        response.on('end', () => {
          if (response.statusCode !== 200) return finish(false)
          try {
            const parsed = JSON.parse(body)
            finish(Boolean(parsed && parsed.status === 'ok'))
          } catch {
            finish(false)
          }
        })
        response.on('error', () => finish(false))
      })
    } catch {
      finish(false)
      return
    }
    request.on('timeout', () => {
      request.destroy()
      finish(false)
    })
    request.on('error', () => finish(false))
  })
}

function waitForExit(child, timeoutMs) {
  if (child.exitCode !== null || child.signalCode !== null) return Promise.resolve(true)
  return new Promise(resolve => {
    let settled = false
    const onExit = () => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      resolve(true)
    }
    const timer = setTimeout(() => {
      if (settled) return
      settled = true
      child.removeListener('exit', onExit)
      resolve(false)
    }, timeoutMs)
    child.once('exit', onExit)
  })
}

function runTaskkill(pid, force) {
  return new Promise(resolve => {
    if (!Number.isInteger(pid)) {
      resolve(null)
      return
    }
    let child
    try {
      child = spawn('taskkill', [
        '/PID', String(pid), '/T', ...(force ? ['/F'] : []),
      ], { windowsHide: true, stdio: 'ignore' })
    } catch {
      resolve(null)
      return
    }
    child.once('error', () => resolve(null))
    child.once('exit', code => resolve(code))
  })
}

async function terminateProcessTree(child) {
  if (!child) return true
  if (child.exitCode !== null || child.signalCode !== null) return true
  const pid = child.pid
  if (!Number.isInteger(pid)) return false

  if (process.platform === 'win32') {
    // Windows has no POSIX SIGTERM for a console process. `taskkill /T` asks the
    // tree to close, and a failed no-force attempt is followed by the tree-wide
    // forced kill that guarantees no Java/CLI children are left behind.
    const gracefulCode = await runTaskkill(pid, false)
    let exited = false
    if (gracefulCode === 0) {
      exited = await waitForExit(child, SHUTDOWN_GRACE_MS)
    }
    if (!exited) {
      await runTaskkill(pid, true)
      exited = await waitForExit(child, 2500)
    }
    if (!exited) {
      try { child.kill('SIGKILL') } catch {}
      exited = await waitForExit(child, 1000)
    }
    return exited
  }

  try {
    process.kill(-pid, 'SIGTERM')
  } catch {
    try { child.kill('SIGTERM') } catch {}
  }
  let exited = await waitForExit(child, SHUTDOWN_GRACE_MS)
  if (!exited) {
    try {
      process.kill(-pid, 'SIGKILL')
    } catch {
      try { child.kill('SIGKILL') } catch {}
    }
    exited = await waitForExit(child, 1500)
  }
  return exited
}

class ManagedSidecar {
  constructor(manager, spec) {
    this.manager = manager
    this.id = spec.id
    this.title = spec.title
    this.extraEnv = spec.extraEnv
    this.proxyBase = SIDECAR_BASES[spec.id]
    this.state = 'idle'
    this.stage = 'idle'
    this.error = null
    this.port = null
    this.localUrl = null
    this.startedAt = null
    this.readyAt = null
    this.updatedAt = Date.now()
    this.exitCode = null
    this.signal = null
    this.logText = ''
    this.child = null
    this.pollGeneration = 0
    this.expectedStop = false
    this.queue = Promise.resolve()
  }

  snapshot() {
    return {
      id: this.id,
      title: this.title,
      state: this.state,
      stage: this.stage,
      port: this.port,
      localUrl: this.localUrl,
      proxyBase: this.proxyBase,
      pid: this.child?.pid ?? null,
      startedAt: this.startedAt,
      readyAt: this.readyAt,
      updatedAt: this.updatedAt,
      exitCode: this.exitCode,
      signal: this.signal,
      error: this.error,
      logTail: this.logText.slice(-6000),
    }
  }

  enqueue(operation) {
    const run = this.queue.then(operation, operation)
    this.queue = run.catch(() => {})
    return run
  }

  ensure() {
    return this.enqueue(() => this.ensureNow())
  }

  retry() {
    return this.enqueue(() => this.retryNow())
  }

  stop(reason = 'dispose') {
    return this.enqueue(() => this.stopNow(reason))
  }

  async ensureNow() {
    if (this.manager.disposed) return false
    if (this.child || ['starting', 'ready', 'stopping', 'failed'].includes(this.state)) return false
    if (this.state === 'idle' || this.state === 'stopped') {
      await this.startNow()
      return this.state === 'starting' || this.state === 'ready'
    }
    return false
  }

  async retryNow() {
    if (this.manager.disposed) return false
    await this.stopNow('retry')
    if (this.manager.disposed) return false
    this.error = null
    this.exitCode = null
    this.signal = null
    this.state = 'idle'
    this.stage = 'idle'
    this.updatedAt = Date.now()
    await this.startNow()
    return this.state === 'starting' || this.state === 'ready'
  }

  async startNow() {
    if (this.manager.disposed || this.child) return
    this.pollGeneration += 1
    const generation = this.pollGeneration
    this.expectedStop = false
    this.error = null
    this.exitCode = null
    this.signal = null
    this.logText = ''
    this.port = null
    this.localUrl = null
    this.readyAt = null
    this.startedAt = Date.now()
    this.updatedAt = Date.now()
    this.state = 'starting'
    this.stage = 'resolving'

    this.manager.refreshCli()
    const cli = this.manager.androidCli
    if (!cli?.found) {
      this.fail(
        cli?.source === 'config' ? 'cli-path-invalid' : 'cli-missing',
        cli?.error ?? 'Android CLI was not found.',
      )
      return
    }

    this.stage = 'starting'
    this.updatedAt = Date.now()

    let port
    try {
      port = await allocateLoopbackPort()
    } catch (error) {
      this.fail('port-allocation-failed', `Cannot allocate a loopback port: ${errorMessage(error)}`)
      return
    }
    if (this.manager.disposed || generation !== this.pollGeneration) return

    this.port = port
    this.localUrl = `http://127.0.0.1:${port}`
    this.stage = 'launching'
    this.updatedAt = Date.now()

    const env = {
      ...process.env,
      ANDROID_CLI_SIDECAR: '1',
      [PORT_ENV]: String(port),
      ...this.extraEnv,
      NO_COLOR: '1',
    }

    let child
    try {
      child = spawn(cli.path, ['sidecar', 'run', this.id], {
        env,
        stdio: ['ignore', 'pipe', 'pipe'],
        windowsHide: true,
        detached: process.platform !== 'win32',
      })
    } catch (error) {
      this.fail('spawn-failed', `Cannot start ${cli.path}: ${errorMessage(error)}`)
      return
    }

    this.child = child
    this.updatedAt = Date.now()
    this.manager.log('info', `starting ${this.title} on 127.0.0.1:${port} with ${cli.path}`)

    let pendingLine = ''
    const append = chunk => {
      const text = stripAnsi(chunk)
      this.logText = (this.logText + text).slice(-MAX_LOG_CHARS)
      pendingLine = (pendingLine + text).slice(-2000)
      if (this.stage !== 'preparing-pack'
        && /(?:download|downloading|fetching|extract|prepar)/i.test(pendingLine)
        && /pack/i.test(pendingLine)) {
        this.stage = 'preparing-pack'
        this.updatedAt = Date.now()
      }
      this.updatedAt = Date.now()
    }
    child.stdout?.on('data', append)
    child.stderr?.on('data', append)

    child.once('error', error => {
      if (this.child !== child) return
      this.child = null
      this.pollGeneration += 1
      this.fail(
        error?.code === 'ENOENT' ? 'cli-missing' : 'spawn-failed',
        error?.code === 'ENOENT'
          ? `The Android CLI executable disappeared before it could run: ${cli.path}`
          : `Cannot start the Android CLI: ${errorMessage(error)}`,
      )
    })

    child.once('exit', (code, signal) => {
      if (this.child !== child) return
      this.child = null
      this.pollGeneration += 1
      this.exitCode = code
      this.signal = signal
      this.updatedAt = Date.now()
      if (this.expectedStop || this.manager.disposed) return

      if (code === 2 && /is not a valid command/i.test(this.logText)) {
        this.fail(
          'cli-outdated',
          'This Android CLI version does not support `sidecar run`. Update the CLI and click Retry.',
          { exitCode: code, signal },
        )
        return
      }
      const suffix = signal ? ` (signal ${signal})` : ''
      this.fail(
        'exited',
        `${this.title} exited with code ${code ?? 'null'}${suffix}.`,
        { exitCode: code, signal },
      )
    })

    void this.pollReady(port, child, generation)
  }

  async pollReady(port, child, generation) {
    try {
      while (!this.manager.disposed
        && this.child === child
        && this.pollGeneration === generation) {
        if (await probeStatus(port)) {
          if (this.manager.disposed
            || this.child !== child
            || this.pollGeneration !== generation) return
          this.state = 'ready'
          this.stage = 'ready'
          this.readyAt = Date.now()
          this.updatedAt = Date.now()
          this.error = null
          this.manager.log('info', `${this.title} is ready on ${this.localUrl}`)
          return
        }
        if (this.stage === 'launching' && /API|listening/i.test(this.logText)) {
          // The probe above is authoritative; this branch only reflects progress
          // in the UI when a startup banner arrives before /api/status is answerable.
          this.stage = 'starting'
        }
        await delay(STATUS_POLL_MS)
      }
    } catch (error) {
      if (this.child === child && !this.manager.disposed) {
        this.fail('readiness-probe-failed', `Cannot probe ${this.localUrl}: ${errorMessage(error)}`)
      }
    }
  }

  async stopNow(reason) {
    this.pollGeneration += 1
    const child = this.child
    this.expectedStop = true
    this.child = null
    this.manager.closeTunnels(this.id)

    if (child) {
      this.state = 'stopping'
      this.stage = 'stopping'
      this.updatedAt = Date.now()
      const exited = await terminateProcessTree(child)
      if (!exited && !this.manager.disposed) {
        this.manager.log('warn', `${this.title} did not exit after the forced process-tree termination`)
      }
    }

    this.state = 'stopped'
    this.stage = 'stopped'
    this.port = null
    this.localUrl = null
    this.updatedAt = Date.now()
    if (reason !== 'dispose') this.manager.log('info', `${this.title} stopped (${reason})`)
    return true
  }

  fail(code, message, extra = {}) {
    this.pollGeneration += 1
    this.state = 'failed'
    this.stage = 'failed'
    this.error = { code, message, ...extra }
    this.updatedAt = Date.now()
    this.manager.closeTunnels(this.id)
    this.manager.log('warn', `${this.title}: ${message}`)
  }

  killSyncForExit() {
    const child = this.child
    const pid = child?.pid
    if (!child || !Number.isInteger(pid)) return
    if (process.platform === 'win32') {
      try {
        spawnSync('taskkill', ['/PID', String(pid), '/T', '/F'], {
          windowsHide: true,
          stdio: 'ignore',
        })
      } catch {}
      return
    }
    try {
      process.kill(-pid, 'SIGKILL')
    } catch {
      try { child.kill('SIGKILL') } catch {}
    }
  }
}

/**
 * Owns both sidecar processes, their status snapshots, the bounded Agent context
 * values, proxy-connection closers, and process-exit cleanup.
 */
export class SidecarManager {
  constructor({ autoStart = true, cliPath = '', logger } = {}) {
    this.autoStart = autoStart
    this.cliPath = cliPath
    this.logger = logger
    this.disposed = false
    this.disposePromise = null
    this.androidCli = null
    this.adb = null
    this.sidecars = new Map(SPECS.map(spec => [spec.id, new ManagedSidecar(this, spec)]))
    this.closers = new Map()
    this.exitHandler = null
    this.refreshCli()
  }

  refreshCli() {
    this.androidCli = resolveAndroidCli({ cliPath: this.cliPath })
    this.adb = resolveAdb()
    return { android: this.androidCli, adb: this.adb }
  }

  log(level, message) {
    try {
      const logger = this.logger ?? console
      const fn = logger[level] ?? logger.info ?? logger.log ?? console.log
      fn.call(logger, `[android-cli] ${message}`)
    } catch {
      // Logging must never turn a healthy sidecar into a failed plugin.
    }
  }

  get(kind) {
    return this.sidecars.get(kind)
  }

  isReady(kind) {
    return this.sidecars.get(kind)?.state === 'ready'
  }

  registerCloser(kind, closer) {
    let set = this.closers.get(kind)
    if (!set) {
      set = new Set()
      this.closers.set(kind, set)
    }
    set.add(closer)
    return () => { set.delete(closer) }
  }

  closeTunnels(kind) {
    const set = this.closers.get(kind)
    if (!set) return
    for (const closer of [...set]) {
      try { closer() } catch {}
    }
  }

  installExitGuard() {
    if (this.exitHandler) return
    this.exitHandler = () => {
      for (const sidecar of this.sidecars.values()) sidecar.killSyncForExit()
    }
    process.once('exit', this.exitHandler)
  }

  async startAll() {
    if (this.disposed) return
    await Promise.all([...this.sidecars.values()].map(sidecar => sidecar.ensure()))
  }

  ensure(kind) {
    const sidecar = this.sidecars.get(kind)
    if (!sidecar || this.disposed) return Promise.resolve(false)
    return sidecar.ensure()
  }

  retry(kind) {
    const sidecar = this.sidecars.get(kind)
    if (!sidecar || this.disposed) return Promise.resolve(false)
    return sidecar.retry()
  }

  status() {
    const android = this.androidCli ?? resolveAndroidCli({ cliPath: this.cliPath })
    const adb = this.adb ?? resolveAdb()
    return {
      name: 'android-cli-plugin',
      updatedAt: Date.now(),
      cli: { android, adb },
      sidecars: Object.fromEntries([...this.sidecars].map(([id, sidecar]) => [id, sidecar.snapshot()])),
    }
  }

  dispose() {
    if (this.disposePromise) return this.disposePromise
    this.disposed = true
    if (this.exitHandler) {
      process.removeListener('exit', this.exitHandler)
      this.exitHandler = null
    }
    this.disposePromise = Promise.all([...this.sidecars.values()].map(sidecar => (
      sidecar.stop('dispose').catch(error => {
        this.log('warn', `failed to stop ${sidecar.id} during disposal: ${errorMessage(error)}`)
      })
    ))).then(() => undefined)
    return this.disposePromise
  }
}

export const sidecarTestHooks = {
  allocateLoopbackPort,
  probeStatus,
  stripAnsi,
  terminateProcessTree,
}
