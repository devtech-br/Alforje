// O carrinho. As regras:
//   - cada cliente tem um só, sempre com itens de uma única loja;
//   - o preço é sempre o do cardápio de agora: ele só congela quando vira pedido;
//   - o item que ficou indisponível sai sozinho, e a resposta conta quais saíram.
import { lockUser } from '../access/lock-user.ts';
import { findOwnAddress } from '../addresses/address.service.ts';
import {
  deliveryFeeCents,
  distanceTenthsKm,
  etaMinutes,
  isWithinRadius,
  type Point,
} from '../city/delivery-estimate.ts';
import type { PrismaClient } from '../db/prisma.ts';
import { AppError } from '../errors/app-error.ts';
import { Prisma } from '../generated/prisma/client.ts';
import { imageUrl } from '../images/image-url.ts';
import { isOpenAt } from '../stores/opening-hours.ts';
import { openingHours } from '../stores/store.service.ts';
import { isId } from '../validation/id.ts';
import type { CartItemInput } from './cart.schemas.ts';

const MISSING_REFERENCE = 'P2003'; // código do Prisma para "aponta para algo que não existe"

/** Ninguém pede tanto prato diferente. O limite impede um total que não cabe no banco. */
const MAX_DIFFERENT_ITEMS = 50;

const cartFields = {
  id: true,
  store: {
    select: {
      id: true,
      name: true,
      slug: true,
      status: true,
      x: true,
      y: true,
      deliveryRadiusKm: true,
      minOrderCents: true,
      avgPrepMinutes: true,
      openingHours,
    },
  },
  items: {
    select: {
      id: true,
      quantity: true,
      note: true,
      menuItem: {
        select: { id: true, name: true, priceCents: true, photoPath: true, isAvailable: true },
      },
    },
  },
} satisfies Prisma.CartSelect;

type CartRow = Prisma.CartGetPayload<{ select: typeof cartFields }>;
type CartItemRow = CartRow['items'][number];

/**
 * O carrinho como está no banco, com os itens separados entre os que dá para pedir ou não.
 * Quando o lojista apaga um item, o banco o tira dos carrinhos. Se era o único, sobra um
 * carrinho sem nada, que vale o mesmo que não ter carrinho.
 */
export async function loadCart(tx: Prisma.TransactionClient, customerId: string) {
  const cart = await tx.cart.findUnique({ where: { customerId }, select: cartFields });
  if (!cart || cart.items.length === 0) return null;
  // Se a loja saiu do ar, nada do que ela vende está disponível.
  const canOrder = ({ menuItem }: CartItemRow) =>
    cart.store.status === 'ATIVA' && menuItem.isAvailable;
  const byName = (a: CartItemRow, b: CartItemRow) =>
    a.menuItem.name.localeCompare(b.menuItem.name, 'pt-BR') || a.id.localeCompare(b.id);
  const items = cart.items.sort(byName);
  return {
    id: cart.id,
    store: cart.store,
    items: items.filter(canOrder),
    unavailable: items.filter((item) => !canOrder(item)),
  };
}

export function cartSubtotalCents(items: CartItemRow[]): number {
  return items.reduce((sum, { menuItem, quantity }) => sum + menuItem.priceCents * quantity, 0);
}

/** A entrega da loja até um endereço. Fora do raio, não há taxa nem tempo. */
export function estimateDelivery(store: CartRow['store'], address: Point) {
  const tenthsKm = distanceTenthsKm(store, address);
  const isInsideRadius = isWithinRadius(tenthsKm, store.deliveryRadiusKm);
  return isInsideRadius
    ? {
        isInsideRadius,
        feeCents: deliveryFeeCents(tenthsKm),
        etaMinutes: etaMinutes(store.avgPrepMinutes, tenthsKm),
      }
    : { isInsideRadius, feeCents: null, etaMinutes: null };
}

export function getCart(prisma: PrismaClient, customerId: string, addressId?: string) {
  return prisma.$transaction(async (tx) => {
    await lockUser(tx, customerId);
    const address = addressId
      ? await findOwnAddress(tx, customerId, addressId)
      : await tx.address.findFirst({ where: { userId: customerId, isDefault: true } });
    return readCart(tx, customerId, address);
  });
}

