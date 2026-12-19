# 🪜 Roteamento: o mais barato que resolve

## Escada

| Degrau | Quem | Custo* | Use para |
|---|---|---|---|
| 0️⃣ | ⚙️ Script | $0 | Tudo que vira regra: testes, build, links, formato |
| 1️⃣ | 🦉 Jev | ~$0.04/M entrada | **Decidir** (escolha, nota, sim/não). Não escreve |
| 2️⃣ | Haiku 5.5 | ~$0.10 / $0.50 por M | Simples: reformatar, resumir, editar cópia pequena |
| 3️⃣ | Sonnet 5.5 | $2 / $10 por M | Construir e revisar (padrão) |
| 4️⃣ | Opus 5.5 | ~$4/M entrada | Difícil. **Só por pedido do CEO ou escalada** |

\*Preços de fontes de terceiros (dez/2026). Confirmar na API antes de depender deles.

## Regras (inspiradas nas regras R0 a R12 do Infinitary)

| # | Regra | Efeito |
|---|---|---|
| R0 | CEO nomeou um modelo | Obedece |
| R1 | Opus só por pedido do CEO | Premium nunca é automático |
| R2 | Falhou? Sobe **um** degrau | Registrado em `runs/` |
| R3 | Pergunta de fato (ler código/docs) | Degrau 2️⃣, não sobe sozinho |
| R4 | Revisão por modelo de **outra família** que o construtor, quando houver | Dois olhares diferentes |
| R5 | Triagem do Jev feita **uma vez** por tarefa | Não paga duas vezes |
| R6 | Jev com confiança < 0.7 | **Abstém** e cai no degrau 3️⃣ |
| R7 | Teto da tarefa estourou (`budget.json`) | Para e pede o CEO |
| R8 | Jev indisponível | Segue sem ele no degrau 3️⃣ (falha suave) |
| R9 | Jev marca `needs_discovery` (só em construir) | Pedro (modo `plano` do agente `fonte`) faz o plano e o CEO aprova antes do Zé |

## Pergunta antes de chamar qualquer modelo

```
1. Um script resolve?          → degrau 0
2. Só preciso escolher/avaliar? → degrau 1 (Jev)
3. Tarefa simples e bem definida? → degrau 2 (Haiku)
4. Construir ou revisar?        → degrau 3 (Sonnet)
5. Falhou 1x ou CEO pediu?      → degrau 4 (Opus)
```

## Modelo por tripulante (padrão)

| Quem | Degrau |
|---|---|
| 🧭 Rumo | 3️⃣ |
| 🧐 Pedro Porquê | 3️⃣ |
| 🔨 Zé Martelo | 3️⃣ |
| 🔍 Dona Lupa | 3️⃣ |
| 🐞 Bia Bug | 3️⃣ |
| 📚 Prof. Fonte | 3️⃣ (2️⃣ para checagem em lote) |
| 🦉 Jev | 1️⃣ |
