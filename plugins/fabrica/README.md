# 🚢 Fábrica

Você fala como CEO. A tripulação faz, revisa, testa e devolve **uma carta**.

## 🔑 Regra que organiza tudo

| Símbolo | Tipo | Quem decide | Pode errar? |
|---|---|---|---|
| ⚙️ **CHECK** | Script. Mesmo input, mesmo resultado | O código | Só passa ou falha |
| 🧠 **DECISÃO** | Modelo de decisão (Jev). Probabilidade | O Jev, com confiança | Sim, por isso abstém na dúvida |
| 🤖 **IA** | Trabalho de julgamento e texto | O agente | Sim, por isso tem revisão |
| 👤 **VOCÊ** | Gosto, risco, dinheiro, produção | Você | Última palavra |

> Falha de IA repetida **vira ⚙️ check**.

## 🧭 Fluxo

```
👤 Você: "quero X"
   ↓
🧭 Rumo            → briefing de 5 linhas
   ↓
🦉 Jev             → triagem (degrau, risco, precisa de discovery?)
   ↓ (se vago ou novo)
🧐 Pedro           → briefing de 1 página → 👤 você aprova
   ↓
🔨 Zé Martelo      → constrói em worktree
   ↓
🚦 checks/run.sh   → testes, build, SEO
   ↓
🔍 Lupa  🐞 Bia  📚 Fonte   (em paralelo, só leitura)
   ↓
🚦 checks/card.sh  → carta completa?
   ↓
🃏 Carta           → ✅ Aprovar · ✏️ Ajustar · ❌ Recusar
```

## 👥 Tripulação

| | Nome | Faz | Tipo |
|---|---|---|---|
| 🧭 | **Capitã Rumo** | Orquestra, monta a carta | 🤖 |
| 🧐 | **Pedro Porquê** | PM: discovery antes de construir (modo `plano` do agente `fonte`) | 🤖 |
| 🔨 | **Zé Martelo** | Constrói | 🤖 |
| 🔍 | **Dona Lupa** | Revisa código e riscos | 🤖 |
| 🐞 | **Bia Bug** | QA | 🤖 |
| 📚 | **Prof. Fonte** | Fatos, fontes, tom | 🤖 |
| 🦉 | **Jev, o Vigia** | Triagem rápida | 🧠 |
| 🧾 | **Tio Caixa** | Orçamento | ⚙️ |
| 🚦 | **Seu Fiscal** | Testes e checks | ⚙️ |

## 📚 Leia

| Arquivo | Conteúdo |
|---|---|
| `MANUAL.md` | 11 regras da empresa |
| `ROUTING.md` | Escada de custo e regras de modelo |
| `GUARDRAILS.md` | O que é imposto e por quê |
| `cards/TEMPLATE.md` | Formato da carta |
| `cards/BRIEFING.md` | Briefing de discovery (1 página) |
| `tools/` | Scripts: `jev.mjs` (triagem), `web.mjs` (busca/leitura self-host), `shots.mjs` (prints antes/depois + `review.html` com feedback), `caixa.mjs` (custo real por carta, preços em `caixa.json`) |
| `checks/copy-lint.mjs` | Slop mecânico no texto (par ⚙️ da skill `copy-geo`) |
| `checks/risk.mjs` | Risco do diff (baixo → PR e aviso; alto → revisão do CEO) e se a mudança é visual (chama a Bia) |
| `roles.json` | Quem usa cada ferramenta e quem é só leitura (o hook impõe) |
| `packs/` | Equipes por área (hoje: site) |
| `example-fabrica/` | Modelo da peça do projeto |

## ▶️ Usar
Digite `/fabrica` e fale o que quer, em uma frase.

## Instalar e ligar num projeto
```
/plugin install fabrica --marketplace matheusbuniotto/claude-plugins
```
No projeto: copie `example-fabrica/` para `.fabrica/` e adapte `project.json` (checks, build, risco, lint, skills) e `PROJECT.md` (convenções). Os hooks (guard e stop) só agem em projetos com `.fabrica/project.json`.

| Parte | Onde | O que tem |
|---|---|---|
| Núcleo (genérico) | este plugin | agentes, fluxo, scripts, método de copy |
| Peça do projeto | `.fabrica/project.json` | comandos de check e build, regras de risco, vocabulário do lint, mapa de skills |
| | `.fabrica/PROJECT.md` | convenções curtas, com links para o brandbook, o design system e o code style |

Requisitos: Node 20+. `shots.mjs` usa o Playwright do projeto (`npm i -D playwright`). Triagem do Jev lê a chave OpenRouter de `~/.config/fabrica/openrouter.key` ou `$JEV_KEY_FILE`. `web.mjs` usa SearXNG/Firecrawl self-host pelas variáveis de ambiente.
