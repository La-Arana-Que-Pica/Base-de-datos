/* Miniaturas de los juegos de LAqP Arcade: se dibujan con las piezas reales de cada juego, sin textos en ningún idioma.
   Uso: node Herramientas/Generadores/miniaturas_juegos.cjs [ahorcado|tier|ranking]…  (LAQP_CHROMIUM: ruta del navegador)
   Salida: img/entretenimiento/<juego>.webp (1280 × 720), <juego>-640.webp y, para el Ahorcado, la imagen social de 1200 × 630.
   La de Shootout Cup la hace captura_shootout.cjs. */
const fs = require('fs'), path = require('path');
const { chromium } = require('playwright'), sharp = require('sharp');
const ROOT = path.resolve(__dirname, '../..'), OUT = path.join(ROOT, 'img/entretenimiento');
const leer = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
const datos = f => `data:image/${path.extname(f).slice(1)};base64,${fs.readFileSync(path.join(ROOT, f)).toString('base64')}`;

function ahorcado({ ancho = 1280, alto = 720, sello = false } = {}) {
  // La horca y el 10 salen de la función del juego: si el dibujo cambia allá, cambia acá.
  const js = leer('js/hangman/ahorcado.js'), a = js.indexOf('function horca('), b = js.indexOf('/* ── Estado de elegibilidad', a);
  const horca = new Function(js.slice(a, b) + '\nreturn horca;')();
  const letra = (l, c = '') => `<b class="${c}">${l}</b>`;
  return { ancho, alto, html: `<style>
    body{margin:0;width:${ancho}px;height:${alto}px;overflow:hidden;background:#171429 url("data:image/svg+xml;base64,${Buffer.from(leer('img/entretenimiento/ahorcado-estadio.svg')).toString('base64')}") center 78%/cover;position:relative;font-family:Impact,'Arial Black',sans-serif}
    svg.character{position:absolute;height:${alto * .88}px;left:${ancho * .045}px;bottom:${alto * .035}px;filter:drop-shadow(0 12px 0 #0d0b2466)}
    svg .swing{transform:rotate(4deg);transform-origin:222px 32px}
    main{position:absolute;right:${ancho * .055}px;top:50%;transform:translateY(-46%) rotate(-3deg);width:${ancho * .44}px;display:grid;gap:${alto * .045}px;justify-items:center}
    .palabra{display:flex;gap:14px}.palabra b{width:${ancho * .078}px;font-weight:400;font-size:${alto * .235}px;line-height:1.02;text-align:center;color:#fcfaff;text-shadow:0 6px #14122d,0 12px #100d2580;-webkit-text-stroke:3px #17112d;paint-order:stroke;border-bottom:11px solid #43f5c4;transform:skew(-6deg)}
    .teclas{display:grid;grid-template-columns:repeat(6,1fr);gap:12px;width:100%}.teclas b{display:grid;place-items:center;height:${alto * .125}px;border-radius:14px;background:#f3efff;color:#15122b;box-shadow:0 7px #a69ec8;font:900 ${alto * .062}px 'Segoe UI',Arial}
    .teclas .si{background:#43f5c4;box-shadow:0 7px #1fa788}.teclas .no{background:#ff715b;box-shadow:0 7px #a93f30}
    em{position:absolute;left:50%;top:${alto * .045}px;transform:translateX(-50%) rotate(-4deg);background:#ffdf52;color:#15122b;padding:8px 26px;font:italic 900 ${alto * .05}px 'Segoe UI';letter-spacing:2px}
  </style>${horca(6)}${sello ? '<em>★ LAqP ARCADE ★</em>' : ''}<main><div class="palabra">${['M', '', 'S', 'S', 'I'].map(l => letra(l)).join('')}</div><div class="teclas">${[['A', 'no'], ['S', 'si'], ['D', ''], ['O', 'no'], ['M', 'si'], ['T', 'no'], ['E', ''], ['R', 'no'], ['N', 'no'], ['I', 'si'], ['L', ''], ['U', 'no']].map(([l, c]) => letra(l, c)).join('')}</div></main>` };
}

