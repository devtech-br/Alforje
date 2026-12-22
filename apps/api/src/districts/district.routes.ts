import { Router } from 'express';
import type { PrismaClient } from '../db/prisma.ts';

/** Os bairros da cidade, para a pessoa escolher o dela. Não pede login: não há nada secreto. */
export function districtRoutes(prisma: PrismaClient) {
  const router = Router();

  router.get('/districts', async (_req, res) => {
    const districts = await prisma.district.findMany({ select: { id: true, name: true } });
    // Quem ordena é o JavaScript, com as regras do português. O banco do Docker compara os
    // textos byte a byte, e por isso poria "Água" depois de "Vila".
    districts.sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
    res.json({ districts });
  });

  return router;
}
