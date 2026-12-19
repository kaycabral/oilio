const CSC_GUIDES: Readonly<Record<string, string>> = {
  AC: 'http://sefaznet.ac.gov.br/nfce/',
  AL: 'https://www.sefaz.al.gov.br/',
  AM: 'https://portalnfce.sefaz.am.gov.br/empresario/como-aderir-a-nfc-e/',
  AP: 'https://virtual.sefaz.ap.gov.br/sefazvirtual/2018-06-27-14-40-32/2018-06-27-14-42-1/gerar-csc',
  BA: 'https://www.sefaz.ba.gov.br/inspetoria-eletronica/icms/documentos-fiscais/nota-fiscal-de-consumidor-eletronica/',
  CE: 'https://www.sefaz.ce.gov.br/',
  DF: 'https://www.receita.fazenda.df.gov.br/aplicacoes/CartaServicos/servico.cfm?codTipoPessoa=7&codServico=791&codSubCategoria=218',
  ES: 'https://sefaz.es.gov.br/',
  GO: 'https://goias.gov.br/economia/nfc-e-nota-fiscal-do-consumidor-eletronica/',
  MA: 'https://sefaznet.sefaz.ma.gov.br/sefaznet/login.do?method=prepareLogin',
  MG: 'https://portalsped.fazenda.mg.gov.br/spedmg/nfce/Perguntas-Frequentes/respostas_i/',
  MS: 'https://www.sefaz.ms.gov.br/servicos-em-destaque/nota-fiscal-de-consumidor-eletronica-nfc-e-modelo-65-credenciamento-e-csc/',
  MT: 'https://www.sefaz.mt.gov.br/',
  PA: 'https://www.sefa.pa.gov.br/',
  PB: 'https://www.sefaz.pb.gov.br/ser/images/docs/downloads/NFC-e/CSC_-_Codigo_Seguranca_Contribuinte.pdf',
  PE: 'https://www.sefaz.pe.gov.br/Servicos/Nota-Fiscal-de-Consumidor-Eletronica/',
  PI: 'https://siatweb.sefaz.pi.gov.br/portal-publico/',
  PR: 'https://www.sped.fazenda.pr.gov.br/NFCe/Pagina/Codigo-de-Seguranca-do-Contribuinte-CSC',
  RJ: 'https://portal.fazenda.rj.gov.br/dfe/',
  RN: 'https://uvt.sefaz.rn.gov.br/',
  RO: 'https://www.nfce.sefin.ro.gov.br/lerNoticia.jsp?id=11',
  RR: 'https://www.sefaz.rr.gov.br/',
  RS: 'https://atendimento.receita.rs.gov.br/pessoa-juridica/servicos?servico=1727',
  SC: 'https://sef.sc.gov.br/api-portal/Documento/ver/1389',
  SE: 'https://nfce.sefaz.se.gov.br/portal/index.jsp',
  SP: 'https://portal.fazenda.sp.gov.br/servicos/nfce',
  TO: 'https://central3.to.gov.br/arquivo/394714/',
}

export function cscGuideUrl(state: string | null | undefined): string | null {
  const key = state?.trim().toUpperCase() ?? ''
  return Object.hasOwn(CSC_GUIDES, key) ? (CSC_GUIDES[key] ?? null) : null
}
