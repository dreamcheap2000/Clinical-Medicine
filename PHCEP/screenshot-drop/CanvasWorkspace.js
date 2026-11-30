'use strict';

function phcepCanvasCSSFont(font) {
  return /^(sans-serif|serif|monospace)$/.test(font) ? font : '"' + font + '", sans-serif';
}

function phcepCanvasRunFont(r, base) {
  return (r.i ? 'italic ' : '') + (r.b ? '700 ' : '400 ') + (r.size || base || 16) + 'px ' + phcepCanvasCSSFont(r.font || 'sans-serif');
}

function phcepCanvasBounds(value) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  value.nodes.forEach(n => {
    const m = n.kind === 'shape' ? n.lineWidth * 3 + 12 : 0;
    minX = Math.min(minX, n.x - m); minY = Math.min(minY, n.y - m);
    maxX = Math.max(maxX, n.x + n.w + m); maxY = Math.max(maxY, n.y + n.h + m);
  });
  value.strokes.forEach(s => s.points.forEach(p => {
    minX = Math.min(minX, p[0] - s.width / 2); minY = Math.min(minY, p[1] - s.width / 2);
    maxX = Math.max(maxX, p[0] + s.width / 2); maxY = Math.max(maxY, p[1] + s.width / 2);
  }));
  return Number.isFinite(minX) ? { minX, minY, maxX, maxY } : null;
}

function phcepCanvasDrawShape(c, s) {
  c.save(); c.lineWidth = s.lineWidth; c.strokeStyle = s.stroke; c.fillStyle = s.stroke; c.lineCap = 'round'; c.lineJoin = 'round';
  if (s.shape === 'line' || s.shape === 'arrow') {
    let a = [s.x, s.flip ? s.y + s.h : s.y], b = [s.x + s.w, s.flip ? s.y : s.y + s.h];
    if (s.reverse) { const t = a; a = b; b = t; }
    const angle = Math.atan2(b[1] - a[1], b[0] - a[0]), size = Math.max(12, s.lineWidth * 4);
    const end = s.shape === 'arrow' ? [b[0] - Math.cos(angle) * size * 0.7, b[1] - Math.sin(angle) * size * 0.7] : b;
    c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(end[0], end[1]); c.stroke();
    if (s.shape === 'arrow') {
      c.beginPath(); c.moveTo(b[0], b[1]);
      c.lineTo(b[0] - size * Math.cos(angle - 0.45), b[1] - size * Math.sin(angle - 0.45));
      c.lineTo(b[0] - size * Math.cos(angle + 0.45), b[1] - size * Math.sin(angle + 0.45));
      c.closePath(); c.fill();
    }
  } else {
    const half = s.lineWidth / 2, x = s.x + half, y = s.y + half;
    const w = Math.max(1, s.w - s.lineWidth), h = Math.max(1, s.h - s.lineWidth);
    c.beginPath();
    if (s.shape === 'ellipse') c.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, Math.PI * 2);
    else if (s.shape === 'round') {
      const r = Math.min(24, w / 4, h / 4);
      c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r);
      c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
    } else c.rect(x, y, w, h);
    if (s.fill) { c.fillStyle = s.fill; c.fill(); }
    c.stroke();
  }
  c.restore();
}

function phcepCanvasWrap(c, text, width) {
  const lines = [];
  text.split('\n').forEach(line => {
    let part = '';
    for (const char of line) {
      if (part && c.measureText(part + char).width > width) { lines.push(part); part = ''; }
      part += char;
    }
    lines.push(part);
  });
  return lines;
}

function phcepCanvasDrawRich(c, n) {
  c.save(); c.beginPath(); c.rect(n.x, n.y, n.w, n.h); c.clip();
  if (n.fill) { c.fillStyle = n.fill; c.fillRect(n.x, n.y, n.w, n.h); }
  let y = n.y + 8, number = 0;
  for (const b of n.blocks) {
    number = b.list === 'number' ? number + 1 : 0;
    const indent = b.list ? 26 : 0, left = n.x + 8 + indent, width = Math.max(10, n.w - 16 - indent);
    const lines = [];
    let line = { items: [], width: 0, size: 16 };
    for (const r of b.runs) {
      c.font = phcepCanvasRunFont(r);
      for (const char of r.text) {
        if (char === '\n') { lines.push(line); line = { items: [], width: 0, size: 16 }; continue; }
        const w = c.measureText(char).width;
        if (line.items.length && line.width + w > width) { lines.push(line); line = { items: [], width: 0, size: 16 }; }
        const last = line.items[line.items.length - 1];
        if (last && last.r === r) { last.text += char; last.w += w; } else line.items.push({ r, text: char, w });
        line.width += w; line.size = Math.max(line.size, r.size || 16);
      }
    }
    lines.push(line);
    for (let i = 0; i < lines.length && y < n.y + n.h; i++) {
      const current = lines[i], lh = current.size * 1.35;
      if (i === 0 && b.list) {
        c.font = '400 16px sans-serif'; c.fillStyle = '#202124'; c.strokeStyle = '#202124'; c.lineWidth = 1.5; c.textBaseline = 'middle';
        if (b.list === 'check') {
          c.strokeRect(n.x + 9, y + lh / 2 - 7, 14, 14);
          if (b.checked) { c.beginPath(); c.moveTo(n.x + 12, y + lh / 2); c.lineTo(n.x + 15, y + lh / 2 + 4); c.lineTo(n.x + 21, y + lh / 2 - 5); c.stroke(); }
        } else c.fillText(b.list === 'number' ? number + '.' : '•', n.x + 8, y + lh / 2);
      }
      let x = left + (b.align === 'center' ? (width - current.width) / 2 : b.align === 'right' ? width - current.width : 0);
      for (const item of current.items) {
        const r = item.r, size = r.size || 16;
        if (r.bg) { c.fillStyle = r.bg; c.fillRect(x, y, item.w, lh); }
        c.font = phcepCanvasRunFont(r); c.textBaseline = 'middle'; c.fillStyle = r.color || (r.link ? '#1a0dab' : '#202124');
        c.fillText(item.text, x, y + lh / 2);
        c.strokeStyle = c.fillStyle; c.lineWidth = Math.max(1, size / 14);
        if (r.u || r.link) { c.beginPath(); c.moveTo(x, y + lh / 2 + size * 0.45); c.lineTo(x + item.w, y + lh / 2 + size * 0.45); c.stroke(); }
        if (r.s) { c.beginPath(); c.moveTo(x, y + lh / 2); c.lineTo(x + item.w, y + lh / 2); c.stroke(); }
        x += item.w;
      }
      y += lh;
    }
  }
  c.restore();
}

function phcepCanvasDrawTable(c, n) {
  const cols = n.rows[0].length, cw = n.w / cols, fs = n.fontSize, lh = fs * 1.35, pad = 6;
  c.save(); c.beginPath(); c.rect(n.x - 1, n.y - 1, n.w + 2, n.h + 2); c.clip();
  c.fillStyle = '#ffffff'; c.fillRect(n.x, n.y, n.w, n.h); c.textBaseline = 'top';
  let y = n.y;
  n.rows.forEach((row, r) => {
    const head = r === 0 && n.header;
    c.font = (head ? '700 ' : '400 ') + fs + 'px sans-serif';
    const cells = row.map(cell => phcepCanvasWrap(c, cell, cw - pad * 2));
    const rh = Math.max(...cells.map(lines => lines.length)) * lh + pad * 2;
    if (head) { c.fillStyle = '#f1f3f4'; c.fillRect(n.x, y, n.w, rh); }
    cells.forEach((lines, i) => {
      c.strokeStyle = '#9aa0a6'; c.lineWidth = 1; c.strokeRect(n.x + i * cw, y, cw, rh); c.fillStyle = '#202124';
      lines.forEach((text, k) => c.fillText(text, n.x + i * cw + pad, y + pad + k * lh + (lh - fs) / 2));
    });
    y += rh;
  });
  c.restore();
}

function phcepCanvasDrawText(c, n) {
  c.save(); c.beginPath(); c.rect(n.x, n.y, n.w, n.h); c.clip();
  c.fillStyle = '#ffffff'; c.fillRect(n.x, n.y, n.w, n.h); c.strokeStyle = '#dadce0'; c.lineWidth = 1; c.strokeRect(n.x, n.y, n.w, n.h);
  c.fillStyle = '#202124'; c.font = '18px sans-serif'; c.textBaseline = 'top';
  phcepCanvasWrap(c, n.text, n.w - 16).forEach((line, i) => c.fillText(line, n.x + 8, n.y + 8 + i * 25));
  c.restore();
}

function phcepCanvasPaintStrokes(c, strokes) {
  strokes.forEach(s => {
    c.beginPath(); c.strokeStyle = s.color; c.fillStyle = s.color; c.lineWidth = s.width; c.lineCap = 'round'; c.lineJoin = 'round';
    if (s.points.length === 1) { c.arc(s.points[0][0], s.points[0][1], s.width / 2, 0, Math.PI * 2); c.fill(); }
    else { s.points.forEach((p, i) => i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1])); c.stroke(); }
  });
}

async function phcepCanvasRender(value, frame, transparent) {
  const scale = Math.min(1, Math.sqrt(24e6 / (frame.width * frame.height)));
  const output = document.createElement('canvas');
  output.width = Math.max(1, Math.round(frame.width * scale)); output.height = Math.max(1, Math.round(frame.height * scale));
  const c = output.getContext('2d');
  c.scale(scale, scale); c.translate(-frame.left, -frame.top);
  if (!transparent) { c.fillStyle = '#ffffff'; c.fillRect(frame.left, frame.top, frame.width, frame.height); }
  for (const n of value.nodes) {
    if (n.kind === 'image') {
      const image = new Image();
      await new Promise((resolve, reject) => {
        image.onload = resolve; image.onerror = () => reject(new Error('畫布圖片無法解碼。'));
        image.src = 'data:' + n.mimeType + ';base64,' + n.base64;
      });
      const iw = image.naturalWidth || image.width, ih = image.naturalHeight || image.height, crop = n.crop || { x: 0, y: 0, w: 1, h: 1 };
      const cw = crop.w * iw, ch = crop.h * ih, s = Math.min(n.w / cw, n.h / ch);
      c.drawImage(image, crop.x * iw, crop.y * ih, cw, ch, n.x + (n.w - cw * s) / 2, n.y + (n.h - ch * s) / 2, cw * s, ch * s);
    } else if (n.kind === 'text') phcepCanvasDrawText(c, n);
    else if (n.kind === 'rich') phcepCanvasDrawRich(c, n);
    else if (n.kind === 'shape') phcepCanvasDrawShape(c, n);
    else if (n.kind === 'table') phcepCanvasDrawTable(c, n);
  }
  phcepCanvasPaintStrokes(c, value.strokes);
  return output.toDataURL('image/png').split(',')[1];
}

