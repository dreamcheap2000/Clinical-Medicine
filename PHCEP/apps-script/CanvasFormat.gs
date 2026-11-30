'use strict';

// Shared canvas contract used by the canonical PHCEP and standalone Screenshot Drop projects.
const PHCEP_CANVAS_LIMITS = Object.freeze({
  minSide: 100, maxSide: 6000, nodes: 300, images: 40, imageBytes: 5 * 1024 * 1024, totalImageBytes: 25 * 1024 * 1024,
  strokes: 1000, points: 50000, richChars: 20000, blocks: 500, runs: 2000, rows: 30, cols: 12, cellChars: 2000, tableChars: 20000
});
const PHCEP_CANVAS_FONTS = Object.freeze(['sans-serif', 'serif', 'monospace', 'Microsoft JhengHei', 'PMingLiU', 'DFKai-SB',
  'Noto Sans TC', 'Noto Serif TC', 'Arial', 'Times New Roman', 'Courier New', 'Georgia', 'Verdana', 'Comic Sans MS']);
const PHCEP_CANVAS_SHAPES = Object.freeze(['rect', 'round', 'ellipse', 'line', 'arrow']);

function phcepCanvasColor(value, optional) {
  if (optional && (value === undefined || value === null || value === '')) return '';
  if (typeof value !== 'string' || !/^#[0-9a-f]{6}$/i.test(value)) throw new Error('畫布顏色須為 #RRGGBB。');
  return value.toLowerCase();
}

function phcepCanvasFont(value) {
  if (typeof value !== 'string') return '';
  const first = value.split(',')[0].trim().replace(/^["']|["']$/g, '').toLowerCase();
  const match = PHCEP_CANVAS_FONTS.filter(font => font.toLowerCase() === first)[0];
  return match || '';
}

function phcepCanvasLink(value) {
  if (value === undefined || value === null || value === '') return '';
  if (typeof value !== 'string' || value.length > 2000 || !/^https?:\/\/[^\s\u0000-\u001f\u007f"<>\\]+$/i.test(value)) {
    throw new Error('超連結只接受 http(s) 網址。');
  }
  return value;
}

function phcepCanvasName(value) {
  if (typeof value !== 'string' || !value.trim() || value.length > 160 || /[\\/\u0000-\u001f\u007f]/.test(value)) {
    throw new Error('畫布素材名稱無效。');
  }
  return value;
}

function phcepCanvasCheck(value) {
  const L = PHCEP_CANVAS_LIMITS;
  const fail = message => { throw new Error(message); };
  if (!value || typeof value !== 'object' || value.format !== 'phcep-canvas') fail('不是支援的可編輯畫布檔。');
  if (value.version === 1) {
    if (value.width !== 2400 || value.height !== 1800) fail('不是支援的可編輯畫布 v1。');
  } else if (value.version !== 2) fail('不是支援的可編輯畫布版本。');
  const width = value.width, height = value.height;
  if (!Number.isFinite(width) || !Number.isFinite(height) || width < L.minSide || height < L.minSide ||
      width > L.maxSide || height > L.maxSide) fail('畫布尺寸須為 100–6000 px。');
  if (!Array.isArray(value.nodes) || value.nodes.length > L.nodes || !Array.isArray(value.strokes) ||
      value.strokes.length > L.strokes) fail('畫布物件或筆跡過多。');
  const ids = Object.create(null);
  let bytes = 0, images = 0, points = 0;
  const nodes = value.nodes.map(n => {
    if (!n || typeof n !== 'object' || typeof n.id !== 'string' || !/^[A-Za-z0-9_-]{1,100}$/.test(n.id) || ids[n.id]) fail('畫布物件 ID 無效或重複。');
    ids[n.id] = true;
    const line = n.kind === 'shape' && (n.shape === 'line' || n.shape === 'arrow');
    const min = line ? 1 : 20;
    if (!['x', 'y', 'w', 'h'].every(key => Number.isFinite(n[key])) || n.x < 0 || n.y < 0 || n.w < min || n.h < min ||
        n.x + n.w > width + 0.001 || n.y + n.h > height + 0.001) fail('畫布物件位置／大小無效。');
    const node = { id: n.id, kind: n.kind, x: n.x, y: n.y, w: n.w, h: n.h };
    if (n.kind === 'image') {
      node.name = phcepCanvasName(n.name);
      if (['image/png', 'image/jpeg'].indexOf(n.mimeType) === -1 || typeof n.base64 !== 'string' ||
          !/^[A-Za-z0-9+/]+={0,2}$/.test(n.base64) || n.base64.length % 4) fail('畫布圖片格式無效。');
      const size = n.base64.length / 4 * 3 - (n.base64.endsWith('==') ? 2 : n.base64.endsWith('=') ? 1 : 0);
      bytes += size; images++;
      if (size > L.imageBytes || bytes > L.totalImageBytes || images > L.images) fail('畫布圖片過大或過多（單張 5 MB、總計 25 MB、40 張）。');
      node.mimeType = n.mimeType; node.base64 = n.base64;
      if (n.crop !== undefined && n.crop !== null) {
        const c = n.crop;
        if (!c || !['x', 'y', 'w', 'h'].every(key => Number.isFinite(c[key])) || c.x < 0 || c.y < 0 || c.w < 0.01 || c.h < 0.01 ||
            c.x + c.w > 1.000001 || c.y + c.h > 1.000001) fail('圖片裁切範圍無效。');
        if (c.x > 0 || c.y > 0 || c.w < 1 || c.h < 1) node.crop = { x: c.x, y: c.y, w: c.w, h: c.h };
      }
    } else if (n.kind === 'text') {
      node.name = phcepCanvasName(n.name);
      if (typeof n.text !== 'string' || n.text.length > 12000 || ['doc', 'txt'].indexOf(n.textFormat) === -1) fail('畫布文字無效。');
      node.text = n.text; node.textFormat = n.textFormat;
    } else if (n.kind === 'rich') {
      if (!Array.isArray(n.blocks) || !n.blocks.length || n.blocks.length > L.blocks) fail('文字方塊段落無效。');
      let chars = 0, runs = 0;
      node.fill = phcepCanvasColor(n.fill, true);
      node.blocks = n.blocks.map(b => {
        if (!b || typeof b !== 'object' || !Array.isArray(b.runs)) fail('文字方塊段落無效。');
        const align = b.align === undefined ? 'left' : b.align, list = b.list === undefined ? '' : b.list;
        if (['left', 'center', 'right', 'justify'].indexOf(align) === -1 || ['', 'bullet', 'number', 'check'].indexOf(list) === -1) fail('段落對齊／清單無效。');
        const block = { align, list, runs: [] };
        if (list === 'check') block.checked = b.checked === true;
        b.runs.forEach(r => {
          if (!r || typeof r !== 'object' || typeof r.text !== 'string') fail('文字格式無效。');
          if (!r.text) return;
          chars += r.text.length; runs++;
          if (chars > L.richChars || runs > L.runs) fail('文字方塊超過 20000 字或 2000 個格式片段。');
          const run = { text: r.text };
          ['b', 'i', 'u', 's'].forEach(key => { if (r[key] === true) run[key] = true; });
          if (r.font !== undefined && r.font !== '') { const font = phcepCanvasFont(r.font); if (!font) fail('字型不在允許清單。'); run.font = font; }
          if (r.size !== undefined) { if (!Number.isFinite(r.size) || r.size < 8 || r.size > 96) fail('字級須為 8–96。'); run.size = r.size; }
          const color = phcepCanvasColor(r.color, true), bg = phcepCanvasColor(r.bg, true), link = phcepCanvasLink(r.link);
          if (color) run.color = color;
          if (bg) run.bg = bg;
          if (link) run.link = link;
          block.runs.push(run);
        });
        return block;
      });
    } else if (n.kind === 'shape') {
      if (PHCEP_CANVAS_SHAPES.indexOf(n.shape) === -1 || !Number.isFinite(n.lineWidth) || n.lineWidth < 1 || n.lineWidth > 40) fail('圖形格式無效。');
      Object.assign(node, { shape: n.shape, stroke: phcepCanvasColor(n.stroke), fill: phcepCanvasColor(n.fill, true),
        lineWidth: n.lineWidth, flip: n.flip === true, reverse: n.reverse === true });
    } else if (n.kind === 'table') {
      if (!Array.isArray(n.rows) || !n.rows.length || n.rows.length > L.rows || !Array.isArray(n.rows[0]) ||
          !n.rows[0].length || n.rows[0].length > L.cols || !Number.isFinite(n.fontSize) || n.fontSize < 10 || n.fontSize > 48) fail('表格格式無效。');
      let chars = 0;
      node.rows = n.rows.map(row => {
        if (!Array.isArray(row) || row.length !== n.rows[0].length) fail('表格每列欄數須相同。');
        return row.map(cell => {
          if (typeof cell !== 'string' || cell.length > L.cellChars) fail('表格儲存格無效。');
          chars += cell.length; if (chars > L.tableChars) fail('表格超過 20000 字。');
          return cell;
        });
      });
      node.fontSize = n.fontSize; node.header = n.header === true;
    } else fail('畫布物件類型無效。');
    return node;
  });
  const strokes = value.strokes.map(s => {
    if (!s || typeof s.color !== 'string' || !/^#[0-9a-f]{6}$/i.test(s.color) || !Number.isFinite(s.width) || s.width < 1 || s.width > 40 ||
        !Array.isArray(s.points) || !s.points.length) fail('筆跡格式無效。');
    points += s.points.length;
    if (points > L.points) fail('筆跡超過 50000 點。');
    s.points.forEach(p => {
      if (!Array.isArray(p) || p.length !== 2 || !p.every(Number.isFinite) || p[0] < 0 || p[1] < 0 || p[0] > width || p[1] > height) fail('筆跡座標無效。');
    });
    return { color: s.color.toLowerCase(), width: s.width, points: s.points.map(p => [p[0], p[1]]) };
  });
  return { format: 'phcep-canvas', version: 2, width, height, nodes, strokes };
}
