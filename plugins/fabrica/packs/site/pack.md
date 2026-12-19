# 🧩 Pack Site

Equipe e regras para mudanças em `web/` (páginas, planejador, guias, analytics).

| Papel | Quem |
|---|---|
| Orquestra | 🧭 Rumo |
| Discovery (só se for novo ou vago) | 🧐 Pedro Porquê |
| Constrói | 🔨 Zé Martelo |
| Revisa | 🔍 Dona Lupa |
| QA | 🐞 Bia Bug |
| Fatos e tom | 📚 Prof. Fonte |
| Triagem | 🦉 Jev |

## ⚙️ Checks deste pack
`checks/run.sh` · `checks/card.sh` · `checks/guard.mjs`

## 🛠️ Ferramentas (scripts)
`tools/jev.mjs` (triagem) · `tools/web.mjs` (busca e leitura de página no Firecrawl/SearXNG self-host, para Pedro e Prof. Fonte) · `tools/shots.mjs` (prints de antes e depois, só a Rumo roda) · `checks/copy-lint.mjs` (slop mecânico)

**Skills por agente:** liste no `skills:` do `.claude/agents/<nome>.md`. Hoje: `copy-geo` → Zé e Fonte. Um pack novo (ex.: Marketing) traz as skills dele e as liga aos agentes do mesmo jeito.

## 🤖 Gates de IA
- Lupa: privacidade do PostHog (`docs/analytics/events.yml`), segredos, dev fechado
- Bia: mobile 390px, teclado, sem JS, links
- Fonte: todo fato com fonte e data; voz de `.fabrica/PROJECT.md`

## 🧩 Como criar outro pack (Design, Marketing, Produto, GTM)
Copie esta pasta, troque `pack.md` e liste quem entra e quais gates valem. O núcleo não muda.
