// Copas que mexem nas vagas do Brasileirão: Copa do Brasil (campeão e vice vão à Libertadores),
// Libertadores e Sul-Americana (o campeão vai à próxima Libertadores). O estado de cada uma fica em
// data/copas.json; o que falta disputar é sorteado em cada simulação.

import { temporada } from "../../config/temporada";
import { golsEsperados, golsNeutro, type Forcas } from "./forcas";
import { sortearPoisson } from "./poisson";

export type Mando = "a" | "b" | "neutro";

/** Um confronto em andamento: `saldoA` é o saldo de gols de `a` nos jogos já disputados. */
export interface Confronto {
  a: string;
  b: string;
  saldoA: number;
  /** quem manda cada jogo que falta (vazio = confronto decidido pelo saldo) */
  faltam: Mando[];
  /** quando o confronto já acabou */
  vencedor?: string;
}

export interface Copa {
  nome: string;
  /** confrontos da fase atual, na ordem da chave: vencedor do 1º enfrenta o do 2º, e assim por diante */
  confrontos: Confronto[];
  /** a final (e as fases seguintes) é em jogo único em campo neutro? */
  finalUnica: boolean;
  campeao?: string;
  vice?: string;
}

export interface Copas {
  atualizado: string;
  /** datas (ISO) dos jogos de copa ainda por disputar; deixam a atualização de 10 em 10 minutos ligada nesses dias */
  jogos?: string[];
  copaDoBrasil: Copa;
  libertadores: Copa;
  sulAmericana: Copa;
}

// sem saber a força de times de fora do Brasileirão, cada time é tratado como médio
const MEDIA = temporada.modelo.mediaGolsPadrao;

/** Gols esperados de "a" e "b" num jogo da copa; sem informação, os dois são médios. */
export type GolsCopa = (a: string, b: string, mando: Mando) => [number, number];

const golsMedios: GolsCopa = (_a, _b, mando) => [
  MEDIA * (mando === "a" ? temporada.modelo.fatorCasa : mando === "b" ? temporada.modelo.fatorFora : 1),
  MEDIA * (mando === "b" ? temporada.modelo.fatorCasa : mando === "a" ? temporada.modelo.fatorFora : 1),
];

/** Vencedor de um confronto: soma o saldo dos jogos que faltam; empate no agregado vai aos pênaltis (50%). */
export function decidir(c: Confronto, rand: () => number, gols: GolsCopa = golsMedios): string {
  if (c.vencedor) return c.vencedor;
  let saldo = c.saldoA;
  for (const m of c.faltam) {
    const [la, lb] = gols(c.a, c.b, m);
    saldo += sortearPoisson(la, rand) - sortearPoisson(lb, rand);
  }
  if (saldo > 0) return c.a;
  if (saldo < 0) return c.b;
  return rand() < 0.5 ? c.a : c.b;
}

/** Sorteia o que falta da copa e devolve campeão e vice. */
export function sortearCopa(copa: Copa, rand: () => number, gols?: GolsCopa): { campeao: string; vice: string } | null {
  if (copa.campeao && copa.vice) return { campeao: copa.campeao, vice: copa.vice };
  if (!copa.confrontos.length) return null;
  // a fase atual já é a final
  if (copa.confrontos.length === 1) {
    const c = copa.confrontos[0];
    const campeao = decidir(c, rand, gols);
    return { campeao, vice: campeao === c.a ? c.b : c.a };
  }
  let vivos = copa.confrontos.map((c) => decidir(c, rand, gols));
  for (;;) {
    const final = vivos.length === 2;
    const prox: string[] = [];
    for (let i = 0; i + 1 < vivos.length; i += 2) {
      const a = vivos[i],
        b = vivos[i + 1];
      const faltam: Mando[] = final && copa.finalUnica ? ["neutro"] : ["a", "b"];
      const venc = decidir({ a, b, saldoA: 0, faltam }, rand, gols);
      if (final) return { campeao: venc, vice: venc === a ? b : a };
      prox.push(venc);
    }
    vivos = prox;
  }
}

export interface Titulos {
  copaDoBrasil: { campeao: string; vice: string } | null;
  libertadores: string | null;
  sulAmericana: string | null;
}

