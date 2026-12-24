window.FZ = window.FZ || {};

(function (FZ) {
  const PITCH = 16; // 0.1 inch = 16px
  FZ.PITCH = PITCH;

  // Parse human resistance strings like "220", "220 Ω", "4.7k", "10 kΩ", "1M" -> ohms number
  function parseOhms(str) {
    if (typeof str === 'number') return str;
    if (!str) return 220;
    const s = String(str).trim().toLowerCase().replace(/ω|ohm|ohms|\s+/g, '');
    const m = s.match(/^([0-9]*\.?[0-9]+)(k|m|g)?$/);
    if (!m) return 220;
    let val = parseFloat(m[1]);
    if (m[2] === 'k') val *= 1e3;
    else if (m[2] === 'm') val *= 1e6;
    else if (m[2] === 'g') val *= 1e9;
    return Math.max(1, val);
  }
  FZ.parseOhms = parseOhms;

  const BAND_COLORS = [
    '#111827', // 0 black
    '#78350f', // 1 brown
    '#dc2626', // 2 red
    '#f97316', // 3 orange
    '#eab308', // 4 yellow
    '#16a34a', // 5 green
    '#2563eb', // 6 blue
    '#7c3aed', // 7 violet
    '#64748b', // 8 grey
    '#f8fafc', // 9 white
  ];

  function getResistorBands(ohmsInput) {
    let ohms = Math.round(parseOhms(ohmsInput));
    if (ohms < 10) ohms = 10;
    let mult = 0;
    while (ohms >= 100) {
      ohms = Math.round(ohms / 10);
      mult++;
    }
    const d1 = Math.floor(ohms / 10) % 10;
    const d2 = ohms % 10;
    return [
      BAND_COLORS[d1] || BAND_COLORS[2],
      BAND_COLORS[d2] || BAND_COLORS[2],
      BAND_COLORS[Math.min(mult, 9)] || BAND_COLORS[1],
      '#d4af37', // 5% gold
    ];
  }
  FZ.getResistorBands = getResistorBands;

  const LED_PALETTE = {
    red: { body: '#ef4444', dark: '#991b1b', glow: '#ff4d4d', light: '#fca5a5' },
    green: { body: '#22c55e', dark: '#166534', glow: '#4ade80', light: '#bbf7d0' },
    blue: { body: '#3b82f6', dark: '#1e3a8a', glow: '#60a5fa', light: '#bfdbfe' },
    yellow: { body: '#eab308', dark: '#854d0e', glow: '#fde047', light: '#fef08a' },
    white: { body: '#e2e8f0', dark: '#64748b', glow: '#ffffff', light: '#ffffff' },
  };
  FZ.LED_PALETTE = LED_PALETTE;

  // Helper to rotate a local pin around (0,0)
  FZ.rotatePoint = function (x, y, rotDeg) {
    const r = ((rotDeg || 0) % 360 + 360) % 360;
    if (r === 90) return { x: -y, y: x };
    if (r === 180) return { x: -x, y: -y };
    if (r === 270) return { x: y, y: -x };
    return { x, y };
  };

  // Standard through-hole PCB pad helper
  function pcbPad(x, y, square) {
    if (square) {
      return `<rect x="${x - 5}" y="${y - 5}" width="10" height="10" rx="1.5" fill="#d97706" stroke="#fbbf24" stroke-width="1"/><circle cx="${x}" cy="${y}" r="2.6" fill="#090d16"/>`;
    }
    return `<circle cx="${x}" cy="${y}" r="5.2" fill="#d97706" stroke="#fbbf24" stroke-width="1"/><circle cx="${x}" cy="${y}" r="2.6" fill="#090d16"/>`;
  }

  // Build Arduino Uno pins
  const unoTopNames = ['GND', 'D13', 'D12', 'D11', 'D10', 'D9', 'D8', 'D7', 'D6', 'D5', 'D4', 'D3', 'D2', 'D1', 'D0'];
  const unoBotNames = ['VIN', 'GND2', 'GND3', '5V', '3V3', 'RST', 'A0', 'A1', 'A2', 'A3', 'A4', 'A5'];
  const unoPins = [];
  unoTopNames.forEach((name, i) => {
    unoPins.push({
      id: name,
      name,
      x: i * PITCH,
      y: 0,
      schX: -96,
      schY: -112 + i * 16,
      pcbX: i * PITCH,
      pcbY: 0,
      type: name === 'GND' ? 'gnd' : 'io',
    });
  });
  unoBotNames.forEach((name, i) => {
    unoPins.push({
      id: name,
      name: name.startsWith('GND') ? 'GND' : name,
      x: (i + 2) * PITCH,
      y: 10 * PITCH,
      schX: 96,
      schY: -88 + i * 16,
      pcbX: (i + 2) * PITCH,
      pcbY: 10 * PITCH,
      type: name.startsWith('GND') ? 'gnd' : (name === '5V' || name === '3V3' || name === 'VIN' ? 'pwr' : 'io'),
    });
  });

  // Build ESP32 DevKit pins (10 per side)
  const espLeft = ['3V3', 'EN', 'VP', 'VN', 'D34', 'D35', 'D32', 'D33', 'D25', 'GND'];
  const espRight = ['GND2', 'D23', 'D22', 'TX0', 'RX0', 'D21', 'D19', 'D18', 'D5', 'VIN'];
  const espPins = [];
  espLeft.forEach((name, i) => {
    espPins.push({
      id: name, name, x: i * PITCH, y: 0,
      schX: -80, schY: -72 + i * 16, pcbX: i * PITCH, pcbY: 0,
      type: name === 'GND' ? 'gnd' : (name === '3V3' ? 'pwr' : 'io'),
    });
  });
  espRight.forEach((name, i) => {
    espPins.push({
      id: name, name: name === 'GND2' ? 'GND' : name, x: i * PITCH, y: 6 * PITCH,
      schX: 80, schY: -72 + i * 16, pcbX: i * PITCH, pcbY: 6 * PITCH,
      type: name === 'GND2' ? 'gnd' : (name === 'VIN' ? 'pwr' : 'io'),
    });
  });

  const PARTS = {
    'arduino-uno': {
      type: 'arduino-uno',
      name: 'Arduino Uno R3',
      category: 'boards',
      prefix: 'U',
      defaultProps: { value: 'ATmega328P' },
      pins: unoPins,
      bbox: { x: -38, y: -12, w: 290, h: 184 },
      schBbox: { x: -96, y: -128, w: 192, h: 256 },
      pcbBbox: { x: -38, y: -12, w: 290, h: 184 },
      renderBreadboard(comp, sim) {
        const lOn = sim && sim.pinStates && sim.pinStates['D13'] > 0.5;
        const pwrOn = sim && sim.running;
        return `
          <g filter="url(#dropShadow)">
            <path d="M-30,-10 H236 L248,2 V158 L236,170 H-30 Z" fill="#006480" stroke="#0089a8" stroke-width="2"/>
            <!-- USB B Port -->
            <rect x="-42" y="18" width="38" height="36" rx="2" fill="#cbd5e1" stroke="#64748b" stroke-width="1.5"/>
            <rect x="-42" y="24" width="12" height="24" fill="#94a3b8"/>
            <!-- Barrel Jack -->
            <rect x="-40" y="114" width="40" height="32" rx="3" fill="#1e293b" stroke="#0f172a" stroke-width="1.5"/>
            <!-- Reset Button -->
            <rect x="-18" y="-2" width="14" height="14" rx="2" fill="#e2e8f0" stroke="#475569"/>
            <circle cx="-11" cy="5" r="4" fill="#ef4444"/>
            <!-- Crystal & Caps -->
            <rect x="28" y="42" width="22" height="10" rx="5" fill="#cbd5e1" stroke="#64748b"/>
            <circle cx="14" cy="128" r="9" fill="#cbd5e1" stroke="#64748b" stroke-width="1.5"/>
            <circle cx="38" cy="128" r="9" fill="#cbd5e1" stroke="#64748b" stroke-width="1.5"/>
            <!-- ATmega328P DIP-28 -->
            <rect x="86" y="74" width="128" height="36" rx="3" fill="#1e293b" stroke="#334155" stroke-width="1.5"/>
            <path d="M86,86 A6,6 0 0,1 86,98" fill="#0f172a"/>
            <text x="150" y="96" fill="#94a3b8" font-size="9" font-family="monospace" text-anchor="middle">ATMEGA328P-PU</text>
            <!-- Arduino Branding -->
            <text x="148" y="54" fill="#e0f2fe" font-size="14" font-weight="700" font-family="sans-serif" text-anchor="middle">ARDUINO UNO</text>
            <text x="148" y="66" fill="#7dd3fc" font-size="8" font-family="monospace" text-anchor="middle">DIGITAL (PWM~)</text>
            <!-- Status LEDs -->
            <circle cx="48" cy="24" r="3.5" fill="${lOn ? '#facc15' : '#713f12'}" ${lOn ? 'filter="url(#ledGlow)"' : ''}/>
            <text x="58" y="27" fill="#e0f2fe" font-size="7" font-family="monospace">L(13)</text>
            <circle cx="195" cy="24" r="3.5" fill="${pwrOn ? '#4ade80' : '#14532d'}" ${pwrOn ? 'filter="url(#ledGlow)"' : ''}/>
            <text x="204" y="27" fill="#e0f2fe" font-size="7" font-family="monospace">ON</text>
            <!-- Top Header Strip -->
            <rect x="-7" y="-7" width="${unoTopNames.length * PITCH - 2}" height="14" rx="2" fill="#0f172a"/>
            ${unoTopNames.map((n, i) => `
              <rect x="${i * PITCH - 3.5}" y="-3.5" width="7" height="7" fill="#1e293b" stroke="#94a3b8" stroke-width="0.9"/>
              <text x="${i * PITCH}" y="16" fill="#e0f2fe" font-size="6.5" font-family="monospace" text-anchor="middle">${n.replace('D', '')}</text>
            `).join('')}
            <!-- Bottom Header Strip -->
            <rect x="${2 * PITCH - 7}" y="${10 * PITCH - 7}" width="${unoBotNames.length * PITCH - 2}" height="14" rx="2" fill="#0f172a"/>
            ${unoBotNames.map((n, i) => `
              <rect x="${(i + 2) * PITCH - 3.5}" y="${10 * PITCH - 3.5}" width="7" height="7" fill="#1e293b" stroke="#94a3b8" stroke-width="0.9"/>
              <text x="${(i + 2) * PITCH}" y="${10 * PITCH - 11}" fill="#e0f2fe" font-size="6.2" font-family="monospace" text-anchor="middle">${n.replace('GND2', 'GND').replace('GND3', 'GND')}</text>
            `).join('')}
          </g>
        `;
      },
      renderSchematic(comp) {
        return `
          <g>
            <rect x="-80" y="-122" width="160" height="244" rx="4" fill="#111827" stroke="#38bdf8" stroke-width="2"/>
            <text x="0" y="-102" fill="#38bdf8" font-size="11" font-weight="700" text-anchor="middle">${comp.designator}</text>
            <text x="0" y="-88" fill="#94a3b8" font-size="9" text-anchor="middle">Arduino Uno R3</text>
            ${unoPins.map(p => {
              const isLeft = p.schX < 0;
              return `
                <line x1="${p.schX}" y1="${p.schY}" x2="${isLeft ? -80 : 80}" y2="${p.schY}" stroke="#cbd5e1" stroke-width="1.5"/>
                <circle cx="${p.schX}" cy="${p.schY}" r="2.5" fill="#facc15"/>
                <text x="${isLeft ? -74 : 74}" y="${p.schY + 3}" fill="#e2e8f0" font-size="8" font-family="monospace" text-anchor="${isLeft ? 'start' : 'end'}">${p.name}</text>
              `;
            }).join('')}
          </g>
        `;
      },
      renderPCB(comp) {
        return `
          <g>
            <rect x="-24" y="-10" width="266" height="180" rx="4" fill="none" stroke="#e2e8f0" stroke-width="1.3" stroke-dasharray="4 2"/>
            <text x="110" y="84" fill="#e2e8f0" font-size="11" font-family="monospace" text-anchor="middle">${comp.designator} UNO SHIELD</text>
            ${unoPins.map((p, i) => pcbPad(p.pcbX, p.pcbY, i === 0)).join('')}
          </g>
        `;
      },
    },

    'esp32': {
      type: 'esp32',
      name: 'ESP32 DevKit',
      category: 'boards',
      prefix: 'U',
      defaultProps: { value: 'ESP32-WROOM' },
      pins: espPins,
      bbox: { x: -24, y: -12, w: 196, h: 120 },
      schBbox: { x: -80, y: -88, w: 160, h: 176 },
      pcbBbox: { x: -20, y: -10, w: 188, h: 116 },
      renderBreadboard(comp) {
        return `
          <g filter="url(#dropShadow)">
            <rect x="-20" y="-10" width="188" height="116" rx="5" fill="#1e293b" stroke="#475569" stroke-width="1.8"/>
            <!-- RF Shield -->
            <rect x="96" y="16" width="56" height="64" rx="3" fill="#cbd5e1" stroke="#94a3b8" stroke-width="1.5"/>
            <text x="124" y="46" fill="#334155" font-size="8" font-weight="700" font-family="monospace" text-anchor="middle">ESP-WROOM</text>
            <text x="124" y="57" fill="#475569" font-size="7" font-family="monospace" text-anchor="middle">32 WiFi/BT</text>
            <!-- USB-C -->
            <rect x="-26" y="34" width="20" height="28" rx="3" fill="#94a3b8" stroke="#475569"/>
            <text x="48" y="52" fill="#e2e8f0" font-size="10" font-weight="700" text-anchor="middle">ESP32</text>
            ${espPins.map(p => `
              <circle cx="${p.x}" cy="${p.y}" r="4" fill="#d97706" stroke="#fef08a" stroke-width="0.9"/>
              <circle cx="${p.x}" cy="${p.y}" r="1.6" fill="#0f172a"/>
              <text x="${p.x}" y="${p.y === 0 ? 13 : p.y - 8}" fill="#cbd5e1" font-size="5.8" font-family="monospace" text-anchor="middle">${p.name}</text>
            `).join('')}
          </g>
        `;
      },
      renderSchematic(comp) {
        return `
          <g>
            <rect x="-64" y="-84" width="128" height="168" rx="4" fill="#111827" stroke="#38bdf8" stroke-width="2"/>
            <text x="0" y="-66" fill="#38bdf8" font-size="11" font-weight="700" text-anchor="middle">${comp.designator} ESP32</text>
            ${espPins.map(p => {
              const isLeft = p.schX < 0;
              return `
                <line x1="${p.schX}" y1="${p.schY}" x2="${isLeft ? -64 : 64}" y2="${p.schY}" stroke="#cbd5e1" stroke-width="1.5"/>
                <circle cx="${p.schX}" cy="${p.schY}" r="2.5" fill="#facc15"/>
                <text x="${isLeft ? -58 : 58}" y="${p.schY + 3}" fill="#e2e8f0" font-size="7.5" font-family="monospace" text-anchor="${isLeft ? 'start' : 'end'}">${p.name}</text>
              `;
            }).join('')}
          </g>
        `;
      },
      renderPCB(comp) {
        return `
          <g>
            <rect x="-18" y="-10" width="184" height="116" rx="4" fill="none" stroke="#e2e8f0" stroke-width="1.3"/>
            <text x="74" y="52" fill="#e2e8f0" font-size="10" font-family="monospace" text-anchor="middle">${comp.designator} ESP32</text>
            ${espPins.map((p, i) => pcbPad(p.pcbX, p.pcbY, i === 0)).join('')}
          </g>
        `;
      },
    },

    'resistor': {
      type: 'resistor',
      name: 'Resistor',
      category: 'basic',
      prefix: 'R',
      defaultProps: { value: '220 Ω' },
      pins: [
        { id: '1', name: 'Pin 1', x: 0, y: 0, schX: -32, schY: 0, pcbX: 0, pcbY: 0, type: 'passive' },
        { id: '2', name: 'Pin 2', x: 4 * PITCH, y: 0, schX: 32, schY: 0, pcbX: 4 * PITCH, pcbY: 0, type: 'passive' },
      ],
      bbox: { x: -6, y: -12, w: 76, h: 24 },
      schBbox: { x: -34, y: -18, w: 68, h: 36 },
      pcbBbox: { x: -8, y: -12, w: 80, h: 24 },
      renderBreadboard(comp) {
        const bands = getResistorBands(comp.props.value);
        return `
          <g filter="url(#dropShadow)">
            <!-- Leads -->
            <line x1="0" y1="0" x2="64" y2="0" stroke="#cbd5e1" stroke-width="3" stroke-linecap="round"/>
            <circle cx="0" cy="0" r="2.8" fill="#94a3b8"/>
            <circle cx="64" cy="0" r="2.8" fill="#94a3b8"/>
            <!-- Ceramic Body -->
            <path d="M14,-7 C14,-9 18,-9 20,-7 H44 C46,-9 50,-9 50,-7 V7 C50,9 46,9 44,7 H20 C18,9 14,9 14,7 Z" fill="#e7c99b" stroke="#9a7b4f" stroke-width="1.2"/>
            <!-- 4 Color Bands -->
            <rect x="20" y="-7.2" width="4" height="14.4" fill="${bands[0]}"/>
            <rect x="27" y="-7.2" width="4" height="14.4" fill="${bands[1]}"/>
            <rect x="34" y="-7.2" width="4" height="14.4" fill="${bands[2]}"/>
            <rect x="43" y="-7.2" width="3.5" height="14.4" fill="${bands[3]}"/>
            <text x="32" y="-11" fill="#cbd5e1" font-size="8" font-family="monospace" text-anchor="middle">${comp.props.value || '220 Ω'}</text>
          </g>
        `;
      },
      renderSchematic(comp) {
        return `
          <g>
            <path d="M-32,0 H-18 L-14,-7 L-8,7 L-2,-7 L4,7 L10,-7 L14,7 L18,0 H32" fill="none" stroke="#f8fafc" stroke-width="2" stroke-linejoin="round"/>
            <circle cx="-32" cy="0" r="2.5" fill="#facc15"/>
            <circle cx="32" cy="0" r="2.5" fill="#facc15"/>
            <text x="0" y="-12" fill="#38bdf8" font-size="9" font-weight="600" text-anchor="middle">${comp.designator}</text>
            <text x="0" y="18" fill="#94a3b8" font-size="8.5" text-anchor="middle">${comp.props.value || '220 Ω'}</text>
          </g>
        `;
      },
      renderPCB(comp) {
        return `
          <g>
            <rect x="12" y="-8" width="40" height="16" rx="2" fill="none" stroke="#e2e8f0" stroke-width="1.2"/>
            <line x1="5" y1="0" x2="12" y2="0" stroke="#e2e8f0" stroke-width="1.2"/>
            <line x1="52" y1="0" x2="59" y2="0" stroke="#e2e8f0" stroke-width="1.2"/>
            <text x="32" y="-11" fill="#e2e8f0" font-size="8" font-family="monospace" text-anchor="middle">${comp.designator}</text>
            ${pcbPad(0, 0, false)}
            ${pcbPad(64, 0, false)}
          </g>
        `;
      },
    },

    'led': {
      type: 'led',
      name: '5mm LED',
      category: 'leds',
      prefix: 'LED',
      defaultProps: { color: 'red', value: '2.0V 20mA' },
      pins: [
        { id: 'A', name: 'Anode (+)', x: 0, y: 0, schX: -32, schY: 0, pcbX: 0, pcbY: 0, type: 'anode' },
        { id: 'K', name: 'Cathode (-)', x: PITCH, y: 0, schX: 32, schY: 0, pcbX: PITCH, pcbY: 0, type: 'cathode' },
      ],
      bbox: { x: -10, y: -30, w: 36, h: 36 },
      schBbox: { x: -34, y: -22, w: 68, h: 42 },
      pcbBbox: { x: -10, y: -12, w: 36, h: 24 },
      renderBreadboard(comp, sim) {
        const pal = LED_PALETTE[comp.props.color] || LED_PALETTE.red;
        const lit = sim && sim.compStates && sim.compStates[comp.id] && sim.compStates[comp.id].lit;
        const brightness = lit ? Math.min(1, sim.compStates[comp.id].brightness || 1) : 0;
        return `
          <g>
            <!-- Leads (Anode slightly bent/longer style) -->
            <line x1="0" y1="0" x2="4" y2="-12" stroke="#cbd5e1" stroke-width="2.2"/>
            <line x1="16" y1="0" x2="12" y2="-12" stroke="#94a3b8" stroke-width="2.2"/>
            <circle cx="0" cy="0" r="2.5" fill="#cbd5e1"/>
            <circle cx="16" cy="0" r="2.5" fill="#94a3b8"/>
            <!-- LED Rim & Dome -->
            ${lit ? `<circle cx="8" cy="-22" r="20" fill="${pal.glow}" opacity="${0.35 + brightness * 0.45}" filter="url(#ledGlow)"/>` : ''}
            <path d="M-2,-11 H18 V-14 H16 V-22 A8,8 0 0,0 0,-22 V-14 H-2 Z" fill="${lit ? pal.glow : pal.body}" stroke="${pal.dark}" stroke-width="1.3"/>
            <!-- Specular highlight -->
            <ellipse cx="4.5" cy="-24" rx="2.2" ry="4" fill="#fff" opacity="${lit ? 0.9 : 0.45}"/>
            <!-- Polarity markers -->
            <text x="-4" y="9" fill="#fca5a5" font-size="7" font-family="monospace" text-anchor="middle">+</text>
            <text x="20" y="9" fill="#94a3b8" font-size="7" font-family="monospace" text-anchor="middle">-</text>
          </g>
        `;
      },
      renderSchematic(comp, sim) {
        const pal = LED_PALETTE[comp.props.color] || LED_PALETTE.red;
        const lit = sim && sim.compStates && sim.compStates[comp.id] && sim.compStates[comp.id].lit;
        return `
          <g>
            <line x1="-32" y1="0" x2="-10" y2="0" stroke="#f8fafc" stroke-width="2"/>
            <line x1="10" y1="0" x2="32" y2="0" stroke="#f8fafc" stroke-width="2"/>
            <polygon points="-10,-10 -10,10 10,0" fill="${lit ? pal.glow : 'none'}" stroke="${lit ? pal.glow : '#f8fafc'}" stroke-width="2"/>
            <line x1="10" y1="-10" x2="10" y2="10" stroke="#f8fafc" stroke-width="2"/>
            <!-- Light arrows -->
            <path d="M2,-12 L10,-20 M7,-20 L10,-20 L10,-17" fill="none" stroke="${pal.body}" stroke-width="1.4"/>
            <path d="M9,-9 L17,-17 M14,-17 L17,-17 L17,-14" fill="none" stroke="${pal.body}" stroke-width="1.4"/>
            <circle cx="-32" cy="0" r="2.5" fill="#facc15"/>
            <circle cx="32" cy="0" r="2.5" fill="#facc15"/>
            <text x="0" y="20" fill="#38bdf8" font-size="9" font-weight="600" text-anchor="middle">${comp.designator} (${comp.props.color || 'red'})</text>
          </g>
        `;
      },
      renderPCB(comp) {
        return `
          <g>
            <circle cx="8" cy="0" r="11" fill="none" stroke="#e2e8f0" stroke-width="1.2"/>
            <line x1="19" y1="-6" x2="19" y2="6" stroke="#e2e8f0" stroke-width="1.8"/>
            <text x="8" y="-14" fill="#e2e8f0" font-size="8" font-family="monospace" text-anchor="middle">${comp.designator}</text>
            ${pcbPad(0, 0, false)}
            ${pcbPad(PITCH, 0, true)}
          </g>
        `;
      },
    },

    'rgb-led': {
      type: 'rgb-led',
      name: 'RGB LED (CC)',
      category: 'leds',
      prefix: 'LED',
      defaultProps: { value: 'Common Cathode' },
      pins: [
        { id: 'R', name: 'Red', x: 0, y: 0, schX: -32, schY: -16, pcbX: 0, pcbY: 0, type: 'anode' },
        { id: 'K', name: 'Cathode (-)', x: PITCH, y: 0, schX: 32, schY: 0, pcbX: PITCH, pcbY: 0, type: 'cathode' },
        { id: 'G', name: 'Green', x: 2 * PITCH, y: 0, schX: -32, schY: 0, pcbX: 2 * PITCH, pcbY: 0, type: 'anode' },
        { id: 'B', name: 'Blue', x: 3 * PITCH, y: 0, schX: -32, schY: 16, pcbX: 3 * PITCH, pcbY: 0, type: 'anode' },
      ],
      bbox: { x: -6, y: -32, w: 60, h: 38 },
      schBbox: { x: -34, y: -26, w: 68, h: 52 },
      pcbBbox: { x: -8, y: -12, w: 64, h: 24 },
      renderBreadboard(comp, sim) {
        const st = sim && sim.compStates && sim.compStates[comp.id];
        const fillCol = st && st.rgbColor ? st.rgbColor : '#e2e8f0';
        return `
          <g>
            <line x1="0" y1="0" x2="16" y2="-12" stroke="#fca5a5" stroke-width="2"/>
            <line x1="16" y1="0" x2="21" y2="-12" stroke="#94a3b8" stroke-width="2"/>
            <line x1="32" y1="0" x2="27" y2="-12" stroke="#86efac" stroke-width="2"/>
            <line x1="48" y1="0" x2="32" y2="-12" stroke="#93c5fd" stroke-width="2"/>
            ${st && st.lit ? `<circle cx="24" cy="-22" r="20" fill="${fillCol}" opacity="0.65" filter="url(#ledGlow)"/>` : ''}
            <path d="M12,-11 H36 V-22 A12,12 0 0,0 12,-22 Z" fill="${fillCol}" stroke="#64748b" stroke-width="1.3"/>
            <text x="24" y="-17" fill="#334155" font-size="7" font-weight="700" text-anchor="middle">RGB</text>
          </g>
        `;
      },
      renderSchematic(comp) {
        return `
          <g>
            <rect x="-18" y="-24" width="36" height="48" rx="3" fill="#111827" stroke="#38bdf8" stroke-width="1.6"/>
            <line x1="-32" y1="-16" x2="-18" y2="-16" stroke="#ef4444" stroke-width="1.8"/>
            <line x1="-32" y1="0" x2="-18" y2="0" stroke="#22c55e" stroke-width="1.8"/>
            <line x1="-32" y1="16" x2="-18" y2="16" stroke="#3b82f6" stroke-width="1.8"/>
            <line x1="18" y1="0" x2="32" y2="0" stroke="#cbd5e1" stroke-width="1.8"/>
            <text x="0" y="3" fill="#f8fafc" font-size="8" text-anchor="middle">RGB</text>
            <text x="0" y="-28" fill="#38bdf8" font-size="9" text-anchor="middle">${comp.designator}</text>
          </g>
        `;
      },
      renderPCB(comp) {
        return `
          <g>
            <rect x="-6" y="-9" width="60" height="18" rx="9" fill="none" stroke="#e2e8f0" stroke-width="1.2"/>
            ${[0, 1, 2, 3].map(i => pcbPad(i * PITCH, 0, i === 1)).join('')}
          </g>
        `;
      },
    },

    'capacitor': {
      type: 'capacitor',
      name: 'Ceramic Cap',
      category: 'basic',
      prefix: 'C',
      defaultProps: { value: '100 nF' },
      pins: [
        { id: '1', name: 'Pin 1', x: 0, y: 0, schX: -32, schY: 0, pcbX: 0, pcbY: 0, type: 'passive' },
        { id: '2', name: 'Pin 2', x: 2 * PITCH, y: 0, schX: 32, schY: 0, pcbX: 2 * PITCH, pcbY: 0, type: 'passive' },
      ],
      bbox: { x: -4, y: -26, w: 40, h: 32 },
      schBbox: { x: -34, y: -18, w: 68, h: 36 },
      pcbBbox: { x: -8, y: -12, w: 48, h: 24 },
      renderBreadboard(comp) {
        return `
          <g filter="url(#dropShadow)">
            <line x1="0" y1="0" x2="8" y2="-10" stroke="#cbd5e1" stroke-width="2.2"/>
            <line x1="32" y1="0" x2="24" y2="-10" stroke="#cbd5e1" stroke-width="2.2"/>
            <ellipse cx="16" cy="-17" rx="12" ry="9" fill="#d97706" stroke="#92400e" stroke-width="1.3"/>
            <text x="16" y="-14" fill="#451a03" font-size="7" font-weight="700" text-anchor="middle">104</text>
          </g>
        `;
      },
      renderSchematic(comp) {
        return `
          <g>
            <line x1="-32" y1="0" x2="-4" y2="0" stroke="#f8fafc" stroke-width="2"/>
            <line x1="4" y1="0" x2="32" y2="0" stroke="#f8fafc" stroke-width="2"/>
            <line x1="-4" y1="-12" x2="-4" y2="12" stroke="#f8fafc" stroke-width="2.4"/>
            <line x1="4" y1="-12" x2="4" y2="12" stroke="#f8fafc" stroke-width="2.4"/>
            <circle cx="-32" cy="0" r="2.5" fill="#facc15"/>
            <circle cx="32" cy="0" r="2.5" fill="#facc15"/>
            <text x="0" y="-16" fill="#38bdf8" font-size="9" text-anchor="middle">${comp.designator}</text>
            <text x="0" y="22" fill="#94a3b8" font-size="8.5" text-anchor="middle">${comp.props.value}</text>
          </g>
        `;
      },
      renderPCB(comp) {
        return `
          <g>
            <rect x="-4" y="-8" width="40" height="16" rx="4" fill="none" stroke="#e2e8f0" stroke-width="1.2"/>
            <text x="16" y="-11" fill="#e2e8f0" font-size="8" font-family="monospace" text-anchor="middle">${comp.designator}</text>
            ${pcbPad(0, 0, false)}
            ${pcbPad(2 * PITCH, 0, false)}
          </g>
        `;
      },
    },

    'electrolytic': {
      type: 'electrolytic',
      name: 'Electrolytic Cap',
      category: 'basic',
      prefix: 'C',
      defaultProps: { value: '100 µF' },
      pins: [
        { id: '+', name: 'Positive (+)', x: 0, y: 0, schX: -32, schY: 0, pcbX: 0, pcbY: 0, type: 'passive' },
        { id: '-', name: 'Negative (-)', x: PITCH, y: 0, schX: 32, schY: 0, pcbX: PITCH, pcbY: 0, type: 'passive' },
      ],
      bbox: { x: -8, y: -32, w: 32, h: 38 },
      schBbox: { x: -34, y: -18, w: 68, h: 36 },
      pcbBbox: { x: -10, y: -12, w: 36, h: 24 },
      renderBreadboard(comp) {
        return `
          <g filter="url(#dropShadow)">
            <line x1="0" y1="0" x2="3" y2="-10" stroke="#cbd5e1" stroke-width="2.2"/>
            <line x1="16" y1="0" x2="13" y2="-10" stroke="#94a3b8" stroke-width="2.2"/>
            <rect x="-4" y="-30" width="24" height="22" rx="3" fill="#1d4ed8" stroke="#1e3a8a" stroke-width="1.3"/>
            <rect x="13" y="-30" width="6" height="22" fill="#93c5fd" opacity="0.85"/>
            <ellipse cx="8" cy="-30" rx="12" ry="3.5" fill="#cbd5e1" stroke="#64748b"/>
            <text x="16" y="-17" fill="#1e3a8a" font-size="9" font-weight="700" text-anchor="middle">-</text>
          </g>
        `;
      },
      renderSchematic(comp) {
        return `
          <g>
            <line x1="-32" y1="0" x2="-4" y2="0" stroke="#f8fafc" stroke-width="2"/>
            <line x1="4" y1="0" x2="32" y2="0" stroke="#f8fafc" stroke-width="2"/>
            <line x1="-4" y1="-12" x2="-4" y2="12" stroke="#f8fafc" stroke-width="2.4"/>
            <path d="M6,-12 A14,14 0 0,0 6,12" fill="none" stroke="#f8fafc" stroke-width="2.4"/>
            <text x="-12" y="-7" fill="#fca5a5" font-size="9">+</text>
            <circle cx="-32" cy="0" r="2.5" fill="#facc15"/>
            <circle cx="32" cy="0" r="2.5" fill="#facc15"/>
            <text x="0" y="-16" fill="#38bdf8" font-size="9" text-anchor="middle">${comp.designator}</text>
            <text x="0" y="22" fill="#94a3b8" font-size="8.5" text-anchor="middle">${comp.props.value}</text>
          </g>
        `;
      },
      renderPCB(comp) {
        return `
          <g>
            <circle cx="8" cy="0" r="12" fill="none" stroke="#e2e8f0" stroke-width="1.2"/>
            <text x="8" y="-15" fill="#e2e8f0" font-size="8" font-family="monospace" text-anchor="middle">${comp.designator}</text>
            ${pcbPad(0, 0, true)}
            ${pcbPad(PITCH, 0, false)}
          </g>
        `;
      },
    },

    'button': {
      type: 'button',
      name: 'Pushbutton',
      category: 'input',
      prefix: 'SW',
      defaultProps: { value: 'Tactile SPST' },
      // 4-pin tactile switch straddling breadboard center gap (3*PITCH = 48px vertically, 2*PITCH = 32px horizontally)
      pins: [
        { id: '1A', name: 'Pin 1A', x: 0, y: 0, schX: -32, schY: 0, pcbX: 0, pcbY: 0, type: 'passive' },
        { id: '2A', name: 'Pin 2A', x: 2 * PITCH, y: 0, schX: 32, schY: 0, pcbX: 2 * PITCH, pcbY: 0, type: 'passive' },
        { id: '1B', name: 'Pin 1B', x: 0, y: 3 * PITCH, schX: -32, schY: 0, pcbX: 0, pcbY: 3 * PITCH, type: 'passive' },
        { id: '2B', name: 'Pin 2B', x: 2 * PITCH, y: 3 * PITCH, schX: 32, schY: 0, pcbX: 2 * PITCH, pcbY: 3 * PITCH, type: 'passive' },
      ],
      bbox: { x: -6, y: -4, w: 44, h: 56 },
      schBbox: { x: -34, y: -18, w: 68, h: 36 },
      pcbBbox: { x: -8, y: -8, w: 48, h: 64 },
      renderBreadboard(comp, sim) {
        const pressed = sim && sim.pressedButtons && sim.pressedButtons[comp.id];
        return `
          <g class="interactive-btn" data-comp-id="${comp.id}" filter="url(#dropShadow)">
            <!-- Legs -->
            <line x1="0" y1="0" x2="0" y2="10" stroke="#cbd5e1" stroke-width="2.5"/>
            <line x1="32" y1="0" x2="32" y2="10" stroke="#cbd5e1" stroke-width="2.5"/>
            <line x1="0" y1="48" x2="0" y2="38" stroke="#cbd5e1" stroke-width="2.5"/>
            <line x1="32" y1="48" x2="32" y2="38" stroke="#cbd5e1" stroke-width="2.5"/>
            <!-- Metal housing -->
            <rect x="-2" y="8" width="36" height="32" rx="3" fill="#cbd5e1" stroke="#475569" stroke-width="1.5"/>
            <!-- Corner rivets -->
            <circle cx="3" cy="13" r="2" fill="#334155"/>
            <circle cx="29" cy="13" r="2" fill="#334155"/>
            <circle cx="3" cy="35" r="2" fill="#334155"/>
            <circle cx="29" cy="35" r="2" fill="#334155"/>
            <!-- Plunger -->
            <circle cx="16" cy="24" r="9.5" fill="${pressed ? '#22c55e' : '#1e293b'}" stroke="#0f172a" stroke-width="1.5"/>
            <circle cx="16" cy="24" r="6" fill="${pressed ? '#4ade80' : '#334155'}"/>
          </g>
        `;
      },
      renderSchematic(comp, sim) {
        const pressed = sim && sim.pressedButtons && sim.pressedButtons[comp.id];
        return `
          <g>
            <line x1="-32" y1="0" x2="-12" y2="0" stroke="#f8fafc" stroke-width="2"/>
            <line x1="12" y1="0" x2="32" y2="0" stroke="#f8fafc" stroke-width="2"/>
            <circle cx="-12" cy="0" r="2.5" fill="#f8fafc"/>
            <circle cx="12" cy="0" r="2.5" fill="#f8fafc"/>
            <line x1="-12" y1="${pressed ? -1 : -3}" x2="12" y2="${pressed ? -1 : -11}" stroke="${pressed ? '#4ade80' : '#f8fafc'}" stroke-width="2.2"/>
            <line x1="0" y1="${pressed ? -1 : -7}" x2="0" y2="-16" stroke="#94a3b8" stroke-width="1.5"/>
            <line x1="-7" y1="-16" x2="7" y2="-16" stroke="#94a3b8" stroke-width="2"/>
            <circle cx="-32" cy="0" r="2.5" fill="#facc15"/>
            <circle cx="32" cy="0" r="2.5" fill="#facc15"/>
            <text x="0" y="18" fill="#38bdf8" font-size="9" text-anchor="middle">${comp.designator}</text>
          </g>
        `;
      },
      renderPCB(comp) {
        return `
          <g>
            <rect x="-4" y="6" width="40" height="36" rx="2" fill="none" stroke="#e2e8f0" stroke-width="1.2"/>
            <text x="16" y="27" fill="#e2e8f0" font-size="8" font-family="monospace" text-anchor="middle">${comp.designator}</text>
            ${pcbPad(0, 0, false)}${pcbPad(32, 0, false)}${pcbPad(0, 48, false)}${pcbPad(32, 48, false)}
          </g>
        `;
      },
    },

    'potentiometer': {
      type: 'potentiometer',
      name: 'Potentiometer',
      category: 'input',
      prefix: 'RV',
      defaultProps: { value: '10 kΩ', position: 50 },
      pins: [
        { id: '1', name: 'Terminal 1', x: 0, y: 0, schX: -32, schY: 0, pcbX: 0, pcbY: 0, type: 'passive' },
        { id: 'W', name: 'Wiper', x: PITCH, y: 0, schX: 0, schY: -24, pcbX: PITCH, pcbY: 0, type: 'passive' },
        { id: '3', name: 'Terminal 2', x: 2 * PITCH, y: 0, schX: 32, schY: 0, pcbX: 2 * PITCH, pcbY: 0, type: 'passive' },
      ],
      bbox: { x: -10, y: -42, w: 52, h: 48 },
      schBbox: { x: -34, y: -28, w: 68, h: 48 },
      pcbBbox: { x: -10, y: -20, w: 52, h: 32 },
      renderBreadboard(comp) {
        const pos = Number(comp.props.position ?? 50);
        const angle = -135 + (pos / 100) * 270;
        return `
          <g filter="url(#dropShadow)">
            <line x1="0" y1="0" x2="0" y2="-10" stroke="#cbd5e1" stroke-width="2.5"/>
            <line x1="16" y1="0" x2="16" y2="-10" stroke="#cbd5e1" stroke-width="2.5"/>
            <line x1="32" y1="0" x2="32" y2="-10" stroke="#cbd5e1" stroke-width="2.5"/>
            <rect x="-4" y="-42" width="40" height="34" rx="5" fill="#1d4ed8" stroke="#1e3a8a" stroke-width="1.5"/>
            <circle cx="16" cy="-25" r="13" fill="#e2e8f0" stroke="#64748b" stroke-width="1.5"/>
            <g transform="translate(16,-25) rotate(${angle})">
              <circle cx="0" cy="0" r="8" fill="#334155"/>
              <line x1="0" y1="0" x2="0" y2="-8" stroke="#facc15" stroke-width="2.5" stroke-linecap="round"/>
            </g>
          </g>
        `;
      },
      renderSchematic(comp) {
        return `
          <g>
            <path d="M-32,0 H-18 L-14,-7 L-8,7 L-2,-7 L4,7 L10,-7 L14,7 L18,0 H32" fill="none" stroke="#f8fafc" stroke-width="2"/>
            <line x1="0" y1="-24" x2="0" y2="-8" stroke="#f8fafc" stroke-width="1.8"/>
            <polygon points="-4,-11 4,-11 0,-6" fill="#f8fafc"/>
            <circle cx="-32" cy="0" r="2.5" fill="#facc15"/>
            <circle cx="32" cy="0" r="2.5" fill="#facc15"/>
            <circle cx="0" cy="-24" r="2.5" fill="#facc15"/>
            <text x="0" y="18" fill="#38bdf8" font-size="9" text-anchor="middle">${comp.designator} ${comp.props.value}</text>
          </g>
        `;
      },
      renderPCB(comp) {
        return `
          <g>
            <rect x="-6" y="-16" width="44" height="26" rx="3" fill="none" stroke="#e2e8f0" stroke-width="1.2"/>
            <text x="16" y="-19" fill="#e2e8f0" font-size="8" font-family="monospace" text-anchor="middle">${comp.designator}</text>
            ${pcbPad(0, 0, true)}${pcbPad(PITCH, 0, false)}${pcbPad(2 * PITCH, 0, false)}
          </g>
        `;
      },
    },

    'npn': {
      type: 'npn',
      name: 'NPN Transistor',
      category: 'basic',
      prefix: 'Q',
      defaultProps: { value: '2N2222' },
      pins: [
        { id: 'E', name: 'Emitter', x: 0, y: 0, schX: 16, schY: 16, pcbX: 0, pcbY: 0, type: 'passive' },
        { id: 'B', name: 'Base', x: PITCH, y: 0, schX: -24, schY: 0, pcbX: PITCH, pcbY: 0, type: 'passive' },
        { id: 'C', name: 'Collector', x: 2 * PITCH, y: 0, schX: 16, schY: -16, pcbX: 2 * PITCH, pcbY: 0, type: 'passive' },
      ],
      bbox: { x: -4, y: -28, w: 40, h: 34 },
      schBbox: { x: -26, y: -22, w: 48, h: 44 },
      pcbBbox: { x: -6, y: -12, w: 44, h: 24 },
      renderBreadboard(comp) {
        return `
          <g filter="url(#dropShadow)">
            <line x1="0" y1="0" x2="6" y2="-10" stroke="#cbd5e1" stroke-width="2.2"/>
            <line x1="16" y1="0" x2="16" y2="-10" stroke="#cbd5e1" stroke-width="2.2"/>
            <line x1="32" y1="0" x2="26" y2="-10" stroke="#cbd5e1" stroke-width="2.2"/>
            <path d="M2,-10 H30 V-18 A14,10 0 0,0 2,-18 Z" fill="#1e293b" stroke="#475569" stroke-width="1.3"/>
            <text x="16" y="-14" fill="#cbd5e1" font-size="6.5" font-family="monospace" text-anchor="middle">2N2222</text>
          </g>
        `;
      },
      renderSchematic(comp) {
        return `
          <g>
            <circle cx="4" cy="0" r="14" fill="none" stroke="#64748b" stroke-width="1.2"/>
            <line x1="-24" y1="0" x2="-4" y2="0" stroke="#f8fafc" stroke-width="2"/>
            <line x1="-4" y1="-10" x2="-4" y2="10" stroke="#f8fafc" stroke-width="2.5"/>
            <line x1="-4" y1="-5" x2="16" y2="-16" stroke="#f8fafc" stroke-width="2"/>
            <line x1="-4" y1="5" x2="16" y2="16" stroke="#f8fafc" stroke-width="2"/>
            <polygon points="8,14 14,15 11,9" fill="#f8fafc"/>
            <circle cx="-24" cy="0" r="2.5" fill="#facc15"/>
            <circle cx="16" cy="-16" r="2.5" fill="#facc15"/>
            <circle cx="16" cy="16" r="2.5" fill="#facc15"/>
            <text x="4" y="-20" fill="#38bdf8" font-size="9" text-anchor="middle">${comp.designator}</text>
          </g>
        `;
      },
      renderPCB(comp) {
        return `
          <g>
            <path d="M-4,6 H36 A20,16 0 0,0 -4,6 Z" fill="none" stroke="#e2e8f0" stroke-width="1.2"/>
            <text x="16" y="-12" fill="#e2e8f0" font-size="8" font-family="monospace" text-anchor="middle">${comp.designator}</text>
            ${pcbPad(0, 0, true)}${pcbPad(PITCH, 0, false)}${pcbPad(2 * PITCH, 0, false)}
          </g>
        `;
      },
    },

    'diode': {
      type: 'diode',
      name: 'Diode 1N4148',
      category: 'basic',
      prefix: 'D',
      defaultProps: { value: '1N4148' },
      pins: [
        { id: 'A', name: 'Anode', x: 0, y: 0, schX: -32, schY: 0, pcbX: 0, pcbY: 0, type: 'anode' },
        { id: 'K', name: 'Cathode', x: 3 * PITCH, y: 0, schX: 32, schY: 0, pcbX: 3 * PITCH, pcbY: 0, type: 'cathode' },
      ],
      bbox: { x: -4, y: -10, w: 56, h: 20 },
      schBbox: { x: -34, y: -16, w: 68, h: 32 },
      pcbBbox: { x: -6, y: -10, w: 60, h: 20 },
      renderBreadboard(comp) {
        return `
          <g filter="url(#dropShadow)">
            <line x1="0" y1="0" x2="48" y2="0" stroke="#cbd5e1" stroke-width="2.6"/>
            <rect x="12" y="-6" width="24" height="12" rx="2" fill="#1e293b" stroke="#475569" stroke-width="1.2"/>
            <rect x="30" y="-6" width="4" height="12" fill="#e2e8f0"/>
          </g>
        `;
      },
      renderSchematic(comp) {
        return `
          <g>
            <line x1="-32" y1="0" x2="-8" y2="0" stroke="#f8fafc" stroke-width="2"/>
            <line x1="8" y1="0" x2="32" y2="0" stroke="#f8fafc" stroke-width="2"/>
            <polygon points="-8,-9 -8,9 8,0" fill="none" stroke="#f8fafc" stroke-width="2"/>
            <line x1="8" y1="-9" x2="8" y2="9" stroke="#f8fafc" stroke-width="2"/>
            <circle cx="-32" cy="0" r="2.5" fill="#facc15"/>
            <circle cx="32" cy="0" r="2.5" fill="#facc15"/>
            <text x="0" y="-13" fill="#38bdf8" font-size="9" text-anchor="middle">${comp.designator}</text>
          </g>
        `;
      },
      renderPCB(comp) {
        return `
          <g>
            <rect x="10" y="-7" width="28" height="14" fill="none" stroke="#e2e8f0" stroke-width="1.2"/>
            <line x1="33" y1="-7" x2="33" y2="7" stroke="#e2e8f0" stroke-width="2"/>
            <text x="24" y="-10" fill="#e2e8f0" font-size="8" font-family="monospace" text-anchor="middle">${comp.designator}</text>
            ${pcbPad(0, 0, false)}${pcbPad(3 * PITCH, 0, true)}
          </g>
        `;
      },
    },

    'ic-555': {
      type: 'ic-555',
      name: 'NE555 Timer IC',
      category: 'ics',
      prefix: 'U',
      defaultProps: { value: 'NE555P' },
      // DIP-8 straddling breadboard ravine: top row y=0, bottom row y=3*PITCH (48px)
      pins: [
        { id: '1', name: 'GND', x: 0, y: 3 * PITCH, schX: 0, schY: 48, pcbX: 0, pcbY: 3 * PITCH, type: 'gnd' },
        { id: '2', name: 'TRIG', x: PITCH, y: 3 * PITCH, schX: -48, schY: 16, pcbX: PITCH, pcbY: 3 * PITCH, type: 'io' },
        { id: '3', name: 'OUT', x: 2 * PITCH, y: 3 * PITCH, schX: 48, schY: 0, pcbX: 2 * PITCH, pcbY: 3 * PITCH, type: 'io' },
        { id: '4', name: 'RST', x: 3 * PITCH, y: 3 * PITCH, schX: -48, schY: -16, pcbX: 3 * PITCH, pcbY: 3 * PITCH, type: 'io' },
        { id: '5', name: 'CTRL', x: 3 * PITCH, y: 0, schX: 48, schY: 24, pcbX: 3 * PITCH, pcbY: 0, type: 'io' },
        { id: '6', name: 'THR', x: 2 * PITCH, y: 0, schX: -48, schY: 0, pcbX: 2 * PITCH, pcbY: 0, type: 'io' },
        { id: '7', name: 'DIS', x: PITCH, y: 0, schX: -48, schY: -32, pcbX: PITCH, pcbY: 0, type: 'io' },
        { id: '8', name: 'VCC', x: 0, y: 0, schX: 0, schY: -48, pcbX: 0, pcbY: 0, type: 'pwr' },
      ],
      bbox: { x: -8, y: -4, w: 64, h: 56 },
      schBbox: { x: -50, y: -50, w: 100, h: 100 },
      pcbBbox: { x: -8, y: -8, w: 64, h: 64 },
      renderBreadboard(comp) {
        return `
          <g filter="url(#dropShadow)">
            ${[0, 1, 2, 3].map(i => `
              <rect x="${i * PITCH - 2.5}" y="-2" width="5" height="10" fill="#cbd5e1"/>
              <rect x="${i * PITCH - 2.5}" y="40" width="5" height="10" fill="#cbd5e1"/>
            `).join('')}
            <rect x="-6" y="6" width="60" height="36" rx="2.5" fill="#1e293b" stroke="#475569" stroke-width="1.5"/>
            <path d="M-6,18 A6,6 0 0,1 -6,30" fill="#0f172a" stroke="#475569" stroke-width="1"/>
            <circle cx="2" cy="34" r="2.2" fill="#94a3b8"/>
            <text x="26" y="27" fill="#e2e8f0" font-size="9" font-weight="700" font-family="monospace" text-anchor="middle">NE555</text>
          </g>
        `;
      },
      renderSchematic(comp) {
        return `
          <g>
            <rect x="-36" y="-40" width="72" height="80" rx="3" fill="#111827" stroke="#38bdf8" stroke-width="2"/>
            <text x="0" y="3" fill="#38bdf8" font-size="11" font-weight="700" text-anchor="middle">555</text>
            <text x="0" y="-45" fill="#38bdf8" font-size="9" text-anchor="middle">${comp.designator}</text>
            ${this.pins.map(p => {
              let x2 = p.schX, y2 = p.schY;
              if (p.schX < -36) x2 = -36;
              else if (p.schX > 36) x2 = 36;
              if (p.schY < -40) y2 = -40;
              else if (p.schY > 40) y2 = 40;
              return `
                <line x1="${p.schX}" y1="${p.schY}" x2="${x2}" y2="${y2}" stroke="#cbd5e1" stroke-width="1.5"/>
                <circle cx="${p.schX}" cy="${p.schY}" r="2.5" fill="#facc15"/>
                <text x="${x2 + (p.schX < 0 ? 4 : p.schX > 0 ? -4 : 0)}" y="${y2 + (p.schY < -30 ? 10 : p.schY > 30 ? -4 : 3)}" fill="#e2e8f0" font-size="7" font-family="monospace" text-anchor="${p.schX < 0 ? 'start' : p.schX > 0 ? 'end' : 'middle'}">${p.name}</text>
              `;
            }).join('')}
          </g>
        `;
      },
      renderPCB(comp) {
        return `
          <g>
            <rect x="-6" y="6" width="60" height="36" fill="none" stroke="#e2e8f0" stroke-width="1.2"/>
            <path d="M-6,18 A6,6 0 0,1 -6,30" fill="none" stroke="#e2e8f0" stroke-width="1.2"/>
            <text x="24" y="27" fill="#e2e8f0" font-size="8" font-family="monospace" text-anchor="middle">${comp.designator}</text>
            ${this.pins.map((p, idx) => pcbPad(p.pcbX, p.pcbY, idx === 0)).join('')}
          </g>
        `;
      },
    },

    'battery-9v': {
      type: 'battery-9v',
      name: '9V Battery',
      category: 'power',
      prefix: 'BT',
      defaultProps: { value: '9V DC', voltage: 9 },
      pins: [
        { id: '+', name: '+9V', x: 0, y: 0, schX: 0, schY: -24, pcbX: 0, pcbY: 0, type: 'pwr' },
        { id: '-', name: 'GND (-)', x: 2 * PITCH, y: 0, schX: 0, schY: 24, pcbX: 2 * PITCH, pcbY: 0, type: 'gnd' },
      ],
      bbox: { x: -16, y: -12, w: 68, h: 112 },
      schBbox: { x: -24, y: -26, w: 48, h: 52 },
      pcbBbox: { x: -10, y: -10, w: 52, h: 24 },
      renderBreadboard(comp) {
        return `
          <g filter="url(#dropShadow)">
            <!-- Wires -->
            <line x1="0" y1="0" x2="4" y2="16" stroke="#ef4444" stroke-width="3"/>
            <line x1="32" y1="0" x2="28" y2="16" stroke="#1e293b" stroke-width="3"/>
            <circle cx="0" cy="0" r="3" fill="#ef4444"/>
            <circle cx="32" cy="0" r="3" fill="#64748b"/>
            <!-- Snap cap -->
            <rect x="-4" y="14" width="40" height="10" rx="2" fill="#0f172a"/>
            <!-- Battery Body -->
            <rect x="-12" y="24" width="56" height="72" rx="6" fill="#1e293b" stroke="#475569" stroke-width="1.5"/>
            <rect x="-12" y="24" width="56" height="24" rx="5" fill="#d97706"/>
            <text x="16" y="40" fill="#0f172a" font-size="11" font-weight="800" text-anchor="middle">9V</text>
            <text x="16" y="68" fill="#e2e8f0" font-size="8" font-family="monospace" text-anchor="middle">ALKALINE</text>
            <text x="2" y="56" fill="#ef4444" font-size="10" font-weight="700" text-anchor="middle">+</text>
            <text x="30" y="56" fill="#94a3b8" font-size="11" font-weight="700" text-anchor="middle">−</text>
          </g>
        `;
      },
      renderSchematic(comp) {
        return `
          <g>
            <line x1="0" y1="-24" x2="0" y2="-6" stroke="#f8fafc" stroke-width="2"/>
            <line x1="0" y1="6" x2="0" y2="24" stroke="#f8fafc" stroke-width="2"/>
            <line x1="-14" y1="-6" x2="14" y2="-6" stroke="#f8fafc" stroke-width="2.2"/>
            <line x1="-7" y1="0" x2="7" y2="0" stroke="#f8fafc" stroke-width="3.2"/>
            <line x1="-14" y1="6" x2="14" y2="6" stroke="#f8fafc" stroke-width="2.2"/>
            <text x="16" y="-8" fill="#ef4444" font-size="10">+</text>
            <circle cx="0" cy="-24" r="2.5" fill="#facc15"/>
            <circle cx="0" cy="24" r="2.5" fill="#facc15"/>
            <text x="-20" y="3" fill="#38bdf8" font-size="9" text-anchor="end">${comp.designator} 9V</text>
          </g>
        `;
      },
      renderPCB(comp) {
        return `
          <g>
            <rect x="-8" y="-9" width="48" height="18" rx="3" fill="none" stroke="#e2e8f0" stroke-width="1.2"/>
            <text x="16" y="-12" fill="#e2e8f0" font-size="8" font-family="monospace" text-anchor="middle">${comp.designator} PWR</text>
            ${pcbPad(0, 0, true)}${pcbPad(2 * PITCH, 0, false)}
          </g>
        `;
      },
    },

    'buzzer': {
      type: 'buzzer',
      name: 'Piezo Buzzer',
      category: 'leds',
      prefix: 'BZ',
      defaultProps: { value: '5V Active' },
      pins: [
        { id: '+', name: 'Positive (+)', x: 0, y: 0, schX: -24, schY: 0, pcbX: 0, pcbY: 0, type: 'passive' },
        { id: '-', name: 'Negative (-)', x: 2 * PITCH, y: 0, schX: 24, schY: 0, pcbX: 2 * PITCH, pcbY: 0, type: 'passive' },
      ],
      bbox: { x: -8, y: -38, w: 48, h: 44 },
      schBbox: { x: -28, y: -22, w: 56, h: 44 },
      pcbBbox: { x: -10, y: -18, w: 52, h: 36 },
      renderBreadboard(comp, sim) {
        const active = sim && sim.compStates && sim.compStates[comp.id] && sim.compStates[comp.id].lit;
        return `
          <g filter="url(#dropShadow)">
            <line x1="0" y1="0" x2="6" y2="-10" stroke="#cbd5e1" stroke-width="2.2"/>
            <line x1="32" y1="0" x2="26" y2="-10" stroke="#cbd5e1" stroke-width="2.2"/>
            <circle cx="16" cy="-20" r="18" fill="#1e293b" stroke="${active ? '#facc15' : '#475569'}" stroke-width="2"/>
            <circle cx="16" cy="-20" r="5" fill="#0f172a" stroke="#64748b"/>
            <text x="6" y="-22" fill="#e2e8f0" font-size="8" font-weight="700">+</text>
            ${active ? `<circle cx="16" cy="-20" r="23" fill="none" stroke="#facc15" stroke-width="1.5" stroke-dasharray="4 3"/>` : ''}
          </g>
        `;
      },
      renderSchematic(comp) {
        return `
          <g>
            <line x1="-24" y1="0" x2="-12" y2="0" stroke="#f8fafc" stroke-width="2"/>
            <line x1="12" y1="0" x2="24" y2="0" stroke="#f8fafc" stroke-width="2"/>
            <circle cx="0" cy="0" r="12" fill="#111827" stroke="#f8fafc" stroke-width="1.8"/>
            <text x="0" y="3" fill="#f8fafc" font-size="8" text-anchor="middle">BZ</text>
            <circle cx="-24" cy="0" r="2.5" fill="#facc15"/>
            <circle cx="24" cy="0" r="2.5" fill="#facc15"/>
            <text x="0" y="-16" fill="#38bdf8" font-size="9" text-anchor="middle">${comp.designator}</text>
          </g>
        `;
      },
      renderPCB(comp) {
        return `
          <g>
            <circle cx="16" cy="0" r="18" fill="none" stroke="#e2e8f0" stroke-width="1.2"/>
            <text x="16" y="-21" fill="#e2e8f0" font-size="8" font-family="monospace" text-anchor="middle">${comp.designator}</text>
            ${pcbPad(0, 0, true)}${pcbPad(2 * PITCH, 0, false)}
          </g>
        `;
      },
    },

    'hc-sr04': {
      type: 'hc-sr04',
      name: 'Ultrasonic HC-SR04',
      category: 'input',
      prefix: 'U',
      defaultProps: { value: 'HC-SR04' },
      pins: [
        { id: 'VCC', name: 'VCC', x: 0, y: 0, schX: -40, schY: -24, pcbX: 0, pcbY: 0, type: 'pwr' },
        { id: 'TRIG', name: 'TRIG', x: PITCH, y: 0, schX: -40, schY: -8, pcbX: PITCH, pcbY: 0, type: 'io' },
        { id: 'ECHO', name: 'ECHO', x: 2 * PITCH, y: 0, schX: -40, schY: 8, pcbX: 2 * PITCH, pcbY: 0, type: 'io' },
        { id: 'GND', name: 'GND', x: 3 * PITCH, y: 0, schX: -40, schY: 24, pcbX: 3 * PITCH, pcbY: 0, type: 'gnd' },
      ],
      bbox: { x: -24, y: -56, w: 96, h: 62 },
      schBbox: { x: -42, y: -34, w: 84, h: 68 },
      pcbBbox: { x: -8, y: -12, w: 64, h: 24 },
      renderBreadboard(comp) {
        return `
          <g filter="url(#dropShadow)">
            ${[0, 1, 2, 3].map(i => `<line x1="${i * PITCH}" y1="0" x2="${i * PITCH}" y2="-10" stroke="#cbd5e1" stroke-width="2.2"/>`).join('')}
            <rect x="-22" y="-54" width="92" height="44" rx="4" fill="#1d4ed8" stroke="#3b82f6" stroke-width="1.5"/>
            <circle cx="0" cy="-32" r="16" fill="#cbd5e1" stroke="#64748b" stroke-width="2"/>
            <circle cx="0" cy="-32" r="11" fill="#334155"/>
            <circle cx="48" cy="-32" r="16" fill="#cbd5e1" stroke="#64748b" stroke-width="2"/>
            <circle cx="48" cy="-32" r="11" fill="#334155"/>
            <text x="24" y="-14" fill="#e0f2fe" font-size="7" font-family="monospace" text-anchor="middle">HC-SR04</text>
          </g>
        `;
      },
      renderSchematic(comp) {
        return `
          <g>
            <rect x="-26" y="-32" width="60" height="64" rx="3" fill="#111827" stroke="#38bdf8" stroke-width="1.8"/>
            <text x="4" y="4" fill="#38bdf8" font-size="8.5" font-weight="700" text-anchor="middle">HC-SR04</text>
            ${this.pins.map(p => `
              <line x1="${p.schX}" y1="${p.schY}" x2="-26" y2="${p.schY}" stroke="#cbd5e1" stroke-width="1.5"/>
              <circle cx="${p.schX}" cy="${p.schY}" r="2.5" fill="#facc15"/>
              <text x="-22" y="${p.schY + 3}" fill="#e2e8f0" font-size="7" font-family="monospace">${p.name}</text>
            `).join('')}
          </g>
        `;
      },
      renderPCB(comp) {
        return `
          <g>
            <rect x="-6" y="-8" width="60" height="16" fill="none" stroke="#e2e8f0" stroke-width="1.2"/>
            <text x="24" y="-11" fill="#e2e8f0" font-size="8" font-family="monospace" text-anchor="middle">${comp.designator}</text>
            ${[0, 1, 2, 3].map(i => pcbPad(i * PITCH, 0, i === 0)).join('')}
          </g>
        `;
      },
    },

    'servo': {
      type: 'servo',
      name: 'SG90 Servo',
      category: 'leds',
      prefix: 'M',
      defaultProps: { value: 'SG90 9g' },
      pins: [
        { id: 'GND', name: 'GND (Brown)', x: 0, y: 0, schX: -32, schY: 16, pcbX: 0, pcbY: 0, type: 'gnd' },
        { id: 'VCC', name: 'VCC (Red)', x: PITCH, y: 0, schX: -32, schY: 0, pcbX: PITCH, pcbY: 0, type: 'pwr' },
        { id: 'SIG', name: 'SIG (Orange)', x: 2 * PITCH, y: 0, schX: -32, schY: -16, pcbX: 2 * PITCH, pcbY: 0, type: 'io' },
      ],
      bbox: { x: -16, y: -62, w: 64, h: 68 },
      schBbox: { x: -34, y: -26, w: 68, h: 52 },
      pcbBbox: { x: -8, y: -10, w: 48, h: 20 },
      renderBreadboard(comp) {
        return `
          <g filter="url(#dropShadow)">
            <line x1="0" y1="0" x2="8" y2="-16" stroke="#78350f" stroke-width="2.5"/>
            <line x1="16" y1="0" x2="16" y2="-16" stroke="#ef4444" stroke-width="2.5"/>
            <line x1="32" y1="0" x2="24" y2="-16" stroke="#f97316" stroke-width="2.5"/>
            <rect x="-10" y="-58" width="52" height="42" rx="4" fill="#2563eb" stroke="#1d4ed8" stroke-width="1.5"/>
            <rect x="-16" y="-44" width="64" height="8" rx="2" fill="#3b82f6"/>
            <circle cx="24" cy="-38" r="11" fill="#f8fafc" stroke="#94a3b8" stroke-width="1.2"/>
            <rect x="20" y="-41" width="24" height="6" rx="3" fill="#f8fafc" stroke="#94a3b8"/>
            <circle cx="24" cy="-38" r="3" fill="#64748b"/>
          </g>
        `;
      },
      renderSchematic(comp) {
        return `
          <g>
            <rect x="-18" y="-24" width="46" height="48" rx="3" fill="#111827" stroke="#38bdf8" stroke-width="1.8"/>
            <text x="5" y="3" fill="#38bdf8" font-size="8.5" font-weight="700" text-anchor="middle">SERVO</text>
            ${this.pins.map(p => `
              <line x1="${p.schX}" y1="${p.schY}" x2="-18" y2="${p.schY}" stroke="#cbd5e1" stroke-width="1.5"/>
              <circle cx="${p.schX}" cy="${p.schY}" r="2.5" fill="#facc15"/>
              <text x="-14" y="${p.schY + 3}" fill="#e2e8f0" font-size="7" font-family="monospace">${p.id}</text>
            `).join('')}
          </g>
        `;
      },
      renderPCB(comp) {
        return `
          <g>
            <rect x="-6" y="-8" width="44" height="16" fill="none" stroke="#e2e8f0" stroke-width="1.2"/>
            <text x="16" y="-11" fill="#e2e8f0" font-size="8" font-family="monospace" text-anchor="middle">${comp.designator}</text>
            ${[0, 1, 2].map(i => pcbPad(i * PITCH, 0, i === 0)).join('')}
          </g>
        `;
      },
    },
  };

  FZ.PARTS = PARTS;
  FZ.PART_LIST = Object.values(PARTS);

  // Get world position of a component's pin in a given view
  FZ.getPinWorldPos = function (comp, pin, view) {
    if (view === 'schematic') {
      const sx = comp.schX ?? comp.x;
      const sy = comp.schY ?? comp.y;
      const p = FZ.rotatePoint(pin.schX, pin.schY, comp.schRot || 0);
      return { x: sx + p.x, y: sy + p.y };
    }
    if (view === 'pcb') {
      const px = comp.pcbX ?? comp.x;
      const py = comp.pcbY ?? comp.y;
      const p = FZ.rotatePoint(pin.pcbX, pin.pcbY, comp.pcbRot || 0);
      return { x: px + p.x, y: py + p.y };
    }
    // breadboard
    const p = FZ.rotatePoint(pin.x, pin.y, comp.rot || 0);
    return { x: comp.x + p.x, y: comp.y + p.y };
  };
})(window.FZ);
