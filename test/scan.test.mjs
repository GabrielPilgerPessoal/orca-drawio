import assert from 'node:assert/strict'
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'

import { findDrawioFiles, findPreviewFiles, previewPathFor } from '../lib/scan.mjs'

async function makeTree() {
  const root = await mkdtemp(join(tmpdir(), 'orca-drawio-scan-'))
  await mkdir(join(root, 'docs'), { recursive: true })
  await mkdir(join(root, 'node_modules', 'pkg'), { recursive: true })
  await mkdir(join(root, '.hidden'), { recursive: true })
  await writeFile(join(root, 'a.drawio'), '<mxfile/>')
  await writeFile(join(root, 'docs', 'b.drawio'), '<mxfile/>')
  await writeFile(join(root, 'docs', 'b.drawio.html'), 'x')
  await writeFile(join(root, 'node_modules', 'pkg', 'ignored.drawio'), '<mxfile/>')
  await writeFile(join(root, '.hidden', 'ignored.drawio'), '<mxfile/>')
  await writeFile(join(root, 'notas.md'), '# md')
  return root
}

test('findDrawioFiles acha .drawio e ignora node_modules/ocultos/outros tipos', async () => {
  const root = await makeTree()
  try {
    const files = await findDrawioFiles(root)
    assert.deepEqual(files, [join(root, 'a.drawio'), join(root, 'docs', 'b.drawio')])
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('findPreviewFiles acha só *.drawio.html', async () => {
  const root = await makeTree()
  try {
    const files = await findPreviewFiles(root)
    assert.deepEqual(files, [join(root, 'docs', 'b.drawio.html')])
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('previewPathFor anexa .html ao caminho do fonte', () => {
  assert.equal(previewPathFor('/x/diagrama.drawio'), '/x/diagrama.drawio.html')
})