// Portadas reales del catálogo (database/football-games.json), las mismas que se eligen en las dos herramientas.
const tapa = (n, w) => `<img src="${datos(`img/tier-list/covers/laqp-game-${n}.webp`)}" style="width:${w}px;height:${w * 1.33}px">`;
const GRAFITO = `body{margin:0;width:1280px;height:720px;overflow:hidden;position:relative;font-family:Impact,'Arial Black',sans-serif}img{object-fit:cover;border-radius:12px;box-shadow:0 12px 24px #000a;display:block}`;

function tier() {
  const filas = [['S', '#ff7f7f', ['0148', '0199', '0234', '0188', '0367']], ['A', '#ffbf7f', ['0174', '0136', '0130', '0225', '0242']], ['B', '#ffdf7f', ['0210', '0201', '0228', '0366', '0143']]];
  return { ancho: 1280, alto: 720, html: `<style>${GRAFITO}body{background:radial-gradient(circle at 70% 20%,#6b3b12,#1a1512 62%)}
    main{position:absolute;left:-24px;top:-30px;display:grid;gap:20px;transform:rotate(-4deg)}
    div{display:flex;gap:18px;align-items:center;background:#111c;border-radius:22px;padding-right:60px}b{display:grid;place-items:center;width:216px;height:256px;border-radius:22px 0 0 22px;font-size:178px;font-weight:400;color:#1b1511}
  </style><main>${filas.map(([l, c, g]) => `<div><b style="background:${c}">${l}</b>${g.map(n => tapa(n, 176)).join('')}</div>`).join('')}</main>` };
}

function ranking() {
  const puesto = (n, alto, color, juego, x, w) => `<section style="left:${x}px;width:${w}px"><div>${tapa(juego, w * .74)}</div><b style="height:${alto}px;background:${color}">${n}</b></section>`;
  return { ancho: 1280, alto: 720, html: `<style>${GRAFITO}body{background:radial-gradient(circle at 50% 22%,#1b7f70,#0f2a27 60%,#0c1716)}
    section{position:absolute;bottom:0;display:grid;justify-items:center;gap:22px}b{display:grid;place-items:center;width:100%;border-radius:18px 18px 0 0;font-size:150px;font-weight:400;color:#10201d}
  </style>${puesto(2, 176, '#cfd6d4', '0199', 100, 350)}${puesto(3, 118, '#ff963f', '0174', 830, 350)}${puesto(1, 214, '#30dfc4', '0148', 452, 376)}` };
}

(async () => {
  const pedido = process.argv.slice(2), navegador = await chromium.launch({ executablePath: process.env.LAQP_CHROMIUM });
  const piezas = { ahorcado: [['ahorcado-futbolero', ahorcado()], ['ahorcado-futbolero-og', { ...ahorcado({ ancho: 1200, alto: 630, sello: true }), og: true }]],
    tier: [['tier-list', tier()]], ranking: [['ranking-juegos-futbol', ranking()]] };
  for (const [clave, lista] of Object.entries(piezas)) {
    if (pedido.length && !pedido.includes(clave)) continue;
    for (const [nombre, p] of lista) {
      const pagina = await navegador.newPage({ viewport: { width: p.ancho, height: p.alto } });
      await pagina.setContent(`<!doctype html><meta charset="utf-8">${p.html}`); await pagina.evaluate(() => document.fonts.ready);
      const png = await pagina.screenshot(); await pagina.close();
      if (p.og) await sharp(png).png({ palette: true, quality: 90, compressionLevel: 9 }).toFile(path.join(OUT, nombre + '.png'));
      else for (const [w, sufijo] of [[1280, ''], [640, '-640']]) await sharp(png).resize(w).webp({ quality: 84, effort: 6 }).toFile(path.join(OUT, nombre + sufijo + '.webp'));
      console.log(nombre);
    }
  }
  await navegador.close();
})();
