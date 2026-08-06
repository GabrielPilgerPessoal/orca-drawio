// Baixa e pina o viewer oficial do draw.io (Apache-2.0) em assets/.
// Uso: node scripts/update-viewer.mjs [tag]   (ex.: v31.1.5)
import { writeFile } from 'node:fs/promises'

const DEFAULT_TAG = 'v31.1.5'
const tag = process.argv[2] ?? DEFAULT_TAG
const url = `https://raw.githubusercontent.com/jgraph/drawio/${tag}/src/main/webapp/js/viewer-static.min.js`
const target = new URL('../assets/viewer-static.min.js', import.meta.url)

console.log(`baixando ${url}`)
const response = await fetch(url)
if (!response.ok) {
  console.error(`download falhou: HTTP ${response.status}`)
  process.exit(1)
}
const js = await response.text()

// O viewer é inlinado num <script> pelo template; estas sequências quebrariam
// o parser HTML (template.mjs só escapa `</script`; `<!--` não tem escape
// seguro em JS minificado, então é rejeitado aqui no vendoring).
if (/<!--/.test(js)) {
  console.error(`abortado: ${tag} contém "<!--"; ajuste lib/template.mjs antes de atualizar.`)
  process.exit(1)
}
if (js.length < 1_000_000) {
  console.error(`abortado: arquivo suspeito de truncamento (${js.length} bytes).`)
  process.exit(1)
}

await writeFile(target, js, 'utf8')
console.log(`ok: assets/viewer-static.min.js atualizado para ${tag} (${(js.length / 1024 / 1024).toFixed(1)} MB)`)
console.log('lembre de atualizar a tag no README e neste script (DEFAULT_TAG).')
