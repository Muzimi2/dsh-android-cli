import { SidecarManager } from '../lib/sidecars.js'

const manager = new SidecarManager({ autoStart: true, logger: console })
manager.installExitGuard()

function summary() {
  const status = manager.status()
  return Object.fromEntries(Object.entries(status.sidecars).map(([id, sidecar]) => [id, {
    state: sidecar.state,
    stage: sidecar.stage,
    port: sidecar.port,
    error: sidecar.error,
    logTail: sidecar.logTail.slice(-400),
  }]))
}

let code = 1
try {
  await manager.startAll()
  const deadline = Date.now() + 60_000
  while (Date.now() < deadline) {
    const status = manager.status()
    if (Object.values(status.sidecars).every(sidecar => sidecar.state === 'ready')) break
    if (Object.values(status.sidecars).some(sidecar => sidecar.state === 'failed')) break
    await new Promise(resolve => setTimeout(resolve, 500))
  }
  console.log(JSON.stringify(summary(), null, 2))
  for (const [id, sidecar] of Object.entries(manager.status().sidecars)) {
    if (sidecar.state !== 'ready') continue
    const response = await fetch(`${sidecar.localUrl}/api/status`)
    console.log(id, response.status, (await response.text()).slice(0, 300))
  }
  code = Object.values(manager.status().sidecars).every(sidecar => sidecar.state === 'ready') ? 0 : 1
} catch (error) {
  console.error(error)
} finally {
  await manager.dispose()
  console.log('after dispose', JSON.stringify(summary(), null, 2))
}
process.exit(code)
