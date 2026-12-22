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
const ORDER_COUNT = 240;
const HISTORY_DAYS = 45;

type Role = 'CUSTOMER' | 'STORE_OWNER' | 'COURIER' | 'ADMIN';

/** "now" é a hora em que o seed roda: o histórico de pedidos termina pouco antes dela. */
export function buildSeedData(now: Date) {
  const city = buildCity(now);
  const buildOrders = createOrderBuilder(city, {
    // Uma sequência só para os pedidos: assim, o resto da cidade não muda com a data.
    random: createRandom(2),
    days: HISTORY_DAYS,
    // Três horas de folga: dá tempo de todo pedido terminar antes de "agora".
    latest: new Date(now.getTime() - 3 * HOUR_MS),
    reviewsUntil: now,
  });
  const history = buildOrders(ORDER_COUNT);
  return { ...city, ...history, stores: withRatings(city.stores, history) };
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