function phcepCanvasColorHex(value) {
  if (typeof value !== 'string') return '';
  const text = value.trim().toLowerCase();
  if (/^#[0-9a-f]{6}$/.test(text)) return text;
  if (/^#[0-9a-f]{3}$/.test(text)) return '#' + text.slice(1).split('').map(x => x + x).join('');
  const rgb = /^rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)$/.exec(text);
  if (!rgb || (rgb[4] !== undefined && Number(rgb[4]) === 0)) return '';
  return '#' + rgb.slice(1, 4).map(x => Math.min(255, Number(x)).toString(16).padStart(2, '0')).join('');
}

function phcepCanvasFontSize(value) {
  const keywords = { 'x-small': 10, small: 13, medium: 16, large: 18, 'x-large': 24, 'xx-large': 32, 'xxx-large': 48, '-webkit-xxx-large': 48 };
  if (keywords[value]) return keywords[value];
  const match = /^([\d.]+)(px|pt)$/.exec(value || '');
  if (!match) return 0;
  const px = Number(match[1]) * (match[2] === 'pt' ? 4 / 3 : 1);
  return Math.max(8, Math.min(96, Math.round(px)));
}

// Converts browser-edited rich text into the safe canvas run model; unknown tags and attributes are dropped.
function phcepCanvasSerializeRich(root) {
  const blocks = [];
  const blockTags = /^(DIV|P|LI|H[1-6]|BLOCKQUOTE|UL|OL|PRE|TR|TABLE)$/;
  const fontSizes = { 1: 10, 2: 13, 3: 16, 4: 18, 5: 24, 6: 32, 7: 48 };
  let current = null;
  function open(info) { current = { align: info.align, list: info.list, runs: [] }; if (info.list === 'check') current.checked = info.checked; blocks.push(current); }
  function inherit(run, node) {
    const r = Object.assign({}, run), tag = node.tagName, st = node.style || {};
    if (tag === 'B' || tag === 'STRONG') r.b = true;
    if (tag === 'I' || tag === 'EM') r.i = true;
    if (tag === 'U') r.u = true;
    if (tag === 'S' || tag === 'STRIKE' || tag === 'DEL') r.s = true;
    if (tag === 'A') { const href = node.getAttribute('href'); try { if (phcepCanvasLink(href)) r.link = href; } catch (error) { /* unsafe link removed */ } }
    if (tag === 'FONT') {
      const color = phcepCanvasColorHex(node.getAttribute('color')), face = phcepCanvasFont(node.getAttribute('face')), size = fontSizes[node.getAttribute('size')];
      if (color) r.color = color;
      if (face) r.font = face;
      if (size) r.size = size;
    }
    if (st.fontWeight) r.b = st.fontWeight === 'bold' || st.fontWeight === 'bolder' || Number(st.fontWeight) >= 600;
    if (st.fontStyle) r.i = st.fontStyle === 'italic' || st.fontStyle === 'oblique';
    const decoration = st.textDecorationLine || st.textDecoration || '';
    if (decoration) { r.u = /underline/.test(decoration) || (r.u && decoration !== 'none'); r.s = /line-through/.test(decoration) || (r.s && decoration !== 'none'); }
    if (st.fontFamily) { const font = phcepCanvasFont(st.fontFamily); if (font) r.font = font; }
    if (st.fontSize) { const size = phcepCanvasFontSize(st.fontSize); if (size) r.size = size; }
    if (st.color) { const color = phcepCanvasColorHex(st.color); if (color) r.color = color; }
    if (st.backgroundColor) { const bg = phcepCanvasColorHex(st.backgroundColor); if (bg) r.bg = bg; else delete r.bg; }
    return r;
  }
  function walk(node, run, info) {
    if (node.nodeType === 3) {
      const text = node.nodeValue.replace(/\u200b/g, '');
      if (!text) return;
      if (!current) open(info);
      const clean = { text };
      ['b', 'i', 'u', 's'].forEach(key => { if (run[key]) clean[key] = true; });
      ['font', 'size', 'color', 'bg', 'link'].forEach(key => { if (run[key]) clean[key] = run[key]; });
      const last = current.runs[current.runs.length - 1];
      const same = last && ['b', 'i', 'u', 's', 'font', 'size', 'color', 'bg', 'link'].every(key => last[key] === clean[key]);
      if (same) last.text += text; else current.runs.push(clean);
      return;
    }
    if (node.nodeType !== 1 || /^(SCRIPT|STYLE|IMG|SVG|CANVAS|VIDEO|AUDIO|IFRAME|OBJECT|INPUT|BUTTON|SELECT|TEXTAREA)$/i.test(node.tagName)) return;
    if (node.tagName === 'BR') { if (!current) open(info); current = null; return; }
    const block = blockTags.test(node.tagName);
    let next = info;
    if (block) {
      current = null;
      const data = node.dataset || {};
      const list = ['', 'bullet', 'number', 'check'].indexOf(data.list) !== -1 ? data.list :
        node.tagName === 'LI' ? (node.parentNode && node.parentNode.tagName === 'OL' ? 'number' : 'bullet') : info.list;
      const align = node.style && ['left', 'center', 'right', 'justify'].indexOf(node.style.textAlign) !== -1 ? node.style.textAlign : info.align;
      next = { align, list, checked: data.checked === 'true' };
    }
    const nextRun = inherit(run, node);
    Array.from(node.childNodes).forEach(child => walk(child, nextRun, next));
    if (block) current = null;
  }
  Array.from(root.childNodes).forEach(child => walk(child, {}, { align: 'left', list: '', checked: false }));
  if (!blocks.length) blocks.push({ align: 'left', list: '', runs: [] });
  let chars = 0, runs = 0;
  return blocks.slice(0, PHCEP_CANVAS_LIMITS.blocks).map(block => Object.assign({}, block, { runs: block.runs.filter(run => {
    chars += run.text.length; runs++;
    return chars <= PHCEP_CANVAS_LIMITS.richChars && runs <= PHCEP_CANVAS_LIMITS.runs;
  }) }));
}

function createScreenshotWorkspace(api) {
  const $ = api.element, L = PHCEP_CANVAS_LIMITS, PAD = 160, EDGE = 40, MARGIN = 24;
  const viewport = $('canvasViewport'), sizer = $('canvasSizer'), board = $('canvasBoard'), ink = $('canvasInk');
  const ctx = ink.getContext('2d');
  const pointers = new Map();
  let W = 1200, H = 700, zoom = 1, nodes = [], strokes = [], undo = [], redo = [], selected = new Set();
  let editing = null, cropping = null, gesture = null, pending = null, savedRange = null, lastCell = null;
  let dirty = false, loading = false, nextPosition = null;
  $('canvasPanel').hidden = false;
  $('materialsDetails').open = true;

  function notice(text) { $('canvasStatus').textContent = text; }
  function uid() { return crypto.randomUUID().replace(/[^A-Za-z0-9_-]/g, ''); }
  function clone(value) { return JSON.parse(JSON.stringify(value)); }
  function view() { return { w: viewport.clientWidth || 1200, h: viewport.clientHeight || 700, x: viewport.scrollLeft || 0, y: viewport.scrollTop || 0 }; }
  function material(n) { return n.kind === 'image' || n.kind === 'text'; }
  function minSize(n) { return n.kind === 'shape' && (n.shape === 'line' || n.shape === 'arrow') ? 1 : 20; }

  function nodeData(n, withImage) {
    const d = { id: n.id, kind: n.kind, x: n.x, y: n.y, w: n.w, h: n.h };
    if (n.kind === 'image') {
      d.name = n.item.input.value;
      if (withImage) { d.mimeType = n.item.mimeType; d.base64 = n.item.base64; }
      if (n.crop) d.crop = Object.assign({}, n.crop);
    } else if (n.kind === 'text') {
      Object.assign(d, { name: n.item.input.value, text: n.item.textInput.value, textFormat: n.item.formatSelect ? n.item.formatSelect.value : 'doc' });
    } else if (n.kind === 'rich') {
      Object.assign(d, { fill: n.fill || '', blocks: clone(n.blocks) });
    } else if (n.kind === 'shape') {
      Object.assign(d, { shape: n.shape, stroke: n.stroke, fill: n.fill || '', lineWidth: n.lineWidth, flip: !!n.flip, reverse: !!n.reverse });
    } else if (n.kind === 'table') {
      Object.assign(d, { rows: clone(n.rows), fontSize: n.fontSize, header: !!n.header });
    }
    return d;
  }
  function syncEditing() {
    if (editing && editing.kind === 'rich') editing.blocks = phcepCanvasSerializeRich(editing.editor);
  }
  function snapshot() {
    syncEditing();
    return JSON.stringify({ W, H, nodes: nodes.map(n => nodeData(n, false)), strokes });
  }
  // Lazily records one undo step for a continuous edit (drag, typing) and clears it when that edit settles.
  function touch() {
    if (!pending) {
      pending = snapshot(); undo.push(pending);
      if (undo.length > 30) undo.shift();
      redo = [];
    }
    dirty = true; controls();
  }
  function settle() { pending = null; }
  function change() { settle(); touch(); }

  function layout(n) {
    const s = n.el.style;
    s.left = n.x + 'px'; s.top = n.y + 'px'; s.width = n.w + 'px'; s.height = n.h + 'px';
    s.zIndex = String(nodes.indexOf(n) + 1);
    if (n.kind === 'image') layoutImage(n);
    if (n.kind === 'shape') drawNodeShape(n);
  }
  function layoutAll() { nodes.forEach(layout); }
  function layoutImage(n) {
    const c = n.crop || { x: 0, y: 0, w: 1, h: 1 }, iw = n.w / c.w, ih = n.h / c.h;
    Object.assign(n.img.style, { width: iw + 'px', height: ih + 'px', left: -c.x * iw + 'px', top: -c.y * ih + 'px' });
  }
  function drawNodeShape(n) {
    const m = n.lineWidth * 3 + 12, cv = n.shapeCanvas;
    cv.width = Math.max(1, Math.ceil(n.w + m * 2)); cv.height = Math.max(1, Math.ceil(n.h + m * 2));
    Object.assign(cv.style, { left: -m + 'px', top: -m + 'px', width: cv.width + 'px', height: cv.height + 'px' });
    const c = cv.getContext('2d');
    c.clearRect(0, 0, cv.width, cv.height);
    phcepCanvasDrawShape(c, Object.assign({}, n, { x: m, y: m }));
  }

  function renderRich(n) {
    const editor = n.editor;
    editor.replaceChildren();
    n.blocks.forEach(b => {
      const div = document.createElement('div');
      div.dataset.list = b.list || '';
      if (b.list === 'check') div.dataset.checked = String(!!b.checked);
      div.style.textAlign = b.align || 'left';
      b.runs.forEach(r => {
        const span = document.createElement(r.link ? 'a' : 'span');
        if (r.link) { span.href = r.link; span.rel = 'noopener noreferrer'; span.target = '_blank'; }
        const st = span.style;
        if (r.b) st.fontWeight = '700';
        if (r.i) st.fontStyle = 'italic';
        const decoration = [r.u ? 'underline' : '', r.s ? 'line-through' : ''].filter(Boolean).join(' ');
        if (decoration) st.textDecoration = decoration;
        if (r.font) st.fontFamily = phcepCanvasCSSFont(r.font);
        if (r.size) st.fontSize = r.size + 'px';
        if (r.color) st.color = r.color;
        if (r.bg) st.backgroundColor = r.bg;
        span.textContent = r.text;
        div.append(span);
      });
      if (!b.runs.length) div.append(document.createElement('br'));
      editor.append(div);
    });
    n.el.style.background = n.fill || 'transparent';
  }
  function renderTable(n) {
    const table = document.createElement('table');
    table.className = 'editable';
    table.style.fontSize = n.fontSize + 'px';
    n.rows.forEach((row, r) => {
      const tr = document.createElement('tr');
      row.forEach((cell, c) => {
        const td = document.createElement(r === 0 && n.header ? 'th' : 'td');
        td.textContent = cell; td.dataset.r = String(r); td.dataset.c = String(c);
        if (editing === n) td.contentEditable = 'plaintext-only';
        tr.append(td);
      });
      table.append(tr);
    });
    if (n.table) n.table.replaceWith(table); else n.el.append(table);
    n.table = table;
  }
  function fitHeight(n) {
    const content = n.kind === 'rich' ? n.editor : n.kind === 'table' ? n.table : null;
    const need = content && content.scrollHeight;
    if (need && need > n.h) { n.h = Math.min(L.maxSide - n.y, Math.ceil(need)); layout(n); grow(); }
  }

  function build(n) {
    const el = document.createElement('div');
    el.className = 'canvas-node'; el.dataset.kind = n.kind; n.el = el;
    if (n.kind === 'image') {
      const viewBox = document.createElement('div'); viewBox.className = 'crop-view';
      const img = document.createElement('img');
      img.src = 'data:' + n.item.mimeType + ';base64,' + n.item.base64; img.alt = n.item.input.value; img.draggable = false;
      viewBox.append(img); el.append(viewBox); n.img = img; el.title = n.item.input.value;
    } else if (n.kind === 'text') {
      const editor = document.createElement('textarea');
      editor.className = 'editable'; editor.value = n.item.textInput.value; editor.maxLength = 12000;
      editor.setAttribute('aria-label', '畫布文字：' + n.item.input.value);
      editor.addEventListener('input', () => {
        if (api.blocked()) return;
        touch(); n.item.textInput.value = editor.value; n.item.textInput.dispatchEvent(new Event('input'));
      });
      n.item.textInput.addEventListener('input', () => { if (editor.value !== n.item.textInput.value) editor.value = n.item.textInput.value; dirty = true; });
      el.append(editor); n.editor = editor;
    } else if (n.kind === 'rich') {
      const editor = document.createElement('div');
      editor.className = 'rich-editor editable'; editor.contentEditable = 'false'; editor.spellcheck = false;
      editor.setAttribute('aria-label', '文字方塊；按兩下編輯');
      editor.addEventListener('input', () => { touch(); n.blocks = phcepCanvasSerializeRich(editor); fitHeight(n); });
      editor.addEventListener('paste', event => {
        event.preventDefault(); event.stopPropagation();
        const text = (event.clipboardData && event.clipboardData.getData('text/plain') || '').slice(0, L.richChars);
        if (text) document.execCommand('insertText', false, text);
      });
      el.append(editor); n.editor = editor; renderRich(n);
    } else if (n.kind === 'shape') {
      const cv = document.createElement('canvas'); cv.className = 'shape-canvas';
      el.append(cv); n.shapeCanvas = cv;
    } else if (n.kind === 'table') {
      el.addEventListener('input', event => {
        const td = event.target.closest && event.target.closest('td,th');
        if (!td) return;
        touch();
        n.rows[Number(td.dataset.r)][Number(td.dataset.c)] = td.textContent.slice(0, L.cellChars);
        fitHeight(n);
      });
      el.addEventListener('focusin', event => {
        const td = event.target.closest && event.target.closest('td,th');
        if (td) { lastCell = { n, r: Number(td.dataset.r), c: Number(td.dataset.c) }; controls(); }
      });
      renderTable(n);
    }
    ['nw', 'ne', 'sw', 'se'].forEach(corner => {
      const handle = document.createElement('span');
      handle.className = 'canvas-resize'; handle.dataset.corner = corner;
      el.append(handle);
    });
    board.insertBefore(el, ink);
    return n;
  }
  function create(data, item) {
    const n = { id: data.id || uid(), kind: data.kind, x: data.x, y: data.y, w: data.w, h: data.h, item };
    if (data.kind === 'image' && data.crop) n.crop = Object.assign({}, data.crop);
    if (data.kind === 'rich') Object.assign(n, { fill: data.fill || '', blocks: clone(data.blocks) });
    if (data.kind === 'shape') Object.assign(n, { shape: data.shape, stroke: data.stroke, fill: data.fill || '', lineWidth: data.lineWidth, flip: !!data.flip, reverse: !!data.reverse });
    if (data.kind === 'table') Object.assign(n, { rows: clone(data.rows), fontSize: data.fontSize, header: !!data.header });
    return build(n);
  }
  function placeNew(w, h) {
    const v = view();
    // A remembered click position only counts while it is still on screen (it may predate a zoom or scroll).
    if (nextPosition && (nextPosition[0] * zoom < v.x || nextPosition[0] * zoom > v.x + v.w || nextPosition[1] * zoom < v.y || nextPosition[1] * zoom > v.y + v.h)) nextPosition = null;
    const p = nextPosition || [(v.x + v.w / 2) / zoom - w / 2, (v.y + v.h / 3) / zoom - h / 2];
    nextPosition = nextPosition ? [nextPosition[0] + 24, nextPosition[1] + 24] : null;
    return { x: Math.max(0, Math.round(p[0])), y: Math.max(0, Math.round(p[1])), w, h };
  }

  function bounds() { return phcepCanvasBounds({ nodes, strokes }); }
  function shift(dx, dy) {
    if (!dx && !dy) return;
    nodes.forEach(n => { n.x += dx; n.y += dy; });
    strokes.forEach(s => s.points.forEach(p => { p[0] += dx; p[1] += dy; }));
    if (gesture) {
      if (gesture.p) gesture.p = [gesture.p[0] + dx, gesture.p[1] + dy];
      (gesture.starts || []).forEach(s => { s.x += dx; s.y += dy; });
      if (gesture.start) { gesture.start.x += dx; gesture.start.y += dy; }
    }
    if (nextPosition) nextPosition = [nextPosition[0] + dx, nextPosition[1] + dy];
  }
  function sizeBoard() {
    W = Math.max(L.minSide, Math.min(L.maxSide, Math.ceil(W))); H = Math.max(L.minSide, Math.min(L.maxSide, Math.ceil(H)));
    board.style.width = W + 'px'; board.style.height = H + 'px';
    board.style.transform = 'scale(' + zoom + ')';
    sizer.style.width = W * zoom + 'px'; sizer.style.height = H * zoom + 'px';
    if (ink.width !== W || ink.height !== H) { ink.width = W; ink.height = H; }
    layoutAll(); paint();
    $('canvasZoomLabel').textContent = Math.round(zoom * 100) + '%';
  }
  // Keeps every object on the board: prepends space on the left/top (scrolling to compensate) and appends on the right/bottom.
  function grow() {
    const b = bounds();
    if (!b) return;
    const dx = b.minX < EDGE ? Math.min(Math.ceil(PAD - b.minX), L.maxSide - W) : 0;
    const dy = b.minY < EDGE ? Math.min(Math.ceil(PAD - b.minY), L.maxSide - H) : 0;
    if (dx > 0 || dy > 0) {
      shift(Math.max(0, dx), Math.max(0, dy));
      W += Math.max(0, dx); H += Math.max(0, dy);
      sizeBoard();
      viewport.scrollLeft = (viewport.scrollLeft || 0) + Math.max(0, dx) * zoom;
      viewport.scrollTop = (viewport.scrollTop || 0) + Math.max(0, dy) * zoom;
    }
    const b2 = bounds();
    if (b2.maxX > W - EDGE || b2.maxY > H - EDGE) {
      W = Math.max(W, b2.maxX + PAD); H = Math.max(H, b2.maxY + PAD); sizeBoard();
    }
    limit();
  }
  function limit() {
    nodes.forEach(n => {
      n.w = Math.max(minSize(n), Math.min(W, n.w)); n.h = Math.max(minSize(n), Math.min(H, n.h));
      n.x = Math.max(0, Math.min(W - n.w, n.x)); n.y = Math.max(0, Math.min(H - n.h, n.y));
    });
    strokes.forEach(s => s.points.forEach(p => { p[0] = Math.max(0, Math.min(W, p[0])); p[1] = Math.max(0, Math.min(H, p[1])); }));
    layoutAll();
  }
  // Shrinks or enlarges the board around its content; the visible area is never smaller than the viewport.
  function fit() {
    const v = view(), b = bounds();
    if (b) {
      const dx = Math.round(PAD - b.minX), dy = Math.round(PAD - b.minY);
      shift(dx, dy);
      viewport.scrollLeft = Math.max(0, v.x + dx * zoom); viewport.scrollTop = Math.max(0, v.y + dy * zoom);
      W = Math.max(b.maxX + dx + PAD, v.w / zoom); H = Math.max(b.maxY + dy + PAD, v.h / zoom);
    } else { W = v.w / zoom; H = v.h / zoom; }
    sizeBoard(); limit();
  }
  function setZoom(value, anchor) {
    const next = Math.max(0.2, Math.min(3, Math.round(value * 100) / 100));
    if (next === zoom) return;
    const rect = viewport.getBoundingClientRect ? viewport.getBoundingClientRect() : { left: 0, top: 0 };
    const v = view(), ax = anchor ? anchor[0] - rect.left : v.w / 2, ay = anchor ? anchor[1] - rect.top : v.h / 2;
    const bx = (v.x + ax) / zoom, by = (v.y + ay) / zoom;
    zoom = next; fit();
    viewport.scrollLeft = Math.max(0, bx * zoom - ax); viewport.scrollTop = Math.max(0, by * zoom - ay);
  }
  function zoomToFit() {
    const v = view(), b = bounds();
    if (!b) { setZoom(1); return; }
    setZoom(Math.min(v.w / (b.maxX - b.minX + PAD * 2), v.h / (b.maxY - b.minY + PAD * 2), 1));
    viewport.scrollLeft = 0; viewport.scrollTop = 0;
  }

  function paint() {
    ctx.clearRect(0, 0, ink.width, ink.height);
    phcepCanvasPaintStrokes(ctx, strokes);
  }
  function point(event) {
    const rect = board.getBoundingClientRect();
    return [(event.clientX - rect.left) / zoom, (event.clientY - rect.top) / zoom];
  }
  function selectOnly(list) {
    selected = new Set(list ? [].concat(list) : []);
    nodes.forEach(n => n.el.classList.toggle('selected', selected.has(n)));
    controls();
  }
  function toggleSelect(n) {
    if (selected.has(n)) selected.delete(n); else selected.add(n);
    selectOnly([...selected]);
  }
  function findNode(target) {
    const el = target && target.closest ? target.closest('.canvas-node') : null;
    return el ? nodes.find(n => n.el === el) || null : null;
  }

  function startEditing(n) {
    if (api.blocked() || editing === n) return;
    stopEditing(); selectOnly(n); settle();
    if (n.kind === 'image') { $('materialsDetails').open = true; n.item.input.focus(); n.item.input.select(); return; }
    editing = n; n.el.classList.add('editing');
    if (n.kind === 'rich') { n.editor.contentEditable = 'true'; n.editor.focus(); }
    else if (n.kind === 'text') n.editor.focus();
    else if (n.kind === 'table') { renderTable(n); const cell = n.table.querySelector('td,th'); if (cell) cell.focus(); }
    controls();
  }
  function stopEditing() {
    const n = editing;
    if (!n) return;
    editing = null; savedRange = null; n.el.classList.remove('editing');
    if (n.kind === 'rich') { n.blocks = phcepCanvasSerializeRich(n.editor); n.editor.contentEditable = 'false'; renderRich(n); }
    if (n.kind === 'table') renderTable(n);
    if (n.kind === 'text') n.editor.blur();
    settle(); fit(); controls();
  }

  function nearSegment(p, a, b, radius) {
    const dx = b[0] - a[0], dy = b[1] - a[1];
    const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)));
    return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy) <= radius;
  }
  function erase(p) {
    const before = strokes.length;
    const kept = strokes.filter(s => !s.points.some((a, i) => nearSegment(p, a, s.points[Math.min(i + 1, s.points.length - 1)], s.width / 2 + 12)));
    if (kept.length !== before) { touch(); strokes = kept; paint(); }
  }
  function pointCount() { return strokes.reduce((sum, s) => sum + s.points.length, 0); }
  function toggleCheck(n, event) {
    const block = event.target.closest && event.target.closest('[data-list="check"]');
    if (!block || point(event)[0] - n.x > 34) return false;
    syncEditing();
    const index = Array.prototype.indexOf.call(n.editor.children, block);
    if (index < 0 || !n.blocks[index]) return false;
    change(); n.blocks[index].checked = !n.blocks[index].checked; renderRich(n); settle();
    return true;
  }

  function startPinch() {
    const [a, b] = [...pointers.values()];
    const d0 = Math.hypot(a[0] - b[0], a[1] - b[1]) || 1, mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    if (gesture && (gesture.type === 'ink' || gesture.type === 'erase')) { strokes = gesture.before; paint(); }
    const n = gesture && (gesture.type === 'move' || gesture.type === 'resize') && selected.size === 1 ? [...selected][0] : null;
    if (n && gesture.type === 'move') n.x = gesture.starts[0].x, n.y = gesture.starts[0].y;
    gesture = n ? { type: 'pinch', n, d0, w0: n.w, h0: n.h, cx: n.x + n.w / 2, cy: n.y + n.h / 2 } : { type: 'pinch', d0, zoom0: zoom, mid };
  }
  function pinchMove() {
    const [a, b] = [...pointers.values()];
    const scale = Math.hypot(a[0] - b[0], a[1] - b[1]) / gesture.d0;
    if (!gesture.n) { setZoom(gesture.zoom0 * scale, gesture.mid); return; }
    const n = gesture.n;
    touch();
    n.w = Math.max(minSize(n), gesture.w0 * scale); n.h = Math.max(minSize(n), gesture.h0 * scale);
    n.x = Math.max(0, gesture.cx - n.w / 2); n.y = Math.max(0, gesture.cy - n.h / 2);
    layout(n); grow();
  }
  function capture(event) { try { viewport.setPointerCapture(event.pointerId); } catch (error) { /* pointer already released */ } }

  viewport.addEventListener('pointerdown', event => {
    if (api.blocked()) return;
    // A mouse/pen has one pointer, so any remembered pointer is a release that never arrived (e.g. outside the window).
    if (event.pointerType !== 'touch') [...pointers.keys()].forEach(id => finishGesture(id));
    pointers.set(event.pointerId, [event.clientX, event.clientY]);
    if (pointers.size === 2) { startPinch(); return; }
    if (pointers.size > 2 || (event.pointerType === 'mouse' && event.button !== 0)) return;
    const tool = $('canvasTool').value, p = point(event), n = findNode(event.target);
    if (cropping) {
      if (n !== cropping) { cropping = null; controls(); notice('已取消裁切。'); return; }
      event.preventDefault(); capture(event);
      const box = document.createElement('div'); box.className = 'canvas-marquee'; board.append(box);
      gesture = { type: 'crop', n, p, box, pointer: event.pointerId };
      return;
    }
    if (tool !== 'move') {
      if (event.target !== ink) return;
      event.preventDefault(); capture(event); stopEditing(); settle();
      if (tool === 'erase') { gesture = { type: 'erase', before: clone(strokes), pointer: event.pointerId }; erase(p); return; }
      if (strokes.length >= L.strokes || pointCount() >= L.points) { notice('筆跡已達 1000 筆／50000 點，請另存或清除部分筆跡。'); return; }
      const width = Math.max(1, Math.min(40, Number($('inkWidth').value) || 4));
      gesture = { type: 'ink', before: clone(strokes), pointer: event.pointerId };
      touch(); strokes.push({ color: $('inkColor').value.toLowerCase(), width, points: [p] }); paint();
      return;
    }
    if (n && n.kind === 'rich' && toggleCheck(n, event)) { event.preventDefault(); return; }
    if (n && editing === n) return;
    if (editing && !(n && editing === n)) stopEditing();
    settle();
    if (n) {
      const corner = event.target.dataset && event.target.dataset.corner;
      if (event.shiftKey || event.ctrlKey || event.metaKey) { if (!corner) { toggleSelect(n); return; } }
      else if (!selected.has(n)) selectOnly(n);
      event.preventDefault(); capture(event);
      viewport.focus({ preventScroll: true });
      gesture = corner ? { type: 'resize', n, corner, p, start: { x: n.x, y: n.y, w: n.w, h: n.h }, keep: n.kind === 'image', pointer: event.pointerId } :
        { type: 'move', p, starts: [...selected].map(s => ({ n: s, x: s.x, y: s.y })), moved: false, pointer: event.pointerId };
      return;
    }
    if (![viewport, sizer, board].includes(event.target)) return;
    capture(event);
    viewport.focus({ preventScroll: true });
    nextPosition = [Math.round(p[0]), Math.round(p[1])];
    if (event.pointerType === 'touch') {
      gesture = { type: 'pan', c: [event.clientX, event.clientY], s: [viewport.scrollLeft || 0, viewport.scrollTop || 0], pointer: event.pointerId };
      return;
    }
    if (!event.shiftKey) selectOnly(null);
    const box = document.createElement('div'); box.className = 'canvas-marquee'; board.append(box);
    gesture = { type: 'marquee', p, base: new Set(selected), box, pointer: event.pointerId };
  });

  viewport.addEventListener('pointermove', event => {
    if (pointers.has(event.pointerId)) pointers.set(event.pointerId, [event.clientX, event.clientY]);
    if (gesture && gesture.type === 'pinch') { if (pointers.size >= 2) pinchMove(); return; }
    if (!gesture || gesture.pointer !== event.pointerId) return;
    if (event.pointerType === 'mouse' && event.buttons === 0) { finishGesture(event.pointerId); return; }
    const p = point(event);
    if (gesture.type === 'ink') {
      if (pointCount() < L.points) { strokes[strokes.length - 1].points.push([Math.max(0, Math.min(W, p[0])), Math.max(0, Math.min(H, p[1]))]); paint(); }
    } else if (gesture.type === 'erase') erase(p);
    else if (gesture.type === 'pan') {
      viewport.scrollLeft = gesture.s[0] - (event.clientX - gesture.c[0]);
      viewport.scrollTop = gesture.s[1] - (event.clientY - gesture.c[1]);
    } else if (gesture.type === 'marquee' || gesture.type === 'crop') {
      const x = Math.min(p[0], gesture.p[0]), y = Math.min(p[1], gesture.p[1]), w = Math.abs(p[0] - gesture.p[0]), h = Math.abs(p[1] - gesture.p[1]);
      Object.assign(gesture.box.style, { left: x + 'px', top: y + 'px', width: w + 'px', height: h + 'px' });
      gesture.rect = { x, y, w, h };
      if (gesture.type === 'marquee') {
        const hits = nodes.filter(n => n.x < x + w && n.x + n.w > x && n.y < y + h && n.y + n.h > y);
        selectOnly([...gesture.base, ...hits]);
      }
    } else if (gesture.type === 'move') {
      const dx = p[0] - gesture.p[0], dy = p[1] - gesture.p[1];
      if (!gesture.moved && Math.hypot(dx, dy) * zoom < 3) return;
      if (!gesture.moved) { gesture.moved = true; touch(); }
      gesture.starts.forEach(s => { s.n.x = s.x + dx; s.n.y = s.y + dy; layout(s.n); });
      grow();
    } else if (gesture.type === 'resize') {
      const n = gesture.n, s = gesture.start, c = gesture.corner, min = minSize(n);
      let dx = p[0] - gesture.p[0], dy = p[1] - gesture.p[1];
      if (c.includes('w')) dx = Math.min(dx, s.w - min); else dx = Math.max(dx, min - s.w);
      if (c.includes('n')) dy = Math.min(dy, s.h - min); else dy = Math.max(dy, min - s.h);
      let w = s.w + (c.includes('w') ? -dx : dx), h = s.h + (c.includes('n') ? -dy : dy);
      if (gesture.keep && !event.shiftKey) {
        const ratio = s.w / s.h;
        if (w / h > ratio) h = w / ratio; else w = h * ratio;
      }
      touch();
      n.w = w; n.h = h; n.x = c.includes('w') ? s.x + s.w - w : s.x; n.y = c.includes('n') ? s.y + s.h - h : s.y;
      layout(n); grow();
    }
  });

  function endGesture(event) { finishGesture(event.pointerId); }
  function finishGesture(id) {
    pointers.delete(id);
    if (!gesture) return;
    if (gesture.type === 'pinch') { if (pointers.size < 2) { gesture = null; settle(); fit(); } return; }
    if (gesture.pointer !== id) return;
    const g = gesture;
    gesture = null;
    if (g.box) g.box.remove();
    if (g.type === 'crop' && g.rect && g.rect.w * zoom >= 8 && g.rect.h * zoom >= 8) applyCrop(g.n, g.rect);
    settle(); fit(); controls();
  }
  ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(type => viewport.addEventListener(type, endGesture));

  viewport.addEventListener('dblclick', event => {
    const n = findNode(event.target);
    if (n && $('canvasTool').value === 'move' && !cropping) { event.preventDefault(); startEditing(n); }
  });
  viewport.addEventListener('click', event => {
    const link = event.target.closest && event.target.closest('a[href]');
    if (!link || !board.contains(link)) return;
    event.preventDefault();
    if (event.ctrlKey || event.metaKey) window.open(link.href, '_blank', 'noopener,noreferrer');
    else notice('Ctrl＋點擊開啟連結：' + link.href);
  });
  viewport.addEventListener('wheel', event => {
    if (!event.ctrlKey) return;
    event.preventDefault();
    setZoom(zoom * (event.deltaY < 0 ? 1.1 : 1 / 1.1), [event.clientX, event.clientY]);
  }, { passive: false });
  viewport.addEventListener('keydown', event => {
    if (api.blocked()) return;
    if (editing) { if (event.key === 'Escape') { event.preventDefault(); stopEditing(); viewport.focus(); } return; }
    if (event.target !== viewport) return;
    const key = event.key, mod = event.ctrlKey || event.metaKey;
    if (key === 'Escape') { cropping = null; selectOnly(null); return; }
    if (mod && key.toLowerCase() === 'z') { event.preventDefault(); event.shiftKey ? redoStep() : undoStep(); return; }
    if (mod && key.toLowerCase() === 'y') { event.preventDefault(); redoStep(); return; }
    if (mod && key.toLowerCase() === 'a') { event.preventDefault(); selectOnly(nodes); return; }
    if (mod && key.toLowerCase() === 'd') { event.preventDefault(); duplicate(); return; }
    if (key === 'Delete' || key === 'Backspace') { event.preventDefault(); removeSelected(); return; }
    if (key === 'Enter' && selected.size === 1) { event.preventDefault(); startEditing([...selected][0]); return; }
    const arrows = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[key];
    if (!arrows || !selected.size) return;
    event.preventDefault(); change();
    const step = event.shiftKey ? 20 : 5;
    selected.forEach(n => {
      if (event.altKey) { n.w = Math.max(minSize(n), n.w + arrows[0] * step); n.h = Math.max(minSize(n), n.h + arrows[1] * step); }
      else { n.x += arrows[0] * step; n.y += arrows[1] * step; }
      layout(n);
    });
    grow(); settle();
  });
  document.addEventListener('selectionchange', () => {
    if (!editing || editing.kind !== 'rich') return;
    const sel = window.getSelection();
    if (sel && sel.rangeCount && editing.editor.contains(sel.getRangeAt(0).commonAncestorContainer)) savedRange = sel.getRangeAt(0).cloneRange();
  });
  board.addEventListener('drop', event => { nextPosition = point(event).map(Math.round); });

  function restore(text) {
    stopEditing();
    const state = JSON.parse(text);
    W = state.W; H = state.H; strokes = state.strokes;
    const keep = new Set(state.nodes.map(d => d.id));
    nodes.filter(n => !keep.has(n.id) && !material(n)).forEach(n => n.el.remove());
    const next = state.nodes.map(d => {
      let n = nodes.find(x => x.id === d.id);
      if (!n) return create(d);
      Object.assign(n, { x: d.x, y: d.y, w: d.w, h: d.h });
      if (n.kind === 'image') n.crop = d.crop || null;
      if (n.kind === 'text' && n.item.textInput.value !== d.text) { n.item.textInput.value = d.text; n.item.textInput.dispatchEvent(new Event('input')); }
      if (n.kind === 'rich') { n.fill = d.fill; n.blocks = d.blocks; renderRich(n); }
      if (n.kind === 'shape') Object.assign(n, { shape: d.shape, stroke: d.stroke, fill: d.fill, lineWidth: d.lineWidth, flip: d.flip, reverse: d.reverse });
      if (n.kind === 'table') { Object.assign(n, { rows: d.rows, fontSize: d.fontSize, header: d.header }); renderTable(n); }
      return n;
    });
    nodes = next.concat(nodes.filter(n => material(n) && !keep.has(n.id)));
    selectOnly([...selected].filter(n => nodes.includes(n)));
    dirty = true; settle(); sizeBoard(); controls();
  }
  function undoStep() { if (undo.length && !api.blocked()) { settle(); const now = snapshot(); redo.push(now); restore(undo.pop()); } }
  function redoStep() { if (redo.length && !api.blocked()) { settle(); undo.push(snapshot()); restore(redo.pop()); } }

  function add(item) {
    const size = item.kind === 'image' ? [320, 240] : [320, 200];
    const n = create(Object.assign({ kind: item.kind }, placeNew(size[0], size[1])), item);
    nodes.push(n);
    item.input.addEventListener('input', () => {
      if (n.img) { n.img.alt = item.input.value; n.el.title = item.input.value; }
      if (n.kind === 'text') n.editor.setAttribute('aria-label', '畫布文字：' + item.input.value);
      dirty = true;
    });
    if (n.kind === 'image') {
      const probe = new Image();
      probe.onload = () => {
        n.natural = [probe.naturalWidth || probe.width, probe.naturalHeight || probe.height];
        if (loading || n.sized || !n.natural[0] || !n.natural[1]) return;
        n.sized = true; n.w = Math.min(480, n.natural[0]); n.h = Math.max(20, n.w * n.natural[1] / n.natural[0]);
        if (n.w < 20) { n.w = 20; n.h = Math.max(20, 20 * n.natural[1] / n.natural[0]); }
        layout(n); fit();
      };
      probe.src = n.img.src;
    }
    if (!loading) { undo = []; redo = []; settle(); dirty = true; fit(); controls(); }
    return n;
  }
  function remove(item) {
    const n = nodes.find(x => x.item === item);
    if (n) { if (editing === n) stopEditing(); n.el.remove(); nodes = nodes.filter(x => x !== n); selected.delete(n); }
    undo = []; redo = []; settle(); dirty = true; if (!loading) fit(); controls();
  }
  function insert(data) {
    if (api.blocked()) return null;
    if (nodes.length >= L.nodes) { notice('畫布物件已達 300 個。'); return null; }
    stopEditing(); change();
    const n = create(Object.assign({ id: uid() }, data));
    nodes.push(n); layout(n); selectOnly(n); grow(); settle();
    return n;
  }
  function run(text, extra) { return Object.assign({ text }, extra || {}); }
  $('canvasAddText').addEventListener('click', () => {
    const n = insert(Object.assign({ kind: 'rich', fill: '', blocks: [{ align: 'left', list: '', runs: [] }] }, placeNew(320, 90)));
    if (n) startEditing(n);
  });
  $('canvasAddNote').addEventListener('click', () => {
    const n = insert(Object.assign({ kind: 'rich', fill: '#fff475', blocks: [{ align: 'left', list: '', runs: [] }] }, placeNew(240, 200)));
    if (n) startEditing(n);
  });
  $('canvasAddCheck').addEventListener('click', () => {
    const n = insert(Object.assign({ kind: 'rich', fill: '', blocks: [{ align: 'left', list: 'check', checked: false, runs: [run('待辦事項')] }] }, placeNew(280, 90)));
    if (n) startEditing(n);
  });
  $('canvasAddTable').addEventListener('click', () => {
    const n = insert(Object.assign({ kind: 'table', rows: [['欄 1', '欄 2', '欄 3'], ['', '', ''], ['', '', '']], fontSize: 16, header: true }, placeNew(420, 120)));
    if (n) { fitHeight(n); startEditing(n); }
  });
  $('canvasAddShape').addEventListener('click', () => {
    const shape = $('canvasShape').value, line = shape === 'line' || shape === 'arrow';
    insert(Object.assign({ kind: 'shape', shape, stroke: $('inkColor').value.toLowerCase(), fill: line || $('fillNone').checked ? '' : $('fillColor').value.toLowerCase(),
      lineWidth: Math.max(1, Math.min(40, Number($('inkWidth').value) || 4)), flip: false, reverse: false }, placeNew(220, line ? 80 : 140)));
  });

  function selectedOf(kind) { return [...selected].filter(n => n.kind === kind); }
  // selectionchange is async, so a fast toolbar click could see a stale savedRange; prefer the live selection when it is in the editor.
  function restoreRange(n) {
    const sel = window.getSelection();
    const live = sel && sel.rangeCount && n.editor.contains(sel.getRangeAt(0).commonAncestorContainer) ? sel.getRangeAt(0).cloneRange() : null;
    n.editor.focus();
    if (live) savedRange = live;
    if (!savedRange) return;
    sel.removeAllRanges(); sel.addRange(savedRange);
  }
  function editorBlocks(n) {
    // Wrap stray top-level inline content so alignment/list changes apply to whole paragraphs.
    let wrapper = null;
    Array.from(n.editor.childNodes).forEach(child => {
      if (child.nodeType === 1 && child.tagName === 'DIV') { wrapper = null; return; }
      if (!wrapper) { wrapper = document.createElement('div'); n.editor.insertBefore(wrapper, child); }
      wrapper.append(child);
    });
    const range = savedRange;
    return Array.from(n.editor.children).filter(div => !range || range.intersectsNode(div));
  }
  const runCommands = { bold: 'b', italic: 'i', underline: 'u', strikeThrough: 's' };
  function format(command, value) {
    if (api.blocked()) return;
    if (editing && editing.kind === 'rich') {
      const n = editing;
      restoreRange(n); touch();
      if (command === 'align' || command === 'list') {
        const blocks = editorBlocks(n);
        const all = command === 'list' && blocks.every(div => div.dataset.list === value);
        blocks.forEach(div => {
          if (command === 'align') div.style.textAlign = value;
          else { div.dataset.list = all ? '' : value; if (!all && value === 'check') div.dataset.checked = 'false'; }
        });
      } else if (command === 'fontSize') {
        document.execCommand('styleWithCSS', false, false);
        document.execCommand('fontSize', false, '7');
        n.editor.querySelectorAll('font[size="7"]').forEach(font => {
          const span = document.createElement('span'); span.style.fontSize = value + 'px';
          while (font.firstChild) span.append(font.firstChild);
          font.replaceWith(span);
        });
        n.editor.querySelectorAll('span').forEach(span => { if (/xxx-large/.test(span.style.fontSize)) span.style.fontSize = value + 'px'; });
      } else {
        document.execCommand('styleWithCSS', false, command !== 'createLink');
        document.execCommand(command, false, value);
      }
      n.blocks = phcepCanvasSerializeRich(n.editor);
      fitHeight(n);
      return;
    }
    const targets = selectedOf('rich');
    if (command === 'fontSize') selectedOf('table').forEach(t => targets.push(t));
    if (!targets.length) { notice('請先選取文字方塊（或按兩下進入編輯以格式化部分文字）。'); return; }
    change();
    targets.forEach(n => {
      if (n.kind === 'table') { n.fontSize = Math.max(10, Math.min(48, value)); renderTable(n); fitHeight(n); return; }
      const runs = n.blocks.flatMap(b => b.runs);
      if (runCommands[command]) { const key = runCommands[command], on = !runs.every(r => r[key]); runs.forEach(r => { if (on) r[key] = true; else delete r[key]; }); }
      else if (command === 'fontName') runs.forEach(r => { r.font = value; });
      else if (command === 'fontSize') runs.forEach(r => { r.size = value; });
      else if (command === 'foreColor') runs.forEach(r => { r.color = value; });
      else if (command === 'hiliteColor') runs.forEach(r => { r.bg = value; });
      else if (command === 'createLink') runs.forEach(r => { r.link = value; });
      else if (command === 'unlink') runs.forEach(r => { delete r.link; });
      else if (command === 'removeFormat') n.blocks.forEach(b => { b.runs = b.runs.map(r => ({ text: r.text, link: r.link })).map(r => r.link ? r : { text: r.text }); });
      else if (command === 'align') n.blocks.forEach(b => { b.align = value; });
      else if (command === 'list') {
        const all = n.blocks.every(b => b.list === value);
        n.blocks.forEach(b => { b.list = all ? '' : value; if (b.list === 'check') b.checked = !!b.checked; else delete b.checked; });
      }
      renderRich(n); fitHeight(n);
    });
    settle();
  }
  function keepSelection(id) { $(id).addEventListener('mousedown', event => event.preventDefault()); }
  [['canvasBold', 'bold'], ['canvasItalic', 'italic'], ['canvasUnderline', 'underline'], ['canvasStrike', 'strikeThrough'],
    ['canvasUnlink', 'unlink'], ['canvasClear', 'removeFormat']].forEach(([id, command]) => {
    keepSelection(id); $(id).addEventListener('click', () => format(command));
  });
  [['canvasBullet', 'bullet'], ['canvasNumber', 'number'], ['canvasCheck', 'check']].forEach(([id, list]) => {
    keepSelection(id); $(id).addEventListener('click', () => format('list', list));
  });
  $('canvasAlign').addEventListener('change', () => format('align', $('canvasAlign').value));
  $('canvasFont').addEventListener('change', () => format('fontName', $('canvasFont').value));
  $('canvasSize').addEventListener('change', () => {
    const size = Math.max(8, Math.min(96, Math.round(Number($('canvasSize').value) || 16)));
    $('canvasSize').value = size; format('fontSize', size);
  });
  $('textColor').addEventListener('change', () => format('foreColor', $('textColor').value.toLowerCase()));
  $('highlightColor').addEventListener('change', () => format('hiliteColor', $('highlightColor').value.toLowerCase()));
  keepSelection('canvasLink');
  $('canvasLink').addEventListener('click', () => {
    const url = $('linkURL').value.trim();
    try { if (!phcepCanvasLink(url)) throw new Error('請先輸入 http(s) 網址。'); }
    catch (error) { notice(error.message); return; }
    format('createLink', url);
    notice('已套用連結；Ctrl＋點擊可開啟。若正在編輯，按 Esc 結束編輯。');
  });

  function applyStyle() {
    const shapes = selectedOf('shape'), notes = selectedOf('rich');
    if (!shapes.length && !notes.length) return;
    change();
    shapes.forEach(n => {
      n.stroke = $('inkColor').value.toLowerCase();
      n.lineWidth = Math.max(1, Math.min(40, Number($('inkWidth').value) || 4));
      n.fill = n.shape === 'line' || n.shape === 'arrow' || $('fillNone').checked ? '' : $('fillColor').value.toLowerCase();
      layout(n);
    });
    notes.forEach(n => { n.fill = $('fillNone').checked ? '' : $('fillColor').value.toLowerCase(); renderRich(n); });
    settle(); grow();
  }
  $('inkColor').addEventListener('change', applyStyle);
  $('inkWidth').addEventListener('change', applyStyle);
  $('fillColor').addEventListener('change', () => { $('fillNone').checked = false; applyStyle(); });
  $('fillNone').addEventListener('change', applyStyle);
  $('canvasFlip').addEventListener('click', () => {
    const lines = selectedOf('shape').filter(n => n.shape === 'line' || n.shape === 'arrow');
    if (!lines.length) { notice('請先選取線條或箭頭。'); return; }
    change();
    lines.forEach(n => { const i = ((n.flip ? 1 : 0) + (n.reverse ? 2 : 0) + 1) % 4; n.flip = !!(i & 1); n.reverse = !!(i & 2); layout(n); });
    settle();
  });

  function targetTable() {
    if (lastCell && nodes.includes(lastCell.n) && (editing === lastCell.n || selected.has(lastCell.n))) return lastCell;
    const t = selectedOf('table')[0] || (editing && editing.kind === 'table' ? editing : null);
    return t ? { n: t, r: t.rows.length - 1, c: t.rows[0].length - 1 } : null;
  }
  function tableEdit(action) {
    const at = targetTable();
    if (!at) { notice('請先選取表格。'); return; }
    const n = at.n, rows = n.rows, cols = rows[0].length;
    if ((action === 'addRow' && rows.length >= L.rows) || (action === 'addCol' && cols >= L.cols) ||
        (action === 'delRow' && rows.length <= 1) || (action === 'delCol' && cols <= 1)) { notice('表格最多 30 列、12 欄，至少 1 列 1 欄。'); return; }
    change();
    if (action === 'addRow') rows.splice(at.r + 1, 0, rows[0].map(() => ''));
    if (action === 'delRow') rows.splice(at.r, 1);
    if (action === 'addCol') rows.forEach(row => row.splice(at.c + 1, 0, ''));
    if (action === 'delCol') rows.forEach(row => row.splice(at.c, 1));
    lastCell = null; renderTable(n);
    if (action === 'delRow') n.h = Math.max(20, n.h * rows.length / (rows.length + 1));
    layout(n); fitHeight(n); settle(); controls();
    notice(action === 'addRow' ? '已在選取列下方新增一列。' :
      action === 'addCol' ? '已在選取欄右方新增一欄。' :
      action === 'delRow' ? '已刪除選取列，可按復原。' : '已刪除選取欄，可按復原。');
  }
  [['tableAddRow', 'addRow'], ['tableDelRow', 'delRow'], ['tableAddCol', 'addCol'], ['tableDelCol', 'delCol']].forEach(([id, action]) => {
    keepSelection(id); $(id).addEventListener('click', () => tableEdit(action));
  });

  function arrange(where) {
    if (!selected.size) return;
    change();
    const chosen = nodes.filter(n => selected.has(n)), rest = nodes.filter(n => !selected.has(n));
    if (where === 'front') nodes = rest.concat(chosen);
    else if (where === 'back') nodes = chosen.concat(rest);
    else {
      const step = where === 'forward' ? 1 : -1, order = nodes.slice();
      const indices = order.map((n, i) => selected.has(n) ? i : -1).filter(i => i >= 0);
      (step > 0 ? indices.reverse() : indices).forEach(i => {
        const j = i + step;
        if (j < 0 || j >= order.length || selected.has(order[j])) return;
        const t = order[i]; order[i] = order[j]; order[j] = t;
      });
      nodes = order;
    }
    layoutAll(); settle();
  }
  [['canvasForward', 'forward'], ['canvasBackward', 'backward'], ['canvasFront', 'front'], ['canvasBack', 'back']].forEach(([id, where]) => {
    $(id).addEventListener('click', () => arrange(where));
  });
  function duplicate() {
    if (api.blocked() || !selected.size) return;
    stopEditing();
    const copies = [], materials = [...selected].filter(material), others = [...selected].filter(n => !material(n));
    if (others.length) {
      change();
      others.forEach(n => {
        if (nodes.length >= L.nodes) return;
        const c = create(Object.assign(nodeData(n, false), { id: uid(), x: n.x + 24, y: n.y + 24 }));
        nodes.push(c); copies.push(c);
      });
      settle();
    }
    materials.forEach(n => {
      const d = nodeData(n, true);
      d.name = (d.name.replace(/(\.[A-Za-z0-9]+)?$/, '') + '_copy').slice(0, 150) + (d.name.match(/\.[A-Za-z0-9]+$/) || [''])[0];
      const item = api.material(d), c = nodes.find(x => x.item === item);
      if (c) { Object.assign(c, { x: n.x + 24, y: n.y + 24, w: n.w, h: n.h, crop: n.crop ? Object.assign({}, n.crop) : null, sized: true }); copies.push(c); }
    });
    selectOnly(copies); grow();
  }
  function removeSelected() {
    if (api.blocked() || !selected.size) return;
    stopEditing();
    const materials = [...selected].filter(material), others = [...selected].filter(n => !material(n));
    if (others.length) {
      change();
      others.forEach(n => n.el.remove());
      nodes = nodes.filter(n => !others.includes(n));
      settle();
    }
    if (materials.length && confirm('同時移除 ' + materials.length + ' 個素材（圖片／文字）？此動作會清除畫布復原紀錄。')) materials.forEach(n => n.item.remove.click());
    selectOnly(null); fit();
  }
  $('canvasDuplicate').addEventListener('click', duplicate);
  $('canvasDelete').addEventListener('click', removeSelected);

  function aspect(n) { const c = n.crop || { w: 1, h: 1 }; return n.natural ? (c.h * n.natural[1]) / (c.w * n.natural[0]) : n.h / n.w; }
  function applyCrop(n, rect) {
    const old = n.crop || { x: 0, y: 0, w: 1, h: 1 };
    const fx = Math.max(0, (rect.x - n.x) / n.w), fy = Math.max(0, (rect.y - n.y) / n.h);
    const fw = Math.min(1 - fx, rect.w / n.w), fh = Math.min(1 - fy, rect.h / n.h);
    if (fw <= 0 || fh <= 0) return;
    const crop = { x: old.x + fx * old.w, y: old.y + fy * old.h, w: fw * old.w, h: fh * old.h };
    if (crop.w < 0.01 || crop.h < 0.01) { notice('裁切範圍太小。'); return; }
    change();
    const ratio = n.natural ? (crop.h * n.natural[1]) / (crop.w * n.natural[0]) : (fh * n.h) / (fw * n.w);
    n.crop = crop; n.h = Math.max(20, n.w * ratio);
    cropping = null; layout(n); grow(); settle(); controls();
    notice('已裁切（原圖保留，可「重設裁切」）。');
  }
  $('canvasCrop').addEventListener('click', () => {
    const images = selectedOf('image');
    if (images.length !== 1) { notice('請先選取一張圖片。'); return; }
    stopEditing(); cropping = images[0]; controls();
    notice('在圖片上拖曳框選要保留的範圍；按 Esc 或點其他位置取消。');
  });
  $('canvasCropReset').addEventListener('click', () => {
    const images = selectedOf('image').filter(n => n.crop);
    if (!images.length) return;
    change();
    images.forEach(n => { n.crop = null; n.h = Math.max(20, n.w * aspect(n)); layout(n); });
    grow(); settle();
  });

  $('canvasUndo').addEventListener('click', undoStep);
  $('canvasRedo').addEventListener('click', redoStep);
  $('canvasZoomIn').addEventListener('click', () => setZoom(zoom * 1.25));
  $('canvasZoomOut').addEventListener('click', () => setZoom(zoom / 1.25));
  $('canvasZoom100').addEventListener('click', () => setZoom(1));
  $('canvasZoomFit').addEventListener('click', zoomToFit);
  $('canvasTool').addEventListener('change', () => { stopEditing(); cropping = null; controls(); });

  const controlIds = ['canvasTool', 'inkColor', 'inkWidth', 'fillColor', 'fillNone', 'canvasAddText', 'canvasAddNote', 'canvasAddCheck',
    'canvasAddTable', 'canvasShape', 'canvasAddShape', 'canvasFont', 'canvasSize', 'textColor', 'highlightColor', 'canvasBold', 'canvasItalic',
    'canvasUnderline', 'canvasStrike', 'canvasAlign', 'canvasBullet', 'canvasNumber', 'canvasCheck', 'linkURL', 'canvasLink', 'canvasUnlink',
    'canvasClear', 'canvasForward', 'canvasBackward', 'canvasFront', 'canvasBack', 'canvasDuplicate', 'canvasDelete', 'canvasCrop',
    'canvasCropReset', 'canvasFlip', 'tableAddRow', 'tableDelRow', 'tableAddCol', 'tableDelCol', 'inkMaterial', 'canvasName', 'canvasSave',
    'canvasDownload', 'canvasFile', 'canvasSearch', 'canvasFolderFilter', 'canvasFind', 'canvasOpen', 'canvasLoad'];
  function controls() {
    const busy = api.blocked();
    controlIds.forEach(id => { $(id).disabled = busy; });
    $('canvasUndo').disabled = busy || !undo.length; $('canvasRedo').disabled = busy || !redo.length;
    const tool = $('canvasTool').value;
    ink.style.pointerEvents = tool === 'move' || busy ? 'none' : 'auto';
    board.dataset.tool = cropping ? 'crop' : tool;
    $('canvasCrop').setAttribute('aria-pressed', String(!!cropping));
    const table = targetTable();
    ['tableAddRow', 'tableDelRow', 'tableAddCol', 'tableDelCol'].forEach(id => { $(id).disabled = busy || !table; });
    $('tableHelp').textContent = table ?
      `作用位置：第 ${table.r + 1} 列、第 ${table.c + 1} 欄。按兩下表格，再點儲存格可更換位置。刪除可復原。` :
      '先選取表格；按兩下後點儲存格，再新增／刪除該列或欄。未指定儲存格時作用於最後一列／欄。';
  }

  function data() {
    syncEditing();
    return { format: 'phcep-canvas', version: 2, width: W, height: H, nodes: nodes.map(n => nodeData(n, true)), strokes: clone(strokes) };
  }
  // Crops saved canvases to their content plus a small margin, so files match what was pasted rather than the board size.
  function tight(value) {
    const v = value || data(), b = phcepCanvasBounds(v);
    if (!b) return phcepCanvasCheck(Object.assign(v, { width: L.minSide, height: L.minSide }));
    const dx = MARGIN - b.minX, dy = MARGIN - b.minY;
    v.nodes.forEach(n => { n.x += dx; n.y += dy; });
    v.strokes.forEach(s => s.points.forEach(p => { p[0] += dx; p[1] += dy; }));
    v.width = Math.max(L.minSide, Math.ceil(b.maxX - b.minX + MARGIN * 2));
    v.height = Math.max(L.minSide, Math.ceil(b.maxY - b.minY + MARGIN * 2));
    return phcepCanvasCheck(v);
  }
  function frame(value) { return { left: 0, top: 0, width: value.width, height: value.height }; }
  function download(content, type, name) {
    const url = URL.createObjectURL(new Blob([content], { type })), a = document.createElement('a');
    a.href = url; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(url), 10000);
  }
  function fileName() { return ($('canvasName').value.trim() || 'Canvas').replace(/[\\/\u0000-\u001f\u007f]/g, '_').slice(0, 120); }
  $('canvasDownload').addEventListener('click', () => {
    try { download(JSON.stringify(tight()), 'application/json', fileName() + '.phcep-canvas.json'); notice('已下載可編輯畫布（未存到 Drive）；可在 Colab 開啟。'); }
    catch (error) { notice(error.message); }
  });
  $('inkMaterial').addEventListener('click', async () => {
    if (api.blocked()) return;
    try {
      const all = data(), chosen = new Set([...selected].map(n => n.id));
      const value = chosen.size ? { nodes: all.nodes.filter(n => chosen.has(n.id)), strokes: all.strokes } : { nodes: [], strokes: all.strokes };
      const b = phcepCanvasBounds({ nodes: value.nodes, strokes: chosen.size ? [] : value.strokes });
      if (!b) { notice('請先選取物件，或先畫筆跡。'); return; }
      const area = { left: Math.floor(b.minX - 4), top: Math.floor(b.minY - 4), width: Math.ceil(b.maxX - b.minX + 8), height: Math.ceil(b.maxY - b.minY + 8) };
      const base64 = await phcepCanvasRender(value, area, !chosen.size);
      await api.addImage({ dataURL: 'data:image/png;base64,' + base64, type: 'image/png', size: base64.length * 3 / 4,
        name: (chosen.size ? 'Selection_' : 'Sketch_') + Date.now() + '.png' });
      notice(chosen.size ? '選取範圍已轉成 PNG 素材；原物件保留。' : '筆跡已轉成透明 PNG 素材；原向量筆跡保留。');
    } catch (error) { notice(error.message); }
  });
  $('canvasSave').addEventListener('click', async () => {
    if (api.blocked()) return;
    api.setBusy(true); notice('另存畫布到 LINE / Canvas…');
    try {
      const value = tight();
      if (!value.nodes.length && !value.strokes.length) throw new Error('畫布為空，請先加入物件或筆跡。');
      const preview = await phcepCanvasRender(value, frame(value));
      const result = await api.rpc('saveScreenshotCanvas', { name: $('canvasName').value, canvas: JSON.stringify(value), preview });
      dirty = false;
      const links = result.files.map(file => { const a = document.createElement('a'); a.href = file.url; a.target = '_blank'; a.rel = 'noopener noreferrer'; a.textContent = file.name; return a; });
      const folder = document.createElement('a');
      folder.href = result.folder.url; folder.target = '_blank'; folder.rel = 'noopener noreferrer'; folder.textContent = 'LINE / Canvas';
      $('canvasStatus').replaceChildren(document.createTextNode('已另存新版本到 '), folder, document.createTextNode('：'), ...links);
      $('canvasFolderLink').href = result.folder.url;
      catalogue.loaded = false;
    } catch (error) { notice('畫布另存未確認：' + error.message + '。請先檢查 Drive，不會自動重試。'); }
    finally { api.setBusy(false); controls(); }
  });

  async function load(raw) {
    const value = phcepCanvasCheck(raw);
    await Promise.all(value.nodes.filter(n => n.kind === 'image').map(n => new Promise((resolve, reject) => {
      const image = new Image(); image.onload = resolve; image.onerror = () => reject(new Error('畫布圖片無法解碼，現有畫布未變更。'));
      image.src = 'data:' + n.mimeType + ';base64,' + n.base64;
    })));
    if ((nodes.length || strokes.length) && !confirm('開啟畫布會取代目前工作區，未另存內容將遺失。繼續？')) return false;
    stopEditing(); cropping = null; selectOnly(null);
    loading = true;
    try {
      nodes.filter(n => !material(n)).forEach(n => n.el.remove());
      api.clear();
      nodes = []; strokes = value.strokes; W = value.width; H = value.height;
      value.nodes.forEach(saved => {
        if (material(saved)) {
          const item = api.material(saved), n = nodes.find(x => x.item === item);
          if (!n) return;
          Object.assign(n, { id: saved.id, x: saved.x, y: saved.y, w: saved.w, h: saved.h, crop: saved.crop || null, sized: true });
        } else nodes.push(create(saved));
      });
      const order = value.nodes.map(d => d.id);
      nodes.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
      undo = []; redo = []; settle();
      viewport.scrollLeft = 0; viewport.scrollTop = 0;
      fit();
      dirty = false;
      notice('已開啟可編輯畫布；另存會建立新版本，不覆寫原檔。');
      return true;
    } finally { loading = false; controls(); }
  }
  $('canvasFile').addEventListener('change', async event => {
    const file = event.target.files[0];
    if (!file || api.blocked()) return;
    api.setBusy(true);
    try { if (file.size > 36 * 1024 * 1024) throw new Error('畫布檔超過 36 MB。'); await load(JSON.parse(await file.text())); }
    catch (error) { notice('無法開啟：' + error.message); }
    finally { event.target.value = ''; api.setBusy(false); controls(); }
  });
  async function open(id) {
    if (api.blocked()) return;
    api.setBusy(true); notice('讀取畫布…');
    try { await load(JSON.parse(await api.rpc('readScreenshotCanvas', id))); }
    catch (error) { notice('無法開啟：' + error.message); }
    finally { api.setBusy(false); controls(); }
  }
  $('canvasLoad').addEventListener('click', () => { const id = $('canvasOpen').value.trim(); if (id) open(id); });

  const catalogue = { loaded: false, seq: 0, offset: 0, timer: null };
  function formatSize(bytes) { return bytes >= 1048576 ? (bytes / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(bytes / 1024)) + ' KB'; }
  function resultRow(file) {
    const li = document.createElement('li');
    const button = document.createElement('button'); button.type = 'button'; button.textContent = file.name.replace(/\.phcep-canvas\.json$/, '');
    button.title = '開啟此可編輯畫布'; button.addEventListener('click', () => open(file.id));
    const meta = document.createElement('span'); meta.className = 'canvas-meta';
    meta.textContent = file.path + ' · ' + new Date(file.updated).toLocaleString() + ' · ' + formatSize(file.size);
    const link = document.createElement('a'); link.href = 'https://drive.google.com/file/d/' + encodeURIComponent(file.id) + '/view';
    link.target = '_blank'; link.rel = 'noopener noreferrer'; link.textContent = 'Drive';
    li.append(button, meta, link);
    return li;
  }
  async function find(more) {
    const seq = ++catalogue.seq, offset = more ? catalogue.offset : 0;
    if (!more) $('canvasResults').replaceChildren();
    $('canvasMore').hidden = true; notice('搜尋畫布…');
    try {
      const result = await api.rpc('listScreenshotCanvases', { query: $('canvasSearch').value.slice(0, 200), folder: $('canvasFolderFilter').value, offset });
      if (seq !== catalogue.seq) return;
      catalogue.loaded = true; catalogue.offset = result.nextOffset || 0;
      const filter = $('canvasFolderFilter'), current = filter.value;
      const options = [new Option('全部資料夾', '')].concat(result.folders.map(path => new Option(path, path)));
      filter.replaceChildren(...options); filter.value = result.folders.includes(current) ? current : '';
      if (result.canvasFolderUrl) $('canvasFolderLink').href = result.canvasFolderUrl;
      $('canvasResults').append(...result.files.map(resultRow));
      $('canvasMore').hidden = result.nextOffset === null;
      notice(result.total ? '找到 ' + result.total + ' 個可編輯畫布。' : '沒有符合的畫布。');
    } catch (error) { if (seq === catalogue.seq) notice('畫布清單讀取失敗：' + error.message); }
  }
  $('canvasSearch').addEventListener('focus', () => { if (!catalogue.loaded && !api.blocked()) find(false); });
  $('canvasSearch').addEventListener('input', () => { clearTimeout(catalogue.timer); catalogue.timer = setTimeout(() => find(false), 300); });
  $('canvasSearch').addEventListener('keydown', event => { if (event.key === 'Enter') { event.preventDefault(); clearTimeout(catalogue.timer); find(false); } });
  $('canvasFolderFilter').addEventListener('change', () => find(false));
  $('canvasFind').addEventListener('click', () => find(false));
  $('canvasMore').addEventListener('click', () => find(true));

  function update() {
    controls();
    nodes.forEach(n => { if (n.kind === 'text') n.editor.disabled = api.blocked() || n.item.state === 'uncertain'; });
  }
  sizeBoard(); controls();
  return { add, remove, update, data, check: phcepCanvasCheck, tight, load, serializeRich: phcepCanvasSerializeRich, dirty: () => dirty };
}

