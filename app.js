(() => {
  'use strict';

  /* =========================================================
     1. UTILITIES & CONSTANTS
  ========================================================= */
  const $ = (id) => document.getElementById(id);
  const uid = () => 'id_' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
  const clamp = (v, min, max) => Math.max(min, Math.min(max, v));

  function showToast(msg, isError = false) {
    const container = $('toastContainer');
    const el = document.createElement('div');
    el.className = 'toast' + (isError ? ' error' : '');
    el.textContent = msg;
    container.appendChild(el);
    setTimeout(() => {
      el.style.opacity = '0';
      el.style.transition = 'opacity 0.25s';
      setTimeout(() => el.remove(), 260);
    }, 2800);
  }

  function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  }

  function canvasToBlob(canvas, type = 'image/png', quality = 0.92) {
    return new Promise((resolve) => canvas.toBlob(resolve, type, quality));
  }

  function loadImageFromBlob(blob) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(blob);
      const img = new Image();
      img.onload = () => {
        URL.revokeObjectURL(url);
        resolve(img);
      };
      img.onerror = (e) => {
        URL.revokeObjectURL(url);
        reject(e);
      };
      img.src = url;
    });
  }

  function loadImageFromUrl(src) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = reject;
      img.src = src;
    });
  }

  function hexToRgb(hex) {
    const clean = hex.replace('#', '');
    const full = clean.length === 3 ? clean.split('').map(c => c + c).join('') : clean;
    const num = parseInt(full, 16) || 0;
    return { r: (num >> 16) & 255, g: (num >> 8) & 255, b: num & 255 };
  }

  function rgbToHex(r, g, b) {
    return '#' + [r, g, b].map(x => clamp(Math.round(x), 0, 255).toString(16).padStart(2, '0')).join('').toUpperCase();
  }

  function hsvToRgb(h, s, v) {
    const c = v * s;
    const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
    const m = v - c;
    let r = 0, g = 0, b = 0;
    if (h < 60) { r = c; g = x; }
    else if (h < 120) { r = x; g = c; }
    else if (h < 180) { g = c; b = x; }
    else if (h < 240) { g = x; b = c; }
    else if (h < 300) { r = x; b = c; }
    else { r = c; b = x; }
    return { r: Math.round((r + m) * 255), g: Math.round((g + m) * 255), b: Math.round((b + m) * 255) };
  }

  function rgbToHsv(r, g, b) {
    r /= 255; g /= 255; b /= 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    const d = max - min;
    let h = 0;
    if (d !== 0) {
      if (max === r) h = 60 * (((g - b) / d) % 6);
      else if (max === g) h = 60 * ((b - r) / d + 2);
      else h = 60 * ((r - g) / d + 4);
    }
    if (h < 0) h += 360;
    const s = max === 0 ? 0 : d / max;
    return { h, s, v: max };
  }

  /* =========================================================
     2. ZERO-DEPENDENCY ZIP & OPENRASTER (.ORA) CODEC
  ========================================================= */
  const crcTable = (() => {
    const t = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
      t[n] = c >>> 0;
    }
    return t;
  })();

  function crc32(bytes) {
    let c = 0xFFFFFFFF;
    for (let i = 0; i < bytes.length; i++) c = crcTable[(c ^ bytes[i]) & 0xFF] ^ (c >>> 8);
    return (c ^ 0xFFFFFFFF) >>> 0;
  }

  function createZip(entries) {
    // entries: [{ name: string, data: Uint8Array }]
    const enc = new TextEncoder();
    const localParts = [];
    const centralParts = [];
    let offset = 0;

    for (const entry of entries) {
      const nameBytes = enc.encode(entry.name);
      const data = entry.data;
      const crc = crc32(data);

      const lh = new ArrayBuffer(30 + nameBytes.length);
      const lv = new DataView(lh);
      lv.setUint32(0, 0x04034b50, true);
      lv.setUint16(4, 20, true);
      lv.setUint16(6, 0x0800, true); // UTF-8
      lv.setUint16(8, 0, true); // STORE
      lv.setUint16(10, 0, true);
      lv.setUint16(12, 0, true);
      lv.setUint32(14, crc, true);
      lv.setUint32(18, data.length, true);
      lv.setUint32(22, data.length, true);
      lv.setUint16(26, nameBytes.length, true);
      lv.setUint16(28, 0, true);
      new Uint8Array(lh, 30).set(nameBytes);

      localParts.push(new Uint8Array(lh), data);

      const ch = new ArrayBuffer(46 + nameBytes.length);
      const cv = new DataView(ch);
      cv.setUint32(0, 0x02014b50, true);
      cv.setUint16(4, 20, true);
      cv.setUint16(6, 20, true);
      cv.setUint16(8, 0x0800, true);
      cv.setUint16(10, 0, true);
      cv.setUint16(12, 0, true);
      cv.setUint16(14, 0, true);
      cv.setUint32(16, crc, true);
      cv.setUint32(20, data.length, true);
      cv.setUint32(24, data.length, true);
      cv.setUint16(28, nameBytes.length, true);
      cv.setUint16(30, 0, true);
      cv.setUint16(32, 0, true);
      cv.setUint16(34, 0, true);
      cv.setUint16(36, 0, true);
      cv.setUint32(38, 0, true);
      cv.setUint32(42, offset, true);
      new Uint8Array(ch, 46).set(nameBytes);

      centralParts.push(new Uint8Array(ch));
      offset += 30 + nameBytes.length + data.length;
    }

    const centralSize = centralParts.reduce((a, b) => a + b.length, 0);
    const eocd = new ArrayBuffer(22);
    const ev = new DataView(eocd);
    ev.setUint32(0, 0x06054b50, true);
    ev.setUint16(4, 0, true);
    ev.setUint16(6, 0, true);
    ev.setUint16(8, entries.length, true);
    ev.setUint16(10, entries.length, true);
    ev.setUint32(12, centralSize, true);
    ev.setUint32(16, offset, true);
    ev.setUint16(20, 0, true);

    return new Blob([...localParts, ...centralParts, new Uint8Array(eocd)], { type: 'application/zip' });
  }

  async function readZip(arrayBuffer) {
    const view = new DataView(arrayBuffer);
    const bytes = new Uint8Array(arrayBuffer);
    const dec = new TextDecoder();
    let eocdOffset = -1;
    for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--) {
      if (view.getUint32(i, true) === 0x06054b50) {
        eocdOffset = i;
        break;
      }
    }
    if (eocdOffset < 0) throw new Error('Некорректный ZIP/ORA архив');
    const totalEntries = view.getUint16(eocdOffset + 10, true);
    let cdOffset = view.getUint32(eocdOffset + 16, true);
    const files = {};

    for (let i = 0; i < totalEntries; i++) {
      if (view.getUint32(cdOffset, true) !== 0x02014b50) break;
      const method = view.getUint16(cdOffset + 10, true);
      const compSize = view.getUint32(cdOffset + 20, true);
      const nameLen = view.getUint16(cdOffset + 28, true);
      const extraLen = view.getUint16(cdOffset + 30, true);
      const commentLen = view.getUint16(cdOffset + 32, true);
      const localOffset = view.getUint32(cdOffset + 42, true);
      const name = dec.decode(bytes.subarray(cdOffset + 46, cdOffset + 46 + nameLen));

      const lNameLen = view.getUint16(localOffset + 26, true);
      const lExtraLen = view.getUint16(localOffset + 28, true);
      const dataStart = localOffset + 30 + lNameLen + lExtraLen;
      const rawData = bytes.subarray(dataStart, dataStart + compSize);

      if (method === 0) {
        files[name] = rawData;
      } else if (method === 8 && typeof DecompressionStream !== 'undefined') {
        const ds = new DecompressionStream('deflate-raw');
        const writer = ds.writable.getWriter();
        writer.write(rawData);
        writer.close();
        const buf = await new Response(ds.readable).arrayBuffer();
        files[name] = new Uint8Array(buf);
      }
      cdOffset += 46 + nameLen + extraLen + commentLen;
    }
    return files;
  }

  /* =========================================================
     3. INDEXEDDB PERSISTENCE
  ========================================================= */
  const DB_NAME = 'ChromaStudioDB';
  const DB_VERSION = 1;

  const Storage = {
    db: null,
    memoryFallback: { projects: {}, settings: {} },

    async init() {
      if (!('indexedDB' in window)) return;
      return new Promise((resolve) => {
        try {
          const req = indexedDB.open(DB_NAME, DB_VERSION);
          req.onupgradeneeded = (e) => {
            const db = e.target.result;
            if (!db.objectStoreNames.contains('projects')) {
              db.createObjectStore('projects', { keyPath: 'id' });
            }
            if (!db.objectStoreNames.contains('settings')) {
              db.createObjectStore('settings', { keyPath: 'key' });
            }
          };
          req.onsuccess = (e) => {
            this.db = e.target.result;
            resolve();
          };
          req.onerror = () => resolve();
        } catch {
          resolve();
        }
      });
    },

    async getSetting(key, fallback = null) {
      if (!this.db) return this.memoryFallback.settings[key] ?? fallback;
      return new Promise((resolve) => {
        const tx = this.db.transaction('settings', 'readonly');
        const req = tx.objectStore('settings').get(key);
        req.onsuccess = () => resolve(req.result ? req.result.value : fallback);
        req.onerror = () => resolve(fallback);
      });
    },

    async setSetting(key, value) {
      this.memoryFallback.settings[key] = value;
      if (!this.db) return;
      return new Promise((resolve) => {
        const tx = this.db.transaction('settings', 'readwrite');
        tx.objectStore('settings').put({ key, value });
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      });
    },

    async saveProject(projData) {
      this.memoryFallback.projects[projData.id] = projData;
      if (!this.db) return;
      return new Promise((resolve) => {
        const tx = this.db.transaction('projects', 'readwrite');
        tx.objectStore('projects').put(projData);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      });
    },

    async getProject(id) {
      if (!this.db) return this.memoryFallback.projects[id] || null;
      return new Promise((resolve) => {
        const tx = this.db.transaction('projects', 'readonly');
        const req = tx.objectStore('projects').get(id);
        req.onsuccess = () => resolve(req.result || null);
        req.onerror = () => resolve(null);
      });
    },

    async listProjects() {
      if (!this.db) return Object.values(this.memoryFallback.projects);
      return new Promise((resolve) => {
        const tx = this.db.transaction('projects', 'readonly');
        const req = tx.objectStore('projects').getAll();
        req.onsuccess = () => resolve((req.result || []).sort((a, b) => b.updatedAt - a.updatedAt));
        req.onerror = () => resolve([]);
      });
    },

    async deleteProject(id) {
      delete this.memoryFallback.projects[id];
      if (!this.db) return;
      return new Promise((resolve) => {
        const tx = this.db.transaction('projects', 'readwrite');
        tx.objectStore('projects').delete(id);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      });
    }
  };

  /* =========================================================
     4. SHORTCUTS & BRUSH PRESETS
  ========================================================= */
  const DEFAULT_SHORTCUTS = {
    brush: { label: 'Инструмент: Кисть', combo: 'B' },
    eraser: { label: 'Инструмент: Ластик', combo: 'E' },
    eyedropper: { label: 'Инструмент: Пипетка', combo: 'I' },
    fill: { label: 'Инструмент: Заливка', combo: 'G' },
    lasso: { label: 'Инструмент: Лассо', combo: 'L' },
    rectSelect: { label: 'Инструмент: Прямоугольное выделение', combo: 'M' },
    move: { label: 'Инструмент: Перемещение слоя', combo: 'V' },
    hand: { label: 'Инструмент: Рука (панорама)', combo: 'H' },
    zoomTool: { label: 'Инструмент: Лупа', combo: 'Z' },
    undo: { label: 'Отменить действие', combo: 'Ctrl+Z' },
    redo: { label: 'Повторить действие', combo: 'Ctrl+Shift+Z' },
    saveNow: { label: 'Сохранить проект', combo: 'Ctrl+S' },
    newProject: { label: 'Новый проект', combo: 'Ctrl+Alt+N' },
    exportImage: { label: 'Экспорт изображения', combo: 'Ctrl+E' },
    brushLarger: { label: 'Увеличить размер кисти', combo: ']' },
    brushSmaller: { label: 'Уменьшить размер кисти', combo: '[' },
    zoomIn: { label: 'Приблизить холст', combo: 'Ctrl+=' },
    zoomOut: { label: 'Отдалить холст', combo: 'Ctrl+-' },
    zoomFit: { label: 'Вписать холст в экран', combo: 'Ctrl+0' },
    addLayer: { label: 'Добавить новый слой', combo: 'Ctrl+Shift+N' },
    mergeDown: { label: 'Объединить слой с нижним', combo: 'Ctrl+M' },
    layerUp: { label: 'Выбрать слой выше', combo: 'Alt+]' },
    layerDown: { label: 'Выбрать слой ниже', combo: 'Alt+[' },
    deselect: { label: 'Снять выделение', combo: 'Ctrl+D' },
    swapColors: { label: 'Поменять основной и фоновый цвет', combo: 'X' },
    togglePanels: { label: 'Скрыть/показать правую панель', combo: 'Tab' }
  };

  const DEFAULT_BRUSHES = [
    { id: 'soft', name: 'Мягкая', shape: 'round', spacing: 12, scatter: 0, angle: 0, hardness: 25, builtin: true },
    { id: 'hard', name: 'Твёрдая', shape: 'round', spacing: 10, scatter: 0, angle: 0, hardness: 95, builtin: true },
    { id: 'pencil', name: 'Карандаш', shape: 'bristle', spacing: 8, scatter: 4, angle: 0, hardness: 85, builtin: true },
    { id: 'marker', name: 'Маркер', shape: 'flat', spacing: 8, scatter: 0, angle: 35, hardness: 90, builtin: true },
    { id: 'airbrush', name: 'Аэрограф', shape: 'spray', spacing: 18, scatter: 45, angle: 0, hardness: 10, builtin: true },
    { id: 'star', name: 'Звёздная', shape: 'star', spacing: 35, scatter: 25, angle: 0, hardness: 90, builtin: true }
  ];

  const QUICK_SWATCHES = [
    '#000000', '#3F3F46', '#71717A', '#D4D4D8', '#FFFFFF', '#EF4444', '#F97316', '#F59E0B', '#EAB308',
    '#84CC16', '#22C55E', '#10B981', '#06B6D4', '#3B82F6', '#6366F1', '#8B5CF6', '#EC4899', '#F43F5E'
  ];

  /* =========================================================
     5. APPLICATION STATE
  ========================================================= */
  const state = {
    project: {
      id: uid(),
      name: 'Без названия',
      width: 1280,
      height: 720,
      dpi: 300
    },
    layers: [], // { id, name, visible, opacity, blendMode, canvas, ctx }
    activeLayerId: null,
    tool: 'brush',
    fgColor: '#8B5CF6',
    bgColor: '#FFFFFF',
    hsv: { h: 258, s: 0.63, v: 0.96 },
    brush: {
      presetId: 'hard',
      size: 18,
      opacity: 100,
      hardness: 85,
      smoothing: 25,
      spacing: 12,
      scatter: 0,
      angle: 0,
      shape: 'round',
      pressureSize: true,
      pressureOpacity: false,
      penOnly: false
    },
    fillTolerance: 24,
    customBrushes: [...DEFAULT_BRUSHES],
    shortcuts: structuredClone(DEFAULT_SHORTCUTS),
    view: {
      zoom: 1,
      panX: 0,
      panY: 0
    },
    selection: {
      active: false,
      maskCanvas: null,
      maskCtx: null,
      pathPoints: [],
      rect: null,
      dashOffset: 0
    },
    history: [],
    historyIndex: -1,
    maxHistory: 40,
    isDirty: false,
    autosaveTimer: null,
    needsComposite: false,
    spacePressed: false
  };

  /* =========================================================
     6. DOM REFERENCES & RENDERING LOOP
  ========================================================= */
  const displayCanvas = $('displayCanvas');
  const displayCtx = displayCanvas.getContext('2d', { alpha: true });
  const overlayCanvas = $('overlayCanvas');
  const overlayCtx = overlayCanvas.getContext('2d', { alpha: true });
  const canvasStage = $('canvasStage');
  const canvasViewport = $('canvasViewport');
  const brushCursor = $('brushCursor');

  // Offscreen stroke buffer for smooth semi-transparent strokes
  const strokeCanvas = document.createElement('canvas');
  const strokeCtx = strokeCanvas.getContext('2d');
  let isDrawingStroke = false;

  function scheduleComposite() {
    if (!state.needsComposite) {
      state.needsComposite = true;
      requestAnimationFrame(compositeAll);
    }
  }

  function compositeAll() {
    state.needsComposite = false;
    const w = state.project.width;
    const h = state.project.height;
    displayCtx.clearRect(0, 0, w, h);

    for (const layer of state.layers) {
      if (!layer.visible) continue;
      displayCtx.save();
      displayCtx.globalAlpha = layer.opacity;
      displayCtx.globalCompositeOperation = layer.blendMode || 'source-over';
      displayCtx.drawImage(layer.canvas, 0, 0);

      // If currently drawing a stroke on this active layer, composite stroke buffer live
      if (isDrawingStroke && layer.id === state.activeLayerId) {
        if (state.tool === 'eraser') {
          // For live eraser preview, we draw directly on temp or layer; handled in stroke end/live
        } else {
          displayCtx.globalAlpha = layer.opacity * (state.brush.opacity / 100);
          displayCtx.globalCompositeOperation = layer.blendMode || 'source-over';
          displayCtx.drawImage(strokeCanvas, 0, 0);
        }
      }
      displayCtx.restore();
    }
  }

  function applyViewportTransform() {
    canvasStage.style.width = state.project.width + 'px';
    canvasStage.style.height = state.project.height + 'px';
    canvasStage.style.transform = `translate(${state.view.panX}px, ${state.view.panY}px) scale(${state.view.zoom})`;
    $('zoomLabel').textContent = Math.round(state.view.zoom * 100) + '%';
    displayCanvas.classList.toggle('pixelated', state.view.zoom >= 4);
    updateCursorAppearance();
  }

  function zoomToFit() {
    const rect = canvasViewport.getBoundingClientRect();
    const pad = 48;
    const zx = (rect.width - pad) / state.project.width;
    const zy = (rect.height - pad) / state.project.height;
    const z = clamp(Math.min(zx, zy), 0.05, 8);
    state.view.zoom = z;
    state.view.panX = Math.round((rect.width - state.project.width * z) / 2);
    state.view.panY = Math.round((rect.height - state.project.height * z) / 2);
    applyViewportTransform();
  }

  function zoomAt(factor, clientX, clientY) {
    const rect = canvasViewport.getBoundingClientRect();
    const mx = (clientX ?? rect.left + rect.width / 2) - rect.left;
    const my = (clientY ?? rect.top + rect.height / 2) - rect.top;
    const oldZoom = state.view.zoom;
    const newZoom = clamp(oldZoom * factor, 0.05, 16);
    const ratio = newZoom / oldZoom;
    state.view.panX = mx - (mx - state.view.panX) * ratio;
    state.view.panY = my - (my - state.view.panY) * ratio;
    state.view.zoom = newZoom;
    applyViewportTransform();
  }

  /* =========================================================
     7. LAYER MANAGEMENT
  ========================================================= */
  function createLayerObject(name, width, height, fill = null) {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (fill && fill !== 'transparent') {
      ctx.fillStyle = fill;
      ctx.fillRect(0, 0, width, height);
    }
    return {
      id: uid(),
      name,
      visible: true,
      opacity: 1,
      blendMode: 'source-over',
      canvas,
      ctx
    };
  }

  function getActiveLayer() {
    return state.layers.find((l) => l.id === state.activeLayerId) || state.layers[0];
  }

  function renderLayersUI() {
    const list = $('layersList');
    list.innerHTML = '';
    $('layerCountBadge').textContent = state.layers.length;

    // Render top-to-bottom (reverse of draw order)
    for (let i = state.layers.length - 1; i >= 0; i--) {
      const layer = state.layers[i];
      const item = document.createElement('div');
      item.className = 'layer-item' + (layer.id === state.activeLayerId ? ' active' : '');
      item.dataset.id = layer.id;

      const visBtn = document.createElement('button');
      visBtn.className = 'layer-vis-btn' + (layer.visible ? '' : ' hidden-layer');
      visBtn.title = layer.visible ? 'Скрыть слой' : 'Показать слой';
      visBtn.textContent = layer.visible ? '👁' : '◌';
      visBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        layer.visible = !layer.visible;
        renderLayersUI();
        scheduleComposite();
        markDirty();
      });

      const thumb = document.createElement('canvas');
      thumb.className = 'layer-thumb';
      thumb.width = 68;
      thumb.height = 52;
      const tCtx = thumb.getContext('2d');
      tCtx.drawImage(layer.canvas, 0, 0, 68, 52);

      const info = document.createElement('div');
      info.className = 'layer-info';
      const nameEl = document.createElement('div');
      nameEl.className = 'layer-name';
      nameEl.textContent = layer.name;
      nameEl.title = 'Двойной клик для переименования';
      nameEl.addEventListener('dblclick', (e) => {
        e.stopPropagation();
        const input = document.createElement('input');
        input.type = 'text';
        input.value = layer.name;
        input.style.width = '100%';
        input.style.padding = '2px 4px';
        nameEl.replaceWith(input);
        input.focus();
        input.select();
        const commit = () => {
          const val = input.value.trim();
          if (val) layer.name = val;
          renderLayersUI();
          markDirty();
        };
        input.addEventListener('blur', commit);
        input.addEventListener('keydown', (ke) => {
          if (ke.key === 'Enter') input.blur();
          if (ke.key === 'Escape') renderLayersUI();
        });
      });

      const metaEl = document.createElement('div');
      metaEl.className = 'layer-meta';
      metaEl.textContent = `${Math.round(layer.opacity * 100)}%`;

      info.append(nameEl, metaEl);
      item.append(visBtn, thumb, info);
      item.addEventListener('click', () => {
        state.activeLayerId = layer.id;
        syncLayerControls();
        renderLayersUI();
      });
      list.appendChild(item);
    }
    syncLayerControls();
  }

  function syncLayerControls() {
    const active = getActiveLayer();
    if (!active) return;
    $('selLayerBlend').value = active.blendMode || 'source-over';
    const opPct = Math.round(active.opacity * 100);
    $('rngLayerOpacity').value = opPct;
    $('valLayerOpacity').textContent = opPct + '%';
  }

  function addLayer(name = null) {
    const idx = state.layers.length + 1;
    const layer = createLayerObject(name || `Слой ${idx}`, state.project.width, state.project.height);
    const activeIdx = state.layers.findIndex((l) => l.id === state.activeLayerId);
    const insertIdx = activeIdx >= 0 ? activeIdx + 1 : state.layers.length;
    state.layers.splice(insertIdx, 0, layer);
    state.activeLayerId = layer.id;
    pushHistory('Новый слой');
    renderLayersUI();
    scheduleComposite();
    markDirty();
  }

  function duplicateActiveLayer() {
    const active = getActiveLayer();
    if (!active) return;
    const copy = createLayerObject(active.name + ' (копия)', state.project.width, state.project.height);
    copy.opacity = active.opacity;
    copy.blendMode = active.blendMode;
    copy.visible = active.visible;
    copy.ctx.drawImage(active.canvas, 0, 0);
    const idx = state.layers.indexOf(active);
    state.layers.splice(idx + 1, 0, copy);
    state.activeLayerId = copy.id;
    pushHistory('Дубликат слоя');
    renderLayersUI();
    scheduleComposite();
    markDirty();
  }

  function deleteActiveLayer() {
    if (state.layers.length <= 1) {
      showToast('Нельзя удалить единственный слой', true);
      return;
    }
    const idx = state.layers.findIndex((l) => l.id === state.activeLayerId);
    state.layers.splice(idx, 1);
    state.activeLayerId = state.layers[Math.max(0, idx - 1)].id;
    pushHistory('Удаление слоя');
    renderLayersUI();
    scheduleComposite();
    markDirty();
  }

  function moveActiveLayer(dir) {
    // dir: +1 = up (toward end of array), -1 = down
    const idx = state.layers.findIndex((l) => l.id === state.activeLayerId);
    const target = idx + dir;
    if (target < 0 || target >= state.layers.length) return;
    const [item] = state.layers.splice(idx, 1);
    state.layers.splice(target, 0, item);
    pushHistory('Порядок слоёв');
    renderLayersUI();
    scheduleComposite();
    markDirty();
  }

  function mergeLayerDown() {
    const idx = state.layers.findIndex((l) => l.id === state.activeLayerId);
    if (idx <= 0) {
      showToast('Нет нижнего слоя для объединения', true);
      return;
    }
    const top = state.layers[idx];
    const bottom = state.layers[idx - 1];
    bottom.ctx.save();
    bottom.ctx.globalAlpha = top.opacity;
    bottom.ctx.globalCompositeOperation = top.blendMode || 'source-over';
    bottom.ctx.drawImage(top.canvas, 0, 0);
    bottom.ctx.restore();
    state.layers.splice(idx, 1);
    state.activeLayerId = bottom.id;
    pushHistory('Объединение слоёв');
    renderLayersUI();
    scheduleComposite();
    markDirty();
  }

  function flattenAllLayers() {
    const merged = createLayerObject('Фон (сведён)', state.project.width, state.project.height);
    for (const l of state.layers) {
      if (!l.visible) continue;
      merged.ctx.save();
      merged.ctx.globalAlpha = l.opacity;
      merged.ctx.globalCompositeOperation = l.blendMode || 'source-over';
      merged.ctx.drawImage(l.canvas, 0, 0);
      merged.ctx.restore();
    }
    state.layers = [merged];
    state.activeLayerId = merged.id;
    pushHistory('Сведение слоёв');
    renderLayersUI();
    scheduleComposite();
    markDirty();
  }

  async function exportActiveLayerPng() {
    const active = getActiveLayer();
    if (!active) return;
    const blob = await canvasToBlob(active.canvas, 'image/png');
    downloadBlob(blob, `${state.project.name}_${active.name}.png`);
    showToast(`Слой «${active.name}» экспортирован`);
  }

  /* =========================================================
     8. UNDO / REDO HISTORY
  ========================================================= */
  function captureSnapshot(label = 'Действие') {
    return {
      label,
      width: state.project.width,
      height: state.project.height,
      activeLayerId: state.activeLayerId,
      layers: state.layers.map((l) => {
        const c = document.createElement('canvas');
        c.width = l.canvas.width;
        c.height = l.canvas.height;
        c.getContext('2d').drawImage(l.canvas, 0, 0);
        return {
          id: l.id,
          name: l.name,
          visible: l.visible,
          opacity: l.opacity,
          blendMode: l.blendMode,
          canvas: c
        };
      })
    };
  }

  function pushHistory(label = 'Действие') {
    if (state.historyIndex < state.history.length - 1) {
      state.history = state.history.slice(0, state.historyIndex + 1);
    }
    state.history.push(captureSnapshot(label));
    if (state.history.length > state.maxHistory) {
      state.history.shift();
    }
    state.historyIndex = state.history.length - 1;
    updateHistoryStatus();
  }

  function restoreSnapshot(snap) {
    if (!snap) return;
    if (snap.width !== state.project.width || snap.height !== state.project.height) {
      setCanvasDimensions(snap.width, snap.height);
    }
    state.layers = snap.layers.map((l) => {
      const c = document.createElement('canvas');
      c.width = l.canvas.width;
      c.height = l.canvas.height;
      const ctx = c.getContext('2d');
      ctx.drawImage(l.canvas, 0, 0);
      return {
        id: l.id,
        name: l.name,
        visible: l.visible,
        opacity: l.opacity,
        blendMode: l.blendMode,
        canvas: c,
        ctx
      };
    });
    state.activeLayerId = snap.activeLayerId;
    renderLayersUI();
    scheduleComposite();
    markDirty();
  }

  function undo() {
    if (state.historyIndex <= 0) return;
    state.historyIndex--;
    restoreSnapshot(state.history[state.historyIndex]);
    updateHistoryStatus();
  }

  function redo() {
    if (state.historyIndex >= state.history.length - 1) return;
    state.historyIndex++;
    restoreSnapshot(state.history[state.historyIndex]);
    updateHistoryStatus();
  }

  function updateHistoryStatus() {
    $('statusHistory').textContent = `История: ${state.historyIndex + 1}/${state.history.length}`;
    $('btnUndo').disabled = state.historyIndex <= 0;
    $('btnRedo').disabled = state.historyIndex >= state.history.length - 1;
  }

  /* =========================================================
     9. SELECTION SYSTEM (LASSO & RECTANGLE)
  ========================================================= */
  function ensureSelectionMask() {
    if (!state.selection.maskCanvas ||
        state.selection.maskCanvas.width !== state.project.width ||
        state.selection.maskCanvas.height !== state.project.height) {
      const c = document.createElement('canvas');
      c.width = state.project.width;
      c.height = state.project.height;
      state.selection.maskCanvas = c;
      state.selection.maskCtx = c.getContext('2d');
    }
  }

  function clearSelection() {
    state.selection.active = false;
    state.selection.pathPoints = [];
    state.selection.rect = null;
    if (state.selection.maskCtx) {
      state.selection.maskCtx.clearRect(0, 0, state.project.width, state.project.height);
    }
    overlayCtx.clearRect(0, 0, state.project.width, state.project.height);
    $('selectionBar').classList.remove('visible');
  }

  function invertSelection() {
    if (!state.selection.active) return;
    ensureSelectionMask();
    const ctx = state.selection.maskCtx;
    ctx.save();
    ctx.globalCompositeOperation = 'xor';
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, state.project.width, state.project.height);
    ctx.restore();
    state.selection.rect = null;
    state.selection.pathPoints = [];
    drawSelectionOverlay();
    showToast('Выделение инвертировано');
  }

  function clearSelectedPixels() {
    const active = getActiveLayer();
    if (!active) return;
    if (!state.selection.active) {
      active.ctx.clearRect(0, 0, state.project.width, state.project.height);
    } else {
      active.ctx.save();
      active.ctx.globalCompositeOperation = 'destination-out';
      active.ctx.drawImage(state.selection.maskCanvas, 0, 0);
      active.ctx.restore();
    }
    pushHistory('Очистка области');
    renderLayersUI();
    scheduleComposite();
    markDirty();
  }

  function drawSelectionOverlay() {
    overlayCtx.clearRect(0, 0, state.project.width, state.project.height);
    if (!state.selection.active && !state.selection.rect && state.selection.pathPoints.length === 0) return;

    overlayCtx.save();
    overlayCtx.lineWidth = Math.max(1, 1.5 / state.view.zoom);
    overlayCtx.setLineDash([6 / state.view.zoom, 4 / state.view.zoom]);

    const drawPath = () => {
      if (state.selection.rect) {
        const r = state.selection.rect;
        overlayCtx.strokeRect(r.x, r.y, r.w, r.h);
      } else if (state.selection.pathPoints.length > 1) {
        overlayCtx.beginPath();
        overlayCtx.moveTo(state.selection.pathPoints[0].x, state.selection.pathPoints[0].y);
        for (let i = 1; i < state.selection.pathPoints.length; i++) {
          overlayCtx.lineTo(state.selection.pathPoints[i].x, state.selection.pathPoints[i].y);
        }
        if (state.selection.active) overlayCtx.closePath();
        overlayCtx.stroke();
      } else if (state.selection.active && state.selection.maskCanvas) {
        // Fallback visual tint for inverted mask
        overlayCtx.globalAlpha = 0.14;
        overlayCtx.fillStyle = '#8b5cf6';
        overlayCtx.fillRect(0, 0, state.project.width, state.project.height);
        overlayCtx.globalCompositeOperation = 'destination-out';
        overlayCtx.globalAlpha = 1;
        overlayCtx.drawImage(state.selection.maskCanvas, 0, 0);
      }
    };

    overlayCtx.strokeStyle = '#000000';
    overlayCtx.lineDashOffset = 0;
    drawPath();

    overlayCtx.strokeStyle = '#ffffff';
    overlayCtx.lineDashOffset = 5 / state.view.zoom;
    drawPath();
    overlayCtx.restore();
  }

  /* =========================================================
     10. BRUSH & DRAWING ENGINE
  ========================================================= */
  let lastPt = null;
  let smoothPt = null;
  let distRemainder = 0;
  let moveStart = null;
  let moveLayerSnapshot = null;
  let panStart = null;
  let isPanning = false;

  function drawDab(ctx, x, y, radius, color, hardness, shape, angleDeg, scatter, alpha) {
    if (radius < 0.3) radius = 0.3;
    let dx = x, dy = y;
    if (scatter > 0) {
      const dist = (Math.random() * scatter * 0.02) * radius * 2;
      const a = Math.random() * Math.PI * 2;
      dx += Math.cos(a) * dist;
      dy += Math.sin(a) * dist;
    }

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(dx, dy);
    if (angleDeg) ctx.rotate((angleDeg * Math.PI) / 180);

    if (shape === 'round') {
      if (hardness >= 98 || radius < 1.5) {
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(0, 0, radius, 0, Math.PI * 2);
        ctx.fill();
      } else {
        const innerR = radius * (hardness / 100) * 0.85;
        const grad = ctx.createRadialGradient(0, 0, innerR, 0, 0, radius);
        const rgb = hexToRgb(color);
        grad.addColorStop(0, `rgba(${rgb.r},${rgb.g},${rgb.b},1)`);
        grad.addColorStop(1, `rgba(${rgb.r},${rgb.g},${rgb.b},0)`);
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(0, 0, radius, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (shape === 'flat') {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.ellipse(0, 0, radius, Math.max(1, radius * 0.3), 0, 0, Math.PI * 2);
      ctx.fill();
    } else if (shape === 'bristle') {
      ctx.fillStyle = color;
      const count = Math.max(5, Math.min(18, Math.round(radius)));
      for (let i = 0; i < count; i++) {
        const bx = (Math.random() - 0.5) * radius * 1.4;
        const by = (Math.random() - 0.5) * radius * 1.4;
        const br = Math.max(0.7, radius * 0.22 * Math.random());
        ctx.beginPath();
        ctx.arc(bx, by, br, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (shape === 'spray') {
      ctx.fillStyle = color;
      const dots = Math.max(8, Math.round(radius * 1.3));
      for (let i = 0; i < dots; i++) {
        const a = Math.random() * Math.PI * 2;
        const r = Math.sqrt(Math.random()) * radius;
        ctx.fillRect(Math.cos(a) * r, Math.sin(a) * r, 1.4, 1.4);
      }
    } else if (shape === 'star') {
      ctx.fillStyle = color;
      ctx.beginPath();
      for (let i = 0; i < 10; i++) {
        const r = i % 2 === 0 ? radius : radius * 0.42;
        const a = (i * Math.PI) / 5 - Math.PI / 2;
        if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
        else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  function stampSegment(ctx, p0, p1, pressure) {
    const b = state.brush;
    const effSize = b.pressureSize ? Math.max(1, b.size * (0.15 + 0.85 * pressure)) : b.size;
    const radius = effSize / 2;
    const spacingPx = Math.max(1, effSize * (b.spacing / 100));
    const dabAlpha = b.pressureOpacity ? clamp(0.1 + 0.9 * pressure, 0.05, 1) : 1;
    const color = state.tool === 'eraser' ? '#000000' : state.fgColor;

    const dx = p1.x - p0.x;
    const dy = p1.y - p0.y;
    const dist = Math.hypot(dx, dy);
    if (dist === 0) {
      drawDab(ctx, p1.x, p1.y, radius, color, b.hardness, b.shape, b.angle, b.scatter, dabAlpha);
      return;
    }

    let step = distRemainder;
    while (step <= dist) {
      const t = step / dist;
      const ix = p0.x + dx * t;
      const iy = p0.y + dy * t;
      drawDab(ctx, ix, iy, radius, color, b.hardness, b.shape, b.angle, b.scatter, dabAlpha);
      step += spacingPx;
    }
    distRemainder = step - dist;
  }

  function floodFillAt(startX, startY) {
    const active = getActiveLayer();
    if (!active) return;
    const w = state.project.width;
    const h = state.project.height;
    const sx = Math.floor(startX);
    const sy = Math.floor(startY);
    if (sx < 0 || sy < 0 || sx >= w || sy >= h) return;

    const imgData = active.ctx.getImageData(0, 0, w, h);
    const data = imgData.data;
    const selData = state.selection.active ? state.selection.maskCtx.getImageData(0, 0, w, h).data : null;

    const idx0 = (sy * w + sx) * 4;
    if (selData && selData[idx0 + 3] < 128) return;

    const sr = data[idx0], sg = data[idx0 + 1], sb = data[idx0 + 2], sa = data[idx0 + 3];
    const fillRgb = hexToRgb(state.fgColor);
    const fillA = Math.round((state.brush.opacity / 100) * 255);
    const tol = state.fillTolerance;

    if (Math.abs(sr - fillRgb.r) <= 2 && Math.abs(sg - fillRgb.g) <= 2 &&
        Math.abs(sb - fillRgb.b) <= 2 && Math.abs(sa - fillA) <= 2) {
      return;
    }

    const visited = new Uint8Array(w * h);
    const stack = [sx, sy];

    const matches = (pos) => {
      const p4 = pos * 4;
      if (selData && selData[p4 + 3] < 128) return false;
      return Math.abs(data[p4] - sr) <= tol &&
             Math.abs(data[p4 + 1] - sg) <= tol &&
             Math.abs(data[p4 + 2] - sb) <= tol &&
             Math.abs(data[p4 + 3] - sa) <= tol;
    };

    while (stack.length > 0) {
      const cy = stack.pop();
      const cx = stack.pop();
      let pos = cy * w + cx;
      if (visited[pos] || !matches(pos)) continue;

      let left = cx;
      while (left > 0 && !visited[cy * w + left - 1] && matches(cy * w + left - 1)) left--;
      let right = cx;
      while (right < w - 1 && !visited[cy * w + right + 1] && matches(cy * w + right + 1)) right++;

      for (let x = left; x <= right; x++) {
        const p = cy * w + x;
        visited[p] = 1;
        const p4 = p * 4;
        data[p4] = fillRgb.r;
        data[p4 + 1] = fillRgb.g;
        data[p4 + 2] = fillRgb.b;
        data[p4 + 3] = fillA;

        if (cy > 0 && !visited[(cy - 1) * w + x] && matches((cy - 1) * w + x)) {
          stack.push(x, cy - 1);
        }
        if (cy < h - 1 && !visited[(cy + 1) * w + x] && matches((cy + 1) * w + x)) {
          stack.push(x, cy + 1);
        }
      }
    }

    active.ctx.putImageData(imgData, 0, 0);
    pushHistory('Заливка');
    renderLayersUI();
    scheduleComposite();
    markDirty();
  }

  function pickColorAt(x, y) {
    const px = clamp(Math.floor(x), 0, state.project.width - 1);
    const py = clamp(Math.floor(y), 0, state.project.height - 1);
    const d = displayCtx.getImageData(px, py, 1, 1).data;
    if (d[3] === 0) return;
    setForegroundColor(rgbToHex(d[0], d[1], d[2]));
    showToast(`Цвет выбран: ${state.fgColor}`);
  }

  /* =========================================================
     11. POINTER EVENTS (STYLUS, XP-PEN, MOUSE, TOUCHPAD)
  ========================================================= */
  function clientToCanvas(clientX, clientY) {
    const rect = canvasViewport.getBoundingClientRect();
    const vx = clientX - rect.left;
    const vy = clientY - rect.top;
    return {
      x: (vx - state.view.panX) / state.view.zoom,
      y: (vy - state.view.panY) / state.view.zoom
    };
  }

  function updateInputBadge(e) {
    const typeMap = { pen: 'Перо', mouse: 'Мышь', touch: 'Тач' };
    $('inputTypeLabel').textContent = typeMap[e.pointerType] || 'Ввод';
    const p = e.pointerType === 'pen' ? clamp(e.pressure || 0.5, 0, 1) : (e.buttons ? 0.5 : 0);
    $('pressureFill').style.width = Math.round(p * 100) + '%';
  }

  function updateCursorAppearance(e = null) {
    const showRing = (state.tool === 'brush' || state.tool === 'eraser') && !state.spacePressed && !isPanning;
    if (!showRing) {
      brushCursor.style.display = 'none';
      canvasViewport.style.cursor =
        state.spacePressed || state.tool === 'hand' ? 'grab' :
        state.tool === 'zoom' ? 'zoom-in' :
        state.tool === 'move' ? 'move' : 'crosshair';
      return;
    }
    canvasViewport.style.cursor = 'none';
    const sizePx = Math.max(4, state.brush.size * state.view.zoom);
    brushCursor.style.width = sizePx + 'px';
    brushCursor.style.height = sizePx + 'px';
    if (e) {
      brushCursor.style.display = 'block';
      brushCursor.style.left = e.clientX + 'px';
      brushCursor.style.top = e.clientY + 'px';
    }
  }

  canvasViewport.addEventListener('pointerdown', (e) => {
    updateInputBadge(e);
    if (e.button === 1 || state.spacePressed || state.tool === 'hand' ||
       (state.brush.penOnly && e.pointerType === 'touch')) {
      isPanning = true;
      panStart = { x: e.clientX - state.view.panX, y: e.clientY - state.view.panY };
      canvasViewport.setPointerCapture(e.pointerId);
      canvasViewport.style.cursor = 'grabbing';
      return;
    }
    if (e.button !== 0) return;

    const pt = clientToCanvas(e.clientX, e.clientY);

    if (state.tool === 'zoom') {
      zoomAt(e.altKey ? 0.75 : 1.35, e.clientX, e.clientY);
      return;
    }
    if (state.tool === 'eyedropper') {
      pickColorAt(pt.x, pt.y);
      return;
    }
    if (state.tool === 'fill') {
      floodFillAt(pt.x, pt.y);
      return;
    }

    canvasViewport.setPointerCapture(e.pointerId);

    if (state.tool === 'rectSelect') {
      clearSelection();
      state.selection.rect = { x: pt.x, y: pt.y, w: 0, h: 0, startX: pt.x, startY: pt.y };
      isDrawingStroke = true;
      return;
    }

    if (state.tool === 'lasso') {
      clearSelection();
      state.selection.pathPoints = [pt];
      isDrawingStroke = true;
      drawSelectionOverlay();
      return;
    }

    if (state.tool === 'move') {
      const active = getActiveLayer();
      if (!active) return;
      moveStart = pt;
      moveLayerSnapshot = document.createElement('canvas');
      moveLayerSnapshot.width = state.project.width;
      moveLayerSnapshot.height = state.project.height;
      moveLayerSnapshot.getContext('2d').drawImage(active.canvas, 0, 0);
      isDrawingStroke = true;
      return;
    }

    // Brush or Eraser
    const active = getActiveLayer();
    if (!active) return;
    isDrawingStroke = true;
    distRemainder = 0;
    lastPt = pt;
    smoothPt = pt;

    strokeCanvas.width = state.project.width;
    strokeCanvas.height = state.project.height;
    strokeCtx.clearRect(0, 0, strokeCanvas.width, strokeCanvas.height);

    const pressure = e.pointerType === 'pen' ? (e.pressure > 0 ? e.pressure : 0.5) : 0.5;
    if (state.tool === 'eraser') {
      active.ctx.save();
      if (state.selection.active) {
        // Clip eraser via temporary offscreen or direct destination-out
      }
      active.ctx.globalCompositeOperation = 'destination-out';
      stampSegment(active.ctx, pt, pt, pressure);
      active.ctx.restore();
    } else {
      stampSegment(strokeCtx, pt, pt, pressure);
    }
    scheduleComposite();
  });

  canvasViewport.addEventListener('pointermove', (e) => {
    updateInputBadge(e);
    updateCursorAppearance(e);
    const pt = clientToCanvas(e.clientX, e.clientY);
    $('statusCoords').textContent = `X: ${Math.round(pt.x)}, Y: ${Math.round(pt.y)}`;

    if (isPanning && panStart) {
      state.view.panX = e.clientX - panStart.x;
      state.view.panY = e.clientY - panStart.y;
      applyViewportTransform();
      return;
    }

    if (!isDrawingStroke) return;

    if (state.tool === 'rectSelect' && state.selection.rect) {
      const r = state.selection.rect;
      r.x = Math.min(r.startX, pt.x);
      r.y = Math.min(r.startY, pt.y);
      r.w = Math.abs(pt.x - r.startX);
      r.h = Math.abs(pt.y - r.startY);
      drawSelectionOverlay();
      return;
    }

    if (state.tool === 'lasso') {
      state.selection.pathPoints.push(pt);
      drawSelectionOverlay();
      return;
    }

    if (state.tool === 'move' && moveStart && moveLayerSnapshot) {
      const active = getActiveLayer();
      active.ctx.clearRect(0, 0, state.project.width, state.project.height);
      active.ctx.drawImage(moveLayerSnapshot, Math.round(pt.x - moveStart.x), Math.round(pt.y - moveStart.y));
      scheduleComposite();
      return;
    }

    const active = getActiveLayer();
    if (!active) return;

    const events = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
    const smoothFactor = state.brush.smoothing / 100;

    for (const ce of events) {
      const rawPt = clientToCanvas(ce.clientX, ce.clientY);
      const nextPt = {
        x: smoothPt.x * smoothFactor + rawPt.x * (1 - smoothFactor),
        y: smoothPt.y * smoothFactor + rawPt.y * (1 - smoothFactor)
      };
      const pressure = ce.pointerType === 'pen' ? (ce.pressure > 0 ? ce.pressure : 0.5) : 0.5;

      if (state.tool === 'eraser') {
        active.ctx.save();
        active.ctx.globalCompositeOperation = 'destination-out';
        stampSegment(active.ctx, smoothPt, nextPt, pressure);
        active.ctx.restore();
      } else {
        stampSegment(strokeCtx, smoothPt, nextPt, pressure);
      }
      smoothPt = nextPt;
      lastPt = nextPt;
    }
    scheduleComposite();
  });

  function finishPointerAction(e) {
    if (isPanning) {
      isPanning = false;
      panStart = null;
      updateCursorAppearance(e);
      return;
    }
    if (!isDrawingStroke) return;
    isDrawingStroke = false;

    if (state.tool === 'rectSelect' && state.selection.rect) {
      const r = state.selection.rect;
      if (r.w > 2 && r.h > 2) {
        ensureSelectionMask();
        state.selection.maskCtx.clearRect(0, 0, state.project.width, state.project.height);
        state.selection.maskCtx.fillStyle = '#ffffff';
        state.selection.maskCtx.fillRect(r.x, r.y, r.w, r.h);
        state.selection.active = true;
        $('selectionBar').classList.add('visible');
        drawSelectionOverlay();
      } else {
        clearSelection();
      }
      return;
    }

    if (state.tool === 'lasso') {
      if (state.selection.pathPoints.length > 3) {
        ensureSelectionMask();
        const mctx = state.selection.maskCtx;
        mctx.clearRect(0, 0, state.project.width, state.project.height);
        mctx.fillStyle = '#ffffff';
        mctx.beginPath();
        mctx.moveTo(state.selection.pathPoints[0].x, state.selection.pathPoints[0].y);
        for (let i = 1; i < state.selection.pathPoints.length; i++) {
          mctx.lineTo(state.selection.pathPoints[i].x, state.selection.pathPoints[i].y);
        }
        mctx.closePath();
        mctx.fill();
        state.selection.active = true;
        $('selectionBar').classList.add('visible');
        drawSelectionOverlay();
      } else {
        clearSelection();
      }
      return;
    }

    if (state.tool === 'move') {
      moveStart = null;
      moveLayerSnapshot = null;
      pushHistory('Перемещение слоя');
      renderLayersUI();
      markDirty();
      return;
    }

    const active = getActiveLayer();
    if (active && state.tool === 'brush') {
      // Clip stroke to selection if active
      if (state.selection.active) {
        strokeCtx.save();
        strokeCtx.globalCompositeOperation = 'destination-in';
        strokeCtx.drawImage(state.selection.maskCanvas, 0, 0);
        strokeCtx.restore();
      }
      active.ctx.save();
      active.ctx.globalAlpha = state.brush.opacity / 100;
      active.ctx.drawImage(strokeCanvas, 0, 0);
      active.ctx.restore();
      strokeCtx.clearRect(0, 0, strokeCanvas.width, strokeCanvas.height);
    }

    pushHistory(state.tool === 'eraser' ? 'Ластик' : 'Штрих кистью');
    renderLayersUI();
    scheduleComposite();
    markDirty();
  }

  canvasViewport.addEventListener('pointerup', finishPointerAction);
  canvasViewport.addEventListener('pointercancel', finishPointerAction);
  canvasViewport.addEventListener('pointerleave', () => {
    brushCursor.style.display = 'none';
  });

  // Wheel / Trackpad Zoom & Pan
  canvasViewport.addEventListener('wheel', (e) => {
    e.preventDefault();
    if (e.ctrlKey || e.metaKey) {
      const factor = e.deltaY < 0 ? 1.12 : 0.89;
      zoomAt(factor, e.clientX, e.clientY);
    } else {
      state.view.panX -= e.deltaX;
      state.view.panY -= e.deltaY;
      applyViewportTransform();
    }
  }, { passive: false });

  /* =========================================================
     12. COLOR PICKER UI
  ========================================================= */
  function drawSVBox() {
    const canvas = $('svCanvas');
    const ctx = canvas.getContext('2d');
    const w = canvas.width, h = canvas.height;
    const hueRgb = hsvToRgb(state.hsv.h, 1, 1);
    ctx.fillStyle = `rgb(${hueRgb.r},${hueRgb.g},${hueRgb.b})`;
    ctx.fillRect(0, 0, w, h);

    const whiteGrad = ctx.createLinearGradient(0, 0, w, 0);
    whiteGrad.addColorStop(0, 'rgba(255,255,255,1)');
    whiteGrad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = whiteGrad;
    ctx.fillRect(0, 0, w, h);

    const blackGrad = ctx.createLinearGradient(0, 0, 0, h);
    blackGrad.addColorStop(0, 'rgba(0,0,0,0)');
    blackGrad.addColorStop(1, 'rgba(0,0,0,1)');
    ctx.fillStyle = blackGrad;
    ctx.fillRect(0, 0, w, h);

    $('svThumb').style.left = (state.hsv.s * 100) + '%';
    $('svThumb').style.top = ((1 - state.hsv.v) * 100) + '%';
    $('hueThumb').style.left = ((state.hsv.h / 360) * 100) + '%';
  }

  function setForegroundColor(hex, updateHsv = true) {
    state.fgColor = hex.toUpperCase();
    if (updateHsv) {
      const { r, g, b } = hexToRgb(state.fgColor);
      state.hsv = rgbToHsv(r, g, b);
    }
    $('miniFg').style.background = state.fgColor;
    $('colorPreviewChip').style.background = state.fgColor;
    $('hexInput').value = state.fgColor;
    drawSVBox();
  }

  function initColorPicker() {
    const svBox = $('svBox');
    const hueSlider = $('hueSlider');

    const pickSV = (e) => {
      const r = svBox.getBoundingClientRect();
      state.hsv.s = clamp((e.clientX - r.left) / r.width, 0, 1);
      state.hsv.v = clamp(1 - (e.clientY - r.top) / r.height, 0, 1);
      const rgb = hsvToRgb(state.hsv.h, state.hsv.s, state.hsv.v);
      setForegroundColor(rgbToHex(rgb.r, rgb.g, rgb.b), false);
    };

    const pickHue = (e) => {
      const r = hueSlider.getBoundingClientRect();
      state.hsv.h = clamp((e.clientX - r.left) / r.width, 0, 1) * 360;
      const rgb = hsvToRgb(state.hsv.h, state.hsv.s, state.hsv.v);
      setForegroundColor(rgbToHex(rgb.r, rgb.g, rgb.b), false);
    };

    let dragSV = false, dragHue = false;
    svBox.addEventListener('pointerdown', (e) => { dragSV = true; svBox.setPointerCapture(e.pointerId); pickSV(e); });
    svBox.addEventListener('pointermove', (e) => { if (dragSV) pickSV(e); });
    svBox.addEventListener('pointerup', () => { dragSV = false; });

    hueSlider.addEventListener('pointerdown', (e) => { dragHue = true; hueSlider.setPointerCapture(e.pointerId); pickHue(e); });
    hueSlider.addEventListener('pointermove', (e) => { if (dragHue) pickHue(e); });
    hueSlider.addEventListener('pointerup', () => { dragHue = false; });

    $('hexInput').addEventListener('change', (e) => {
      if (/^#[0-9A-Fa-f]{6}$/.test(e.target.value.trim())) {
        setForegroundColor(e.target.value.trim());
      }
    });

    const swGrid = $('quickSwatches');
    for (const c of QUICK_SWATCHES) {
      const btn = document.createElement('button');
      btn.className = 'q-swatch';
      btn.style.background = c;
      btn.title = c;
      btn.addEventListener('click', () => setForegroundColor(c));
      swGrid.appendChild(btn);
    }

    setForegroundColor(state.fgColor);
  }

  /* =========================================================
     13. BRUSH PRESETS & CUSTOM BRUSHES
  ========================================================= */
  function selectBrushPreset(presetId) {
    const preset = state.customBrushes.find((b) => b.id === presetId);
    if (!preset) return;
    state.brush.presetId = preset.id;
    state.brush.shape = preset.shape;
    state.brush.spacing = preset.spacing;
    state.brush.scatter = preset.scatter;
    state.brush.angle = preset.angle;
    state.brush.hardness = preset.hardness;
    $('rngHardness').value = preset.hardness;
    $('valHardness').textContent = preset.hardness + '%';
    renderBrushPresets();
  }

  function renderBrushPresets() {
    const grid = $('brushPresetsGrid');
    grid.innerHTML = '';
    for (const b of state.customBrushes) {
      const card = document.createElement('button');
      card.className = 'brush-preset-card' + (state.brush.presetId === b.id ? ' active' : '');
      const dot = document.createElement('div');
      dot.className = 'brush-dot-preview';
      if (b.shape === 'flat') dot.style.borderRadius = '2px';
      if (b.shape === 'spray') dot.style.opacity = '0.5';
      const label = document.createElement('span');
      label.textContent = b.name;
      label.style.overflow = 'hidden';
      label.style.textOverflow = 'ellipsis';
      label.style.whiteSpace = 'nowrap';
      card.append(dot, label);
      card.addEventListener('click', () => selectBrushPreset(b.id));
      grid.appendChild(card);
    }
  }

  /* =========================================================
     14. PROJECT LIFECYCLE, AUTOSAVE & FILE FORMATS
  ========================================================= */
  function setCanvasDimensions(w, h) {
    state.project.width = w;
    state.project.height = h;
    displayCanvas.width = w;
    displayCanvas.height = h;
    overlayCanvas.width = w;
    overlayCanvas.height = h;
    $('statusDims').textContent = `${w} × ${h} px (${state.project.dpi} DPI)`;
  }

  function createFreshProject(name, w, h, dpi, bg) {
    state.project = { id: uid(), name, width: w, height: h, dpi };
    $('projectTitleInput').value = name;
    setCanvasDimensions(w, h);
    const layer = createLayerObject('Фон', w, h, bg);
    state.layers = [layer];
    state.activeLayerId = layer.id;
    clearSelection();
    state.history = [];
    state.historyIndex = -1;
    pushHistory('Создан проект');
    renderLayersUI();
    zoomToFit();
    scheduleComposite();
    saveCurrentProjectToDB();
  }

  function resizeCurrentCanvas(newW, newH, newDpi, mode) {
    const oldW = state.project.width;
    const oldH = state.project.height;
    state.project.dpi = newDpi;
    for (const layer of state.layers) {
      const nc = document.createElement('canvas');
      nc.width = newW;
      nc.height = newH;
      const nctx = nc.getContext('2d');
      if (mode === 'scale') {
        nctx.drawImage(layer.canvas, 0, 0, newW, newH);
      } else {
        const ox = Math.round((newW - oldW) / 2);
        const oy = Math.round((newH - oldH) / 2);
        nctx.drawImage(layer.canvas, ox, oy);
      }
      layer.canvas = nc;
      layer.ctx = nctx;
    }
    setCanvasDimensions(newW, newH);
    clearSelection();
    pushHistory('Размер холста');
    renderLayersUI();
    zoomToFit();
    scheduleComposite();
    markDirty();
  }

  function flipAllLayers(horizontal) {
    const w = state.project.width, h = state.project.height;
    for (const layer of state.layers) {
      const tmp = document.createElement('canvas');
      tmp.width = w; tmp.height = h;
      const tctx = tmp.getContext('2d');
      tctx.save();
      tctx.translate(horizontal ? w : 0, horizontal ? 0 : h);
      tctx.scale(horizontal ? -1 : 1, horizontal ? 1 : -1);
      tctx.drawImage(layer.canvas, 0, 0);
      tctx.restore();
      layer.ctx.clearRect(0, 0, w, h);
      layer.ctx.drawImage(tmp, 0, 0);
    }
    pushHistory(horizontal ? 'Отразить гориз.' : 'Отразить вертик.');
    renderLayersUI();
    scheduleComposite();
    markDirty();
  }

  function markDirty() {
    state.isDirty = true;
    const badge = $('saveBadge');
    badge.classList.add('saving');
    $('saveStatusText').textContent = 'Есть изменения';
    clearTimeout(state.autosaveTimer);
    state.autosaveTimer = setTimeout(() => {
      saveCurrentProjectToDB(true);
    }, 2200);
  }

  function serializeProjectObj() {
    compositeAll();
    const thumbC = document.createElement('canvas');
    thumbC.width = 240;
    thumbC.height = Math.round(240 * (state.project.height / state.project.width));
    thumbC.getContext('2d').drawImage(displayCanvas, 0, 0, thumbC.width, thumbC.height);

    return {
      format: 'chromastudio-v1',
      id: state.project.id,
      name: state.project.name,
      width: state.project.width,
      height: state.project.height,
      dpi: state.project.dpi,
      activeLayerId: state.activeLayerId,
      updatedAt: Date.now(),
      thumbnail: thumbC.toDataURL('image/png'),
      layers: state.layers.map((l) => ({
        id: l.id,
        name: l.name,
        visible: l.visible,
        opacity: l.opacity,
        blendMode: l.blendMode,
        dataUrl: l.canvas.toDataURL('image/png')
      }))
    };
  }

  async function saveCurrentProjectToDB(silent = false) {
    const badge = $('saveBadge');
    badge.classList.add('saving');
    $('saveStatusText').textContent = 'Сохранение...';
    const data = serializeProjectObj();
    await Storage.saveProject(data);
    await Storage.setSetting('lastProjectId', data.id);
    state.isDirty = false;
    badge.classList.remove('saving');
    $('saveStatusText').textContent = 'Сохранено';
    if (!silent) showToast('Проект сохранён в браузер');
  }

  async function loadProjectFromObj(data) {
    state.project = {
      id: data.id || uid(),
      name: data.name || 'Проект',
      width: data.width || 1280,
      height: data.height || 720,
      dpi: data.dpi || 300
    };
    $('projectTitleInput').value = state.project.name;
    setCanvasDimensions(state.project.width, state.project.height);

    const loadedLayers = [];
    for (const l of data.layers) {
      const layerObj = createLayerObject(l.name, state.project.width, state.project.height);
      layerObj.id = l.id || uid();
      layerObj.visible = l.visible !== false;
      layerObj.opacity = typeof l.opacity === 'number' ? l.opacity : 1;
      layerObj.blendMode = l.blendMode || 'source-over';
      if (l.dataUrl) {
        const img = await loadImageFromUrl(l.dataUrl);
        layerObj.ctx.drawImage(img, 0, 0);
      }
      loadedLayers.push(layerObj);
    }

    state.layers = loadedLayers.length ? loadedLayers : [createLayerObject('Слой 1', state.project.width, state.project.height)];
    state.activeLayerId = data.activeLayerId && state.layers.some(l => l.id === data.activeLayerId)
      ? data.activeLayerId
      : state.layers[state.layers.length - 1].id;

    clearSelection();
    state.history = [];
    state.historyIndex = -1;
    pushHistory('Открыт проект');
    renderLayersUI();
    zoomToFit();
    scheduleComposite();
    await Storage.setSetting('lastProjectId', state.project.id);
  }

  async function exportChromaFile() {
    const data = serializeProjectObj();
    const blob = new Blob([JSON.stringify(data)], { type: 'application/json' });
    downloadBlob(blob, `${state.project.name}.chroma`);
    showToast('Файл проекта (.chroma) скачан');
  }

  async function exportOpenRaster() {
    compositeAll();
    const enc = new TextEncoder();
    const entries = [];
    entries.push({ name: 'mimetype', data: enc.encode('image/openraster') });

    const blendToOra = {
      'source-over': 'svg:src-over',
      'multiply': 'svg:multiply',
      'screen': 'svg:screen',
      'overlay': 'svg:overlay',
      'darken': 'svg:darken',
      'lighten': 'svg:lighten',
      'color-dodge': 'svg:color-dodge',
      'color-burn': 'svg:color-burn',
      'hard-light': 'svg:hard-light',
      'soft-light': 'svg:soft-light',
      'difference': 'svg:difference'
    };

    let stackLayersXml = '';
    // In stack.xml, top layer comes first
    for (let i = state.layers.length - 1; i >= 0; i--) {
      const l = state.layers[i];
      const fname = `data/layer_${i}.png`;
      const blob = await canvasToBlob(l.canvas, 'image/png');
      entries.push({ name: fname, data: new Uint8Array(await blob.arrayBuffer()) });
      const vis = l.visible ? 'visible' : 'hidden';
      const op = l.opacity.toFixed(3);
      const comp = blendToOra[l.blendMode] || 'svg:src-over';
      const safeName = l.name.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
      stackLayersXml += `    <layer name="${safeName}" src="${fname}" x="0" y="0" opacity="${op}" visibility="${vis}" composite-op="${comp}" />\n`;
    }

    const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<image w="${state.project.width}" h="${state.project.height}" xres="${state.project.dpi}" yres="${state.project.dpi}">\n  <stack>\n${stackLayersXml}  </stack>\n</image>\n`;
    entries.push({ name: 'stack.xml', data: enc.encode(xml) });

    const mergedBlob = await canvasToBlob(displayCanvas, 'image/png');
    entries.push({ name: 'mergedimage.png', data: new Uint8Array(await mergedBlob.arrayBuffer()) });

    const thumbC = document.createElement('canvas');
    const scale = Math.min(256 / state.project.width, 256 / state.project.height, 1);
    thumbC.width = Math.max(1, Math.round(state.project.width * scale));
    thumbC.height = Math.max(1, Math.round(state.project.height * scale));
    thumbC.getContext('2d').drawImage(displayCanvas, 0, 0, thumbC.width, thumbC.height);
    const thumbBlob = await canvasToBlob(thumbC, 'image/png');
    entries.push({ name: 'Thumbnails/thumbnail.png', data: new Uint8Array(await thumbBlob.arrayBuffer()) });

    const zipBlob = createZip(entries);
    downloadBlob(zipBlob, `${state.project.name}.ora`);
    showToast('Экспорт OpenRaster (.ora) завершён');
  }

  async function importOpenRaster(file) {
    const buf = await file.arrayBuffer();
    const files = await readZip(buf);
    if (!files['stack.xml']) throw new Error('В .ora отсутствует stack.xml');
    const xmlStr = new TextDecoder().decode(files['stack.xml']);
    const doc = new DOMParser().parseFromString(xmlStr, 'application/xml');
    const imgEl = doc.querySelector('image');
    const w = parseInt(imgEl?.getAttribute('w') || '1280', 10);
    const h = parseInt(imgEl?.getAttribute('h') || '720', 10);
    const dpi = parseInt(imgEl?.getAttribute('xres') || '300', 10);

    const oraToBlend = {
      'svg:src-over': 'source-over',
      'svg:multiply': 'multiply',
      'svg:screen': 'screen',
      'svg:overlay': 'overlay',
      'svg:darken': 'darken',
      'svg:lighten': 'lighten',
      'svg:color-dodge': 'color-dodge',
      'svg:color-burn': 'color-burn',
      'svg:hard-light': 'hard-light',
      'svg:soft-light': 'soft-light',
      'svg:difference': 'difference'
    };

    const layerEls = Array.from(doc.querySelectorAll('stack > layer')).reverse();
    const layers = [];
    for (const el of layerEls) {
      const src = el.getAttribute('src');
      const lObj = createLayerObject(el.getAttribute('name') || 'Слой', w, h);
      lObj.visible = el.getAttribute('visibility') !== 'hidden';
      lObj.opacity = clamp(parseFloat(el.getAttribute('opacity') ?? '1'), 0, 1);
      lObj.blendMode = oraToBlend[el.getAttribute('composite-op')] || 'source-over';
      if (src && files[src]) {
        const img = await loadImageFromBlob(new Blob([files[src]], { type: 'image/png' }));
        const x = parseInt(el.getAttribute('x') || '0', 10);
        const y = parseInt(el.getAttribute('y') || '0', 10);
        lObj.ctx.drawImage(img, x, y);
      }
      layers.push(lObj);
    }

    state.project = { id: uid(), name: file.name.replace(/\.ora$/i, ''), width: w, height: h, dpi };
    $('projectTitleInput').value = state.project.name;
    setCanvasDimensions(w, h);
    state.layers = layers.length ? layers : [createLayerObject('Слой 1', w, h)];
    state.activeLayerId = state.layers[state.layers.length - 1].id;
    clearSelection();
    state.history = [];
    state.historyIndex = -1;
    pushHistory('Импорт .ora');
    renderLayersUI();
    zoomToFit();
    scheduleComposite();
    await saveCurrentProjectToDB(true);
    showToast('Файл OpenRaster (.ora) открыт');
  }

  /* =========================================================
     15. MODALS & UI WIRING
  ========================================================= */
  function openModal(id) { $(id).classList.add('open'); }
  function closeModal(id) { $(id).classList.remove('open'); }

  function setTool(toolName) {
    state.tool = toolName;
    document.querySelectorAll('.tool-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.tool === toolName);
    });
    const names = {
      brush: 'Кисть', eraser: 'Ластик', eyedropper: 'Пипетка', fill: 'Заливка',
      lasso: 'Лассо', rectSelect: 'Выделение', move: 'Перемещение', hand: 'Рука', zoom: 'Лупа'
    };
    $('statusTool').textContent = 'Инструмент: ' + (names[toolName] || toolName);
    $('fillToleranceRow').style.display = toolName === 'fill' ? 'flex' : 'none';
    updateCursorAppearance();
  }

  async function renderProjectsModal() {
    const grid = $('projectsGrid');
    grid.innerHTML = '';
    const list = await Storage.listProjects();
    if (!list.length) {
      grid.innerHTML = '<p style="color:var(--text-muted)">Нет сохранённых проектов.</p>';
      return;
    }
    for (const p of list) {
      const card = document.createElement('div');
      card.className = 'project-card' + (p.id === state.project.id ? ' current' : '');

      const img = document.createElement('img');
      img.className = 'project-card-thumb';
      img.src = p.thumbnail || '';
      img.alt = p.name;

      const body = document.createElement('div');
      body.className = 'project-card-body';

      const title = document.createElement('strong');
      title.textContent = p.name;
      title.style.fontSize = '12.5px';

      const meta = document.createElement('span');
      meta.style.fontSize = '11px';
      meta.style.color = 'var(--text-muted)';
      meta.textContent = `${p.width}×${p.height} • ${p.layers?.length || 1} сл.`;

      const actions = document.createElement('div');
      actions.className = 'project-card-actions';

      const btnOpen = document.createElement('button');
      btnOpen.className = 'pill-btn primary';
      btnOpen.style.flex = '1';
      btnOpen.textContent = p.id === state.project.id ? 'Открыт' : 'Открыть';
      btnOpen.disabled = p.id === state.project.id;
      btnOpen.addEventListener('click', async () => {
        await saveCurrentProjectToDB(true);
        await loadProjectFromObj(p);
        closeModal('modalProjects');
      });

      const btnDel = document.createElement('button');
      btnDel.className = 'pill-btn';
      btnDel.style.color = 'var(--danger)';
      btnDel.textContent = '✕';
      btnDel.title = 'Удалить проект';
      btnDel.addEventListener('click', async () => {
        if (list.length <= 1) {
          showToast('Нельзя удалить последний проект', true);
          return;
        }
        await Storage.deleteProject(p.id);
        if (p.id === state.project.id) {
          const rest = await Storage.listProjects();
          if (rest[0]) await loadProjectFromObj(rest[0]);
        }
        renderProjectsModal();
      });

      actions.append(btnOpen, btnDel);
      body.append(title, meta, actions);
      card.append(img, body);
      grid.appendChild(card);
    }
  }

  /* =========================================================
     16. CUSTOMIZABLE KEYBOARD SHORTCUTS
  ========================================================= */
  let recordingActionKey = null;

  function eventToCombo(e) {
    const parts = [];
    if (e.ctrlKey || e.metaKey) parts.push('Ctrl');
    if (e.altKey) parts.push('Alt');
    if (e.shiftKey) parts.push('Shift');

    let key = e.key;
    if (['Control', 'Shift', 'Alt', 'Meta'].includes(key)) return null;
    if (key === ' ') key = 'Space';
    else if (key === '+') key = '=';
    else if (key.length === 1) key = key.toUpperCase();
    parts.push(key);
    return parts.join('+');
  }

  function updateShortcutLabels() {
    document.querySelectorAll('[data-kbd]').forEach((el) => {
      const act = el.dataset.kbd;
      el.textContent = state.shortcuts[act]?.combo || '';
    });
  }

  function renderShortcutsModal() {
    const list = $('shortcutsList');
    list.innerHTML = '';
    for (const [actionKey, cfg] of Object.entries(state.shortcuts)) {
      const row = document.createElement('div');
      row.className = 'shortcut-row';

      const lbl = document.createElement('span');
      lbl.textContent = cfg.label;

      const btn = document.createElement('button');
      btn.className = 'shortcut-key-btn';
      btn.textContent = cfg.combo;
      btn.addEventListener('click', () => {
        recordingActionKey = actionKey;
        document.querySelectorAll('.shortcut-key-btn').forEach(b => b.classList.remove('recording'));
        btn.classList.add('recording');
        btn.textContent = 'Нажмите...';
      });

      row.append(lbl, btn);
      list.appendChild(row);
    }
  }

  const ACTION_HANDLERS = {
    brush: () => setTool('brush'),
    eraser: () => setTool('eraser'),
    eyedropper: () => setTool('eyedropper'),
    fill: () => setTool('fill'),
    lasso: () => setTool('lasso'),
    rectSelect: () => setTool('rectSelect'),
    move: () => setTool('move'),
    hand: () => setTool('hand'),
    zoomTool: () => setTool('zoom'),
    undo: () => undo(),
    redo: () => redo(),
    saveNow: () => saveCurrentProjectToDB(false),
    newProject: () => openModal('modalNewProject'),
    openProjects: () => { renderProjectsModal(); openModal('modalProjects'); },
    exportChroma: () => exportChromaFile(),
    exportOra: () => exportOpenRaster(),
    openFile: () => $('hiddenFileInput').click(),
    importAsLayer: () => $('hiddenLayerInput').click(),
    exportImage: () => {
      $('exportFilename').value = state.project.name || 'artwork';
      openModal('modalExport');
    },
    clearLayer: () => clearSelectedPixels(),
    deselect: () => clearSelection(),
    invertSelection: () => invertSelection(),
    resizeCanvas: () => {
      $('resizeW').value = state.project.width;
      $('resizeH').value = state.project.height;
      $('resizeDpi').value = state.project.dpi;
      openModal('modalResize');
    },
    flipCanvasH: () => flipAllLayers(true),
    flipCanvasV: () => flipAllLayers(false),
    addLayer: () => addLayer(),
    duplicateLayer: () => duplicateActiveLayer(),
    mergeDown: () => mergeLayerDown(),
    flattenAll: () => flattenAllLayers(),
    exportActiveLayer: () => exportActiveLayerPng(),
    deleteLayer: () => deleteActiveLayer(),
    layerUp: () => {
      const idx = state.layers.findIndex(l => l.id === state.activeLayerId);
      if (idx < state.layers.length - 1) {
        state.activeLayerId = state.layers[idx + 1].id;
        renderLayersUI();
      }
    },
    layerDown: () => {
      const idx = state.layers.findIndex(l => l.id === state.activeLayerId);
      if (idx > 0) {
        state.activeLayerId = state.layers[idx - 1].id;
        renderLayersUI();
      }
    },
    brushLarger: () => {
      state.brush.size = clamp(state.brush.size + 4, 1, 300);
      $('rngSize').value = state.brush.size;
      $('valSize').textContent = state.brush.size + ' px';
      updateCursorAppearance();
    },
    brushSmaller: () => {
      state.brush.size = clamp(state.brush.size - 4, 1, 300);
      $('rngSize').value = state.brush.size;
      $('valSize').textContent = state.brush.size + ' px';
      updateCursorAppearance();
    },
    zoomIn: () => zoomAt(1.25),
    zoomOut: () => zoomAt(0.8),
    zoomFit: () => zoomToFit(),
    zoom100: () => {
      state.view.zoom = 1;
      applyViewportTransform();
    },
    swapColors: () => {
      const tmp = state.fgColor;
      setForegroundColor(state.bgColor);
      state.bgColor = tmp;
      $('miniBg').style.background = state.bgColor;
    },
    togglePanels: () => $('app').classList.toggle('right-collapsed'),
    toggleRightPanel: () => $('app').classList.toggle('right-collapsed')
  };

  window.addEventListener('keydown', async (e) => {
    if (recordingActionKey) {
      e.preventDefault();
      const combo = eventToCombo(e);
      if (combo) {
        state.shortcuts[recordingActionKey].combo = combo;
        recordingActionKey = null;
        await Storage.setSetting('shortcuts', state.shortcuts);
        renderShortcutsModal();
        updateShortcutLabels();
        showToast(`Назначено: ${combo}`);
      }
      return;
    }

    if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) return;

    if (e.code === 'Space') {
      e.preventDefault();
      state.spacePressed = true;
      updateCursorAppearance();
      return;
    }

    const combo = eventToCombo(e);
    if (!combo) return;

    for (const [act, cfg] of Object.entries(state.shortcuts)) {
      if (cfg.combo.toUpperCase() === combo.toUpperCase() && ACTION_HANDLERS[act]) {
        e.preventDefault();
        ACTION_HANDLERS[act]();
        return;
      }
    }
  });

  window.addEventListener('keyup', (e) => {
    if (e.code === 'Space') {
      state.spacePressed = false;
      updateCursorAppearance();
    }
  });

  /* =========================================================
     17. WIRE ALL BUTTONS & INITIALIZE
  ========================================================= */
  function wireUI() {
    // Top menus
    document.querySelectorAll('.menu-trigger[data-menu]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const targetId = btn.dataset.menu;
        const wasOpen = $(targetId).classList.contains('open');
        document.querySelectorAll('.dropdown-menu').forEach(m => m.classList.remove('open'));
        if (!wasOpen) $(targetId).classList.add('open');
      });
    });

    document.addEventListener('click', () => {
      document.querySelectorAll('.dropdown-menu').forEach(m => m.classList.remove('open'));
    });

    document.querySelectorAll('[data-action]').forEach((el) => {
      el.addEventListener('click', () => {
        const act = el.dataset.action;
        if (ACTION_HANDLERS[act]) ACTION_HANDLERS[act]();
      });
    });

    // Topbar buttons
    $('btnUndo').addEventListener('click', undo);
    $('btnRedo').addEventListener('click', redo);
    $('btnProjectsTop').addEventListener('click', ACTION_HANDLERS.openProjects);
    $('btnSaveTop').addEventListener('click', ACTION_HANDLERS.saveNow);
    $('btnExportTop').addEventListener('click', ACTION_HANDLERS.exportImage);
    $('btnTogglePanel').addEventListener('click', ACTION_HANDLERS.togglePanels);
    $('btnShortcutsModal').addEventListener('click', () => {
      renderShortcutsModal();
      openModal('modalShortcuts');
    });

    $('projectTitleInput').addEventListener('change', (e) => {
      state.project.name = e.target.value.trim() || 'Без названия';
      e.target.value = state.project.name;
      markDirty();
    });

    // Left toolbar
    document.querySelectorAll('.tool-btn').forEach((btn) => {
      btn.addEventListener('click', () => setTool(btn.dataset.tool));
    });
    $('miniFg').addEventListener('click', () => {
      document.querySelector('[data-rtab="tabColor"]').click();
    });
    $('miniBg').addEventListener('click', ACTION_HANDLERS.swapColors);
    $('btnSwapColors').addEventListener('click', ACTION_HANDLERS.swapColors);

    // Floating workspace controls
    $('btnZoomIn').addEventListener('click', () => zoomAt(1.25));
    $('btnZoomOut').addEventListener('click', () => zoomAt(0.8));
    $('btnZoomReset').addEventListener('click', zoomToFit);
    $('btnSelInvert').addEventListener('click', invertSelection);
    $('btnSelClear').addEventListener('click', clearSelectedPixels);
    $('btnSelDeselect').addEventListener('click', clearSelection);

    // Right panel tabs
    document.querySelectorAll('.panel-tab').forEach((tab) => {
      tab.addEventListener('click', () => {
        document.querySelectorAll('.panel-tab').forEach(t => t.classList.remove('active'));
        tab.classList.add('active');
        ['tabBrush', 'tabColor', 'tabCustomBrush'].forEach((id) => {
          $(id).style.display = id === tab.dataset.rtab ? 'block' : 'none';
        });
      });
    });

    // Brush sliders
    $('rngSize').addEventListener('input', (e) => {
      state.brush.size = parseInt(e.target.value, 10);
      $('valSize').textContent = state.brush.size + ' px';
      updateCursorAppearance();
    });
    $('rngOpacity').addEventListener('input', (e) => {
      state.brush.opacity = parseInt(e.target.value, 10);
      $('valOpacity').textContent = state.brush.opacity + '%';
    });
    $('rngHardness').addEventListener('input', (e) => {
      state.brush.hardness = parseInt(e.target.value, 10);
      $('valHardness').textContent = state.brush.hardness + '%';
    });
    $('rngSmooth').addEventListener('input', (e) => {
      state.brush.smoothing = parseInt(e.target.value, 10);
      $('valSmooth').textContent = state.brush.smoothing + '%';
    });
    $('rngTolerance').addEventListener('input', (e) => {
      state.fillTolerance = parseInt(e.target.value, 10);
      $('valTolerance').textContent = state.fillTolerance;
    });
    $('chkPressureSize').addEventListener('change', (e) => { state.brush.pressureSize = e.target.checked; });
    $('chkPressureOpacity').addEventListener('change', (e) => { state.brush.pressureOpacity = e.target.checked; });
    $('chkPenOnly').addEventListener('change', (e) => { state.brush.penOnly = e.target.checked; });

    // Layer controls
    $('selLayerBlend').addEventListener('change', (e) => {
      const active = getActiveLayer();
      if (!active) return;
      active.blendMode = e.target.value;
      scheduleComposite();
      markDirty();
    });
    $('rngLayerOpacity').addEventListener('input', (e) => {
      const active = getActiveLayer();
      if (!active) return;
      const v = parseInt(e.target.value, 10);
      active.opacity = v / 100;
      $('valLayerOpacity').textContent = v + '%';
      scheduleComposite();
      renderLayersUI();
      markDirty();
    });

    $('btnLayerAdd').addEventListener('click', () => addLayer());
    $('btnLayerDup').addEventListener('click', duplicateActiveLayer);
    $('btnLayerUp').addEventListener('click', () => moveActiveLayer(1));
    $('btnLayerDown').addEventListener('click', () => moveActiveLayer(-1));
    $('btnLayerMerge').addEventListener('click', mergeLayerDown);
    $('btnLayerExport').addEventListener('click', exportActiveLayerPng);
    $('btnLayerDelete').addEventListener('click', deleteActiveLayer);

    // Modals close buttons
    document.querySelectorAll('[data-close]').forEach((btn) => {
      btn.addEventListener('click', () => closeModal(btn.dataset.close));
    });

    // New Project modal
    document.querySelectorAll('.preset-chip').forEach((chip) => {
      chip.addEventListener('click', () => {
        $('newProjW').value = chip.dataset.w;
        $('newProjH').value = chip.dataset.h;
        $('newProjDpi').value = chip.dataset.dpi;
      });
    });
    $('btnCreateProjectConfirm').addEventListener('click', async () => {
      await saveCurrentProjectToDB(true);
      const name = $('newProjName').value.trim() || 'Новый рисунок';
      const w = clamp(parseInt($('newProjW').value, 10) || 1280, 64, 8192);
      const h = clamp(parseInt($('newProjH').value, 10) || 720, 64, 8192);
      const dpi = clamp(parseInt($('newProjDpi').value, 10) || 300, 72, 600);
      const bg = $('newProjBg').value;
      createFreshProject(name, w, h, dpi, bg);
      closeModal('modalNewProject');
    });

    $('btnNewProjFromMgr').addEventListener('click', () => {
      closeModal('modalProjects');
      openModal('modalNewProject');
    });

    // Resize modal
    $('btnResizeConfirm').addEventListener('click', () => {
      const w = clamp(parseInt($('resizeW').value, 10) || state.project.width, 64, 8192);
      const h = clamp(parseInt($('resizeH').value, 10) || state.project.height, 64, 8192);
      const dpi = clamp(parseInt($('resizeDpi').value, 10) || state.project.dpi, 72, 600);
      resizeCurrentCanvas(w, h, dpi, $('resizeMode').value);
      closeModal('modalResize');
    });

    // Export Image modal
    $('exportQuality').addEventListener('input', (e) => {
      $('exportQualityLabel').textContent = e.target.value + '%';
    });
    $('btnExportConfirm').addEventListener('click', async () => {
      compositeAll();
      const fmt = $('exportFormat').value;
      const quality = parseInt($('exportQuality').value, 10) / 100;
      const ext = fmt === 'image/jpeg' ? 'jpg' : fmt === 'image/webp' ? 'webp' : 'png';
      const name = ($('exportFilename').value.trim() || state.project.name) + '.' + ext;

      let exportCanvas = displayCanvas;
      if (fmt === 'image/jpeg') {
        exportCanvas = document.createElement('canvas');
        exportCanvas.width = state.project.width;
        exportCanvas.height = state.project.height;
        const ectx = exportCanvas.getContext('2d');
        ectx.fillStyle = '#ffffff';
        ectx.fillRect(0, 0, exportCanvas.width, exportCanvas.height);
        ectx.drawImage(displayCanvas, 0, 0);
      }
      const blob = await canvasToBlob(exportCanvas, fmt, quality);
      downloadBlob(blob, name);
      closeModal('modalExport');
      showToast(`Экспортировано: ${name}`);
    });

    // Custom Brush modal
    const openCustomBrush = () => openModal('modalCustomBrush');
    $('btnNewBrushModal').addEventListener('click', openCustomBrush);
    $('btnCreateBrushInline').addEventListener('click', openCustomBrush);
    $('btnSaveCustomBrush').addEventListener('click', async () => {
      const b = {
        id: uid(),
        name: $('cbName').value.trim() || 'Своя кисть',
        shape: $('cbShape').value,
        spacing: clamp(parseInt($('cbSpacing').value, 10) || 15, 5, 200),
        scatter: clamp(parseInt($('cbScatter').value, 10) || 0, 0, 200),
        angle: clamp(parseInt($('cbAngle').value, 10) || 0, 0, 360),
        hardness: clamp(parseInt($('cbHardness').value, 10) || 80, 0, 100)
      };
      state.customBrushes.push(b);
      await Storage.setSetting('customBrushes', state.customBrushes);
      selectBrushPreset(b.id);
      closeModal('modalCustomBrush');
      showToast(`Кисть «${b.name}» создана`);
    });

    // Shortcuts reset
    $('btnResetShortcuts').addEventListener('click', async () => {
      state.shortcuts = structuredClone(DEFAULT_SHORTCUTS);
      await Storage.setSetting('shortcuts', state.shortcuts);
      renderShortcutsModal();
      updateShortcutLabels();
      showToast('Горячие клавиши сброшены');
    });

    // File open (.chroma, .ora, images)
    $('hiddenFileInput').addEventListener('change', async (e) => {
      const file = e.target.files[0];
      e.target.value = '';
      if (file) await openExternalFile(file);
    });

    // Import image as layer
    $('hiddenLayerInput').addEventListener('change', async (e) => {
      const file = e.target.files[0];
      e.target.value = '';
      if (!file) return;
      try {
        const img = await loadImageFromBlob(file);
        addLayer(file.name.replace(/\.[^.]+$/, ''));
        getActiveLayer().ctx.drawImage(img, 0, 0);
        pushHistory('Импорт слоя');
        renderLayersUI();
        scheduleComposite();
        markDirty();
      } catch (err) {
        showToast('Ошибка импорта слоя', true);
      }
    });

    // Periodic safety autosave + unload protection
    setInterval(() => {
      if (state.isDirty) saveCurrentProjectToDB(true);
    }, 30000);

    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden' && state.isDirty) {
        saveCurrentProjectToDB(true);
      }
    });

    window.addEventListener('beforeunload', () => {
      if (state.isDirty) saveCurrentProjectToDB(true);
    });
  }

  async function openExternalFile(file) {
    try {
      const lower = file.name.toLowerCase();
      if (lower.endsWith('.chroma')) {
        const text = await file.text();
        const data = JSON.parse(text);
        await saveCurrentProjectToDB(true);
        await loadProjectFromObj(data);
        await saveCurrentProjectToDB(true);
        showToast('Проект .chroma открыт');
      } else if (lower.endsWith('.ora')) {
        await saveCurrentProjectToDB(true);
        await importOpenRaster(file);
      } else {
        const img = await loadImageFromBlob(file);
        await saveCurrentProjectToDB(true);
        createFreshProject(file.name.replace(/\.[^.]+$/, ''), img.width, img.height, 300, 'transparent');
        getActiveLayer().ctx.drawImage(img, 0, 0);
        pushHistory('Открыто изображение');
        renderLayersUI();
        scheduleComposite();
        await saveCurrentProjectToDB(true);
        showToast('Изображение открыто');
      }
    } catch (err) {
      showToast('Ошибка открытия файла: ' + err.message, true);
    }
  }

  let deferredInstallPrompt = null;
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredInstallPrompt = e;
    const btn = $('btnInstallPwa');
    if (btn) btn.style.display = 'inline-flex';
  });

  window.addEventListener('appinstalled', () => {
    deferredInstallPrompt = null;
    const btn = $('btnInstallPwa');
    if (btn) btn.style.display = 'none';
    showToast('ChromaStudio установлено как приложение');
  });

  async function bootstrap() {
    // Register PWA Service Worker if running over http(s)
    if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    }

    const installBtn = $('btnInstallPwa');
    if (installBtn) {
      installBtn.addEventListener('click', async () => {
        if (!deferredInstallPrompt) return;
        deferredInstallPrompt.prompt();
        const { outcome } = await deferredInstallPrompt.userChoice;
        if (outcome === 'accepted') {
          installBtn.style.display = 'none';
        }
        deferredInstallPrompt = null;
      });
    }

    await Storage.init();

    const savedShortcuts = await Storage.getSetting('shortcuts');
    if (savedShortcuts) state.shortcuts = { ...DEFAULT_SHORTCUTS, ...savedShortcuts };

    const savedBrushes = await Storage.getSetting('customBrushes');
    if (Array.isArray(savedBrushes) && savedBrushes.length) state.customBrushes = savedBrushes;

    initColorPicker();
    renderBrushPresets();
    wireUI();
    updateShortcutLabels();

    // Auto-recover last project
    const lastId = await Storage.getSetting('lastProjectId');
    let recovered = false;
    if (lastId) {
      const proj = await Storage.getProject(lastId);
      if (proj) {
        await loadProjectFromObj(proj);
        recovered = true;
        showToast(`Проект «${proj.name}» восстановлен`);
      }
    }
    if (!recovered) {
      createFreshProject('Без названия', 1280, 720, 300, 'transparent');
    }

    if ('launchQueue' in window) {
      window.launchQueue.setConsumer(async (launchParams) => {
        if (!launchParams.files || !launchParams.files.length) return;
        const handle = launchParams.files[0];
        const file = await handle.getFile();
        if (file) await openExternalFile(file);
      });
    }

    window.addEventListener('resize', () => applyViewportTransform());
  }

  window.addEventListener('DOMContentLoaded', bootstrap);
})();
