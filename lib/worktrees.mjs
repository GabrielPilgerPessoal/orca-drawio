import { stat } from 'node:fs/promises'
import { resolve, sep } from 'node:path'

const STORAGE_KEY = 'worktrees'

/**
 * A API do Orca não expõe o caminho de worktrees pré-existentes, então o
 * plugin cacheia em storage os caminhos vistos via eventos worktree.created/
 * removed e aceita caminhos manuais na setting `extraPaths` (string[]).
 */
export function registerWorktreeTracking(orca) {
  orca.events.on('worktree.created', async (payload) => {
    const cache = await readCache(orca)
    cache[payload.worktreeId] = payload.path
    await orca.host.call('storage.set', { key: STORAGE_KEY, value: cache })
    orca.log(`worktree registrado: ${payload.worktreeId} → ${payload.path}`)
  })

  orca.events.on('worktree.removed', async (payload) => {
    const cache = await readCache(orca)
    if (payload.worktreeId in cache) {
      delete cache[payload.worktreeId]
      await orca.host.call('storage.set', { key: STORAGE_KEY, value: cache })
    }
  })
}

async function readCache(orca) {
  const stored = await orca.host.call('storage.get', { key: STORAGE_KEY })
  const value = stored?.value
  return value && typeof value === 'object' && !Array.isArray(value) ? { ...value } : {}
}

async function readExtraPaths(orca) {
  try {
    const result = await orca.host.call('settings.get', {})
    const extra = result?.settings?.extraPaths
    return Array.isArray(extra) ? extra.filter((p) => typeof p === 'string' && p.length > 0) : []
  } catch {
    return []
  }
}

async function isDirectory(path) {
  try {
    return (await stat(path)).isDirectory()
  } catch {
    return false
  }
}

/** Remove caminhos aninhados dentro de outro da lista (evita varredura dupla). */
export function dedupeNestedPaths(paths) {
  const normalized = [...new Set(paths.map((p) => resolve(p)))].sort()
  return normalized.filter(
    (path, index) =>
      !normalized.some((other, otherIndex) => otherIndex < index && path.startsWith(other + sep))
  )
}

/** União (cache de eventos ∪ extraPaths), só diretórios que existem no disco. */
export async function resolveWorktreePaths(orca) {
  const cache = await readCache(orca)
  const candidates = dedupeNestedPaths([...Object.values(cache), ...(await readExtraPaths(orca))])
  const existing = []
  for (const path of candidates) {
    if (await isDirectory(path)) existing.push(path)
  }
  return existing
}
