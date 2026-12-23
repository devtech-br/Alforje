# Requisitos do Alforje

Este documento diz o que o Alforje precisa fazer. Quando você testa o app e não sabe se o que viu é um bug, a resposta está aqui: se o app faz diferente do que está escrito, é bug.

## Como ler

- **RF** é um requisito funcional: algo que o app faz, como fechar um pedido.
- **RNF** é um requisito não funcional: como o app se comporta, como o tempo de resposta e a segurança.
- **Cada regra tem um número.** A regra `RF-08.2` é a segunda do requisito `RF-08`. Use esse número nos seus casos de teste e nos relatos de bug.
- **⏳ marca o que ainda não está pronto.** Não relate como bug: a regra vale a partir do dia em que a marca sair.
- **Um texto como `STORE_CLOSED`** é o código do erro que a API devolve. A lista completa, com o status HTTP de cada um, está em [erros.md](erros.md).
- **O dinheiro é escrito em reais aqui e em centavos inteiros na API.** R$ 4,00 aparece como `400`.
- **Os horários são os de Brasília.**

O endereço e os campos de cada rota estão na documentação da API, em `/docs`, com a API ligada.

## Quem usa o app

| Papel         | O que faz                                               | Como a conta nasce   |
| ------------- | ------------------------------------------------------- | -------------------- |
| Visitante     | vê os bairros, as lojas, os cardápios e as avaliações   | não precisa de conta |
| Cliente       | pede, paga, acompanha e avalia                          | pelo cadastro        |
| Lojista       | cuida da própria loja, do cardápio e dos pedidos dela   | na cidade de exemplo |
| Entregador    | aceita e faz as entregas                                | na cidade de exemplo |
| Administrador | aprova e bloqueia lojas, bloqueia e desbloqueia pessoas | na cidade de exemplo |

