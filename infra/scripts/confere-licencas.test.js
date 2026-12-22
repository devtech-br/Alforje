// Usa o testador que já vem no Node: node --test infra/scripts/
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { findForbidden } from './confere-licencas.js';

const reprovados = (packages) => findForbidden(packages).map(({ id }) => id);

test('aceita as licenças da lista e aponta as outras', () => {
  assert.deepEqual(
    reprovados({
      'express@5.3.0': { licenses: 'MIT' },
      'restrito@1.0.0': { licenses: 'GPL-3.0' },
      '@algum/sem-licenca@1.0.0': { licenses: 'UNKNOWN' },
      'adivinhado@1.0.0': { licenses: 'MIT*' },
    }),
    ['restrito@1.0.0', '@algum/sem-licenca@1.0.0', 'adivinhado@1.0.0'],
  );
});

test('só aceita a LGPL no leitor de imagens do sharp', () => {
  const licenses = 'LGPL-3.0-or-later';
  assert.deepEqual(
    reprovados({
      '@img/sharp-libvips-linux-x64@1.3.5': { licenses },
      'outra-lib@1.0.0': { licenses },
    }),
    ['outra-lib@1.0.0'],
  );
});

test('entende "ou" e "e"', () => {
  assert.deepEqual(
    reprovados({
      'escolha@1.0.0': { licenses: '(MIT OR GPL-3.0)' },
      'as-duas@1.0.0': { licenses: '(MIT AND GPL-3.0)' },
      'duas-boas@1.0.0': { licenses: 'MIT and ISC' },
    }),
    ['as-duas@1.0.0'],
  );
});
