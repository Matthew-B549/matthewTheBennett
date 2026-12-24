window.FZ = window.FZ || {};

(function (FZ) {
  const PITCH = FZ.PITCH || 16;

  // Application State
  const app = {
    view: 'breadboard', // 'breadboard' | 'schematic' | 'pcb' | 'code'
    tool: 'select',     // 'select' | 'wire' | 'delete'
    wireColor: '#ef4444',
    wireStyle: 'curved',
    pcbLayer: 'top',
    pcbTraceWidth: 3.4,
    snap: true,
    showNets: true,

    // Viewport pan/zoom
    panX: 40,
    panY: 16,
    zoom: 1,

    // Selection & interaction
    selectedId: null,
    selectedType: null, // 'component' | 'wire' | 'trace'
    highlightedStrip: null,
    drawingWire: null, // { points: [{x,y}], previewPt: {x,y} }
    draggingComp: null, // { comp, startMouse, startX, startY }
    panning: null,
    spaceDown: false,

    // Drawer & logs
    drawerTab: 'netlist',
    drcLog: [],
    serialText: '',

    // Undo / Redo stacks
    history: [],
    future: [],

    // Circuit document
    state: null,
    bbGeo: null,
    netlist: { nets: [], pinToNet: new Map() },
    simState: { running: false, pinStates: {}, pressedButtons: {}, compStates: {} },
  };

  // DOM references
  const $ = (id) => document.getElementById(id);
  const svgEl = $('mainSvg');
  const viewportGroup = $('viewportGroup');
  const layerBoard = $('layerBoard');
  const layerNets = $('layerNets');
  const layerComponents = $('layerComponents');
  const layerWires = $('layerWires');
  const layerOverlay = $('layerOverlay');

  // Simulator instance
  const simulator = new FZ.CircuitSimulator(
    (snap) => {
      app.simState = snap;
      renderAll();
      updatePinStatesUI();
    },
    (text) => {
      app.serialText += text;
      if (app.serialText.length > 8000) app.serialText = app.serialText.slice(-8000);
      const out = $('serialOutput');
      if (out) {
        out.textContent = app.serialText;
        out.scrollTop = out.scrollHeight;
      }
      if (app.drawerTab === 'serial') renderDrawerContent();
    }
  );

  // Toast helper
  function toast(msg) {
    const c = $('toastContainer');
    const el = document.createElement('div');
    el.className = 'toast';
    el.textContent = msg;
    c.appendChild(el);
    setTimeout(() => el.remove(), 2600);
  }

  // Deep clone helper
  function clone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function pushHistory() {
    app.history.push(clone(app.state));
    if (app.history.length > 50) app.history.shift();
    app.future = [];
    autoSave();
  }

  function autoSave() {
    try {
      localStorage.setItem('fritzing_studio_autosave', JSON.stringify(app.state));
    } catch (_) {}
  }

  function undo() {
    if (!app.history.length) return;
    app.future.push(clone(app.state));
    app.state = app.history.pop();
    rebuildGeometryAndNetlist();
    renderAll();
    renderInspector();
    toast('Undo');
  }

  function redo() {
    if (!app.future.length) return;
    app.history.push(clone(app.state));
    app.state = app.future.pop();
    rebuildGeometryAndNetlist();
    renderAll();
    renderInspector();
    toast('Redo');
  }

  function loadExample(key) {
    const ex = FZ.EXAMPLES[key];
    if (!ex) return;
    if (simulator.running) toggleSimulate();
    app.state = clone(ex);
    app.selectedId = null;
    app.selectedType = null;
    app.drawingWire = null;
    app.history = [];
    app.future = [];
    $('codeEditor').value = app.state.code || '';
    updateLineNumbers();
    rebuildGeometryAndNetlist();
    fitView();
    renderAll();
    renderInspector();
    toast(`Loaded example: ${ex.projectName}`);
  }

  function newBlankProject() {
    if (simulator.running) toggleSimulate();
    app.state = {
      projectName: 'Untitled Circuit',
      breadboardCols: 30,
      components: [],
      wires: [],
      pcb: { x: 160, y: 110, width: 540, height: 360, color: 'green', traces: [] },
      code: FZ.CODE_TEMPLATES.blink,
    };
    app.selectedId = null;
    app.selectedType = null;
    app.drawingWire = null;
    app.history = [];
    app.future = [];
    $('codeEditor').value = app.state.code;
    updateLineNumbers();
    rebuildGeometryAndNetlist();
    fitView();
    renderAll();
    renderInspector();
    toast('Created new blank project');
  }

  function rebuildGeometryAndNetlist() {
    app.bbGeo = FZ.buildBreadboardGeometry(app.state.breadboardCols || 30);
    app.netlist = FZ.buildNetlist(app.state, app.bbGeo, app.simState.pressedButtons);
    $('netCount').textContent = app.netlist.nets.length;
    $('bomCount').textContent = app.state.components.length;
    if (!$('bottomDrawer').classList.contains('collapsed')) {
      renderDrawerContent();
    }
  }

  // Coordinate conversions
  function clientToWorld(clientX, clientY) {
    const rect = svgEl.getBoundingClientRect();
    return {
      x: (clientX - rect.left - app.panX) / app.zoom,
      y: (clientY - rect.top - app.panY) / app.zoom,
    };
  }

  function snapCoord(val) {
    return app.snap ? Math.round(val / PITCH) * PITCH : Math.round(val);
  }

  function updateViewportTransform() {
    viewportGroup.setAttribute('transform', `translate(${app.panX},${app.panY}) scale(${app.zoom})`);
    $('zoomLabel').textContent = Math.round(app.zoom * 100) + '%';
  }

  function fitView() {
    const rect = svgEl.getBoundingClientRect();
    if (app.view === 'breadboard') {
      app.zoom = Math.min(1.05, Math.max(0.65, (rect.width - 80) / 860));
      app.panX = Math.max(20, (rect.width - 780 * app.zoom) / 2 - 80 * app.zoom);
      app.panY = 18;
    } else if (app.view === 'schematic') {
      app.zoom = Math.min(1, (rect.width - 60) / 1020);
      app.panX = 20;
      app.panY = 10;
    } else if (app.view === 'pcb') {
      app.zoom = Math.min(1.1, (rect.width - 80) / 760);
      app.panX = 40;
      app.panY = 20;
    }
    updateViewportTransform();
  }

  // Generate next unique designator for a component type (R1, R2, LED1...)
  function nextDesignator(type) {
    const def = FZ.PARTS[type];
    const prefix = def ? def.prefix : 'X';
    let max = 0;
    app.state.components.forEach(c => {
      const m = String(c.designator || '').match(new RegExp(`^${prefix}(\\d+)$`));
      if (m) max = Math.max(max, parseInt(m[1], 10));
    });
    return `${prefix}${max + 1}`;
  }

  function addComponent(type, worldX, worldY) {
    const def = FZ.PARTS[type];
    if (!def) return;
    pushHistory();
    const x = snapCoord(worldX);
    const y = snapCoord(worldY);
    const pcb = app.state.pcb;
    const idx = app.state.components.length;
    const comp = {
      id: 'c_' + Date.now() + '_' + Math.random().toString(36).slice(2, 5),
      type,
      designator: nextDesignator(type),
      x,
      y,
      rot: 0,
      schX: 240 + (idx % 4) * 160,
      schY: 180 + Math.floor(idx / 4) * 140,
      schRot: 0,
      pcbX: snapCoord(pcb.x + 64 + (idx % 4) * 112),
      pcbY: snapCoord(pcb.y + 64 + Math.floor(idx / 4) * 96),
      pcbRot: 0,
      props: clone(def.defaultProps || {}),
    };
    app.state.components.push(comp);
    app.selectedId = comp.id;
    app.selectedType = 'component';
    rebuildGeometryAndNetlist();
    renderAll();
    renderInspector();
    toast(`Added ${comp.designator} (${def.name})`);
  }

  function deleteSelected() {
    if (!app.selectedId) return;
    pushHistory();
    if (app.selectedType === 'component') {
      app.state.components = app.state.components.filter(c => c.id !== app.selectedId);
    } else if (app.selectedType === 'wire') {
      app.state.wires = app.state.wires.filter(w => w.id !== app.selectedId);
    } else if (app.selectedType === 'trace') {
      app.state.pcb.traces = app.state.pcb.traces.filter(t => t.id !== app.selectedId);
    }
    app.selectedId = null;
    app.selectedType = null;
    rebuildGeometryAndNetlist();
    renderAll();
    renderInspector();
  }

  function rotateSelected() {
    if (app.selectedType !== 'component' || !app.selectedId) return;
    const comp = app.state.components.find(c => c.id === app.selectedId);
    if (!comp) return;
    pushHistory();
    if (app.view === 'schematic') comp.schRot = ((comp.schRot || 0) + 90) % 360;
    else if (app.view === 'pcb') comp.pcbRot = ((comp.pcbRot || 0) + 90) % 360;
    else comp.rot = ((comp.rot || 0) + 90) % 360;
    rebuildGeometryAndNetlist();
    renderAll();
    renderInspector();
  }

  function duplicateSelected() {
    if (app.selectedType !== 'component' || !app.selectedId) return;
    const comp = app.state.components.find(c => c.id === app.selectedId);
    if (!comp) return;
    pushHistory();
    const copy = clone(comp);
    copy.id = 'c_' + Date.now() + '_' + Math.random().toString(36).slice(2, 5);
    copy.designator = nextDesignator(comp.type);
    copy.x += 32;
    copy.y += 32;
    copy.schX = (copy.schX || copy.x) + 48;
    copy.schY = (copy.schY || copy.y) + 48;
    copy.pcbX = (copy.pcbX || copy.x) + 32;
    copy.pcbY = (copy.pcbY || copy.y) + 32;
    app.state.components.push(copy);
    app.selectedId = copy.id;
    rebuildGeometryAndNetlist();
    renderAll();
    renderInspector();
    toast(`Duplicated as ${copy.designator}`);
  }

  // Main Canvas Renderer
  function renderAll() {
    if (app.view === 'code') return;

    if (app.view === 'breadboard') {
      renderBreadboardView();
    } else if (app.view === 'schematic') {
      const res = FZ.renderSchematicView(app.state, app.netlist, app.simState);
      layerBoard.innerHTML = res.board;
      layerNets.innerHTML = res.nets;
      layerComponents.innerHTML = res.comps;
      layerWires.innerHTML = res.wires;
    } else if (app.view === 'pcb') {
      const res = FZ.renderPCBView(app.state, app.netlist);
      layerBoard.innerHTML = res.board;
      layerNets.innerHTML = res.nets;
      layerComponents.innerHTML = res.comps;
      layerWires.innerHTML = res.wires;
    }
    renderOverlay();
  }

  function renderBreadboardView() {
    layerBoard.innerHTML = FZ.renderBreadboardBase(app.bbGeo, app.showNets ? app.highlightedStrip : null);
    layerNets.innerHTML = '';

    // Components
    let compsHtml = '';
    app.state.components.forEach(comp => {
      const def = FZ.PARTS[comp.type];
      if (!def) return;
      const sel = app.selectedId === comp.id && app.selectedType === 'component';
      const bb = def.bbox;
      const pinHits = def.pins.map(pin => `
        <circle class="pin-hit" data-comp-id="${comp.id}" data-pin-id="${pin.id}" cx="${pin.x}" cy="${pin.y}" r="6.5">
          <title>${comp.designator}.${pin.name}</title>
        </circle>
      `).join('');

      compsHtml += `
        <g class="comp-group ${sel ? 'selected' : ''}" data-comp-id="${comp.id}" transform="translate(${comp.x},${comp.y}) rotate(${comp.rot || 0})">
          <rect class="selection-ring" x="${bb.x - 4}" y="${bb.y - 4}" width="${bb.w + 8}" height="${bb.h + 8}" rx="5" fill="transparent" stroke="transparent"/>
          ${def.renderBreadboard(comp, app.simState)}
          ${pinHits}
        </g>
      `;
    });
    layerComponents.innerHTML = compsHtml;

    // Jumper Wires
    let wiresHtml = '';
    (app.state.wires || []).forEach(w => {
      const d = FZ.buildWirePathD(w.points, w.style || 'curved');
      const sel = app.selectedId === w.id && app.selectedType === 'wire';
      const p0 = w.points[0];
      const p1 = w.points[w.points.length - 1];
      wiresHtml += `
        <g class="wire-group" data-wire-id="${w.id}">
          <path d="${d}" fill="none" stroke="rgba(0,0,0,0.45)" stroke-width="5.6" stroke-linecap="round" stroke-linejoin="round" transform="translate(0,2)"/>
          <path class="wire-path ${sel ? 'selected' : ''}" data-wire-id="${w.id}" d="${d}" fill="none" stroke="${w.color || '#ef4444'}" stroke-width="${sel ? 4.4 : 3.4}" stroke-linecap="round" stroke-linejoin="round"/>
          <circle cx="${p0.x}" cy="${p0.y}" r="3.2" fill="#e2e8f0" stroke="${w.color || '#ef4444'}" stroke-width="1.5"/>
          <circle cx="${p1.x}" cy="${p1.y}" r="3.2" fill="#e2e8f0" stroke="${w.color || '#ef4444'}" stroke-width="1.5"/>
        </g>
      `;
    });
    layerWires.innerHTML = wiresHtml;
  }

  function renderOverlay() {
    if (!app.drawingWire || !app.drawingWire.points.length) {
      layerOverlay.innerHTML = '';
      return;
    }
    const pts = [...app.drawingWire.points];
    if (app.drawingWire.previewPt) pts.push(app.drawingWire.previewPt);
    const isPcb = app.view === 'pcb';
    const color = isPcb ? (app.pcbLayer === 'bottom' ? '#38bdf8' : '#f87171') : app.wireColor;
    const d = isPcb
      ? pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ')
      : FZ.buildWirePathD(pts, app.wireStyle);
    const last = pts[pts.length - 1];
    layerOverlay.innerHTML = `
      <path d="${d}" fill="none" stroke="${color}" stroke-width="${isPcb ? app.pcbTraceWidth : 3.4}" stroke-dasharray="6 4" stroke-linecap="round" opacity="0.9"/>
      <circle cx="${pts[0].x}" cy="${pts[0].y}" r="4.5" fill="#facc15"/>
      <circle cx="${last.x}" cy="${last.y}" r="4" fill="#38bdf8"/>
    `;
  }

  // Find snap target (pin or breadboard hole) under world point
  function resolveSnapTarget(worldPt) {
    // 1. Check component pins in current view
    for (const comp of app.state.components) {
      const def = FZ.PARTS[comp.type];
      if (!def) continue;
      for (const pin of def.pins) {
        const pos = FZ.getPinWorldPos(comp, pin, app.view);
        if (Math.hypot(pos.x - worldPt.x, pos.y - worldPt.y) <= 9) {
          return { x: pos.x, y: pos.y, kind: 'pin', label: `${comp.designator}.${pin.name}` };
        }
      }
    }
    // 2. Check breadboard holes
    if (app.view === 'breadboard' && app.bbGeo) {
      const hole = FZ.findNearestBreadboardHole(app.bbGeo, worldPt.x, worldPt.y, 8);
      if (hole) {
        return { x: hole.x, y: hole.y, kind: 'hole', label: hole.label, stripId: hole.stripId };
      }
    }
    return { x: snapCoord(worldPt.x), y: snapCoord(worldPt.y), kind: 'grid' };
  }

  // Canvas Mouse Interactions
  svgEl.addEventListener('mousedown', (e) => {
    if (app.view === 'code') return;
    const worldPt = clientToWorld(e.clientX, e.clientY);

    // Middle click or Space+Left click -> Pan
    if (e.button === 1 || (e.button === 0 && app.spaceDown)) {
      app.panning = { startX: e.clientX, startY: e.clientY, origPanX: app.panX, origPanY: app.panY };
      svgEl.classList.add('panning');
      return;
    }
    if (e.button !== 0) return;

    const target = e.target;

    // Interactive Pushbutton click during Simulation!
    const btnEl = target.closest && target.closest('.interactive-btn');
    if (btnEl && simulator.running && app.tool === 'select') {
      const cid = btnEl.dataset.compId;
      simulator.setButtonPressed(cid, true);
      const release = () => {
        simulator.setButtonPressed(cid, false);
        window.removeEventListener('mouseup', release);
      };
      window.addEventListener('mouseup', release);
      return;
    }

    // Delete Tool
    if (app.tool === 'delete') {
      const wireEl = target.closest && target.closest('[data-wire-id]');
      if (wireEl) {
        pushHistory();
        app.state.wires = app.state.wires.filter(w => w.id !== wireEl.dataset.wireId);
        rebuildGeometryAndNetlist();
        renderAll();
        return;
      }
      const traceEl = target.closest && target.closest('[data-trace-id]');
      if (traceEl) {
        pushHistory();
        app.state.pcb.traces = app.state.pcb.traces.filter(t => t.id !== traceEl.dataset.traceId);
        renderAll();
        return;
      }
      const compEl = target.closest && target.closest('.comp-group');
      if (compEl) {
        pushHistory();
        app.state.components = app.state.components.filter(c => c.id !== compEl.dataset.compId);
        rebuildGeometryAndNetlist();
        renderAll();
        renderInspector();
        return;
      }
      return;
    }

    // Wire / PCB Trace Drawing Tool (or clicking directly on a pin/hole in Breadboard/PCB)
    const clickedPin = target.classList && target.classList.contains('pin-hit');
    const clickedHole = target.classList && target.classList.contains('bb-hole');

    if ((app.tool === 'wire' || ((clickedPin || clickedHole) && app.tool === 'select')) && (app.view === 'breadboard' || app.view === 'pcb')) {
      const snap = resolveSnapTarget(worldPt);
      if (!app.drawingWire) {
        app.drawingWire = { points: [{ x: snap.x, y: snap.y }], previewPt: { x: snap.x, y: snap.y } };
        renderOverlay();
      } else {
        const startPt = app.drawingWire.points[0];
        if (Math.hypot(snap.x - startPt.x, snap.y - startPt.y) < 4) {
          app.drawingWire = null;
          renderOverlay();
          return;
        }
        // Finish wire if clicked on a pin or hole, otherwise add waypoint
        if (snap.kind === 'pin' || snap.kind === 'hole') {
          app.drawingWire.points.push({ x: snap.x, y: snap.y });
          commitDrawingWire();
        } else {
          app.drawingWire.points.push({ x: snap.x, y: snap.y });
          renderOverlay();
        }
      }
      return;
    }

    // Select / Drag Component
    const compEl = target.closest && target.closest('.comp-group');
    if (compEl) {
      const cid = compEl.dataset.compId;
      const comp = app.state.components.find(c => c.id === cid);
      if (comp) {
        app.selectedId = cid;
        app.selectedType = 'component';
        const sx = app.view === 'schematic' ? (comp.schX ?? comp.x) : app.view === 'pcb' ? (comp.pcbX ?? comp.x) : comp.x;
        const sy = app.view === 'schematic' ? (comp.schY ?? comp.y) : app.view === 'pcb' ? (comp.pcbY ?? comp.y) : comp.y;
        app.draggingComp = { comp, startMouse: worldPt, startX: sx, startY: sy, moved: false };
        renderAll();
        renderInspector();
      }
      return;
    }

    // Select Wire
    const wireEl = target.closest && target.closest('[data-wire-id]');
    if (wireEl) {
      app.selectedId = wireEl.dataset.wireId;
      app.selectedType = 'wire';
      renderAll();
      renderInspector();
      return;
    }

    // Select PCB Trace
    const traceEl = target.closest && target.closest('[data-trace-id]');
    if (traceEl) {
      app.selectedId = traceEl.dataset.traceId;
      app.selectedType = 'trace';
      renderAll();
      renderInspector();
      return;
    }

    // Clicked empty background -> Deselect + allow panning
    app.selectedId = null;
    app.selectedType = null;
    app.panning = { startX: e.clientX, startY: e.clientY, origPanX: app.panX, origPanY: app.panY };
    svgEl.classList.add('panning');
    renderAll();
    renderInspector();
  });

  svgEl.addEventListener('dblclick', () => {
    if (app.drawingWire && app.drawingWire.points.length >= 2) {
      commitDrawingWire();
    }
  });

  function commitDrawingWire() {
    if (!app.drawingWire || app.drawingWire.points.length < 2) {
      app.drawingWire = null;
      renderOverlay();
      return;
    }
    pushHistory();
    if (app.view === 'pcb') {
      const tr = {
        id: 'tr_' + Date.now() + '_' + Math.random().toString(36).slice(2, 5),
        layer: app.pcbLayer,
        width: app.pcbTraceWidth,
        points: app.drawingWire.points,
      };
      app.state.pcb.traces.push(tr);
      app.selectedId = tr.id;
      app.selectedType = 'trace';
    } else {
      const w = {
        id: 'w_' + Date.now() + '_' + Math.random().toString(36).slice(2, 5),
        color: app.wireColor,
        style: app.wireStyle,
        points: app.drawingWire.points,
      };
      app.state.wires.push(w);
      app.selectedId = w.id;
      app.selectedType = 'wire';
    }
    app.drawingWire = null;
    rebuildGeometryAndNetlist();
    if (simulator.running) simulator.solveCircuit();
    renderAll();
    renderInspector();
  }

  window.addEventListener('mousemove', (e) => {
    if (app.view === 'code') return;

    if (app.panning) {
      app.panX = app.panning.origPanX + (e.clientX - app.panning.startX);
      app.panY = app.panning.origPanY + (e.clientY - app.panning.startY);
      updateViewportTransform();
      return;
    }

    const worldPt = clientToWorld(e.clientX, e.clientY);
    $('hudCoords').textContent = `X: ${Math.round(worldPt.x)}, Y: ${Math.round(worldPt.y)}`;

    if (app.draggingComp) {
      const d = app.draggingComp;
      const dx = worldPt.x - d.startMouse.x;
      const dy = worldPt.y - d.startMouse.y;
      if (!d.moved && Math.hypot(dx, dy) > 3) {
        pushHistory();
        d.moved = true;
      }
      const nx = snapCoord(d.startX + dx);
      const ny = snapCoord(d.startY + dy);
      if (app.view === 'schematic') {
        d.comp.schX = nx;
        d.comp.schY = ny;
      } else if (app.view === 'pcb') {
        d.comp.pcbX = nx;
        d.comp.pcbY = ny;
      } else {
        d.comp.x = nx;
        d.comp.y = ny;
      }
      renderAll();
      return;
    }

    if (app.drawingWire) {
      const snap = resolveSnapTarget(worldPt);
      app.drawingWire.previewPt = { x: snap.x, y: snap.y };
      renderOverlay();
    }

    // Highlight breadboard strip on hover
    if (app.view === 'breadboard' && app.showNets && app.bbGeo) {
      const hole = FZ.findNearestBreadboardHole(app.bbGeo, worldPt.x, worldPt.y, 7);
      const nextStrip = hole ? hole.stripId : null;
      if (nextStrip !== app.highlightedStrip) {
        app.highlightedStrip = nextStrip;
        layerBoard.innerHTML = FZ.renderBreadboardBase(app.bbGeo, app.highlightedStrip);
      }
    }
  });

  window.addEventListener('mouseup', () => {
    if (app.panning) {
      app.panning = null;
      svgEl.classList.remove('panning');
    }
    if (app.draggingComp) {
      const moved = app.draggingComp.moved;
      app.draggingComp = null;
      if (moved) {
        rebuildGeometryAndNetlist();
        if (simulator.running) simulator.solveCircuit();
        renderAll();
        renderInspector();
      }
    }
  });

  // Mouse Wheel Zoom
  svgEl.addEventListener('wheel', (e) => {
    e.preventDefault();
    const rect = svgEl.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    const factor = e.deltaY < 0 ? 1.12 : 0.89;
    const newZoom = Math.min(2.6, Math.max(0.35, app.zoom * factor));
    app.panX = mx - (mx - app.panX) * (newZoom / app.zoom);
    app.panY = my - (my - app.panY) * (newZoom / app.zoom);
    app.zoom = newZoom;
    updateViewportTransform();
  }, { passive: false });

  // Drag & Drop from Parts Library onto SVG Canvas
  const canvasContainer = $('canvasContainer');
  canvasContainer.addEventListener('dragover', (e) => e.preventDefault());
  canvasContainer.addEventListener('drop', (e) => {
    e.preventDefault();
    const partType = e.dataTransfer.getData('text/plain');
    if (partType && FZ.PARTS[partType]) {
      const pt = clientToWorld(e.clientX, e.clientY);
      addComponent(partType, pt.x, pt.y);
    }
  });

  // Render Parts Library Sidebar
  function renderPartsBin() {
    const query = ($('partsSearch').value || '').toLowerCase().trim();
    const activeCat = document.querySelector('.cat-pill.active')?.dataset.cat || 'all';
    const filtered = FZ.PART_LIST.filter(p => {
      const catOk = activeCat === 'all' || p.category === activeCat;
      const qOk = !query || p.name.toLowerCase().includes(query) || p.type.toLowerCase().includes(query);
      return catOk && qOk;
    });
    $('partsCount').textContent = filtered.length;
    const grid = $('partsGrid');
    grid.innerHTML = filtered.map(p => {
      const bb = p.bbox;
      const pad = 8;
      const vb = `${bb.x - pad} ${bb.y - pad} ${bb.w + pad * 2} ${bb.h + pad * 2}`;
      const dummyComp = { id: 'prev', designator: p.prefix + '1', props: p.defaultProps || {} };
      return `
        <div class="part-card" draggable="true" data-part-type="${p.type}" title="Click or drag to add ${p.name}">
          <svg viewBox="${vb}" preserveAspectRatio="xMidYMid meet">${p.renderBreadboard(dummyComp, null)}</svg>
          <div class="part-card-name">${p.name}</div>
        </div>
      `;
    }).join('');

    grid.querySelectorAll('.part-card').forEach(card => {
      card.addEventListener('dragstart', (e) => {
        e.dataTransfer.setData('text/plain', card.dataset.partType);
      });
      card.addEventListener('click', () => {
        if (app.view === 'code') switchView('breadboard');
        const rect = svgEl.getBoundingClientRect();
        const center = clientToWorld(rect.left + rect.width / 2, rect.top + rect.height / 2);
        addComponent(card.dataset.partType, center.x, center.y);
      });
    });
  }

  // Render Right Inspector Panel
  function renderInspector() {
    const body = $('inspectorBody');
    const title = $('inspectorTitle');

    if (app.selectedType === 'component' && app.selectedId) {
      const comp = app.state.components.find(c => c.id === app.selectedId);
      if (comp) {
        const def = FZ.PARTS[comp.type];
        title.textContent = `${comp.designator} — ${def.name}`;
        const rot = app.view === 'schematic' ? (comp.schRot || 0) : app.view === 'pcb' ? (comp.pcbRot || 0) : (comp.rot || 0);

        let extraFields = '';
        if (comp.type === 'led') {
          extraFields += `
            <div class="insp-row">
              <label>LED Color</label>
              <select id="inspLedColor">
                ${['red', 'green', 'blue', 'yellow', 'white'].map(c => `<option value="${c}" ${comp.props.color === c ? 'selected' : ''}>${c.toUpperCase()}</option>`).join('')}
              </select>
            </div>`;
        }
        if (comp.type === 'potentiometer') {
          extraFields += `
            <div class="insp-row">
              <label>Dial Position: <strong id="potValLbl">${comp.props.position ?? 50}%</strong></label>
              <input id="inspPotPos" type="range" min="0" max="100" value="${comp.props.position ?? 50}" />
            </div>`;
        }

        const pinItems = def.pins.map(p => {
          const net = app.netlist.pinToNet.get(`${comp.id}:${p.id}`);
          return `<div class="pin-list-item"><span>${p.name}</span><span style="color:${net ? '#4ade80' : '#64748b'}">${net ? net.name : 'NC'}</span></div>`;
        }).join('');

        body.innerHTML = `
          <div class="insp-section">
            <div class="insp-section-title">Properties</div>
            <div class="insp-row">
              <label>Designator</label>
              <input id="inspDesig" type="text" value="${comp.designator}" />
            </div>
            <div class="insp-row">
              <label>Value / Spec ${comp.type === 'resistor' ? '(updates color bands!)' : ''}</label>
              <input id="inspValue" type="text" value="${comp.props.value || ''}" />
            </div>
            ${extraFields}
            <div class="insp-row">
              <label>Rotation</label>
              <select id="inspRot">
                ${[0, 90, 180, 270].map(r => `<option value="${r}" ${rot === r ? 'selected' : ''}>${r}°</option>`).join('')}
              </select>
            </div>
            <div class="insp-actions">
              <button id="inspBtnDup" class="btn">Duplicate</button>
              <button id="inspBtnDel" class="btn btn-danger">Delete</button>
            </div>
          </div>
          <div class="insp-section">
            <div class="insp-section-title">Pinout &amp; Nets (${def.pins.length} pins)</div>
            <div class="pin-list">${pinItems}</div>
          </div>
        `;

        $('inspDesig').addEventListener('change', (e) => {
          pushHistory();
          comp.designator = e.target.value.trim() || comp.designator;
          rebuildGeometryAndNetlist();
          renderAll();
          renderInspector();
        });
        $('inspValue').addEventListener('input', (e) => {
          comp.props.value = e.target.value;
          renderAll();
          if (simulator.running) simulator.solveCircuit();
        });
        $('inspRot').addEventListener('change', (e) => {
          pushHistory();
          const v = parseInt(e.target.value, 10);
          if (app.view === 'schematic') comp.schRot = v;
          else if (app.view === 'pcb') comp.pcbRot = v;
          else comp.rot = v;
          rebuildGeometryAndNetlist();
          renderAll();
        });
        if ($('inspLedColor')) {
          $('inspLedColor').addEventListener('change', (e) => {
            pushHistory();
            comp.props.color = e.target.value;
            renderAll();
          });
        }
        if ($('inspPotPos')) {
          $('inspPotPos').addEventListener('input', (e) => {
            comp.props.position = parseInt(e.target.value, 10);
            $('potValLbl').textContent = comp.props.position + '%';
            renderAll();
            if (simulator.running) simulator.solveCircuit();
          });
        }
        $('inspBtnDup').addEventListener('click', duplicateSelected);
        $('inspBtnDel').addEventListener('click', deleteSelected);
        return;
      }
    }

    if (app.selectedType === 'wire' && app.selectedId) {
      const w = app.state.wires.find(x => x.id === app.selectedId);
      if (w) {
        title.textContent = 'Jumper Wire';
        body.innerHTML = `
          <div class="insp-section">
            <div class="insp-section-title">Wire Properties</div>
            <div class="insp-row">
              <label>Wire Color</label>
              <input id="inspWireColor" type="color" value="${w.color || '#ef4444'}" />
            </div>
            <div class="insp-row">
              <label>Routing Style</label>
              <select id="inspWireStyle">
                <option value="curved" ${w.style === 'curved' ? 'selected' : ''}>Curved</option>
                <option value="ortho" ${w.style === 'ortho' ? 'selected' : ''}>Orthogonal</option>
                <option value="straight" ${w.style === 'straight' ? 'selected' : ''}>Straight</option>
              </select>
            </div>
            <div class="insp-actions">
              <button id="inspBtnDel" class="btn btn-danger">Delete Wire</button>
            </div>
          </div>
        `;
        $('inspWireColor').addEventListener('input', (e) => { w.color = e.target.value; renderAll(); });
        $('inspWireStyle').addEventListener('change', (e) => { w.style = e.target.value; renderAll(); });
        $('inspBtnDel').addEventListener('click', deleteSelected);
        return;
      }
    }

    if (app.selectedType === 'trace' && app.selectedId) {
      const tr = app.state.pcb.traces.find(x => x.id === app.selectedId);
      if (tr) {
        title.textContent = 'PCB Copper Trace';
        body.innerHTML = `
          <div class="insp-section">
            <div class="insp-section-title">Trace Properties</div>
            <div class="insp-row">
              <label>Copper Layer</label>
              <select id="inspTraceLayer">
                <option value="top" ${tr.layer === 'top' ? 'selected' : ''}>Top Copper (Red)</option>
                <option value="bottom" ${tr.layer === 'bottom' ? 'selected' : ''}>Bottom Copper (Blue)</option>
              </select>
            </div>
            <div class="insp-row">
              <label>Width (px)</label>
              <input id="inspTraceW" type="number" step="0.5" min="1.5" max="10" value="${tr.width || 3.4}" />
            </div>
            <div class="insp-actions">
              <button id="inspBtnDel" class="btn btn-danger">Delete Trace</button>
            </div>
          </div>
        `;
        $('inspTraceLayer').addEventListener('change', (e) => { tr.layer = e.target.value; renderAll(); });
        $('inspTraceW').addEventListener('change', (e) => { tr.width = parseFloat(e.target.value) || 3.4; renderAll(); });
        $('inspBtnDel').addEventListener('click', deleteSelected);
        return;
      }
    }

    // Default: Project & Board Settings
    title.textContent = 'Project & Board';
    const pcb = app.state.pcb;
    body.innerHTML = `
      <div class="insp-section">
        <div class="insp-section-title">Project</div>
        <div class="insp-row">
          <label>Project Name</label>
          <input id="inspProjName" type="text" value="${app.state.projectName || ''}" />
        </div>
        <div class="insp-row">
          <label>Breadboard Size</label>
          <select id="inspBbCols">
            <option value="30" ${(app.state.breadboardCols || 30) === 30 ? 'selected' : ''}>Half+ (30 Columns)</option>
            <option value="63" ${app.state.breadboardCols === 63 ? 'selected' : ''}>Full Size (63 Columns)</option>
          </select>
        </div>
      </div>
      <div class="insp-section">
        <div class="insp-section-title">PCB Board Settings</div>
        <div class="insp-row">
          <label>Solder Mask Color</label>
          <select id="inspPcbColor">
            ${['green', 'blue', 'black', 'purple', 'red'].map(c => `<option value="${c}" ${pcb.color === c ? 'selected' : ''}>${c.toUpperCase()}</option>`).join('')}
          </select>
        </div>
        <div class="insp-row">
          <label>PCB Width (px)</label>
          <input id="inspPcbW" type="number" step="16" min="200" max="1000" value="${pcb.width}" />
        </div>
        <div class="insp-row">
          <label>PCB Height (px)</label>
          <input id="inspPcbH" type="number" step="16" min="160" max="800" value="${pcb.height}" />
        </div>
      </div>
      <div class="insp-section">
        <div class="insp-section-title">Quick Shortcuts</div>
        <div style="font-size:11.5px; color:var(--text-muted); line-height:1.6;">
          <div><b>V</b> Select • <b>W</b> Wire/Trace • <b>X</b> Delete</div>
          <div><b>R</b> Rotate 90° • <b>Esc</b> Cancel wire</div>
          <div><b>Ctrl+Z / Y</b> Undo / Redo • <b>F5</b> Simulate</div>
          <div><b>Space+Drag</b> Pan • <b>Scroll</b> Zoom</div>
        </div>
      </div>
    `;

    $('inspProjName').addEventListener('input', (e) => { app.state.projectName = e.target.value; renderAll(); });
    $('inspBbCols').addEventListener('change', (e) => {
      pushHistory();
      app.state.breadboardCols = parseInt(e.target.value, 10);
      rebuildGeometryAndNetlist();
      renderAll();
    });
    $('inspPcbColor').addEventListener('change', (e) => { app.state.pcb.color = e.target.value; renderAll(); });
    $('inspPcbW').addEventListener('change', (e) => { app.state.pcb.width = parseInt(e.target.value, 10) || 520; renderAll(); });
    $('inspPcbH').addEventListener('change', (e) => { app.state.pcb.height = parseInt(e.target.value, 10) || 320; renderAll(); });
  }

  // Bottom Drawer Renderer
  function renderDrawerContent() {
    const el = $('drawerContent');
    if (app.drawerTab === 'netlist') {
      if (!app.netlist.nets.length) {
        el.innerHTML = '<div style="color:var(--text-muted)">No multi-pin electrical nets detected yet. Connect components with wires or breadboard strips!</div>';
        return;
      }
      el.innerHTML = `
        <table class="data-table">
          <thead><tr><th>Net Name</th><th>Pins</th><th>Connected Terminals</th></tr></thead>
          <tbody>
            ${app.netlist.nets.map(n => `<tr><td><b>${n.name}</b></td><td>${n.pins.length}</td><td style="font-family:var(--font-mono);color:#94a3b8">${n.pinLabels.join(', ')}</td></tr>`).join('')}
          </tbody>
        </table>
      `;
    } else if (app.drawerTab === 'bom') {
      if (!app.state.components.length) {
        el.innerHTML = '<div style="color:var(--text-muted)">No components placed yet.</div>';
        return;
      }
      el.innerHTML = `
        <table class="data-table">
          <thead><tr><th>Designator</th><th>Part</th><th>Value / Spec</th><th>Category</th></tr></thead>
          <tbody>
            ${app.state.components.map(c => {
              const def = FZ.PARTS[c.type];
              return `<tr><td><b>${c.designator}</b></td><td>${def ? def.name : c.type}</td><td>${c.props.value || c.props.color || '-'}</td><td>${def ? def.category : '-'}</td></tr>`;
            }).join('')}
          </tbody>
        </table>
      `;
    } else if (app.drawerTab === 'serial') {
      el.innerHTML = `<pre style="font-family:var(--font-mono);color:#a7f3d0;white-space:pre-wrap;">${app.serialText || '[Serial Monitor idle — click Simulate to run Arduino sketch]'}</pre>`;
    } else if (app.drawerTab === 'drc') {
      if (!app.drcLog.length) {
        el.innerHTML = '<div style="color:var(--text-muted)">Switch to PCB View and click "✓ DRC" to run Design Rule Check.</div>';
        return;
      }
      el.innerHTML = app.drcLog.map(item => {
        const col = item.severity === 'PASS' ? '#4ade80' : item.severity === 'ERROR' ? '#f87171' : '#facc15';
        return `<div style="margin-bottom:4px;"><span style="color:${col};font-weight:700">[${item.severity}]</span> ${item.msg}</div>`;
      }).join('');
    }
  }

  // View & Tool Switching
  function switchView(view) {
    app.view = view;
    app.drawingWire = null;
    document.querySelectorAll('.view-tab').forEach(b => {
      const active = b.dataset.view === view;
      b.classList.toggle('active', active);
      b.setAttribute('aria-selected', active);
    });

    const isCode = view === 'code';
    $('canvasContainer').classList.toggle('hidden', isCode);
    $('codeView').classList.toggle('hidden', !isCode);
    $('wireControls').classList.toggle('hidden', view !== 'breadboard');
    $('pcbControls').classList.toggle('hidden', view !== 'pcb');
    $('wireToolLabel').textContent = view === 'pcb' ? 'Trace' : 'Wire';

    canvasContainer.classList.toggle('schematic-bg', view === 'schematic');
    canvasContainer.classList.toggle('pcb-bg', view === 'pcb');

    if (!isCode) {
      rebuildGeometryAndNetlist();
      fitView();
      renderAll();
    } else {
      updateLineNumbers();
      updatePinStatesUI();
    }
    renderInspector();
  }

  function setTool(tool) {
    app.tool = tool;
    app.drawingWire = null;
    document.querySelectorAll('.tool-btn[data-tool]').forEach(b => b.classList.toggle('active', b.dataset.tool === tool));
    svgEl.classList.remove('tool-wire', 'tool-delete');
    if (tool === 'wire') svgEl.classList.add('tool-wire');
    if (tool === 'delete') svgEl.classList.add('tool-delete');
    renderOverlay();
  }

  // Simulation Toggle
  function toggleSimulate() {
    const btn = $('btnSimulate');
    const txt = $('simBtnText');
    const banner = $('simBanner');
    if (simulator.running) {
      simulator.stop();
      btn.classList.remove('running');
      txt.textContent = 'Simulate';
      banner.style.display = 'none';
      toast('Simulation stopped');
    } else {
      app.state.code = $('codeEditor').value;
      app.serialText = '';
      $('serialOutput').textContent = '';
      rebuildGeometryAndNetlist();
      simulator.start(app.state, app.bbGeo, app.state.code);
      btn.classList.add('running');
      txt.textContent = 'Stop Sim';
      banner.style.display = 'flex';
      toast('Simulation started!');
    }
  }

  // Code View helpers
  function updateLineNumbers() {
    const ed = $('codeEditor');
    const lines = (ed.value || '').split('\n').length;
    let nums = '';
    for (let i = 1; i <= lines; i++) nums += i + '\n';
    $('lineNumbers').textContent = nums;
  }

  function updatePinStatesUI() {
    const grid = $('pinStatesGrid');
    if (!grid) return;
    const pins = ['D13', 'D12', 'D11', 'D10', 'D9', 'D8', 'D7', 'D6', 'D5', 'D4', 'D3', 'D2'];
    grid.innerHTML = pins.map(p => {
      const val = app.simState.pinStates[p] || 0;
      const high = val > 0.05;
      return `<div class="pin-pill ${high ? 'high' : ''}"><span>${p}</span><span>${high ? (val < 1 ? Math.round(val * 100) + '%' : 'HIGH') : 'LOW'}</span></div>`;
    }).join('');
  }

  // Export Helpers
  function downloadFile(filename, content, mime) {
    const blob = new Blob([content], { type: mime || 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function exportSVG() {
    const cloneSvg = svgEl.cloneNode(true);
    cloneSvg.setAttribute('width', '1200');
    cloneSvg.setAttribute('height', '760');
    cloneSvg.setAttribute('style', 'background:#0b1120');
    const xml = new XMLSerializer().serializeToString(cloneSvg);
    downloadFile(`${(app.state.projectName || 'circuit').replace(/\s+/g, '_')}_${app.view}.svg`, xml, 'image/svg+xml');
    toast('Exported SVG!');
  }

  function exportPNG() {
    const cloneSvg = svgEl.cloneNode(true);
    cloneSvg.setAttribute('width', '1200');
    cloneSvg.setAttribute('height', '760');
    const xml = new XMLSerializer().serializeToString(cloneSvg);
    const img = new Image();
    const url = URL.createObjectURL(new Blob([xml], { type: 'image/svg+xml;charset=utf-8' }));
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = 1200;
      canvas.height = 760;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#0b1120';
      ctx.fillRect(0, 0, 1200, 760);
      ctx.drawImage(img, 0, 0);
      URL.revokeObjectURL(url);
      canvas.toBlob((blob) => {
        const purl = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = purl;
        a.download = `${(app.state.projectName || 'circuit').replace(/\s+/g, '_')}_${app.view}.png`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(purl), 1000);
        toast('Exported PNG!');
      });
    };
    img.src = url;
  }

  function exportBOM() {
    const rows = [['Designator', 'Part', 'Value', 'Category']];
    app.state.components.forEach(c => {
      const def = FZ.PARTS[c.type];
      rows.push([c.designator, def ? def.name : c.type, c.props.value || c.props.color || '', def ? def.category : '']);
    });
    const csv = rows.map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n');
    downloadFile(`${(app.state.projectName || 'circuit').replace(/\s+/g, '_')}_BOM.csv`, csv, 'text/csv');
    toast('Exported BOM CSV!');
  }

  function exportGerberSummary() {
    const pcb = app.state.pcb;
    const lines = [
      `G04 FritzingStudio PCB Gerber & Excellon Drill Summary*`,
      `G04 Project: ${app.state.projectName}*`,
      `G04 Board Size: ${(pcb.width / 6.3).toFixed(1)}mm x ${(pcb.height / 6.3).toFixed(1)}mm | Mask: ${pcb.color}*`,
      `G04 Copper Traces: ${(pcb.traces || []).length}*`,
      `%FSLAX36Y36*%`,
      `%MOMM*%`,
      `--- PADS & DRILL HOLES ---`,
    ];
    app.state.components.forEach(c => {
      const def = FZ.PARTS[c.type];
      if (!def) return;
      def.pins.forEach(p => {
        const pos = FZ.getPinWorldPos(c, p, 'pcb');
        lines.push(`X${(pos.x * 0.15875).toFixed(2)}Y${(pos.y * 0.15875).toFixed(2)} ; ${c.designator}.${p.name}`);
      });
    });
    lines.push(`--- TRACES ---`);
    (pcb.traces || []).forEach(t => {
      lines.push(`LAYER=${t.layer.toUpperCase()} WIDTH=${t.width} PTS=${t.points.map(p => `(${p.x},${p.y})`).join('->')}`);
    });
    lines.push(`M02*`);
    downloadFile(`${(app.state.projectName || 'circuit').replace(/\s+/g, '_')}_gerber.gbr.txt`, lines.join('\n'));
    toast('Exported PCB Gerber/Drill Summary!');
  }

  // Wire up UI Event Listeners
  function bindUI() {
    document.querySelectorAll('.view-tab').forEach(btn => {
      btn.addEventListener('click', () => switchView(btn.dataset.view));
    });

    document.querySelectorAll('.tool-btn[data-tool]').forEach(btn => {
      btn.addEventListener('click', () => setTool(btn.dataset.tool));
    });

    $('exampleSelect').addEventListener('change', (e) => {
      if (e.target.value) {
        loadExample(e.target.value);
        e.target.value = '';
      }
    });

    $('btnNew').addEventListener('click', newBlankProject);
    $('btnUndo').addEventListener('click', undo);
    $('btnRedo').addEventListener('click', redo);
    $('btnRotate').addEventListener('click', rotateSelected);
    $('btnDuplicate').addEventListener('click', duplicateSelected);
    $('btnSimulate').addEventListener('click', toggleSimulate);

    // Save / Open JSON
    $('btnSave').addEventListener('click', () => {
      app.state.code = $('codeEditor').value;
      downloadFile(`${(app.state.projectName || 'circuit').replace(/\s+/g, '_')}.fzzweb.json`, JSON.stringify(app.state, null, 2), 'application/json');
      toast('Project saved as JSON!');
    });

    $('btnLoad').addEventListener('click', () => $('fileLoadInput').click());
    $('fileLoadInput').addEventListener('change', (e) => {
      const file = e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const parsed = JSON.parse(reader.result);
          if (!parsed.components) throw new Error('Invalid project file');
          if (simulator.running) toggleSimulate();
          app.state = parsed;
          $('codeEditor').value = app.state.code || '';
          updateLineNumbers();
          rebuildGeometryAndNetlist();
          fitView();
          renderAll();
          renderInspector();
          toast(`Opened ${file.name}`);
        } catch (err) {
          toast('Failed to open file: ' + err.message);
        }
      };
      reader.readAsText(file);
      e.target.value = '';
    });

    // Export Dropdown
    $('btnExportMenu').addEventListener('click', (e) => {
      e.stopPropagation();
      $('exportDropdown').classList.toggle('hidden');
    });
    document.addEventListener('click', () => $('exportDropdown').classList.add('hidden'));
    $('exportDropdown').querySelectorAll('button').forEach(b => {
      b.addEventListener('click', () => {
        const mode = b.dataset.export;
        if (mode === 'svg') exportSVG();
        else if (mode === 'png') exportPNG();
        else if (mode === 'bom') exportBOM();
        else if (mode === 'gerber') exportGerberSummary();
        else if (mode === 'ino') {
          downloadFile(`${(app.state.projectName || 'sketch').replace(/\s+/g, '_')}.ino`, $('codeEditor').value);
          toast('Exported Arduino .ino sketch!');
        }
      });
    });

    // Wire Colors & Style
    $('wireColorPalette').querySelectorAll('.swatch').forEach(sw => {
      sw.addEventListener('click', () => {
        $('wireColorPalette').querySelectorAll('.swatch').forEach(s => s.classList.remove('active'));
        sw.classList.add('active');
        app.wireColor = sw.dataset.color;
      });
    });
    $('wireStyleSelect').addEventListener('change', (e) => { app.wireStyle = e.target.value; });

    // PCB controls
    $('pcbLayerSelect').addEventListener('change', (e) => { app.pcbLayer = e.target.value; });
    $('pcbTraceWidth').addEventListener('change', (e) => { app.pcbTraceWidth = parseFloat(e.target.value); });
    $('btnAutoRoute').addEventListener('click', () => {
      pushHistory();
      const count = FZ.autoroutePCB(app.state, app.netlist);
      renderAll();
      toast(count > 0 ? `Autorouted ${count} copper trace(s)!` : 'All ratsnest nets are already routed.');
    });
    $('btnClearTraces').addEventListener('click', () => {
      pushHistory();
      app.state.pcb.traces = [];
      renderAll();
      toast('Cleared PCB traces');
    });
    $('btnRunDRC').addEventListener('click', () => {
      app.drcLog = FZ.runPCBDRC(app.state, app.netlist);
      app.drawerTab = 'drc';
      $('bottomDrawer').classList.remove('collapsed');
      $('btnToggleDrawer').textContent = '▼';
      document.querySelectorAll('.drawer-tab').forEach(t => t.classList.toggle('active', t.dataset.drawer === 'drc'));
      renderDrawerContent();
      toast('DRC check complete');
    });

    // Zoom & Toggles
    $('chkSnap').addEventListener('change', (e) => { app.snap = e.target.checked; });
    $('chkNets').addEventListener('change', (e) => { app.showNets = e.target.checked; renderAll(); });
    $('btnZoomIn').addEventListener('click', () => { app.zoom = Math.min(2.6, app.zoom * 1.18); updateViewportTransform(); });
    $('btnZoomOut').addEventListener('click', () => { app.zoom = Math.max(0.35, app.zoom / 1.18); updateViewportTransform(); });
    $('btnZoomFit').addEventListener('click', fitView);

    // Parts Search & Category Filter
    $('partsSearch').addEventListener('input', renderPartsBin);
    $('partsCategories').querySelectorAll('.cat-pill').forEach(p => {
      p.addEventListener('click', () => {
        $('partsCategories').querySelectorAll('.cat-pill').forEach(x => x.classList.remove('active'));
        p.classList.add('active');
        renderPartsBin();
      });
    });

    // Bottom Drawer
    $('btnToggleDrawer').addEventListener('click', () => {
      const dr = $('bottomDrawer');
      const collapsed = dr.classList.toggle('collapsed');
      $('btnToggleDrawer').textContent = collapsed ? '▲' : '▼';
      if (!collapsed) renderDrawerContent();
    });
    document.querySelectorAll('.drawer-tab').forEach(tab => {
      tab.addEventListener('click', () => {
        app.drawerTab = tab.dataset.drawer;
        document.querySelectorAll('.drawer-tab').forEach(t => t.classList.toggle('active', t === tab));
        $('bottomDrawer').classList.remove('collapsed');
        $('btnToggleDrawer').textContent = '▼';
        renderDrawerContent();
      });
    });

    // Code Editor events
    const codeEd = $('codeEditor');
    codeEd.addEventListener('input', () => {
      app.state.code = codeEd.value;
      updateLineNumbers();
      autoSave();
    });
    codeEd.addEventListener('scroll', () => {
      $('lineNumbers').scrollTop = codeEd.scrollTop;
    });
    $('codeTemplateSelect').addEventListener('change', (e) => {
      if (e.target.value && FZ.CODE_TEMPLATES[e.target.value]) {
        codeEd.value = FZ.CODE_TEMPLATES[e.target.value];
        app.state.code = codeEd.value;
        updateLineNumbers();
        toast('Loaded code template');
        e.target.value = '';
      }
    });
    $('btnVerifyCode').addEventListener('click', () => {
      const src = codeEd.value;
      const hasSetup = /void\s+setup\s*\(/.test(src);
      const hasLoop = /void\s+loop\s*\(/.test(src);
      if (hasSetup && hasLoop) toast('✓ Sketch syntax looks good (setup & loop found)');
      else toast('⚠ Note: Arduino sketches usually define setup() and loop()');
    });
    $('btnRunCode').addEventListener('click', () => {
      if (!simulator.running) toggleSimulate();
      else {
        toggleSimulate();
        toggleSimulate();
      }
    });
    $('btnClearSerial').addEventListener('click', () => {
      app.serialText = '';
      $('serialOutput').textContent = '';
    });

    // Keyboard Shortcuts
    window.addEventListener('keydown', (e) => {
      const inInput = ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName);
      if (e.code === 'Space' && !inInput) {
        app.spaceDown = true;
        return;
      }
      if (e.key === 'Escape') {
        app.drawingWire = null;
        renderOverlay();
        return;
      }
      if (e.key === 'F5') {
        e.preventDefault();
        toggleSimulate();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        $('btnSave').click();
        return;
      }
      if (inInput) return;

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); undo(); }
      else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') { e.preventDefault(); redo(); }
      else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd') { e.preventDefault(); duplicateSelected(); }
      else if (e.key.toLowerCase() === 'v') setTool('select');
      else if (e.key.toLowerCase() === 'w') setTool('wire');
      else if (e.key.toLowerCase() === 'x') setTool('delete');
      else if (e.key.toLowerCase() === 'r') rotateSelected();
      else if (e.key === 'Delete' || e.key === 'Backspace') deleteSelected();
      else if (e.key === '0') fitView();
    });

    window.addEventListener('keyup', (e) => {
      if (e.code === 'Space') app.spaceDown = false;
    });
  }

  // Boot
  function init() {
    bindUI();
    renderPartsBin();
    loadExample('arduino-blink');
  }

  document.addEventListener('DOMContentLoaded', init);
})(window.FZ);
