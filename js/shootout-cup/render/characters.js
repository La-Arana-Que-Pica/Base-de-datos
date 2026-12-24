/**
 * Personajes procedurales: un esqueleto 2D «billboard» proyectado a la profundidad del
 * jugador, vestido con el kit del equipo y con la cabeza generada desde su apariencia.
 *
 *   drawKicker → de espaldas (nombre y dorsal en la camiseta)
 *   drawKeeper → de frente; su esqueleto sale de la MISMA geometría que usa la física
 *                (core/keeper.js → keeperBody), así que lo que se ve es lo que ataja.
 */
import { KEEPER } from '../core/config.js';
import { keeperBody } from '../core/keeper.js';
import { drawHead, tint } from './appearance.js';
import { contrastInk, paintShirt } from './kit.js';

function capsule(ctx, a, b, w, color) {
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(1, w);
  ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
}

const mix = (a, b, t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });

function shadow(ctx, cam, x, z, width, alpha = 0.32) {
  const p = cam.project(x, 0, z);
  ctx.fillStyle = `rgba(0,0,0,${alpha})`;
  ctx.beginPath();
  ctx.ellipse(p.x, p.y, width * p.s, width * 0.28 * p.s, 0, 0, Math.PI * 2);
  ctx.fill();
}

function drawLeg(ctx, hip, knee, foot, s, kit, ap, front) {
  capsule(ctx, hip, knee, 0.15 * s, ap.skin);
  capsule(ctx, mix(knee, hip, 0.08), foot, 0.125 * s, kit.socks);
  // Botín
  ctx.fillStyle = '#16181d';
  ctx.beginPath();
  ctx.ellipse(foot.x, foot.y + 0.01 * s, 0.075 * s, (front ? 0.05 : 0.045) * s, 0, 0, Math.PI * 2);
  ctx.fill();
}

function drawShorts(ctx, hiL, hiR, knL, knR, s, kit) {
  const a = mix(hiL, knL, 0.42), b = mix(hiR, knR, 0.42);
  capsule(ctx, hiL, a, 0.2 * s, kit.shorts);
  capsule(ctx, hiR, b, 0.2 * s, kit.shorts);
  ctx.fillStyle = kit.shorts;
  ctx.beginPath();
  ctx.moveTo(hiL.x - 0.09 * s, hiL.y - 0.07 * s);
  ctx.lineTo(hiR.x + 0.09 * s, hiR.y - 0.07 * s);
  ctx.lineTo(hiR.x + 0.06 * s, hiR.y + 0.12 * s);
  ctx.lineTo(hiL.x - 0.06 * s, hiL.y + 0.12 * s);
  ctx.closePath();
  ctx.fill();
}

function drawArm(ctx, sh, el, ha, s, kit, ap, longSleeves, gloveColor) {
  const sleeveEnd = mix(sh, el, 0.75);
  capsule(ctx, sh, el, 0.105 * s, ap.skin);
  capsule(ctx, el, ha, 0.09 * s, longSleeves ? kit.sleeves : ap.skin);
  capsule(ctx, sh, longSleeves ? el : sleeveEnd, 0.125 * s, kit.sleeves);
  ctx.fillStyle = gloveColor || ap.skin;
  ctx.beginPath();
  ctx.arc(ha.x, ha.y, (gloveColor ? 0.085 : 0.05) * s, 0, Math.PI * 2);
  ctx.fill();
}

function torsoPath(ctx, shL, shR, hiL, hiR, s) {
  return () => {
    ctx.beginPath();
    ctx.moveTo(shL.x - 0.04 * s, shL.y - 0.02 * s);
    ctx.quadraticCurveTo((shL.x + shR.x) / 2, Math.min(shL.y, shR.y) - 0.05 * s, shR.x + 0.04 * s, shR.y - 0.02 * s);
    ctx.lineTo(hiR.x + 0.08 * s, hiR.y + 0.04 * s);
    ctx.lineTo(hiL.x - 0.08 * s, hiL.y + 0.04 * s);
    ctx.closePath();
  };
}

function bounds(points) {
  const xs = points.map(p => p.x), ys = points.map(p => p.y);
  const x = Math.min(...xs), y = Math.min(...ys);
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
}

/**
 * Pateador de espaldas.
 * frame = { pose, x, z, lift } (render/animations.js)
 */
