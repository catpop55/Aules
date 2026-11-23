// Una única conexión a la BD compartida por toda la app.
import { PrismaClient } from '@prisma/client';

export const prisma = new PrismaClient();
