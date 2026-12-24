import { rootCertificates } from 'node:tls'
import { ICP_BRASIL_ROOT_V10 } from './ca.ts'
import { ALLOWED_HOSTS, createRelayServer } from './relay.ts'

const token = process.env.RELAY_TOKEN
const port = Number(process.env.PORT)
if (token === undefined || token.length < 32 || !Number.isInteger(port) || port <= 0) {
  process.stderr.write('RELAY_TOKEN (32+ characters) and PORT must be set\n')
  process.exit(1)
}

const server = createRelayServer({
  token,
  allowedHosts: ALLOWED_HOSTS,
  ca: [...rootCertificates, ICP_BRASIL_ROOT_V10],
})
server.requestTimeout = 120_000
server.listen(port)

process.on('SIGTERM', () => server.close(() => process.exit(0)))
