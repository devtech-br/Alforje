// Inventa pedidos que já terminaram, seguindo as mesmas regras do app: loja aberta,
// endereço dentro do raio, pedido mínimo e cada entregador com uma entrega por vez.
import {
  deliveryFeeCents,
  distanceTenthsKm,
  etaMinutes,
  isWithinRadius,
} from '../../src/city/delivery-estimate.ts';
import type { OrderStatus, PaymentStatus } from '../../src/generated/prisma/enums.ts';
import type { City } from './build.ts';
import { REFUSAL_REASONS, REVIEW_COMMENTS } from './names.ts';
import type { Random } from './random.ts';

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;
// Brasília está sempre 3 horas atrás do UTC (o Brasil não tem mais horário de verão).
const BRASILIA_OFFSET_MS = 3 * HOUR_MS;
const CODE_LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // sem I, O, 0 e 1, que confundem
const MAX_ATTEMPTS = 2_000;
const SLOT_MS = 15 * MINUTE_MS;

type Options = {
  random: Random;
  /** Os pedidos são feitos no dia do "latest" ou em até tantos dias antes dele... */
  days: number;
  /** ...e nunca depois desta hora. */
  latest: Date;
  /** Nenhuma avaliação é feita depois desta hora. Sem ela, os pedidos não são avaliados. */
  reviewsUntil?: Date;
  /** Códigos que já existem e não podem se repetir. */
  usedCodes: Set<string>;
};

/**
 * Prepara a criação de pedidos e devolve uma função que cria até quantos você pedir. Dá para
 * chamá-la várias vezes: ela lembra a agenda dos entregadores.
 */
export function createOrderBuilder(city: City, options: Options) {
  const { random, usedCodes } = options;
  const tools = { random, schedule: createCourierSchedule(city, random), options };

  function buildOne() {
    const id = random.uuid();
    // Se o sorteio der um pedido impossível (loja fechada, longe demais), tenta outro. Desiste
    // depois de muitas tentativas: à meia-noite, por exemplo, não há pedido possível para hoje.
    for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
      const draft = tryToBuildOrder(id, city, tools);
      if (!draft) continue;
      return { ...draft, order: { ...draft.order, code: newCode(random, usedCodes) } };
    }
    return null;
  }

  return function buildOrders(count: number) {
    const drafts = Array.from({ length: count }, buildOne).filter((draft) => draft !== null);
    return {
      orders: drafts.map((draft) => draft.order),
      orderItems: drafts.flatMap((draft) => draft.items),
      statusEvents: drafts.flatMap((draft) => draft.events),
      payments: drafts.flatMap((draft) => draft.payments),
      deliveries: drafts.flatMap((draft) => draft.deliveries),
      reviews: drafts.flatMap((draft) => draft.reviews),
    };
  };
}

export type OrderHistory = ReturnType<ReturnType<typeof createOrderBuilder>>;

type Tools = {
  random: Random;
  schedule: ReturnType<typeof createCourierSchedule>;
  options: Options;
};

