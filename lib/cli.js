import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

/** The executable name for the Android CLI launcher on this platform. */
export function androidExecutableName(platform = process.platform) {
  return platform === 'win32' ? 'android.exe' : 'android'
}

/** The executable name for adb on this platform. */
export function adbExecutableName(platform = process.platform) {
  return platform === 'win32' ? 'adb.exe' : 'adb'
}

function expandHome(value, home) {
  if (value === '~') return home
  if (value.startsWith('~/') || value.startsWith('~\\')) return path.join(home, value.slice(2))
  return value
}

function isFile(file) {
  try {
    return fs.statSync(file).isFile()
  } catch {
    return false
  }
}

function isExecutable(file, platform) {
  if (!isFile(file)) return false
  if (platform === 'win32') return true
  try {
    fs.accessSync(file, fs.constants.X_OK)
    return true
  } catch {
    return false
  }
}

/** PATH entries from an environment object, accepting Windows' Path spelling. */
export function pathEntries(env = process.env) {
  const raw = env.PATH ?? env.Path ?? ''
  return raw.split(path.delimiter).map(part => part.trim()).filter(Boolean)
}

/** Installer default paths, in the same order as the Antigravity launcher. */
export function installedCliPaths({
  platform = process.platform,
  home = os.homedir(),
} = {}) {
  if (platform === 'win32') {
    return [
      path.join(home, 'AppData', 'AndroidCLI', 'android.exe'),
      path.join(home, 'AppData', 'Local', 'AndroidCLI', 'android.exe'),
    ]
  }
  return [
    path.join(home, '.local', 'bin', 'android'),
    path.join(home, '.android-cli', 'bin', 'android'),
  ]
}

function searchPath(names, { env, platform }) {
  for (const dir of pathEntries(env)) {
    for (const name of names) {
      const candidate = path.join(dir, name)
      if (isExecutable(candidate, platform)) return candidate
    }
  }
  return undefined
}

/**
 * Resolve the official `android` launcher.
 *
 * Order:
 *   1. an explicit cliPath (for users whose CLI lives outside PATH and fallback locations)
 *   2. the PATH entry
 *   3. installer-default locations
 *
 * The CLI tasks that call the launcher use `path` verbatim, so a stale PATH in the
 * running DSH process does not hide an installation made after DSH started.
 */
export function resolveAndroidCli({
  cliPath = '',
  env = process.env,
  platform = process.platform,
  home = os.homedir(),
} = {}) {
  const explicit = String(cliPath ?? '').trim()
  if (explicit) {
    const configured = path.resolve(expandHome(explicit, home))
    if (isExecutable(configured, platform)) {
      return { found: true, path: configured, source: 'config' }
    }
    return {
      found: false,
      source: 'config',
      configuredPath: configured,
      searched: [configured],
      error: `The configured Android CLI path does not exist or is not executable: ${configured}`,
    }
  }

  const names = platform === 'win32'
    ? ['android.exe', 'android.cmd', 'android.bat', 'android']
    : ['android']
  const fromPath = searchPath(names, { env, platform })
  if (fromPath) return { found: true, path: fromPath, source: 'path' }

  const fallbacks = installedCliPaths({ platform, home })
  for (const fallback of fallbacks) {
    if (isExecutable(fallback, platform)) {
      return { found: true, path: fallback, source: 'installer-fallback' }
    }
  }

  return {
    found: false,
    source: 'none',
    searched: [...pathEntries(env), ...fallbacks],
    error: platform === 'win32'
      ? 'Android CLI was not found. Install it from https://goo.gle/android-cli, or set cliPath in the DSH Android CLI plugin settings.'
      : 'Android CLI was not found. Install it from https://goo.gle/android-cli, or set cliPath in the DSH Android CLI plugin settings.',
  }
}

/** Find adb for the runtime-context hint; if it is missing, the skills say how to locate it. */
export function resolveAdb({
  env = process.env,
  platform = process.platform,
  home = os.homedir(),
} = {}) {
  const name = adbExecutableName(platform)
  const fromPath = searchPath([name], { env, platform })
  if (fromPath) return { found: true, path: fromPath, source: 'path' }

  const sdks = []
  for (const root of [env.ANDROID_HOME, env.ANDROID_SDK_ROOT]) {
    if (typeof root === 'string' && root.trim()) sdks.push(root.trim())
  }
  if (platform === 'win32') {
    sdks.push(path.join(home, 'AppData', 'Local', 'Android', 'Sdk'))
  } else if (platform === 'darwin') {
    sdks.push(path.join(home, 'Library', 'Android', 'sdk'))
  } else {
    sdks.push(path.join(home, 'Android', 'Sdk'))
  }

  for (const sdk of sdks) {
    const candidate = path.join(sdk, 'platform-tools', name)
    if (isExecutable(candidate, platform)) {
      return { found: true, path: candidate, source: 'sdk-fallback' }
    }
  }
  return {
    found: false,
    source: 'none',
    error: 'adb was not found in PATH, ANDROID_HOME/platform-tools, ANDROID_SDK_ROOT/platform-tools, or an Android SDK default location.',
  }
}