/** Põe o item no carrinho ou, se ele já está lá, troca a quantidade e a observação. */
export async function putCartItem(
  prisma: PrismaClient,
  customerId: string,
  menuItemId: string,
  input: CartItemInput,
) {
  try {
    return await changeCart(prisma, customerId, async (tx) => {
      const menuItem = await findMenuItem(tx, menuItemId);
      const storeId = menuItem.menuCategory.storeId;
      const cart = await tx.cart.findUnique({ where: { customerId }, include: { items: true } });

      if (cart && cart.storeId !== storeId) {
        throw new AppError(
          409,
          'CART_FROM_ANOTHER_STORE',
          'O seu carrinho tem itens de outra loja. Esvazie o carrinho para pedir nesta.',
        );
      }
      const isNew = !cart?.items.some((item) => item.menuItemId === menuItem.id);
      if (isNew && cart && cart.items.length >= MAX_DIFFERENT_ITEMS) {
        throw new AppError(
          409,
          'CART_FULL',
          `O carrinho aceita até ${MAX_DIFFERENT_ITEMS} itens diferentes.`,
        );
      }

      const { id: cartId } = cart ?? (await tx.cart.create({ data: { customerId, storeId } }));
      await tx.cartItem.upsert({
        where: { cartId_menuItemId: { cartId, menuItemId: menuItem.id } },
        create: { cartId, menuItemId: menuItem.id, ...input },
        update: input,
      });
    });
  } catch (erro) {
    // O lojista apagou o item entre a nossa leitura e a gravação. Quem percebe é o banco.
    const isGone =
      erro instanceof Prisma.PrismaClientKnownRequestError && erro.code === MISSING_REFERENCE;
    throw isGone ? itemNotFound() : erro;
  }
}

/** Tirar o que já não está no carrinho não é erro: o resultado é o que a pessoa queria. */
export function removeCartItem(prisma: PrismaClient, customerId: string, menuItemId: string) {
  return changeCart(prisma, customerId, async (tx) => {
    if (!isId(menuItemId)) return;
    await tx.cartItem.deleteMany({ where: { menuItemId, cart: { customerId } } });
    await deleteEmptyCart(tx, customerId);
  });
}

export async function clearCart(prisma: PrismaClient, customerId: string): Promise<void> {
  await prisma.$transaction(async (tx) => {
    await lockUser(tx, customerId);
    await tx.cart.deleteMany({ where: { customerId } });
  });
}

/** Uma mudança por vez para cada cliente. Devolve o carrinho como ficou. */
function changeCart(
  prisma: PrismaClient,
  customerId: string,
  change: (tx: Prisma.TransactionClient) => Promise<void>,
) {
  return prisma.$transaction(async (tx) => {
    await lockUser(tx, customerId);
    // Antes da mudança: um carrinho só com itens indisponíveis não pode prender a pessoa
    // numa loja em que ela não consegue mais pedir.
    const removed = await removeUnavailable(tx, customerId);
    await change(tx);
    const address = await tx.address.findFirst({ where: { userId: customerId, isDefault: true } });
    const cart = await readCart(tx, customerId, address);
    return { ...cart, removedItems: [...removed, ...cart.removedItems] };
  });
}

/** Tira o que não dá mais para pedir e monta a resposta. */
async function readCart(
  tx: Prisma.TransactionClient,
  customerId: string,
  address: (Point & { id: string }) | null,
) {
  const removedItems = await removeUnavailable(tx, customerId);
  const cart = await loadCart(tx, customerId);
  if (!cart) {
    return {
      store: null,
      items: [],
      removedItems,
      subtotalCents: 0,
      delivery: null,
      totalCents: 0,
    };
  }

  const { id, name, slug, minOrderCents } = cart.store;
  const subtotalCents = cartSubtotalCents(cart.items);
  const delivery = address && {
    addressId: address.id,
    ...estimateDelivery(cart.store, address),
  };
  return {
    store: {
      id,
      name,
      slug,
      minOrderCents,
      isOpen: isOpenAt(cart.store.openingHours, new Date()),
    },
    items: cart.items.map(({ menuItem, quantity, note }) => ({
      menuItemId: menuItem.id,
      name: menuItem.name,
      photoUrl: imageUrl(menuItem.photoPath),
      unitPriceCents: menuItem.priceCents,
      quantity,
      note,
      totalCents: menuItem.priceCents * quantity,
    })),
    removedItems,
    subtotalCents,
    delivery,
    // Sem a taxa, não há total: mostrar só o subtotal como se fosse o total enganaria.
    totalCents: delivery?.isInsideRadius ? subtotalCents + delivery.feeCents : null,
  };
}

async function removeUnavailable(tx: Prisma.TransactionClient, customerId: string) {
  const unavailable = (await loadCart(tx, customerId))?.unavailable ?? [];
  await tx.cartItem.deleteMany({ where: { id: { in: unavailable.map(({ id }) => id) } } });
  await deleteEmptyCart(tx, customerId);
  return unavailable.map(({ menuItem }) => ({ menuItemId: menuItem.id, name: menuItem.name }));
}

/** Um carrinho vazio não é de loja nenhuma. */
async function deleteEmptyCart(tx: Prisma.TransactionClient, customerId: string): Promise<void> {
  await tx.cart.deleteMany({ where: { customerId, items: { none: {} } } });
}

async function findMenuItem(tx: Prisma.TransactionClient, id: string) {
  const item = isId(id)
    ? await tx.menuItem.findFirst({
        where: { id, menuCategory: { store: { status: 'ATIVA' } } },
        include: { menuCategory: true },
      })
    : null;
  if (!item) throw itemNotFound();
  if (!item.isAvailable) {
    throw new AppError(409, 'MENU_ITEM_UNAVAILABLE', 'Este item está indisponível no momento.');
  }
  return item;
}

const itemNotFound = () => new AppError(404, 'NOT_FOUND', 'Item não encontrado.');
