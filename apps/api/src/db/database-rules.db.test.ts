// As regras que o próprio banco garante, mesmo que o código da API tenha um erro.
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { clearDatabase, openTestDatabase } from '../../test/database.ts';
import {
  createMenuCategory,
  createMenuItem,
  createOrder,
  createStore,
  createUser,
} from '../../test/factories/index.ts';

const { prisma, close } = openTestDatabase();
beforeEach(() => clearDatabase(prisma));
afterAll(close);

/** Confere que o banco recusou, e que foi pela regra certa. */
async function recusa(regra: string, gravacao: Promise<unknown>) {
  await expect(gravacao).rejects.toThrow(regra);
}

describe('pessoas', () => {
  it('recusa e-mail com letra maiúscula', () =>
    recusa('users_email_lowercase', createUser(prisma, { email: 'Ana@example.com' })));
});

describe('cardápio', () => {
  it('aceita o menor preço possível', async () => {
    await expect(createMenuItem(prisma, { priceCents: 1 })).resolves.toBeDefined();
  });
  it('recusa preço zero', () =>
    recusa('menu_items_price_positive', createMenuItem(prisma, { priceCents: 0 })));
});

describe('horário de funcionamento', () => {
  async function abre(weekday: number, opensAt: string, closesAt: string) {
    const loja = await createStore(prisma);
    return prisma.openingHour.create({ data: { storeId: loja.id, weekday, opensAt, closesAt } });
  }

  it('aceita horário que passa da meia-noite', async () => {
    await expect(abre(6, '18:00', '02:00')).resolves.toBeDefined();
  });
  it('recusa dia da semana que não existe', () =>
    recusa('opening_hours_weekday_range', abre(7, '18:00', '22:00')));
  it('recusa hora que não existe', async () => {
    await recusa('opening_hours_time_format', abre(1, '24:00', '22:00'));
    await recusa('opening_hours_time_format', abre(1, '18:00', '9:00'));
  });
  it('recusa abrir e fechar na mesma hora', () =>
    recusa('opening_hours_not_empty', abre(1, '18:00', '18:00')));
});

describe('loja', () => {
  it('recusa raio de entrega zero', () =>
    recusa('stores_delivery_radius_positive', createStore(prisma, { deliveryRadiusKm: 0 })));
  it('recusa pedido mínimo negativo', () =>
    recusa('stores_min_order_not_negative', createStore(prisma, { minOrderCents: -1 })));
  it('recusa tempo de preparo zero', () =>
    recusa('stores_avg_prep_positive', createStore(prisma, { avgPrepMinutes: 0 })));
});

describe('carrinho', () => {
  async function poeNoCarrinho(quantity: number) {
    const loja = await createStore(prisma);
    const cliente = await createUser(prisma);
    const categoria = await createMenuCategory(prisma, { storeId: loja.id });
    const item = await createMenuItem(prisma, { menuCategoryId: categoria.id });
    return prisma.cart.create({
      data: {
        customerId: cliente.id,
        storeId: loja.id,
        items: { create: { menuItemId: item.id, quantity } },
      },
    });
  }

  it.each([1, 20])('aceita %i unidade(s)', async (quantity) => {
    await expect(poeNoCarrinho(quantity)).resolves.toBeDefined();
  });
  it.each([0, 21])('recusa %i unidade(s)', (quantity) =>
    recusa('cart_items_quantity_range', poeNoCarrinho(quantity)),
  );
});

describe('pedido', () => {
  async function itemDoPedido(data: { quantity?: number; unitPriceCents?: number }) {
    const pedido = await createOrder(prisma);
    return prisma.orderItem.create({
      data: {
        orderId: pedido.id,
        nameSnapshot: 'Pastel',
        quantity: 1,
        unitPriceCents: 900,
        ...data,
      },
    });
  }

  it.each([0, 21])('recusa item com %i unidade(s)', (quantity) =>
    recusa('order_items_quantity_range', itemDoPedido({ quantity })),
  );
  it('recusa item com preço zero', () =>
    recusa('order_items_unit_price_positive', itemDoPedido({ unitPriceCents: 0 })));
  it('recusa total diferente de itens mais entrega', () =>
    recusa('orders_total_matches', createOrder(prisma, { totalCents: 1999 })));
  it('recusa valor negativo', () =>
    recusa(
      'orders_amounts_not_negative',
      createOrder(prisma, { subtotalCents: 1500, deliveryFeeCents: -500, totalCents: 1000 }),
    ));
});

describe('o que não pode se repetir', () => {
  const REPETIDO = 'Unique constraint failed';

  it('e-mail de pessoa', async () => {
    await createUser(prisma, { email: 'ana@example.com' });
    await recusa(REPETIDO, createUser(prisma, { email: 'ana@example.com' }));
  });
  it('chave de pagamento, que evita cobrar o mesmo clique duas vezes', async () => {
    const pedido = await createOrder(prisma);
    const paga = () =>
      prisma.payment.create({
        data: { orderId: pedido.id, scenario: 'APROVAR', idempotencyKey: 'clique-1' },
      });
    await paga();
    await recusa(REPETIDO, paga());
  });
  it('avaliação do mesmo pedido', async () => {
    const pedido = await createOrder(prisma);
    const avalia = () =>
      prisma.review.create({ data: { orderId: pedido.id, storeRating: 5, deliveryRating: 5 } });
    await avalia();
    await recusa(REPETIDO, avalia());
  });
});

it('não deixa apagar loja nem cliente que têm pedidos', async () => {
  const pedido = await createOrder(prisma);
  await recusa('Foreign key', prisma.store.delete({ where: { id: pedido.storeId } }));
  await recusa('Foreign key', prisma.user.delete({ where: { id: pedido.customerId } }));
});

describe('entrega', () => {
  it.each([-1, 101])('recusa trajeto em %i por cento', async (progress) => {
    const pedido = await createOrder(prisma);
    await recusa(
      'deliveries_progress_range',
      prisma.delivery.create({ data: { orderId: pedido.id, progress } }),
    );
  });
});

describe('avaliação', () => {
  async function avalia(storeRating: number, deliveryRating: number) {
    const pedido = await createOrder(prisma);
    return prisma.review.create({ data: { orderId: pedido.id, storeRating, deliveryRating } });
  }

  it('aceita as notas 1 e 5', async () => {
    await expect(avalia(1, 5)).resolves.toBeDefined();
  });
  it('recusa nota 0 ou 6 para a loja', async () => {
    await recusa('reviews_store_rating_range', avalia(0, 5));
    await recusa('reviews_store_rating_range', avalia(6, 5));
  });
  it('recusa nota 0 ou 6 para a entrega', async () => {
    await recusa('reviews_delivery_rating_range', avalia(5, 0));
    await recusa('reviews_delivery_rating_range', avalia(5, 6));
  });
});

it('sabe comparar textos ignorando os acentos', async () => {
  const [linha] = await prisma.$queryRaw<
    { texto: string }[]
  >`SELECT unaccent('Pão de Açúcar') AS texto`;
  expect(linha?.texto).toBe('Pao de Acucar');
});
