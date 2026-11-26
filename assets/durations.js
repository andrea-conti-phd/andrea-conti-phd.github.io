(() => {
  'use strict';
  const example = document.querySelector('#duration-example');
  if (!example) return;
  const slider = example.querySelector('input');
  const valueLabel = example.querySelector('output');
  const chart = example.querySelector('svg');
  const summary = example.querySelector('#duration-summary');
  const minutes = 120;
  const prices = [0];
  let state = 17983863;
  function uniform() {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return (state + .5) / 4294967296;
  }
  for (let minute = 1; minute <= minutes; minute++) {
    const volatility = minute > 48 && minute <= 81 ? 3.5 : 1.45;
    const shock = Math.sqrt(-2 * Math.log(uniform())) * Math.cos(2 * Math.PI * uniform());
    prices.push(prices[minute - 1] + volatility * shock);
  }
  function add(type, attributes, label) {
    const element = document.createElementNS('http://www.w3.org/2000/svg', type);
    for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
    if (label !== undefined) element.textContent = label;
    chart.appendChild(element);
    return element;
  }
  function draw() {
    const threshold = Number(slider.value);
    valueLabel.textContent = threshold + ' pips';
    slider.setAttribute('aria-valuetext', threshold + ' pips');
    const events = [];
    let reference = prices[0];
    for (let minute = 1; minute <= minutes; minute++) {
      if (Math.abs(prices[minute] - reference) >= threshold) {
        events.push(minute);
        reference = prices[minute];
      }
    }
    const width = Math.round(chart.getBoundingClientRect().width);
    if (width < 1) return;
    const left = 30, right = width - 13, top = 25, bottom = 173;
    const low = Math.floor(Math.min(...prices) / 10) * 10;
    const high = Math.ceil(Math.max(...prices) / 10) * 10;
    const x = minute => left + minute * (right - left) / minutes;
    const y = price => bottom - (price - low) * (bottom - top) / (high - low);
    chart.replaceChildren();
    chart.setAttribute('viewBox', '0 0 ' + width + ' 210');
    add('text', {x: left, y: 13}, 'Change from opening rate (pips)');
    for (let price = low; price <= high; price += 10) {
      const ordinate = y(price);
      add('line', {x1: left, x2: right, y1: ordinate, y2: ordinate, stroke: price === 0 ? '#697984' : '#34424e'});
      add('text', {x: left - 5, y: ordinate + 3, 'text-anchor': 'end'}, price);
    }
    for (const minute of [0, 30, 60, 90, 120]) {
      add('text', {x: x(minute), y: bottom + 18, 'text-anchor': 'middle'}, minute);
    }
    add('text', {x: (left + right) / 2, y: 208, 'text-anchor': 'middle'}, 'Minutes');
    const points = prices.map((price, minute) => x(minute).toFixed(1) + ',' + y(price).toFixed(1)).join(' ');
    add('polyline', {points, fill: 'none', stroke: '#92c8c0', 'stroke-width': 1.75, 'stroke-linejoin': 'round'});
    for (const minute of events) {
      add('circle', {cx: x(minute), cy: y(prices[minute]), r: 3.7, fill: '#a9e4d0', stroke: '#0e141e', 'stroke-width': 1.2});
    }
    let message = events.length + (events.length === 1 ? ' event' : ' events') + ' in 120 minutes.';
    if (events.length >= 2) {
      const average = (events[events.length - 1] - events[0]) / (events.length - 1);
      message += ' The average time between events is ' + average.toFixed(1) + ' minutes.';
    }
    summary.textContent = message;
  }
  example.hidden = false;
  slider.addEventListener('input', draw);
  if ('ResizeObserver' in window) new ResizeObserver(draw).observe(chart);
  else window.addEventListener('resize', draw);
  draw();
})();
