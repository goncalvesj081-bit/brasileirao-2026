import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { CLUBES, clubePorNomeApi, clubesDe } from "../config/clubes";
import { ANO_ATUAL, ARQUIVADAS, temporada } from "../config/temporada";
import { anosQueFaltam } from "../scripts/lib/retrospecto-espn";
import { lerTabelaEspn } from "../scripts/lib/tabela-espn";
import { docBolao } from "../src/modelo/bolao";
import { classificacao } from "../src/modelo/classificacao";
import { copasIniciais, distribuirVagas, sortearTitulos, TIME_DE_FORA, type Copas } from "../src/modelo/copas";
import { retrospecto } from "../src/modelo/retrospecto";
import { criarRng } from "../src/modelo/rng";
import { simular } from "../src/modelo/simular";
import type { Resultado } from "../src/modelo/tipos";
import { tabelaCompleta } from "./ajuda";

const DADOS = join(import.meta.dirname, "..", "data");
const ler = (ano: number, n: string) => JSON.parse(readFileSync(join(DADOS, String(ano), n), "utf8"));
const ARQUIVOS = ["cartoes", "copas", "escudos", "historico", "jogos", "meta", "pessoas", "publico-clubes", "publico", "resultados", "serieb"];

describe("temporadas", () => {
  it.each([ANO_ATUAL, ...ARQUIVADAS])("%i tem 20 clubes e todos os arquivos de dados", (ano) => {
    expect(clubesDe(ano)).toHaveLength(temporada.clubes);
    for (const n of ARQUIVOS) expect(existsSync(join(DADOS, String(ano), `${n}.json`)), n).toBe(true);
    expect(ler(ano, "resultados.json").temporada).toBe(ano);
  });

  it.each(ARQUIVADAS)("%i está completa no arquivo", (ano) => {
    expect(ler(ano, "jogos.json").jogos).toHaveLength(0);
    expect(ler(ano, "resultados.json").jogos).toHaveLength(380);
  });

  it("de um ano para o outro, saem os quatro últimos e entram quatro", () => {
    for (const ano of ARQUIVADAS) {
      const final = classificacao(clubesDe(ano).map((c) => c.nome), ler(ano, "resultados.json").jogos as Resultado[]).map((l) => l.clube);
      const seguinte = clubesDe(ano + 1).map((c) => c.nome);
      expect(final.filter((c) => !seguinte.includes(c))).toEqual(final.slice(-4));
    }
  });
});

describe("clubes de nome parecido", () => {
  it.each([
    ["Grêmio Novorizontino", "Novorizontino"],
    ["Grêmio FBPA", "Grêmio"],
    ["Vila Nova FC", "Vila Nova"],
    ["EC Juventude", "Juventude"],
    ["Fortaleza EC", "Fortaleza"],
    ["Botafogo FR", "Botafogo"],
    ["Clube Atlético Mineiro", "Atlético-MG"],
  ])("%s é %s", (api, nome) => expect(clubePorNomeApi(api)?.nome).toBe(nome));
  it.each(["Fortaleza CEIF", "Botafogo-SP", "América Mineiro", "Juventude Samas"])("%s não é da lista", (api) => expect(clubePorNomeApi(api)).toBe(null));
});

