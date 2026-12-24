/**
 * Orquestador del dibujo. Recibe una «vista» (snapshot del estado del juego) y la pinta
 * en orden de profundidad. No contiene lógica de juego.
 */
import { createCamera, LOGICAL_WIDTH } from './camera.js';
import { buildStadium } from './stadium.js';
import { drawFrame, drawNet } from './goal.js';
import { ballShadow, drawBall } from './ball.js';
import { drawActor } from './cinematics.js';
import { drawKeeper, drawKicker } from './characters.js';
import {
  drawAimArrow, drawBanner, drawGloveCursor, drawHint, drawPowerBar, drawReticle, drawShotMarker, drawStageLabel, drawWipe, hudLayout,
} from './hud.js';

/** Haces de luz de la noche de campeones. */
function drawBeams(ctx, cam, now, alpha) {
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 5; i += 1) {
    const x = cam.W * (0.1 + i * 0.2), a = Math.sin(now * 0.9 + i * 1.4) * 0.3, len = cam.H * 1.1, w = cam.W * 0.05;
    ctx.fillStyle = `rgba(${i % 2 ? '40,150,140' : '190,120,50'},${0.13 * alpha})`;
    ctx.beginPath(); ctx.moveTo(x, -10); ctx.lineTo(x + Math.sin(a) * len - w, len); ctx.lineTo(x + Math.sin(a) * len + w, len); ctx.closePath(); ctx.fill();
  }
  ctx.restore();
}

/**
 * `characters` permite probar otro dibujo de personajes (p. ej. el prototipo cartoon del
 * laboratorio) sin tocar el del juego: por defecto, los de characters.js.
 */
