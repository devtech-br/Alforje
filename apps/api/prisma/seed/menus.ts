// O que cada tipo de loja vende. Preços em centavos.
import type { StoreCategory } from '../../src/generated/prisma/enums.ts';

type Item = readonly [name: string, priceCents: number, description: string];
type Menu = Readonly<Record<string, readonly Item[]>>;

export const DRINKS: readonly Item[] = [
  ['Água sem gás', 400, 'Garrafa de 500 ml.'],
  ['Água com gás', 450, 'Garrafa de 500 ml.'],
  ['Suco de laranja', 900, 'Espremido na hora, 400 ml.'],
  ['Suco de maracujá', 900, 'Feito da polpa, 400 ml.'],
  ['Limonada', 800, 'Com hortelã, 400 ml.'],
  ['Refrigerante de guaraná', 650, 'Lata de 350 ml.'],
];

/** Cada tipo tem 14 pratos. Cada loja vende 11 deles e mais 4 bebidas. */
export const MENUS: Readonly<Record<StoreCategory, Menu>> = {
  BRASILEIRA: {
    'Pratos do dia': [
      ['Feijoada completa', 3890, 'Com arroz, couve, farofa e laranja.'],
      ['Virado à paulista', 3490, 'Tutu, bisteca, ovo, couve e banana.'],
      ['Frango com quiabo', 3190, 'Com angu e arroz.'],
      ['Moqueca de peixe', 4590, 'Com pirão e arroz.'],
      ['Picadinho', 3290, 'Carne na ponta da faca, ovo e farofa.'],
    ],
    Marmitas: [
      ['Marmita de frango grelhado', 2290, 'Arroz, feijão, salada e batata.'],
      ['Marmita de bife acebolado', 2490, 'Arroz, feijão, salada e batata.'],
      ['Marmita de peixe frito', 2590, 'Arroz, feijão, salada e pirão.'],
      ['Marmita vegetariana', 2190, 'Arroz, feijão, legumes e ovo.'],
    ],
    Acompanhamentos: [
      ['Porção de arroz', 890, 'Para duas pessoas.'],
      ['Porção de feijão', 990, 'Para duas pessoas.'],
      ['Farofa da casa', 790, 'Com cebola e ovo.'],
      ['Couve refogada', 890, 'No alho.'],
      ['Banana à milanesa', 990, 'Três unidades.'],
    ],
  },
  CHURRASCO: {
    Espetos: [
      ['Espeto de carne', 1290, '120 g de alcatra.'],
      ['Espeto de frango com bacon', 1190, '120 g.'],
      ['Espeto de linguiça', 1090, 'Linguiça toscana.'],
      ['Espeto de queijo coalho', 1090, 'Com melado à parte.'],
      ['Espeto de coração', 1190, '120 g.'],
      ['Espeto de legumes', 990, 'Abobrinha, pimentão e cebola.'],
    ],
    'Na brasa': [
      ['Picanha na chapa', 7990, '400 g, serve duas pessoas.'],
      ['Costela no bafo', 6490, '500 g, assada por oito horas.'],
      ['Frango assado', 4290, 'Inteiro, com farofa.'],
      ['Meio frango assado', 2490, 'Com farofa.'],
    ],
    Acompanhamentos: [
      ['Pão de alho', 990, 'Duas unidades.'],
      ['Vinagrete', 590, 'Pote de 200 g.'],
      ['Maionese caseira', 1290, 'De batata, pote de 300 g.'],
      ['Mandioca frita', 1890, 'Porção de 400 g.'],
    ],
  },
  DOCES: {
    Bolos: [
      ['Fatia de bolo de cenoura', 1190, 'Com cobertura de chocolate.'],
      ['Fatia de bolo de fubá', 990, 'Com goiabada.'],
      ['Fatia de torta de limão', 1390, 'Com merengue.'],
      ['Bolo de pote de morango', 1490, '250 ml.'],
      ['Bolo de pote de chocolate', 1490, '250 ml.'],
    ],
    Docinhos: [
      ['Brigadeiros, caixa com 6', 1890, 'Chocolate ao leite.'],
      ['Beijinhos, caixa com 6', 1890, 'Coco e leite condensado.'],
      ['Quindim', 890, 'Unidade.'],
      ['Brownie', 1190, 'Com nozes.'],
      ['Palha italiana', 990, 'Unidade.'],
    ],
    Gelados: [
      ['Pudim de leite', 1290, 'Fatia com calda.'],
      ['Mousse de maracujá', 1090, 'Taça de 200 ml.'],
      ['Sorvete de creme', 1290, 'Duas bolas.'],
      ['Açaí na tigela', 1990, '400 ml, com banana e granola.'],
    ],
  },
  JAPONESA: {
    'Peças frias': [
      ['Sushi de salmão', 2290, 'Oito unidades.'],
      ['Sushi de atum', 2490, 'Oito unidades.'],
      ['Sashimi de salmão', 3290, 'Dez fatias.'],
      ['Uramaki de salmão', 2690, 'Oito unidades, com cream cheese.'],
      ['Hossomaki de pepino', 1590, 'Oito unidades.'],
      ['Temaki de salmão', 2790, 'Com cebolinha.'],
    ],
    'Pratos quentes': [
      ['Hot roll', 2890, 'Dez unidades empanadas.'],
      ['Yakisoba de carne', 3490, 'Macarrão com legumes e carne.'],
      ['Yakisoba de legumes', 2990, 'Macarrão com legumes.'],
      ['Guioza', 2290, 'Seis unidades, de porco.'],
      ['Lámen de frango', 3690, 'Caldo, macarrão, ovo e cebolinha.'],
    ],
    Combinados: [
      ['Combinado para um', 4990, '18 peças variadas.'],
      ['Combinado para dois', 8990, '36 peças variadas.'],
      ['Combinado vegetariano', 3990, '18 peças sem peixe.'],
    ],
  },
  LANCHES: {
    Hambúrgueres: [
      ['X-salada', 2290, 'Carne, queijo, alface e tomate.'],
      ['X-bacon', 2690, 'Carne, queijo e bacon.'],
      ['X-tudo', 3190, 'Tudo o que cabe no pão.'],
      ['Hambúrguer de frango', 2390, 'Frango empanado e maionese.'],
      ['Hambúrguer de grão-de-bico', 2490, 'Sem carne.'],
      ['Hambúrguer duplo', 3390, 'Duas carnes e queijo em dobro.'],
    ],
    'Outros lanches': [
      ['Misto-quente', 1290, 'Presunto e queijo na chapa.'],
      ['Cachorro-quente', 1590, 'Com purê e batata palha.'],
      ['Beirute de rosbife', 3290, 'No pão sírio.'],
      ['Bauru', 1990, 'Rosbife, queijo, tomate e picles.'],
    ],
    Porções: [
      ['Batata frita', 1890, 'Porção de 400 g.'],
      ['Batata com queijo e bacon', 2590, 'Porção de 400 g.'],
      ['Anéis de cebola', 1990, 'Porção de 300 g.'],
      ['Frango a passarinho', 2990, 'Porção de 500 g, com alho.'],
    ],
  },
  MASSAS: {
    Massas: [
      ['Espaguete à bolonhesa', 3290, 'Molho de carne.'],
      ['Espaguete alho e óleo', 2690, 'Com queijo ralado.'],
      ['Penne ao molho branco', 3190, 'Com presunto.'],
      ['Nhoque ao sugo', 2990, 'Feito com batata.'],
      ['Talharim ao pesto', 3390, 'Manjericão e castanha.'],
      ['Ravióli de queijo', 3490, 'Ao molho de tomate.'],
    ],
    'Do forno': [
      ['Lasanha à bolonhesa', 3790, 'Porção de 500 g.'],
      ['Lasanha de berinjela', 3590, 'Sem massa, porção de 500 g.'],
      ['Canelone de ricota', 3490, 'Com espinafre.'],
      ['Escondidinho de carne', 3390, 'Purê de mandioca e carne-seca.'],
    ],
    Acompanhamentos: [
      ['Pão italiano', 990, 'Fatiado, com azeite.'],
      ['Salada verde', 1490, 'Folhas, tomate e pepino.'],
      ['Queijo ralado extra', 490, 'Pote de 50 g.'],
      ['Almôndegas', 1690, 'Quatro unidades ao sugo.'],
    ],
  },
  PADARIA: {
    Pães: [
      ['Pão francês, 6 unidades', 690, 'Assado de hora em hora.'],
      ['Pão de queijo, 6 unidades', 1290, 'Quentinho.'],
      ['Pão na chapa', 690, 'Com manteiga.'],
      ['Broa de milho', 890, 'Unidade.'],
      ['Pão integral', 1490, 'Forma de 400 g.'],
    ],
    Salgados: [
      ['Coxinha', 790, 'De frango.'],
      ['Esfiha de carne', 790, 'Aberta.'],
      ['Empada de palmito', 890, 'Unidade.'],
      ['Enroladinho de salsicha', 690, 'Unidade.'],
      ['Torta de frango', 1390, 'Fatia.'],
    ],
    Café: [
      ['Café coado', 500, '200 ml.'],
      ['Café com leite', 690, '300 ml.'],
      ['Chocolate quente', 990, '300 ml.'],
      ['Sonho de creme', 890, 'Unidade.'],
    ],
  },
  PASTEL: {
    'Pastéis salgados': [
      ['Pastel de carne', 1090, 'Com azeitona.'],
      ['Pastel de queijo', 1090, 'Muçarela.'],
      ['Pastel de pizza', 1190, 'Queijo, presunto e tomate.'],
      ['Pastel de palmito', 1290, 'Com queijo.'],
      ['Pastel de frango com catupiri', 1290, 'Com milho.'],
      ['Pastel de camarão', 1690, 'Com requeijão.'],
      ['Pastelão especial', 1990, 'Carne, queijo, ovo e milho.'],
      ['Pastel de vento', 590, 'Só a massa, crocante.'],
    ],
    'Pastéis doces': [
      ['Pastel de banana com canela', 1090, 'Polvilhado com açúcar.'],
      ['Pastel de chocolate', 1190, 'Com granulado.'],
      ['Pastel de goiabada com queijo', 1190, 'O Romeu e Julieta.'],
    ],
    'Da feira': [
      ['Caldo de cana', 890, 'Com limão, 400 ml.'],
      ['Milho cozido', 890, 'Com manteiga.'],
      ['Pamonha doce', 1090, 'Unidade.'],
    ],
  },
  PIZZA: {
    'Pizzas salgadas': [
      ['Pizza de muçarela', 4490, 'Oito fatias.'],
      ['Pizza de calabresa', 4690, 'Com cebola, oito fatias.'],
      ['Pizza portuguesa', 5290, 'Presunto, ovo, cebola e azeitona.'],
      ['Pizza marguerita', 4890, 'Tomate e manjericão.'],
      ['Pizza de quatro queijos', 5490, 'Oito fatias.'],
      ['Pizza de frango com catupiri', 5290, 'Oito fatias.'],
      ['Pizza vegetariana', 4990, 'Abobrinha, berinjela e pimentão.'],
      ['Pizza de atum', 5190, 'Com cebola.'],
    ],
    'Pizzas doces': [
      ['Pizza de chocolate', 4290, 'Com morango.'],
      ['Pizza de banana com canela', 3990, 'Com açúcar e canela.'],
      ['Pizza Romeu e Julieta', 4290, 'Goiabada com queijo.'],
    ],
    Extras: [
      ['Borda recheada', 890, 'De requeijão.'],
      ['Pão de calabresa', 1690, 'Serve duas pessoas.'],
      ['Calzone de queijo', 2890, 'Individual.'],
    ],
  },
  SAUDAVEL: {
    Saladas: [
      ['Salada com frango', 2890, 'Folhas, tomate e croutons.'],
      ['Salada de atum', 2990, 'Com feijão-branco.'],
      ['Salada de grão-de-bico', 2590, 'Com pepino e hortelã.'],
      ['Salada de quinoa', 2790, 'Com legumes assados.'],
      ['Salada de frutas', 1490, 'Pote de 400 ml.'],
    ],
    'Pratos leves': [
      ['Omelete de legumes', 2190, 'Com salada.'],
      ['Frango grelhado com legumes', 3190, 'Com arroz integral.'],
      ['Peixe assado com purê', 3690, 'Purê de abóbora.'],
      ['Sopa de abóbora', 1990, 'Com gengibre, 500 ml.'],
      ['Panqueca integral', 2490, 'De espinafre com ricota.'],
    ],
    Lanches: [
      ['Sanduíche natural', 1690, 'Frango, cenoura e alface.'],
      ['Tapioca de queijo', 1490, 'Com orégano.'],
      ['Crepioca de frango', 1790, 'Com requeijão leve.'],
      ['Iogurte com granola', 1390, 'Pote de 300 ml.'],
    ],
  },
};
