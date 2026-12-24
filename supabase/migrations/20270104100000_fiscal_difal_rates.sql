-- DIFAL rates per destination UF from the state's own legislation (#450).
-- One row per UF and validity window; emission picks the row valid at the
-- issue date and only proceeds when that row is verified against a primary
-- source. Base de cálculo única for non-contributors (Convênio ICMS 236/2021,
-- cláusula 2ª, § 1º). Rates reviewed on 2026-12-24; review every Dec/Jan.

CREATE TABLE public.fiscal_difal_rates (
  id bigint GENERATED ALWAYS AS IDENTITY,
  uf text NOT NULL,
  internal_rate numeric(5, 2) NOT NULL,
  fcp_rate numeric(5, 2) NOT NULL DEFAULT 0,
  base_rule text NOT NULL DEFAULT 'single',
  valid_from date,
  valid_to date,
  source_url text,
  fcp_source_url text,
  verified boolean NOT NULL DEFAULT false,
  reviewed_on date NOT NULL,
  note text,
  CONSTRAINT fiscal_difal_rates_pkey PRIMARY KEY (id),
  CONSTRAINT fiscal_difal_rates_uf CHECK (uf ~ '^[A-Z]{2}$'),
  CONSTRAINT fiscal_difal_rates_range CHECK (
    internal_rate >= 0 AND internal_rate <= 100 AND fcp_rate >= 0 AND fcp_rate <= 100),
  CONSTRAINT fiscal_difal_rates_base_rule CHECK (base_rule IN ('single', 'double')),
  CONSTRAINT fiscal_difal_rates_window CHECK (
    valid_from IS NULL OR valid_to IS NULL OR valid_to > valid_from),
  CONSTRAINT fiscal_difal_rates_verified_source CHECK (NOT verified OR source_url IS NOT NULL),
  CONSTRAINT fiscal_difal_rates_no_overlap EXCLUDE USING gist (
    uf WITH =,
    daterange(valid_from, valid_to, '[)') WITH &&)
);

ALTER TABLE public.fiscal_difal_rates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fiscal_difal_rates FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.fiscal_difal_rates FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.fiscal_difal_rates TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.fiscal_difal_rates TO service_role;
GRANT USAGE, SELECT ON SEQUENCE public.fiscal_difal_rates_id_seq TO service_role;
CREATE POLICY "fiscal_difal_rates: signed in read" ON public.fiscal_difal_rates
  FOR SELECT TO authenticated USING (true);

INSERT INTO public.fiscal_difal_rates
  (uf, internal_rate, fcp_rate, base_rule, valid_from, valid_to, source_url, fcp_source_url,
   verified, reviewed_on, note)
