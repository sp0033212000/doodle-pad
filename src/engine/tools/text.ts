import type { App, Point, TextAlign, TextStyle, Tool } from '../types';
import type { TextObjectData } from '../core/history';
import { createCanvas2D, h } from '../utils/dom';
import { labelProps } from '../i18n';
import { TEXT_FONTS, TEXT_SIZE_RANGE } from '../config';

/**
 * 文字工具：在畫布上點一下開啟文字框，上方出現格式列
 * （字型、大小、粗體、斜體、底線、刪除線、對齊、背景填色）。
 * 格式即時套用到文字框；按 Ctrl/⌘+Enter、點畫布其他地方或切換工具時確定。
 * 確定後成為「文字物件」：可拖曳移動、再點一次回到文字框編輯，按「鎖定」才畫進畫布。
 * 格式設定會沿用到下一個文字框。
 */

/** 文字框邊框寬度（canvas px），畫到畫布時要扣掉 */
const BORDER = 1;
const LINE_HEIGHT = 1.2;
/** 格式列的螢幕高度，文字框太靠近上緣時改放到下方 */
const BAR_SPACE = 44;

let box: HTMLDivElement | null = null;
let input: HTMLTextAreaElement | null = null;
let pos: Point | null = null;
let syncBar: (() => void) | null = null;
/** 正在編輯的文字物件 id（null = 新的文字） */
let editingId: number | null = null;
/** 背景填色：新文字用次色，編輯時沿用物件原本的顏色 */
let background = '';

const isActive = () => box?.style.display === 'block';
const styleOf = (app: App) => app.store.get('textStyle');

const familyOf = (st: TextStyle) => TEXT_FONTS[st.font] || getComputedStyle(document.body).fontFamily;
const fontOf = (st: TextStyle) =>
  `${st.italic ? 'italic ' : ''}${st.bold ? 'bold ' : ''}${st.size}px ${familyOf(st)}`;

function decorationOf(st: TextStyle) {
  const parts = [st.underline && 'underline', st.strike && 'line-through'].filter(Boolean);
  return parts.length ? parts.join(' ') : 'none';
}

/** 把格式套用到文字框外觀，並依內容調整大小 */
function applyStyle(app: App) {
  if (!input) return;
  const st = styleOf(app);
  Object.assign(input.style, {
    fontFamily: familyOf(st),
    fontSize: st.size + 'px',
    fontWeight: st.bold ? '700' : '400',
    fontStyle: st.italic ? 'italic' : 'normal',
    textDecoration: decorationOf(st),
    textAlign: st.align,
    background: st.fill ? background : '',
  });
  autosize(app);
}

function autosize(app: App) {
  if (!input) return;
  const st = styleOf(app);
  const { octx } = app.canvas;
  const lines = input.value.split('\n');
  octx.font = fontOf(st);
  const w = Math.max(40, ...lines.map(l => octx.measureText(l).width + 12));
  input.style.width = w + 'px';
  input.style.height = lines.length * st.size * LINE_HEIGHT + 2 * BORDER + 4 + 'px';
}

function setStyle(app: App, patch: Partial<TextStyle>) {
  app.store.set('textStyle', { ...styleOf(app), ...patch });
}

