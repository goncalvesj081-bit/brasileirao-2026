// Busca resultados, jogos restantes e classificação na football-data.org, valida e grava em data/<ano>/.
// Uso: FOOTBALL_DATA_KEY=... npm run update-data
// Se a validação falhar, sai com erro e não grava nada.

import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { CATALOGO, CLUBES } from "../config/clubes";
import { temporada } from "../config/temporada";
import { atualizarHistorico } from "../src/modelo/historico";
import type { EntradaHistorico, Jogo, Meta, Pessoas, Resultado } from "../src/modelo/tipos";
import { validarDados } from "../src/modelo/validar";
import { api, ErroApi, type ApiArtilheiro, type ApiLinha, type ApiPartida, type ApiTime } from "./lib/api";
import { atualizarArtilharia, criarTradutor, dataBR, normalizarPartidas, normalizarTabela } from "./lib/normalizar";
import { buscarAssistencias, buscarTecnicos } from "./lib/pessoas-auto";
import { buscarSerieB } from "./lib/serieb-espn";
import { buscarTabelaEspn } from "./lib/tabela-espn";
import { buscarCartoes } from "./lib/cartoes-espn";
import { buscarPublico } from "./lib/publico-wiki";
import { buscarPublicoClubes, type JogoPublico } from "./lib/publico-clubes";
import { anosQueFaltam, buscarTemporada, type ArquivoRetrospecto } from "./lib/retrospecto-espn";
import type { SerieB } from "../src/modelo/serieb";
import { buscarCopas } from "./lib/copas-espn";
import type { Copas } from "../src/modelo/copas";

const RAIZ = join(import.meta.dirname, "..", "data");
const DIR = join(RAIZ, String(temporada.ano));
// o retrospecto é um arquivo só, usado por todas as temporadas
const RETRO = "retrospecto.json";
const arq = (n: string) => join(n === RETRO ? RAIZ : DIR, n);

function ler<T>(nome: string, padrao: T): T {
  const p = arq(nome);
  return existsSync(p) ? (JSON.parse(readFileSync(p, "utf8")) as T) : padrao;
}

const json = (x: unknown) => JSON.stringify(x, null, 1) + "\n";

async function opcional<T>(o: string, f: () => Promise<T>): Promise<T | null> {
  try {
    return await f();
  } catch (e) {
    console.warn(`Aviso: ${o} indisponível (${(e as Error).message}). Mantendo os dados anteriores.`);
    return null;
  }
}

/** Antes da estreia: grava a tabela de jogos da ESPN, se vier inteira e tiver mudado. */
async function tabelaProvisoria(ano: number) {
  const jogos = await opcional("tabela de jogos (ESPN)", () => buscarTabelaEspn(ano));
  if (!jogos) return;
  const erros = validarDados({ clubes: CLUBES.map((c) => c.nome), resultados: [], restantes: jogos });
  if (erros.length) {
    console.warn(`Aviso: tabela da ESPN incompleta, nada gravado (${erros[0]}).`);
    return;
  }
  const novo = json({ temporada: ano, jogos } satisfies { temporada: number; jogos: Jogo[] });
  if (existsSync(arq("jogos.json")) && readFileSync(arq("jogos.json"), "utf8") === novo) {
    console.log("Nada mudou.");
    return;
  }
  writeFileSync(arq("jogos.json"), novo);
  writeFileSync(arq("meta.json"), json({ atualizado: new Date().toISOString(), aoVivo: false, fonte: "ESPN" } satisfies Meta));
  console.log("Tabela provisória gravada.");
}

