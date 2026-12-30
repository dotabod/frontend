/**
 * Runs the site on http://localhost:3000 with real Twitch sign-in and a throwaway database.
 *
 *   node scripts/local-login.mjs            # next dev
 *   node scripts/local-login.mjs --worker   # the Cloudflare Worker build already in dist/
 *
 * Only the Twitch app's values come from Doppler. That config also holds shared HubSpot, Sentry and
 * bot tokens, which a local run has no reason to use. See .agents/skills/local-twitch-login/SKILL.md.
 */
import { spawn, spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import os from 'node:os'

// The Twitch app only accepts this exact origin, so the port is not configurable.
const ORIGIN = 'http://localhost:3000'
const CONTAINER = 'dotabod-login-pg'
const DATABASE_URL = 'postgresql://postgres:postgres@127.0.0.1:55434/dotabod_login'
const TWITCH_KEYS = ['TWITCH_CLIENT_ID', 'TWITCH_CLIENT_SECRET', 'TWITCH_BOT_PROVIDERID']

const worker = process.argv.includes('--worker')

const run = (command, args, options = {}) =>
  spawnSync(command, args, { encoding: 'utf-8', ...options })

const fail = (message) => {
  console.error(message)
  process.exit(1)
}

const readTwitchApp = () => {
  const result = run('doppler', [
    'secrets',
    'download',
    '--project',
    'dotabod-frontend',
    '--config',
    'preview_matt_local',
    '--no-file',
    '--format',
    'json',
  ])
  if (result.error || result.status !== 0) {
    fail('Could not read Doppler. Install the CLI, then run: doppler login --scope .')
  }
  const secrets = JSON.parse(result.stdout)
  const missing = TWITCH_KEYS.filter((key) => !secrets[key])
  if (missing.length > 0) {
    fail(`Doppler is missing ${missing.join(', ')}`)
  }
  return Object.fromEntries(TWITCH_KEYS.map((key) => [key, secrets[key]]))
}

const startDatabase = () => {
  if (run('docker', ['start', CONTAINER]).status !== 0) {
    const created = run('docker', [
      'run',
      '--detach',
      '--name',
      CONTAINER,
      '--publish',
      '127.0.0.1:55434:5432',
      '--env',
      'POSTGRES_PASSWORD=postgres',
      '--env',
      'POSTGRES_DB=dotabod_login',
      'postgres:17',
    ])
    if (created.status !== 0) {
      fail(`Could not start Postgres in Docker:\n${created.stderr}`)
    }
  }
  const ready = run(
    'docker',
    ['exec', CONTAINER, 'sh', '-c', 'until pg_isready -h 127.0.0.1; do sleep 1; done'],
    { timeout: 30_000 },
  )
  if (ready.status !== 0) {
    fail('Postgres did not become ready')
  }
}

const localEnv = {
  ...readTwitchApp(),
  DATABASE_URL,
  DIRECT_URL: DATABASE_URL,
  IS_IN_MAINTENANCE_MODE: 'false',
  MONGO_URL: 'mongodb://127.0.0.1:27017/dotabod',
  NEXTAUTH_SECRET: 'local-login-only',
  NEXTAUTH_URL: ORIGIN,
  OPENNODE_API_KEY: 'dummy-opennode-key',
  STRIPE_SECRET_KEY: 'sk_test_dummy',
}

startDatabase()

const env = { ...process.env, ...localEnv }
const pushed = run(process.execPath, ['node_modules/prisma/build/index.js', 'db', 'push'], { env })
if (pushed.status !== 0) {
  fail(`Could not apply the schema:\n${pushed.stdout}${pushed.stderr}`)
}

let args = ['node_modules/next/dist/bin/next', 'dev', '--port', '3000']
if (worker) {
  if (!existsSync('dist/server')) {
    fail('Build the Worker first. See .agents/skills/local-twitch-login/SKILL.md')
  }
  // The empty file stops Wrangler reading the .dev.vars left in dist/ by the build. The values come
  // from the environment, so the Twitch secret is never written to disk.
  env.CLOUDFLARE_INCLUDE_PROCESS_ENV = 'true'
  env.CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE = DATABASE_URL
  args = [
    'node_modules/wrangler/bin/wrangler.js',
    'dev',
    '--port',
    '3000',
    '--env-file',
    os.devNull,
  ]
}

console.log(`Starting ${worker ? 'the Worker' : 'next dev'} on ${ORIGIN}/login`)
const server = spawn(process.execPath, args, { env, stdio: 'inherit' })
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    server.kill(signal)
  })
}
server.on('exit', (code) => process.exit(code ?? 0))
