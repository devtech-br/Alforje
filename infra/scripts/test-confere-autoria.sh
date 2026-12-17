#!/usr/bin/env bash
# Testa o confere-autoria.sh em repositórios de mentira, criados numa pasta temporária.
# Uso: bash infra/scripts/test-confere-autoria.sh

set -euo pipefail

script="$(cd "$(dirname "$0")" && pwd)/confere-autoria.sh"
tmp="$(mktemp -d)"
trap 'rm -rf -- "${tmp:?}"' EXIT

falhou=0
n=0
canal='DEV & TECH|devtechbr@users.noreply.github.com'
pessoa='Fulana Teste|fulana@example.com'
github='GitHub|noreply@github.com'
robo='dependabot[bot]|49699333+dependabot[bot]@users.noreply.github.com'

# caso <descrição> <código de saída esperado> <autor> <quem gravou> <mensagem>
caso() {
  n=$((n + 1))
  local repo="$tmp/$n" saida codigo=0
  git init --quiet "$repo"
  GIT_AUTHOR_NAME="${3%|*}" GIT_AUTHOR_EMAIL="${3#*|}" \
    GIT_COMMITTER_NAME="${4%|*}" GIT_COMMITTER_EMAIL="${4#*|}" \
    git -C "$repo" -c commit.gpgsign=false -c core.hooksPath=/dev/null \
    commit --quiet --allow-empty -m "$5"
  saida="$(cd "$repo" && bash "$script" 2>&1)" || codigo=$?
  if [ "$codigo" -ne "$2" ]; then
    echo "FALHA - $1 (saída $codigo, esperado $2)"
    falhou=1
  elif [[ "$saida" == *ulana* ]]; then
    echo "FALHA - $1 (o nome da pessoa apareceu no log)"
    falhou=1
  else
    echo "ok   - $1"
  fi
}

caso "aceita o canal" 0 "$canal" "$canal" "feat: x"
caso "aceita o canal com o id da conta no e-mail" 0 'DEV & TECH|123+devtechbr@users.noreply.github.com' "$github" "feat: x"
caso "aceita o Dependabot" 0 "$robo" "$github" $'chore: x\n\nSigned-off-by: dependabot[bot] <support@github.com>'
caso "recusa autor de fora" 1 "$pessoa" "$canal" "feat: x"
caso "recusa quem gravou de fora" 1 "$canal" "$pessoa" "feat: x"
caso "recusa nome certo com e-mail de fora" 1 'DEV & TECH|fulana@example.com' "$canal" "feat: x"
caso "recusa e-mail parecido" 1 'DEV & TECH|xdevtechbr@users.noreply.github.com' "$canal" "feat: x"
caso "recusa o GitHub como autor" 1 "$github" "$github" "feat: x"
caso "recusa coautor de fora" 1 "$canal" "$canal" $'feat: x\n\nCo-authored-by: Fulana Teste <fulana@example.com>'

# Clone raso: não dá para conferir o histórico todo, então não pode passar.
git -C "$tmp/1" -c user.name=t -c user.email=t@t -c commit.gpgsign=false commit --quiet --allow-empty -m "feat: y"
git clone --quiet --depth 1 "file://$tmp/1" "$tmp/raso"
codigo=0
(cd "$tmp/raso" && bash "$script" >/dev/null 2>&1) || codigo=$?
if [ "$codigo" -eq 2 ]; then
  echo "ok   - recusa clone raso"
else
  echo "FALHA - recusa clone raso (saída $codigo)"
  falhou=1
fi

exit "$falhou"
