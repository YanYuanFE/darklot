// Run with "node scripts/art.mjs" after changing source artwork. The WebP files
// are committed so production builds do not depend on the local cwebp binary.
import { execFileSync } from 'node:child_process'
import { mkdirSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const art = fileURLToPath(new URL('../public/art/', import.meta.url))
const output = art + 'optimized/'
mkdirSync(output, { recursive: true })

function encode(input, name, width, quality = 86) {
  const resize = width ? ['-resize', String(width), '0'] : []
  execFileSync('cwebp', ['-quiet', '-mt', '-m', '6', '-q', String(quality), ...resize, input, '-o', output + name + '.webp'])
}

encode(fileURLToPath(new URL('../../art-src/warehouse.png', import.meta.url)), 'warehouse', 0, 85)
for (const file of readdirSync(art)) {
  if (!/^(role-|crate-|auctioneer-|item-|bidder-you).*\.png$/.test(file)) continue
  const name = file.slice(0, -4)
  if (name.startsWith('role-')) encode(art + file, name + '-thumb', 144)
  const width = name === 'bidder-you' ? 144 : name.startsWith('item-') ? 384 : 0
  encode(art + file, name, width)
}