VALUES
  ('AC', 19, 0, 'single', DATE '2023-04-01', NULL, 'https://sefaz.ac.gov.br/2021/?p=12159', NULL, true, DATE '2026-12-24',
   'LC AC 55/1997, art. 18, I (redação LC 422/2022, efeitos 1º-04-2023): ''dezenove por cento nas operações e prestações internas com mercadorias e prestação de serviços, ressalvadas as hipóteses de alíquota específica''. Confirmado também em https://www.legis.ac.gov.br/detalhar/191. Corrige 1ª passada (Lei 4.415/2023 e 2024-04-01 não se confirmaram). FCP geral: nenhum no texto. Mudança 2027: nenhuma localizada no texto consolidado.'),
  ('AL', 20.5, 0, 'single', DATE '2026-04-01', NULL, 'https://sapl.al.al.leg.br/media/sapl/public/normajuridica/2025/3699/lei_no_9.776_de_22_de_dezembro_de_2025.pdf', NULL, true, DATE '2026-12-24',
   'Lei AL 9.776/2025, art. 1º, altera art. 17, I, ''b'' da Lei 5.900/1996: ''b) 20,5% (vinte vírgula cinco por cento), nos demais casos''. Art. 3º: vigor no exercício seguinte e ''a partir do primeiro dia do quarto mês posterior ao da sua publicação'' (pub. DOE 23/12/2025, data de publicação vista só em secundária) → 01/04/2026. FECOEP (Lei 6.558/2004) não verificado em fonte primária; assumido não geral. Mudança 2027: nenhuma localizada.'),
  ('AM', 20, 0, 'single', DATE '2023-04-01', NULL, 'https://sistemas.sefaz.am.gov.br/get/Normas.do?metodo=viewDoc&uuidDoc=ac5497ab-4fbd-4bc8-a51b-32405f61dc30', NULL, true, DATE '2026-12-24',
   'LC AM 19/97, art. 12, I, ''b'' (redação LC 244/23, efeitos 01/04/2023): ''20% (vinte por cento) para as demais mercadorias e serviços''. Texto consolidado SEFAZ-AM conferido em 2026-12-24: não há redação posterior desta alínea.'),
  ('AP', 18, 0, 'single', DATE '2016-01-01', NULL, 'http://www.al.ap.gov.br/ver_texto_consolidado.php?iddocumento=10488', NULL, true, DATE '2026-12-24',
   'Lei AP 400/1997 (texto consolidado ALAP), alíquotas internas, alínea ''i'': ''18% (dezoito por cento) para as demais mercadorias e serviços; (Redação dada pela lei nº 1949, de 29 de outubro de 2015)''. vigencia_inicio=2016-01-01 é INFERÊNCIA (anterioridade anual; nonagesimal levaria a ~28/01/2016) — data exata de efeitos não lida. FCP geral: não visto. 2027: nada localizado.'),
  ('BA', 20.5, 0, 'single', DATE '2024-02-07', NULL, 'https://mbusca.sefaz.ba.gov.br/DITRI/leis/leis_estaduais/legest_1996_7014_icmscomnotas.pdf', 'https://mbusca.sefaz.ba.gov.br/DITRI/leis/leis_estaduais/legest_1996_7014_icmscomnotas.pdf', true, DATE '2026-12-24',
   'Lei BA 7.014/1996, art. 15, I: ''20,5% (vinte e meio por cento)''; nota SEFAZ: ''redação... dada pela Lei nº 14.629, de 08/11/23, DOE de 09/11/23, efeitos a partir de 07/02/24'' (corrige 2024-02-01). FCP: art. 16-A adiciona 2 p.p. só aos produtos do art. 16, II, IV, V e VII — não geral. 2027: nada localizado.'),
  ('CE', 20, 0, 'single', DATE '2024-01-01', NULL, 'https://www2.al.ce.gov.br/legislativo/legislacao5/leis2023/18665.htm', NULL, true, DATE '2026-12-24',
   'Lei 12.670/1996 foi revogada pela Lei CE 18.665/2023 (nova lei do ICMS). Lei 18.665, art. 65, I, ''g'': ''20% (vinte por cento) para as demais mercadorias ou bens, a partir de 1.º de janeiro de 2024, nos termos da Lei estadual n.º 18.305''. FECOP não verificado em fonte primária; assumido só itens listados. 2027: nada localizado.'),
  ('DF', 20, 0, 'single', DATE '2024-01-22', NULL, 'https://www.sinj.df.gov.br/sinj/Norma/49208/Lei_1254_08_11_1996.html', NULL, true, DATE '2026-12-24',
   'Lei DF 1.254/1996, art. 18, II, ''c'': ''de 20%, para lubrificantes e demais mercadorias e serviços não listados nas demais alíneas'' (alterado pela Lei 7.326/2023). ADI SUREC 1/2024 (https://www.sinj.df.gov.br/sinj/Norma/e182f02bc6344b5ab70268d922e52db1/sefaz_surec_ati_1_2024.html): ''passando a produzir efeitos a partir do dia 22 de janeiro de 2024'' (corrige 2024-01-01). FECOP-DF não verificado; assumido só itens listados. 2027: nada localizado.'),
  ('ES', 17, 0, 'single', NULL, NULL, 'https://sefaz.es.gov.br/Media/Receita%20Estadual/Legislacao/LEI%20N.%C2%B0%207.000%20-%20Atualizada%20(1).pdf', NULL, true, DATE '2026-12-24',
   'Lei ES 7.000/2001, art. 20, I, ''a'': ''I - 17% (dezessete por cento): a) nas operações realizadas no território do Estado''. A Lei 11.981 (19,5%) foi revogada pela Lei 12.020, de 22.12.23, antes de produzir efeito. Data de início da alíquota de 17% não identificada (redação antiga). FCP geral: não visto. 2027: nada localizado.'),
  ('GO', 19, 0, 'single', DATE '2024-04-01', NULL, 'https://appasp.economia.go.gov.br/legislacao/arquivos/cte/cte.htm', NULL, true, DATE '2026-12-24',
   'CTE-GO (Lei 11.651/1991), art. 27, I, redação Lei 22.460/2023, ''vigência: 01.04.24'': ''19% (dezenove por cento), nas operações ou nas prestações internas''. Corrige 1ª passada (não é Lei 21.670/2022 nem 2023-04-01; antes era 17%). PROTEGE não verificado; assumido só itens listados. 2027: nada localizado.'),
  ('MA', 23, 0, 'single', DATE '2025-02-23', NULL, 'https://arquivos.al.ma.leg.br:8443/ged/legislacao/LEI_12426', NULL, true, DATE '2026-12-24',
   'Lei MA 12.426/2024, art. 3º altera art. 23, III, Lei 7.799/2002: ''23 % (vinte e três por cento)''; art. 16: efeitos 90 dias após publicação (25/11/2024). Lido no PDF oficial da ALEMA em 2026-12-24.'),
  ('MG', 18, 0, 'single', NULL, NULL, 'https://www.almg.gov.br/legislacao-mineira/texto/LEI/6763/1975/', NULL, true, DATE '2026-12-24',
   'Lei MG 6.763/1975 art. 12, I, ''d'' (texto consolidado ALMG): 18%, ''d.1 - nas operações e nas prestações não especificadas na forma das alíneas anteriores''. Correção: alínea ''e'' está revogada (Lei 14.938/2003); a modal é a ''d''. FEM/FCP 2% só itens listados (não verificado). Sem mudança 2027 encontrada.'),
  ('MS', 17, 0, 'single', NULL, NULL, NULL, NULL, false, DATE '2026-12-24',
   'NÃO VERIFICADO em fonte primária. Tentativas: aacpdappls.net.ms.gov.br (Lei 1.810/97) 404; spdo.ms.gov.br/diariodoe sem retorno; buscas site:ms.gov.br sem texto oficial. MUDANÇA 2027 (secundárias consistentes: substituicaotributaria.com, Correio do Estado, A Crítica): Lei MS 6.666, de 10/12/2026, DOE-MS 11/12/2026, altera Lei 1.810/97, modal 17%→19% com efeitos a partir de 11/03/2027; também cria antecipação na entrada interestadual. Confirmar no DOE-MS de 11/12/2026.'),
  ('MT', 17, 0, 'single', NULL, NULL, NULL, NULL, false, DATE '2026-12-24',
   'NÃO VERIFICADO em fonte primária. Tentativas: al.mt.gov.br norma Lei 7.098/1998 (página só lista versões, sem texto); .../gerar-pdf-redacao retornou HTML, não PDF. Secundária: LC 708/2021 reproduz art. 14 da Lei 7.098 com 17% como regra geral. FECEP só itens listados. Sem mudança 2027 encontrada.'),
  ('PA', 19, 0, 'single', DATE '2023-03-16', NULL, 'https://bancodeleis.alepa.pa.gov.br/arquivos/lei9755_2022_29351.pdf', NULL, true, DATE '2026-12-24',
   'Lei PA 9.755, de 15/12/2022 (ALEPA), altera art. 12 da Lei 5.530/1989: ''VII - a alíquota de 19% (dezenove por cento), nas demais operações e prestações.'' Art. 2º: efeitos após 90 dias da publicação (DOE 16/12/2022 → 16/03/2023, data da noventena por secundárias). Corrige hipótese: não é Lei 10.035/2023 nem 2024-01-01; a nota COMSEFAZ/Dec. 4.829/2025 trata de regime de importação RTS. Sem mudança 2027 encontrada.'),
  ('PB', 20, 0, 'single', DATE '2024-01-01', NULL, 'https://sapl.al.pb.leg.br/media/sapl/public/normajuridica/2023/16327/16327_texto_integral.pdf', NULL, true, DATE '2026-12-24',
   'Lei PB de set/2023 (ALPB; número ilegível no OCR, secundárias: Lei 12.788 de 28/09/2023) dá nova redação ao art. 11, I da Lei 6.379/96: ''I - 20% (vinte por cento), nas operações e prestações internas e na importação...''; art. 4º, II: efeitos a partir de 1º/01/2024. FUNCEP só itens listados. Sem mudança 2027 encontrada.'),
  ('PE', 20.5, 0, 'single', DATE '2024-01-01', NULL, 'https://legis.alepe.pe.gov.br/texto.aspx?tiponorma=1&numero=15730&complemento=0&ano=2016&tipo=TEXTOATUALIZADO', NULL, true, DATE '2026-12-24',
   'Lei PE 15.730/2016 art. 15, VII (texto atualizado ALEPE): 20,5% para hipóteses não enquadradas nos incisos III a VI e IX ou no art. 18-A. Inciso I revogado pelo art. 19 da Lei 18.305/2023, vigência 1º/01/2024 (confirma número da lei). FECEP só itens listados. Sem mudança 2027 encontrada.'),
  ('PI', 22.5, 0, 'single', DATE '2025-04-01', NULL, 'https://sapl.al.pi.leg.br/media/sapl/public/normajuridica/2024/6418/sei_00009.028288_2024_82.pdf', NULL, true, DATE '2026-12-24',
   'Lei PI 8.558/2024 altera art. 23, I, ''c'', Lei 4.257/89: ''22,5% ... operações e prestações internas com mercadorias e serviços não relacionados nas demais alíneas''; art. 5º: efeitos a partir de 1º/04/2025. Lido no PDF oficial da ALEPI em 2026-12-24.'),
  ('PR', 19.5, 0, 'single', DATE '2024-03-18', NULL, 'https://www.legislacao.pr.gov.br/legislacao/exibirAto.do?action=iniciarProcesso&codAto=315768&codItemAto=2001016', NULL, true, DATE '2026-12-24',
   'Lei PR 21.850/2023 (DOE 19/12/2023), art. 4º altera art. 14, VIII, Lei 11.580/96: ''19,5% ... nas operações com os demais bens e mercadorias''; art. 8º, II: efeitos no exercício seguinte observada a noventena (18/03/2024). Lido no portal oficial em 2026-12-24.'),
  ('RJ', 22, 2, 'single', DATE '2016-01-01', NULL, NULL, NULL, false, DATE '2026-12-24',
   'NÃO VERIFICADO. Tentativas: portal.fazenda.rj.gov.br (PDF bloqueado por filtro de IP), alerjln1.alerj.rj.gov.br/contlei (erro de certificado TLS), alerj.rj.gov.br (loop de redirect). Secundárias: 20% + FECP (Lei 4.056/2002, LC 210/2023?); FECP geral 2% vs 1% não confirmado em fonte primária. Mantido 22 (20+2) da 1ª passada; não reformatado para 20+2 por falta de confirmação. 2027: nada encontrado. Checado em 2026-12-24.'),
  ('RN', 20, 0, 'single', DATE '2025-03-20', NULL, 'https://www.al.rn.leg.br/storage/legislacao/2025/stqpzaxnkhj8e1efdy6wnsk815m85v.pdf', 'https://www.al.rn.leg.br/storage/legislacao/2025/stqpzaxnkhj8e1efdy6wnsk815m85v.pdf', true, DATE '2026-12-24',
   'Lei RN 11.999/2024 (DOE 15.817 de 20/12/2024) altera art. 27, I, a da Lei 6.968/1996: "20% (vinte por cento) com mercadorias, bens e serviços não abrangidos nas demais alíneas". Art. 4º: efeitos 90 dias após publicação (→20/03/2025). FECOP (art. 27-A) +2 p.p. só mercadorias listadas. 2027: nada encontrado. Checado em 2026-12-24.'),
  ('RO', 19.5, 0, 'single', DATE '2024-01-12', NULL, 'https://diof.ro.gov.br/data/uploads/2023/11/DOE-01-11-2023.pdf', 'https://www.sefin.ro.gov.br/portalsefin/anexos/L25-6287---Altera-dispositivo-da-Lei-688_96.pdf', true, DATE '2026-12-24',
   'Lei RO 5.634/2023 (DOE-RO 01/11/2023), art. 27, I, c da Lei 688/1996: "19,5% (dezenove inteiros e cinco décimos por cento) nos demais casos"; art. 4º, I: efeitos a partir de 12/01/2024 (substituiu os 21% da Lei 5.629/2023, que nunca vigoraram). Antes: 17,5%. Fecoep 2% (art. 27-A, red. Lei 6.287/2025) só itens das alíneas d(1,5,9), g, h, k. Não confirmado em texto consolidado se houve alteração da alínea c em 2024-2026. 2027: nada encontrado. Checado em 2026-12-24.'),
  ('RR', 20, 0, 'single', DATE '2023-04-01', NULL, NULL, NULL, false, DATE '2026-12-24',
   'NÃO VERIFICADO. Secundárias: Lei RR 1.767/2022 (DOE 30/12/2022), 17%→20%, art. 46, I, d RICMS/RR, efeitos 90 dias (30/03/2023 — vigencia_inicio de input 2023-04-01 provavelmente inexata). Tentativas: transparencia.al.rr.leg.br/materias/4191/texto-original (404); nenhum resultado de sefaz.rr.gov.br/al.rr.leg.br. 2027: nada encontrado. Checado em 2026-12-24.'),
  ('RS', 17, 0, 'single', DATE '2024-01-01', NULL, NULL, NULL, false, DATE '2026-12-24',
   'NÃO VERIFICADO. Secundárias: 17% pelo art. 27, X do Livro I RICMS/RS (Dec. 37.699/1997) / Lei 8.820/1989. Tentativas: al.rs.gov.br/legis (página retornou outra lei, 10.324/1994); nenhum resultado em receita.fazenda.rs.gov.br. AMPARA 2% só itens listados. 2027: nada encontrado. Checado em 2026-12-24. | 2026-12-24 (navegador): texto da Lei 8.820/89 encontrado no portal oficial legislacao.sefaz.rs.gov.br (doc 109360), mas o conteúdo é renderizado de forma não legível automaticamente; conferir manualmente.'),
  ('SC', 17, 0, 'single', NULL, NULL, 'https://legislacao.sef.sc.gov.br/html/regulamentos/icms/ricms_01_00.htm', NULL, true, DATE '2026-12-24',
   'RICMS/SC (página SEF, atualizada 09/2026) art. 26, I: "17% (dezessete por cento), salvo quanto às mercadorias e serviços relacionados nos incisos II, III e IV". Sem nota de redação → vigência original (data não identificada). FUNDO SOCIAL/FCP não geral (não verificado em primária). 2027: nada encontrado. Checado em 2026-12-24.'),
  ('SE', 19, 0, 'single', DATE '2023-04-01', NULL, NULL, NULL, false, DATE '2026-12-24',
   'NÃO VERIFICADO. Secundárias: Lei SE 9.120/2022 elevou 18%→22% (efeitos 20/03/2023); Lei SE 9.176/2023 (DOE extra 31/03/2023) reduziu para 19% com efeitos 01/04/2023; Dec. 295/2023 ajustou RICMS. Divergência resolvida a favor de 19% só por secundárias. Tentativas: sem resultado de sefaz.se.gov.br/legislacao.se.gov.br. FECOEP só itens listados. 2027: nada encontrado. Checado em 2026-12-24. | 2026-12-24 (navegador): aleselegis.al.se.leg.br/html/l91762023 retorna 404; sem texto primário localizado.'),
  ('SP', 18, 0, 'single', NULL, NULL, 'https://legislacao.fazenda.sp.gov.br/Paginas/art052.aspx', NULL, true, DATE '2026-12-24',
   'RICMS/SP art. 52, I: "nas operações ou prestações internas, ainda que iniciadas no exterior, 18% (dezoito por cento)". Caput red. Dec. 61.838/2016; inciso I sem nota (vigência original, data não identificada). FECOEP só itens listados (não verificado em primária). 2027: nada encontrado. Checado em 2026-12-24.'),
  ('TO', 20, 0, 'single', DATE '2024-01-01', NULL, NULL, NULL, false, DATE '2026-12-24',
   'NÃO VERIFICADO. Secundárias: Lei TO 4.141/2023 (conversão MP 33/2022) alterou art. 27 Lei 1.287/2001, 18%→20%; STF ADI 7375 deslocou efeitos para 01/01/2024 (IN SEFAZ-TO 9/2023) — vigencia_inicio corrigida para 2024-01-01 com base secundária. Tentativas: nenhum resultado de sefaz.to.gov.br; versão consolidada achada só até 2013. 2027: nada encontrado. Checado em 2026-12-24.');
