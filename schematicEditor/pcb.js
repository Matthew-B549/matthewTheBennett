window.FZ = window.FZ || {};

(function (FZ) {
  const SOLDER_MASKS = {
    green: { fill: '#14532d', border: '#22c55e', inner: '#166534' },
    blue: { fill: '#1e3a8a', border: '#3b82f6', inner: '#1d4ed8' },
    black: { fill: '#18181b', border: '#52525b', inner: '#27272a' },
    purple: { fill: '#4c1d95', border: '#a855f7', inner: '#5b21b6' },
    red: { fill: '#7f1d1d', border: '#ef4444', inner: '#991b1b' },
  };
  FZ.SOLDER_MASKS = SOLDER_MASKS;

  // Render PCB View: Solder mask board, footprints, ratsnest airwires, and copper traces
  FZ.renderPCBView = function (state, netlist) {
    const pcb = state.pcb || { x: 160, y: 110, width: 560, height: 380, color: 'green', traces: [] };
    const mask = SOLDER_MASKS[pcb.color] || SOLDER_MASKS.green;

    const layers = { board: '', nets: '', comps: '', wires: '' };

    // PCB Substrate + Mounting Holes + Silkscreen border
    layers.board = `
      <g filter="url(#dropShadow)">
        <rect x="${pcb.x}" y="${pcb.y}" width="${pcb.width}" height="${pcb.height}" rx="8" fill="${mask.fill}" stroke="${mask.border}" stroke-width="2.2"/>
        <rect x="${pcb.x + 6}" y="${pcb.y + 6}" width="${pcb.width - 12}" height="${pcb.height - 12}" rx="4" fill="none" stroke="rgba(255,255,255,0.22)" stroke-width="1"/>
        <!-- Corner mounting holes -->
        ${[
          [pcb.x + 16, pcb.y + 16],
          [pcb.x + pcb.width - 16, pcb.y + 16],
          [pcb.x + 16, pcb.y + pcb.height - 16],
          [pcb.x + pcb.width - 16, pcb.y + pcb.height - 16],
        ].map(([mx, my]) => `
          <circle cx="${mx}" cy="${my}" r="7" fill="#d97706" stroke="#fbbf24" stroke-width="1"/>
          <circle cx="${mx}" cy="${my}" r="4.2" fill="#090d16"/>
        `).join('')}
        <text x="${pcb.x + 32}" y="${pcb.y + pcb.height - 12}" fill="rgba(255,255,255,0.65)" font-size="9" font-family="monospace">${state.projectName || 'FRITZING STUDIO PCB'} • ${(pcb.width / 6.3).toFixed(0)}×${(pcb.height / 6.3).toFixed(0)} mm • 2-Layer FR4</text>
      </g>
    `;

    // Collect PCB pin coordinates
    const pinPosMap = new Map();
    state.components.forEach(comp => {
      const def = FZ.PARTS[comp.type];
      if (!def) return;
      def.pins.forEach(pin => {
        const pos = FZ.getPinWorldPos(comp, pin, 'pcb');
        pinPosMap.set(`${comp.id}:${pin.id}`, { ...pos, comp, pin });
      });
    });

    // Ratsnest Airwires (thin yellow dashed lines showing unrouted net connections)
    let ratsnestSvg = '';
    netlist.nets.forEach(net => {
      const pts = [];
      net.pins.forEach(ref => {
        const p = pinPosMap.get(ref);
        if (p) pts.push(p);
      });
      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i], b = pts[i + 1];
        // Check if already routed by a trace connecting these endpoints
        const routed = (pcb.traces || []).some(t => {
          const t0 = t.points[0];
          const t1 = t.points[t.points.length - 1];
          const match1 = Math.hypot(t0.x - a.x, t0.y - a.y) < 6 && Math.hypot(t1.x - b.x, t1.y - b.y) < 6;
          const match2 = Math.hypot(t0.x - b.x, t0.y - b.y) < 6 && Math.hypot(t1.x - a.x, t1.y - a.y) < 6;
          return match1 || match2;
        });
        if (!routed) {
          ratsnestSvg += `<line x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}" stroke="#facc15" stroke-width="1.1" stroke-dasharray="4 3" opacity="0.72"/>`;
        }
      }
    });
    layers.nets = ratsnestSvg;

    // Copper Traces (Bottom first, then Top)
    let tracesSvg = '';
    const traces = pcb.traces || [];
    ['bottom', 'top'].forEach(layerName => {
      traces.filter(t => (t.layer || 'top') === layerName).forEach(t => {
        const color = layerName === 'bottom' ? '#38bdf8' : '#f87171';
        const d = t.points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ');
        const sel = state.selectedId === t.id && state.selectedType === 'trace';
        tracesSvg += `
          <path class="wire-path ${sel ? 'selected' : ''}" data-trace-id="${t.id}" d="${d}" fill="none" stroke="${color}" stroke-width="${t.width || 3.4}" stroke-linecap="round" stroke-linejoin="round" opacity="0.88"/>
        `;
      });
    });
    layers.wires = tracesSvg;

    // Component Footprints + Interactive Pin Hit Targets
    let compsSvg = '';
    state.components.forEach(comp => {
      const def = FZ.PARTS[comp.type];
      if (!def) return;
      const px = comp.pcbX ?? comp.x;
      const py = comp.pcbY ?? comp.y;
      const rot = comp.pcbRot || 0;
      const sel = state.selectedId === comp.id && state.selectedType === 'component';
      const bb = def.pcbBbox || def.bbox;
      const pinHits = def.pins.map(pin => `
        <circle class="pin-hit" data-comp-id="${comp.id}" data-pin-id="${pin.id}" cx="${pin.pcbX}" cy="${pin.pcbY}" r="6.5">
          <title>${comp.designator}.${pin.name}</title>
        </circle>
      `).join('');

      compsSvg += `
        <g class="comp-group ${sel ? 'selected' : ''}" data-comp-id="${comp.id}" transform="translate(${px},${py}) rotate(${rot})">
          <rect class="selection-ring" x="${bb.x - 4}" y="${bb.y - 4}" width="${bb.w + 8}" height="${bb.h + 8}" rx="4" fill="transparent" stroke="transparent"/>
          ${def.renderPCB(comp)}
          ${pinHits}
        </g>
      `;
    });
    layers.comps = compsSvg;

    return layers;
  };

  // Simple 45-degree / Manhattan PCB Autorouter for all unrouted ratsnest connections
  FZ.autoroutePCB = function (state, netlist) {
    const pcb = state.pcb;
    const pinPosMap = new Map();
    state.components.forEach(comp => {
      const def = FZ.PARTS[comp.type];
      if (!def) return;
      def.pins.forEach(pin => {
        pinPosMap.set(`${comp.id}:${pin.id}`, FZ.getPinWorldPos(comp, pin, 'pcb'));
      });
    });

    let added = 0;
    netlist.nets.forEach((net, netIdx) => {
      const pts = [];
      net.pins.forEach(ref => {
        const p = pinPosMap.get(ref);
        if (p) pts.push(p);
      });
      const layer = netIdx % 2 === 0 ? 'top' : 'bottom';
      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i], b = pts[i + 1];
        const exists = pcb.traces.some(t => {
          const t0 = t.points[0], t1 = t.points[t.points.length - 1];
          return (Math.hypot(t0.x - a.x, t0.y - a.y) < 6 && Math.hypot(t1.x - b.x, t1.y - b.y) < 6) ||
                 (Math.hypot(t0.x - b.x, t0.y - b.y) < 6 && Math.hypot(t1.x - a.x, t1.y - a.y) < 6);
        });
        if (exists) continue;
        // Clean 45-degree chamfered route
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const offset = ((netIdx % 5) - 2) * 8;
        let points;
        if (Math.abs(dx) < 4 || Math.abs(dy) < 4) {
          points = [{ x: a.x, y: a.y }, { x: b.x, y: b.y }];
        } else {
          const midX = a.x + dx * 0.5 + offset;
          points = [
            { x: a.x, y: a.y },
            { x: midX, y: a.y },
            { x: midX, y: b.y },
            { x: b.x, y: b.y },
          ];
        }
        pcb.traces.push({
          id: 'tr_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
          layer,
          width: net.name === 'GND' || net.name === 'VCC' || net.name === '5V' ? 4.5 : 3.2,
          points,
        });
        added++;
      }
    });
    return added;
  };

  // Basic Design Rule Check (DRC)
  FZ.runPCBDRC = function (state, netlist) {
    const pcb = state.pcb;
    const issues = [];
    // 1. Check components outside board outline
    state.components.forEach(comp => {
      const def = FZ.PARTS[comp.type];
      if (!def) return;
      def.pins.forEach(pin => {
        const p = FZ.getPinWorldPos(comp, pin, 'pcb');
        if (p.x < pcb.x + 4 || p.x > pcb.x + pcb.width - 4 || p.y < pcb.y + 4 || p.y > pcb.y + pcb.height - 4) {
          issues.push({ severity: 'WARN', msg: `${comp.designator}.${pin.name} is outside PCB outline.` });
        }
      });
    });

    // 2. Check unrouted ratsnest connections
    const pinPosMap = new Map();
    state.components.forEach(comp => {
      const def = FZ.PARTS[comp.type];
      if (!def) return;
      def.pins.forEach(pin => pinPosMap.set(`${comp.id}:${pin.id}`, FZ.getPinWorldPos(comp, pin, 'pcb')));
    });

    let unrouted = 0;
    netlist.nets.forEach(net => {
      const pts = net.pins.map(r => pinPosMap.get(r)).filter(Boolean);
      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i], b = pts[i + 1];
        const routed = (pcb.traces || []).some(t => {
          const t0 = t.points[0], t1 = t.points[t.points.length - 1];
          return (Math.hypot(t0.x - a.x, t0.y - a.y) < 6 && Math.hypot(t1.x - b.x, t1.y - b.y) < 6) ||
                 (Math.hypot(t0.x - b.x, t0.y - b.y) < 6 && Math.hypot(t1.x - a.x, t1.y - a.y) < 6);
        });
        if (!routed) unrouted++;
      }
    });
    if (unrouted > 0) {
      issues.push({ severity: 'ERROR', msg: `${unrouted} unrouted ratsnest connection(s) remaining.` });
    }
    if (issues.length === 0) {
      issues.push({ severity: 'PASS', msg: 'All DRC checks passed! Zero unrouted nets and all pads inside board outline.' });
    }
    return issues;
  };
})(window.FZ);
