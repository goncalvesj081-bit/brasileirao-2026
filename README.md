# Brasileirão

Probabilidades, tabela e simulador da Série A. A temporada atual (2027) fica na página principal e as encerradas em `/<ano>/` (hoje, `/2026/`). Site estático (Vite + TypeScript), publicado no GitHub Pages e atualizado sozinho por um GitHub Action.

## Pastas

| Pasta | O quê |
| --- | --- |
| `config/` | `temporada.ts` (ano atual, datas, faixas, parâmetros do modelo) e `clubes.ts` (catálogo de clubes e quem joga a Série A em cada ano) |
| `data/` | Uma pasta por temporada, com os JSON gerados pelo script; `retrospecto.json` serve a todas |
| `scripts/` | `update-data.ts` busca e valida os dados; `deve-rodar.ts` decide se é dia de jogo |
| `src/modelo/` | Código puro: classificação, forças, Poisson, simulação, histórico, validação, análise |
| `src/telas/` | Uma tela por arquivo |
| `src/worker/` | A simulação roda num Web Worker |
| `tests/` | Vitest |

## Comandos

```bash
npm install
npm run dev          # site local em http://localhost:5173
npm test             # testes
npm run build        # gera dist/
FOOTBALL_DATA_KEY=sua-chave npm run update-data
```

## Atualização automática

`.github/workflows/atualizar.yml`:

- a cada 10 minutos, só em dia de jogo (jogo marcado para hoje no horário de Brasília, ou em andamento);
- de 6 em 6 horas, sempre;
- a cada push na `main`, e manualmente pela aba Actions ("Run workflow").

Se a validação falhar (pontos diferentes de 3V+E, time sem 38 jogos, clube desconhecido, jogo sumido etc.), o Action fica vermelho e os dados no repositório não mudam. O GitHub manda e-mail avisando.

## Copas e vagas

`data/<ano>/copas.json` guarda a situação da Copa do Brasil, da Libertadores e da Sul-Americana (fase atual, saldo de cada confronto e o que falta). A cada atualização ele é refeito pela API pública da ESPN (`scripts/lib/copas-espn.ts`, sem chave). Se a ESPN falhar, o arquivo anterior fica. Até o mata-mata começar, as oitavas são sorteadas entre os clubes que disputam cada copa (`copas` em `config/temporada.ts`). Para ver o que a ESPN está mandando sem gravar nada: `npm run copas`.

Em cada simulação, o que falta das copas é sorteado e as vagas são distribuídas pela regra de 2026 e 2027 (`src/modelo/copas.ts`): 5 pela tabela, 2 da Copa do Brasil e uma para cada campeão continental brasileiro; vaga de quem já está classificado desce na tabela.

## Jogadores e técnicos

Tudo em `data/<ano>/pessoas.json`, preenchido pelo script, sem edição manual. Cada bloco tem `atualizado` (aparece na tela, muda só quando a lista muda) e `fonte`:

- artilharia: football-data.org (todos os que marcaram);
- assistências: ESPN (os 50 primeiros, inclusive quem não marcou);
- técnicos e trocas: Wikipédia em inglês, seções "Personnel and kits" e "Coaching changes" da página da temporada (`scripts/lib/pessoas-auto.ts`). Interinos não contam como troca.

Se uma fonte falhar, o bloco anterior é mantido.

## Antes da estreia

Enquanto a football-data.org não publica os 380 jogos do ano novo, a atualização usa a tabela da ESPN (`scripts/lib/tabela-espn.ts`), com a rodada deduzida da ordem dos jogos. Se nem ela existir, o site mostra a data de início, os clubes e o link para a temporada passada. Depois da data de início, faltar jogo volta a ser erro.

## Virar a temporada

1. `config/temporada.ts`: passe o ano que acabou de `ANO_ATUAL` para `ARQUIVADAS`, ponha o novo em `ANO_ATUAL` e preencha as datas e os clubes das copas em `DATAS`.
2. `config/clubes.ts`: acrescente ao `CATALOGO` quem ainda não estiver nele e a lista dos 20 em `SERIE_A`. Não apague quem caiu.
3. Crie `data/<ano>/` com os mesmos arquivos de `data/2027/` e as listas vazias; a atualização preenche o resto.
4. `.github/workflows/atualizar.yml`: acrescente o ano encerrado ao passo de testes.
5. `npm test` acusa o que faltar.

Para rodar uma temporada encerrada: `TEMPORADA=2026 npm run dev` (vale também para `npm test` e `npm run validar`).

## Mudanças de regra

- Faixas (Libertadores, Sul-Americana, rebaixamento): `config/temporada.ts`.
- Mudou o modelo? Aumente `modelo.versao` no mesmo arquivo para recalcular todo o histórico.
- Clube novo ou nome diferente na API: `config/clubes.ts`.