function tryToBuildOrder(id: string, city: City, { random, schedule, options }: Tools) {
  const address = random.pick(city.addresses);
  const store = random.pick(city.stores);
  const distance = distanceTenthsKm(store, address);
  if (!isWithinRadius(distance, store.deliveryRadiusKm)) return null;

  const createdAt = pickOpenMoment(store.id, city, random, options);
  if (!createdAt) return null;

  const items = pickItems(id, store.id, city, random);
  const subtotalCents = items.reduce((sum, item) => sum + item.unitPriceCents * item.quantity, 0);
  if (subtotalCents < store.minOrderCents) return null;

  const story = tellStory(id, address.userId, store, createdAt, distance, random);
  const courierId = story.trip && schedule.findFree(story.trip.start, story.trip.end);
  if (story.trip && !courierId) return null;

  const deliveryFee = deliveryFeeCents(distance);
  const district = city.districts.find((one) => one.id === address.districtId)!;
  const { street, number, complement, x, y } = address;
  return {
    order: {
      id,
      customerId: address.userId,
      storeId: store.id,
      addressSnapshot: { district: district.name, street, number, complement, x, y },
      status: story.events.at(-1)!.to,
      subtotalCents,
      deliveryFeeCents: deliveryFee,
      totalCents: subtotalCents + deliveryFee,
      etaMinutes: etaMinutes(store.avgPrepMinutes, distance),
      cancelReason: story.cancelReason,
      createdAt,
    },
    items,
    // Quem sai para entregar e quem marca "entreguei" é o entregador sorteado.
    events: story.events.map((event) =>
      event.to === 'A_CAMINHO' || event.to === 'ENTREGUE'
        ? { ...event, actorId: courierId }
        : event,
    ),
    payments: story.payments,
    deliveries: courierId
      ? [{ id: random.uuid(), orderId: id, courierId, status: 'ENTREGUE' as const, progress: 100 }]
      : [],
    reviews: story.trip ? maybeReview(id, story.trip.end, random, options.reviewsUntil) : [],
  };
}

/** Sorteia um minuto em que a loja estava aberta, ou nada, se ela não abriu naquele dia. */
function pickOpenMoment(
  storeId: string,
  city: City,
  random: Random,
  { days, latest }: Options,
): Date | null {
  // Descontadas as 3 horas, as funções "UTC" do JavaScript respondem no horário de Brasília.
  const day = new Date(latest.getTime() - BRASILIA_OFFSET_MS - random.int(0, days) * DAY_MS);
  day.setUTCHours(0, 0, 0, 0);

  const shifts = city.openingHours.filter(
    (hour) => hour.storeId === storeId && hour.weekday === day.getUTCDay(),
  );
  if (shifts.length === 0) return null;

  const shift = random.pick(shifts);
  const opens = toMinutes(shift.opensAt);
  const closes = toMinutes(shift.closesAt) + (shift.closesAt < shift.opensAt ? 24 * 60 : 0);
  const minute = random.int(opens, closes - 1);
  const moment = new Date(day.getTime() + BRASILIA_OFFSET_MS + minute * MINUTE_MS);
  return moment <= latest ? moment : null;
}

function toMinutes(time: string): number {
  const [hours = 0, minutes = 0] = time.split(':').map(Number);
  return hours * 60 + minutes;
}

function pickItems(orderId: string, storeId: string, city: City, random: Random) {
  const categories = new Set(
    city.menuCategories.filter((one) => one.storeId === storeId).map(({ id }) => id),
  );
  const menu = city.menuItems.filter((item) => categories.has(item.menuCategoryId));
  return random.sample(menu, random.int(1, 4)).map((item) => ({
    id: random.uuid(),
    orderId,
    nameSnapshot: item.name,
    unitPriceCents: item.priceCents,
    quantity: random.int(1, 3),
  }));
}

