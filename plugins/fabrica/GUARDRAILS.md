# 🛡️ Guardrails

**Regra mestra:** o que importa é imposto por **código e hook**, não por prompt.

## ⚙️ Impostos por script (não dá pra ignorar)

| Regra | Onde |
|---|---|
| Sem `git push` em `main`, sem `--force`, sem `railway deploy`, sem ler `.env` | `checks/guard.mjs` (hook `PreToolUse`) |
| Quem usa cada ferramenta (web, Jev) e quem é só leitura | `roles.json`, lido pelo `checks/guard.mjs` via `agent_type` |
| Carta sem campos obrigatórios não sai | `checks/card.sh` |
| Build, testes, SEO precisam passar | `checks/run.sh` |
| Teto de gasto por tarefa | `budget.json` (contagem automática: pendente) |

## 🤖 Impostos por papel (acesso mínimo)

| Quem | Pode escrever? | Web | Jev |
|---|---|---|---|
| 🔨 Zé Martelo | Sim, só no worktree da tarefa | ❌ | ❌ |
| 🔍 Lupa, 🐞 Bia | **Não** (só leitura) | ❌ | ❌ |
| 📚 Fonte (🧐 Pedro é o modo `plano` dele) | **Não** (só leitura) | ✅ | ❌ |
| 🧭 Rumo | Só a pasta `runs` de `.fabrica/project.json` e a carta | ✅ | ✅ |

Ferramentas sem Edit/Write vêm do `tools:` de cada `.claude/agents/*.md`. O que passa por Bash é barrado pelo hook. A detecção de escrita via Bash é uma barreira, não uma prova: cobre os comandos comuns.

## 🙋 Sempre CEO

Produção · dinheiro · publicar fato novo · mudar gates, checks ou evals da fábrica · enviar mensagem a pessoas.

## 🧱 Falha fecha

Se um gate não consegue decidir (erro, timeout, resposta estranha), a ação **não roda**. O Jev em dúvida abstém (R6).

## 📶 Autonomia por escopo

| Degrau | Nome | Hoje |
|---|---|---|
| 1 | 👀 Só leitura | Auditoria, pesquisa |
| 2 | ✍️ Rascunho, CEO envia | **Tudo começa aqui** |
| 3 | 🤏 Autônomo restrito | Só após histórico bom por categoria |
| 4 | 🚀 Totalmente autônomo | Não habilitado |

Promover uma categoria de 2 para 3 exige: ≥ 10 cartas aprovadas sem retrabalho **e** decisão do CEO.

## 🔐 Segredos e dados

- Chaves (OpenRouter, Jev) vêm do ambiente na hora de rodar. **Nunca no repo, nunca em log, nunca em carta.**
- O Jev é um serviço de terceiros: só recebe texto do briefing ou conteúdo público.

`.fabrica/project.json` também é gate: ele define os checks e as regras de risco. Só muda com o CEO (o `risk.mjs` marca alto quando ele muda).
