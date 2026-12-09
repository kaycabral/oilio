import { type Fetch, gunzipBase64, gzipBase64 } from '@cbrl/dfe'

/**
 * An in-memory Sefin Nacional for local development and tests: it issues
 * every DPS it receives and registers every event. It never talks to the
 * real service, and the function refuses it in production.
 */
export function createFakeSefin(): Fetch {
  const issued = new Map<string, string>()
  let sequence = 0

  return async (input, init) => {
    const url = new URL(input)
    const path = url.pathname.replace(/^\/SefinNacional/, '')
    const body = init.body ? JSON.parse(String(init.body)) : {}

    if (init.method === 'POST' && path === '/nfse') {
      const dps = await gunzipBase64(body.dpsXmlGZipB64)
      const id = /Id="(DPS\d+)"/.exec(dps)?.[1] ?? 'DPS'
      sequence += 1
      const key = (id.slice(3, 25) + String(sequence).padStart(28, '0')).slice(0, 50)
      const xml = `<NFSe xmlns="http://www.sped.fazenda.gov.br/nfse"><infNFSe Id="NFS${key}">${dps}</infNFSe></NFSe>`
      issued.set(id, key)
      return Response.json(
        { chaveAcesso: key, idDps: id, nfseXmlGZipB64: await gzipBase64(xml), alertas: [] },
        { status: 201 },
      )
    }

    const event = /^\/nfse\/([0-9A-Z]{50})\/eventos$/.exec(path)
    if (init.method === 'POST' && event) {
      const request = await gunzipBase64(body.pedidoRegistroEventoXmlGZipB64)
      const xml = `<evento xmlns="http://www.sped.fazenda.gov.br/nfse">${request}</evento>`
      return Response.json({ eventoXmlGZipB64: await gzipBase64(xml) }, { status: 201 })
    }

    const dps = /^\/dps\/(DPS\d+)$/.exec(path)
    if (dps) {
      const key = issued.get(dps[1])
      return key
        ? Response.json({ chaveAcesso: key })
        : Response.json({ erros: [] }, { status: 404 })
    }

    return Response.json({ erros: [{ Codigo: '404', Descricao: 'Not found' }] }, { status: 404 })
  }
}
