// Dados do campeonato e tudo que se calcula direto deles (sem simulação).

import resultadosJson from "@dados/resultados.json";
import jogosJson from "@dados/jogos.json";
import historicoJson from "@dados/historico.json";
import pessoasJson from "@dados/pessoas.json";
import metaJson from "@dados/meta.json";
import escudosJson from "@dados/escudos.json";
import copasJson from "@dados/copas.json";
import cartoesJson from "@dados/cartoes.json";
import publicoJson from "@dados/publico.json";
import retrospectoJson from "../data/retrospecto.json";
import publicoClubesJson from "@dados/publico-clubes.json";
import { CLUBES } from "../config/clubes";
import { temporada } from "../config/temporada";
import { classificacao } from "./modelo/classificacao";
import type { Copas } from "./modelo/copas";
import { chaveDosResultados } from "./modelo/historico";
import { ehAdiado, inicioDasRodadas } from "./modelo/rodadas";
import { diaMes } from "./ui/formato";
import type { EntradaHistorico, Jogo, Lance, Linha, Meta, Pessoas, Resultado } from "./modelo/tipos";

export const resultados = resultadosJson.jogos as Resultado[];
export const restantes = jogosJson.jogos as Jogo[];
export const historico = historicoJson as unknown as EntradaHistorico[];
export const pessoas = pessoasJson as unknown as Pessoas;
export const meta = metaJson as Meta;
export const escudos = escudosJson as Record<string, string>;
export const copas = copasJson as unknown as Copas;
/** [jogador, clube, amarelos, vermelhos, situação] */
export const cartoes = cartoesJson as unknown as { atualizado: string; lista: [string, string, number, number, "suspenso" | "pendurado" | ""][] };
/** [público, mandante, placar, visitante, estádio, data, rodada] */
type LinhaPublico = [number, string, string, string, string, string, number];
/** Jogos de temporadas passadas entre os clubes atuais (para o retrospecto) */
export const retrospectoAntigo = retrospectoJson as unknown as { anos: number[]; jogos: [number, string, string, string, number, number][] };
export const publico = publicoJson as unknown as { atualizado: string; maiores: LinhaPublico[]; menores: LinhaPublico[] };

export const nomesClubes = CLUBES.map((c) => c.nome);
export const tabela: Linha[] = classificacao(nomesClubes, resultados);
export const posicao = (clube: string) => tabela.findIndex((t) => t.clube === clube);
export const linhaDe = (clube: string) => tabela.find((t) => t.clube === clube)!;

/** A tabela de jogos da temporada ainda não saiu. */
export const semTabela = !resultados.length && !restantes.length;

/** Semente da simulação real: com os mesmos resultados, os mesmos números. */
export const sementeReal = parseInt(chaveDosResultados(resultados).split("-").pop()!, 16);

/** Chave estável de um jogo para guardar placares do usuário (não muda se o id da fonte mudar). */
export const confronto = (g: Jogo) => `${g.mandante}|${g.visitante}`;

const adiadosSet = new Set(restantes.filter((g) => ehAdiado(g, resultados, restantes)).map(confronto));
export const adiado = (g: Jogo) => adiadosSet.has(confronto(g));
export const jogosAdiados = restantes.filter(adiado);

/** Rodadas com jogo por disputar, sem contar os adiados. */
export const rodadasAbertas = [...new Set(restantes.filter((g) => !adiado(g)).map((g) => g.rodada))].sort((a, b) => a - b);
export const proximaRodada = rodadasAbertas[0] ?? null;

/** Todas as rodadas que ainda têm algum jogo (inclusive adiado), para a tela da rodada. */
export const rodadasComJogo = [...new Set(restantes.map((g) => g.rodada))].sort((a, b) => a - b);

const inicio = inicioDasRodadas([...resultados, ...restantes]);
/** Ordena jogos restantes por data; sem data vai para o fim. */
export function porData(a: Jogo, b: Jogo): number {
  const ta = a.data ? Date.parse(a.data) : (inicio.get(a.rodada) ?? 0) + 1e13;
  const tb = b.data ? Date.parse(b.data) : (inicio.get(b.rodada) ?? 0) + 1e13;
  return ta - tb || a.mandante.localeCompare(b.mandante, "pt");
}

