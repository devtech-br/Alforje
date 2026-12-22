// Nomes inventados para a cidade fictícia de Ribeirão dos Pastéis.

/** x e y são quilômetros num mapa inventado de 12 x 12 km. */
export const DISTRICTS = [
  { name: 'Centro', x: 6, y: 6 },
  { name: 'Jardim das Coxinhas', x: 3.5, y: 7.5 },
  { name: 'Vila do Caldo de Cana', x: 8.5, y: 7 },
  { name: 'Alto da Pamonha', x: 6.5, y: 10 },
  { name: 'Parque dos Brigadeiros', x: 4, y: 4 },
  { name: 'Vila Pão de Queijo', x: 8, y: 4 },
  { name: 'Morro da Goiabada', x: 1.5, y: 10.5 },
  { name: 'Recanto da Tapioca', x: 10.5, y: 10 },
  { name: 'Jardim Paçoca', x: 1.5, y: 5.5 },
  { name: 'Beira do Mingau', x: 10.5, y: 5 },
  { name: 'Vila Canjica', x: 2, y: 1.5 },
  { name: 'Porto da Rapadura', x: 9.5, y: 1.5 },
] as const;

export const STREETS = [
  'Rua do Orégano',
  'Rua da Canela',
  'Rua do Manjericão',
  'Avenida da Farofa',
  'Rua do Açafrão',
  'Travessa do Cominho',
  'Rua da Pimenta-Rosa',
  'Alameda do Alecrim',
  'Rua do Coentro',
  'Avenida do Tacho de Cobre',
  'Rua da Colher de Pau',
  'Rua do Fermento',
] as const;

export const COMPLEMENTS = ['Casa dos fundos', 'Apto 12', 'Apto 34', 'Bloco B', 'Sobrado'] as const;

export const FIRST_NAMES = [
  'Alice',
  'Bento',
  'Clara',
  'Davi',
  'Elisa',
  'Fábio',
  'Gabriela',
  'Heitor',
  'Iara',
  'João',
  'Karina',
  'Leandro',
  'Marina',
  'Nélson',
  'Olívia',
  'Paulo',
  'Quitéria',
  'Rafael',
  'Sônia',
  'Tiago',
] as const;

/** Sobrenomes que ninguém tem: assim, nenhuma pessoa daqui parece uma pessoa de verdade. */
export const LAST_NAMES = [
  'da Broa',
  'do Fubá',
  'Cocada',
  'da Farofa',
  'Beiju',
  'do Quindim',
  'Paçoquinha',
  'da Pitanga',
  'Curau',
  'do Pequi',
  'da Moqueca',
  'Tutu',
] as const;

export const REVIEW_COMMENTS = {
  good: [
    'Chegou quentinho e antes do previsto.',
    'Muito bom, vou pedir de novo.',
    'Bem embalado e saboroso.',
    'Porção generosa, valeu o preço.',
  ],
  bad: [
    'Demorou mais do que o combinado.',
    'Chegou frio.',
    'Faltou um item no pedido.',
    'Esperava mais pelo preço.',
  ],
} as const;

export const REFUSAL_REASONS = [
  'acabou um ingrediente do pedido',
  'cozinha cheia, sem previsão de preparo',
] as const;