A cidade de exemplo é criada pelo `npm run db:seed`. As contas e a senha estão no [README](../README.md#a-cidade-de-exemplo).

## Conta e acesso

### RF-01 · Criar conta

- **RF-01.1** O visitante cria uma conta com nome, e-mail e senha. A conta é sempre de cliente e já nasce com a pessoa dentro dela.
- **RF-01.2** O nome é obrigatório e tem até 120 caracteres.
- **RF-01.3** Cada e-mail tem uma conta só. Maiúsculas e espaços nas pontas não contam: `Ana@Example.com` e `ana@example.com` são o mesmo e-mail. Repetir é recusado com `EMAIL_ALREADY_USED`.
- **RF-01.4** A senha tem pelo menos 8 caracteres, com pelo menos uma letra e um número. O máximo é de 72 bytes, o que dá 72 caracteres sem acento; uma letra com acento ocupa 2 bytes.

### RF-02 · Entrar, continuar e sair

- **RF-02.1** A pessoa entra com e-mail e senha. Se um dos dois estiver errado, a resposta é `INVALID_CREDENTIALS`, sem dizer qual.
- **RF-02.2** Quem entra recebe um token de acesso, que vale 15 minutos.
- **RF-02.3** A sessão dura 7 dias. Dentro desse prazo, a pessoa troca o token vencido por outro sem digitar a senha, e cada troca começa a contar os 7 dias de novo.
- **RF-02.4** Cada troca usa o cookie da sessão uma vez só. Um cookie já usado é recusado com `SESSION_EXPIRED`. Se ele voltar mais de 10 segundos depois de trocado, o app entende que alguém o copiou e encerra todas as sessões da pessoa.
- **RF-02.5** Sair encerra a sessão deste aparelho. As dos outros aparelhos continuam. O token de acesso que já saiu vale até vencer.
- **RF-02.6** Uma pessoa bloqueada não entra nem renova a sessão, mesmo com a senha certa: `ACCOUNT_BLOCKED`.

### RF-03 · Esqueci a senha

- **RF-03.1** A pessoa informa o e-mail e recebe um link. No seu computador, a mensagem cai na caixa de teste, em http://localhost:8025.
- **RF-03.2** A resposta é sempre igual, com ou sem conta naquele e-mail. O link só é enviado se a conta existir e não estiver bloqueada.
- **RF-03.3** O link vale 30 minutos e uma vez só. Vencido, usado ou inventado, a resposta é a mesma: `INVALID_RESET_LINK`.
- **RF-03.4** A senha nova segue a regra `RF-01.4`.
- **RF-03.5** Trocar a senha encerra as sessões em todos os aparelhos e cancela os outros links que a pessoa tinha pedido.
- ⏳ **RF-03.6** O link abre a tela do site em que a pessoa escolhe a senha nova.

### RF-04 · Quem pode fazer o quê

- **RF-04.1** Sem um token válido, uma rota que exige login responde 401, com `UNAUTHENTICATED`.
- **RF-04.2** Com um token válido, mas do papel errado, a resposta é 403, com `FORBIDDEN`. Exemplo: um cliente tentando bloquear uma loja.
- **RF-04.3** Endereços, carrinho, pedidos, pagamentos e a criação de avaliações são só do cliente. A loja, o cardápio e o quadro de pedidos são só do lojista. As entregas são só do entregador. A moderação é só do administrador.
- **RF-04.4** O que é de outra pessoa responde 404, com `NOT_FOUND`, igual ao que não existe. Isso vale para endereços, pedidos, entregas e itens do cardápio.
- **RF-04.5** Ninguém escolhe o próprio papel. Um campo a mais no cadastro, como `role`, é ignorado.

## Endereços e lojas

### RF-05 · Endereços do cliente

- **RF-05.1** O endereço tem bairro, rua, número e complemento. O bairro vem da lista da cidade. O complemento é opcional.
- **RF-05.2** A rua tem até 120 caracteres, o número até 20 e o complemento até 80. O número é um texto, para aceitar `10A` e `S/N`.
- **RF-05.3** Cada cliente tem até 5 endereços. O sexto é recusado com `ADDRESS_LIMIT_REACHED`.
- **RF-05.4** Quem tem algum endereço tem sempre um, e só um, marcado como padrão. O primeiro já nasce padrão.
- **RF-05.5** Marcar outro como padrão desmarca o anterior. Desmarcar o padrão direto não tem efeito: é preciso marcar outro.
- **RF-05.6** Apagar o padrão passa a marca para o próximo da lista, que fica em ordem de rua e número.

### RF-06 · Ver as lojas

- **RF-06.1** A lista é aberta e mostra só as lojas ativas. Uma loja pendente ou bloqueada não aparece, e a página dela responde `NOT_FOUND`.
- **RF-06.2** A ordem é: lojas abertas primeiro, depois a maior nota média e, no empate, o nome.
- **RF-06.3** Sem um endereço escolhido, aparecem todas as lojas ativas, sem taxa nem tempo de entrega.
- **RF-06.4** Com um endereço escolhido, aparecem só as lojas que entregam nele, com a taxa e o tempo.
- **RF-06.5** A busca procura no nome da loja e no nome dos itens disponíveis. Acento e maiúscula não fazem diferença: `acai` acha `Açaí`.
- **RF-06.6** O filtro de categoria mostra só as lojas daquela categoria. Ele, a busca e o endereço funcionam juntos.
- **RF-06.7** A lista vem em páginas de 20 lojas. Dá para pedir de 1 a 50 por página.
- **RF-06.8** O cardápio é aberto. Um item indisponível aparece marcado, e uma categoria sem itens não aparece.
- ⏳ **RF-06.9** Sem um endereço escolhido, o site mostra o aviso "escolha um endereço".

### RF-07 · Loja aberta ou fechada

- **RF-07.1** A loja está aberta se a hora de agora está dentro de um turno dela. Ela abre no minuto em que o turno começa e fecha no minuto em que ele termina: num turno das 18:00 às 22:00, às 22:00 ela já está fechada.
- **RF-07.2** Um turno pode passar da meia-noite. O de sexta, das 18:00 às 02:00, termina no sábado.
- **RF-07.3** Uma loja sem turnos fica fechada.

### RF-08 · Distância, taxa e tempo de entrega

- **RF-08.1** A distância é uma linha reta entre a loja e o endereço, arredondada para o décimo de km mais próximo.
- **RF-08.2** A loja entrega se a distância não passa do raio dela. Exatamente no limite, entrega.
- **RF-08.3** A taxa é de R$ 4,00 mais R$ 1,50 por km, arredondada para os 10 centavos de cima.
- **RF-08.4** O tempo é o de preparo da loja mais 3 minutos por km, arredondado para o minuto de cima.

Exemplos, numa loja com 20 minutos de preparo:

| Distância | Conta da taxa | Taxa    | Tempo  |
| --------- | ------------- | ------- | ------ |
| 0 km      | 4,00          | R$ 4,00 | 20 min |
| 0,1 km    | 4,00 + 0,15   | R$ 4,20 | 21 min |
| 2 km      | 4,00 + 3,00   | R$ 7,00 | 26 min |

O mapa da cidade é inventado, e a API não mostra a distância. Para conferir a conta, compare a taxa com o tempo de entrega: os dois vêm da mesma distância.

## Pedir e pagar

### RF-09 · Carrinho

- **RF-09.1** Cada cliente tem um carrinho, sempre com itens de uma loja só. Item de outra loja é recusado com `CART_FROM_ANOTHER_STORE`, e o carrinho não muda.
- **RF-09.2** A quantidade de cada item vai de 1 a 20. Informar uma quantidade troca a anterior, e não soma.
- **RF-09.3** A observação do item é opcional e tem até 140 caracteres.
- **RF-09.4** O carrinho aceita até 50 itens diferentes. O próximo é recusado com `CART_FULL`.
- **RF-09.5** Um item indisponível não entra: `MENU_ITEM_UNAVAILABLE`.
- **RF-09.6** Um item que ficou indisponível depois sai sozinho na próxima vez que o cliente vê ou muda o carrinho, e a resposta diz qual saiu. O mesmo acontece se a loja for bloqueada. Um item apagado do cardápio sai sem aviso.
- **RF-09.7** O preço no carrinho é sempre o do cardápio de agora.
- **RF-09.8** O subtotal é a soma de preço vezes quantidade. O total é o subtotal mais a taxa de entrega.
- **RF-09.9** A taxa usa o endereço padrão, ou outro que o cliente escolher. Sem endereço, ou fora do raio da loja, não há taxa nem total: só o subtotal.
- ⏳ **RF-09.10** Ao adicionar um item de outra loja, o site pergunta se pode esvaziar o carrinho.

### RF-10 · Fechar o pedido

- **RF-10.1** O cliente escolhe um endereço dele, e o carrinho vira um pedido com o status `CRIADO`. O carrinho fica vazio.
- **RF-10.2** O app recusa o pedido nestes casos:

| Situação                                             | Código                   |
| ---------------------------------------------------- | ------------------------ |
| o carrinho está vazio                                | `CART_EMPTY`             |
| algum item ficou indisponível                        | `CART_ITEMS_UNAVAILABLE` |
| a loja está fechada                                  | `STORE_CLOSED`           |
| o subtotal, sem a taxa, não chegou ao mínimo da loja | `BELOW_MIN_ORDER`        |
| a loja não entrega no endereço                       | `OUT_OF_DELIVERY_AREA`   |

- **RF-10.3** Se mais de uma situação acontecer, vale a primeira da tabela. Um pedido recusado não muda o carrinho.
- **RF-10.4** Um subtotal igual ao mínimo da loja é aceito.
- **RF-10.5** O pedido guarda uma cópia do nome e do preço de cada item, da taxa, do tempo de entrega e do endereço. Mudar o cardápio ou o endereço depois não muda o pedido.
- **RF-10.6** Dois cliques juntos criam um pedido só.

### RF-11 · Pagamento simulado

- **RF-11.1** Nenhum pagamento é real. O cliente escolhe um cenário, e não existe campo para número de cartão.

| Cenário   | O que acontece com o pagamento                | O pedido                  |
| --------- | --------------------------------------------- | ------------------------- |
| `APROVAR` | fica `APROVADO` na hora                       | vira `PAGO`               |
| `RECUSAR` | fica `RECUSADO`                               | continua `CRIADO`         |
| `ERRO`    | fica `ERRO`                                   | continua `CRIADO`         |
| `DEMORAR` | fica `PENDENTE` e, em 10 segundos, `APROVADO` | vira `PAGO` nesse momento |

- **RF-11.2** Depois de `RECUSADO` ou `ERRO`, o cliente pode tentar de novo.
- **RF-11.3** Com um pagamento `PENDENTE` ou `APROVADO`, outra tentativa é recusada com `PAYMENT_IN_PROGRESS`.
- **RF-11.4** Cada tentativa leva uma chave de idempotência, de 8 a 100 letras, números, `_` ou hifens. Repetir a mesma chave no mesmo pedido, com o mesmo cenário, devolve a tentativa que já existe, sem criar outra.
- **RF-11.5** A mesma chave em outro pedido, ou com outro cenário, é recusada com `IDEMPOTENCY_KEY_REUSED`.
- **RF-11.6** O pedido sem pagamento aprovado é cancelado 15 minutos depois de criado, com o motivo "pagamento não concluído".
- **RF-11.7** Um `DEMORAR` iniciado antes dos 15 minutos vale, mesmo que a aprovação chegue depois deles.
- **RF-11.8** As mudanças que dependem do tempo aparecem igual para todos, na hora certa, mesmo que ninguém tenha aberto o pedido antes.

### RF-12 · Os status do pedido

O caminho normal é este:

`CRIADO` → `PAGO` → `ACEITO` → `EM_PREPARO` → `PRONTO` → `A_CAMINHO` → `ENTREGUE`

- **RF-12.1** Só estas mudanças existem:

| De                                 | Para         | Quem faz                                      |
| ---------------------------------- | ------------ | --------------------------------------------- |
| `CRIADO`                           | `PAGO`       | o sistema, quando o pagamento é aprovado      |
| `CRIADO`                           | `CANCELADO`  | o cliente, ou o sistema depois de 15 minutos  |
| `PAGO`                             | `ACEITO`     | a loja                                        |
| `PAGO`                             | `CANCELADO`  | o cliente, ou a loja ao recusar, com o motivo |
| `ACEITO`                           | `EM_PREPARO` | a loja                                        |
| `EM_PREPARO`                       | `PRONTO`     | a loja                                        |
| `ACEITO`, `EM_PREPARO` ou `PRONTO` | `CANCELADO`  | a loja, com o motivo                          |
| `PRONTO`                           | `A_CAMINHO`  | o entregador que aceitou, ao retirar          |
| `A_CAMINHO`                        | `ENTREGUE`   | o mesmo entregador, ao entregar               |

- **RF-12.2** Qualquer outra mudança é recusada com `INVALID_STATUS_TRANSITION`, e o pedido fica como estava.
- **RF-12.3** `ENTREGUE` e `CANCELADO` são finais.
- **RF-12.4** Um pedido `PRONTO` só pode ser cancelado enquanto nenhum entregador o aceitou.
- **RF-12.5** O cliente não cancela com um pagamento `PENDENTE`: recebe `PAYMENT_IN_PROGRESS` e espera ele terminar.
- **RF-12.6** Cancelar um pedido pago muda o pagamento para `ESTORNADO`.

### RF-13 · Acompanhar os pedidos

- **RF-13.1** O cliente vê a lista dos pedidos dele, do mais novo para o mais antigo, em páginas.
- **RF-13.2** Cada pedido mostra os itens, os valores, o endereço, os pagamentos e o histórico, com a hora de cada mudança.
- **RF-13.3** A previsão de chegada é a hora do pagamento mais o tempo de entrega guardado no pedido. Antes do pagamento, ou num pedido cancelado, não há previsão.
- ⏳ **RF-13.4** O site atualiza o pedido aberto a cada 5 segundos. Ele para quando o pedido termina, quando a aba fica escondida e depois de 30 minutos sem mudança.

### RF-14 · Avaliar

- **RF-14.1** O cliente avalia um pedido `ENTREGUE` com duas notas inteiras de 1 a 5: uma para a loja e outra para a entrega. Antes disso, recebe `ORDER_NOT_DELIVERED`.
- **RF-14.2** O comentário é opcional e tem até 500 caracteres.
- **RF-14.3** O prazo vai até o fim do sétimo dia depois do dia da entrega. Um pedido entregue no dia 10, a qualquer hora, pode ser avaliado até as 23:59 do dia 17. Depois, a resposta é `REVIEW_DEADLINE_PASSED`.
- **RF-14.4** Cada pedido recebe uma avaliação só, e ela não muda: `ORDER_ALREADY_REVIEWED`.
- **RF-14.5** A nota média da loja é a média das notas da loja, sem as da entrega, e muda junto com a avaliação nova.
- **RF-14.6** A lista de avaliações é aberta, da mais nova para a mais antiga. Ela mostra só o primeiro nome do cliente e não mostra a nota da entrega.

## Loja

### RF-15 · Dados da loja

- **RF-15.1** O lojista muda o nome, a categoria, o endereço, o raio de entrega, o pedido mínimo, o tempo de preparo e os horários da própria loja.
- **RF-15.2** Os limites são:

| Campo            | Limite                                         |
| ---------------- | ---------------------------------------------- |
| nome             | até 80 caracteres                              |
| raio de entrega  | de 1 a 20 km, sem casas decimais               |
| pedido mínimo    | de R$ 0,00 a R$ 1.000,00                       |
| tempo de preparo | de 1 a 240 minutos                             |
| horários         | até 21 turnos por semana, sem um sobre o outro |

- **RF-15.3** A hora de fechar é diferente da hora de abrir.
- **RF-15.4** O lojista não muda o status, a nota nem o endereço da página da loja.

### RF-16 · Cardápio

- **RF-16.1** O cardápio tem categorias, e cada item fica numa categoria da própria loja.
- **RF-16.2** O nome da categoria tem até 60 caracteres e não se repete na loja: `MENU_CATEGORY_NAME_TAKEN`.
- **RF-16.3** Só dá para apagar uma categoria vazia: `MENU_CATEGORY_NOT_EMPTY`.
- **RF-16.4** O item tem nome, de até 80 caracteres, descrição opcional, de até 300, e preço de R$ 0,01 a R$ 10.000,00.
- **RF-16.5** O lojista marca cada item como disponível ou indisponível.

### RF-17 · Logo da loja e foto do item

- **RF-17.1** A API aceita JPG, PNG e WebP. Quem decide é o conteúdo do arquivo, e não o nome nem o tipo que a pessoa informou. O resto, SVG incluído, é recusado com `INVALID_IMAGE`.
- **RF-17.2** O arquivo tem até 2 MB (2.097.152 bytes): acima disso, `PAYLOAD_TOO_LARGE`. A imagem tem até 25 milhões de pixels: acima disso, `INVALID_IMAGE`.
- **RF-17.3** A API cria outra imagem, em WebP, com até 1024 pixels no maior lado. Uma imagem menor não é aumentada.
- **RF-17.4** Os dados escondidos da foto, como o lugar onde ela foi tirada, não ficam na imagem guardada.
- **RF-17.5** Uma imagem recusada não muda a que já estava lá.

### RF-18 · Pedidos da loja

- **RF-18.1** O lojista vê os pedidos da própria loja que estão `PAGO`, `ACEITO`, `EM_PREPARO` ou `PRONTO`, do mais antigo para o mais novo. Um pedido sem pagamento aprovado não aparece.
- **RF-18.2** Ele vê o nome do cliente e os itens, mas não o endereço.
- **RF-18.3** Para recusar ou cancelar, o motivo é obrigatório e tem até 200 caracteres.
- **RF-18.4** O resumo do dia conta os pedidos feitos hoje que foram pagos e não foram cancelados. O faturamento soma os itens, sem a taxa de entrega. A nota média é a de sempre, e não só a de hoje.
- ⏳ **RF-18.5** O site mostra os pedidos em três colunas: novos, em preparo e prontos.

## Entrega

### RF-19 · Entregas

- **RF-19.1** O entregador fica disponível ou indisponível. Quem nunca escolheu está indisponível.
- **RF-19.2** Só quem está disponível vê os pedidos prontos e aceita um. Indisponível, recebe `COURIER_UNAVAILABLE`.
- **RF-19.3** Cada entregador leva um pedido por vez. Com uma entrega em andamento, recebe `COURIER_BUSY`.
- **RF-19.4** Se dois aceitarem o mesmo pedido, fica com o primeiro. O outro recebe `DELIVERY_ALREADY_TAKEN`.
- **RF-19.5** Antes de aceitar, o entregador vê só o bairro do cliente. Depois, vê o nome e o endereço completo.
- **RF-19.6** Ao marcar "retirei", o pedido vira `A_CAMINHO`.
- **RF-19.7** Depois de retirar, cada "avançar trajeto" soma 25% ao progresso, até 100%. É uma simulação: o app não sabe onde ninguém está.
- **RF-19.8** Ao marcar "entreguei", o pedido vira `ENTREGUE`, e o progresso vai para 100%, mesmo que ainda não tenha chegado lá.

## Administração

### RF-20 · Moderação

- **RF-20.1** O administrador aprova uma loja pendente, bloqueia uma ativa e desbloqueia uma bloqueada.
- **RF-20.2** Uma loja bloqueada some para os clientes e não recebe pedidos novos. Os que ela já tem seguem até o fim.
- **RF-20.3** O administrador bloqueia e desbloqueia pessoas. O bloqueio encerra as sessões dela, mas o token de acesso que já saiu vale até vencer, por no máximo 15 minutos.
- **RF-20.4** Um administrador não pode ser bloqueado: `CANNOT_BLOCK_ADMIN`.
- **RF-20.5** Uma ação que não combina com o status, como bloquear quem já está bloqueado, é recusada com `INVALID_STATUS_TRANSITION`.

## Requisitos não funcionais

### RNF-01 · Rodar no seu computador

- **RNF-01.1** O app roda num computador com 8 GB de memória, com Windows (pelo WSL), Linux ou macOS.
- ⏳ **RNF-01.2** Quem só quer usar o app sobe tudo com um comando, sem instalar o Node: `docker compose --profile app up`.

### RNF-02 · Tempo de resposta

- **RNF-02.1** No seu computador, com a cidade de exemplo, 95% das respostas da lista de lojas e do cardápio chegam em até 500 ms. O comando `npm run perf` mede isso.

### RNF-03 · Segurança

- **RNF-03.1** O banco nunca guarda a senha, só um código calculado a partir dela (o hash). Nenhuma resposta da API mostra esse código.
- **RNF-03.2** Depois de 10 tentativas de login com erro em 15 minutos, o mesmo endereço IP recebe `TOO_MANY_REQUESTS`, até com a senha certa. Quem acerta não gasta tentativas.
- **RNF-03.3** O cadastro, o pedido de link e a troca de senha somam até 30 usos por endereço IP em 15 minutos.
- **RNF-03.4** Quando o limite estoura, o cabeçalho `Retry-After` diz quantos segundos esperar.
- **RNF-03.5** No navegador, só o site do Alforje consegue ler as respostas da API.
- **RNF-03.6** O log nunca mostra senha, token nem cookie.

### RNF-04 · Acessibilidade

- ⏳ **RNF-04.1** As telas do cliente passam no axe, uma ferramenta que confere acessibilidade, sem nenhum erro grave.

### RNF-05 · Testes automáticos

- **RNF-05.1** Os testes passam por pelo menos 80% das linhas de carrinho, pedidos, estados do pedido e pagamento.
- **RNF-05.2** Cada rota da API tem teste, e cada resposta é comparada com a documentação.
- ⏳ **RNF-05.3** Testes de tela cobrem um pedido do começo ao fim e três situações de erro.

### RNF-06 · Acompanhar o app ligado

- **RNF-06.1** O log sai em JSON, uma linha por requisição, com um id. O mesmo id volta na resposta, no cabeçalho `X-Request-Id`.
- **RNF-06.2** A rota `/health` responde 200 se a API e o banco estão de pé, e 503 se o banco não responde.

### RNF-07 · Erros

- **RNF-07.1** Os erros da API saem no formato descrito em [erros.md](erros.md), com um código que não muda.
- **RNF-07.2** Quando o problema está nos campos enviados, a resposta é `VALIDATION_ERROR` e diz quais campos estão errados.

### RNF-08 · Dados inventados

- **RNF-08.1** Pessoas, lojas, endereços e pagamentos são inventados. Nenhuma marca real aparece.
- **RNF-08.2** A cidade de exemplo é igual em qualquer computador. Só as datas dos pedidos acompanham o dia em que ela é criada.

### RNF-09 · Datas e horários

- **RNF-09.1** O banco e a API usam o horário universal (UTC). Os horários das lojas, o resumo do dia e o prazo de avaliação seguem o de Brasília.

## Limites conhecidos

Estes comportamentos são assim de propósito, e não são bugs:

- Um pedido `PRONTO` espera um entregador sem prazo. A loja pode cancelar.
- Não há cadastro de lojista nem de entregador: essas contas vêm da cidade de exemplo.
- A administração não tem tela, só rotas da API.
- O limite de tentativas fica na memória: reiniciar a API zera a contagem.
- Não há cupons, mapa, notificações nem aplicativo de celular.
