(() => {
  'use strict';
  const root = document.getElementById('mc-atlas');
  const field = window.MonteCarloField;
  if (!root || !field) return;
  const plot = root.querySelector('.mc-plot');
  const canvas = plot.querySelector('.mc-field');
  const surfaceCanvas = plot.querySelector('.mc-surface');
  const haze = plot.querySelector('.mc-haze');
  const ink = canvas.getContext('2d'), mist = haze.getContext('2d'), surfaceInk = surfaceCanvas.getContext('2d');
  if (!ink || !mist || !surfaceInk) return;
  const overlay = plot.querySelector('.mc-overlay');
  const rail = root.querySelector('.mc-routes');
  const hint = rail.querySelector('.mc-hint');
  const transport = root.querySelector('.mc-transport');
  const play = root.querySelector('.mc-play'), playText = play.querySelector('span');
  const skip = root.querySelector('.mc-end'), resample = root.querySelector('.mc-new');
  const scrub = root.querySelector('.mc-scrub'), counter = root.querySelector('[data-step]');
  const status = root.querySelector('[role="status"]');
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const fine = window.matchMedia('(hover: hover) and (pointer: fine)');
  const routes = Array.from(rail.querySelectorAll('a'), link => ({
    link, color: getComputedStyle(link).color,
    quantile: Number(link.dataset.quantile), shape: link.dataset.shape
  }));
  const duration = 5700, steps = field.steps, ns = 'http://www.w3.org/2000/svg';
  let seed = field.initialSeed;
  let model, view, mesh, ratio, clip, ends, probe, probeCurve, probeLabel, probeDots;
  let progress = 0, playing = false, frame = null, lastTime = null, visible = true;
  let active = null, lastProbe = -1, lastSlice = -1, pendingPointer = null, pointerFrame = null;

  function svg(parent, tag, attrs = {}, text) {
    const el = document.createElementNS(ns, tag);
    for (const [name, value] of Object.entries(attrs)) el.setAttribute(name, value);
    if (text !== undefined) el.textContent = text;
    parent.appendChild(el);
    return el;
  }
  const clamp = (x, low = 0, high = 1) => Math.min(high, Math.max(low, x));
  const ease = x => { const t = clamp(x); return t * t * (3 - 2 * t); };
  const coords = p => p.x.toFixed(2) + ',' + p.y.toFixed(2);
  function line(points) { return 'M' + points.map(coords).join('L'); }
  function marker(parent, shape, color, size) {
    const g = svg(parent, 'g');
    svg(g, 'circle', {r: size * 2.9, fill: color, opacity: .12});
    const attrs = {fill: color, stroke: '#111823', 'stroke-width': 1.25};
    if (shape === 'diamond') svg(g, 'path', {...attrs, d: 'M0 ' + -size + 'L' + size + ' 0 0 ' + size + ' ' + -size + ' 0Z'});
    else if (shape === 'square') svg(g, 'rect', {...attrs, x: -size * .79, y: -size * .79, width: size * 1.58, height: size * 1.58, rx: .6});
    else svg(g, 'circle', {...attrs, r: size * .87});
    return g;
  }
  function move(node, p) { node.setAttribute('transform', 'translate(' + coords(p) + ')'); }

  function hideProbe() {
    lastProbe = -1;
    if (probe) probe.setAttribute('visibility', 'hidden');
  }
  function emphasize(route) {
    active = route;
    root.classList.toggle('mc-inspecting', Boolean(route));
    hideProbe();
    for (const item of routes) {
      if (!item.trace) continue;
      const dim = route && item !== route;
      item.trace.setAttribute('opacity', dim ? .26 : 1);
      item.leader.setAttribute('opacity', dim ? .26 : 1);
      item.core.setAttribute('stroke-width', item === route ? 2.9 : view.narrow ? 1.4 : 1.9);
      item.link.classList.toggle('is-active', item === route);
    }
  }
  function hover(link, route) {
    link.addEventListener('pointerenter', event => { if (event.pointerType !== 'touch') emphasize(route); });
    link.addEventListener('pointerleave', () => {
      if (route.link !== document.activeElement) emphasize(null);
    });
  }

  function drawRoutes() {
    overlay.replaceChildren();
    const defs = svg(overlay, 'defs');
    const mask = svg(defs, 'clipPath', {id: 'mc-curtain', clipPathUnits: 'userSpaceOnUse'});
    clip = svg(mask, 'polygon');
    const glow = svg(defs, 'radialGradient', {id: 'mc-origin-light'});
    svg(glow, 'stop', {offset: '0%', 'stop-color': '#e6fff3', 'stop-opacity': .89});
    svg(glow, 'stop', {offset: '15%', 'stop-color': '#a4ece0', 'stop-opacity': .63});
    svg(glow, 'stop', {offset: '48%', 'stop-color': '#78d2c5', 'stop-opacity': .21});
    svg(glow, 'stop', {offset: '100%', 'stop-color': '#76cabb', 'stop-opacity': 0});
    const trails = svg(overlay, 'g', {'clip-path': 'url(#mc-curtain)'});
    ends = svg(overlay, 'g');
    const tips = svg(overlay, 'g');
    const hits = svg(overlay, 'g', {'clip-path': 'url(#mc-curtain)'});
    const endHits = svg(overlay, 'g');
    const source = {x: view.originX, y: view.originY};
    svg(overlay, 'circle', {cx: source.x, cy: source.y, r: view.narrow ? 15 : 28, fill: 'url(#mc-origin-light)'});
    svg(overlay, 'circle', {cx: source.x, cy: source.y, r: view.narrow ? 2 : 2.8, fill: '#ecfff3'});
    const terminal = routes.map(r => field.project(view, steps, r.path.values[steps]));
    const centers = terminal.map(p => p.y);
    const lower = view.immersive ? view.height * .92 : Math.min(view.height * .86, root.querySelector('.mc-dock').offsetTop - 27);
    const gap = Math.min(view.shallow ? 51 : view.narrow ? 66 : 93, Math.max(44, view.height * .087));
    const hintGap = view.shallow ? 33 : view.narrow ? 40 : 49;
    centers[0] = Math.max(centers[0], view.height * (view.immersive ? .17 : view.narrow && !view.shallow ? .37 : .22), view.shallow ? 95 : 0);
    if (view.narrow && !view.shallow && !view.immersive) {
      const intro = root.querySelector('.mc-intro');
      centers[0] = Math.max(centers[0], intro.offsetTop + intro.offsetHeight + hintGap + 10);
    }
    for (let i = 1; i < centers.length; i++) centers[i] = Math.max(centers[i], centers[i - 1] + gap);
    centers[2] = Math.min(lower, centers[2]);
    for (let i = centers.length - 2; i >= 0; i--) centers[i] = Math.min(centers[i], centers[i + 1] - gap);
    hint.style.setProperty('--hint-y', (centers[0] - hintGap) + 'px');
    routes.forEach((route, i) => {
      const end = terminal[i], center = centers[i];
      route.link.style.setProperty('--link-y', center + 'px');
      const positions = Array.from(route.path.values, (value, t) => field.project(view, t, value));
      const d = line(positions);
      const railX = view.rail - (view.narrow ? 4 : 8), dx = railX - end.x;
      const connector = 'M' + coords(end) + 'C' + coords({x:end.x + dx * .5,y:end.y}) + ' ' + coords({x:railX - dx * .35,y:center}) + ' ' + coords({x:railX,y:center});
      route.trace = svg(trails, 'g', {fill:'none', 'stroke-linecap':'round', 'stroke-linejoin':'round'});
      svg(route.trace, 'path', {d, stroke:route.color, 'stroke-width':6, opacity:.105});
      svg(route.trace, 'path', {d, stroke:'#0a101b', 'stroke-width':3.4, opacity:.58});
      route.core = svg(route.trace, 'path', {d, stroke:route.color, 'stroke-width':1.9});
      route.leader = svg(ends, 'g');
      svg(route.leader, 'path', {d:connector, fill:'none', stroke:route.color, opacity:.78, 'stroke-width':1});
      route.tip = marker(tips, route.shape, route.color, view.narrow ? 3.7 : 4.8);
      const hit = svg(hits, 'a', {href:route.link.getAttribute('href'), tabindex:-1, 'aria-label':route.link.textContent.trim()});
      svg(hit, 'path', {d, class:'mc-hit'});
      const endHit = svg(endHits, 'a', {href:route.link.getAttribute('href'), tabindex:-1, 'aria-label':route.link.textContent.trim()});
      svg(endHit, 'path', {d:connector, class:'mc-hit'});
      svg(endHit, 'circle', {cx:end.x, cy:end.y, r:12, class:'mc-end-hit'});
      hover(hit, route);
      hover(endHit, route);
    });
    probe = svg(overlay, 'g', {'pointer-events':'none', visibility:'hidden'});
    probeCurve = svg(probe, 'path', {fill:'none', stroke:'#effff9', opacity:.8, 'stroke-width':1.25});
    probeDots = routes.map(r => svg(probe, 'circle', {r:view.narrow ? 2.3 : 3.3, fill:r.color, stroke:'#101722', 'stroke-width':1}));
    probeLabel = svg(probe, 'text', {fill:'#d4dfdf', 'font-family':'monospace', 'font-size':12});
    emphasize(active);
  }

  function layout(force = false) {
    const width = Math.round(plot.clientWidth), height = Math.round(plot.clientHeight);
    if (!width || !height || !model) return;
    const railX = Math.round(rail.getBoundingClientRect().left - plot.getBoundingClientRect().left);
    const dpr = Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(4500000 / (width * height)));
    if (!force && view && width === view.width && height === view.height && railX === view.rail && dpr === ratio) return;
    ratio = dpr;
    view = field.layout(width, height, railX, model, routes.map(r => r.path), document.body.classList.contains('immersive-view'));
    mesh = field.surface(model, view);
    canvas.width = Math.round(width * ratio); canvas.height = Math.round(height * ratio);
    ink.setTransform(canvas.width / width, 0, 0, canvas.height / height, 0, 0);
    surfaceCanvas.width = canvas.width; surfaceCanvas.height = canvas.height;
    surfaceInk.setTransform(canvas.width / width, 0, 0, canvas.height / height, 0, 0);
    field.paintTrajectories(ink, model, view);
    field.paintSurface(surfaceInk, model, view, mesh);
    lastSlice = mesh.length - 1;
    haze.width = Math.ceil(width * .65); haze.height = Math.ceil(height * .65);
    mist.drawImage(canvas, 0, 0, haze.width, haze.height);
    mist.drawImage(surfaceCanvas, 0, 0, haze.width, haze.height);
    overlay.setAttribute('viewBox', '0 0 ' + width + ' ' + height);
    drawRoutes();
    paint();
  }

  function paint() {
    if (!view) return;
    const pos = progress * steps, step = Math.min(steps, Math.floor(pos)), next = Math.min(steps, step + 1);
    const baseline = view.originX + (view.end - view.originX) * progress;
    const extra = progress >= 1 ? 8 : 1;
    const upper = baseline + view.originY * view.shear + extra;
    const lower = baseline + (view.originY - view.height) * view.shear + extra;
    canvas.style.clipPath = 'polygon(0 0,' + upper + 'px 0,' + lower + 'px 100%,0 100%)';
    clip.setAttribute('points', '-4,-4 ' + (upper + 3) + ',-4 ' + (lower + 3) + ',' + (view.height + 4) + ' -4,' + (view.height + 4));
    const strength = active ? 1 : ease((progress - .36) / .32);
    const leaders = ease((progress - .88) / .12);
    const slice = Math.floor(progress * (mesh.length - 1));
    if (slice !== lastSlice) {
      surfaceInk.clearRect(0, 0, view.width, view.height);
      field.paintSurface(surfaceInk, model, view, mesh, slice);
      lastSlice = slice;
    }
    for (const route of routes) {
      const value = route.path.values[step] + (route.path.values[next] - route.path.values[step]) * (pos - step);
      move(route.tip, field.project(view, pos, value));
      route.tip.setAttribute('opacity', strength);
      route.trace.style.visibility = strength === 0 ? 'hidden' : 'visible';
      route.trace.style.strokeOpacity = strength;
    }
    ends.setAttribute('opacity', leaders);
    root.classList.toggle('mc-on-links', progress >= .995);
    scrub.value = String(step);
    scrub.style.setProperty('--progress', (progress * 100).toFixed(2) + '%');
    scrub.setAttribute('aria-valuetext', step + ' of ' + steps);
    counter.textContent = String(step).padStart(3, '0');
  }

  function chrome() {
    const settled = progress >= 1;
    root.classList.toggle('mc-playing', playing);
    root.classList.toggle('mc-settled', !playing && settled);
    root.classList.toggle('mc-paused', !playing && !settled);
    const verb = playing ? 'Pause' : settled ? 'Replay' : 'Resume';
    playText.textContent = verb;
    play.setAttribute('aria-label', verb + ' the simulation');
    skip.disabled = settled;
  }
  function stopFrame() {
    if (frame !== null) cancelAnimationFrame(frame);
    frame = null; lastTime = null;
  }
  function schedule() {
    if (playing && visible && !document.hidden && frame === null) frame = requestAnimationFrame(tick);
  }
  function tick(now) {
    frame = null;
    if (lastTime !== null) progress = Math.min(1, progress + Math.max(0, now - lastTime) / duration);
    lastTime = now;
    paint();
    if (progress >= 1) {
      playing = false; lastTime = null; chrome();
      status.textContent = 'Simulation complete. Select a path to open its section.';
    } else schedule();
  }
  function seek(step, announce = false) {
    stopFrame(); hideProbe();
    progress = clamp(step / steps); playing = false;
    paint(); chrome();
    if (announce) status.textContent = 'Simulation complete. Select a path to open its section.';
  }
  function newRun(first) {
    stopFrame(); hideProbe(); active = null;
    if (!first) {
      const number = new Uint32Array(1);
      if (window.crypto && crypto.getRandomValues) crypto.getRandomValues(number);
      else number[0] = Math.floor(Math.random() * 4294967296);
      seed = number[0] === seed ? (seed + 1) >>> 0 : number[0];
    }
    model = field.simulate(seed);
    for (const route of routes) route.path = model.ranked[Math.round((field.count - 1) * route.quantile)];
    progress = motion.matches ? 1 : 0; playing = !motion.matches;
    layout(true); chrome(); schedule();
    status.textContent = playing ? 'Simulating ' + field.count + ' paths. Use the timeline or choose a section.' : 'The complete simulation is displayed.';
  }

  function inspectPointer() {
    pointerFrame = null;
    if (!pendingPointer || active || progress < 1 || !fine.matches) { hideProbe(); return; }
    const {x, y} = pendingPointer;
    // Pick the closest projected mesh section, including the raised density ridge.
    let nearest = Infinity, index = 0;
    for (let s = 1; s < mesh.length; s++) {
      const row = mesh[s];
      for (let k = 1; k < row.length; k++) {
        const a = row[k - 1], b = row[k], dx = b.x - a.x, dy = b.y - a.y;
        const u = clamp(((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy || 1));
        const distance = (a.x + u * dx - x) ** 2 + (a.y + u * dy - y) ** 2;
        if (distance < nearest) { nearest = distance; index = s; }
      }
    }
    if (nearest > 32 ** 2) {
      const fraction = (x - view.originX - (view.originY - y) * view.shear) / (view.end - view.originX);
      if (fraction <= .025 || fraction >= .996) { hideProbe(); return; }
      index = Math.round(fraction * (mesh.length - 1));
    }
    const slice = mesh[index], step = model.slices[index].step;
    const points = routes.map(r => field.project(view, step, r.path.values[step]));
    const top = Math.min(...slice.map(p => p.y)), bottom = Math.max(...points.map(p => p.y), ...slice.map(p => p.y));
    if (y < top - 34 || y > bottom + 34) { hideProbe(); return; }
    if (lastProbe === index) return;
    lastProbe = index;
    probeCurve.setAttribute('d', line(slice));
    points.forEach((p, i) => { probeDots[i].setAttribute('cx', p.x); probeDots[i].setAttribute('cy', p.y); });
    const label = points.reduce((lowest,p) => p.y > lowest.y ? p : lowest);
    probeLabel.setAttribute('x', label.x + 10); probeLabel.setAttribute('y', label.y + 21);
    probeLabel.textContent = 't = ' + step;
    probe.setAttribute('visibility', 'visible');
  }
  for (const r of routes) {
    r.link.addEventListener('focus', () => emphasize(r));
    r.link.addEventListener('blur', () => emphasize(null));
    hover(r.link, r);
  }
  root.addEventListener('pointermove', event => {
    if (!fine.matches || event.pointerType === 'touch' || !view) return;
    if (event.target.closest('button,input,a,nav,.mc-dock')) { pendingPointer = null; hideProbe(); return; }
    const rect = plot.getBoundingClientRect();
    pendingPointer = {x:event.clientX - rect.left, y:event.clientY - rect.top};
    if (pointerFrame === null) pointerFrame = requestAnimationFrame(inspectPointer);
  }, {passive:true});
  root.addEventListener('pointerleave', () => { pendingPointer = null; hideProbe(); });
  play.addEventListener('click', () => {
    stopFrame(); hideProbe();
    if (playing) { playing = false; status.textContent = 'Simulation paused.'; }
    else {
      if (progress >= 1) progress = 0;
      playing = true;
      status.textContent = 'Simulation running.';
    }
    paint(); chrome(); schedule();
  });
  skip.addEventListener('click', () => seek(steps, true));
  resample.addEventListener('click', () => newRun(false));
  scrub.addEventListener('input', () => seek(Number(scrub.value)));
  document.addEventListener('visibilitychange', () => { if (document.hidden) stopFrame(); else schedule(); });
  const adjustMotion = () => { if (motion.matches) seek(steps); };
  if (motion.addEventListener) motion.addEventListener('change', adjustMotion);
  else if (motion.addListener) motion.addListener(adjustMotion);
  root.querySelector('.mc-size').textContent = field.count + ' paths';
  scrub.max = String(steps);
  transport.hidden = false; resample.hidden = false;
  newRun(true); root.classList.add('mc-enhanced');
  document.addEventListener('atlasviewchange', () => layout(true));
  if ('ResizeObserver' in window) new ResizeObserver(() => layout()).observe(plot);
  else window.addEventListener('resize', () => layout());
  if ('IntersectionObserver' in window) new IntersectionObserver(entries => {
    visible = entries[0].isIntersecting;
    if (visible) schedule(); else stopFrame();
  }).observe(root);
})();
