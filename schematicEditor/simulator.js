window.FZ = window.FZ || {};

(function (FZ) {
  // Disjoint Set (Union-Find) for Netlist extraction
  class UnionFind {
    constructor() {
      this.parent = new Map();
    }
    find(x) {
      if (!this.parent.has(x)) this.parent.set(x, x);
      let r = x;
      while (this.parent.get(r) !== r) r = this.parent.get(r);
      let c = x;
      while (c !== r) {
        const next = this.parent.get(c);
        this.parent.set(c, r);
        c = next;
      }
      return r;
    }
    union(a, b) {
      const ra = this.find(a);
      const rb = this.find(b);
      if (ra !== rb) this.parent.set(ra, rb);
    }
  }

  // Build electrical netlist from breadboard geometry, components, and wires
  FZ.buildNetlist = function (state, bbGeo, simPressedButtons) {
    const uf = new UnionFind();
    const pinNodes = []; // { key, comp, pin, x, y }

    // 1. Register all component pins and snap them to breadboard strips
    state.components.forEach(comp => {
      const def = FZ.PARTS[comp.type];
      if (!def) return;
      def.pins.forEach(pin => {
        const key = `${comp.id}:${pin.id}`;
        const pos = FZ.getPinWorldPos(comp, pin, 'breadboard');
        uf.find(key);
        pinNodes.push({ key, comp, pin, x: pos.x, y: pos.y });

        if (bbGeo) {
          const hole = FZ.findNearestBreadboardHole(bbGeo, pos.x, pos.y, 7);
          if (hole) {
            uf.union(key, `strip:${hole.stripId}`);
          }
        }
      });

      // Internal permanent connections for 4-pin tactile pushbuttons (1A-1B and 2A-2B)
      if (comp.type === 'button') {
        uf.union(`${comp.id}:1A`, `${comp.id}:1B`);
        uf.union(`${comp.id}:2A`, `${comp.id}:2B`);
        if (simPressedButtons && simPressedButtons[comp.id]) {
          uf.union(`${comp.id}:1A`, `${comp.id}:2A`);
        }
      }
      // Internal GND connections on Arduino Uno / ESP32
      if (comp.type === 'arduino-uno') {
        uf.union(`${comp.id}:GND`, `${comp.id}:GND2`);
        uf.union(`${comp.id}:GND`, `${comp.id}:GND3`);
      }
      if (comp.type === 'esp32') {
        uf.union(`${comp.id}:GND`, `${comp.id}:GND2`);
      }
    });

    // Helper: resolve a wire endpoint (x,y) to a node key
    const resolveEndpoint = (pt, wireKey) => {
      // Check component pins first
      for (let i = 0; i < pinNodes.length; i++) {
        if (Math.hypot(pinNodes[i].x - pt.x, pinNodes[i].y - pt.y) <= 8) {
          return pinNodes[i].key;
        }
      }
      // Check breadboard holes
      if (bbGeo) {
        const hole = FZ.findNearestBreadboardHole(bbGeo, pt.x, pt.y, 7);
        if (hole) return `strip:${hole.stripId}`;
      }
      // Quantized free-space junction
      const qx = Math.round(pt.x / 8) * 8;
      const qy = Math.round(pt.y / 8) * 8;
      return `pt:${qx},${qy}`;
    };

    // 2. Union wire endpoints
    (state.wires || []).forEach(w => {
      if (!w.points || w.points.length < 2) return;
      const k1 = resolveEndpoint(w.points[0], w.id);
      const k2 = resolveEndpoint(w.points[w.points.length - 1], w.id);
      uf.union(k1, k2);
    });

    // 3. Group pins by root
    const groups = new Map(); // root -> { pins: [], labels: [] }
    pinNodes.forEach(pn => {
      const root = uf.find(pn.key);
      if (!groups.has(root)) groups.set(root, { root, pins: [], pinLabels: [] });
      const g = groups.get(root);
      g.pins.push(pn.key);
      g.pinLabels.push(`${pn.comp.designator}.${pn.pin.name}`);
    });

    const nets = [];
    const pinToNet = new Map();
    let netNum = 1;

    groups.forEach(g => {
      if (g.pins.length < 2) return; // Unconnected single pin isn't a multi-pin net
      // Determine smart net name
      let name = null;
      for (const ref of g.pins) {
        const [cid, pid] = ref.split(':');
        const c = state.components.find(x => x.id === cid);
        if (!c) continue;
        if (pid === 'GND' || pid === 'GND2' || pid === 'GND3' || (c.type === 'battery-9v' && pid === '-')) {
          name = 'GND';
          break;
        }
        if (pid === '5V') name = '5V';
        else if (pid === '3V3') name = '3V3';
        else if (c.type === 'battery-9v' && pid === '+') name = '9V';
        else if (!name && /^D\d+$/.test(pid)) name = pid;
      }
      if (!name) name = `N${String(netNum++).padStart(3, '0')}`;
      const netObj = { id: g.root, name, pins: g.pins, pinLabels: g.pinLabels };
      nets.push(netObj);
      g.pins.forEach(ref => pinToNet.set(ref, netObj));
    });

    return { nets, pinToNet, uf };
  };

  // Interactive Circuit + Arduino Code Simulator
  class CircuitSimulator {
    constructor(onUpdate, onSerial) {
      this.onUpdate = onUpdate;
      this.onSerial = onSerial;
      this.running = false;
      this.pinModes = {};
      this.pinStates = {}; // e.g. { D13: 1, D12: 0, ... }
      this.pressedButtons = {};
      this.compStates = {};
      this.oscPhase = false;
      this._timers = [];
      this._abort = false;
      this._oscInterval = null;
    }

    start(state, bbGeo, code) {
      this.stop();
      this.running = true;
      this._abort = false;
      this.pinModes = {};
      this.pinStates = {};
      this.compStates = {};
      this._stateRef = state;
      this._bbGeoRef = bbGeo;

      // 555 Timer astable oscillator tick (1.6 Hz)
      this._oscInterval = setInterval(() => {
        if (!this.running) return;
        this.oscPhase = !this.oscPhase;
        this.solveCircuit();
      }, 320);

      // Run Arduino sketch if an Arduino/ESP32 is present or code is non-empty
      const hasMcu = state.components.some(c => c.type === 'arduino-uno' || c.type === 'esp32');
      if (hasMcu && code && code.trim()) {
        this.runArduinoSketch(code);
      }

      this.solveCircuit();
    }

    stop() {
      this.running = false;
      this._abort = true;
      this._timers.forEach(t => clearTimeout(t));
      this._timers = [];
      if (this._oscInterval) {
        clearInterval(this._oscInterval);
        this._oscInterval = null;
      }
      this.pinStates = {};
      this.compStates = {};
      if (this.onUpdate) this.onUpdate(this.getSnapshot());
    }

    setButtonPressed(compId, pressed) {
      this.pressedButtons[compId] = !!pressed;
      if (this.running) this.solveCircuit();
    }

    getSnapshot() {
      return {
        running: this.running,
        pinStates: { ...this.pinStates },
        pressedButtons: { ...this.pressedButtons },
        compStates: { ...this.compStates },
      };
    }

    // Solve DC circuit state (LEDs, RGB LEDs, Buzzers, Input pins)
    solveCircuit() {
      if (!this.running || !this._stateRef) return;
      const state = this._stateRef;
      const netlist = FZ.buildNetlist(state, this._bbGeoRef, this.pressedButtons);

      // Build net adjacency through passive series elements (resistors, pots, diodes)
      const netVoltages = new Map(); // netId -> { vHigh: number, hasGnd: boolean }
      const getNetInfo = (id) => {
        if (!netVoltages.has(id)) netVoltages.set(id, { vHigh: -1, hasGnd: false });
        return netVoltages.get(id);
      };

      // Seed active sources
      state.components.forEach(comp => {
        if (comp.type === 'battery-9v') {
          const pNet = netlist.pinToNet.get(`${comp.id}:+`);
          const gNet = netlist.pinToNet.get(`${comp.id}:-`);
          if (pNet) getNetInfo(pNet.id).vHigh = Math.max(getNetInfo(pNet.id).vHigh, 9);
          if (gNet) getNetInfo(gNet.id).hasGnd = true;
        }
        if (comp.type === 'arduino-uno' || comp.type === 'esp32') {
          const gndNet = netlist.pinToNet.get(`${comp.id}:GND`);
          if (gndNet) getNetInfo(gndNet.id).hasGnd = true;
          const v5 = netlist.pinToNet.get(`${comp.id}:5V`) || netlist.pinToNet.get(`${comp.id}:VIN`);
          if (v5) getNetInfo(v5.id).vHigh = Math.max(getNetInfo(v5.id).vHigh, 5);
          const v3 = netlist.pinToNet.get(`${comp.id}:3V3`);
          if (v3) getNetInfo(v3.id).vHigh = Math.max(getNetInfo(v3.id).vHigh, 3.3);

          // Output digital/PWM pins
          Object.entries(this.pinStates).forEach(([pinId, val]) => {
            const pNet = netlist.pinToNet.get(`${comp.id}:${pinId}`);
            if (!pNet) return;
            if (val > 0.05) {
              getNetInfo(pNet.id).vHigh = Math.max(getNetInfo(pNet.id).vHigh, 5 * val);
            } else if (this.pinModes[pinId] === 'OUTPUT') {
              getNetInfo(pNet.id).hasGnd = true;
            }
          });
        }
        // 555 Timer astable output when powered
        if (comp.type === 'ic-555') {
          const vcc = netlist.pinToNet.get(`${comp.id}:8`);
          const gnd = netlist.pinToNet.get(`${comp.id}:1`);
          const out = netlist.pinToNet.get(`${comp.id}:3`);
          if (vcc && gnd && out) {
            // Check after 1 pass or seed if battery present
            const hasPwr = state.components.some(c => c.type === 'battery-9v' || c.type === 'arduino-uno');
            if (hasPwr) {
              if (this.oscPhase) getNetInfo(out.id).vHigh = Math.max(getNetInfo(out.id).vHigh, 5);
              else getNetInfo(out.id).hasGnd = true;
            }
          }
        }
      });

      // Propagate voltages and ground through resistors, potentiometers, and forward diodes (6 iterations)
      for (let iter = 0; iter < 6; iter++) {
        state.components.forEach(comp => {
          if (comp.type === 'resistor') {
            const n1 = netlist.pinToNet.get(`${comp.id}:1`);
            const n2 = netlist.pinToNet.get(`${comp.id}:2`);
            if (!n1 || !n2) return;
            const i1 = getNetInfo(n1.id);
            const i2 = getNetInfo(n2.id);
            const ohms = FZ.parseOhms(comp.props.value);
            const drop = ohms > 50000 ? 0.5 : 0.92;
            if (i1.vHigh > 0) i2.vHigh = Math.max(i2.vHigh, i1.vHigh * drop);
            if (i2.vHigh > 0) i1.vHigh = Math.max(i1.vHigh, i2.vHigh * drop);
            if (i1.hasGnd) i2.hasGnd = true;
            if (i2.hasGnd) i1.hasGnd = true;
          }
          if (comp.type === 'diode') {
            const na = netlist.pinToNet.get(`${comp.id}:A`);
            const nk = netlist.pinToNet.get(`${comp.id}:K`);
            if (!na || !nk) return;
            const ia = getNetInfo(na.id);
            const ik = getNetInfo(nk.id);
            if (ia.vHigh > 0.7) ik.vHigh = Math.max(ik.vHigh, ia.vHigh - 0.7);
            if (ik.hasGnd) ia.hasGnd = true;
          }
          if (comp.type === 'potentiometer') {
            const n1 = netlist.pinToNet.get(`${comp.id}:1`);
            const nw = netlist.pinToNet.get(`${comp.id}:W`);
            const n3 = netlist.pinToNet.get(`${comp.id}:3`);
            const ratio = Math.max(0.05, Number(comp.props.position ?? 50) / 100);
            if (n1 && nw) {
              const i1 = getNetInfo(n1.id), iw = getNetInfo(nw.id);
              if (i1.vHigh > 0) iw.vHigh = Math.max(iw.vHigh, i1.vHigh * ratio);
              if (i1.hasGnd) iw.hasGnd = true;
            }
            if (n3 && nw) {
              const i3 = getNetInfo(n3.id), iw = getNetInfo(nw.id);
              if (i3.vHigh > 0) iw.vHigh = Math.max(iw.vHigh, i3.vHigh * (1 - ratio));
              if (i3.hasGnd) iw.hasGnd = true;
            }
          }
        });
      }

      // Evaluate LEDs, RGB LEDs, and Buzzers
      const newCompStates = {};
      state.components.forEach(comp => {
        if (comp.type === 'led') {
          const na = netlist.pinToNet.get(`${comp.id}:A`);
          const nk = netlist.pinToNet.get(`${comp.id}:K`);
          if (na && nk) {
            const ia = getNetInfo(na.id);
            const ik = getNetInfo(nk.id);
            if (ia.vHigh >= 1.6 && ik.hasGnd) {
              newCompStates[comp.id] = { lit: true, brightness: Math.min(1, ia.vHigh / 4.5) };
            }
          }
        }
        if (comp.type === 'rgb-led') {
          const nk = netlist.pinToNet.get(`${comp.id}:K`);
          if (nk && getNetInfo(nk.id).hasGnd) {
            const nr = netlist.pinToNet.get(`${comp.id}:R`);
            const ng = netlist.pinToNet.get(`${comp.id}:G`);
            const nb = netlist.pinToNet.get(`${comp.id}:B`);
            const r = nr && getNetInfo(nr.id).vHigh >= 1.6 ? 255 : 0;
            const g = ng && getNetInfo(ng.id).vHigh >= 1.6 ? 255 : 0;
            const b = nb && getNetInfo(nb.id).vHigh >= 1.6 ? 255 : 0;
            if (r || g || b) {
              newCompStates[comp.id] = { lit: true, rgbColor: `rgb(${r},${g},${b})` };
            }
          }
        }
        if (comp.type === 'buzzer') {
          const np = netlist.pinToNet.get(`${comp.id}:+`);
          const nn = netlist.pinToNet.get(`${comp.id}:-`);
          if (np && nn && getNetInfo(np.id).vHigh >= 2.0 && getNetInfo(nn.id).hasGnd) {
            newCompStates[comp.id] = { lit: true };
          }
        }
      });

      this._lastNetVoltages = netVoltages;
      this._lastNetlist = netlist;
      this.compStates = newCompStates;

      if (this.onUpdate) this.onUpdate(this.getSnapshot());
    }

    // Read external voltage on an Arduino pin for digitalRead()
    readPinLevel(pinNum) {
      if (!this._stateRef || !this._lastNetlist || !this._lastNetVoltages) return 0;
      const mcu = this._stateRef.components.find(c => c.type === 'arduino-uno' || c.type === 'esp32');
      if (!mcu) return 0;
      const pinId = typeof pinNum === 'number' ? `D${pinNum}` : String(pinNum);
      const net = this._lastNetlist.pinToNet.get(`${mcu.id}:${pinId}`);
      if (!net) return this.pinModes[pinId] === 'INPUT_PULLUP' ? 1 : 0;
      const info = this._lastNetVoltages.get(net.id);
      if (this.pinModes[pinId] === 'INPUT_PULLUP') {
        return info && info.hasGnd ? 0 : 1;
      }
      return info && info.vHigh >= 2.2 ? 1 : 0;
    }

    // Lightweight Arduino C++ -> Async JS transpiler & executor
    runArduinoSketch(source) {
      const self = this;
      const startTime = Date.now();

      // Convert basic Arduino C++ constructs to valid async JS
      let js = source
        .replace(/\/\/[^\n]*/g, '')
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/#define\s+(\w+)\s+([^\n]+)/g, 'const $1 = $2;')
        .replace(/\bconst\s+(?:int|byte|long|unsigned\s+long|float|double|bool|boolean)\s+/g, 'const ')
        .replace(/\b(?:unsigned\s+long|int|byte|long|float|double|bool|boolean|String)\s+(\w+)\s*=/g, 'let $1 =')
        .replace(/\b(?:unsigned\s+long|int|byte|long|float|double|bool|boolean|String)\s+(\w+)\s*;/g, 'let $1 = 0;')
        .replace(/\bvoid\s+setup\s*\(\s*\)/g, 'async function setup()')
        .replace(/\bvoid\s+loop\s*\(\s*\)/g, 'async function loop()')
        .replace(/\bvoid\s+(\w+)\s*\(([^)]*)\)/g, 'async function $1($2)')
        .replace(/\bdelay\s*\(/g, 'await __delay(');

      const api = {
        HIGH: 1,
        LOW: 0,
        INPUT: 'INPUT',
        OUTPUT: 'OUTPUT',
        INPUT_PULLUP: 'INPUT_PULLUP',
        LED_BUILTIN: 13,
        pinMode(pin, mode) {
          const id = typeof pin === 'number' ? `D${pin}` : String(pin);
          self.pinModes[id] = mode;
        },
        digitalWrite(pin, val) {
          const id = typeof pin === 'number' ? `D${pin}` : String(pin);
          self.pinStates[id] = val ? 1 : 0;
          self.solveCircuit();
        },
        analogWrite(pin, val) {
          const id = typeof pin === 'number' ? `D${pin}` : String(pin);
          self.pinStates[id] = Math.max(0, Math.min(1, Number(val) / 255));
          self.solveCircuit();
        },
        digitalRead(pin) {
          return self.readPinLevel(pin);
        },
        millis() {
          return Date.now() - startTime;
        },
        Serial: {
          begin(baud) {
            if (self.onSerial) self.onSerial(`[Serial started @ ${baud} baud]\n`);
          },
          print(msg) {
            if (self.onSerial) self.onSerial(String(msg));
          },
          println(msg) {
            if (self.onSerial) self.onSerial(String(msg ?? '') + '\n');
          },
        },
        __delay(ms) {
          return new Promise((resolve, reject) => {
            if (self._abort) return reject(new Error('ABORT'));
            const t = setTimeout(() => {
              if (self._abort) reject(new Error('ABORT'));
              else resolve();
            }, Math.max(16, Math.min(ms, 10000)));
            self._timers.push(t);
          });
        },
      };

      const wrapper = `
        const { HIGH, LOW, INPUT, OUTPUT, INPUT_PULLUP, LED_BUILTIN, pinMode, digitalWrite, analogWrite, digitalRead, millis, Serial, __delay } = api;
        ${js}
        return (async () => {
          if (typeof setup === 'function') await setup();
          while (!isAborted()) {
            if (typeof loop === 'function') await loop();
            await __delay(20);
          }
        })();
      `;

      try {
        const fn = new Function('api', 'isAborted', wrapper);
        fn(api, () => self._abort).catch(err => {
          if (err && err.message !== 'ABORT' && self.onSerial) {
            self.onSerial(`\n[Runtime Error] ${err.message}\n`);
          }
        });
      } catch (err) {
        if (this.onSerial) {
          this.onSerial(`[Compile Error] ${err.message}\n`);
        }
      }
    }
  }

  FZ.CircuitSimulator = CircuitSimulator;
})(window.FZ);