async function main() {
  // tira espaços e quebras de linha que às vezes vêm junto ao colar a chave
  const chave = process.env.FOOTBALL_DATA_KEY?.trim();
  if (!chave) {
    console.error("Defina FOOTBALL_DATA_KEY (no GitHub: Settings > Secrets and variables > Actions).");
    process.exit(1);
  }
  const { competicao: C, ano } = temporada;

  const anteriores = ler<{ jogos: Resultado[] }>("resultados.json", { jogos: [] }).jogos;
  const historicoAtual = ler<EntradaHistorico[]>("historico.json", []);
  const pessoasAtual = ler<Pessoas | null>("pessoas.json", null);
  const metaAtual = ler<Meta | null>("meta.json", null);

  console.log("Buscando partidas e classificação…");
  const matches = await api<{ matches: ApiPartida[] }>(`/competitions/${C}/matches?season=${ano}`, chave)
    .then((r) => r.matches)
    .catch((e) => {
      // 404: a API ainda não criou a temporada
      if (e instanceof ErroApi && e.status === 404) return [];
      throw e;
    });
  // antes da estreia, a tabela pode não ter saído na football-data.org: vale a provisória, da ESPN
  const totalJogos = temporada.clubes * (temporada.clubes - 1);
  const antesDaEstreia = Date.now() < Date.parse(`${temporada.inicio}T00:00:00-03:00`);
  if (antesDaEstreia && matches.length < totalJogos) {
    console.log(`A tabela de ${ano} ainda não saiu na football-data.org (${matches.length} de ${totalJogos} jogos). Usando a da ESPN.`);
    await tabelaProvisoria(ano);
    return;
  }
  const { standings } = await api<{ standings: { type: string; table: ApiLinha[] }[] }>(`/competitions/${C}/standings?season=${ano}`, chave);
  const artilheiros = await opcional("artilharia", () =>
    // limite alto: todos os que marcaram, para a lista de cada clube ficar completa
    api<{ scorers: ApiArtilheiro[] }>(`/competitions/${C}/scorers?season=${ano}&limit=500`, chave).then((r) => r.scorers),
  );
  // só para os escudos
  const times = await opcional("times", () => api<{ teams: ApiTime[] }>(`/competitions/${C}/teams?season=${ano}`, chave).then((r) => r.teams));
  // técnicos e trocas pela Wikipédia; assistências pela ESPN (a football-data só traz as de quem marcou)
  const tecnicos = await opcional("técnicos (Wikipédia)", () => buscarTecnicos(ano, pessoasAtual?.tecnicos.lista));
  // antes do primeiro jogo, a ESPN ainda mostra os líderes do ano passado
  const comecou = matches.some((m) => m.status === "FINISHED");
  const assistencias = comecou ? await opcional("assistências (ESPN)", () => buscarAssistencias(ano)) : null;

  const tradutor = criarTradutor();
  const { resultados, restantes, aoVivo } = normalizarPartidas(matches, tradutor.nome);
  const total = standings.find((s) => s.type === "TOTAL")?.table ?? [];
  const oficial = normalizarTabela(total, tradutor.nome);
  let pessoas = pessoasAtual ? atualizarArtilharia(pessoasAtual, artilheiros, tradutor.nome) : null;
  if (pessoas) {
    // a data só muda quando a lista muda, senão o arquivo seria regravado a cada execução
    const hoje = dataBR(new Date());
    const bloco = <L>(antes: { atualizado: string; fonte: string; lista: L }, lista: L, fonte: string) =>
      JSON.stringify(antes.lista) === JSON.stringify(lista) && antes.fonte === fonte ? antes : { atualizado: hoje, fonte, lista };
    if (tecnicos)
      pessoas = {
        ...pessoas,
        tecnicos: bloco(pessoas.tecnicos, tecnicos.lista, "Wikipédia (en)"),
        trocas: bloco(pessoas.trocas, tecnicos.trocas, "Wikipédia (en)"),
      };
    if (assistencias) pessoas = { ...pessoas, assistencias: bloco(pessoas.assistencias, assistencias, "ESPN") };
  }
  tradutor.conferir();

  // A classificação da API às vezes demora alguns minutos para incluir um jogo recém-encerrado.
  // Se o número de jogos não bate, ela está atrasada: confere só 3V+E nela e segue com os jogos.
  const clubes = CLUBES.map((c) => c.nome);
  const jogosPorClube = new Map<string, number>();
  for (const r of resultados) for (const c of [r.mandante, r.visitante]) jogosPorClube.set(c, (jogosPorClube.get(c) ?? 0) + 1);
  const atrasada = oficial.length !== temporada.clubes || oficial.some((o) => o.j !== (jogosPorClube.get(o.clube) ?? 0));
  if (atrasada) console.warn("Aviso: a classificação da API ainda não tem todos os jogos encerrados; conferindo só 3V+E nela.");

  const erros = validarDados({
    clubes,
    resultados,
    restantes,
    tabelaOficial: atrasada ? undefined : oficial,
    resultadosAnteriores: anteriores,
  });
  for (const o of oficial) if (o.p !== 3 * o.v + o.e) erros.push(`Tabela oficial, ${o.clube}: ${o.p} pontos ≠ 3×${o.v} + ${o.e}.`);
  if (comecou && oficial.length !== temporada.clubes) erros.push(`Classificação oficial com ${oficial.length} clubes.`);

  if (erros.length) {
    console.error(`\nDados NÃO gravados. ${erros.length} problema(s):`);
    for (const e of [...new Set(erros)]) console.error(" - " + e);
    process.exit(1);
  }

  console.log(`${resultados.length} jogos disputados, ${restantes.length} restantes${aoVivo ? ", jogo em andamento" : ""}.`);
  const { historico, recalculadas } = atualizarHistorico(historicoAtual, clubes, resultados, restantes, undefined, (R) =>
    process.stdout.write(`Histórico: rodada ${R}… `),
  );
  if (recalculadas.length) console.log(`\nHistórico recalculado: ${recalculadas.join(", ")}.`);

  const novos: Record<string, string> = {
    "resultados.json": json({ temporada: ano, jogos: resultados satisfies Resultado[] }),
    "jogos.json": json({ temporada: ano, jogos: restantes satisfies Jogo[] }),
    "historico.json": json(historico),
  };
  if (pessoas) novos["pessoas.json"] = json(pessoas);
  // escudos: só https e só de clubes conhecidos; se a API não trouxer, mantém os que já existem
  const escudos = { ...ler<Record<string, string>>("escudos.json", {}) };
  for (const t of times ?? []) if (t.crest?.startsWith("https://")) escudos[tradutor.nome(t)] = t.crest;
  novos["escudos.json"] = json(Object.fromEntries(Object.entries(escudos).filter(([c]) => clubes.includes(c)).sort()));

  // Série B (ESPN, sem chave): se falhar ou vier incompleta, mantém o arquivo anterior
  try {
    const { aoVivo: _vivo, ...b } = await buscarSerieB(ano);
    const anterior = ler<SerieB | null>("serieb.json", null);
    const conteudo = (x: Omit<SerieB, "atualizado"> | null) => (x ? JSON.stringify([x.clubes, x.resultados, x.restantes, x.escudos]) : "");
    if (conteudo(b) !== conteudo(anterior)) {
      novos["serieb.json"] = json({ atualizado: new Date().toISOString(), ...b } satisfies SerieB);
      console.log(`Série B: ${b.resultados.length} jogos disputados, ${b.restantes.length} restantes.`);
    }
  } catch (e) {
    console.warn(`Aviso: Série B não atualizada (${(e as Error).message}). Mantendo data/serieb.json.`);
  }

  // cartões (ESPN) e público (Wikipédia): se falharem, mantém o arquivo anterior; a data só muda com o conteúdo
  const guardar = async (arquivo: string, o: string, f: () => Promise<Record<string, unknown>>) => {
    try {
      const novo = await f();
      const antes = ler<Record<string, unknown> | null>(arquivo, null);
      const { atualizado: _a, ...semData } = antes ?? {};
      if (JSON.stringify(semData) !== JSON.stringify(novo)) novos[arquivo] = json({ atualizado: dataBR(new Date()), ...novo });
    } catch (e) {
      console.warn(`Aviso: ${o} não atualizado (${(e as Error).message}). Mantendo data/${arquivo}.`);
    }
  };
  await guardar("cartoes.json", "cartões (ESPN)", async () => ({ lista: await buscarCartoes(ano) }));
  await guardar("publico.json", "público (Wikipédia)", () => buscarPublico(ano));

  // público de cada jogo em casa (páginas dos clubes na Wikipédia): no máximo a cada 6 horas, são ~40 consultas
  try {
    const pc = ler<{ atualizado: string; clubes: Record<string, JogoPublico[]> }>("publico-clubes.json", { atualizado: "", clubes: {} });
    if (!pc.atualizado || Date.now() - Date.parse(pc.atualizado) > 6 * 3600_000) {
      const clubes = await buscarPublicoClubes(ano);
      // clube que sumiu nesta busca (página fora do ar, limite da Wikipédia) mantém o que já tinha
      const junto = { ...pc.clubes, ...clubes };
      novos["publico-clubes.json"] = json({ atualizado: new Date().toISOString(), clubes: junto });
      console.log(`Público por clube: ${Object.keys(clubes).length} clubes com dados.`);
    }
  } catch (e) {
    console.warn(`Aviso: público por clube não atualizado (${(e as Error).message}).`);
  }

  // retrospecto: temporadas passadas (desde 2022) que ainda não estão no arquivo
  try {
    const retro = ler<ArquivoRetrospecto>(RETRO, { anos: [], jogos: [] });
    const catalogo = CATALOGO.map((c) => c.nome);
    const faltam = anosQueFaltam(retro, ano, catalogo);
    for (const a of faltam) {
      const doAno = await buscarTemporada(a);
      retro.jogos = [...retro.jogos.filter((g) => g[0] !== a), ...doAno];
      if (!retro.anos.includes(a)) retro.anos.push(a);
      console.log(`Retrospecto: temporada ${a} baixada.`);
    }
    if (faltam.length) {
      retro.clubes = catalogo;
      retro.anos.sort();
      retro.jogos.sort((x, y) => x[1].localeCompare(y[1]));
      novos[RETRO] = JSON.stringify(retro) + "\n";
    }
  } catch (e) {
    console.warn(`Aviso: retrospecto não atualizado (${(e as Error).message}).`);
  }

  // copas (ESPN, sem chave): se falhar, mantém o arquivo anterior; a data só muda quando o conteúdo muda
  try {
    const anterior = ler<Copas | null>("copas.json", null);
    const copas = await buscarCopas(ano, anterior);
    const semData = (c: Copas | null) => (c ? JSON.stringify({ ...c, atualizado: "" }) : "");
    if (semData(copas) !== semData(anterior)) {
      novos["copas.json"] = json(copas);
      console.log("Copas atualizadas.");
    }
  } catch (e) {
    console.warn(`Aviso: copas não atualizadas (${(e as Error).message}). Mantendo data/copas.json.`);
  }

  const mudaram = Object.keys(novos).filter((n) => !existsSync(arq(n)) || readFileSync(arq(n), "utf8") !== novos[n]);
  if (mudaram.length || metaAtual?.aoVivo !== aoVivo || !metaAtual) {
    const meta: Meta = { atualizado: new Date().toISOString(), aoVivo, fonte: "football-data.org" };
    novos["meta.json"] = json(meta);
    mudaram.push("meta.json");
  }
  if (!mudaram.length) {
    console.log("Nada mudou.");
    return;
  }
  // grava tudo em .tmp primeiro e só então troca, para nunca deixar a pasta pela metade
  for (const n of mudaram) writeFileSync(arq(n) + ".tmp", novos[n]);
  for (const n of mudaram) renameSync(arq(n) + ".tmp", arq(n));
  console.log(`Gravados: ${mudaram.join(", ")}.`);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
