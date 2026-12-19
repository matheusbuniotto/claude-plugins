---
name: copy-geo
description: Escrever, reescrever ou auditar texto de site (página, seção, título, meta, post) para ranquear no Google, ser citado por IA e soar como gente, sem slop de IA nem fato inventado. A voz vem do projeto. Use antes de publicar qualquer copy.
---

# Copy GEO + SEO sem slop

Texto que o Google ranqueia, que uma IA consegue citar e que soa como alguém que conhece o assunto falando com um adulto.

**Primeiro:** leia o arquivo de convenções do projeto (`conventions` em `.fabrica/project.json`). A voz, quem fala, os exemplos e os ângulos vêm dele. Esta skill é o método; o projeto é a voz.

**Quando duas regras brigam:** fato > voz do projeto > estrutura GEO/SEO > estilo.

## 0. Script antes
`node "$FABRICA"/checks/copy-lint.mjs <arquivo>` pega o mecânico: o vocabulário proibido do projeto, a abertura de enrolação, a afirmação de visita, "não é X, é Y" repetido, fragmento colado, faixa sem fonte, exclamação, parágrafos iguais, title e meta longos. **O que o script pega, a IA não revisa.**

## 1. Fato (trava dura)
- Nunca invente número, preço, horário, data, avaliação ou depoimento.
- Todo fato tem fonte oficial e data. Sem fonte, o fato não entra: vai para "O que não sabemos".
- Fontes que divergem: escreva as duas, com o nome de cada uma.
- Quem escreve não pesquisa. Os fatos chegam na tabela do agente de pesquisa.

## 2. Voz
Use a do projeto. Sem ela, o padrão é este:
- Comece pela conta, não pelo sonho: custo, prazo, fila ou troca.
- Diga a troca: o que a pessoa perde ou precisa encaixar.
- Use verbo concreto (pagar, chegar, esperar), não "vivenciar".
- Autoridade sem hype: mostre como funciona, sem exclamação e sem sermão.
- Frase curta e depois a condição.

## 3. Escolha um ângulo antes de escrever
Custo invisível · ordem certa · quando não vale · o teste de 5 minutos (uma conta que decide) · a troca lado a lado. O projeto pode trazer exemplos.

## 4. Slop estrutural (rejeite)
- Abertura de enrolação. Corte e comece pela frase seguinte.
- "Não é X, é Y" mais de uma vez por página.
- Fragmentos colados ("Sol. Água. Diversão.").
- Três parágrafos seguidos com o mesmo tamanho e a mesma cadência.
- "**Rótulo:** frase" em toda lista.
- Faixa redonda sem fonte ("de 10 a 20 minutos").
- Final de efeito. Pare no último fato útil ou no próximo passo.

## 5. Sem vender demais
- A utilidade fica inteira na página.
- Urgência só com fonte.
- Conteúdo pago só no espaço marcado, com `rel="sponsored"`.
- Diga para quem a coisa **não** serve.

## 6. Estrutura GEO + SEO
1. O primeiro parágrafo responde à pergunta em 40 a 60 palavras e se sustenta sozinho.
2. Cada H2 abre com o veredito em 1 ou 2 frases. Prefira títulos em forma de pergunta real.
3. Use o nome próprio e a ordem causa → efeito → limite.
4. Tabela para comparar. Lista numerada só para passo a passo.
5. "O que não sabemos" e "Fontes" em toda página com fato.
6. Schema só se a seção existir visível na página.

## 7. Entrega (curta)
1. Metadados: title, description e slug, nos limites do projeto.
2. O ângulo, em 1 linha.
3. O texto.
4. A tabela fato · fonte · data, que vem da pesquisa.
5. O resultado do copy-lint e o seu PASSA ou FALHA em fato, voz, slop e resposta primeiro.
