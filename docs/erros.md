# Códigos de erro da API

Os erros da API saem no mesmo formato:

```json
{ "error": { "code": "NOT_FOUND", "message": "Rota não encontrada.", "details": [] } }
```

- `code`: o nome do erro. É ele que o programa deve conferir, porque não muda.
- `message`: a explicação para pessoas. O texto pode mudar.
- `details`: quando o problema está nos campos enviados, traz um item por campo, com `field` e `message`.

| Status | Código              | Quando acontece                                          |
| ------ | ------------------- | -------------------------------------------------------- |
| 400    | `BAD_REQUEST`       | a requisição é inválida, como um endereço malformado     |
| 400    | `INVALID_JSON`      | o corpo não é um JSON válido                             |
| 404    | `NOT_FOUND`         | a rota não existe                                        |
| 413    | `PAYLOAD_TOO_LARGE` | o corpo passa do tamanho aceito                          |
| 500    | `INTERNAL_ERROR`    | falha inesperada da API; a causa fica só no log, pelo id |

Outros erros do lado do cliente que o próprio Express encontra, como um tipo de texto que ele não lê (status 415), mantêm o status original e usam o código `BAD_REQUEST`.

A exceção ao formato é o `GET /health`: quando o banco não responde, ele devolve 503 com `{ "status": "error", "database": "down" }`, porque quem lê é uma ferramenta de monitoramento.

O id da requisição volta no cabeçalho `X-Request-Id`. Com ele, dá para achar a linha certa no log.