export function sortearTitulos(copas: Copas, rand: () => number, gols?: GolsCopa): Titulos {
  return {
    copaDoBrasil: sortearCopa(copas.copaDoBrasil, rand, gols),
    libertadores: sortearCopa(copas.libertadores, rand, gols)?.campeao ?? null,
    sulAmericana: sortearCopa(copas.sulAmericana, rand, gols)?.campeao ?? null,
  };
}

/** Força dos times nas copas: a do Brasileirão para quem está nele; times de fora contam como médios. */
export function golsPelasForcas(F: Forcas): GolsCopa {
  // poucos confrontos possíveis: calcula cada um uma vez só
  const memo = new Map<string, [number, number]>();
  return (a, b, mando) => {
    const k = a + "|" + b + "|" + mando;
    let r = memo.get(k);
    if (!r) {
      r = mando === "a" ? golsEsperados(F, a, b) : mando === "b" ? inverter(golsEsperados(F, b, a)) : golsNeutro(F, a, b);
      memo.set(k, r);
    }
    return r;
  };
}
const inverter = ([x, y]: [number, number]): [number, number] => [y, x];

export const VAGAS = {
  /** Brasileirão: 1º ao 4º na fase de grupos e 5º na pré */
  libertadoresLiga: 5,
  /** Copa do Brasil: campeão (grupos) e vice (pré) */
  libertadoresCopa: 2,
  sulAmericana: 6,
};

export interface Distribuicao {
  /** índices (na ordem final) de quem vai à Libertadores, por qualquer caminho */
  lib: Set<number>;
  sula: Set<number>;
  /** pior posição (0-based) que entrou na Libertadores pela tabela; -1 se nenhuma */
  corteLib: number;
  corteSula: number;
}

/**
 * Distribui as vagas a partir da ordem final (índices de clube, do 1º ao último) e dos títulos.
 * Regra: os classificados por título ficam com a vaga; as vagas que sobram (porque o time já estava
 * classificado por outro caminho, ou porque caiu para a Série B) descem para o melhor colocado ainda sem vaga.
 */
export function distribuirVagas(ordem: number[], titulos: Titulos, indice: (clube: string) => number | undefined, rebaixados: number): Distribuicao {
  const n = ordem.length;
  const posicao = new Map(ordem.map((c, p) => [c, p]));
  const caiu = (c: number) => (posicao.get(c) ?? 0) >= n - rebaixados;

  let total = VAGAS.libertadoresLiga;
  const porTitulo = new Set<number>();
  // campeões continentais: vaga própria, mesmo que caiam (regra da Conmebol)
  for (const c of [titulos.libertadores, titulos.sulAmericana]) {
    const i = c ? indice(c) : undefined;
    if (i === undefined) continue;
    total++;
    porTitulo.add(i);
  }
  // finalistas da Copa do Brasil: só se estiverem na Série A do ano seguinte; um finalista de fora
  // da Série A atual (que pode subir) fica com a vaga e ela não desce para a tabela
  for (const c of titulos.copaDoBrasil ? [titulos.copaDoBrasil.campeao, titulos.copaDoBrasil.vice] : []) {
    const i = indice(c);
    if (i === undefined) continue;
    total++;
    if (!caiu(i)) porTitulo.add(i);
  }

  const lib = new Set(porTitulo);
  let pelaTabela = total - porTitulo.size;
  let corteLib = -1;
  for (let p = 0; p < n && pelaTabela > 0; p++) {
    const c = ordem[p];
    if (lib.has(c) || caiu(c)) continue;
    lib.add(c);
    pelaTabela--;
    corteLib = p;
  }
  const sula = new Set<number>();
  let corteSula = -1;
  for (let p = 0; p < n && sula.size < VAGAS.sulAmericana; p++) {
    const c = ordem[p];
    if (lib.has(c) || caiu(c)) continue;
    sula.add(c);
    corteSula = p;
  }
  return { lib, sula, corteLib, corteSula };
}

// ---------- vagas que as copas já abriram (sem sortear nada) ----------

