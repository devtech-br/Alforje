#!/usr/bin/env bash
# Testa o snapshot.sh num repositório de mentira, criado numa pasta temporária.
# Assim o teste não depende do estado do repositório real.
# Uso: bash infra/scripts/test-snapshot.sh

set -euo pipefail

script="$(cd "$(dirname "$0")" && pwd)/snapshot.sh"
tmp="$(mktemp -d)"
# Apaga a pasta temporária no fim, mesmo se o teste falhar.
# O -f evita uma pergunta por arquivo (os arquivos internos do Git são somente leitura).
trap 'rm -rf -- "${tmp:?}"' EXIT

falhou=0
confere() {
  local descricao="$1"
  shift
  if "$@"; then
    echo "ok   - $descricao"
  else
    echo "FALHA - $descricao"
    falhou=1
  fi
}

commit() {
  git -C "$1" add --all
  git -C "$1" -c user.name=t -c user.email=t@t -c commit.gpgsign=false -c core.hooksPath=/dev/null \
    commit --quiet -m "$2"
}

# Monta um repositório de mentira com a mesma estrutura de pastas.
repo="$tmp/repo"
mkdir -p "$repo/infra/scripts/perfis" "$repo/.github/workflows" "$repo/src"
cp "$script" "$repo/infra/scripts/snapshot.sh"
echo "ci" >"$repo/.github/workflows/ci.yml"
echo "codigo" >"$repo/src/app.ts"
echo "config" >"$repo/eslint.config.js"
printf '{\n  "name": "teste",\n  "scripts": {\n    "dev": "a",\n    "lint": "b",\n    "lint:fix": "c"\n  }\n}\n' \
  >"$repo/package.json"
printf '# comentário\n  .github/workflows  \neslint.config.js  # com comentário no fim\nnao-existe.txt\n' \
  >"$repo/infra/scripts/perfis/teste.txt"
printf 'comando: lint:fix  # com comentário\ncomando: nao-existe\n' >"$repo/infra/scripts/perfis/comando.txt"
echo "../fora" >"$repo/infra/scripts/perfis/perigoso.txt"
echo "link/alvo.txt" >"$repo/infra/scripts/perfis/link.txt"
git -C "$repo" init --quiet
commit "$repo" init
echo "segredo" >"$repo/.env" # criado DEPOIS do commit: fora do Git, não pode ir para a cópia

# 1. Caso feliz, com --git
(cd "$repo" && bash infra/scripts/snapshot.sh teste "$tmp/saida" --git >/dev/null)
confere "mantém o código do app" test -f "$tmp/saida/src/app.ts"
confere "remove a pasta listada (mesmo com espaços em volta)" test ! -e "$tmp/saida/.github/workflows"
confere "remove o arquivo listado (com comentário na linha)" test ! -e "$tmp/saida/eslint.config.js"
confere "não copia arquivos fora do Git (.env)" test ! -e "$tmp/saida/.env"
confere "cria repositório com um único commit" \
  test "$(git -C "$tmp/saida" rev-list --count HEAD)" = "1"

# "comando:" tira um atalho do package.json, e não um arquivo
(cd "$repo" && bash infra/scripts/snapshot.sh comando "$tmp/comando" >"$tmp/comando.log")
confere "tira o comando do package.json, e só ele" \
  test "$(node -p "Object.keys(require('$tmp/comando/package.json').scripts).join()")" = "dev,lint"
confere "avisa quando o comando não existe" grep -q "aviso: .*'nao-existe'" "$tmp/comando.log"

# 2. Entradas inválidas devem ser recusadas
mkdir -p "$tmp/cheia" && echo x >"$tmp/cheia/x"
confere "recusa destino não vazio" \
  bash -c "cd '$repo' && ! bash infra/scripts/snapshot.sh teste '$tmp/cheia' 2>/dev/null"
confere "recusa perfil inexistente" \
  bash -c "cd '$repo' && ! bash infra/scripts/snapshot.sh nao-existe '$tmp/outra' 2>/dev/null"
confere "recusa opção desconhecida (ex.: --gti)" \
  bash -c "cd '$repo' && ! bash infra/scripts/snapshot.sh teste '$tmp/opcao' --gti 2>/dev/null"
confere "recusa caminho com '..' no perfil" \
  bash -c "cd '$repo' && ! bash infra/scripts/snapshot.sh perigoso '$tmp/p' 2>/dev/null"

# 3. Destino dentro do repositório deve ser recusado, inclusive por um caminho
#    que passa por link simbólico (é o que acontece no macOS, onde /var é um link).
confere "recusa destino dentro do repositório" \
  bash -c "cd '$repo' && ! bash infra/scripts/snapshot.sh teste '$repo/dentro' 2>/dev/null"
ln -s "$repo" "$tmp/atalho"
confere "recusa destino dentro do repositório via link simbólico" \
  bash -c "cd '$repo' && ! bash infra/scripts/snapshot.sh teste '$tmp/atalho/dentro' 2>/dev/null"
confere "não cria nada dentro do repositório" test ! -e "$repo/dentro"
mkdir -p "$repo/vazia" && ln -s "$repo/vazia" "$tmp/atalho-vazio"
confere "recusa destino que é link para pasta vazia dentro do repositório" \
  bash -c "cd '$repo' && ! bash infra/scripts/snapshot.sh teste '$tmp/atalho-vazio' 2>/dev/null"
confere "a pasta vazia do repositório continua vazia" test -z "$(ls -A "$repo/vazia")"
rmdir "$repo/vazia"

# Destino vazio criado por você não deve ser apagado se algo der errado
mkdir -p "$tmp/minha-pasta"
(cd "$repo" && bash infra/scripts/snapshot.sh perigoso "$tmp/minha-pasta" >/dev/null 2>&1) || true
confere "não apaga uma pasta vazia que já existia" test -d "$tmp/minha-pasta"

# 4. Um link simbólico versionado não pode levar o script a apagar fora do destino
mkdir -p "$tmp/fora-do-destino" && echo "importante" >"$tmp/fora-do-destino/alvo.txt"
ln -s "$tmp/fora-do-destino" "$repo/link"
commit "$repo" link
if (cd "$repo" && bash infra/scripts/snapshot.sh link "$tmp/l" >/dev/null 2>&1); then
  if [[ -L "$tmp/l/link" ]]; then
    confere "recusa apagar através de link simbólico" false
  else
    # Algumas versões do tar já se recusam a recriar links que apontam para fora da pasta
    # (gravam um arquivo comum no lugar). Nesse caso, a proteção vem do próprio tar.
    echo "pulado - o tar deste sistema não recria links para fora da pasta (já é uma proteção)"
  fi
else
  confere "recusa apagar através de link simbólico" true
fi
confere "o arquivo fora do destino continua lá" test -f "$tmp/fora-do-destino/alvo.txt"

# 5. O perfil real do livro de Infra existe
raiz="$(cd "$(dirname "$0")/../.." && pwd)"
confere "perfil infra-inicio existe" test -f "$raiz/infra/scripts/perfis/infra-inicio.txt"

if [[ $falhou -ne 0 ]]; then
  echo "Algum teste falhou."
  exit 1
fi
echo "Todos os testes do snapshot passaram."
