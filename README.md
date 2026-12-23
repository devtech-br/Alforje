# Alforje

**App de delivery fictício e completo, feito para aprender tecnologia na prática.**

O Alforje é o laboratório usado nos livros e nos vídeos do canal **DEV & TECH** ([@devtechbr](https://www.youtube.com/@devtechbr)). Cliente pede, loja prepara, entregador leva e o cliente avalia, com API, site, banco de dados, testes e pipeline de verdade.

> ⚠️ **App fictício para fins educacionais.** Lojas, pessoas, endereços e pagamentos são inventados. Nenhum pagamento é real.

## Status

🚧 **Em construção.** Neste momento o repositório tem a fundação do projeto (estrutura, padrões de código e banco local), o banco completo com os dados de exemplo e a base da API, com a rota `/health` e as rotas de conta, login, recuperação de senha, bairros, endereços, lojas, cardápio, imagens, carrinho, pedidos, pagamento simulado, entregas, avaliações e administração. O site ainda está sendo construído.

O que o app precisa fazer, regra por regra, está nos [requisitos](docs/requisitos.md).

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
docker compose up -d --wait  # sobe o banco (PostgreSQL) e a caixa de e-mail de teste (Mailpit)
npm run db:migrate     # cria as tabelas no banco
npm run db:seed        # enche o banco com a cidade de exemplo
npm run dev:api        # liga a API (Ctrl+C para parar)
```

A API ocupa este terminal enquanto está ligada. Abra **outro terminal** na mesma pasta para os próximos comandos.

Para conferir:

- `docker compose ps` deve mostrar os serviços `db` e `mail` com o status `Up` (depois de alguns segundos, o `db` mostra `Up ... (healthy)`).
- A caixa de e-mail de teste abre em http://localhost:8025.
- http://localhost:3000/health deve responder `{"status":"ok","database":"up"}`.

### A cidade de exemplo

O Alforje acontece em **Ribeirão dos Pastéis**, uma cidade inventada. O `npm run db:seed` cria 12 bairros, 20 lojas, 300 itens de cardápio, 50 clientes, 10 entregadores e um histórico de 240 pedidos. Tudo isso é sempre igual, em qualquer computador: só as datas dos pedidos acompanham o dia em que você roda o comando.

Além do histórico, entram até 20 pedidos de hoje. Se você rodar o comando de madrugada ou de manhã cedo, pode não haver nenhum, porque as lojas ainda não entregaram nada.

Todas as contas usam a senha `alforje123`:

| Papel         | E-mails                                                 |
| ------------- | ------------------------------------------------------- |
| Cliente       | `cliente01@example.com` a `cliente50@example.com`       |
| Lojista       | `lojista01@example.com` a `lojista20@example.com`       |
| Entregador    | `entregador01@example.com` a `entregador10@example.com` |
| Administrador | `admin01@example.com`                                   |

> ⚠️ Esta senha é pública. Use estes dados só no seu computador.

### Documentação da API

Com a API ligada, abra http://localhost:3000/docs. A página lista todas as rotas, com os campos, as respostas e os erros de cada uma, e deixa você testar ali mesmo:

1. Abra `POST /api/v1/auth/login`, clique em **Try it out** e depois em **Execute**. O exemplo já vem preenchido.
2. Copie o `accessToken` da resposta.
3. Clique em **Authorize**, no alto da página, e cole o token. As rotas com cadeado passam a funcionar.

O mesmo conteúdo está em http://localhost:3000/docs/openapi.json, no formato OpenAPI. O Postman e outras ferramentas importam esse endereço.

### Entrar numa conta

Com a API ligada, este comando entra como o primeiro cliente:

```bash
curl -s -X POST http://localhost:3000/api/v1/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"cliente01@example.com","password":"alforje123"}'
```

A resposta traz o `accessToken`, que vale 15 minutos. Para usar uma rota que exige login, mande esse texto no cabeçalho `Authorization` (troque `COLE_O_TOKEN_AQUI` pelo seu):

```bash
curl -s http://localhost:3000/api/v1/me -H 'Authorization: Bearer COLE_O_TOKEN_AQUI'
```

| Rota                         | O que faz                                                |
| ---------------------------- | -------------------------------------------------------- |
| `POST /api/v1/auth/register` | cria uma conta de cliente e já entra nela                |
| `POST /api/v1/auth/login`    | entra na conta                                           |
| `POST /api/v1/auth/refresh`  | troca o cookie da sessão e entrega outro token de acesso |
| `POST /api/v1/auth/logout`   | encerra a sessão deste aparelho                          |
| `GET /api/v1/me`             | mostra os dados de quem está na conta                    |

Se você já tinha o projeto antes destas rotas, copie para o seu `.env` as linhas `JWT_SECRET` e `COOKIE_SECURE` do `.env.example`. Sem o `JWT_SECRET`, a API não liga.

**Errou a senha muitas vezes?** Depois de 10 erros em 15 minutos, o login responde `TOO_MANY_REQUESTS` (429) para o seu computador. Quem acerta a senha não gasta tentativas. O cadastro e a troca de senha somam até 30 usos no mesmo tempo. A conta fica na memória da API: para zerar, desligue e ligue de novo.

### Esqueci a senha

A API manda um link para o e-mail da conta. No seu computador, o e-mail cai na caixa de teste, em http://localhost:8025, e nunca chega a ninguém de verdade.

```bash
curl -s -X POST http://localhost:3000/api/v1/auth/forgot-password \
  -H 'Content-Type: application/json' \
  -d '{"email":"cliente01@example.com"}'
```

A tela de trocar a senha ainda não existe. Enquanto isso, copie do e-mail o que vem depois de `#token=` e troque pela linha de comando:

```bash
curl -s -X POST http://localhost:3000/api/v1/auth/reset-password \
  -H 'Content-Type: application/json' \
  -d '{"token":"COLE_O_TOKEN_DO_LINK","password":"outra-senha-9"}'
```

| Rota                                | O que faz                                                                |
| ----------------------------------- | ------------------------------------------------------------------------ |
| `POST /api/v1/auth/forgot-password` | manda o link; responde 202, sem corpo, mesmo se o e-mail não tiver conta |
| `POST /api/v1/auth/reset-password`  | troca a senha e encerra as sessões da pessoa em todos os aparelhos       |

O link vale por 30 minutos e uma vez só. As duas rotas só existem se o `SMTP_HOST` estiver no `.env`: vazio, ele desliga a função. O endereço do link vem da `SITE_URL`.

### Bairros e endereços

A lista de bairros é aberta. Os endereços são de quem está na conta, e só clientes têm: use o token do cliente, como acima.

```bash
curl -s http://localhost:3000/api/v1/districts
curl -s http://localhost:3000/api/v1/me/addresses -H 'Authorization: Bearer COLE_O_TOKEN_AQUI'
```

| Rota                              | O que faz                                    |
| --------------------------------- | -------------------------------------------- |
| `GET /api/v1/districts`           | lista os bairros da cidade                   |
| `GET /api/v1/me/addresses`        | lista os endereços, com o padrão em primeiro |
| `POST /api/v1/me/addresses`       | cria um endereço (até 5 por pessoa)          |
| `PUT /api/v1/me/addresses/:id`    | troca o endereço inteiro                     |
| `DELETE /api/v1/me/addresses/:id` | apaga o endereço                             |

Para criar um endereço, copie o `id` de um bairro da lista e troque os dois textos em maiúsculas:

```bash
curl -s -X POST http://localhost:3000/api/v1/me/addresses \
  -H 'Authorization: Bearer COLE_O_TOKEN_AQUI' \
  -H 'Content-Type: application/json' \
  -d '{"districtId":"COLE_O_ID_DO_BAIRRO","street":"Rua das Flores","number":"10"}'
```

O `complement` e o `isDefault` são opcionais. Para trocar, mande os mesmos campos, porque o endereço é substituído inteiro.

Quem tem algum endereço tem sempre um padrão. O primeiro já nasce assim, `"isDefault": true` passa o padrão para outro, e apagar o padrão entrega a vez ao próximo da lista.

A posição no mapa não aparece na resposta: a API calcula a partir do bairro, da rua e do número.

### Lojas e cardápio

Ver as lojas e o cardápio não exige login:

```bash
curl -s 'http://localhost:3000/api/v1/stores?search=acai&pageSize=5'
curl -s http://localhost:3000/api/v1/stores/panela-falante
curl -s http://localhost:3000/api/v1/stores/panela-falante/menu
```

| Rota                            | O que faz                                                       |
| ------------------------------- | --------------------------------------------------------------- |
| `GET /api/v1/stores`            | lista as lojas: abertas primeiro, depois a melhor nota e o nome |
| `GET /api/v1/stores/:slug`      | mostra uma loja, com os horários                                |
| `GET /api/v1/stores/:slug/menu` | mostra o cardápio, com os itens indisponíveis marcados          |

A lista aceita estes filtros depois do `?`, todos opcionais:

| Filtro      | O que faz                                                                                                       |
| ----------- | --------------------------------------------------------------------------------------------------------------- |
| `search`    | procura no nome da loja e dos pratos disponíveis, sem ligar para acento nem maiúscula                           |
| `category`  | `BRASILEIRA`, `CHURRASCO`, `DOCES`, `JAPONESA`, `LANCHES`, `MASSAS`, `PADARIA`, `PASTEL`, `PIZZA` ou `SAUDAVEL` |
| `addressId` | mostra só quem entrega nesse endereço, com a taxa e o tempo; exige o token do cliente                           |
| `page`      | o número da página, a partir de 1                                                                               |
| `pageSize`  | quantas lojas por página, de 1 a 50 (o padrão é 20)                                                             |

Sem o `addressId`, o campo `delivery` de cada loja vem `null`: a taxa depende da distância.

O lojista cuida da própria loja com estas rotas. Entre como `lojista01@example.com` e use o token dele:

| Rota                                          | O que faz                                   |
| --------------------------------------------- | ------------------------------------------- |
| `GET /api/v1/my-store`                        | mostra a loja                               |
| `PUT /api/v1/my-store`                        | troca os dados e os horários                |
| `GET /api/v1/my-store/menu/categories`        | mostra o cardápio, com as categorias vazias |
| `POST /api/v1/my-store/menu/categories`       | cria uma categoria, no fim da lista         |
| `PUT /api/v1/my-store/menu/categories/:id`    | troca o nome e a posição                    |
| `DELETE /api/v1/my-store/menu/categories/:id` | apaga a categoria, se ela estiver vazia     |
| `POST /api/v1/my-store/menu/items`            | cria um item                                |
| `PUT /api/v1/my-store/menu/items/:id`         | troca o item inteiro                        |
| `DELETE /api/v1/my-store/menu/items/:id`      | apaga o item                                |

Os horários são de Brasília. `weekday` vai de 0 (domingo) a 6 (sábado), e um turno pode passar da meia-noite: `{"weekday":5,"opensAt":"18:00","closesAt":"02:00"}` abre na sexta e fecha no sábado. Para uma loja que nunca fecha, use dois turnos por dia: das 00:00 às 12:00 e das 12:00 às 00:00.

Ao trocar um item, mande todos os campos. Sem o `isAvailable`, ele volta a ficar disponível, e sem a `description`, fica sem descrição.

### Logo e foto

O lojista envia o logo da loja e a foto de cada item. A imagem vai sozinha no corpo da requisição, sem JSON em volta. Com o token do lojista, na pasta onde está a sua imagem:

```bash
curl -s -X POST http://localhost:3000/api/v1/my-store/logo \
  -H 'Authorization: Bearer COLE_O_TOKEN_AQUI' \
  -H 'Content-Type: image/png' \
  --data-binary @logo.png
```

O `@` manda o conteúdo do arquivo, e não o nome dele. No Postman, use a aba **Body**, opção **binary**. O `curl -F` e a opção **form-data** não servem aqui: eles embrulham o arquivo num formulário, e a API recusa.

| Rota                                         | O que faz                           |
| -------------------------------------------- | ----------------------------------- |
| `POST /api/v1/my-store/logo`                 | põe ou troca o logo da loja         |
| `POST /api/v1/my-store/menu/items/:id/photo` | põe ou troca a foto do item         |
| `GET /api/v1/images/:name`                   | mostra uma imagem, sem exigir login |

A API aceita JPG, PNG e WebP de até 2 MB e 25 milhões de pixels. Ela abre a imagem e cria outra em WebP, com no máximo 1024 pixels de lado e sem os dados escondidos da foto, como o lugar onde ela foi tirada. Se a foto do seu celular passar de 2 MB, diminua antes de enviar.

A resposta traz o endereço da imagem no `logoUrl` da loja ou no `photoUrl` do item. Para ver no navegador, junte com o começo: `http://localhost:3000` + o endereço. Quem ainda não tem imagem mostra `null`, como todas as lojas da cidade de exemplo.

As imagens ficam na pasta `apps/api/uploads`. Para mudar de lugar, use a `UPLOAD_DIR` do `.env`. Se a pasta nova ficar dentro do projeto, ponha o nome dela no `.gitignore`, para as imagens não irem para o Git.

### Carrinho

Cada cliente tem um carrinho, sempre com itens de uma loja só. Use o token do cliente e o `id` de um item do cardápio:

```bash
curl -s -X PUT http://localhost:3000/api/v1/cart/items/COLE_O_ID_DO_ITEM \
  -H 'Authorization: Bearer COLE_O_TOKEN_AQUI' \
  -H 'Content-Type: application/json' \
  -d '{"quantity":2,"note":"sem cebola"}'
```

| Rota                                    | O que faz                                       |
| --------------------------------------- | ----------------------------------------------- |
| `GET /api/v1/cart`                      | mostra o carrinho, com subtotal, taxa e total   |
| `PUT /api/v1/cart/items/:menuItemId`    | põe o item ou troca a quantidade e a observação |
| `DELETE /api/v1/cart/items/:menuItemId` | tira o item                                     |
| `DELETE /api/v1/cart`                   | esvazia o carrinho                              |

A quantidade vai de 1 a 20, e a observação é opcional. O `PUT` troca o que estava lá: mandar 2 deixa 2, e não soma.

- **A taxa** usa o endereço padrão. Para ver com outro, use `GET /api/v1/cart?addressId=COLE_O_ID_DO_ENDERECO`. Sem endereço, o `delivery` e o `totalCents` vêm `null`. Se a loja não entrega nele, `isInsideRadius` vem `false`, e o total continua `null`.
- **Item de outra loja** é recusado com `CART_FROM_ANOTHER_STORE`. Para trocar de loja, esvazie o carrinho e tente de novo.
- **Item que ficou indisponível** sai sozinho e aparece uma vez no `removedItems`, para o site avisar. Se o lojista apagar o item do cardápio, ele sai sem aviso.

### Pedidos

Fechar o pedido transforma o carrinho em pedido. Só o endereço vai no corpo, porque os itens e os preços a API já conhece:

```bash
curl -s -X POST http://localhost:3000/api/v1/orders \
  -H 'Authorization: Bearer COLE_O_TOKEN_AQUI' \
  -H 'Content-Type: application/json' \
  -d '{"addressId":"COLE_O_ID_DO_ENDERECO"}'
```

| Rota do cliente                  | O que faz                                                                     |
| -------------------------------- | ----------------------------------------------------------------------------- |
| `POST /api/v1/orders`            | fecha o pedido e esvazia o carrinho                                           |
| `GET /api/v1/orders`             | lista os pedidos, do mais novo para o mais antigo; aceita `page` e `pageSize` |
| `GET /api/v1/orders/:id`         | mostra o pedido, com o histórico, os pagamentos e a previsão de chegada       |
| `POST /api/v1/orders/:id/cancel` | cancela, até a loja aceitar                                                   |

A loja precisa estar aberta, entregar no endereço e o carrinho chegar ao pedido mínimo. Cada motivo de recusa tem um código próprio, na lista de [códigos de erro](docs/erros.md).

O pedido passa por estes status, nesta ordem:

`CRIADO` → `PAGO` → `ACEITO` → `EM_PREPARO` → `PRONTO` → `A_CAMINHO` → `ENTREGUE`

O lojista muda o status do meio do caminho, com o token dele:

| Rota do lojista                           | O que faz                                                                        |
| ----------------------------------------- | -------------------------------------------------------------------------------- |
| `GET /api/v1/store-orders`                | mostra os pedidos pagos que ainda estão na loja, do mais antigo para o mais novo |
| `GET /api/v1/store-orders/summary`        | mostra quantos pedidos entraram hoje, o faturamento e a nota da loja             |
| `POST /api/v1/store-orders/:id/accept`    | `PAGO` → `ACEITO`                                                                |
| `POST /api/v1/store-orders/:id/reject`    | `PAGO` → `CANCELADO`, com o motivo                                               |
| `POST /api/v1/store-orders/:id/preparing` | `ACEITO` → `EM_PREPARO`                                                          |
| `POST /api/v1/store-orders/:id/ready`     | `EM_PREPARO` → `PRONTO`, e os entregadores passam a ver o pedido                 |
| `POST /api/v1/store-orders/:id/cancel`    | cancela depois do aceite, com o motivo, até um entregador aceitar                |

O motivo vai no corpo: `{"reason":"acabou o queijo"}`. Cancelar um pedido pago muda o pagamento para `ESTORNADO`.

O resumo conta os pedidos feitos hoje, no dia de Brasília, que foram pagos e não foram cancelados. O faturamento soma só os itens, sem a taxa de entrega.

**Pedido sem pagamento vence em 15 minutos.** Nenhum programa fica olhando o relógio: a API calcula o status na hora de ler, e grava na próxima mudança. Por isso, se você olhar direto no banco, um pedido vencido ainda pode aparecer como `CRIADO`.

### Pagamento simulado

Nenhum pagamento é real, e não existe campo para número de cartão. Você escolhe o que vai acontecer:

```bash
curl -s -X POST http://localhost:3000/api/v1/orders/COLE_O_ID_DO_PEDIDO/payments \
  -H 'Authorization: Bearer COLE_O_TOKEN_AQUI' \
  -H 'Content-Type: application/json' \
  -H "Idempotency-Key: $(node -p 'crypto.randomUUID()')" \
  -d '{"scenario":"APROVAR"}'
```

| `scenario` | O que acontece                                         |
| ---------- | ------------------------------------------------------ |
| `APROVAR`  | aprova na hora, e o pedido vira `PAGO`                 |
| `RECUSAR`  | recusa, e dá para tentar de novo                       |
| `DEMORAR`  | fica `PENDENTE` e é aprovado depois de 10 segundos     |
| `ERRO`     | o sistema de pagamento falha, e dá para tentar de novo |

A `Idempotency-Key` identifica a tentativa e evita cobrar duas vezes. Mandar a mesma chave de novo devolve a mesma tentativa, com o status 200 no lugar do 201. Cada tentativa e cada pedido precisam de uma chave nova, de 8 a 100 letras, números, `_` ou hifens. No exemplo, o Node sorteia uma a cada vez.

Só existe uma tentativa valendo por vez: com uma pendente ou aprovada, a próxima recebe `PAYMENT_IN_PROGRESS`. As tentativas aparecem no `payments` de `GET /api/v1/orders/:id`.

### Entregas

Entre como `entregador01@example.com` e use o token dele. Quando a loja marca um pedido como pronto, ele aparece para os entregadores disponíveis:

```bash
curl -s http://localhost:3000/api/v1/courier/available-orders \
  -H 'Authorization: Bearer COLE_O_TOKEN_AQUI'
```

| Rota                                                 | O que faz                                                                   |
| ---------------------------------------------------- | --------------------------------------------------------------------------- |
| `PUT /api/v1/courier/availability`                   | fica disponível ou não: `{"isAvailable":true}`                              |
| `GET /api/v1/courier/available-orders`               | mostra se você está disponível, a sua entrega de agora e os pedidos prontos |
| `POST /api/v1/courier/deliveries/:orderId/accept`    | aceita a entrega                                                            |
| `POST /api/v1/courier/deliveries/:orderId/picked-up` | "retirei": o pedido vira `A_CAMINHO`                                        |
| `POST /api/v1/courier/deliveries/:orderId/advance`   | simula o caminho: cada chamada anda 25%, até 100%                           |
| `POST /api/v1/courier/deliveries/:orderId/delivered` | "entreguei": o pedido vira `ENTREGUE`                                       |

Cada entregador leva um pedido por vez. Se dois aceitarem o mesmo pedido, o primeiro fica com ele, e o outro recebe `DELIVERY_ALREADY_TAKEN`. O endereço completo do cliente só aparece depois do aceite: antes, vem só o bairro.

### Avaliações

Depois que o pedido chega, o cliente dá uma nota de 1 a 5 para a loja e outra para a entrega. O comentário é opcional, com até 500 caracteres:

```bash
curl -s -X POST http://localhost:3000/api/v1/orders/COLE_O_ID_DO_PEDIDO/review \
  -H 'Authorization: Bearer COLE_O_TOKEN_AQUI' \
  -H 'Content-Type: application/json' \
  -d '{"storeRating":5,"deliveryRating":4,"comment":"Chegou quentinho."}'
```

| Rota                               | O que faz                                                                 |
| ---------------------------------- | ------------------------------------------------------------------------- |
| `POST /api/v1/orders/:id/review`   | avalia um pedido entregue                                                 |
| `GET /api/v1/stores/:slug/reviews` | lista as avaliações da loja, sem exigir login; aceita `page` e `pageSize` |

Cada pedido recebe uma avaliação só, e ela não muda depois. O prazo vai até o fim do sétimo dia depois da entrega, no horário de Brasília. A nota média da loja muda na mesma hora. A lista é aberta, e por isso mostra só o primeiro nome de quem avaliou.

### Administração

Entre como `admin01@example.com` e use o token dele. Não existe tela para isto: só as rotas.

| Rota                                    | O que faz                                             |
| --------------------------------------- | ----------------------------------------------------- |
| `POST /api/v1/admin/stores/:id/approve` | aprova uma loja nova: `PENDENTE` → `ATIVA`            |
| `POST /api/v1/admin/stores/:id/block`   | `ATIVA` → `BLOQUEADA`                                 |
| `POST /api/v1/admin/stores/:id/unblock` | `BLOQUEADA` → `ATIVA`                                 |
| `POST /api/v1/admin/users/:id/block`    | `ATIVO` → `BLOQUEADO`, e encerra as sessões da pessoa |
| `POST /api/v1/admin/users/:id/unblock`  | `BLOQUEADO` → `ATIVO`                                 |

Uma loja bloqueada some da lista e não recebe pedidos novos, mas os que já existem seguem até o fim. Uma pessoa bloqueada não entra mais. Se ela já estava dentro, o token de acesso dela ainda vale por até 15 minutos.

As mesmas rotas servem para ver a diferença entre dois erros: sem token, a resposta é 401; com o token de um cliente, é 403.

### Começar de novo

Para voltar ao banco vazio: `docker compose down -v`, `docker compose up -d --wait`, `npm run db:migrate` e `npm run db:seed`. **Isso apaga tudo o que estiver no banco local.** As imagens enviadas não ficam no banco: para apagar também, remova a pasta `apps/api/uploads`.

### Deu erro de "porta em uso"?

Se aparecer algo como `port is already allocated` ou `address already in use`, outro programa já está usando aquela porta (por exemplo, um PostgreSQL instalado fora do Docker usa a 5432). Abra o seu `.env`, troque a porta (`POSTGRES_PORT=5433`, por exemplo, e a mesma porta na `DATABASE_URL`) e rode `docker compose up -d` de novo.

## Comandos úteis

> Se você baixou o ponto de partida de um livro, alguns destes comandos podem não existir ainda: criá-los faz parte dos exercícios.

| Comando                 | O que faz                                                                                        |
| ----------------------- | ------------------------------------------------------------------------------------------------ |
| `npm run dev:api`       | liga a API e reinicia a cada mudança no código                                                   |
| `npm run db:migrate`    | aplica no banco as migrações que faltam                                                          |
| `npm run db:seed`       | cria a cidade de exemplo, se o banco estiver vazio                                               |
| `npm run db:fill`       | acrescenta 50 mil pedidos antigos, para estudar consultas                                        |
| `npm run db:generate`   | gera de novo o código do Prisma, depois de mudar o schema                                        |
| `npm run db:check`      | confere se o banco está igual ao `schema.prisma`                                                 |
| `npm run lint`          | procura erros e más práticas no código (ESLint)                                                  |
| `npm run format`        | formata o código (Prettier)                                                                      |
| `npm run format:check`  | só confere a formatação, sem mudar nada                                                          |
| `npm run typecheck`     | confere os tipos do TypeScript                                                                   |
| `npm test`              | roda todos os testes (Vitest); o banco e a caixa de e-mail precisam estar no ar                  |
| `npm run test:unit`     | roda só os testes que não usam o banco                                                           |
| `npm run test:coverage` | roda os testes da API e mede a cobertura; o relatório fica em `apps/api/coverage/index.html`     |
| `npm run licenses`      | confere a licença de todas as bibliotecas instaladas                                             |
| `npm run perf`          | mede o tempo de resposta da lista de lojas e do cardápio (precisa da cidade de exemplo no banco) |
| `npm run test:snapshot` | testa o script que gera os pontos de partida dos livros                                          |

## Estrutura

O Alforje é um **monorepo**: um único repositório com várias partes do sistema. Cada parte é um **workspace** do npm, com o seu próprio `package.json`, e um `npm install` na raiz instala tudo de uma vez.

O desenho do banco está em `apps/api/prisma/schema.prisma`, e o SQL que cria as tabelas, em `apps/api/prisma/migrations/`. A versão do Prisma é fixa: use sempre os comandos `npm run db:...`, e não o `npx prisma` solto, que pode baixar outra versão.

Os testes usam um banco só deles, o `alforje_test`, criado na primeira vez que você roda `npm test`. Os dados do seu dia a dia não são apagados.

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
