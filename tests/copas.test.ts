import { describe, expect, it } from "vitest";
import { decidir, distribuirVagas, situacaoVagas, sortearCopa, type Copa, type Titulos } from "../src/modelo/copas";
import { criarRng } from "../src/modelo/rng";
import { classificacao } from "../src/modelo/classificacao";
import { simular } from "../src/modelo/simular";
import { NOMES, disputar, tabelaCompleta } from "./ajuda";

// 20 clubes fictícios: "C1" é o 1º colocado, "C20" o último
const ordem = Array.from({ length: 20 }, (_, i) => i);
const indice = (c: string) => (/^C\d+$/.test(c) ? +c.slice(1) - 1 : undefined);
const pos = (s: Set<number>) => [...s].map((i) => i + 1).sort((a, b) => a - b);
const T = (o: Partial<Titulos> = {}): Titulos => ({ copaDoBrasil: null, libertadores: null, sulAmericana: null, ...o });

describe("distribuição de vagas", () => {
  it("sem copas: Libertadores até o 5º, Sul-Americana do 6º ao 11º", () => {
    const d = distribuirVagas(ordem, T(), indice, 4);
    expect(pos(d.lib)).toEqual([1, 2, 3, 4, 5]);
    expect(pos(d.sula)).toEqual([6, 7, 8, 9, 10, 11]);
    expect(d.corteLib).toBe(4);
    expect(d.corteSula).toBe(10);
  });

  it("finalistas da Copa do Brasil fora do G5 entram e o corte fica no 5º", () => {
    const d = distribuirVagas(ordem, T({ copaDoBrasil: { campeao: "C9", vice: "C12" } }), indice, 4);
    expect(pos(d.lib)).toEqual([1, 2, 3, 4, 5, 9, 12]);
    // a Sula pula quem foi à Libertadores
    expect(pos(d.sula)).toEqual([6, 7, 8, 10, 11, 13]);
  });

  it("finalistas da Copa do Brasil já no G5: as duas vagas descem e vira G7", () => {
    const d = distribuirVagas(ordem, T({ copaDoBrasil: { campeao: "C1", vice: "C3" } }), indice, 4);
    expect(pos(d.lib)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(d.corteLib).toBe(6);
  });

  it("campeões da Libertadores e da Sula brasileiros e já classificados: G9", () => {
    const d = distribuirVagas(
      ordem,
      T({ copaDoBrasil: { campeao: "C1", vice: "C2" }, libertadores: "C3", sulAmericana: "C4" }),
      indice,
      4,
    );
    expect(pos(d.lib)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
  });

  it("time que ganha dois títulos libera uma vaga a mais", () => {
    const d = distribuirVagas(ordem, T({ copaDoBrasil: { campeao: "C2", vice: "C10" }, libertadores: "C2" }), indice, 4);
    // 8 vagas: C2 (títulos), C10 (vice) e 6 pela tabela
    expect(pos(d.lib)).toEqual([1, 2, 3, 4, 5, 6, 7, 10]);
  });

  it("campeão estrangeiro não muda nada", () => {
    const d = distribuirVagas(ordem, T({ libertadores: "Estudiantes" }), indice, 4);
    expect(pos(d.lib)).toEqual([1, 2, 3, 4, 5]);
  });

  it("finalista da Copa do Brasil rebaixado perde a vaga, que desce na tabela", () => {
    const d = distribuirVagas(ordem, T({ copaDoBrasil: { campeao: "C18", vice: "C8" } }), indice, 4);
    expect(pos(d.lib)).toEqual([1, 2, 3, 4, 5, 6, 8]);
    expect(d.lib.has(17)).toBe(false);
  });
});

describe("sorteio das copas", () => {
  it("saldo grande com um jogo a menos quase sempre classifica", () => {
    const rand = criarRng(1);
    let vence = 0;
    for (let i = 0; i < 4000; i++) if (decidir({ a: "A", b: "B", saldoA: 3, faltam: ["b"] }, rand) === "A") vence++;
    expect(vence / 4000).toBeGreaterThan(0.9);
  });

  it("confronto sem jogos e mando dividido fica perto de 50%", () => {
    const rand = criarRng(2);
    let vence = 0;
    for (let i = 0; i < 8000; i++) if (decidir({ a: "A", b: "B", saldoA: 0, faltam: ["a", "b"] }, rand) === "A") vence++;
    expect(vence / 8000).toBeGreaterThan(0.46);
    expect(vence / 8000).toBeLessThan(0.54);
  });

  it("semifinais levam a uma final com campeão e vice de lados diferentes da chave", () => {
    const copa: Copa = {
      nome: "X",
      finalUnica: true,
      confrontos: [
        { a: "A", b: "B", saldoA: 0, faltam: [], vencedor: "A" },
        { a: "C", b: "D", saldoA: 0, faltam: [], vencedor: "D" },
      ],
    };
    const r = sortearCopa(copa, criarRng(3))!;
    expect(new Set([r.campeao, r.vice])).toEqual(new Set(["A", "D"]));
  });

  it("copa já decidida devolve o resultado oficial", () => {
    const copa: Copa = { nome: "X", finalUnica: true, confrontos: [], campeao: "A", vice: "B" };
    expect(sortearCopa(copa, criarRng(4))).toEqual({ campeao: "A", vice: "B" });
  });
});

describe("simulação com copas", () => {
  it("as chances de Libertadores somam o total de vagas de cada campeonato", () => {
    const { resultados, restantes } = disputar(tabelaCompleta(), 30);
    const tabela = classificacao(NOMES, resultados);
    const copas = {
      atualizado: "",
      copaDoBrasil: { nome: "CdB", finalUnica: true, confrontos: [{ a: NOMES[0], b: NOMES[1], saldoA: 0, faltam: ["neutro" as const] }] },
      libertadores: { nome: "Lib", finalUnica: true, confrontos: [] },
      sulAmericana: { nome: "Sula", finalUnica: true, confrontos: [] },
    };
    const s = simular({ tabela, restantes, n: 2000, rand: criarRng(5), copas });
    // 5 pela tabela + 2 da Copa do Brasil (se um finalista cair, a vaga desce; o total é o mesmo)
    expect(s.vagaLib.reduce((a, b) => a + b, 0)).toBeCloseTo(7, 5);
    expect(s.vagaSula.reduce((a, b) => a + b, 0)).toBeCloseTo(6, 5);
    const semCopas = simular({ tabela, restantes, n: 2000, rand: criarRng(5) });
    expect(semCopas.vagaLib.reduce((a, b) => a + b, 0)).toBeCloseTo(5, 5);
  });
});

describe("pela posição x com títulos", () => {
  const { resultados, restantes } = disputar(tabelaCompleta(), 36);
  const tabela = classificacao(NOMES, resultados);
  const lanterna = tabela[19].clube;
  const vazia = { nome: "", finalUnica: true, confrontos: [] };

  it("campeão da Sul-Americana lá embaixo: entra com títulos, não pela posição", () => {
    const copas = { atualizado: "", copaDoBrasil: vazia, libertadores: vazia, sulAmericana: { ...vazia, campeao: lanterna, vice: "Boca Juniors" } };
    const s = simular({ tabela, restantes, n: 500, rand: criarRng(9), copas });
    const i = tabela.findIndex((t) => t.clube === lanterna);
    expect(s.vagaLib[i]).toBe(1);
    expect(s.posLib[i]).toBe(0);
    // a vaga dele não desce para a tabela (é vaga própria), então pela posição seguem 5
    expect(s.posLib.reduce((a, b) => a + b, 0)).toBeCloseTo(5, 5);
  });

  it("campeão da Sul-Americana já no G5: a vaga desce e a faixa vira G6 pela posição", () => {
    const lider = tabela[0].clube;
    const copas = { atualizado: "", copaDoBrasil: vazia, libertadores: vazia, sulAmericana: { ...vazia, campeao: lider, vice: "Boca Juniors" } };
    const s = simular({ tabela, restantes, n: 500, rand: criarRng(9), copas });
    expect(s.posLib.reduce((a, b) => a + b, 0)).toBeCloseTo(6, 5);
    expect(s.vagaLib.reduce((a, b) => a + b, 0)).toBeCloseTo(6, 5);
  });
});

describe("situação das vagas de título", () => {
  const copa = (o: Partial<Copa>): Copa => ({ nome: "X", confrontos: [], finalUnica: true, ...o });
  const copas = (o: { cdb?: Partial<Copa>; lib?: Partial<Copa>; sula?: Partial<Copa> }) => ({
    atualizado: "",
    copaDoBrasil: copa({ nome: "Copa do Brasil", ...o.cdb }),
    libertadores: copa({ nome: "Libertadores", ...o.lib }),
    sulAmericana: copa({ nome: "Sul-Americana", ...o.sula }),
  });
  const naA = (c: string) => c.startsWith("C");
  // C2 tem o G5 garantido; C16 não chega ao G5 e ainda pode cair; C10 não chega ao G5 e está salvo; C19 já caiu
  const g5 = (c: string) => ({ garantido: c === "C2", possivel: c === "C2" });
  const seguro = (c: string) => ({ garantido: c !== "C16" && c !== "C19", possivel: c !== "C19" });

  it("campeão da Libertadores já no G5 e finalista da Copa do Brasil: duas vagas descem; a do outro finalista, se ele cair", () => {
    const s = situacaoVagas(
      copas({
        lib: { campeao: "C2", vice: "Estudiantes" },
        cdb: { confrontos: [{ a: "C16", b: "C2", saldoA: 0, faltam: ["neutro"] }] },
        sula: { campeao: "Boca", vice: "C7" },
      }),
      naA,
      g5,
      seguro,
    );
    expect(s.titulos.map((t) => [t.clube, t.destino])).toEqual([
      ["C2", "desce"],
      ["C16", "talvez"],
      ["C2", "desce"],
    ]);
    expect(s.titulos[1].podeCair).toBe(true);
    expect([s.minimo, s.maximo]).toEqual([7, 8]);
  });

  it("finalista salvo e fora do G5 fica com a vaga; finalista já rebaixado libera a dele", () => {
    const s = situacaoVagas(copas({ cdb: { campeao: "C10", vice: "C19" } }), naA, g5, seguro);
    expect(s.titulos.map((t) => t.destino)).toEqual(["fica", "desce"]);
    expect([s.minimo, s.maximo]).toEqual([6, 6]);
  });

  it("copa ainda sem finalistas definidos aparece como indefinida", () => {
    const s = situacaoVagas(
      copas({ cdb: { confrontos: [{ a: "C1", b: "C3", saldoA: 0, faltam: ["a", "b"] }, { a: "C5", b: "C9", saldoA: 0, faltam: ["a", "b"] }] } }),
      naA,
      g5,
      seguro,
    );
    expect(s.titulos).toEqual([]);
    expect(s.indefinidas).toEqual(["Copa do Brasil"]);
  });
});