export function rotuloRodada(r: number): string {
  return `${r}ª rodada`;
}

/** Linha de situação: "31ª rodada: faltam 5 jogos" ou "Próxima: 32ª rodada". */
export function situacao(): string {
  if (!resultados.length) return `Começa em ${diaMes(temporada.inicio)}`;
  if (proximaRodada == null) return restantes.length ? "Só faltam jogos adiados" : "Campeonato encerrado";
  const faltam = restantes.filter((g) => g.rodada === proximaRodada && !adiado(g)).length;
  const jogados = resultados.filter((r) => r.rodada === proximaRodada).length;
  return jogados ? `${proximaRodada}ª rodada: falta${faltam > 1 ? "m" : ""} ${faltam} jogo${faltam > 1 ? "s" : ""}` : `Próxima: ${proximaRodada}ª rodada`;
}

/**
 * Placar ao vivo (ESPN, no navegador): marca o jogo em andamento e, quando ele termina, já o conta como
 * resultado (provisório até a próxima atualização oficial). Devolve se mudou algo e se entrou resultado novo.
 */
export function aplicarPlacares(ps: { mandante: string; visitante: string; gm: number; gv: number; fim: boolean; minuto: string; lances?: Lance[] }[]): { mudou: boolean; resultadoNovo: boolean } {
  let mudou = false,
    resultadoNovo = false;
  for (const p of ps) {
    const k = restantes.findIndex((g) => g.mandante === p.mandante && g.visitante === p.visitante);
    if (k < 0) {
      // já encerrado nesta visita: só atualiza os lances
      const r = resultados.find((g) => g.provisorio && g.mandante === p.mandante && g.visitante === p.visitante);
      if (r && p.lances && JSON.stringify(r.lances) !== JSON.stringify(p.lances)) {
        r.lances = p.lances;
        mudou = true;
      }
      continue;
    }
    const g = restantes[k];
    if (p.fim) {
      const { aoVivo: _v, ...base } = g;
      resultados.push({ ...base, data: g.data ?? new Date().toISOString(), gm: p.gm, gv: p.gv, provisorio: true, lances: p.lances });
      restantes.splice(k, 1);
      mudou = resultadoNovo = true;
      continue;
    }
    const min = Number.parseInt(p.minuto, 10);
    const novo = { gm: p.gm, gv: p.gv, minuto: Number.isFinite(min) ? min : null, rotulo: p.minuto, lances: p.lances };
    if (JSON.stringify(g.aoVivo) !== JSON.stringify(novo)) {
      g.aoVivo = novo;
      mudou = true;
    }
  }
  if (resultadoNovo) tabela.splice(0, tabela.length, ...classificacao(nomesClubes, resultados));
  meta.aoVivo = restantes.some((g) => g.aoVivo);
  return { mudou, resultadoNovo };
}

/** Público dos jogos em casa (páginas dos clubes na Wikipédia), mais os da lista de maiores e menores públicos. */
const publicoClubes = publicoClubesJson as unknown as { atualizado: string; clubes: Record<string, [string, string, string, number][]> };
export function publicoEmCasa(clube: string): { media: number; jogos: number; maior: [string, number] | null; emCasa: number } {
  const porAdversario = new Map<string, number>();
  for (const [, m, v, n] of publicoClubes.clubes[clube] ?? []) if (m === clube) porAdversario.set(v, n);
  for (const l of [...publico.maiores, ...publico.menores]) if (l[1] === clube && !porAdversario.has(l[3])) porAdversario.set(l[3], l[0]);
  const ns = [...porAdversario.values()];
  const emCasa = resultados.filter((g) => g.mandante === clube).length;
  const maior = [...porAdversario.entries()].sort((a, b) => b[1] - a[1])[0] ?? null;
  return { media: ns.length ? ns.reduce((a, b) => a + b, 0) / ns.length : 0, jogos: ns.length, maior, emCasa };
}