export function createRenderer(canvas, { maxDpr = 2, characters = { drawKicker, drawKeeper } } = {}) {
  const ctx = canvas.getContext('2d', { alpha: false });
  let cam = null;
  let stadium = null;
  let scale = 1;
  let colors = [['#75aadb', '#ffffff'], ['#d1202f', '#ffffff']];
  let layout = null;
  let chars = characters;
  let limit = maxDpr;
  const hands = { x: 0, lean: 0, at: 0 };          // inclinación de los guantes según cómo se mueven

  function rebuild() {
    if (!cam) return;
    stadium = buildStadium(cam, { colors, scale, seed: 11 });
  }

  return {
    get camera() { return cam; },
    get layout() { return layout; },
    /** Equipo lento: baja un escalón la resolución del lienzo. Devuelve false si ya no hay de dónde recortar. */
    lighten() {
      const now = Math.min(limit, window.devicePixelRatio || 1);
      if (now <= 0.75) return false;
      limit = now > 1.5 ? 1.25 : now > 1 ? 1 : 0.75;
      this.resize();
      return true;
    },
    resize() {
      const rect = canvas.getBoundingClientRect();
      const cssW = Math.max(1, rect.width), cssH = Math.max(1, rect.height);
      const dpr = Math.min(limit, window.devicePixelRatio || 1);
      canvas.width = Math.round(cssW * dpr);
      canvas.height = Math.round(cssH * dpr);
      scale = canvas.width / LOGICAL_WIDTH;
      cam = createCamera(LOGICAL_WIDTH, LOGICAL_WIDTH * cssH / cssW);
      layout = hudLayout(cam);
      rebuild();
    },
    setColors(next) { colors = next; rebuild(); },
    /** Cambia el dibujo de los personajes (cartoon / clásico) sin recrear el renderer. */
    setCharacters(next) { chars = next || { drawKicker, drawKeeper }; },
    /** Coordenadas de cliente → lógicas del lienzo. */
    toLogical(clientX, clientY) {
      const rect = canvas.getBoundingClientRect();
      return { x: (clientX - rect.left) * LOGICAL_WIDTH / rect.width, y: (clientY - rect.top) * LOGICAL_WIDTH / rect.width };
    },
    draw(view, effects) {
      if (!cam || !stadium) return;
      // Escenas y remate decisivo: acercamiento parejo del estadio y los jugadores.
      const z = view.zoom, k = z?.k || 1, ox = z ? cam.W / 2 - z.x * k : 0, oy = z ? cam.H / 2 - z.y * k : 0;
      ctx.setTransform(scale * k, 0, 0, scale * k, scale * ox, scale * oy);
      ctx.drawImage(stadium.base, 0, 0, cam.W, cam.H);
      ctx.drawImage(stadium.crowd[view.crowdJump ? (Math.floor(view.now * 7) % 2) : 0], 0, 0, cam.W, cam.H);

      const ball = view.ball, ballZ = ball?.pos?.z ?? 11, behind = ball && ballZ < 0 && !ball.inNet;
      if (!view.noGoal) {
        if (behind) drawBall(ctx, cam, ball.pos, ball);            // errado: pasa por detrás de la red
        drawNet(ctx, cam, view.ripple, view.now);
        if (ball && ballZ < 0 && !behind) drawBall(ctx, cam, ball.pos, ball);
        drawFrame(ctx, cam, effects?.shake || 0);
      }
      if (view.tint) { ctx.fillStyle = view.tint; ctx.fillRect(0, 0, cam.W, cam.H); }
      // Todo lo que está en la cancha, de atrás hacia adelante.
      const stage = [];
      if (view.keeper) stage.push([view.keeper.z ?? 0.35, () => chars.drawKeeper(ctx, cam, view.keeper)]);
      if (view.kicker) stage.push([view.kicker.frame.z, () => chars.drawKicker(ctx, cam, view.kicker)]);
      for (const a of view.actors || []) stage.push([a.z, () => drawActor(ctx, cam, chars, a)]);
      if (ball && ballZ >= 0) {
        const held = ball.held ? 0.02 : 0;
        if (!held) ballShadow(ctx, cam, ball.pos);
        stage.push([ballZ + held, () => drawBall(ctx, cam, ball.pos, { ...ball, shadow: false })]);
      }
      stage.sort((a, b) => a[0] - b[0]);
      for (const [, paint] of stage) paint();
      if (view.beams) drawBeams(ctx, cam, view.now, view.beams);
      ctx.setTransform(scale, 0, 0, scale, 0, 0);

      // HUD siempre por encima de los jugadores. El cursor de guantes va debajo del
      // indicador para no taparlo (y es sólo visual: la atajada usa el cuerpo del arquero).
      if (view.aim) drawAimArrow(ctx, cam, view.aim);
      if (view.power) drawPowerBar(ctx, cam, layout, view.power.value, view.power.state);
      if (view.stageLabel) drawStageLabel(ctx, cam, view.stageLabel);
      if (view.cursor) {
        const dt = Math.min(0.1, Math.max(0.001, view.now - hands.at)), speed = (view.cursor.target.x - hands.x) / dt;
        hands.lean += (Math.max(-1, Math.min(1, speed / 9)) - hands.lean) * Math.min(1, dt * 11);
        hands.x = view.cursor.target.x; hands.at = view.now;
        drawGloveCursor(ctx, cam, view.cursor.target, view.cursor.locked, hands.lean);
      }
      if (view.reticle) drawReticle(ctx, cam, view.reticle);
      if (view.marker) drawShotMarker(ctx, cam, view.marker.target, view.marker.age, view.marker.duration, view.marker.alpha);
      // Atajando, el cursor son los guantes; eligiendo un lugar, la flecha se esconde sólo mientras se arrastran (penales.css).
      const cursor = view.cursor ? (view.cursor.placed ? 'place' : 'gloves') : 'arrow';
      if (canvas.dataset.cursor !== cursor) canvas.dataset.cursor = cursor;
      effects?.draw(ctx, cam);
      if (view.banner) drawBanner(ctx, cam, view.banner);
      if (view.hint) drawHint(ctx, cam, view.hint, view.hintY);
      if (view.wipe) drawWipe(ctx, cam, view.wipe);
    },
  };
}
