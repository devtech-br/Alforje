#!/usr/bin/env bash
# Gera um "ponto de partida": uma cópia do Alforje sem alguns arquivos,
# para o leitor de um livro começar do ponto certo.
# Exemplo: o livro de Infra/DevOps começa com o app pronto, mas SEM Dockerfile
# e SEM pipeline de CI/CD, porque montar isso é o assunto do livro.
#
# Uso:
#   bash infra/scripts/snapshot.sh <perfil> <pasta-destino> [--git]
#
#   <perfil>         nome de um arquivo em infra/scripts/perfis/ (sem o .txt)
#   <pasta-destino>  pasta que vai receber a cópia (não pode existir, ou precisa estar vazia)
#   --git            também cria um repositório Git novo na cópia, com um único commit
#
# A cópia é feita a partir do último commit (HEAD), só com arquivos versionados.
# Nada que esteja fora do Git (como o seu .env) entra na cópia.

# Modo "estrito" do Bash:
#   -e  para o script no primeiro comando que falhar
#   -u  trata variável não definida como erro (evita apagar o lugar errado por engano)
#   -o pipefail  um erro no meio de um "cmd1 | cmd2" também conta como erro
set -euo pipefail

erro() {
  echo "Erro: $*" >&2
  exit 1
}

# Tira espaços do começo e do fim de um texto.
# Usa "expansão de parâmetros" do Bash: ${texto%%padrão} corta do fim, ${texto#padrão}
# corta do começo. É mais rápido que chamar sed para cada linha. Exemplo:
#   aparar "  .github  "  devolve ".github"
aparar() {
  local texto="$1"
  texto="${texto#"${texto%%[![:space:]]*}"}"
  texto="${texto%"${texto##*[![:space:]]}"}"
  printf '%s' "$texto"
}

[[ $# -ge 2 && $# -le 3 ]] || erro "uso: bash infra/scripts/snapshot.sh <perfil> <pasta-destino> [--git]"

perfil="$1"
destino="$2"
criar_git="${3:-}"
[[ -z "$criar_git" || "$criar_git" == "--git" ]] || erro "opção desconhecida: '$criar_git' (a única opção é --git)"

raiz="$(git rev-parse --show-toplevel 2>/dev/null)" || erro "rode este script dentro do repositório do Alforje"
raiz="$(cd "$raiz" && pwd -P)"
arquivo_perfil="$raiz/infra/scripts/perfis/$perfil.txt"
[[ -f "$arquivo_perfil" ]] || erro "perfil '$perfil' não encontrado em infra/scripts/perfis/"

# Valida o perfil inteiro ANTES de copiar qualquer coisa.
while IFS= read -r linha || [[ -n "$linha" ]]; do
  caminho="$(aparar "${linha%%#*}")"
  case "$caminho" in
    /* | *..*) erro "caminho inválido no perfil: '$caminho' (use caminhos relativos, sem '..')" ;;
  esac
done <"$arquivo_perfil"

criei_destino=false
if [[ -e "$destino" ]]; then
  [[ -d "$destino" ]] || erro "'$destino' existe e não é uma pasta"
  [[ -z "$(ls -A "$destino")" ]] || erro "'$destino' não está vazia; escolha outra pasta"
else
  criei_destino=true
fi

# Caminho completo e REAL do destino (a pasta "mãe" precisa existir).
# O "pwd -P" resolve links simbólicos; sem ele, um link (como o /var do macOS)
# poderia enganar a checagem de segurança logo abaixo.
pasta_mae="$(dirname "$destino")"
[[ -d "$pasta_mae" ]] || erro "a pasta '$pasta_mae' não existe; crie-a antes"
if [[ -d "$destino" ]]; then
  # O destino já existe (vazio): resolve o caminho real dele também, porque ele
  # mesmo pode ser um link simbólico apontando para dentro do repositório.
  destino="$(cd "$destino" && pwd -P)"
else
  destino="$(cd "$pasta_mae" && pwd -P)/$(basename "$destino")"
fi

# Por segurança, o destino não pode ficar dentro do próprio repositório.
case "$destino/" in
  "$raiz"/*) erro "o destino não pode ficar dentro do repositório" ;;
esac
mkdir -p "$destino"

# Se algo der errado daqui em diante, apaga a pasta que este script criou,
# para você poder rodar de novo sem o erro "não está vazia".
limpar_se_falhar() {
  local status=$?
  if [[ $status -ne 0 && "$criei_destino" == true ]]; then
    rm -rf -- "${destino:?}"
    echo "a pasta incompleta '$destino' foi apagada" >&2
  fi
}
trap limpar_se_falhar EXIT

# 1. Copia o último commit (só arquivos versionados).
git -C "$raiz" archive --format=tar HEAD | tar -x -C "$destino"

# Tira um comando do "scripts" do package.json. Quem mexe no JSON é o Node, que entende o
# formato; com sed, uma vírgula fora do lugar estragaria o arquivo.
tirar_comando() {
  node -e '
    const fs = require("node:fs");
    const [arquivo, comando] = process.argv.slice(1);
    const pacote = JSON.parse(fs.readFileSync(arquivo, "utf8"));
    if (!pacote.scripts?.[comando]) process.exit(3);
    delete pacote.scripts[comando];
    fs.writeFileSync(arquivo, JSON.stringify(pacote, null, 2) + "\n");
  ' "$destino/package.json" "$1"
}

# 2. Remove o que o perfil manda tirar (uma entrada por linha; # inicia comentário).
while IFS= read -r linha || [[ -n "$linha" ]]; do
  caminho="$(aparar "${linha%%#*}")"
  [[ -z "$caminho" ]] && continue
  if [[ "$caminho" == comando:* ]]; then
    comando="$(aparar "${caminho#comando:}")"
    codigo=0
    tirar_comando "$comando" || codigo=$?
    case $codigo in
      0) echo "removido: comando '$comando'" ;;
      3) echo "aviso: o comando '$comando' não existe nesta versão; nada a remover" ;;
      *) erro "não consegui mudar o package.json" ;;
    esac
    continue
  fi
  alvo="$destino/$caminho"
  if [[ ! -e "$alvo" && ! -L "$alvo" ]]; then
    echo "aviso: '$caminho' não existe nesta versão; nada a remover"
    continue
  fi
  # Confere que a pasta do alvo continua DENTRO do destino, mesmo que algum
  # pedaço do caminho seja um link simbólico apontando para fora.
  pasta_alvo="$(cd "$(dirname "$alvo")" && pwd -P)"
  case "$pasta_alvo/" in
    "$destino"/*) ;;
    *) erro "'$caminho' aponta para fora do destino; nada foi apagado" ;;
  esac
  # ${destino:?} faz o script parar se, por algum erro, a variável estiver vazia.
  rm -r -- "${destino:?}/$caminho"
  echo "removido: $caminho"
done <"$arquivo_perfil"

# 3. Opcional: repositório Git novo, com um único commit.
if [[ "$criar_git" == "--git" ]]; then
  git -C "$destino" init --quiet
  git -C "$destino" symbolic-ref HEAD refs/heads/main # branch "main" (funciona em Git antigo)
  git -C "$destino" add --all
  # As opções -c ignoram configurações pessoais do seu Git (assinatura e hooks),
  # que poderiam fazer este commit automático falhar.
  git -C "$destino" -c user.name="Alforje" -c user.email="alforje@example.com" \
    -c commit.gpgsign=false -c core.hooksPath=/dev/null \
    commit --quiet -m "Ponto de partida: $perfil"
  echo "repositório Git criado em $destino"
fi

echo "pronto: ponto de partida '$perfil' gerado em $destino"
