// Confere a licença de todas as bibliotecas instaladas, inclusive as que vêm junto com outras.
// Uma biblioteca com licença restritiva poderia impedir você de usar o Alforje como quiser.
// Uso: npm run licenses
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

/** Deixam usar, mudar e vender, com poucas condições (como manter o aviso de autoria). */
const ALLOWED = [
  'MIT',
  'MIT-0',
  'ISC',
  'Apache-2.0',
  'BSD-2-Clause',
  'BSD-3-Clause',
  'BlueOak-1.0.0',
  'CC0-1.0',
  'Unlicense',
  'Zlib',
];

/** Licenças com mais condições: cada uma só vale para o pacote que alguém já conferiu. */
const EXCEPTIONS = [
  // O leitor de imagens do sharp. Vai junto com a API, sem nenhuma mudança nossa.
  { name: /^@img\/sharp-libvips-/, license: 'LGPL-3.0-or-later' },
  // Daqui para baixo, só ferramentas de desenvolvimento: não fazem parte do app.
  { name: /^lightningcss(-|$)/, license: 'MPL-2.0' }, // vem com o Vite
  { name: /^elkjs$/, license: 'EPL-2.0' }, // vem com o Prisma (comandos do banco)
  { name: /^spdx-(exceptions|ranges)$/, license: 'CC-BY-3.0' }, // listas desta própria conferência
];

/**
 * Devolve os pacotes com licença fora da lista. Recebe o que o license-checker gera:
 * { "express@5.3.0": { "licenses": "MIT" } }
 */
export function findForbidden(packages) {
  return Object.entries(packages)
    .map(([id, { licenses }]) => ({
      id,
      name: id.slice(0, id.lastIndexOf('@')),
      license: String(licenses),
    }))
    .filter(({ name, license }) => !isAccepted(name, license));
}

function isAccepted(name, license) {
  const isOk = (one) =>
    ALLOWED.includes(one) ||
    EXCEPTIONS.some((exception) => exception.name.test(name) && exception.license === one);
  // "(MIT OR GPL-3.0)": quem usa escolhe uma. "(MIT AND ISC)": valem as duas.
  const text = license.replace(/[()]/g, '');
  return text.split(/ or /i).some((option) => option.split(/ and /i).every(isOk));
}

function main() {
  const output = execFileSync(
    'npx',
    ['--no-install', 'license-checker-rseidelsohn', '--json', '--excludePrivatePackages'],
    { encoding: 'utf8', maxBuffer: 50 * 1024 * 1024 },
  );
  const packages = JSON.parse(output);
  const total = Object.keys(packages).length;
  // Uma lista vazia passaria em qualquer conferência.
  if (total === 0) throw new Error('Nenhum pacote encontrado. Rode "npm install" antes.');

  const forbidden = findForbidden(packages);
  if (forbidden.length === 0) {
    console.log(`ok - ${total} pacotes, todos com licença permitida`);
    return;
  }
  console.error('Pacotes com licença fora da lista:');
  for (const { id, license } of forbidden) console.error(`  ${id}: ${license}`);
  console.error('Procure outra biblioteca ou confira a licença com calma antes de liberar.');
  process.exitCode = 1;
}

// Só roda quando é chamado direto, e não quando o teste importa a função.
if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) main();
