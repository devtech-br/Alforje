// O que o cliente vê das lojas. Só as ativas aparecem: para quem está de fora, uma loja
// pendente ou bloqueada é igual a uma que não existe.
import {
  deliveryFeeCents,
  distanceTenthsKm,
  etaMinutes,
  isWithinRadius,
  type Point,
} from '../city/delivery-estimate.ts';
import type { PrismaClient } from '../db/prisma.ts';
import { AppError } from '../errors/app-error.ts';
import type { Prisma } from '../generated/prisma/client.ts';
import { imageUrl } from '../images/image-url.ts';
import { isOpenAt } from './opening-hours.ts';
import type { StoreListInput } from './store.schemas.ts';

/** Os turnos em ordem, do domingo ao sábado. */
export const openingHours = {
  select: { weekday: true, opensAt: true, closesAt: true },
  orderBy: [{ weekday: 'asc' }, { opensAt: 'asc' }],
} satisfies Prisma.Store$openingHoursArgs;

/** O que aparece na página da loja, para o cliente e para o dono. */
export const storeFields = {
  id: true,
  name: true,
  slug: true,
  category: true,
  logoPath: true,
  district: { select: { id: true, name: true } },
  street: true,
  number: true,
  deliveryRadiusKm: true,
  minOrderCents: true,
  avgPrepMinutes: true,
  ratingAvg: true,
  ratingCount: true,
  openingHours,
} satisfies Prisma.StoreSelect;

type ListOptions = Omit<StoreListInput, 'addressId'> & {
  /** A posição do endereço escolhido, ou null se a pessoa ainda não escolheu. */
  destination: Point | null;
};

/**
 * Uma página da lista de lojas. O banco filtra pela categoria e pela busca. O resto é feito
 * aqui, porque "está aberta?" e "entrega neste endereço?" são regras que já existem em
 * TypeScript, e escrever as duas de novo em SQL seria ter duas versões da mesma regra.
 * O preço é ler todas as lojas que passaram no filtro. Numa cidade pequena, são poucas.
 */
export async function listStores(prisma: PrismaClient, options: ListOptions) {
  const { category, search, page, pageSize, destination } = options;
  const rows = await prisma.store.findMany({
    where: {
      status: 'ATIVA',
      ...(category && { category }),
      ...(search && { id: { in: await searchStoreIds(prisma, search) } }),
    },
    select: { ...storeFields, x: true, y: true },
  });

  const now = new Date();
  const found = rows
    .map((row) => ({
      row,
      isOpen: isOpenAt(row.openingHours, now),
      tenthsKm: destination && distanceTenthsKm(row, destination),
    }))
    .filter(
      ({ row, tenthsKm }) => tenthsKm === null || isWithinRadius(tenthsKm, row.deliveryRadiusKm),
    )
    // Abertas primeiro, depois a melhor nota, depois o nome. O id desempata duas lojas
    // iguais, para nenhuma se repetir nem sumir entre uma página e outra.
    .sort(
      (a, b) =>
        Number(b.isOpen) - Number(a.isOpen) ||
        b.row.ratingAvg - a.row.ratingAvg ||
        a.row.name.localeCompare(b.row.name, 'pt-BR') ||
        a.row.id.localeCompare(b.row.id),
    );

  const start = (page - 1) * pageSize;
  return {
    stores: found.slice(start, start + pageSize).map(({ row, isOpen, tenthsKm }) => ({
      id: row.id,
      name: row.name,
      slug: row.slug,
      category: row.category,
      logoUrl: imageUrl(row.logoPath),
      district: row.district,
      minOrderCents: row.minOrderCents,
      ratingAvg: row.ratingAvg,
      ratingCount: row.ratingCount,
      isOpen,
      delivery:
        tenthsKm === null
          ? null
          : {
              feeCents: deliveryFeeCents(tenthsKm),
              etaMinutes: etaMinutes(row.avgPrepMinutes, tenthsKm),
            },
    })),
    pagination: {
      page,
      pageSize,
      total: found.length,
      totalPages: Math.ceil(found.length / pageSize),
    },
  };
}

/**
 * As lojas com o texto no nome ou no nome de um prato disponível. O unaccent tira os
 * acentos e o lower deixa em minúsculas, dos dois lados: "acai" acha "Açaí".
 * O strpos diz em que posição um texto aparece dentro do outro, e 0 quer dizer que não
 * aparece. O LIKE também serviria, mas nele "%" e "_" são coringas, e aqui são texto comum.
 * Os valores entre ${} vão separados do SQL, então não há risco de SQL injection.
 */
async function searchStoreIds(prisma: PrismaClient, search: string): Promise<string[]> {
  const rows = await prisma.$queryRaw<{ id: string }[]>`
    SELECT s.id
    FROM stores s
    WHERE strpos(lower(unaccent(s.name)), lower(unaccent(${search}))) > 0
       OR EXISTS (
         SELECT 1
         FROM menu_categories c
         JOIN menu_items i ON i.menu_category_id = c.id
         WHERE c.store_id = s.id
           AND i.is_available
           AND strpos(lower(unaccent(i.name)), lower(unaccent(${search}))) > 0
       )`;
  return rows.map(({ id }) => id);
}

export async function getStore(prisma: PrismaClient, slug: string) {
  return toStorePage(await findActiveStore(prisma, slug, storeFields));
}

/** Procura uma loja ativa pelo slug. O select diz quais campos trazer. */
export async function findActiveStore<Select extends Prisma.StoreSelect>(
  prisma: PrismaClient,
  slug: string,
  select: Select,
) {
  // O banco recusa, com erro, um texto com o caractere zero. Um slug nunca tem isso.
  const isSlug = /^[a-z0-9-]+$/.test(slug);
  const store = isSlug
    ? await prisma.store.findFirst({ where: { slug, status: 'ATIVA' }, select })
    : null;
  if (!store) throw new AppError(404, 'NOT_FOUND', 'Loja não encontrada.');
  return store;
}

type StoreRow = { logoPath: string | null; openingHours: Parameters<typeof isOpenAt>[0] };

/** Do banco para a resposta: põe o endereço do logo e se a loja está aberta neste momento. */
export function toStorePage<Row extends StoreRow>({ logoPath, ...store }: Row) {
  return {
    ...store,
    logoUrl: imageUrl(logoPath),
    isOpen: isOpenAt(store.openingHours, new Date()),
  };
}
