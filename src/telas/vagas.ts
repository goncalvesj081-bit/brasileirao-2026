import { clube } from "../../config/clubes";
import { CORTES, temporada } from "../../config/temporada";
import { copas, restantes, tabela } from "../dados";
import { golsPelasForcas, situacaoVagas, sortearCopa, VAGAS, type Copa, type VagaDeTitulo } from "../modelo/copas";
import { maximos, metaTopK } from "../modelo/matematica";
import { forcas } from "../modelo/forcas";
import { criarRng } from "../modelo/rng";
import type { ResultadoSimulacao } from "../modelo/simular";
import { escudo } from "../ui/componentes";
import { pct } from "../ui/formato";
import { html, type Html } from "../ui/html";

/** Distribuição de "até que posição vai a vaga", em linhas com barra. */
function corte(contagem: Record<number, number>, n: number, tom: string): Html {
  const linhas = Object.entries(contagem)
    .map(([p, c]) => ({ p: +p, f: c / n }))
    .filter((l) => l.p >= 0 && l.f >= 0.001)
    .sort((a, b) => a.p - b.p);
  const max = Math.max(...linhas.map((l) => l.f));
  return html`<div class="box"><table class="tab">
    <tbody>${linhas.map(
      (l) => html`<tr class="${l.f === max ? "destaque" : ""}"><td class="l">Do 1º ao <b>${l.p + 1}º</b></td><td class="prob ${tom} wide"><span>${pct(l.f)}</span><i style="width:${(l.f * 100).toFixed(1)}%"></i></td></tr>`,
    )}</tbody>
  </table></div>`;
}

/** Chance de título de cada time numa copa (sorteando o que falta, como na simulação). */
function chancesCopa(copa: Copa): [string, number][] {
  if (copa.campeao) return [[copa.campeao, 1]];
  const rand = criarRng(2026);
  const gols = golsPelasForcas(forcas(tabela));
  const N = 20000;
  const conta = new Map<string, number>();
  for (let s = 0; s < N; s++) {
    const r = sortearCopa(copa, rand, gols);
    if (r) conta.set(r.campeao, (conta.get(r.campeao) ?? 0) + 1);
  }
  return [...conta.entries()].map(([t, c]) => [t, c / N] as [string, number]).sort((a, b) => b[1] - a[1]);
}

function blocoCopa(copa: Copa, efeito: string): Html {
  const chances = chancesCopa(copa);
  const situacao = copa.campeao
    ? html`<p class="note">Campeão: <b>${copa.campeao}</b>${copa.vice ? `, vice: ${copa.vice}` : ""}.</p>`
    : html`<ul class="confrontos">${copa.confrontos.map((c) => {
        const vant = c.saldoA > 0 ? `${c.a} leva ${c.saldoA} gol${c.saldoA > 1 ? "s" : ""} de vantagem` : c.saldoA < 0 ? `${c.b} leva ${-c.saldoA} gol${c.saldoA < -1 ? "s" : ""} de vantagem` : c.faltam.length === 2 ? "ainda sem jogos" : "empatado no agregado";
        return html`<li><span>${c.a} x ${c.b}</span><small>${vant}</small></li>`;
      })}</ul>`;
  return html`<section class="copa"><h3>${copa.nome}</h3><p class="note">${efeito}</p>${situacao}
    <div class="titulo-copa">${chances.map(
      ([t, p]) => html`<span class="${clube(t) ? "" : "dim"}">${clube(t) ? escudo(t, 18) : ""}${t} <b>${pct(p)}</b></span>`,
    )}</div></section>`;
}

/** O que acontece com cada vaga de título, em uma frase. */
function fraseVaga(t: VagaDeTitulo, repetido: boolean): string {
  const quem = t.papel === "finalista" ? `${t.clube}, finalista` : `${t.clube}, ${t.papel}`;
  if (t.destino === "desce") {
    const porque = repetido ? "já tem a outra vaga de título" : t.caiu ? "caiu para a Série B" : "já tem vaga garantida pela tabela";
    return `${quem}: ${porque}, então a vaga desce para o próximo colocado.`;
  }
  if (t.destino === "fica") return `${quem}: fica com a vaga (não chega ao G${VAGAS.libertadoresLiga} pela tabela).`;
  const se = [t.podeG5 ? `terminar no G${VAGAS.libertadoresLiga}` : "", t.podeCair ? "cair para a Série B" : ""].filter(Boolean).join(" ou ");
  return `${quem}: se ${se}, a vaga desce; senão, fica com ele.`;
}

