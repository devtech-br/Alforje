# Convenções do projeto

Como o código do Alforje é organizado no Git. Estas regras valem para quem mantém o projeto e para você, leitor, quando fizer os exercícios dos livros.

## Branches

- `main`: a versão estável do Alforje. Só recebe código por pull request (PR), com todas as verificações da lista no fim desta página passando.
- `feat/<assunto>`: uma funcionalidade nova. Ex.: `feat/carrinho`.
- `fix/<assunto>`: correção de bug. Ex.: `fix/arredondamento-taxa`.
- `docs/<assunto>`: só documentação.
- `chore/<assunto>`: manutenção (dependências, configuração).

Nomes de branch em minúsculas, com hífen no lugar de espaço e sem acento.

## Mensagens de commit

Seguimos o padrão **Conventional Commits**, com o texto em português:

```
<tipo>: <o que mudou, no imperativo e em minúsculas>
```

| Tipo       | Quando usar                             | Exemplo                                          |
| ---------- | --------------------------------------- | ------------------------------------------------ |
| `feat`     | funcionalidade nova                     | `feat: adiciona cálculo da taxa de entrega`      |
| `fix`      | correção de bug                         | `fix: corrige arredondamento do total do pedido` |
| `docs`     | documentação                            | `docs: explica como subir o banco local`         |
| `test`     | só testes                               | `test: cobre cancelamento depois do aceite`      |
| `refactor` | muda o código sem mudar o comportamento | `refactor: separa o módulo de pagamentos`        |
| `chore`    | manutenção                              | `chore: atualiza o Prisma`                       |
| `ci`       | pipeline                                | `ci: roda os testes também no macOS`             |

Por que isso importa: com um padrão, dá para ler o histórico rapidinho e até gerar notas de versão automaticamente.

## Tags dos livros

Cada capítulo prático dos livros tem pontos de partida e de chegada marcados com **tags** do Git (as tags aparecem quando cada livro é lançado). Assim, você pode começar de qualquer capítulo e comparar o seu resultado com o esperado.

| Livro        | Formato da tag                           | Exemplo             |
| ------------ | ---------------------------------------- | ------------------- |
| Back-end     | `back-capNN-inicio` e `back-capNN-fim`   | `back-cap06-inicio` |
| Front-end    | `front-capNN-inicio` e `front-capNN-fim` | `front-cap10-fim`   |
| Infra/DevOps | `infra-capNN-inicio` e `infra-capNN-fim` | `infra-cap07-fim`   |

Para baixar o projeto já no ponto de partida de um capítulo, use o nome da tag no lugar de `back-cap06-inicio`:

```bash
git clone --branch back-cap06-inicio https://github.com/devtech-br/alforje.git alforje-cap06
cd alforje-cap06
```

O `--branch` aceita o nome de uma tag e já entrega o projeto naquele ponto, numa pasta própria (`alforje-cap06`), separada de qualquer outra cópia que você tenha.

O Git vai avisar que você está em **"detached HEAD"**: significa só que você está parado numa tag, e não num branch. Para fazer os exercícios e salvar os seus commits, crie um branch seu logo em seguida:

```bash
git switch -c meus-exercicios
```

## Pontos de partida gerados por script

Alguns livros começam de uma versão do Alforje com partes removidas de propósito. Exemplo: o livro de Infra começa com o app pronto e com o banco subindo pelo `docker-compose.yml`, mas sem Dockerfile do app e sem pipeline de CI/CD, porque montar isso é o assunto do livro.

Essas versões são geradas pelo script `infra/scripts/snapshot.sh`, a partir dos perfis em `infra/scripts/perfis/`. Cada ponto de partida é publicado junto com o livro correspondente, com as tags de início e de fim de cada capítulo. Você baixa do mesmo jeito mostrado acima, pelo nome da tag.

## Mudanças no banco

1. Mude o `apps/api/prisma/schema.prisma`.
2. Crie a migração, com um nome que diga o que mudou: `npm run db:migrate:new --workspace @alforje/api -- --name adiciona_telefone`.
3. Atualize o código que a API usa: `npm run db:generate`. Sem isso, o TypeScript não conhece o campo novo.
4. Leia o SQL criado em `apps/api/prisma/migrations/` antes de continuar. É ele que vai rodar no banco dos outros.
5. Nunca mude uma migração que já está no `main`: crie outra.

## Rotas novas

Cada parte da API tem um arquivo `.docs.ts` ao lado das rotas. Ele descreve o que aparece em `/docs`. Ao criar ou mudar uma rota, mude a descrição junto: os testes comparam cada resposta da API com ela, e falham com a mensagem "Fora da documentação" se algo não bater.

## Conferência antes de cada commit

> Se você baixou o ponto de partida de um livro, alguns comandos daqui até o fim da página podem não existir ainda: criá-los faz parte dos exercícios.

O Git pode rodar o lint e a formatação sozinho antes de cada commit, e barrar o commit se algo falhar. Para ligar, rode uma vez na raiz do projeto:

```bash
git config core.hooksPath .githooks
```

Para desligar: `git config --unset core.hooksPath`.

## Licenças das bibliotecas

O `npm run licenses` olha a licença de cada biblioteca instalada. As permitidas estão no começo do `infra/scripts/confere-licencas.js`. Uma licença com mais condições só entra para um pacote específico, com o motivo escrito ao lado.

## Antes de abrir um pull request

- [ ] `npm run lint` sem erros
- [ ] `npm run format:check` sem avisos
- [ ] `npm run typecheck` sem erros
- [ ] `npm test` passando (com o banco e a caixa de e-mail no ar: `docker compose up -d`)
- [ ] `npm run test:coverage` sem ficar abaixo do mínimo
- [ ] `npm run licenses` sem reclamar, se você instalou alguma biblioteca
- [ ] `npm run test:snapshot` passando
- [ ] Nenhum segredo, senha ou dado real no código
