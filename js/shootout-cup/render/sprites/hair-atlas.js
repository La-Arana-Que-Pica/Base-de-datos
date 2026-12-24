const decoded = new WeakMap();

// 0 = exterior, 1 = piel, 2 = vincha. Los demás niveles mezclan piel y pelo.
export function hairAtlas(look, view) {
  const source = look.normal?.views.atlas;
  if (!source) return null;
  if (!decoded.has(source)) decoded.set(source, {});
  const maps = decoded.get(source);
  if (!maps[view]) {
    const bytes = Uint8Array.from(atob(source[view]), c => c.charCodeAt(0));
    maps[view] = source.continuousTone ? new Uint16Array(bytes.buffer) : bytes;
  }
  const map = maps[view];
  const fixedCoverage = source.coverageView === view;
  const palette = [];
  function color(i) {
    if (i === 2) return [45,42,41];
    if (source.continuousTone) {
      if (i<3) return look.skin;
      const density = ((i-3)>>7)/255, light = ((i-3)%128)/127;
      return look.skin.map((skin,j) => {
        const hair = look.hair[j];
        return skin+density*(hair*(.79+.21*light)+(255-hair)*.32*light-skin);
      });
    }
    if (fixedCoverage && i >= 3) {
      const density = Math.floor((i-3)/15)/15;
      const light = ((i-3)%15)/14;
      return look.skin.map((skin,j) => {
        const hair = look.hair[j];
        const lit = hair*(.89+.11*light)+(255-hair)*.08*light;
        return skin+(lit-skin)*density;
      });
    }
    if (source.shading && i >= 128) {
      const light = (i-128)/127;
      return look.hair.map(c => c*(.74+.26*light)+(255-c)*.22*light);
    }
    if (source.shading && i >= 3) {
      return look.skin.map((c,j) => c+(look.hair[j]-c)*(i-3)/124);
    }
    const blend = Math.max(0,i-3)/252;
    return look.skin.map((skin,j) => skin+(look.hair[j]-skin)*blend);
  }
  return {map,color:i => palette[i] || (palette[i]=color(i)),size:source.size || 48,fixedCoverage,levels:source.continuousTone ? 128 : 15};
}

export function sampleHair(atlas,u,v,flip) {
  if (u<0 || u>1 || v<0 || v>1) return 0;
  const last = atlas.size-1;
  const x = Math.round(last*(flip ? 1-u : u));
  const row = atlas.size*Math.round(last*v);
  const strand = atlas.map[row+x];
  if (flip && atlas.fixedCoverage) {
    // La pose ya orienta el cuello y la oreja. La raya sólo cambia los mechones.
    const shape = atlas.map[row+Math.round(last*u)];
    if (shape < 3 || strand < 3) return shape;
    return shape-(shape-3)%atlas.levels+(strand-3)%atlas.levels;
  }
  return strand;
}
