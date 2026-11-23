// npm run tick  ->  ejecuta a mano lo mismo que el cron (sincronizar si toca + enviar avisos pendientes).
import { prisma } from '../src/lib/prisma.js';
import { tick } from '../src/notify/tick.js';

try {
  console.log(JSON.stringify(await tick(), null, 2));
} catch (e) {
  console.error('❌', e);
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
