import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { defineConfig, type ServerOptions } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'
import { generate } from 'selfsigned'

function lanIPv4(): string[] {
  const ips = new Set<string>(['127.0.0.1'])
  for (const entries of Object.values(os.networkInterfaces())) {
    for (const entry of entries ?? []) {
      if (entry.internal) continue
      if (entry.family === 'IPv4') ips.add(entry.address)
    }
  }
  return [...ips]
}

async function httpsOptions(): Promise<NonNullable<ServerOptions['https']>> {
  const dir = path.resolve('node_modules/.vite/dev-cert')
  const keyPath = path.join(dir, 'key.pem')
  const certPath = path.join(dir, 'cert.pem')
  const stampPath = path.join(dir, 'hosts.txt')
  const stamp = ['localhost', ...lanIPv4()].sort().join('\n')
  if (fs.existsSync(keyPath) && fs.existsSync(certPath) && fs.existsSync(stampPath) && fs.readFileSync(stampPath, 'utf8') === stamp) {
    return { key: fs.readFileSync(keyPath), cert: fs.readFileSync(certPath), requestCert: false }
  }
  const pems = await generate([{ name: 'commonName', value: 'solar-system' }], {
    algorithm: 'sha256',
    keySize: 2048,
    notAfterDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
    extensions: [
      { name: 'keyUsage', digitalSignature: true, keyEncipherment: true },
      { name: 'extKeyUsage', serverAuth: true },
      {
        name: 'subjectAltName',
        altNames: [{ type: 2, value: 'localhost' }, ...lanIPv4().map((ip) => ({ type: 7 as const, ip }))],
      },
    ],
  })
  fs.mkdirSync(dir, { recursive: true })
  fs.writeFileSync(keyPath, pems.private)
  fs.writeFileSync(certPath, pems.cert)
  fs.writeFileSync(stampPath, stamp)
  return { key: pems.private, cert: pems.cert, requestCert: false }
}

export default defineConfig(async () => ({
  base: '/Solar-system-grok/',
  server: { host: true, port: 5174, strictPort: true, https: await httpsOptions() },
  preview: { host: true, port: 4173 },
  plugins: [
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg', 'icons/icon-192.png', 'icons/icon-512.png'],
      manifest: {
        name: 'Солнечная система',
        short_name: 'Солнце',
        description: 'Трёхмерная модель Солнечной системы с эфемеридами и тихим эмбиентом.',
        lang: 'ru',
        dir: 'ltr',
        start_url: '/Solar-system-grok/',
        scope: '/Solar-system-grok/',
        display: 'standalone',
        orientation: 'any',
        background_color: '#070910',
        theme_color: '#070910',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,jpg,png,webp,woff2,mp3}'],
        maximumFileSizeToCacheInBytes: 14 * 1024 * 1024,
        navigateFallback: 'index.html',
      },
    }),
  ],
}))
