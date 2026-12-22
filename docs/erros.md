# Códigos de erro da API

Os erros da API saem no mesmo formato:

```json
{ "error": { "code": "NOT_FOUND", "message": "Rota não encontrada.", "details": [] } }
```

- `code`: o nome do erro. É ele que o programa deve conferir, porque não muda.
- `message`: a explicação para pessoas. O texto pode mudar.
- `details`: quando o problema está nos campos enviados, traz um item por campo, com `field` e `message`.

| Status | Código                      | Quando acontece                                                                                                                                                   |
| ------ | --------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 400    | `BAD_REQUEST`               | a requisição é inválida, como um endereço malformado                                                                                                              |
| 400    | `INVALID_JSON`              | o corpo não é um JSON válido                                                                                                                                      |
| 400    | `INVALID_RESET_LINK`        | o link de trocar a senha venceu, já foi usado ou não existe; é preciso pedir outro                                                                                |
| 401    | `INVALID_CREDENTIALS`       | e-mail ou senha errados no login; não diz qual dos dois                                                                                                           |
| 401    | `SESSION_EXPIRED`           | o refresh token venceu, já foi usado ou não existe; é preciso entrar de novo                                                                                      |
| 401    | `UNAUTHENTICATED`           | a rota exige login, e o token de acesso faltou, venceu ou é falso                                                                                                 |
| 403    | `ACCOUNT_BLOCKED`           | a conta existe, mas está bloqueada                                                                                                                                |
| 403    | `FORBIDDEN`                 | o papel da conta não permite usar a rota                                                                                                                          |
| 404    | `NOT_FOUND`                 | a rota não existe, ou o item pedido não existe ou é de outra pessoa                                                                                               |
| 409    | `ADDRESS_LIMIT_REACHED`     | a pessoa já tem 5 endereços e tentou criar outro                                                                                                                  |
| 409    | `BELOW_MIN_ORDER`           | o subtotal não chegou ao pedido mínimo da loja                                                                                                                    |
| 409    | `CANNOT_BLOCK_ADMIN`        | alguém tentou bloquear um administrador                                                                                                                           |
| 409    | `CART_EMPTY`                | o cliente tentou fechar o pedido com o carrinho vazio                                                                                                             |
| 409    | `CART_FROM_ANOTHER_STORE`   | o cliente tentou juntar itens de duas lojas no carrinho                                                                                                           |
| 409    | `CART_FULL`                 | o carrinho já tem 50 itens diferentes                                                                                                                             |
| 409    | `CART_ITEMS_UNAVAILABLE`    | algum item do carrinho ficou indisponível; ver o carrinho tira o item, e aí dá para fechar                                                                        |
| 409    | `COURIER_BUSY`              | o entregador já tem uma entrega em andamento                                                                                                                      |
| 409    | `COURIER_UNAVAILABLE`       | o entregador tentou aceitar uma entrega sem estar disponível                                                                                                      |
| 409    | `DELIVERY_ALREADY_TAKEN`    | outro entregador aceitou o pedido primeiro                                                                                                                        |
| 409    | `EMAIL_ALREADY_USED`        | já existe uma conta com o e-mail do cadastro                                                                                                                      |
| 409    | `IDEMPOTENCY_KEY_REUSED`    | a `Idempotency-Key` já foi usada em outro pedido ou com outro `scenario`                                                                                          |
| 409    | `INVALID_STATUS_TRANSITION` | o pedido, a loja ou a pessoa não está no status que a ação exige, como aceitar um pedido cancelado                                                                |
| 409    | `MENU_CATEGORY_NAME_TAKEN`  | o cardápio da loja já tem uma categoria com esse nome                                                                                                             |
| 409    | `MENU_CATEGORY_NOT_EMPTY`   | o lojista tentou apagar uma categoria que ainda tem itens                                                                                                         |
| 409    | `MENU_ITEM_UNAVAILABLE`     | o item existe, mas o lojista marcou como indisponível                                                                                                             |
| 409    | `ORDER_ALREADY_REVIEWED`    | o cliente já avaliou este pedido                                                                                                                                  |
| 409    | `ORDER_NOT_DELIVERED`       | o cliente tentou avaliar um pedido que ainda não chegou                                                                                                           |
| 409    | `OUT_OF_DELIVERY_AREA`      | o endereço está fora do raio de entrega da loja                                                                                                                   |
| 409    | `PAYMENT_IN_PROGRESS`       | o pedido já tem um pagamento em andamento ou aprovado                                                                                                             |
| 409    | `REVIEW_DEADLINE_PASSED`    | já passaram os 7 dias para avaliar o pedido                                                                                                                       |
| 409    | `STORE_CLOSED`              | a loja está fechada neste momento                                                                                                                                 |
| 413    | `PAYLOAD_TOO_LARGE`         | o corpo passa do tamanho aceito                                                                                                                                   |
| 422    | `INVALID_IMAGE`             | o arquivo enviado não é uma imagem JPG, PNG ou WebP, está estragado ou tem pixels demais                                                                          |
| 422    | `VALIDATION_ERROR`          | há campos errados no corpo ou nos filtros do endereço; o `details` diz quais                                                                                      |
| 429    | `TOO_MANY_REQUESTS`         | o mesmo endereço IP errou o login 10 vezes, ou usou 30 vezes o cadastro e a troca de senha, em 15 minutos; o cabeçalho `Retry-After` diz quantos segundos esperar |
| 500    | `INTERNAL_ERROR`            | falha inesperada da API; a causa fica só no log, pelo id                                                                                                          |

**401 ou 403?** 401 quer dizer "não sei quem é você": entrar na conta resolve. 403 quer dizer "sei quem é você, e você não pode": entrar de novo não adianta.

Outros erros do lado do cliente que o próprio Express encontra, como um tipo de texto que ele não lê (status 415), mantêm o status original e usam o código `BAD_REQUEST`.

A exceção ao formato é o `GET /health`: quando o banco não responde, ele devolve 503 com `{ "status": "error", "database": "down" }`, porque quem lê é uma ferramenta de monitoramento.

O id da requisição volta no cabeçalho `X-Request-Id`. Com ele, dá para achar a linha certa no log.
