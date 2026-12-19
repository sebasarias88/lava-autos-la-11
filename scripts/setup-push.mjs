/**
 * One-time setup of push notifications (Web Push / VAPID).
 *   pnpm setup:push            → creates the keys, saves the public one in wrangler.jsonc
 *                                and uploads the private one as a Cloudflare secret.
 *   pnpm setup:push --force    → creates new keys (phones must enable notifications again).
 * The private key only goes to Cloudflare and to .dev.vars (ignored by git) — never to the repo.
 */
import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'

const force = process.argv.includes('--force')
const config = readFileSync('wrangler.jsonc', 'utf8')
const current = /"VAPID_PUBLIC_KEY":\s*"([^"]*)"/.exec(config)?.[1]
if (current && !force) {
  console.log('Ya hay llaves de notificaciones configuradas. Usa --force solo si quieres cambiarlas.')
  process.exit(0)
}

const keys = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])
const privateJwk = await crypto.subtle.exportKey('jwk', keys.privateKey)
const rawPublic = new Uint8Array(await crypto.subtle.exportKey('raw', keys.publicKey))
const publicKey = Buffer.from(rawPublic).toString('base64url')

console.log('Subiendo la llave privada a Cloudflare (secreto VAPID_PRIVATE_KEY)…')
const put = spawnSync('pnpm', ['wrangler', 'secret', 'put', 'VAPID_PRIVATE_KEY'], { input: JSON.stringify(privateJwk), stdio: ['pipe', 'inherit', 'inherit'] })
if (put.status !== 0) {
  console.error('No se pudo guardar el secreto. ¿Hiciste `pnpm wrangler login` con la cuenta de Tatiana?')
  process.exit(1)
}

// Local development (`pnpm dev`) reads secrets from .dev.vars (ignored by git).
const devVars = existsSync('.dev.vars') ? readFileSync('.dev.vars', 'utf8').replace(/^VAPID_PRIVATE_KEY=.*\n?/m, '') : ''
writeFileSync('.dev.vars', `${devVars}${devVars && !devVars.endsWith('\n') ? '\n' : ''}VAPID_PRIVATE_KEY='${JSON.stringify(privateJwk)}'\n`)

writeFileSync('wrangler.jsonc', config.replace(/"VAPID_PUBLIC_KEY":\s*"[^"]*"/, `"VAPID_PUBLIC_KEY": "${publicKey}"`))
console.log('✅ Llave pública guardada en wrangler.jsonc. Ahora: pnpm run deploy')
