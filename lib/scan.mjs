import { opendir } from 'node:fs/promises'
import { join } from 'node:path'

const IGNORED_DIRS = new Set(['node_modules', '.git'])
const MAX_DEPTH = 32
const MAX_ENTRIES = 200_000

export const DRAWIO_EXTENSION = '.drawio'
export const PREVIEW_SUFFIX = '.drawio.html'

export function previewPathFor(drawioPath) {
  return `${drawioPath}.html`
}

/**
 * Varre um worktree por arquivos cujo nome termina em `suffix`, ignorando
 * .git, node_modules e diretórios ocultos. Não segue symlinks; limites de
 * profundidade e de entradas protegem contra árvores patológicas.
 */
async function findFilesBySuffix(root, suffix) {
  const found = []
  let entriesSeen = 0

  async function walk(dir, depth) {
    if (depth > MAX_DEPTH) return
    let handle
    try {
      handle = await opendir(dir)
    } catch {
      return
    }
    for await (const entry of handle) {
      if (++entriesSeen > MAX_ENTRIES) return
      if (entry.isDirectory()) {
        if (entry.name.startsWith('.') || IGNORED_DIRS.has(entry.name)) continue
        await walk(join(dir, entry.name), depth + 1)
      } else if (entry.isFile() && entry.name.toLowerCase().endsWith(suffix)) {
        found.push(join(dir, entry.name))
      }
    }
  }

  await walk(root, 0)
  return found.sort()
}

export function findDrawioFiles(root) {
  return findFilesBySuffix(root, DRAWIO_EXTENSION)
}

export function findPreviewFiles(root) {
  return findFilesBySuffix(root, PREVIEW_SUFFIX)
}
