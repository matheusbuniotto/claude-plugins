#!/usr/bin/env bash
# Seu Fiscal: confere que a carta tem todos os campos. Uso: card.sh arquivo.md
set -u
f="${1:?uso: card.sh <carta.md>}"
[ -f "$f" ] || { echo "❌ arquivo não existe: $f"; exit 2; }
missing=0
for field in "O que mudou:" "Objetivo:" "Plano vs entregue:" "Testes, build, SEO" "Lupa" "Bia" "Fonte" "Risco:" "Revisar fatos em:" "Custo" "Sua decisão:" "Não foi checado:" "Próximo passo:" "A fábrica aprendeu:"; do
  if ! grep -q "$field" "$f"; then echo "❌ falta: $field"; missing=1; fi
done
if grep -qE "\(1 linha|\(1 pergunta|\(saída do|\(erro que se repetiu" "$f"; then
  echo "❌ ainda tem texto de modelo sem preencher"; missing=1
fi
[ "$missing" -eq 0 ] && echo "✅ carta completa" || exit 1
