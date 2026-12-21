// Troca de temporada: a atual fica na raiz do site e as encerradas em /<ano>/.

import { ANO_ATUAL, ARQUIVADAS, temporada } from "../../config/temporada";
import { html, type Html } from "./html";

export const arquivada = temporada.ano !== ANO_ATUAL;

/** Endereço da página inicial de outra temporada, a partir desta. */
export function enderecoTemporada(ano: number): string {
  const raiz = arquivada ? "../" : "./";
  return ano === ANO_ATUAL ? raiz : `${raiz}${ano}/`;
}

/** As outras temporadas, da mais nova para a mais antiga. */
export const outrasTemporadas = (): number[] => [ANO_ATUAL, ...ARQUIVADAS].filter((a) => a !== temporada.ano).sort((a, b) => b - a);

export const avisoArquivo = (): Html =>
  arquivada ? html`<p class="aviso">Temporada encerrada. <a href="${enderecoTemporada(ANO_ATUAL)}">Ir para o Brasileirão ${ANO_ATUAL}</a></p>` : html``;
