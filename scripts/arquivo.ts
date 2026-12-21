// Gera a versão de cada temporada encerrada em dist/<ano>/, com o mesmo código e os dados de data/<ano>/.
// Roda no fim do `npm run build`, depois da temporada atual (que limpa a pasta dist).

import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { ARQUIVADAS } from "../config/temporada";

const RAIZ = join(import.meta.dirname, "..");
for (const ano of ARQUIVADAS) {
  // um processo por temporada: a escolhida é lida uma vez só, quando a configuração carrega
  const r = spawnSync(process.execPath, [join(RAIZ, "node_modules/vite/bin/vite.js"), "build", "--outDir", `dist/${ano}`, "--emptyOutDir", "--logLevel", "warn"], {
    cwd: RAIZ,
    stdio: "inherit",
    env: { ...process.env, TEMPORADA: String(ano) },
  });
  if (r.status !== 0) process.exit(r.status ?? 1);
  console.log(`Temporada ${ano} gerada em dist/${ano}/.`);
}