export function drawKicker(ctx, cam, { frame, player, kit, number }) {
  const hs = Math.max(0.9, Math.min(1.1, (player?.height || 180) / 180));
  const ap = player.ap;
  const J = {};
  for (const [k, [x, y]] of Object.entries(frame.pose)) J[k] = cam.project(frame.x + x * hs, (y + frame.lift) * hs, frame.z);
  const s = cam.scaleAt(frame.z) * hs;
  shadow(ctx, cam, frame.x, frame.z, 0.42 * hs);

  drawLeg(ctx, J.hiL, J.knL, J.ftL, s, kit, ap, false);
  drawLeg(ctx, J.hiR, J.knR, J.ftR, s, kit, ap, false);
  drawShorts(ctx, J.hiL, J.hiR, J.knL, J.knR, s, kit);

  const trace = torsoPath(ctx, J.shL, J.shR, J.hiL, J.hiR, s);
  const box = bounds([J.shL, J.shR, J.hiL, J.hiR]);
  box.x -= 0.1 * s; box.w += 0.2 * s; box.y -= 0.06 * s; box.h += 0.12 * s;
  paintShirt(ctx, trace, kit, box, { mirror: true });

  // Nombre y dorsal
  const ink = contrastInk(kit.pattern === 'solid' ? kit.base : kit.base);
  const cx = (J.shL.x + J.shR.x + J.hiL.x + J.hiR.x) / 4;
  const top = (J.shL.y + J.shR.y) / 2;
  ctx.fillStyle = ink;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  if (player.shirt && s > 40) {
    ctx.font = `800 ${Math.max(6, 0.062 * s)}px "Segoe UI", system-ui, sans-serif`;
    ctx.fillText(player.shirt.slice(0, 14), cx, top + 0.07 * s, box.w * 0.9);
  }
  if (number) {
    ctx.font = `900 ${Math.max(8, 0.2 * s)}px "Segoe UI", system-ui, sans-serif`;
    ctx.lineWidth = Math.max(1, 0.012 * s);
    ctx.strokeStyle = ink === '#ffffff' ? 'rgba(0,0,0,0.35)' : 'rgba(255,255,255,0.35)';
    ctx.strokeText(String(number), cx, top + 0.15 * s);
    ctx.fillText(String(number), cx, top + 0.15 * s);
  }

  drawArm(ctx, J.shL, J.elL, J.haL, s, kit, ap, !!ap.ls);
  drawArm(ctx, J.shR, J.elR, J.haR, s, kit, ap, !!ap.ls);
  capsule(ctx, J.neck, J.head, 0.1 * s, tint(ap.skin, -0.08));
  drawHead(ctx, J.head.x, J.head.y, 0.118 * s, ap, 'back');
}

/**
 * Esqueleto del arquero (vista frontal) a partir de la posición de los guantes.
 * fall ∈ [0, 1]: caída al césped después de la estirada (sólo visual).
 */
