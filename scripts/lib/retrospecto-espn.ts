// Jogos de temporadas passadas da Série A (ESPN, sem chave) entre os clubes do catálogo (config/clubes.ts),
// para o retrospecto de cada confronto. Temporada passada não muda: só baixa de novo quando entra clube no catálogo.

import { clubePorNomeApi } from "../../config/clubes";

import type { JogoAntigo } from "../../src/modelo/retrospecto";
export type { JogoAntigo };

interface EventoAntigo {
  id: string;
  date: string;
  season?: { slug?: string };
  status: { type: { completed?: boolean; name: string } };
  competitions: { competitors: { homeAway: "home" | "away"; score?: string; team: { displayName: string } }[] }[];
}

export function lerTemporada(ano: number, eventos: EventoAntigo[]): JogoAntigo[] {
  const vistos = new Set<string>();
  const out: JogoAntigo[] = [];
  for (const e of eventos) {
    if (vistos.has(e.id)) continue;
    vistos.add(e.id);
    if (e.season?.slug && !/serie-a/.test(e.season.slug)) continue;
    if (!(e.status.type.completed || /FULL_TIME|FINAL/.test(e.status.type.name))) continue;
    const cs = e.competitions?.[0]?.competitors ?? [];
    const h = cs.find((c) => c.homeAway === "home"),
      a = cs.find((c) => c.homeAway === "away");
    const nome = (n?: string) => clubePorNomeApi(n)?.nome;
    const m = nome(h?.team.displayName),
      v = nome(a?.team.displayName);
    if (!m || !v) continue;
    out.push([ano, e.date, m, v, Number(h!.score ?? 0), Number(a!.score ?? 0)]);
  }
  return out.sort((x, y) => x[1].localeCompare(y[1]));
}

export interface ArquivoRetrospecto {
  /** clubes procurados quando os anos foram baixados */
  clubes?: string[];
  anos: number[];
  jogos: JogoAntigo[];
}

/** Anos que faltam baixar: os que não estão no arquivo ou, se entrou clube novo no catálogo, todos. */
export function anosQueFaltam(retro: ArquivoRetrospecto, ano: number, clubes: string[]): number[] {
  const novo = clubes.some((c) => !retro.clubes?.includes(c));
  return Array.from({ length: ano - 2022 }, (_, k) => 2022 + k).filter((a) => novo || !retro.anos.includes(a));
}

export async function buscarTemporada(ano: number): Promise<JogoAntigo[]> {
  const eventos: EventoAntigo[] = [];
  for (let m = 1; m <= 12; m++) {
    const r = await fetch(`https://site.api.espn.com/apis/site/v2/sports/soccer/bra.1/scoreboard?dates=${ano}${String(m).padStart(2, "0")}&limit=500`, {
      headers: { "User-Agent": "brasileirao-2026-site" },
    });
    if (!r.ok) throw new Error(`ESPN ${ano}, mês ${m}: HTTP ${r.status}`);
    eventos.push(...(((await r.json()) as { events?: EventoAntigo[] }).events ?? []));
  }
  const jogos = lerTemporada(ano, eventos);
  if (jogos.length < 30) throw new Error(`só ${jogos.length} jogos de ${ano}`);
  return jogos;
}
