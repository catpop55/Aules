// npm run user:admin  ->  da (o quita) permisos de administrador a un usuario de la app.
// Los administradores pueden crear y editar los horarios de los grupos desde 👤 Mi cuenta.
import { prisma } from '../src/lib/prisma.js';
import { preguntar } from './prompt.js';

const email = (await preguntar('Email del usuario: ')).trim().toLowerCase();
const user = await prisma.user.findUnique({ where: { email } });
if (!user) { console.error('Ese usuario no existe.'); process.exit(1); }

const quitar = user.role === 'ADMIN'
  && (await preguntar('Ya es administrador. ¿Quitarle el permiso? (s/N): ')).trim().toLowerCase() === 's';
if (user.role === 'ADMIN' && !quitar) { console.log('Sin cambios.'); process.exit(0); }

await prisma.user.update({ where: { id: user.id }, data: { role: quitar ? 'USER' : 'ADMIN' } });
console.log(quitar ? `✅ ${email} ya no es administrador.` : `✅ ${email} ahora es administrador.`);
await prisma.$disconnect();