function screenshotMarkdown(element, text) {
  element.replaceChildren(); element.classList.add('markdown');
  function inline(parent, value) {
    const regex = /(`[^`\n]+`|\*\*\*[^*\n]+\*\*\*|\*\*[^*\n]+\*\*|__[^_\n]+__|\*[^*\n]+\*|\[[^\]\n]+\]\(https?:\/\/[^)\s]+\))/g;
    let last = 0;
    for (const match of value.matchAll(regex)) {
      parent.append(document.createTextNode(value.slice(last, match.index)));
      const token = match[0]; let node;
      if (token[0] === '[') {
        const parts = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(token);
        node = document.createElement('a'); node.href = parts[2]; node.rel = 'noopener noreferrer'; node.textContent = parts[1];
      } else {
        const code = token[0] === '`', triple = token.startsWith('***'), bold = token.startsWith('**') || token.startsWith('__');
        node = document.createElement(code ? 'code' : bold ? 'strong' : 'em');
        if (triple) { const emphasis = document.createElement('em'); emphasis.textContent = token.slice(3, -3); node.append(emphasis); }
        else node.textContent = token.slice(bold ? 2 : 1, bold ? -2 : -1);
      }
      parent.append(node); last = match.index + token.length;
    }
    parent.append(document.createTextNode(value.slice(last)));
  }
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  let paragraph = [], list = null;
  function flush() {
    if (paragraph.length) { const p = document.createElement('p'); inline(p, paragraph.join('\n')); element.append(p); paragraph = []; }
    list = null;
  }
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i], heading = /^(#{1,6})\s+(.+)$/.exec(line), bullet = /^\s*(?:([-*+])|(\d+)\.)\s+(.+)$/.exec(line);
    if (/^\s*```/.test(line)) {
      flush(); const code = document.createElement('code'), pre = document.createElement('pre'), body = [];
      while (++i < lines.length && !/^\s*```/.test(lines[i])) body.push(lines[i]);
      code.textContent = body.join('\n'); pre.append(code); element.append(pre);
    } else if (heading) { flush(); const h = document.createElement('h' + heading[1].length); inline(h, heading[2]); element.append(h); }
    else if (/^\s*(?:---+|\*\*\*+|___+)\s*$/.test(line)) { flush(); element.append(document.createElement('hr')); }
    else if (i + 1 < lines.length && line.includes('|') && /^\s*\|?\s*:?-{3,}:?\s*(?:\|\s*:?-{3,}:?\s*)+\|?\s*$/.test(lines[i + 1])) {
      flush(); const table = document.createElement('table');
      const cells = value => value.trim().replace(/^\||\|$/g, '').split('|').map(v => v.trim());
      const head = document.createElement('tr'); cells(line).forEach(v => { const cell = document.createElement('th'); inline(cell, v); head.append(cell); }); table.append(head); i++;
      while (i + 1 < lines.length && lines[i + 1].includes('|') && lines[i + 1].trim()) {
        const row = document.createElement('tr'); cells(lines[++i]).forEach(v => { const cell = document.createElement('td'); inline(cell, v); row.append(cell); }); table.append(row);
      }
      element.append(table);
    } else if (bullet) {
      if (paragraph.length) flush();
      const tag = bullet[2] ? 'ol' : 'ul';
      if (!list || list.tagName.toLowerCase() !== tag) { list = document.createElement(tag); element.append(list); }
      const li = document.createElement('li'); inline(li, bullet[3]); list.append(li);
    } else if (/^>\s?/.test(line)) { flush(); const quote = document.createElement('blockquote'); inline(quote, line.replace(/^>\s?/, '')); element.append(quote); }
    else if (!line.trim()) flush();
    else { list = null; paragraph.push(line); }
  }
  flush();
}
