// Copia os escudos para dist/escudos/<slug>.png (e dist/<ano>/escudos/ nas temporadas encerradas), no mesmo endereço do site.
// A imagem de compartilhar desenha o escudo num canvas, e o servidor original não libera isso (CORS).
// Roda depois do build; se um escudo falhar, avisa e segue (a imagem sai sem ele).

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { clubesDe, slugTexto } from "../config/clubes";
import { ANO_ATUAL, ARQUIVADAS } from "../config/temporada";

const RAIZ = join(import.meta.dirname, "..");
// o mesmo escudo serve às duas temporadas: baixa uma vez só
const baixados = new Map<string, Promise<Buffer>>();
function baixar(url: string): Promise<Buffer> {
  let p = baixados.get(url);
  if (!p) {
    p = fetch(url, { headers: { "User-Agent": "brasileirao-2026 (GitHub Pages)" } }).then(async (r) => {
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return Buffer.from(await r.arrayBuffer());
    });
    baixados.set(url, p);
  }
  return p;
}

async function copiar(o: string, itens: { nome: string; url: string | undefined; destino: string }[]) {
  let ok = 0;
  for (const { nome, url, destino } of itens) {
    if (!url) continue;
    try {
      const img = await baixar(url);
      mkdirSync(dirname(destino), { recursive: true });
      writeFileSync(destino, img);
      ok++;
    } catch (e) {
      console.warn(`Aviso: escudo de ${nome} não baixado (${(e as Error).message}).`);
    }
  }
  console.log(`${o}: ${ok} de ${itens.length} escudos copiados.`);
}

for (const ano of [ANO_ATUAL, ...ARQUIVADAS]) {
  const ler = <T>(n: string) => JSON.parse(readFileSync(join(RAIZ, "data", String(ano), n), "utf8")) as T;
  const pasta = join(RAIZ, "dist", ano === ANO_ATUAL ? "" : String(ano), "escudos");
  const escudos = ler<Record<string, string>>("escudos.json");
  await copiar(`Série A ${ano}`, clubesDe(ano).map((c) => ({ nome: c.nome, url: c.escudo ?? escudos[c.nome], destino: join(pasta, `${c.slug}.png`) })));
  // Série B: escudos da ESPN em escudos/b/ (o celular pode bloquear os de fora)
  const serieB = ler<{ escudos: Record<string, string> }>("serieb.json");
  await copiar(`Série B ${ano}`, Object.entries(serieB.escudos).map(([nome, url]) => ({ nome, url, destino: join(pasta, "b", `${slugTexto(nome)}.png`) })));
}
