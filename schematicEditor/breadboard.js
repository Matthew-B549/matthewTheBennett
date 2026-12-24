window.FZ = window.FZ || {};

(function (FZ) {
  const PITCH = FZ.PITCH || 16;

  // Breadboard origin aligned to PITCH grid
  const BB_ORIGIN = { x: 224, y: 288 };

  function buildBreadboardGeometry(cols) {
    const numCols = cols || 30;
    const holes = [];
    const holeMap = new Map(); // "x,y" -> hole
    const stripMap = new Map(); // stripId -> [holes]

    const addHole = (x, y, id, stripId, label) => {
      const h = { x, y, id, stripId, label };
      holes.push(h);
      holeMap.set(`${x},${y}`, h);
      if (!stripMap.has(stripId)) stripMap.set(stripId, []);
      stripMap.get(stripId).push(h);
    };

    const ox = BB_ORIGIN.x;
    const oy = BB_ORIGIN.y;

    // Power rails: grouped in blocks of 5 with 1-col visual skip every 5 holes (authentic breadboard)
    for (let c = 0; c < numCols; c++) {
      const x = ox + (c + 1) * PITCH;
      // Top rails (skip every 6th col visually for realistic groups of 5)
      if (c % 6 !== 5) {
        addHole(x, oy + 1 * PITCH, `t_neg_${c}`, 'rail_top_neg', `Top - (${c + 1})`);
        addHole(x, oy + 2 * PITCH, `t_pos_${c}`, 'rail_top_pos', `Top + (${c + 1})`);
        addHole(x, oy + 17 * PITCH, `b_pos_${c}`, 'rail_bot_pos', `Bot + (${c + 1})`);
        addHole(x, oy + 18 * PITCH, `b_neg_${c}`, 'rail_bot_neg', `Bot - (${c + 1})`);
      }

      // Top terminal strip: rows a, b, c, d, e (y = 4..8 * PITCH)
      const topLetters = ['a', 'b', 'c', 'd', 'e'];
      topLetters.forEach((ltr, r) => {
        addHole(x, oy + (4 + r) * PITCH, `col_${c + 1}_${ltr}`, `strip_top_${c + 1}`, `${c + 1}${ltr}`);
      });

      // Bottom terminal strip: rows f, g, h, i, j (y = 11..15 * PITCH)
      // Distance from row e (8) to row f (11) is 3*PITCH = 48px (matches DIP ICs & buttons!)
      const botLetters = ['f', 'g', 'h', 'i', 'j'];
      botLetters.forEach((ltr, r) => {
        addHole(x, oy + (11 + r) * PITCH, `col_${c + 1}_${ltr}`, `strip_bot_${c + 1}`, `${c + 1}${ltr}`);
      });
    }

    const width = (numCols + 2) * PITCH;
    const height = 20 * PITCH;
    return { ox, oy, width, height, numCols, holes, holeMap, stripMap };
  }

  FZ.buildBreadboardGeometry = buildBreadboardGeometry;

  FZ.findNearestBreadboardHole = function (geo, x, y, maxDist) {
    const tol = maxDist || 7;
    // Fast grid lookup first
    const gx = Math.round(x / PITCH) * PITCH;
    const gy = Math.round(y / PITCH) * PITCH;
    const exact = geo.holeMap.get(`${gx},${gy}`);
    if (exact && Math.hypot(exact.x - x, exact.y - y) <= tol) {
      return exact;
    }
    return null;
  };

  FZ.renderBreadboardBase = function (geo, highlightedStripId) {
    const { ox, oy, width, height, numCols, holes } = geo;
    const railStart = ox + PITCH - 4;
    const railEnd = ox + numCols * PITCH + 4;

    let labelsSvg = '';
    for (let c = 0; c < numCols; c++) {
      const colNum = c + 1;
      if (colNum === 1 || colNum % 5 === 0) {
        const x = ox + (c + 1) * PITCH;
        labelsSvg += `<text x="${x}" y="${oy + 3.45 * PITCH}" fill="#64748b" font-size="8" font-family="monospace" text-anchor="middle">${colNum}</text>`;
        labelsSvg += `<text x="${x}" y="${oy + 16.25 * PITCH}" fill="#64748b" font-size="8" font-family="monospace" text-anchor="middle">${colNum}</text>`;
      }
    }

    const rowLettersTop = ['a', 'b', 'c', 'd', 'e'];
    const rowLettersBot = ['f', 'g', 'h', 'i', 'j'];
    let rowLabels = '';
    rowLettersTop.forEach((l, i) => {
      const y = oy + (4 + i) * PITCH + 3;
      rowLabels += `<text x="${ox + 6}" y="${y}" fill="#64748b" font-size="8" font-family="monospace" text-anchor="middle">${l}</text>`;
      rowLabels += `<text x="${ox + width - 6}" y="${y}" fill="#64748b" font-size="8" font-family="monospace" text-anchor="middle">${l}</text>`;
    });
    rowLettersBot.forEach((l, i) => {
      const y = oy + (11 + i) * PITCH + 3;
      rowLabels += `<text x="${ox + 6}" y="${y}" fill="#64748b" font-size="8" font-family="monospace" text-anchor="middle">${l}</text>`;
      rowLabels += `<text x="${ox + width - 6}" y="${y}" fill="#64748b" font-size="8" font-family="monospace" text-anchor="middle">${l}</text>`;
    });

    const holesSvg = holes.map(h => {
      const isHi = highlightedStripId && h.stripId === highlightedStripId;
      return `<rect class="bb-hole ${isHi ? 'net-highlight' : ''}" data-hole-id="${h.id}" data-strip-id="${h.stripId}" data-hx="${h.x}" data-hy="${h.y}" x="${h.x - 3.3}" y="${h.y - 3.3}" width="6.6" height="6.6" rx="1.2" fill="${isHi ? '#4ade80' : '#1e293b'}" stroke="${isHi ? '#bbf7d0' : '#94a3b8'}" stroke-width="0.9"/>`;
    }).join('');

    return `
      <g class="breadboard-body" filter="url(#dropShadow)">
        <!-- Outer White Plastic Housing -->
        <rect x="${ox}" y="${oy}" width="${width}" height="${height}" rx="8" fill="#f1f5f9" stroke="#cbd5e1" stroke-width="2"/>
        <!-- Subtle inner bevel -->
        <rect x="${ox + 3}" y="${oy + 3}" width="${width - 6}" height="${height - 6}" rx="6" fill="none" stroke="#e2e8f0" stroke-width="1"/>
        <!-- Power Rail Lines -->
        <line x1="${railStart}" y1="${oy + 0.45 * PITCH}" x2="${railEnd}" y2="${oy + 0.45 * PITCH}" stroke="#2563eb" stroke-width="2"/>
        <line x1="${railStart}" y1="${oy + 2.55 * PITCH}" x2="${railEnd}" y2="${oy + 2.55 * PITCH}" stroke="#dc2626" stroke-width="2"/>
        <line x1="${railStart}" y1="${oy + 16.45 * PITCH}" x2="${railEnd}" y2="${oy + 16.45 * PITCH}" stroke="#dc2626" stroke-width="2"/>
        <line x1="${railStart}" y1="${oy + 18.55 * PITCH}" x2="${railEnd}" y2="${oy + 18.55 * PITCH}" stroke="#2563eb" stroke-width="2"/>
        <!-- Rail +/- labels -->
        <text x="${ox + 7}" y="${oy + 1.2 * PITCH}" fill="#2563eb" font-size="11" font-weight="700" text-anchor="middle">−</text>
        <text x="${ox + 7}" y="${oy + 2.2 * PITCH}" fill="#dc2626" font-size="10" font-weight="700" text-anchor="middle">+</text>
        <text x="${ox + 7}" y="${oy + 17.2 * PITCH}" fill="#dc2626" font-size="10" font-weight="700" text-anchor="middle">+</text>
        <text x="${ox + 7}" y="${oy + 18.2 * PITCH}" fill="#2563eb" font-size="11" font-weight="700" text-anchor="middle">−</text>
        <!-- Center Ravine -->
        <rect x="${ox + 4}" y="${oy + 9.05 * PITCH}" width="${width - 8}" height="${0.9 * PITCH}" rx="3" fill="#cbd5e1" stroke="#94a3b8" stroke-width="0.8"/>
        ${labelsSvg}
        ${rowLabels}
        ${holesSvg}
      </g>
    `;
  };

  // Build smooth SVG path for a wire given endpoints + optional waypoints + style
  FZ.buildWirePathD = function (points, style) {
    if (!points || points.length < 2) return '';
    if (style === 'straight' || points.length > 2 && style === 'ortho') {
      if (style === 'ortho') {
        // Manhattan routing through waypoints
        let d = `M ${points[0].x} ${points[0].y}`;
        for (let i = 1; i < points.length; i++) {
          const prev = points[i - 1];
          const curr = points[i];
          const midX = (prev.x + curr.x) / 2;
          d += ` L ${midX} ${prev.y} L ${midX} ${curr.y} L ${curr.x} ${curr.y}`;
        }
        return d;
      }
      return points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ');
    }
    if (style === 'ortho') {
      const a = points[0], b = points[1];
      const midX = (a.x + b.x) / 2;
      return `M ${a.x} ${a.y} L ${midX} ${a.y} L ${midX} ${b.y} L ${b.x} ${b.y}`;
    }
    // Curved jumper wire (default Fritzing look!)
    if (points.length === 2) {
      const a = points[0], b = points[1];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const dist = Math.hypot(dx, dy);
      const lift = Math.min(48, Math.max(12, dist * 0.22));
      const cx = (a.x + b.x) / 2;
      const cy = (a.y + b.y) / 2 - lift;
      return `M ${a.x} ${a.y} Q ${cx} ${cy} ${b.x} ${b.y}`;
    }
    // Smooth quadratic polyline through waypoints
    let d = `M ${points[0].x} ${points[0].y}`;
    for (let i = 1; i < points.length - 1; i++) {
      const xc = (points[i].x + points[i + 1].x) / 2;
      const yc = (points[i].y + points[i + 1].y) / 2;
      d += ` Q ${points[i].x} ${points[i].y} ${xc} ${yc}`;
    }
    const last = points[points.length - 1];
    d += ` L ${last.x} ${last.y}`;
    return d;
  };
})(window.FZ);
