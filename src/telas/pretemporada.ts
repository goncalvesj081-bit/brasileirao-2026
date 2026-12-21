// Entre o fim de um campeonato e a publicação da tabela do seguinte: ainda não há jogos para mostrar.

import { temporada } from "../../config/temporada";
import { nomesClubes, pessoas } from "../dados";
import { favorito } from "../ui/favorito";
import { dataDoDado, fotoTecnico } from "./numeros";
import { escudo, linkClube } from "../ui/componentes";
import { diaMes } from "../ui/formato";
import { html, type Html } from "../ui/html";
import { enderecoTemporada, outrasTemporadas } from "../ui/temporadas";

function clubePre(clube: string): Html {
  const tec = pessoas.tecnicos.lista[clube];
  const meu = favorito() === clube;
  return html`<p class="sub">O Brasileirão ${temporada.ano} começa em ${diaMes(temporada.inicio)}. Os jogos e as chances do ${clube} aparecem aqui quando a tabela sair.</p>
    <p><button type="button" class="discreto favorito" data-favorito="${clube}" aria-pressed="${meu}">${meu ? "★ Meu time" : "☆ Marcar como meu time"}</button></p>
    ${tec ? html`<section class="tsec"><h3>Técnico</h3><div class="tecnico">${fotoTecnico(tec, 76)}<div><p class="big-line">${tec[0]}</p><p class="note">No cargo desde ${tec[1]}.</p></div></div>${dataDoDado(pessoas.tecnicos)}</section>` : ""}`;
}

export function telaPreTemporada(clube?: string): Html {
  if (clube) return clubePre(clube);
  const { ano, inicio, fim, pausa } = temporada;
  const passada = outrasTemporadas().find((a) => a < ano);
  return html`<h2>O Brasileirão ${ano} começa em ${diaMes(inicio)}</h2>
    <p class="sub">A tabela de jogos ainda não chegou. Quando ela sair, a classificação, as chances e o simulador aparecem aqui sozinhos.</p>
    <p class="note">Vai até ${diaMes(fim)}${pausa ? `, com pausa de ${diaMes(pausa.de)} a ${diaMes(pausa.ate)} para a ${pausa.motivo}` : ""}.${passada ? html` Enquanto isso, veja <a href="${enderecoTemporada(passada)}">como terminou ${passada}</a>.` : ""}</p>
    <h2>Os ${nomesClubes.length} clubes</h2>
    <nav class="grade-clubes" aria-label="Clubes">${[...nomesClubes]
      .sort((a, b) => a.localeCompare(b, "pt-BR"))
      .map((c) => html`<a href="${linkClube(c)}">${escudo(c, 28)}<span>${c}</span></a>`)}</nav>`;
}
