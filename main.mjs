// Worker do plugin gcen.drawio-viewer. Roda em Node puro (fork do host de
// plugins do Orca). Converte arquivos .drawio em <nome>.drawio.html
// autocontidos, que o usuário abre com o preview nativo de HTML do Orca
// ("Open in Orca Browser" / "Open Preview to the Side").
import { open, readFile, stat, unlink, writeFile } from 'node:fs/promises'
import { basename } from 'node:path'

import { findDrawioFiles, findPreviewFiles, previewPathFor } from './lib/scan.mjs'
import { isGeneratedPreview, loadViewerJs, renderDrawioHtml } from './lib/template.mjs'
import { registerWorktreeTracking, resolveWorktreePaths } from './lib/worktrees.mjs'

const manifest = JSON.parse(
  await readFile(new URL('./orca-plugin.json', import.meta.url), 'utf8')
)

async function notify(orca, title, body) {
  try {
    await orca.host.call('notifications.show', { title: title.slice(0, 120), body })
  } catch (error) {
    orca.log(`notificação falhou: ${error?.message ?? error}`)
  }
}

async function isUpToDate(drawioPath, previewPath) {
  try {
    const [source, preview] = await Promise.all([stat(drawioPath), stat(previewPath)])
    return preview.mtimeMs >= source.mtimeMs
  } catch {
    return false
  }
}

async function renderPreviews(orca) {
  const roots = await resolveWorktreePaths(orca)
  if (roots.length === 0) {
    await notify(
      orca,
      'Drawio: nenhum worktree conhecido',
      'Abra/crie um worktree com o plugin ativo ou defina "extraPaths" nas configurações do plugin.'
    )
    return { rendered: 0, upToDate: 0, failed: 0, worktrees: 0 }
  }

  const viewerJs = await loadViewerJs()
  let rendered = 0
  let upToDate = 0
  let failed = 0

  for (const root of roots) {
    for (const drawioPath of await findDrawioFiles(root)) {
      const previewPath = previewPathFor(drawioPath)
      if (await isUpToDate(drawioPath, previewPath)) {
        upToDate++
        continue
      }
      try {
        const xml = await readFile(drawioPath, 'utf8')
        const html = await renderDrawioHtml({
          xml,
          title: basename(drawioPath),
          pluginVersion: manifest.version,
          viewerJs
        })
        await writeFile(previewPath, html, 'utf8')
        rendered++
      } catch (error) {
        failed++
        orca.log(`falha em ${drawioPath}: ${error?.message ?? error}`)
      }
    }
  }

  const summary = { rendered, upToDate, failed, worktrees: roots.length }
  const parts = [`${rendered} gerado(s)`, `${upToDate} já atualizado(s)`]
  if (failed > 0) parts.push(`${failed} falha(s) — veja os logs do plugin`)
  await notify(orca, 'Drawio: previews renderizados', `${parts.join(', ')} em ${roots.length} worktree(s).`)
  return summary
}

async function readHead(path, bytes) {
  const handle = await open(path, 'r')
  try {
    const { buffer, bytesRead } = await handle.read(Buffer.alloc(bytes), 0, bytes, 0)
    return buffer.subarray(0, bytesRead).toString('utf8')
  } finally {
    await handle.close()
  }
}

async function cleanPreviews(orca) {
  const roots = await resolveWorktreePaths(orca)
  let removed = 0
  let kept = 0

  for (const root of roots) {
    for (const previewPath of await findPreviewFiles(root)) {
      try {
        const head = await readHead(previewPath, 128)
        if (!isGeneratedPreview(head)) {
          kept++
          continue
        }
        await unlink(previewPath)
        removed++
      } catch (error) {
        orca.log(`falha ao remover ${previewPath}: ${error?.message ?? error}`)
      }
    }
  }

  await notify(
    orca,
    'Drawio: previews removidos',
    `${removed} removido(s)${kept > 0 ? `, ${kept} mantido(s) (não gerados por este plugin)` : ''}.`
  )
  return { removed, kept, worktrees: roots.length }
}

export default function activate(orca) {
  registerWorktreeTracking(orca)
  orca.commands.register('render-previews', () => renderPreviews(orca))
  orca.commands.register('clean-previews', () => cleanPreviews(orca))
  orca.log(`gcen.drawio-viewer v${manifest.version} ativo`)
}
