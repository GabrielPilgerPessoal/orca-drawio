import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'

import {
  escapeHtmlAttribute,
  escapeInlineScript,
  GENERATED_MARKER,
  isGeneratedPreview,
  loadViewerJs,
  renderDrawioHtml
} from '../lib/template.mjs'

const FIXTURES = new URL('./fixtures/', import.meta.url)

function extractMxgraphConfig(html) {
  const match = html.match(/data-mxgraph="([^"]*)"/)
  assert.ok(match, 'esperava atributo data-mxgraph no HTML gerado')
  const unescaped = match[1]
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&quot;', '"')
    .replaceAll('&amp;', '&')
  return JSON.parse(unescaped)
}

test('XML round-trip pelo atributo data-mxgraph (com aspas, < e &)', async () => {
  const xml = await readFile(new URL('simple.drawio', FIXTURES), 'utf8')
  assert.match(xml, /&quot;/, 'a fixture deve exercitar escaping')
  const html = await renderDrawioHtml({ xml, title: 'simple.drawio', viewerJs: '/*stub*/' })
  const config = extractMxgraphConfig(html)
  assert.equal(config.xml, xml)
  assert.equal(config.toolbar, 'pages zoom layers')
})

test('fixtures comprimida e multi-página também fazem round-trip', async () => {
  for (const name of ['compressed.drawio', 'multipage.drawio']) {
    const xml = await readFile(new URL(name, FIXTURES), 'utf8')
    const html = await renderDrawioHtml({ xml, title: name, viewerJs: '/*stub*/' })
    assert.equal(extractMxgraphConfig(html).xml, xml, name)
  }
})

test('marcador de geração identifica previews do plugin', async () => {
  const html = await renderDrawioHtml({ xml: '<mxfile/>', title: 'x', viewerJs: '/*stub*/' })
  assert.ok(html.startsWith(GENERATED_MARKER))
  assert.ok(isGeneratedPreview(html))
  assert.ok(!isGeneratedPreview('<!doctype html><p>meu html</p>'))
})

test('título é escapado no <title>', async () => {
  const html = await renderDrawioHtml({
    xml: '<mxfile/>',
    title: '<img src=x onerror=alert(1)>.drawio',
    viewerJs: '/*stub*/'
  })
  assert.ok(!html.includes('<img src=x'))
  assert.ok(html.includes('&lt;img src=x onerror=alert(1)&gt;.drawio'))
})

test('escapeInlineScript neutraliza </script> sem alterar o resto', () => {
  assert.equal(
    escapeInlineScript('var a="</script><script>";'),
    'var a="<\\/script><script>";'
  )
  assert.equal(escapeInlineScript('a</SCRIPT>b'), 'a<\\/SCRIPT>b')
  assert.equal(escapeInlineScript('1 < 2 && x</div>'), '1 < 2 && x</div>')
})

test('escapeHtmlAttribute cobre os quatro caracteres sensíveis', () => {
  assert.equal(escapeHtmlAttribute('a&"<>b'), 'a&amp;&quot;&lt;&gt;b')
})

test('viewer vendorado é inlinado e não contém sequências perigosas', async () => {
  const viewerJs = await loadViewerJs()
  assert.ok(viewerJs.length > 1_000_000, 'viewer parece truncado')
  assert.ok(!/<!--/.test(viewerJs), 'viewer contém "<!--" — ver scripts/update-viewer.mjs')
  const xml = await readFile(new URL('simple.drawio', FIXTURES), 'utf8')
  const html = await renderDrawioHtml({ xml, title: 'simple.drawio' })
  assert.ok(html.includes('GraphViewer'))
  assert.ok(html.length > viewerJs.length)
})
