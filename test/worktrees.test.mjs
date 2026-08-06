import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, sep } from 'node:path'
import test from 'node:test'

import {
  dedupeNestedPaths,
  registerWorktreeTracking,
  resolveWorktreePaths
} from '../lib/worktrees.mjs'

/** Fake mínimo do SDK do worker: storage em memória + settings fixas. */
function makeFakeOrca({ settings = {} } = {}) {
  const storage = new Map()
  const eventHandlers = new Map()
  const logs = []
  return {
    orca: {
      events: {
        on(event, handler) {
          eventHandlers.set(event, handler)
        }
      },
      host: {
        async call(method, params) {
          if (method === 'storage.get') return { value: storage.get(params.key) ?? null }
          if (method === 'storage.set') {
            storage.set(params.key, params.value)
            return { ok: true }
          }
          if (method === 'settings.get') return { settings }
          throw new Error(`método inesperado: ${method}`)
        }
      },
      log(message) {
        logs.push(message)
      }
    },
    storage,
    emit: (event, payload) => eventHandlers.get(event)?.(payload),
    logs
  }
}

test('dedupeNestedPaths remove duplicados e caminhos aninhados', () => {
  const a = `${sep}a`
  const ab = join(a, 'b')
  const c = `${sep}c`
  assert.deepEqual(dedupeNestedPaths([ab, a, c, a]), [a, c])
  assert.deepEqual(dedupeNestedPaths([`${sep}a-x`, a]), [a, `${sep}a-x`])
})

test('eventos worktree.created/removed mantêm o cache em storage', async () => {
  const { orca, storage, emit } = makeFakeOrca()
  registerWorktreeTracking(orca)
  await emit('worktree.created', { worktreeId: 'w1', path: '/tmp/w1', branch: 'main' })
  await emit('worktree.created', { worktreeId: 'w2', path: '/tmp/w2', branch: 'dev' })
  assert.deepEqual(storage.get('worktrees'), { w1: '/tmp/w1', w2: '/tmp/w2' })
  await emit('worktree.removed', { worktreeId: 'w1', path: '/tmp/w1' })
  assert.deepEqual(storage.get('worktrees'), { w2: '/tmp/w2' })
})

test('resolveWorktreePaths une cache e extraPaths e filtra inexistentes', async () => {
  const real = await mkdtemp(join(tmpdir(), 'orca-drawio-wt-'))
  const extra = await mkdtemp(join(tmpdir(), 'orca-drawio-extra-'))
  try {
    const { orca, emit } = makeFakeOrca({ settings: { extraPaths: [extra, '/nao/existe'] } })
    registerWorktreeTracking(orca)
    await emit('worktree.created', { worktreeId: 'w1', path: real, branch: 'main' })
    await emit('worktree.created', { worktreeId: 'w2', path: '/tambem/nao/existe', branch: 'x' })
    const paths = await resolveWorktreePaths(orca)
    assert.deepEqual(paths.sort(), [real, extra].sort())
  } finally {
    await rm(real, { recursive: true, force: true })
    await rm(extra, { recursive: true, force: true })
  }
})

test('extraPaths malformado (não-array) é ignorado sem erro', async () => {
  const { orca } = makeFakeOrca({ settings: { extraPaths: 'não-é-array' } })
  registerWorktreeTracking(orca)
  assert.deepEqual(await resolveWorktreePaths(orca), [])
})