describe("copas antes do mata-mata", () => {
  const nomes = CLUBES.map((c) => c.nome);
  const previstas = { libertadores: { clubes: nomes.slice(0, 8), fora: 8 }, sulAmericana: { clubes: nomes.slice(8, 14), fora: 10 } };
  const copas = copasIniciais(nomes, previstas);

  it("sorteia campeão e vice da Copa do Brasil entre os 20, e os continentais entre os candidatos", () => {
    const rand = criarRng(1);
    for (let k = 0; k < 300; k++) {
      const t = sortearTitulos(copas, rand);
      expect(nomes).toContain(t.copaDoBrasil!.campeao);
      expect(nomes).toContain(t.copaDoBrasil!.vice);
      expect(t.copaDoBrasil!.campeao).not.toBe(t.copaDoBrasil!.vice);
      expect([...previstas.libertadores.clubes, TIME_DE_FORA]).toContain(t.libertadores);
      expect([...previstas.sulAmericana.clubes, TIME_DE_FORA]).toContain(t.sulAmericana);
    }
  });

  it("as duas vagas da Copa do Brasil contam desde a primeira rodada", () => {
    const r = simular({ tabela: classificacao(nomes, []), restantes: tabelaCompleta(nomes), n: 400, rand: criarRng(2), copas });
    const vagas = r.vagaLib.reduce((a, b) => a + b, 0);
    expect(vagas).toBeGreaterThanOrEqual(7);
    expect(vagas).toBeLessThanOrEqual(9);
  });

  it("os brasileiros nas copas de 2027 são os que 2026 classificou", () => {
    const nomes26 = clubesDe(2026).map((c) => c.nome);
    const ordem = classificacao(nomes26, ler(2026, "resultados.json").jogos as Resultado[]).map((l) => l.clube);
    const c = ler(2026, "copas.json") as Copas;
    const v = distribuirVagas(
      ordem.map((_, i) => i),
      { copaDoBrasil: { campeao: c.copaDoBrasil.campeao!, vice: c.copaDoBrasil.vice! }, libertadores: c.libertadores.campeao!, sulAmericana: c.sulAmericana.campeao! },
      (x) => (ordem.includes(x) ? ordem.indexOf(x) : undefined),
      4,
    );
    const de = (s: Set<number>) => [...s].map((i) => ordem[i]).sort();
    const gravadas = ler(2027, "copas.json") as Copas;
    if (!gravadas.libertadores.candidatos) return; // o mata-mata já começou
    expect(de(v.lib)).toEqual([...gravadas.libertadores.candidatos.clubes].sort());
    expect(de(v.sula)).toEqual([...gravadas.sulAmericana.candidatos!.clubes].sort());
  });
});

describe("tabela provisória da ESPN", () => {
  const ev = (id: string, date: string, m: string, v: string, slug = "2027-brasileiro-serie-a") => ({
    id, date, season: { slug },
    competitions: [{ timeValid: false, competitors: [{ homeAway: "home" as const, team: { displayName: m } }, { homeAway: "away" as const, team: { displayName: v } }] }],
  });
  it("deduz a rodada pela ordem dos jogos e ignora repetidos e outras competições", () => {
    const j = lerTabelaEspn([
      ev("2", "2027-02-03T20:00Z", "Flamengo", "Vila Nova"),
      ev("1", "2027-01-27T20:00Z", "Vila Nova", "Flamengo"),
      ev("1", "2027-01-27T20:00Z", "Vila Nova", "Flamengo"),
      ev("3", "2027-01-20T20:00Z", "Bahia", "Flamengo", "2027-supercopa"),
    ]);
    expect(j).toEqual([
      { id: "espn-1", rodada: 1, mandante: "Vila Nova", visitante: "Flamengo", data: "2027-01-27T20:00:00Z", semHora: true },
      { id: "espn-2", rodada: 2, mandante: "Flamengo", visitante: "Vila Nova", data: "2027-02-03T20:00:00Z", semHora: true },
    ]);
  });
});

describe("o que atravessa as temporadas", () => {
  it("o bolão de 2026 mantém os documentos antigos e o de 2027 usa outros", () => {
    expect([docBolao("ranking", 2026), docBolao("rodada", 2026, 3)]).toEqual(["ranking", "rodada-3"]);
    expect([docBolao("ranking", 2027), docBolao("rodada", 2027, 3)]).toEqual(["ranking-2027", "rodada-2027-3"]);
  });

  it("clube novo no catálogo faz baixar de novo os anos do retrospecto", () => {
    const retro = { clubes: ["Bahia"], anos: [2022, 2023, 2024, 2025], jogos: [] };
    expect(anosQueFaltam(retro, 2027, ["Bahia"])).toEqual([2026]);
    expect(anosQueFaltam(retro, 2027, ["Bahia", "Fortaleza"])).toEqual([2022, 2023, 2024, 2025, 2026]);
  });

  it("no arquivo de um ano, o retrospecto não conta o próprio ano duas vezes nem os seguintes", () => {
    const jogo = { id: "1", rodada: 1, mandante: "Bahia", visitante: "Santos", data: "2026-02-01T00:00:00Z", gm: 1, gv: 0 };
    const antigos: [number, string, string, string, number, number][] = [
      [2025, "2025-05-01T00:00Z", "Bahia", "Santos", 2, 2],
      [2026, "2026-02-01T00:00Z", "Bahia", "Santos", 1, 0],
      [2027, "2027-02-01T00:00Z", "Bahia", "Santos", 0, 3],
    ];
    expect(retrospecto("Bahia", "Santos", antigos, [jogo], 2026).jogos).toHaveLength(2);
  });
});
