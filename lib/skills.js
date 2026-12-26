import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const PACKAGE_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const SKILL_NAMES = ['android-cli', 'android-device-hub', 'compose-preview']
const INSTALL_URL = 'https://goo.gle/android-cli'

function stripFrontMatter(text) {
  const match = /^---\s*\r?\n([\s\S]*?)\r?\n---\s*\r?\n([\s\S]*)$/.exec(text)
  if (!match) return { meta: {}, body: text }
  const meta = {}
  for (const rawLine of match[1].split(/\r?\n/)) {
    const line = rawLine.trim()
    const colon = line.indexOf(':')
    if (colon <= 0) continue
    const key = line.slice(0, colon).trim()
    const value = line.slice(colon + 1).trim()
    if (!['name', 'description', 'whenToUse', 'when_to_use'].includes(key)) continue
    meta[key === 'when_to_use' ? 'whenToUse' : key] = value
  }
  return { meta, body: match[2].trim() }
}

/**
 * Load the three skills from bundle-local directories. The DSH registry serves
 * their bodies on demand; each directory is the resource base for references.
 */
export function loadSkillDefinitions() {
  const skills = []
  for (const name of SKILL_NAMES) {
    const directory = path.join(PACKAGE_DIR, 'skills', name)
    const file = path.join(directory, 'SKILL.md')
    const source = fs.readFileSync(file, 'utf8')
    const { meta, body } = stripFrontMatter(source)
    if (meta.name && meta.name !== name) {
      throw new Error(`Skill ${file} declares name "${meta.name}" but lives in skills/${name}`)
    }
    if (!meta.description) {
      throw new Error(`Skill ${file} has no frontmatter description`)
    }
    skills.push({
      name,
      description: meta.description,
      ...(meta.whenToUse ? { whenToUse: meta.whenToUse } : {}),
      content: body,
      path: file,
      resourceBase: { kind: 'directory', path: directory },
      source: 'bundled',
    })
  }
  return skills
}

export function registerSkills(ctx) {
  const disposers = loadSkillDefinitions().map(skill => ctx.skills.register(skill))
  return () => {
    for (const dispose of disposers.reverse()) {
      try { dispose() } catch {}
    }
  }
}

function stateText(sidecar) {
  if (!sidecar) return 'not configured'
  if (sidecar.state === 'ready' && sidecar.localUrl) {
    return `ready at ${sidecar.localUrl} (DSH proxy path ${sidecar.proxyBase}/)`
  }
  const reason = sidecar.error?.code ? `, ${sidecar.error.code}` : ''
  return `${sidecar.state}${sidecar.stage && sidecar.stage !== sidecar.state ? ` (${sidecar.stage})` : ''}${reason}`
}

/**
 * A small per-step context, not a system-prompt section: ports change whenever a
 * sidecar restarts, and the current session id differs between conversations.
 */
export function formatRuntimeContext(manager, session, dshOrigin) {
  const status = manager.status()
  const android = status.cli.android
  const adb = status.cli.adb
  const sessionId = session?.id ?? 'unknown'
  const hub = status.sidecars['device-hub']
  const preview = status.sidecars['compose-preview']
  const lines = [
    'Android CLI sidecars (managed by the DSH Android CLI plugin):',
    `- Current DSH session id: ${sessionId}`,
    `- android executable: ${android.found ? `${android.path} (${android.source})` : `not found; install from ${INSTALL_URL} or set the plugin cliPath`}`,
    `- adb executable: ${adb.found ? `${adb.path} (${adb.source})` : 'not found; check PATH, ANDROID_HOME/platform-tools and ANDROID_SDK_ROOT/platform-tools'}`,
    `- Android Device Hub: ${stateText(hub)}; open it from the DSH right-sidebar Android Device Hub tab.`,
    `- Android Compose Preview: ${stateText(preview)}; open it from the DSH right-sidebar Android Compose Preview tab.`,
    `- Compose Preview HTTP API: use the local URL above and always send the header "X-Sidecar-Conversation: ${sessionId}" on /api/session, /api/render and /api/state.`,
    '- Do not look for Antigravity/Jetski logs to find a port; use this context. Ports can change after a sidecar retry.',
  ]
  if (dshOrigin) lines.push(`- DSH Web origin: ${dshOrigin}`)
  return lines.join('\n')
}

export function registerRuntimeContext(ctx, manager, getOrigin) {
  return ctx.systemPrompt.context({
    name: 'android-cli-sidecars',
    order: 230,
    text: ({ session }) => {
      let origin
      try { origin = getOrigin?.() } catch {}
      return formatRuntimeContext(manager, session, origin)
    },
  })
}

export const skillTestHooks = {
  stripFrontMatter,
  formatRuntimeContext,
}
