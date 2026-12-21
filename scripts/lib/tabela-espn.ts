// Tabela de jogos da Série A pela ESPN (sem chave), usada antes da estreia enquanto a football-data.org
// não publica a dela. A ESPN não informa a rodada: ela é a ordem do jogo para os dois times.

import { clubePorNomeApi } from "../../config/clubes";
import type { Jogo } from "../../src/modelo/tipos";

export interface EventoTabela {
  id: string;
  date: string;
  season?: { slug?: string };
  competitions: { timeValid?: boolean; competitors: { homeAway: "home" | "away"; team: { displayName: string } }[] }[];
}

/** Ids provisórios começam com isto; o bolão os ignora, porque mudam quando a tabela oficial chega. */
export const PREFIXO_PROVISORIO = "espn-";

export function lerTabelaEspn(eventos: EventoTabela[]): Jogo[] {
  const vistos = new Set<string>();
  const jogos: Jogo[] = [];
  const nJogos = new Map<string, number>();
  for (const e of [...eventos].sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id))) {
    if (vistos.has(e.id) || (e.season?.slug && !/serie-a/.test(e.season.slug))) continue;
    vistos.add(e.id);
    const c = e.competitions[0];
    const time = (lado: "home" | "away") => {
      const n = c.competitors.find((x) => x.homeAway === lado)?.team.displayName ?? "";
      return clubePorNomeApi(n)?.nome ?? n;
    };
    const mandante = time("home"),
      visitante = time("away");
    const m = (nJogos.get(mandante) ?? 0) + 1,
      v = (nJogos.get(visitante) ?? 0) + 1;
    nJogos.set(mandante, m);
    nJogos.set(visitante, v);
    const g: Jogo = { id: PREFIXO_PROVISORIO + e.id, rodada: Math.max(m, v), mandante, visitante, data: new Date(e.date).toISOString().replace(".000Z", "Z") };
    jogos.push(c.timeValid === false ? { ...g, semHora: true } : g);
  }
  return jogos.sort((a, b) => a.rodada - b.rodada || a.data!.localeCompare(b.data!) || a.mandante.localeCompare(b.mandante, "pt"));
}

export async function buscarTabelaEspn(ano: number): Promise<Jogo[]> {
  const eventos: EventoTabela[] = [];
  for (let m = 1; m <= 12; m++) {
    const r = await fetch(`https://site.api.espn.com/apis/site/v2/sports/soccer/bra.1/scoreboard?dates=${ano}${String(m).padStart(2, "0")}&limit=500`, {
      headers: { "User-Agent": "brasileirao-2026-site" },
    });
    if (!r.ok) throw new Error(`ESPN tabela, mês ${m}: HTTP ${r.status}`);
    eventos.push(...(((await r.json()) as { events?: EventoTabela[] }).events ?? []));
  }
  return lerTabelaEspn(eventos);
}
