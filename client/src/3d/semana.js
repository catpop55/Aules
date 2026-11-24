// Escultura 3D de la semana (three.js). Se carga bajo demanda (import dinámico).
// Cada día es una base en el suelo; encima, un bloque por tarea pendiente (color de su asignatura)
// y un disco por examen. Las tareas vencidas aparecen "caídas" en el suelo, a la izquierda.
// Arrastrar en horizontal gira la escultura; tocar un bloque lo selecciona (onElegir).
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

const ACENTO = '#ff7a1a';
const ROJO = '#ff5a5a';
const SEP = 1.2; // distancia entre días
const ALTO = 0.31; // alto de cada bloque (con su hueco)
const MAX_PILA = 8; // más de esto no cabe: se muestran 8

// Generador pseudoaleatorio con semilla: la escultura no "baila" entre recargas.
function aleatorio(semilla) {
  let s = semilla % 2147483647 || 1;
  return () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
}

// Etiqueta del día pintada en el suelo: inicial grande y número de día debajo.
function texturaEtiqueta(inicial, numero, destacado) {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 128;
  const g = c.getContext('2d');
  g.textAlign = 'center';
  g.fillStyle = destacado ? ACENTO : '#c9c8c3';
  g.font = '700 68px "Space Grotesk Variable", system-ui, sans-serif';
  g.fillText(inicial, 128, 66);
  g.font = '500 36px "JetBrains Mono Variable", ui-monospace, monospace';
  g.fillStyle = destacado ? ACENTO : '#8e8d89';
  g.fillText(String(numero), 128, 112);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

// Curva de caída con un pequeño rebote al final.
const caer = (k) => { const c1 = 1.4, c3 = c1 + 1; return 1 + c3 * (k - 1) ** 3 + c1 * (k - 1) ** 2; };

export function crearSemana(canvas, { dias, caidas = [], demo = false, estatica = false, onElegir }) {
  const movil = window.matchMedia('(pointer: coarse)').matches;
  const rnd = aleatorio(dias.reduce((s, d) => s + d.numero * 31 + d.items.length * 7, 17));
  const desechables = [];
  const guardar = (x) => { desechables.push(x); return x; };

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'low-power' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, movil ? 1.5 : 2));
  renderer.setClearColor(0x000000, 0);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap; // con shadow.radius da sombras suaves
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.1;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 100);
  const mundo = new THREE.Group();
  scene.add(mundo);

  // ---------- Luz suave de estudio ----------
  scene.add(new THREE.HemisphereLight(0xfff6ec, 0x1d1a17, 1.6));
  const sol = new THREE.DirectionalLight(0xfff0e0, 2.4);
  sol.position.set(3.5, 8, 5);
  sol.castShadow = true;
  sol.shadow.mapSize.set(movil ? 1024 : 2048, movil ? 1024 : 2048);
  Object.assign(sol.shadow.camera, { left: -8, right: 8, top: 8, bottom: -8, near: 1, far: 25 });
  sol.shadow.radius = 4;
  sol.shadow.bias = -0.0005;
  scene.add(sol);
  const relleno = new THREE.DirectionalLight(0xffd9b8, 0.5);
  relleno.position.set(-5, 3, -2);
  scene.add(relleno);

  const suelo = new THREE.Mesh(guardar(new THREE.PlaneGeometry(40, 40)), guardar(new THREE.ShadowMaterial({ opacity: 0.32 })));
  suelo.rotation.x = -Math.PI / 2;
  suelo.receiveShadow = true;
  mundo.add(suelo);

  // ---------- Geometrías y materiales compartidos ----------
  const geoBloque = guardar(new RoundedBoxGeometry(0.86, ALTO - 0.03, 0.86, 3, 0.07));
  const geoExamen = guardar(new THREE.CylinderGeometry(0.43, 0.43, ALTO - 0.03, 48));
  const geoBase = guardar(new RoundedBoxGeometry(1.04, 0.07, 1.04, 2, 0.03));
  const geoEtiqueta = guardar(new THREE.PlaneGeometry(1.1, 0.55));
  const materiales = new Map();
  const material = (color) => {
    if (!materiales.has(color)) materiales.set(color, guardar(new THREE.MeshStandardMaterial({ color, roughness: 0.78, metalness: 0 })));
    return materiales.get(color);
  };

  const n = dias.length;
  const x0 = -((n - 1) * SEP) / 2;
  const piezas = []; // { m, destinoY, retraso }
  const seleccionables = [];

  dias.forEach((d, i) => {
    const x = x0 + i * SEP;
    const base = new THREE.Mesh(geoBase, material(d.esHoy ? ACENTO : '#303137'));
    base.position.set(x, 0.035, 0);
    base.receiveShadow = true;
    mundo.add(base);

    const etiqueta = new THREE.Mesh(geoEtiqueta, guardar(new THREE.MeshBasicMaterial({ map: guardar(texturaEtiqueta(d.inicial, d.numero, d.esHoy)), transparent: true, depthWrite: false })));
    etiqueta.rotation.x = -Math.PI / 2;
    etiqueta.position.set(x, 0.004, 0.98);
    mundo.add(etiqueta);

    d.items.slice(0, MAX_PILA).forEach((it, j) => {
      const m = new THREE.Mesh(it.tipo === 'examen' ? geoExamen : geoBloque, material(it.color).clone());
      guardar(m.material);
      m.castShadow = true;
      m.receiveShadow = true;
      const destinoY = 0.07 + ALTO / 2 + j * ALTO;
      m.position.set(x, destinoY + 7, 0);
      m.rotation.y = (rnd() - 0.5) * 0.14;
      m.userData = { item: it, destinoY };
      mundo.add(m);
      piezas.push({ m, destinoY, retraso: 0.15 + i * 0.07 + j * 0.11 });
      seleccionables.push(m);
    });
  });

  // ---------- Vencidas: bloques caídos a la izquierda, teñidos de rojo ----------
  const xCaidas = x0 - SEP * 1.25;
  caidas.slice(0, 6).forEach((it, k) => {
    const color = new THREE.Color(it.color).lerp(new THREE.Color(ROJO), 0.45);
    const m = new THREE.Mesh(geoBloque, guardar(new THREE.MeshStandardMaterial({ color, roughness: 0.85 })));
    m.castShadow = true;
    m.receiveShadow = true;
    const fila = Math.floor(k / 2);
    m.position.set(xCaidas + (k % 2 ? -0.35 : 0.3), ALTO / 2 - 0.02, -0.5 + fila * 0.75);
    m.rotation.set(0.18 * (rnd() - 0.5), rnd() * Math.PI, 0.35 + rnd() * 0.25); // tumbado y apoyado en un canto
    m.userData = { item: it, destinoY: m.position.y, caida: true };
    mundo.add(m);
    seleccionables.push(m);
  });

  // Centro de la escultura (si hay caídas, se desplaza un poco a la izquierda).
  const izquierda = caidas.length ? xCaidas - 0.8 : x0 - 0.6;
  const derecha = x0 + (n - 1) * SEP + 0.6;
  const centroX = (izquierda + derecha) / 2;
  const ancho = derecha - izquierda;
  const altoMax = Math.max(1, ...dias.map((d) => Math.min(d.items.length, MAX_PILA))) * ALTO + 0.3;
  mundo.position.x = -centroX;

  // ---------- Cámara: encuadra toda la escultura sea cual sea el tamaño del lienzo ----------
  // Se busca la distancia más corta a la que las 8 esquinas de la caja que ocupa la escultura
  // caben en pantalla (con margen). Así ocupa todo el lienzo tenga 1 tarea o 30.
  // Con torres bajas se mira más desde arriba (si no, queda una franja plana); con torres altas, más de lado.
  const direccion = new THREE.Vector3(0, THREE.MathUtils.mapLinear(Math.min(altoMax, 2.2), 0.6, 2.2, 1.15, 0.7), 1).normalize();
  const centro = new THREE.Vector3(0, altoMax * 0.38, 0.15);
  const esquinas = [];
  for (const x of [-ancho / 2, ancho / 2]) for (const y of [0, altoMax]) for (const z of [-0.9, 1.3]) esquinas.push(new THREE.Vector3(x, y, z));
  const v = new THREE.Vector3();
  function cabe(d) {
    camera.position.copy(direccion).multiplyScalar(d).add(centro);
    camera.lookAt(centro);
    camera.updateMatrixWorld();
    return esquinas.every((e) => { v.copy(e).project(camera); return Math.abs(v.x) < 0.9 && Math.abs(v.y) < 0.86; });
  }
  function ajustar() {
    const w = canvas.clientWidth || 1;
    const h = canvas.clientHeight || 1;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    let cerca = 2, lejos = 80;
    for (let i = 0; i < 24; i++) { const m = (cerca + lejos) / 2; if (cabe(m)) lejos = m; else cerca = m; }
    cabe(lejos);
    if (estatica) renderer.render(scene, camera);
  }
  const ro = new ResizeObserver(ajustar);
  ro.observe(canvas);

  // ---------- Interacción: arrastrar = girar; tocar = elegir ----------
  let giro = 0; // rotación actual
  let giroObjetivo = 0;
  let arrastre = null; // { x, y, giro, movido }
  let ultimoToque = -10;
  let elegido = null;
  const raycaster = new THREE.Raycaster();
  const puntero = new THREE.Vector2();

  function marcar(m) {
    if (elegido) elegido.material.emissive.setHex(0x000000);
    elegido = m;
    if (m) m.material.emissive.set(m.material.color).multiplyScalar(0.35);
    onElegir?.(m ? m.userData.item : null);
  }
  const abajo = (e) => { arrastre = { x: e.clientX, y: e.clientY, giro: giroObjetivo, movido: false }; };
  const mover = (e) => {
    if (!arrastre) return;
    const dx = e.clientX - arrastre.x;
    if (!arrastre.movido && Math.abs(dx) > 6 && Math.abs(dx) > Math.abs(e.clientY - arrastre.y)) {
      arrastre.movido = true;
      canvas.setPointerCapture?.(e.pointerId);
    }
    if (arrastre.movido) {
      giroObjetivo = THREE.MathUtils.clamp(arrastre.giro + dx * 0.008, -1.1, 1.1);
      ultimoToque = tiempo;
    }
  };
  const arriba = (e) => {
    if (arrastre && !arrastre.movido && !demo) {
      const r = canvas.getBoundingClientRect();
      puntero.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      raycaster.setFromCamera(puntero, camera);
      const [hit] = raycaster.intersectObjects(seleccionables, false);
      marcar(hit && hit.object !== elegido ? hit.object : null);
    }
    arrastre = null;
  };
  canvas.addEventListener('pointerdown', abajo);
  canvas.addEventListener('pointermove', mover);
  canvas.addEventListener('pointerup', arriba);
  canvas.addEventListener('pointercancel', arriba);

  // ---------- Animación ----------
  let tiempo = 0;
  const reloj = new THREE.Timer();
  function dibujar() {
    for (const p of piezas) {
      const k = THREE.MathUtils.clamp((tiempo - p.retraso) / 0.75, 0, 1);
      p.m.position.y = p.destinoY + (1 - caer(k)) * 7 + (p.m === elegido ? 0.12 : 0);
    }
    // En reposo, un balanceo lento; la demo (pantalla de acceso) gira sin parar.
    if (demo) giroObjetivo = tiempo * 0.12;
    else if (!arrastre && tiempo - ultimoToque > 3) giroObjetivo = Math.sin(tiempo * 0.25) * 0.22;
    giro += (giroObjetivo - giro) * 0.06;
    mundo.rotation.y = giro;
    renderer.render(scene, camera);
  }
  const bucle = (ahora) => {
    reloj.update(ahora);
    tiempo += Math.min(reloj.getDelta(), 0.1);
    dibujar();
  };

  ajustar();
  let activa = false;
  const api = {
    reanudar() {
      if (estatica || activa) return;
      activa = true;
      reloj.reset();
      renderer.setAnimationLoop(bucle);
    },
    pausar() {
      activa = false;
      renderer.setAnimationLoop(null);
    },
    destruir() {
      api.pausar();
      ro.disconnect();
      canvas.removeEventListener('pointerdown', abajo);
      canvas.removeEventListener('pointermove', mover);
      canvas.removeEventListener('pointerup', arriba);
      canvas.removeEventListener('pointercancel', arriba);
      desechables.forEach((d) => d.dispose());
      renderer.dispose();
    },
  };
  if (estatica) {
    tiempo = 99; // todo colocado
    dibujar();
  } else {
    api.reanudar();
  }
  return api;
}