/** 把文字畫成圖片（大小與文字框相同，外觀一致） */
function renderText(data: TextObjectData, boxW: number, boxH: number) {
  const { canvas, ctx } = createCanvas2D(Math.max(1, Math.round(boxW)), Math.max(1, Math.round(boxH)));
  const st = data.style;
  if (st.fill) {
    ctx.fillStyle = data.background;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  ctx.font = fontOf(st);
  ctx.fillStyle = data.color;
  ctx.textBaseline = 'alphabetic';

  const lh = st.size * LINE_HEIGHT;
  const innerW = canvas.width - 2 * BORDER;
  const thickness = Math.max(1, Math.round(st.size / 15));
  data.value.split('\n').forEach((line, i) => {
    const m = ctx.measureText(line);
    // 與 CSS 相同：字放在行高的正中間
    const ascent = m.fontBoundingBoxAscent ?? st.size * 0.8;
    const descent = m.fontBoundingBoxDescent ?? st.size * 0.2;
    const top = BORDER + i * lh;
    const baseline = top + (lh - ascent - descent) / 2 + ascent;
    const offset: Record<TextAlign, number> = {
      left: 0,
      center: (innerW - m.width) / 2,
      right: innerW - m.width,
    };
    const x = BORDER + offset[st.align];
    ctx.fillText(line, x, baseline);
    if (st.underline) ctx.fillRect(x, baseline + Math.max(1, st.size * 0.08), m.width, thickness);
    if (st.strike) ctx.fillRect(x, baseline - st.size * 0.3, m.width, thickness);
  });
  return canvas;
}

function close() {
  // 隱藏前先移開焦點，之後的按鍵（例如 Enter 鎖定）才會交給物件處理
  input?.blur();
  if (box) box.style.display = 'none';
  const id = editingId;
  editingId = null;
  pos = null;
  return id;
}

/** 確定文字框：新增文字物件，或更新正在編輯的物件 */
function commit(app: App, { select = false } = {}) {
  if (!input || !box || !isActive()) return;
  const value = input.value;
  const boxW = input.offsetWidth;
  const boxH = input.offsetHeight;
  const at = pos;
  const data: TextObjectData = {
    value,
    style: { ...styleOf(app) },
    color: input.style.color || app.store.get('primary'),
    background,
  };
  const id = close();

  if (id != null) {
    app.objects.setHidden(id, false);
    if (!value.trim()) return app.objects.remove(id);
    app.history.push();
    app.objects.updateText(id, renderText(data, boxW, boxH), data);
    app.objects.select(select ? id : null);
    return;
  }
  if (!value.trim() || !at) return;
  app.history.push();
  const newId = app.objects.add(renderText(data, boxW, boxH), at, data);
  if (!select) app.objects.select(null);
  return newId;
}

/** 取消：新的文字直接丟掉，編輯中的物件維持原狀 */
function cancel(app: App) {
  const id = close();
  if (id != null) {
    app.objects.setHidden(id, false);
    app.objects.select(id);
  }
}

/** 開啟文字框（新的文字或編輯既有物件） */
function open(app: App, p: Point, value: string, color: string) {
  if (!input || !box) return;
  const el = input;
  pos = p;
  Object.assign(box.style, { display: 'block', left: p.x + 'px', top: p.y + 'px' });
  box.classList.toggle('bar-below', p.y * app.store.get('zoom') < BAR_SPACE);
  el.style.color = color;
  el.value = value;
  syncBar?.();
  applyStyle(app);
  // 立刻取得焦點（按下時已阻止預設行為，焦點不會被搶走），下一輪再確認一次
  const focus = () => {
    if (document.activeElement === el) return;
    el.focus();
    el.setSelectionRange(value.length, value.length);
  };
  focus();
  setTimeout(focus, 0);
}

/** 編輯既有的文字物件 */
function edit(app: App, id: number) {
  app.finishPending();
  const state = app.objects.get(id);
  if (!state?.text) return;
  const { text } = state;
  app.objects.select(null);
  background = text.background;
  app.store.set('textStyle', { ...text.style });
  open(app, { x: state.x, y: state.y }, text.value, text.color);
  editingId = id;
  app.objects.setHidden(id, true);
}

// ---------- 格式列 ----------
function createBar(app: App) {
  const focusInput = () => input?.focus();

  const fontSelect = h(
    'select',
    {
      dataset: { text: 'font' },
      title: labelProps({ title: 'engine.text.font' }).title,
      onChange: (e: Event) => {
        setStyle(app, { font: (e.target as HTMLSelectElement).value });
        focusInput();
      },
    },
    Object.keys(TEXT_FONTS).map(key => {
      const l = labelProps({ text: `engine.text.fonts.${key}` });
      return h('option', { value: key, dataset: l.dataset }, l.text);
    }),
  );

  const sizeInput = h('input', {
    type: 'number',
    class: 'text-size',
    min: TEXT_SIZE_RANGE.min,
    max: TEXT_SIZE_RANGE.max,
    dataset: { text: 'size' },
    title: labelProps({ title: 'engine.text.size' }).title,
    onInput: (e: Event) => {
      const v = Math.round(Number((e.target as HTMLInputElement).value));
      if (v >= TEXT_SIZE_RANGE.min && v <= TEXT_SIZE_RANGE.max) setStyle(app, { size: v });
    },
    onChange: () => syncBar?.(), // 超出範圍時改回實際使用的值
    onKeydown: (e: KeyboardEvent) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        syncBar?.();
        focusInput();
      }
    },
  });

  type Toggle = 'bold' | 'italic' | 'underline' | 'strike' | 'fill';
  const toggle = (key: Toggle, label: string, cls = '') => {
    const l = labelProps({ title: `engine.text.${key}` });
    return h(
      'button',
      {
        class: `obj-btn text-toggle ${cls}`,
        title: l.title,
        dataset: { text: key, ...l.dataset },
        onClick: () => {
          setStyle(app, { [key]: !styleOf(app)[key] });
          focusInput();
        },
      },
      label,
    );
  };
  const toggles = [
    toggle('bold', 'B', 't-bold'),
    toggle('italic', 'I', 't-italic'),
    toggle('underline', 'U', 't-underline'),
    toggle('strike', 'S', 't-strike'),
  ];

  const alignSelect = h(
    'select',
    {
      dataset: { text: 'align' },
      title: labelProps({ title: 'engine.text.align' }).title,
      onChange: (e: Event) => {
        setStyle(app, { align: (e.target as HTMLSelectElement).value as TextAlign });
        focusInput();
      },
    },
    (['left', 'center', 'right'] as const).map(a => {
      const l = labelProps({ text: `engine.text.aligns.${a}` });
      return h('option', { value: a, dataset: l.dataset }, l.text);
    }),
  );

  const fillLabel = labelProps({ icon: '🎨', text: 'engine.text.fillLabel', title: 'engine.text.fill' });
  const fillBtn = h(
    'button',
    {
      class: 'obj-btn text-toggle',
      title: fillLabel.title,
      dataset: { text: 'fill', ...fillLabel.dataset },
      onClick: () => {
        setStyle(app, { fill: !styleOf(app).fill });
        focusInput();
      },
    },
    fillLabel.text,
  );

  syncBar = () => {
    const st = styleOf(app);
    fontSelect.value = st.font;
    sizeInput.value = String(st.size);
    alignSelect.value = st.align;
    for (const btn of [...toggles, fillBtn]) {
      const on = !!st[btn.dataset.text as Toggle];
      btn.classList.toggle('active', on);
      btn.setAttribute('aria-pressed', String(on));
    }
  };

  return h(
    'div',
    {
      class: 'text-bar',
      onPointerdown: (e: Event) => e.stopPropagation(),
      // 在格式列打字不觸發快捷鍵
      onKeydown: (e: Event) => e.stopPropagation(),
    },
    fontSelect,
    sizeInput,
    ...toggles,
    alignSelect,
    fillBtn,
  );
}

const text: Tool = {
  id: 'text',
  name: '文字',
  icon: '🔤',
  key: 't',
  cursor: 'text',
  oneShot: true,
  modifiesCanvas: false, // 在 commit 時才記錄復原點

  init(app) {
    const el = h('textarea', { class: 'text-input', spellcheck: 'false' });
    input = el;
    box = h('div', { class: 'text-box' }, createBar(app), el);
    app.canvas.holder.append(box);
    el.addEventListener('input', () => autosize(app));
    el.addEventListener('keydown', e => {
      if (e.key === 'Escape') cancel(app);
      if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) commit(app, { select: true });
      e.stopPropagation(); // 輸入文字時不觸發快捷鍵
    });
    app.store.on('primary', c => {
      if (isActive()) el.style.color = c;
    });
    app.store.on('secondary', c => {
      if (!isActive()) return;
      background = c;
      applyStyle(app);
    });
    app.store.on('textStyle', () => {
      syncBar?.();
      if (isActive()) applyStyle(app);
    });
    app.addPending(() => commit(app));
    app.objects.onEditText(id => edit(app, id));
  },

  onDown(app, p) {
    editingId = null;
    background = app.store.get('secondary');
    open(app, p, '', app.store.get('primary'));
  },
};

export default text;
