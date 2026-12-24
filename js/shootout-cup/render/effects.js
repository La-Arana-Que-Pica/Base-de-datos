/** Efectos livianos: papelitos en los goles, destello y temblor del arco en los palos. */
export function createEffects() {
  const parts = [];
  let flash = 0;
  let shake = 0;
  return {
    get shake() { return shake; },
    confetti(cam, colors, count = 90) {
      for (let i = 0; i < count; i += 1) {
        parts.push({
          x: Math.random() * cam.W, y: -10 - Math.random() * cam.H * 0.3,
          vx: (Math.random() - 0.5) * 60, vy: 60 + Math.random() * 120,
          r: 3 + Math.random() * 4, a: Math.random() * Math.PI, va: (Math.random() - 0.5) * 8,
          c: colors[i % colors.length], life: 2.6 + Math.random(),
        });
      }
    },
    flash(v = 0.6) { flash = Math.max(flash, v); },
    hitPost(v = 4) { shake = v; },
    update(dt) {
      flash = Math.max(0, flash - dt * 2.2);
      shake = Math.max(0, shake - dt * 10);
      for (let i = parts.length - 1; i >= 0; i -= 1) {
        const p = parts[i];
        p.x += p.vx * dt; p.y += p.vy * dt; p.a += p.va * dt; p.vx *= 0.99; p.life -= dt;
        if (p.life <= 0) parts.splice(i, 1);
      }
    },
    clear() { parts.length = 0; flash = 0; shake = 0; },
    draw(ctx, cam) {
      for (const p of parts) {
        ctx.save();
        ctx.translate(p.x, p.y); ctx.rotate(p.a);
        ctx.globalAlpha = Math.min(1, p.life);
        ctx.fillStyle = p.c;
        ctx.fillRect(-p.r, -p.r * 0.4, p.r * 2, p.r * 0.8);
        ctx.restore();
      }
      if (flash > 0) {
        ctx.fillStyle = `rgba(255,255,255,${flash * 0.35})`;
        ctx.fillRect(0, 0, cam.W, cam.H);
      }
    },
  };
}
