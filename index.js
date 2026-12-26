import z from '@deepseek-ai/schemastery'
import { installAndroidRoutes } from './lib/proxy.js'
import { registerRuntimeContext, registerSkills } from './lib/skills.js'
import { SidecarManager } from './lib/sidecars.js'

export const name = 'dsh-android-cli'

/** Loader-row configuration; users normally need to change nothing. */
export const Config = z.object({
  autoStart: z.boolean().default(true),
  cliPath: z.string().default(''),
})

/**
 * Host half:
 * - owns the two official Android CLI sidecar processes;
 * - publishes their loopback ports to Agent runtime context;
 * - mounts same-origin HTTP/WebSocket routes when DSH Web is present;
 * - registers the three Android CLI skills when a skill registry is present.
 *
 * Every resource is owned by the plugin fiber. Optional services are reached
 * through `ctx.inject` so headless profiles still load without the web carrier
 * or the skills service.
 */
export function apply(ctx, config) {
  const manager = new SidecarManager({
    autoStart: config?.autoStart !== false,
    cliPath: config?.cliPath ?? '',
    logger: ctx.logger ?? console,
  })

  ctx.effect(() => {
    manager.installExitGuard()
    if (config?.autoStart !== false) {
      void manager.startAll().catch(error => {
        manager.log('error', `startAll failed: ${error instanceof Error ? error.message : String(error)}`)
      })
    } else {
      manager.refreshCli()
    }
    return () => manager.dispose()
  }, 'android-cli: sidecar processes')

  ctx.inject(['skills'], skillCtx => skillCtx.effect(
    () => registerSkills(skillCtx),
    'android-cli: skills',
  ))

  ctx.inject(['systemPrompt'], promptCtx => promptCtx.effect(
    () => registerRuntimeContext(promptCtx, manager, () => {
      try {
        return ctx.get('webServer')?.getOrigin?.()
      } catch {
        return undefined
      }
    }),
    'android-cli: agent runtime context',
  ))

  ctx.inject(['webServer'], webCtx => webCtx.effect(
    () => installAndroidRoutes(webCtx.webServer, manager),
    'android-cli: same-origin routes',
  ))
}
