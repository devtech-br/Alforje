// As 20 lojas da cidade: duas de cada tipo.
import type { StoreCategory } from '../../src/generated/prisma/enums.ts';

type Shift = readonly [opensAt: string, closesAt: string];

/** Turnos de trabalho. O da madrugada fecha no dia seguinte. */
const DAY: readonly Shift[] = [['07:00', '19:00']];
const LUNCH: readonly Shift[] = [['11:00', '15:00']];
const LUNCH_AND_DINNER: readonly Shift[] = [
  ['11:00', '15:00'],
  ['18:00', '23:00'],
];
const NIGHT: readonly Shift[] = [['18:00', '23:30']];
const LATE_NIGHT: readonly Shift[] = [['18:00', '02:00']];

const EVERY_DAY = [0, 1, 2, 3, 4, 5, 6];
const CLOSED_ON_SUNDAY = [1, 2, 3, 4, 5, 6];
const CLOSED_ON_MONDAY = [0, 2, 3, 4, 5, 6];

type StoreSeed = {
  name: string;
  slug: string;
  category: StoreCategory;
  district: string;
  radiusKm: number;
  minOrderCents: number;
  prepMinutes: number;
  shifts: readonly Shift[];
  weekdays: readonly number[];
};

function store(
  category: StoreCategory,
  [name, slug]: readonly [string, string],
  district: string,
  [radiusKm, minOrderCents, prepMinutes]: readonly [number, number, number],
  shifts: readonly Shift[],
  weekdays: readonly number[],
): StoreSeed {
  return {
    name,
    slug,
    category,
    district,
    radiusKm,
    minOrderCents,
    prepMinutes,
    shifts,
    weekdays,
  };
}

/** Em cada linha: tipo, nome e slug, bairro, [raio em km, pedido mínimo, preparo], horário. */
export const STORES: readonly StoreSeed[] = [
  store(
    'BRASILEIRA',
    ['Panela Falante', 'panela-falante'],
    'Centro',
    [5, 2500, 30],
    LUNCH,
    EVERY_DAY,
  ),
  store(
    'BRASILEIRA',
    ['Fogão da Vó Zuleica', 'fogao-da-vo-zuleica'],
    'Jardim Paçoca',
    [4, 2000, 35],
    LUNCH_AND_DINNER,
    CLOSED_ON_MONDAY,
  ),
  store(
    'CHURRASCO',
    ['Brasa Mansa', 'brasa-mansa'],
    'Vila do Caldo de Cana',
    [5, 3000, 40],
    LUNCH_AND_DINNER,
    EVERY_DAY,
  ),
  store(
    'CHURRASCO',
    ['Espetinho do Trovão', 'espetinho-do-trovao'],
    'Vila Canjica',
    [3, 2000, 25],
    LATE_NIGHT,
    CLOSED_ON_MONDAY,
  ),
  store(
    'DOCES',
    ['Doce Sossego', 'doce-sossego'],
    'Parque dos Brigadeiros',
    [5, 1500, 15],
    DAY,
    CLOSED_ON_SUNDAY,
  ),
  store(
    'DOCES',
    ['Quindim & Companhia', 'quindim-e-companhia'],
    'Alto da Pamonha',
    [4, 1500, 15],
    DAY,
    EVERY_DAY,
  ),
  store(
    'JAPONESA',
    ['Peixe na Lua', 'peixe-na-lua'],
    'Centro',
    [6, 4000, 40],
    NIGHT,
    CLOSED_ON_MONDAY,
  ),
  store(
    'JAPONESA',
    ['Arroz com Alga', 'arroz-com-alga'],
    'Beira do Mingau',
    [4, 3500, 35],
    LUNCH_AND_DINNER,
    EVERY_DAY,
  ),
  store(
    'LANCHES',
    ['Lanchonete Pão Torto', 'lanchonete-pao-torto'],
    'Jardim das Coxinhas',
    [5, 2000, 25],
    LATE_NIGHT,
    EVERY_DAY,
  ),
  store(
    'LANCHES',
    ['Chapa Quente do Bairro', 'chapa-quente-do-bairro'],
    'Porto da Rapadura',
    [2, 0, 20],
    NIGHT,
    CLOSED_ON_MONDAY,
  ),
  store(
    'MASSAS',
    ['Cantina Molho Demais', 'cantina-molho-demais'],
    'Vila Pão de Queijo',
    [5, 3000, 35],
    LUNCH_AND_DINNER,
    EVERY_DAY,
  ),
  store(
    'MASSAS',
    ['Nhoque da Sorte', 'nhoque-da-sorte'],
    'Morro da Goiabada',
    [6, 2500, 30],
    LUNCH_AND_DINNER,
    CLOSED_ON_MONDAY,
  ),
  store(
    'PADARIA',
    ['Padaria Miolo Mole', 'padaria-miolo-mole'],
    'Centro',
    [3, 1000, 10],
    DAY,
    EVERY_DAY,
  ),
  store(
    'PADARIA',
    ['Pão que Canta', 'pao-que-canta'],
    'Recanto da Tapioca',
    [3, 1000, 10],
    DAY,
    EVERY_DAY,
  ),
  store(
    'PASTEL',
    ['Pastel da Nuvem', 'pastel-da-nuvem'],
    'Vila do Caldo de Cana',
    [4, 1500, 15],
    DAY,
    CLOSED_ON_MONDAY,
  ),
  store(
    'PASTEL',
    ['Pastelaria Vento Bom', 'pastelaria-vento-bom'],
    'Parque dos Brigadeiros',
    [4, 1500, 15],
    LUNCH_AND_DINNER,
    EVERY_DAY,
  ),
  store(
    'PIZZA',
    ['Pizzaria Fatia Extra', 'pizzaria-fatia-extra'],
    'Alto da Pamonha',
    [6, 4000, 40],
    LATE_NIGHT,
    EVERY_DAY,
  ),
  store(
    'PIZZA',
    ['Forno Preguiçoso', 'forno-preguicoso'],
    'Vila Pão de Queijo',
    [5, 3500, 45],
    NIGHT,
    CLOSED_ON_MONDAY,
  ),
  store(
    'SAUDAVEL',
    ['Folha Feliz', 'folha-feliz'],
    'Jardim das Coxinhas',
    [4, 2500, 20],
    LUNCH,
    CLOSED_ON_SUNDAY,
  ),
  store(
    'SAUDAVEL',
    ['Horta na Mesa', 'horta-na-mesa'],
    'Beira do Mingau',
    [6, 2000, 20],
    DAY,
    CLOSED_ON_SUNDAY,
  ),
];
