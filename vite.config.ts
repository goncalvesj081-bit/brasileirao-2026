import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";
import { temporada } from "./config/temporada";

const { ano } = temporada;

export default defineConfig({
  // caminhos relativos: funciona em usuario.github.io/<repo>/ sem configurar o nome do repositório
  base: "./",
  // a temporada (variável TEMPORADA ou a atual) decide de que pasta vêm os dados
  define: { __TEMPORADA__: JSON.stringify(String(ano)) },
  resolve: { alias: { "@dados": fileURLToPath(new URL(`./data/${ano}`, import.meta.url)) } },
  plugins: [{ name: "ano-no-html", transformIndexHtml: (html) => html.replaceAll("%TEMPORADA%", String(ano)) }],
  build: { target: "es2022" },
  worker: { format: "es" },
  test: { include: ["tests/**/*.test.ts"] },
});
