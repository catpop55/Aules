// npm run user:create  ->  crea un usuario de la app (email + contraseña con hash bcrypt).
// La contraseña la escribes tú aquí; nunca pasa por el chat ni se guarda en claro.
import bcrypt from 'bcryptjs';
import { prisma } from '../src/lib/prisma.js';
import { preguntar } from './prompt.js';

const email = (await preguntar('Email del usuario (será tu login en la app): ')).toLowerCase();
if (!email.includes('@')) { console.error('Email no válido.'); process.exit(1); }

const clave = await preguntar('Contraseña (mínimo 10 caracteres, no se ve): ', { oculto: true });
if (clave.length < 10) { console.error('Demasiado corta (mínimo 10).'); process.exit(1); }
const repite = await preguntar('Repite la contraseña: ', { oculto: true });
if (clave !== repite) { console.error('No coinciden.'); process.exit(1); }

if (await prisma.user.findUnique({ where: { email } })) { console.error('Ese email ya existe.'); process.exit(1); }

const user = await prisma.user.create({
  data: {
    email,
    passwordHash: await bcrypt.hash(clave, 12), // 12 = coste del hash: más alto, más lento de romper
    settings: { create: {} }, // ajustes con valores por defecto
  },
});
console.log(`✅ Usuario creado (id ${user.id}). Ahora ejecuta: npm run aules:login`);
await prisma.$disconnect();
