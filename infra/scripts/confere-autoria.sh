#!/usr/bin/env bash
# Confere se todos os commits foram feitos com uma identidade permitida.
# O projeto é publicado em nome do canal: um commit feito com a conta pessoal de
# alguém deixaria o nome e o e-mail dessa pessoa públicos para sempre no histórico.
# Uso: bash infra/scripts/confere-autoria.sh [commit]   (sem nada: confere o HEAD)

set -euo pipefail

ref="${1:-HEAD}"

# Quem pode aparecer como autor ("Nome <e-mail>"). O número antes do "+" é o id da
# conta no GitHub, que ele põe sozinho nos commits feitos pelo site.
canal='DEV & TECH <([0-9]+\+)?devtechbr@users\.noreply\.github\.com>'
dependabot='dependabot\[bot\] <([0-9]+\+)?dependabot\[bot\]@users\.noreply\.github\.com>'
autores="^($canal|$dependabot)$"
# Quem grava o commit também pode ser o próprio GitHub (botão de merge, Dependabot).
gravadores="^($canal|$dependabot|GitHub <noreply@github\.com>)$"
# No fim da mensagem, o Dependabot assina com este outro e-mail.
assinaturas="^($canal|$dependabot|dependabot\[bot\] <support@github\.com>)$"

# Num clone raso (só os últimos commits), o resto do histórico ficaria sem conferir.
if [ "$(git rev-parse --is-shallow-repository)" = "true" ]; then
  echo "Este clone não tem o histórico completo. Rode: git fetch --unshallow" >&2
  exit 2
fi

commits="$(git rev-list "$ref")"
total=0
errados=0
reprova() {
  # Mostra só o código do commit. O nome não aparece porque o log do CI é público.
  echo "FALHA - commit ${1:0:10}: $2 fora da lista"
  errados=$((errados + 1))
}

for c in $commits; do
  total=$((total + 1))
  autor="$(git log -1 --no-mailmap --format='%an <%ae>' "$c")"
  gravador="$(git log -1 --no-mailmap --format='%cn <%ce>' "$c")"
  [[ "$autor" =~ $autores ]] || reprova "$c" "autor"
  [[ "$gravador" =~ $gravadores ]] || reprova "$c" "quem gravou"

  # "Co-authored-by" e "Signed-off-by" também publicam nome e e-mail.
  while IFS= read -r linha; do
    [ -z "$linha" ] && continue
    [[ "${linha#*: }" =~ $assinaturas ]] || reprova "$c" "assinatura na mensagem"
  done < <(git log -1 --format='%B' "$c" | tr -d '\r' | grep -iE '^(co-authored-by|signed-off-by): ' || true)
done

if [ "$errados" -gt 0 ]; then
  echo
  echo "$errados problema(s) em $total commits. Para usar a identidade certa neste repositório:"
  echo "  git config user.name \"DEV & TECH\""
  echo "  git config user.email \"devtechbr@users.noreply.github.com\""
  echo "Depois, refaça os commits apontados antes de mandar para o GitHub."
  exit 1
fi
echo "ok - $total commits com a identidade certa"