/**
 * O que acontece com uma vaga de título:
 * - "desce": o clube já tem vaga garantida pela tabela (ou já pegou outra por título), então ela vai para o próximo colocado;
 * - "fica": o clube não chega ao G5 nem pode cair, então ele mesmo ocupa a vaga;
 * - "talvez": depende de onde o clube termina (G5 e, na Copa do Brasil, rebaixamento).
 */
export type DestinoVaga = "desce" | "fica" | "talvez";

export interface VagaDeTitulo {
  copa: string;
  clube: string;
  /** "campeão", "vice" ou "finalista" (final da Copa do Brasil ainda por jogar: os dois vão) */
  papel: "campeão" | "vice" | "finalista";
  destino: DestinoVaga;
  /** só na Copa do Brasil: o clube ainda pode cair (aí a vaga desce) */
  podeCair: boolean;
  /** só na Copa do Brasil: o clube já caiu com certeza */
  caiu: boolean;
  /** o clube ainda pode terminar no G5 pela tabela */
  podeG5: boolean;
}

export interface SituacaoVagas {
  pelaTabela: number;
  /** vagas de título já certas (finalistas da Copa do Brasil e campeões continentais brasileiros da Série A) */
  titulos: VagaDeTitulo[];
  /** copas cujos donos das vagas ainda não estão definidos */
  indefinidas: string[];
  /** a Libertadores vai, no mínimo e no máximo, até esta posição (1-based), contando só as vagas que já existem */
  minimo: number;
  maximo: number;
}

/**
 * Situação das vagas de título hoje. `g5` e `seguro` dizem, para um clube, se ele já tem o G5 garantido,
 * se ainda pode chegar lá, se já está livre da queda e se ainda pode se livrar dela (contas de matematica.ts).
 */
export function situacaoVagas(
  copas: Copas,
  naSerieA: (clube: string) => boolean,
  g5: (clube: string) => { garantido: boolean; possivel: boolean },
  seguro: (clube: string) => { garantido: boolean; possivel: boolean },
): SituacaoVagas {
  const titulos: VagaDeTitulo[] = [];
  const indefinidas: string[] = [];
  const jaTem = new Set<string>();
  const add = (copa: string, clube: string, papel: VagaDeTitulo["papel"], cbf: boolean) => {
    const g = g5(clube);
    const s = cbf ? seguro(clube) : { garantido: true, possivel: true };
    const caiu = cbf && !s.possivel;
    let destino: DestinoVaga;
    // vaga de quem já tem outra vaga de título, de quem já está no G5 ou (Copa do Brasil) de quem já caiu: desce
    if (jaTem.has(clube) || g.garantido || caiu) destino = "desce";
    else if (!g.possivel && s.garantido) destino = "fica";
    else destino = "talvez";
    if (!caiu) jaTem.add(clube);
    titulos.push({ copa, clube, papel, destino, podeCair: cbf && !s.garantido, caiu, podeG5: g.possivel });
  };

  // continentais primeiro: a vaga é do campeão mesmo que ele caia
  for (const copa of [copas.libertadores, copas.sulAmericana]) {
    if (copa.campeao) {
      if (naSerieA(copa.campeao)) add(copa.nome, copa.campeao, "campeão", false);
    } else if (copa.confrontos.some((c) => naSerieA(c.a) || naSerieA(c.b))) indefinidas.push(copa.nome);
  }
  const cdb = copas.copaDoBrasil;
  if (cdb.campeao && cdb.vice) {
    for (const [c, papel] of [[cdb.campeao, "campeão"], [cdb.vice, "vice"]] as const) if (naSerieA(c)) add(cdb.nome, c, papel, true);
  } else if (cdb.confrontos.length === 1 && !cdb.confrontos[0].vencedor) {
    for (const c of [cdb.confrontos[0].a, cdb.confrontos[0].b]) if (naSerieA(c)) add(cdb.nome, c, "finalista", true);
  } else if (cdb.confrontos.length) indefinidas.push(cdb.nome);

  const pelaTabela = VAGAS.libertadoresLiga;
  const desce = titulos.filter((t) => t.destino === "desce").length;
  const talvez = titulos.filter((t) => t.destino === "talvez").length;
  return { pelaTabela, titulos, indefinidas, minimo: pelaTabela + desce, maximo: pelaTabela + desce + talvez };
}
