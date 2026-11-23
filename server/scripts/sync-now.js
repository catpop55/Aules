// npm run sync  ->  sincroniza con Aules desde la terminal (útil para probar sin abrir la web).
import { prisma } from '../src/lib/prisma.js';
import { syncAules } from '../src/moodle/sync.js';

const usuarios = await prisma.user.findMany({ where: { credential: { isNot: null } }, select: { id: true, email: true } });
if (!usuarios.length) console.error('Ningún usuario tiene token de Aules. Ejecuta: npm run aules:login');
for (const u of usuarios) {
  try {
    const r = await syncAules(u.id);
    console.log(`✅ ${u.email}: ${r.created} nuevas, ${r.updated} actualizadas, ${r.submitted} marcadas como entregadas`);
    r.avisos.forEach((a) => console.log('  ⚠️ ', a));
  } catch (e) {
    console.error(`❌ ${u.email}: ${e.message}`);
    process.exitCode = 1;
  }
}
await prisma.$disconnect();