/** Vagas que as copas já abriram e até onde isso leva a Libertadores, sem depender de sorteio. */
function situacaoAgora(): Html {
  const max = maximos(tabela, restantes);
  const naSerieA = (c: string) => tabela.some((t) => t.clube === c);
  const meta = (c: string, k: number) => {
    const m = metaTopK(c, k, tabela, max);
    return { garantido: m.garantido, possivel: m.possivel };
  };
  const s = situacaoVagas(copas, naSerieA, (c) => meta(c, VAGAS.libertadoresLiga), (c) => meta(c, temporada.clubes - CORTES.rebaixados));
  if (!s.titulos.length) return html``;
  const total = s.pelaTabela + s.titulos.length;
  const vistos = new Set<string>();
  const condicoes = s.titulos
    .filter((t) => t.destino === "talvez")
    .map((t) => (t.podeCair && !t.podeG5 ? `${t.clube} rebaixado` : t.podeG5 && !t.podeCair ? `${t.clube} no G${VAGAS.libertadoresLiga}` : `depende de onde ${t.clube} termina`));
  const alcance =
    s.minimo === s.maximo
      ? html`até o <b>${s.minimo}º</b>`
      : html`até o <b>${s.minimo}º</b>, ou até o <b>${s.maximo}º</b> (${condicoes.join("; ")})`;
  return html`<div class="situacao-vagas">
    <p><b>${total} vagas</b> na Libertadores hoje: ${s.pelaTabela} pela tabela e ${s.titulos.length} pelas copas.</p>
    <ul>${s.titulos.map((t) => {
      const frase = fraseVaga(t, vistos.has(t.clube));
      if (!t.caiu) vistos.add(t.clube);
      return html`<li><span class="copa-nome">${t.copa}</span><span class="linha">${escudo(t.clube, 18)}<span>${frase}</span></span></li>`;
    })}</ul>
    <p>Com isso, a Libertadores vai pela tabela ${alcance}.${s.indefinidas.length ? ` Ainda pode mudar: ${s.indefinidas.join(" e ")}.` : ""}</p>
  </div>`;
}

export function telaVagas(res: ResultadoSimulacao): Html {
  return html`<h2>Até onde vai a Libertadores</h2>
    <p class="sub">Pela tabela, o Brasileirão dá ${VAGAS.libertadoresLiga} vagas: do 1º ao 4º direto na fase de grupos e o 5º na pré. A Copa do Brasil dá mais ${VAGAS.libertadoresCopa}, e os campeões da Libertadores e da Sul-Americana, se forem brasileiros, mais uma cada. Quando quem ganha essas vagas já está classificado pela tabela, a vaga desce para o próximo colocado.</p>
    ${situacaoAgora()}
    ${corte(res.corteLib, res.n, "c-lib")}
    <p class="note">Em quantos dos ${res.n.toLocaleString("pt-BR")} campeonatos simulados a Libertadores chegou até cada posição. Pela posição, quem ganha uma copa e termina dentro dessa faixa conta como qualquer outro; quem ganha e termina fora dela não conta.</p>
    <h2>Até onde vai a Sul-Americana</h2>
    <p class="sub">São ${VAGAS.sulAmericana} vagas, para os ${VAGAS.sulAmericana} melhores colocados que não foram à Libertadores.</p>
    ${corte(res.corteSula, res.n, "c-sula")}
    <h2>Copas que mexem nas vagas</h2>
    <div class="grid2">
      ${blocoCopa(copas.copaDoBrasil, "Campeão e vice vão à Libertadores.")}
      ${blocoCopa(copas.libertadores, "Campeão brasileiro ganha vaga na próxima Libertadores.")}
      ${blocoCopa(copas.sulAmericana, "Campeão brasileiro ganha vaga na Libertadores.")}
    </div>
    <p class="note">Situação das copas em ${copas.atualizado}. O que falta delas é sorteado em cada simulação a partir do placar dos jogos já feitos. Times do Brasileirão entram com a força que têm no campeonato; times de fora contam como de força média.</p>`;
}
