// Confere os JSON de data/<ano>/ sem chamar a API. Uso: npm run validar (outra temporada: TEMPORADA=2026 npm run validar)
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { CLUBES } from "../config/clubes";
import { temporada } from "../config/temporada";
import type { Jogo, Resultado } from "../src/modelo/tipos";
import { validarDados } from "../src/modelo/validar";

const ler = (n: string) => JSON.parse(readFileSync(join(import.meta.dirname, "..", "data", String(temporada.ano), n), "utf8"));
const resultados = ler("resultados.json").jogos as Resultado[];
const restantes = ler("jogos.json").jogos as Jogo[];
if (!resultados.length && !restantes.length) {
  console.log(`A tabela de jogos de ${temporada.ano} ainda não saiu.`);
  process.exit(0);
}
const erros = validarDados({ clubes: CLUBES.map((c) => c.nome), resultados, restantes });
if (erros.length) {
  for (const e of erros) console.error(" - " + e);
  process.exit(1);
}
console.log(`OK: ${resultados.length} disputados, ${restantes.length} restantes.`);
