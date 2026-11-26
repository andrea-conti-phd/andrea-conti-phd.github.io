// Arithmetic Brownian paths and the cross-sectional density of the same sample.
(() => {
  'use strict';
  const count = 180, steps = 500, initialSeed = 673119;
  const drift = 80, volatility = 1850, sliceStride = 5, intervals = 34;

  function gaussian(seed) {
    let state = seed >>> 0, spare = null;
    function uniform() {
      state = (state + 0x6D2B79F5) >>> 0;
      let z = Math.imul(state ^ (state >>> 15), state | 1);
      z ^= z + Math.imul(z ^ (z >>> 7), z | 61);
      return (((z ^ (z >>> 14)) >>> 0) + .5) / 4294967296;
    }
    return () => {
      if (spare !== null) { const value = spare; spare = null; return value; }
      const radius = Math.sqrt(-2 * Math.log(uniform()));
      const angle = 2 * Math.PI * uniform();
      spare = radius * Math.sin(angle);
      return radius * Math.cos(angle);
    };
  }

  function densitySlices(paths) {
    const slices = [];
    for (let step = 0; step <= steps; step += sliceStride) {
      const sorted = paths.map(path => path.values[step]).sort((a, b) => a - b);
      const bandwidth = Math.max(2500, .31 * volatility * Math.sqrt(step));
      const values = [], density = [];
      for (let k = 0; k <= intervals; k++) {
        const rank = (.012 + .976 * k / intervals) * (count - 1);
        const lo = Math.floor(rank), mix = rank - lo;
        const v = sorted[lo] + mix * (sorted[Math.min(lo + 1, count - 1)] - sorted[lo]);
        values.push(v);
        let sum = 0;
        for (const sample of sorted) {
          const z = (sample - v) / bandwidth;
          sum += Math.exp(-.5 * z * z);
        }
        density.push(sum);
      }
      const peak = Math.max(...density);
      slices.push({ step, values, density: density.map(value => value / peak) });
    }
    return slices;
  }

  function simulate(seed) {
    const normal = gaussian(seed);
    const paths = [];
    let low = 0, high = 0;
    for (let i = 0; i < count; i++) {
      const values = new Float64Array(steps + 1);
      for (let t = 1; t <= steps; t++) {
        values[t] = values[t - 1] + drift + volatility * normal();
        low = Math.min(low, values[t]);
        high = Math.max(high, values[t]);
      }
      paths.push({values, index: i, rank: 0});
    }
    const ranked = paths.slice().sort((a, b) => a.values[steps] - b.values[steps]);
    ranked.forEach((path, i) => { path.rank = i / (count - 1); });
    return { paths, ranked, low, high, slices: densitySlices(paths) };
  }

  // A base-plane time slice projects onto a slanted line. Its relief shows the relative
  // density within that time slice; the three navigable walks lie on the base plane.
  function layout(width, height, rail, simulation, selected, immersive = false) {
    const narrow = width < 700;
    const shallow = height < 490 && width >= 540;
    const top = height * (immersive ? .075 : shallow ? .16 : narrow ? .28 : .17);
    const bottom = height * (immersive ? .94 : shallow ? .83 : narrow ? .805 : .88);
    const unit = (bottom - top) / (simulation.high - simulation.low);
    const originY = bottom + simulation.low * unit;
    const shear = width / height * (narrow ? .20 : .32);
    const originX = width * (immersive ? .015 : narrow ? .028 : .047);
    const endpointShear = Math.max(0, ...selected.map(path => path.values[steps] * unit * shear));
    const end = rail - Math.max(narrow ? 11 : 19, width * .018) - endpointShear;
    const relief = height * (immersive ? .195 : narrow ? .135 : .17);
    return {width, height, originY, originX, unit, shear, relief, end, rail, narrow, shallow, immersive};
  }

  function project(view, step, value, relativeDensity = 0) {
    const fraction = step / steps;
    const outcome = value * view.unit;
    const height = relativeDensity * view.relief * Math.sqrt(fraction);
    return {
      x: view.originX + (view.end - view.originX) * fraction + outcome * view.shear - height * view.width / view.height * .51,
      y: view.originY - outcome - height
    };
  }

  const colors = [[78, 184, 164], [111, 215, 200], [98, 169, 202], [133, 153, 220], [166, 149, 219], [197, 175, 232]];
  function tone(rank, alpha) {
    const segment = Math.max(0, Math.min(1, rank)) * (colors.length - 1);
    const index = Math.min(colors.length - 2, Math.floor(segment));
    const rgb = colors[index].map((value, i) => Math.round(value + (colors[index + 1][i] - value) * (segment - index)));
    return 'rgba(' + rgb.join(',') + ',' + alpha + ')';
  }

  function surface(simulation, view) {
    const slices = simulation.slices;
    return slices.map((slice, s) => {
      const previous = slices[Math.max(0, s - 1)], next = slices[Math.min(slices.length - 1, s + 1)];
      return slice.values.map((v, k) => {
        if (s === 0 || s === slices.length - 1) return project(view, slice.step, v, slice.density[k]);
        const smoothed = .2 * previous.values[k] + .6 * v + .2 * next.values[k];
        const height = .2 * previous.density[k] + .6 * slice.density[k] + .2 * next.density[k];
        return project(view, slice.step, smoothed, height);
      });
    });
  }

  function polyline(ctx, points) {
    ctx.beginPath();
    ctx.moveTo(points[0].x, points[0].y);
    for (let i = 1; i < points.length; i++) ctx.lineTo(points[i].x, points[i].y);
  }

  function paintTrajectories(ctx, simulation, view) {
    const {width, height, narrow} = view;
    ctx.save();
    ctx.clearRect(0, 0, width, height);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    // The 180 underlying sample paths remain visible below the density surface.
    for (const path of simulation.paths) {
      ctx.beginPath();
      ctx.moveTo(view.originX, view.originY);
      for (let t = 1; t <= steps; t++) {
        const p = project(view, t, path.values[t]);
        ctx.lineTo(p.x, p.y);
      }
      ctx.strokeStyle = tone(path.rank, .14 + .145 * ((path.index * 19) % 17) / 16);
      ctx.lineWidth = narrow ? .56 : .73;
      ctx.stroke();
      const end = project(view, steps, path.values[steps]);
      ctx.fillStyle = tone(path.rank, .52);
      ctx.beginPath();
      ctx.arc(end.x, end.y, narrow ? .85 : 1.1, 0, 2 * Math.PI);
      ctx.fill();
    }

    // A sparse set of real sample points gives a sense of depth at full scale.
    for (let i = 0; i < simulation.paths.length; i += 2) {
      const path = simulation.paths[i];
      const t = 28 + (i * 83) % 467;
      const point = project(view, t, path.values[t]);
      ctx.fillStyle = tone(path.rank, .68);
      ctx.beginPath();
      ctx.arc(point.x, point.y, narrow ? .8 : 1.25, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function paintSurface(ctx, simulation, view, fullMesh, last = fullMesh.length - 1) {
    if (last < 1) return;
    const mesh = last === fullMesh.length - 1 ? fullMesh : fullMesh.slice(0, last + 1);
    const {width} = view;
    const terminal = simulation.slices[last];
    const section = terminal.values.map(value => project(view, terminal.step, value));
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    // Translucent ribbons connect equal empirical quantiles across time.
    for (let k = 0; k < intervals; k++) {
      const q = k / intervals;
      const band = mesh.map(row => row[k]).concat(mesh.map(row => row[k + 1]).reverse());
      polyline(ctx, band);
      ctx.closePath();
      const paint = ctx.createLinearGradient(view.originX, 0, width, 0);
      paint.addColorStop(0, tone(q, .24));
      paint.addColorStop(.6, tone(q, .205));
      paint.addColorStop(1, tone(q, .14));
      ctx.fillStyle = paint;
      ctx.fill();
    }
    const face = mesh[last].concat(section.slice().reverse());
    polyline(ctx, face);
    ctx.closePath();
    ctx.fillStyle = 'rgba(123,162,200,.10)';
    ctx.fill();

    // Time sections and long contour lines make the density relief legible.
    for (let s = 2; s <= last; s += 2) {
      polyline(ctx, mesh[s]);
      ctx.lineWidth = s % 10 === 0 ? .92 : .58;
      ctx.strokeStyle = s === last ? 'rgba(193,223,245,.74)' : s % 10 === 0 ? 'rgba(170,209,230,.43)' : 'rgba(143,191,208,.24)';
      ctx.stroke();
    }
    for (let k = 0; k <= intervals; k++) {
      polyline(ctx, mesh.map(row => row[k]));
      ctx.strokeStyle = tone(k / intervals, k % 4 === 0 ? .69 : .42);
      ctx.lineWidth = k % 4 === 0 ? .97 : .64;
      ctx.stroke();
    }
    for (let k = 0; k <= intervals; k += 2) {
      polyline(ctx, [section[k], mesh[last][k]]);
      ctx.strokeStyle = tone(k / intervals, .25);
      ctx.lineWidth = .7;
      ctx.stroke();
    }
    ctx.restore();
  }

  function paintField(ctx, simulation, view, mesh) {
    paintTrajectories(ctx, simulation, view);
    paintSurface(ctx, simulation, view, mesh);
  }

  const api = {count, steps, initialSeed, simulate, layout, project, tone, surface, paintTrajectories, paintSurface, paintField};
  if (typeof module === 'object' && module.exports) module.exports = api;
  else window.MonteCarloField = api;
})();
