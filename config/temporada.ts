// Tudo que muda de um ano para outro fica aqui. Passo a passo da virada: README, "Virar a temporada".

/** Temporada que o site mostra na página principal e que a atualização automática preenche. */
export const ANO_ATUAL: number = 2027;
/** Temporadas encerradas: ficam no site em /<ano>/, com os dados de data/<ano>/. */
export const ARQUIVADAS: number[] = [2026];

// Os scripts, os testes e a publicação escolhem outra temporada com a variável TEMPORADA (ex.: TEMPORADA=2026).
// No site, o Vite grava o valor em __TEMPORADA__ na hora de gerar cada versão.
declare const __TEMPORADA__: string;
const pedida = typeof __TEMPORADA__ !== "undefined" ? __TEMPORADA__ : typeof process !== "undefined" ? process.env.TEMPORADA : "";
const ano = pedida ? Number(pedida) : ANO_ATUAL;
if (![ANO_ATUAL, ...ARQUIVADAS].includes(ano)) throw new Error(`Temporada desconhecida: ${pedida}.`);

export interface DatasTemporada {
  /** primeiro e último dia do campeonato (AAAA-MM-DD) */
  inicio: string;
  fim: string;
  /** início da Série B */
  inicioSerieB: string;
  /** parada no meio do campeonato */
  pausa?: { de: string; ate: string; motivo: string };
  /**
   * Quem disputa cada copa, para sortear campeão e vice enquanto o mata-mata não aparece na ESPN.
   * Das oitavas (16 times) participam estes clubes e mais `fora` de fora da Série A, que contam como médios.
   * Copa do Brasil sem lista: os 20 da Série A.
   */
  copas?: { libertadores: { clubes: string[]; fora: number }; sulAmericana: { clubes: string[]; fora: number } };
}

const DATAS: Record<number, DatasTemporada> = {
  2026: { inicio: "2026-01-28", fim: "2026-12-02", inicioSerieB: "2026-03-21" },
  2027: {
    inicio: "2027-01-27",
    fim: "2027-12-01",
    inicioSerieB: "2027-03-20",
    pausa: { de: "2027-06-24", ate: "2027-07-25", motivo: "Copa do Mundo Feminina" },
    copas: {
      libertadores: { clubes: ["Palmeiras", "Flamengo", "Cruzeiro", "Fluminense", "Bahia", "Athletico-PR", "Santos", "Grêmio"], fora: 8 },
      sulAmericana: { clubes: ["Bragantino", "Vasco", "Atlético-MG", "São Paulo", "Corinthians", "Coritiba"], fora: 10 },
    },
  },
};

export const temporada = {
  ano,
  ...DATAS[ano],
  competicao: "BSA",
  clubes: 20,
  rodadas: 38,
  turnoAte: 19,

  // Regra básica (a mesma em 2026 e 2027), pela tabela (1 = líder). As vagas da Copa do Brasil e dos campeões
  // continentais que sobram descem na tabela; isso é calculado em src/modelo/copas.ts.
  faixas: {
    libertadores: [1, 4], // fase de grupos
    preLibertadores: [5, 5],
    sulAmericana: [6, 11],
    rebaixamento: [17, 20],
  },

  modelo: {
    simulacoes: 20000,
    fatorCasa: 1.18,
    fatorFora: 0.85,
    // peso do próprio time = min(pesoMax, jogos / (jogos + jogosEncolhimento)); o resto vai para a média
    pesoMax: 0.6,
    jogosEncolhimento: 8,
    mediaGolsPadrao: 1.2,
    // correção de Dixon-Coles nos placares baixos (0x0, 1x0, 0x1, 1x1): o Poisson puro dá empates de menos.
    // -0,1 acerta a taxa de empates de 2026 (27,8% reais; o Poisson puro previa 24,9%) e melhora a previsão jogo a jogo
    rhoEmpates: -0.1,
    // muda este número se mudar o modelo: força o recálculo de todo o histórico
    versao: 3,
  },

  // jogo restante de rodada já passada, sem data ou marcado para depois disto, conta como adiado
  diasAdiado: 7,
} as const;

export type Faixa = keyof typeof temporada.faixas;

const f = temporada.faixas;
/** Quantidade de posições, contadas a partir do 1º, em cada corte (0-based exclusivo). */
export const CORTES = {
  libGrupos: f.libertadores[1],
  lib: f.preLibertadores[1],
  sula: f.sulAmericana[1],
  rebaixados: f.rebaixamento[1] - f.rebaixamento[0] + 1,
};

/** Faixa de uma posição 0-based. */
export function faixaDaPosicao(p: number, n: number = temporada.clubes): Faixa | null {
  if (p < CORTES.libGrupos) return "libertadores";
  if (p < CORTES.lib) return "preLibertadores";
  if (p < CORTES.sula) return "sulAmericana";
  if (p >= n - CORTES.rebaixados) return "rebaixamento";
  return null;
}
