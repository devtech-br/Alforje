// Monta, só na memória, todos os dados da cidade fictícia. Quem grava é o insert.ts.
import { addressPosition } from '../../src/city/address-position.ts';
import { createOrderBuilder, type OrderHistory } from './build-orders.ts';
import { DRINKS, MENUS } from './menus.ts';
import { COMPLEMENTS, DISTRICTS, FIRST_NAMES, LAST_NAMES, STREETS } from './names.ts';
import { createRandom, type Random } from './random.ts';
import { STORES } from './stores.ts';

/** A senha de todas as contas de exemplo. Está na documentação de propósito. */
export const SEED_PASSWORD = 'alforje123';
// O bcrypt gera um hash diferente a cada vez. Este ficou fixo para o seed ser sempre igual.
const SEED_PASSWORD_HASH = '$2b$10$6AhTvRjtA8uW.KsKvH9Z1.odK4I3x6p1sTE7.gO0lCWRh6yl2dAg2';

const HOUR_MS = 60 * 60_000;
const DAY_MS = 24 * HOUR_MS;
const WEEK_MS = 7 * DAY_MS;
const FINISH_MS = 3 * HOUR_MS; // folga para todo pedido terminar
const HISTORY_COUNT = 240;
const HISTORY_DAYS = 45;
const TODAY_COUNT = 20;
// O histórico é sorteado como se terminasse neste domingo, à meia-noite de Brasília. Depois,
// anda para a frente em semanas inteiras. Assim, a segunda-feira continua segunda-feira, e
// os pedidos e as notas são os mesmos para todo mundo: só as datas mudam.
const HISTORY_END = new Date('2026-12-06T03:00:00Z');

type Role = 'CUSTOMER' | 'STORE_OWNER' | 'COURIER' | 'ADMIN';

/** "now" é a hora em que o seed roda. */
export function buildSeedData(now: Date) {
  const city = buildCity(now);
  const usedCodes = new Set<string>();

  // Cada parte tem a sua sequência de sorteio: assim, uma não muda a outra.
  const history = createOrderBuilder(city, {
    random: createRandom(2),
    days: HISTORY_DAYS,
    latest: new Date(HISTORY_END.getTime() - FINISH_MS),
    reviewsUntil: HISTORY_END,
    usedCodes,
  })(HISTORY_COUNT);

  // Pedidos de hoje, ainda sem avaliação, para o resumo do dia da loja. São até 20: quanto
  // mais cedo o seed roda, menos pedidos já tiveram tempo de terminar.
  const today = createOrderBuilder(city, {
    random: createRandom(4),
    days: 0,
    latest: new Date(now.getTime() - FINISH_MS),
    usedCodes,
  });
  const startOfToday = startOfDayInBrasilia(now);
  const todayIsPossible = now.getTime() - FINISH_MS >= startOfToday.getTime();

  const weeks = Math.floor((startOfToday.getTime() - HISTORY_END.getTime()) / WEEK_MS);
  return {
    ...city,
    stores: withRatings(city.stores, history),
    ...joinHistories(
      shiftDates(history, weeks * WEEK_MS),
      today(todayIsPossible ? TODAY_COUNT : 0),
    ),
  };
}

function startOfDayInBrasilia(moment: Date): Date {
  const day = new Date(moment.getTime() - 3 * HOUR_MS); // Brasília está 3 horas atrás do UTC
  day.setUTCHours(0, 0, 0, 0);
  return new Date(day.getTime() + 3 * HOUR_MS);
}

function shiftDates(history: OrderHistory, byMs: number): OrderHistory {
  const shift = (date: Date) => new Date(date.getTime() + byMs);
  return {
    ...history,
    orders: history.orders.map((one) => ({ ...one, createdAt: shift(one.createdAt) })),
    statusEvents: history.statusEvents.map((one) => ({ ...one, at: shift(one.at) })),
    payments: history.payments.map((one) => ({
      ...one,
      createdAt: shift(one.createdAt),
      settledAt: shift(one.settledAt),
    })),
    reviews: history.reviews.map((one) => ({ ...one, createdAt: shift(one.createdAt) })),
  };
}

function joinHistories(a: OrderHistory, b: OrderHistory): OrderHistory {
  return {
    orders: [...a.orders, ...b.orders],
    orderItems: [...a.orderItems, ...b.orderItems],
    statusEvents: [...a.statusEvents, ...b.statusEvents],
    payments: [...a.payments, ...b.payments],
    deliveries: [...a.deliveries, ...b.deliveries],
    reviews: [...a.reviews, ...b.reviews],
  };
}

export type SeedData = ReturnType<typeof buildSeedData>;
export type City = ReturnType<typeof buildCity>;

