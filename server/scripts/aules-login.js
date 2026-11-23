// npm run aules:login
// Pide tu NIA y contraseña de Aules, obtiene un token y guarda SOLO el token, cifrado.
// La contraseña de Aules vive únicamente en memoria durante este script: no se guarda ni se imprime.
import { prisma } from '../src/lib/prisma.js';
import { encrypt } from '../src/lib/crypto.js';
import { requestToken, callWs, MoodleError } from '../src/moodle/client.js';
import { preguntar } from './prompt.js';

// ¿A qué usuario de la app asociamos el token? Si solo hay uno, a ese.
const usuarios = await prisma.user.findMany({ select: { id: true, email: true } });
if (!usuarios.length) { console.error('Primero crea un usuario: npm run user:create'); process.exit(1); }
let user = usuarios[0];
if (usuarios.length > 1) {
  const email = (await preguntar(`Email del usuario de la app (${usuarios.map((u) => u.email).join(', ')}): `)).toLowerCase();
  user = usuarios.find((u) => u.email === email);
  if (!user) { console.error('Ese usuario no existe.'); process.exit(1); }
}

const nia = await preguntar('Usuario de Aules (NIA): ');
const clave = await preguntar('Contraseña de Aules (no se ve): ', { oculto: true });

try {
  const token = await requestToken(nia, clave);
  const info = await callWs(token, 'core_webservice_get_site_info'); // para saber tu id de usuario en Moodle
  await prisma.credential.upsert({
    where: { userId: user.id },
    create: { userId: user.id, tokenEnc: encrypt(token), moodleUid: info.userid },
    update: { tokenEnc: encrypt(token), moodleUid: info.userid },
  });
  console.log(`✅ Token guardado (cifrado) para ${user.email}. Ahora puedes sincronizar: npm run sync`);
} catch (e) {
  if (e instanceof MoodleError && e.code === 'invalidlogin') {
    console.error('❌ Aules rechazó el usuario o la contraseña. Pruébalo primero en la web. No insistas muchas veces: la cuenta podría bloquearse.');
  } else {
    console.error('❌ Error:', e.message);
  }
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
