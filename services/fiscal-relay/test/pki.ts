import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

export interface Pki {
  readonly caPem: string
  readonly serverCertPem: string
  readonly serverKeyPem: string
  readonly clientCertPem: string
  readonly clientKeyPem: string
}

function openssl(dir: string, args: readonly string[]): void {
  execFileSync('openssl', args, { cwd: dir, stdio: 'ignore' })
}

function issue(dir: string, name: string, subject: string, extensions: string): void {
  openssl(dir, [
    'req',
    '-newkey',
    'rsa:2048',
    '-nodes',
    '-keyout',
    `${name}.key`,
    '-out',
    `${name}.csr`,
    '-subj',
    subject,
  ])
  writeFileSync(join(dir, `${name}.ext`), extensions)
  openssl(dir, [
    'x509',
    '-req',
    '-in',
    `${name}.csr`,
    '-CA',
    'ca.pem',
    '-CAkey',
    'ca.key',
    '-CAcreateserial',
    '-days',
    '1',
    '-out',
    `${name}.pem`,
    '-extfile',
    `${name}.ext`,
  ])
}

export function createPki(): Pki {
  const dir = mkdtempSync(join(tmpdir(), 'fiscal-relay-pki-'))
  try {
    openssl(dir, [
      'req',
      '-x509',
      '-newkey',
      'rsa:2048',
      '-nodes',
      '-keyout',
      'ca.key',
      '-out',
      'ca.pem',
      '-days',
      '1',
      '-subj',
      '/CN=Relay Test CA',
    ])
    issue(
      dir,
      'server',
      '/CN=localhost',
      'subjectAltName=DNS:localhost\nextendedKeyUsage=serverAuth\n',
    )
    issue(dir, 'client', '/CN=Relay Test Client', 'extendedKeyUsage=clientAuth\n')
    const read = (file: string) => readFileSync(join(dir, file), 'utf8')
    return {
      caPem: read('ca.pem'),
      serverCertPem: read('server.pem'),
      serverKeyPem: read('server.key'),
      clientCertPem: read('client.pem'),
      clientKeyPem: read('client.key'),
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}