export function keeperSkeleton(gloves, fall = 0) {
  const body = keeperBody(gloves);
  const f = body.stretch;
  const up = { x: 0, y: 1 };
  const reach = 0.64;
  // Erguido (f ≈ 0)
  let H1 = { x: body.hip.x, y: KEEPER.hipHeight };
  let S1 = { x: H1.x + (gloves.x - H1.x) * 0.25, y: H1.y + 0.5 };
  if (gloves.y < S1.y - reach) { const d = Math.min(0.5, S1.y - reach - gloves.y); H1.y -= d; S1.y -= d; }
  if (gloves.y > S1.y + reach) { const d = gloves.y - S1.y - reach; H1.y += d; S1.y += d; }
  // Estirado (f ≈ 1)
  const ax = body.axis;
  let S2 = { x: body.hip.x + ax.x * 0.5, y: body.hip.y + ax.y * 0.5 };
  let H2 = { ...body.hip };
  const gap = Math.hypot(gloves.x - S2.x, gloves.y - S2.y);
  if (gap > reach) { const k = (gap - reach) / gap; const mx = (gloves.x - S2.x) * k, my = (gloves.y - S2.y) * k; S2 = { x: S2.x + mx, y: S2.y + my }; H2 = { x: H2.x + mx, y: H2.y + my }; }
  const w = Math.min(1, Math.max(0, (f - 0.12) / 0.3));
  const H = mix(H1, H2, w), S = mix(S1, S2, w);
  let tdx = S.x - H.x, tdy = S.y - H.y;
  const tl = Math.hypot(tdx, tdy) || 1; tdx /= tl; tdy /= tl;
  void up;
  const perp = { x: -tdy, y: tdx };
  const legLen = 0.9;
  const feetUp = { x: H.x - tdx * legLen, y: H.y - tdy * legLen };
  const feetStand = { x: H.x, y: Math.max(0.04, H.y - legLen) };
  const feetC = mix(feetStand, feetUp, w);
  const spread = 0.17 - 0.05 * w;
  const out = {
    hip: H, shoulder: S,
    hiL: { x: H.x + perp.x * 0.11, y: H.y + perp.y * 0.11 }, hiR: { x: H.x - perp.x * 0.11, y: H.y - perp.y * 0.11 },
    shL: { x: S.x + perp.x * 0.2, y: S.y + perp.y * 0.2 }, shR: { x: S.x - perp.x * 0.2, y: S.y - perp.y * 0.2 },
    ftL: { x: feetC.x + perp.x * spread, y: Math.max(0.04, feetC.y + perp.y * spread) },
    ftR: { x: feetC.x - perp.x * spread, y: Math.max(0.04, feetC.y - perp.y * spread) },
    head: { x: S.x + tdx * 0.25, y: S.y + tdy * 0.25 },
    neck: { x: S.x + tdx * 0.08, y: S.y + tdy * 0.08 },
    haL: { x: gloves.x + perp.x * 0.09, y: gloves.y + perp.y * 0.09 },
    haR: { x: gloves.x - perp.x * 0.09, y: gloves.y - perp.y * 0.09 },
  };
  const bendK = 0.06 + 0.1 * Math.max(0, KEEPER.hipHeight - H.y);
  out.knL = { x: (out.hiL.x + out.ftL.x) / 2 + perp.x * bendK, y: (out.hiL.y + out.ftL.y) / 2 + perp.y * bendK };
  out.knR = { x: (out.hiR.x + out.ftR.x) / 2 - perp.x * bendK, y: (out.hiR.y + out.ftR.y) / 2 - perp.y * bendK };
  out.elL = { x: (out.shL.x + out.haL.x) / 2 + perp.x * 0.07, y: (out.shL.y + out.haL.y) / 2 + perp.y * 0.07 - 0.04 };
  out.elR = { x: (out.shR.x + out.haR.x) / 2 - perp.x * 0.07, y: (out.shR.y + out.haR.y) / 2 - perp.y * 0.07 - 0.04 };
  if (fall > 0) {
    // Cae: el punto más bajo baja hasta el césped.
    const pts = Object.values(out);
    const low = Math.min(...pts.map(p => p.y));
    const target = w > 0.4 ? 0.12 : low; // sólo cae si se estiró
    const dy = (low - target) * Math.min(1, fall);
    for (const p of pts) p.y -= dy;
  }
  out.stretch = w;
  return out;
}

/** `joints` + `z`: pose ya resuelta (keeper-anim.js y festejos); sin ellas, la de los guantes. */
export function drawKeeper(ctx, cam, { gloves, joints = null, z = KEEPER.lineZ, scale = 1, player, kit, fall = 0, gloveColor = '#f4f7f2' }) {
  const ap = player.ap;
  const sk = joints || keeperSkeleton(gloves, fall);
  const P = (p) => cam.project(p.x, p.y, z);
  const J = {};
  for (const [k, v] of Object.entries(sk)) if (v && typeof v === 'object') J[k] = P(v);
  const s = cam.scaleAt(z) * scale;
  shadow(ctx, cam, sk.hip.x, z, 0.45 + (sk.stretch || 0) * 0.5, 0.28);
  drawLeg(ctx, J.hiL, J.knL, J.ftL, s, kit, ap, true);
  drawLeg(ctx, J.hiR, J.knR, J.ftR, s, kit, ap, true);
  drawShorts(ctx, J.hiL, J.hiR, J.knL, J.knR, s, kit);
  const trace = torsoPath(ctx, J.shL, J.shR, J.hiL, J.hiR, s);
  const box = bounds([J.shL, J.shR, J.hiL, J.hiR]);
  box.x -= 0.1 * s; box.w += 0.2 * s; box.y -= 0.06 * s; box.h += 0.12 * s;
  paintShirt(ctx, trace, kit, box);
  capsule(ctx, J.neck, J.head, 0.1 * s, tint(ap.skin, -0.08));
  drawHead(ctx, J.head.x, J.head.y, 0.118 * s, ap, 'front');
  drawArm(ctx, J.shL, J.elL, J.haL, s, kit, ap, true, gloveColor);
  drawArm(ctx, J.shR, J.elR, J.haR, s, kit, ap, true, gloveColor);
  return J;
}
