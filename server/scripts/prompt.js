// Preguntas por terminal. Con { oculto: true } no se muestra lo que escribes (contraseñas).
import readline from 'node:readline';

export function preguntar(texto, { oculto = false } = {}) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    if (oculto) {
      // Sobrescribimos la escritura de readline para que solo se vea la pregunta, no las teclas.
      rl._writeToOutput = (s) => { if (s.includes(texto)) process.stdout.write(s); };
    }
    rl.question(texto, (resp) => {
      rl.close();
      if (oculto) process.stdout.write('\n');
      resolve(resp.trim());
    });
  });
}
