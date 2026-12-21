# Alforje

**App de delivery fictício e completo, feito para aprender tecnologia na prática.**

O Alforje é o laboratório usado nos livros e nos vídeos do canal **DEV & TECH** ([@devtechbr](https://www.youtube.com/@devtechbr)). Cliente pede, loja prepara, entregador leva e o cliente avalia, com API, site, banco de dados, testes e pipeline de verdade.

> ⚠️ **App fictício para fins educacionais.** Lojas, pessoas, endereços e pagamentos são inventados. Nenhum pagamento é real.

## Status

🚧 **Em construção.** Neste momento o repositório tem a fundação do projeto (estrutura, padrões de código e banco local) e a base da API, com a rota `/health`. As outras rotas e o site ainda estão sendo construídos.

## O que você precisa ter instalado

- [Git](https://git-scm.com/)
- [Node.js](https://nodejs.org/) na versão do arquivo `.nvmrc` (recomendado instalar pelo [nvm](https://github.com/nvm-sh/nvm))
- [Docker](https://docs.docker.com/get-docker/) com o Docker Compose

**No Windows:** use o **WSL** (Ubuntu) e rode todos os comandos no terminal do WSL. No Docker Desktop, ative **Settings → Resources → WSL integration** para a sua distribuição, para o comando `docker` funcionar dentro do WSL. Clone o projeto dentro da sua pasta pessoal do Linux (por exemplo, `~/projetos`), e não em `/mnt/c/...`: pastas do Windows acessadas pelo WSL deixam tudo bem mais lento.

## Como rodar

```bash
git clone https://github.com/devtech-br/alforje.git
cd alforje
nvm install            # instala a versão do Node indicada no .nvmrc
npm install            # instala as dependências de todo o projeto
cp .env.example .env   # cria o seu arquivo de configuração local
docker compose up -d --wait   # sobe o banco (PostgreSQL) e a caixa de e-mail de teste (Mailpit)
npm run dev:api        # liga a API (Ctrl+C para parar)
```

Para conferir:

A API ocupa este terminal enquanto está ligada. Abra **outro terminal** na mesma pasta para os próximos comandos.

- `docker compose ps` deve mostrar os serviços `db` e `mail` com o status `Up` (depois de alguns segundos, o `db` mostra `Up ... (healthy)`).
- A caixa de e-mail de teste abre em http://localhost:8025.
- http://localhost:3000/health deve responder `{"status":"ok","database":"up"}`.

### Deu erro de "porta em uso"?

Se aparecer algo como `port is already allocated` ou `address already in use`, outro programa já está usando aquela porta (por exemplo, um PostgreSQL instalado fora do Docker usa a 5432). Abra o seu `.env`, troque a porta (`POSTGRES_PORT=5433`, por exemplo, e a mesma porta na `DATABASE_URL`) e rode `docker compose up -d` de novo.

## Comandos úteis

| Comando                 | O que faz                                                  |
| ----------------------- | ---------------------------------------------------------- |
| `npm run dev:api`       | liga a API e reinicia a cada mudança no código             |
| `npm run lint`          | procura erros e más práticas no código (ESLint)            |
| `npm run format`        | formata o código (Prettier)                                |
| `npm run format:check`  | só confere a formatação, sem mudar nada                    |
| `npm run typecheck`     | confere os tipos do TypeScript                             |
| `npm test`              | roda todos os testes (Vitest); o banco precisa estar no ar |
| `npm run test:unit`     | roda só os testes que não usam o banco                     |
| `npm run test:snapshot` | testa o script que gera os pontos de partida dos livros    |

## Estrutura

O Alforje é um **monorepo**: um único repositório com várias partes do sistema. Cada parte é um **workspace** do npm, com o seu próprio `package.json`, e um `npm install` na raiz instala tudo de uma vez.

Ferramentas como o TypeScript e o Vitest ficam instaladas na raiz e servem para todos os workspaces.

```
apps/api/         API REST (Node.js, Express, Prisma)
apps/web/         site (React)
packages/shared/  código compartilhado entre a API e o site
infra/            scripts e arquivos de infraestrutura
docs/             documentação do projeto
```

## Licença

O **código** do Alforje usa a [licença MIT](LICENSE): você pode estudar, modificar e usar no seu portfólio. O nome e a marca "Alforje" e o conteúdo dos livros e vídeos do canal DEV & TECH não fazem parte dessa licença.

## Contribuindo

Veja as convenções de branches, commits e tags em [docs/contribuindo.md](docs/contribuindo.md).