/** Conta o que aconteceu com o pedido, do clique até a entrega ou o cancelamento. */
function tellStory(
  orderId: string,
  customerId: string,
  store: City['stores'][number],
  createdAt: Date,
  distanceTenths: number,
  random: Random,
) {
  let now = createdAt;
  let status: OrderStatus | null = null;
  const events: {
    id: string;
    orderId: string;
    from: OrderStatus | null;
    to: OrderStatus;
    actorId: string | null;
    at: Date;
  }[] = [];
  const payments: ReturnType<typeof payment>[] = [];

  const wait = (minutes: number) => (now = new Date(now.getTime() + minutes * MINUTE_MS));
  const moveTo = (to: OrderStatus, actorId: string | null) => {
    events.push({ id: random.uuid(), orderId, from: status, to, actorId, at: now });
    status = to;
  };
  const payment = (scenario: 'APROVAR' | 'RECUSAR', result: PaymentStatus) => ({
    id: random.uuid(),
    orderId,
    scenario,
    status: result,
    idempotencyKey: random.uuid(),
    createdAt: now,
    settledAt: now,
  });
  const cancelled = (cancelReason: string) => ({ events, payments, cancelReason, trip: null });

  moveTo('CRIADO', customerId);

  // De cada 100 pedidos: 5 ficam sem pagar, 4 a loja recusa, 4 o cliente cancela.
  const luck = random.int(1, 100);
  if (luck <= 5) {
    wait(15);
    moveTo('CANCELADO', null);
    return cancelled('pagamento não concluído');
  }

  if (random.chance(8)) {
    wait(1);
    payments.push(payment('RECUSAR', 'RECUSADO')); // a primeira tentativa não passou
  }
  wait(1);
  const refused = luck <= 9;
  const gaveUp = !refused && luck <= 13;
  payments.push(payment('APROVAR', refused || gaveUp ? 'ESTORNADO' : 'APROVADO'));
  moveTo('PAGO', null);

  wait(random.int(1, 5));
  if (refused) {
    moveTo('CANCELADO', store.ownerId);
    return cancelled(random.pick(REFUSAL_REASONS));
  }
  if (gaveUp) {
    moveTo('CANCELADO', customerId);
    return cancelled('cancelado pelo cliente');
  }

  moveTo('ACEITO', store.ownerId);
  wait(random.int(1, 3));
  moveTo('EM_PREPARO', store.ownerId);
  wait(store.avgPrepMinutes + random.int(-5, 10));
  moveTo('PRONTO', store.ownerId);
  const start = now;
  wait(random.int(2, 8));
  moveTo('A_CAMINHO', null);
  wait(Math.ceil((distanceTenths * 3) / 10) + random.int(1, 5));
  moveTo('ENTREGUE', null);
  return { events, payments, cancelReason: null, trip: { start, end: now } };
}

function maybeReview(orderId: string, deliveredAt: Date, random: Random, until?: Date) {
  if (!until || !random.chance(60)) return [];
  const storeRating = random.pick([1, 2, 3, 4, 4, 4, 5, 5, 5, 5]);
  const comments = storeRating >= 4 ? REVIEW_COMMENTS.good : REVIEW_COMMENTS.bad;
  // Em até dois dias depois da entrega, mas nunca no futuro.
  const at = deliveredAt.getTime() + random.int(5, 2 * 24 * 60) * MINUTE_MS;
  return [
    {
      id: random.uuid(),
      orderId,
      storeRating,
      deliveryRating: random.pick([2, 3, 4, 4, 5, 5, 5, 5]),
      comment: random.chance(50) ? random.pick(comments) : null,
      createdAt: new Date(Math.min(at, until.getTime())),
    },
  ];
}

/**
 * A agenda dos entregadores, dividida em blocos de 15 minutos. Quem está num bloco com uma
 * entrega não pega outra nele.
 */
function createCourierSchedule(city: City, random: Random) {
  const courierIds = city.courierStatuses.map(({ courierId }) => courierId);
  const busy = new Set<string>();

  function findFree(start: Date, end: Date): string | null {
    const slots: number[] = [];
    for (let slot = Math.floor(start.getTime() / SLOT_MS); slot * SLOT_MS < end.getTime(); slot++) {
      slots.push(slot);
    }
    const free = random
      .sample(courierIds, courierIds.length)
      .find((id) => slots.every((slot) => !busy.has(`${id}/${slot}`)));
    if (!free) return null;
    for (const slot of slots) busy.add(`${free}/${slot}`);
    return free;
  }

  return { findFree };
}

function newCode(random: Random, used: Set<string>): string {
  for (;;) {
    const code = Array.from({ length: 6 }, () => random.pick([...CODE_LETTERS])).join('');
    if (used.has(code)) continue;
    used.add(code);
    return code;
  }
}
