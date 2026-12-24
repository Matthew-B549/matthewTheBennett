window.FZ = window.FZ || {};

(function (FZ) {
  // Render Schematic View: IEEE symbols + auto-routed orthogonal nets from the live netlist
  FZ.renderSchematicView = function (state, netlist, simState) {
    const components = state.components;
    const layers = { board: '', nets: '', comps: '', wires: '' };

    // Subtle schematic frame & title block
    layers.board = `
      <g>
        <rect x="40" y="30" width="960" height="620" fill="none" stroke="#334155" stroke-width="1.8"/>
        <rect x="46" y="36" width="948" height="608" fill="none" stroke="#1e293b" stroke-width="1"/>
        <rect x="740" y="592" width="254" height="52" fill="#0f172a" stroke="#334155" stroke-width="1.2"/>
        <text x="752" y="611" fill="#38bdf8" font-size="11" font-weight="700" font-family="monospace">${state.projectName || 'FRITZING STUDIO SCHEMATIC'}</text>
        <text x="752" y="627" fill="#94a3b8" font-size="9" font-family="monospace">Sheet 1/1 • Parts: ${components.length} • Nets: ${netlist.nets.length}</text>
        <text x="752" y="639" fill="#64748b" font-size="8" font-family="monospace">Synchronized from Breadboard Netlist</text>
      </g>
    `;

    // Build pin lookup in schematic coordinates
    const pinPosMap = new Map();
    components.forEach(comp => {
      const def = FZ.PARTS[comp.type];
      if (!def) return;
      def.pins.forEach(pin => {
        const pos = FZ.getPinWorldPos(comp, pin, 'schematic');
        pinPosMap.set(`${comp.id}:${pin.id}`, { ...pos, comp, pin });
      });
    });

    // Draw orthogonal net wires connecting all pins in each net
    const netColors = ['#38bdf8', '#4ade80', '#facc15', '#fb923c', '#c084fc', '#2dd4bf', '#f472b6'];
    let netSvg = '';

    netlist.nets.forEach((net, idx) => {
      const pts = [];
      net.pins.forEach(ref => {
        const p = pinPosMap.get(ref);
        if (p) pts.push(p);
      });
      if (pts.length < 2) return;

      const isGnd = net.name === 'GND';
      const isPwr = net.name === 'VCC' || net.name === '5V' || net.name === '9V';
      const color = isGnd ? '#64748b' : isPwr ? '#ef4444' : netColors[idx % netColors.length];

      // Minimum spanning chain for clean schematic routing
      const visited = [pts[0]];
      const remaining = pts.slice(1);
      while (remaining.length > 0) {
        let bestDist = Infinity, bestA = 0, bestB = 0;
        for (let i = 0; i < visited.length; i++) {
          for (let j = 0; j < remaining.length; j++) {
            const d = Math.hypot(visited[i].x - remaining[j].x, visited[i].y - remaining[j].y);
            if (d < bestDist) {
              bestDist = d;
              bestA = i;
              bestB = j;
            }
          }
        }
        const a = visited[bestA];
        const b = remaining[bestB];
        const midX = Math.round(((a.x + b.x) / 2) / 16) * 16;
        netSvg += `<path d="M ${a.x} ${a.y} L ${midX} ${a.y} L ${midX} ${b.y} L ${b.x} ${b.y}" fill="none" stroke="${color}" stroke-width="2" stroke-linejoin="round" opacity="0.9"/>`;
        if (visited.length > 1) {
          netSvg += `<circle cx="${a.x}" cy="${a.y}" r="3.2" fill="${color}"/>`;
        }
        visited.push(b);
        remaining.splice(bestB, 1);
      }

      // Label net near first point
      netSvg += `<text x="${pts[0].x + 6}" y="${pts[0].y - 6}" fill="${color}" font-size="8" font-family="monospace">${net.name}</text>`;
    });
    layers.nets = netSvg;

    // Render Schematic Symbols
    let compsSvg = '';
    components.forEach(comp => {
      const def = FZ.PARTS[comp.type];
      if (!def) return;
      const sx = comp.schX ?? comp.x;
      const sy = comp.schY ?? comp.y;
      const rot = comp.schRot || 0;
      const sel = state.selectedId === comp.id && state.selectedType === 'component';
      const bb = def.schBbox || def.bbox;
      compsSvg += `
        <g class="comp-group ${sel ? 'selected' : ''}" data-comp-id="${comp.id}" transform="translate(${sx},${sy}) rotate(${rot})">
          <rect class="selection-ring" x="${bb.x - 4}" y="${bb.y - 4}" width="${bb.w + 8}" height="${bb.h + 8}" rx="4" fill="transparent" stroke="transparent"/>
          ${def.renderSchematic(comp, simState)}
        </g>
      `;
    });
    layers.comps = compsSvg;

    return layers;
  };
})(window.FZ);