/** Tudo o que não depende de data: bairros, pessoas, endereços, lojas e cardápios. */
export function buildCity(now: Date) {
  const random = createRandom(1);
  const districts = DISTRICTS.map((district) => ({ id: random.uuid(), ...district }));

  const createdAt = new Date(now.getTime() - 5 * 365 * DAY_MS);
  const people = (role: Role, emailPrefix: string, amount: number) =>
    Array.from({ length: amount }, (_, i) => ({
      id: random.uuid(),
      name: `${random.pick(FIRST_NAMES)} ${random.pick(LAST_NAMES)}`,
      email: `${emailPrefix}${String(i + 1).padStart(2, '0')}@example.com`,
      passwordHash: SEED_PASSWORD_HASH,
      role,
      createdAt,
    }));
  const customers = people('CUSTOMER', 'cliente', 50);
  const owners = people('STORE_OWNER', 'lojista', STORES.length);
  const couriers = people('COURIER', 'entregador', 10);
  const admins = people('ADMIN', 'admin', 1);

  const addresses = customers.flatMap((customer) =>
    // Alguns clientes têm um segundo endereço. O primeiro é sempre o padrão.
    Array.from({ length: random.int(1, 2) }, (_, i) => {
      const district = random.pick(districts);
      const street = random.pick(STREETS);
      const number = String(random.int(1, 999));
      return {
        id: random.uuid(),
        userId: customer.id,
        districtId: district.id,
        street,
        number,
        complement: random.chance(40) ? random.pick(COMPLEMENTS) : null,
        ...addressPosition(district, street, number),
        isDefault: i === 0,
      };
    }),
  );

  const stores = STORES.map((seed, i) => {
    const district = districts.find(({ name }) => name === seed.district);
    const owner = owners[i];
    if (!district || !owner) throw new Error(`loja sem bairro ou sem dono: ${seed.name}`);
    const street = random.pick(STREETS);
    const number = String(random.int(1, 999));
    return {
      id: random.uuid(),
      ownerId: owner.id,
      name: seed.name,
      slug: seed.slug,
      category: seed.category,
      districtId: district.id,
      street,
      number,
      ...addressPosition(district, street, number),
      deliveryRadiusKm: seed.radiusKm,
      minOrderCents: seed.minOrderCents,
      avgPrepMinutes: seed.prepMinutes,
      status: 'ATIVA' as const,
      ratingAvg: 0,
      ratingCount: 0,
    };
  });

  const openingHours = STORES.flatMap((seed, i) =>
    seed.weekdays.flatMap((weekday) =>
      seed.shifts.map(([opensAt, closesAt]) => ({
        id: random.uuid(),
        storeId: stores[i]!.id,
        weekday,
        opensAt,
        closesAt,
      })),
    ),
  );

  const menus = stores.map((store) => buildMenu(store, random));

  return {
    districts,
    users: [...customers, ...owners, ...couriers, ...admins],
    addresses,
    stores,
    openingHours,
    menuCategories: menus.flatMap((menu) => menu.categories),
    menuItems: menus.flatMap((menu) => menu.items),
    courierStatuses: couriers.map(({ id }) => ({ courierId: id, isAvailable: true })),
  };
}

/** Escolhe 11 pratos e 4 bebidas. Assim, duas pizzarias não têm o cardápio igual. */
function buildMenu(store: { id: string; category: keyof typeof MENUS }, random: Random) {
  const dishes = Object.entries(MENUS[store.category]).flatMap(([section, items]) =>
    items.map((item) => ({ section, item })),
  );
  const drinks = DRINKS.map((item) => ({ section: 'Bebidas', item }));
  const chosen = new Set([...random.sample(dishes, 11), ...random.sample(drinks, 4)]);
  // Volta para a ordem do cardápio, que o sorteio embaralhou.
  const inOrder = [...dishes, ...drinks].filter((dish) => chosen.has(dish));

  const categories = [...new Set(inOrder.map(({ section }) => section))].map((name, position) => ({
    id: random.uuid(),
    storeId: store.id,
    name,
    position,
  }));
  const items = inOrder.map(({ section, item: [name, basePriceCents, description] }) => ({
    id: random.uuid(),
    menuCategoryId: categories.find((category) => category.name === section)!.id,
    name,
    description,
    // Cada loja cobra um pouco diferente: até R$ 2,00 a mais, de 50 em 50 centavos.
    priceCents: basePriceCents + 50 * random.int(0, 4),
    isAvailable: !random.chance(5),
  }));
  return { categories, items };
}

/** Calcula a nota de cada loja a partir das avaliações que ela recebeu. */
function withRatings(
  stores: City['stores'],
  { orders, reviews }: Pick<OrderHistory, 'orders' | 'reviews'>,
) {
  const storeOfOrder = new Map(orders.map((order) => [order.id, order.storeId]));
  const reviewsByStore = Map.groupBy(reviews, (review) => storeOfOrder.get(review.orderId));
  return stores.map((store) => {
    const ratings = (reviewsByStore.get(store.id) ?? []).map((review) => review.storeRating);
    const sum = ratings.reduce((total, rating) => total + rating, 0);
    return {
      ...store,
      ratingCount: ratings.length,
      ratingAvg: ratings.length === 0 ? 0 : sum / ratings.length,
    };
  });
}
