// نموذج الجسم ثلاثي الأبعاد: كل عضلة وعظمة وغضروف ورباط قطعة لوحدها تتختار بالاسم.
//
// الهندسة من BodyParts3D (CC BY 4.0) بعد تصغيرها. أربطة المفاصل والغضاريف الهلالية مش موجودة هناك،
// فمرسومة هنا بين نقط اتصالها على العظم: مكانها صح تقريبًا، وشكلها تخطيطي. ملف المصدر: public/anatomy/ATTRIBUTION.md
//
// بيتحمّل لما حد يفتحه بس، وبيرسم لما حاجة تتغير بس، فالجهاز ما بيسخنش.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Search, Layers, EyeOff, Undo2, Plus, Check } from 'lucide-react';
import { WebGLRenderer, Scene, PerspectiveCamera, HemisphereLight, DirectionalLight, BufferGeometry, BufferAttribute, Mesh, MeshStandardMaterial, Raycaster, Vector2, Vector3 } from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { getLang } from '../lib/i18n.js';
import { searchKey } from '../lib/format.js';
import { REGIONS, nm, regionName, sideName, T } from './catalog.js';

export const MODEL_VERSION = '2';
const url = (f) => `${import.meta.env.BASE_URL}anatomy/${f}?v=${MODEL_VERSION}`;
const COLOR = { m: 0xb65a4e, b: 0xe9dfc8, d: 0x8fb3c4, l: 0xf0c64a };
const KIND = { m: ['Muscle', 'عضلة'], b: ['Bone', 'عظم'], d: ['Disc', 'غضروف'], l: ['Ligament', 'رباط أو غضروف'] };
// كل منطقة: القطعة اللي الكاميرا تروح لها، والمسافة بالمتر
const FOCUS = { knee: ['patella', 0.2, -0.02], ankle: ['talus', 0.2, -0.01], hip: ['femur', 0.3, 0, 1], shoulder: ['humerus', 0.27, 0, 1], elbow: ['ulna', 0.2, 0, 1], wrist: ['lunate', 0.19, -0.01], neck: ['fifth_cervical_vertebra', 0.24, 0], back: ['third_lumbar_vertebra', 0.34, 0] };

let cache; // النموذج بيتقرا مرة واحدة في الزيارة
function loadModel() {
  cache ||= Promise.all([fetch(url('body.json')).then((r) => { if (!r.ok) throw new Error('model'); return r.json(); }), fetch(url('body.bin')).then((r) => { if (!r.ok) throw new Error('model'); return r.arrayBuffer(); })])
    .then(([meta, bin]) => ({ meta, bin })).catch((e) => { cache = null; throw e; });
  return cache;
}

// الأنثى نفس القطع ونفس الأسامي، بس بأماكن نقط تانية، فبينزل لها ملف واحد زيادة وقت ما حد يختارها
let femaleCache;
function loadBody(sex, m) {
  if (sex !== 'f') return Promise.resolve({ ...m.meta, bin: m.bin });
  femaleCache ||= fetch(url('body-f.bin')).then((r) => { if (!r.ok) throw new Error('model'); return r.arrayBuffer(); }).catch((e) => { femaleCache = null; throw e; });
  return femaleCache.then((bin) => ({ ...m.meta.female, bin }));
}
function place(g, p, body) {
  const q = new Uint16Array(body.bin, p.v * 6, p.n * 3); const pos = g.attributes.position.array;
  for (let i = 0; i < q.length; i++) pos[i] = q[i] * body.scale + body.origin[i % 3];
  g.attributes.position.needsUpdate = true; g.computeVertexNormals(); g.computeBoundingBox(); g.computeBoundingSphere();
}

export class Stage {
  constructor(el, { meta, bin }, body, onPick) {
    this.el = el; this.onPick = onPick; this.level = 0; this.hidden = new Set(); this.marks = {}; this.sel = null; this.ghost = false;
    this.r = new WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    this.r.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    el.appendChild(this.r.domElement);
    this.r.domElement.style.cssText = 'display:block;width:100%;height:100%;touch-action:none;outline:none';
    this.scene = new Scene(); this.cam = new PerspectiveCamera(32, 1, 0.01, 20);
    this.scene.add(new HemisphereLight(0xffffff, 0x8d8478, 1.9));
    const sun = new DirectionalLight(0xffffff, 2.1); sun.position.set(0.4, 0.7, 1); this.cam.add(sun); this.scene.add(this.cam);
    this.parts = meta.parts.map((p) => {
      const g = new BufferGeometry();
      g.setAttribute('position', new BufferAttribute(new Float32Array(p.n * 3), 3)); g.setIndex(new BufferAttribute(new Uint16Array(bin, meta.indexAt + p.i * 2, p.m), 1)); place(g, p, body);
      const mesh = new Mesh(g, new MeshStandardMaterial({ color: COLOR[p.t], roughness: 0.72 })); mesh.userData = p; this.scene.add(mesh);
      return mesh;
    });
    this.byKey = Object.fromEntries(this.parts.map((m) => [`${m.userData.k}|${m.userData.s}`, m]));
    this.ctl = new OrbitControls(this.cam, this.r.domElement); this.ctl.enableDamping = false; this.ctl.minDistance = 0.12; this.ctl.maxDistance = 5; this.ctl.addEventListener('change', () => this.draw());
    this.ray = new Raycaster();
    const dom = this.r.domElement; let down = null;
    dom.addEventListener('pointerdown', (e) => { down = e.isPrimary ? [e.clientX, e.clientY] : null; });
    dom.addEventListener('pointerup', (e) => { if (down && Math.hypot(e.clientX - down[0], e.clientY - down[1]) < 7) this.onPick(this.hit(e)); down = null; });
    this.ro = new ResizeObserver(() => this.resize()); this.ro.observe(el); this.resize(); this.view('front'); this.paint();
  }

  setBody(body) { this.parts.forEach((m) => place(m.geometry, m.userData, body)); this.draw(); }
  hit(e) {
    const b = this.r.domElement.getBoundingClientRect();
    this.ray.setFromCamera(new Vector2(((e.clientX - b.left) / b.width) * 2 - 1, -((e.clientY - b.top) / b.height) * 2 + 1), this.cam);
    return this.ray.intersectObjects(this.parts.filter((m) => m.visible), false)[0]?.object.userData || null;
  }
  resize() { const w = this.el.clientWidth || 1; const h = this.el.clientHeight || 1; this.r.setSize(w, h, false); this.cam.aspect = w / h; this.cam.updateProjectionMatrix(); this.draw(); }
  // من مكان ما الكاميرا بتبص دلوقتي، أو من جهة محددة
  view(dir, target, dist) {
    const V = { front: [0, 0.03, 1], back: [0, 0.03, -1], right: [-1, 0.03, 0], left: [1, 0.03, 0] };
    const c = target || (dir && this.ctl.target.lengthSq() ? this.ctl.target.clone() : new Vector3(0, 0.86, 0));
    const d = dist || (target || this.cam.position.lengthSq() ? this.cam.position.distanceTo(this.ctl.target) : 0) || 3.35;
    const v = dir ? new Vector3(...V[dir]) : this.cam.position.clone().sub(this.ctl.target).normalize();
    this.ctl.target.copy(c); this.cam.position.copy(c).add(v.normalize().multiplyScalar(d / Math.min(1, Math.max(0.55, this.cam.aspect * 1.35)))); this.cam.lookAt(c); this.ctl.update(); this.draw();
  }
  whole(dir = 'front') { this.view(dir, new Vector3(0, 0.86, 0), 3.35); }
  region(reg, side) {
    const [k, size, dy, top] = FOCUS[reg]; const m = this.byKey[`${k}|${side || 'R'}`] || this.byKey[`${k}|`]; if (!m) return;
    const b = m.geometry.boundingBox; const c = b.getCenter(new Vector3()); if (top) c.y = b.max.y - 0.02;
    c.y += dy; this.view(['neck', 'back'].includes(reg) ? 'back' : 'front', c, size * 2.9);
  }
  goTo(p) { const m = this.byKey[`${p.k}|${p.s}`]; const b = m.geometry.boundingBox; const s = b.getSize(new Vector3()).length(); this.view(null, b.getCenter(new Vector3()), Math.max(0.35, s * 2.4)); }
  /** 0 كل العضلات · 1 و2 أعمق · 3 أربطة وعظام · 4 عظام بس */
  paint() {
    for (const m of this.parts) {
      const p = m.userData; const id = `${p.k}|${p.s}`; const on = this.sel === id; const mark = this.marks[id];
      m.visible = !this.hidden.has(id) && (p.t === 'm' ? this.level < 3 && p.d >= this.level : p.t === 'l' ? this.level < 4 : true);
      if (on || (mark && !this.hidden.has(id))) m.visible = true;
      m.material.color.setHex(on ? 0x1565a8 : mark || COLOR[p.t]); m.material.emissive.setHex(on ? 0x0b3a66 : 0);
      // اللي اتختار بالبحث ممكن يكون مدفون: الباقي بيبقى شفاف عشان يبان في مكانه
      const fade = this.ghost && !on; if (m.material.transparent !== this.ghost) { m.material.transparent = this.ghost; m.material.needsUpdate = true; }
      m.material.opacity = fade ? (p.t === 'b' ? 0.32 : 0.1) : 1; m.material.depthWrite = !fade; m.material.depthTest = !(this.ghost && on); m.renderOrder = on ? 1 : 0;
    }
    this.draw();
  }
  draw() { if (!this.dead) this.r.render(this.scene, this.cam); }
  destroy() { this.dead = true; this.ro.disconnect(); this.ctl.dispose(); this.parts.forEach((m) => { m.geometry.dispose(); m.material.dispose(); }); this.r.dispose(); this.r.forceContextLoss(); this.r.domElement.remove(); }
}
const LEVELS = [['Surface', 'السطح'], ['Deeper', 'أعمق'], ['Deepest', 'الأعمق'], ['Ligaments', 'الأربطة'], ['Bones', 'العظام']];
const scoreColor = (s) => (s >= 7 ? 0xd01f14 : s >= 4 ? 0xe07b00 : 0xff6a3d);
const btn = (on) => `chip h-9 px-3 border shrink-0 ${on ? 'chip-brand border-brand-600' : 'bg-white dark:bg-night-elevated line title'}`;

export default function Body3D({ sex = 'm', pains = [], onMark, onRegion, regionGuess, region, side, disabled, onFail }) {
  const box = useRef(null); const stage = useRef(null); const shown = useRef(null);
  const [noBody, setNoBody] = useState(false);
  const [parts, setParts] = useState(null); const [sel, setSel] = useState(null); const [ghost, setGhost] = useState(false);
  const [level, setLevel] = useState(0); const [hidden, setHidden] = useState([]); const [q, setQ] = useState(''); const [focus, setFocus] = useState(region || '');
  const marked = useMemo(() => Object.fromEntries(pains.filter((p) => p.struct).map((p) => [`${p.struct}|${p.side || ''}`, scoreColor(p.score || 0)])), [pains]);
  const pick = useCallback((p) => { setSel(p); setGhost(false); }, []);
  useEffect(() => {
    let live = true;
    loadModel().then(async (m) => {
      const body = await loadBody(sex, m).catch(() => { setNoBody(true); return loadBody('m', m); });
      if (!live || !box.current) return;
      try { stage.current = new Stage(box.current, m, body, pick); shown.current = sex; } catch { onFail?.('webgl'); return; }
      if (region) stage.current.region(region, side === 'L' ? 'L' : 'R');
      if (import.meta.env.DEV) window.__stage = stage.current;
      setParts(m.meta.parts);
    }).catch(() => live && onFail?.('load'));
    return () => { live = false; stage.current?.destroy(); stage.current = null; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // تغيير ذكر/أنثى: نفس الاختيار ونفس الزاوية، الجسم بس اللي بيتغير
  useEffect(() => {
    if (!parts || shown.current === sex) return undefined;
    let live = true;
    loadModel().then((m) => loadBody(sex, m)).then((body) => {
      const s = stage.current; if (!live || !s) return;
      setNoBody(false); shown.current = sex; s.setBody(body);
      if (sel) s.goTo(sel); else if (focus) s.region(focus, side === 'L' ? 'L' : 'R'); else s.whole(null);
    }).catch(() => live && setNoBody(true));
    return () => { live = false; };
  }, [sex, parts]); // eslint-disable-line react-hooks/exhaustive-deps
  // المنطقة اتغيّرت من بره (الأساسيات أو نقل من تقييم قديم): الكاميرا تروح لها
  useEffect(() => {
    if (!parts || !region || region === focus) return;
    setFocus(region); stage.current?.region(region, side === 'L' ? 'L' : 'R');
  }, [region, parts]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const s = stage.current; if (!s) return;
    s.level = level; s.ghost = ghost && !!sel; s.hidden = new Set(hidden); s.marks = marked; s.sel = sel && `${sel.k}|${sel.s}`; s.paint();
  }, [level, hidden, marked, sel, parts, ghost]);

  const found = useMemo(() => { const s = searchKey(q).trim(); return !s || !parts ? [] : parts.filter((p) => searchKey(`${p.en} ${p.ar}`).includes(s)).slice(0, 14); }, [q, parts]);
  const has = sel && marked[`${sel.k}|${sel.s}`] !== undefined;
  const label = (p) => [T(p.en, p.ar), sideName(p.s)].filter(Boolean).join(' · ');
  return (
    <div className="space-y-3">
      <div className="tabs-scroll flex gap-1.5 overflow-x-auto">
        <button type="button" className={btn(!focus)} onClick={() => { setFocus(''); stage.current?.whole(); }}>{T('Whole body', 'الجسم كله')}</button>
        {REGIONS.map((r) => <button key={r[0]} type="button" className={btn(focus === r[0])} aria-pressed={focus === r[0]} onClick={() => { setFocus(r[0]); stage.current?.region(r[0], side === 'L' ? 'L' : 'R'); if ((!region || regionGuess) && !disabled) onRegion?.(r[0]); }}>{nm(r)}</button>)}
      </div>
      {/* أول منطقة الأخصائي يختارها بتتسجل لوحدها، حتى لو الملف كان مقترح غيرها. بعد كده التنقل فرجة بس، والتغيير بضغطة مقصودة */}
      {onRegion && !disabled && region && focus && focus !== region && <p role="note" className="rounded-field bg-warn-50 text-warn-700 dark:bg-[#3a2e12] dark:text-warn-100 px-3 py-2 text-body-s">{T(`This assessment is for: ${regionName(region)}.`, `التقييم متسجل على: ${regionName(region)}.`)} <button type="button" className="btn-secondary btn-sm ms-1" onClick={() => onRegion(focus)}>{T(`Make it ${regionName(focus)}`, `خليه ${regionName(focus)}`)}</button></p>}
      <div className="relative rounded-field border line overflow-hidden bg-white dark:bg-night-elevated ltr">
        <div ref={box} className="w-full h-[52vh] min-h-[340px] max-h-[620px]" role="img" aria-label={T('3D body model. Use the search box to choose by name.', 'نموذج الجسم. تقدر تختار بالاسم من خانة البحث.')} />
        {!parts && <div className="absolute inset-0 grid place-items-center muted text-body-s" role="status">{T('Loading the model…', 'النموذج بيتحمّل…')}</div>}
        <div className="absolute top-2 left-2 flex flex-col gap-1.5">
          {[['front', 'Front', 'قدام'], ['back', 'Back', 'ورا'], ['right', 'Right', 'يمين'], ['left', 'Left', 'شمال']].map((v) => <button key={v[0]} type="button" className="chip h-8 px-2.5 bg-white/90 dark:bg-night-bg/90 border line title" onClick={() => stage.current?.view(v[0])}>{T(v[1], v[2])}</button>)}
        </div>
        {/* الاسم و«علّمها» فوق المجسم، عشان ما حدش ينزل يدوّر عليهم */}
        <div className="absolute top-2 right-2 left-[5.5rem] flex justify-end pointer-events-none" aria-live="polite">
          {sel ? (
            <div dir={getLang() === 'ar' ? 'rtl' : 'ltr'} data-picked className="pointer-events-auto rounded-field border line bg-white/95 dark:bg-night-bg/95 shadow-card p-2 flex flex-wrap items-center gap-2 max-w-full">
              <div className="min-w-0"><div className="text-label title">{label(sel)}</div><div className="text-caption muted">{T(...KIND[sel.t])} · <bdi>{T(sel.ar, sel.en)}</bdi></div></div>
              <span className="flex items-center gap-1">
                {!disabled && <button type="button" className="btn-primary btn-sm" disabled={has} onClick={() => onMark(sel)}>{has ? <Check size={15} /> : <Plus size={15} />}{has ? T('Marked', 'متعلّمة') : T('Mark it', 'علّمها')}</button>}
                <button type="button" className="btn-ghost btn-icon" aria-pressed={ghost} title={ghost ? T('Solid', 'رجّع الباقي') : T('See through', 'شفّاف')} aria-label={ghost ? T('Solid', 'رجّع الباقي') : T('See through', 'شفّاف')} onClick={() => setGhost(!ghost)}><Layers size={16} /></button>
                <button type="button" className="btn-ghost btn-icon" title={T('Hide, show what is under', 'اخفيها وشوف اللي تحتها')} aria-label={T('Hide, show what is under', 'اخفيها وشوف اللي تحتها')} onClick={() => { setHidden([...hidden, `${sel.k}|${sel.s}`]); setSel(null); }}><EyeOff size={16} /></button>
              </span>
            </div>
          ) : parts && <span className="chip bg-white/90 dark:bg-night-bg/90 border line muted" dir="auto">{T('Tap any part to see its name.', 'اضغط على أي جزء عشان يظهر اسمه.')}</span>}
        </div>
      </div>
      <div className="relative">
        <Search size={16} className="absolute top-3.5 start-3 muted" aria-hidden="true" />
        <input className="field !ps-9" value={q} onChange={(e) => setQ(e.target.value)} placeholder={T('Search a muscle, bone or ligament', 'ابحث عن عضلة أو عظمة أو رباط')} aria-label={T('Search a muscle, bone or ligament', 'ابحث عن عضلة أو عظمة أو رباط')} />
        {found.length > 0 && (
          <ul className="absolute z-20 inset-x-0 top-full mt-1 panel shadow-lifted max-h-64 overflow-y-auto divide-y line">
            {found.map((p) => <li key={`${p.k}${p.s}`}><button type="button" className="w-full text-start px-3 py-2 hover:bg-brand-50 dark:hover:bg-night-elevated" onClick={() => { setSel(p); setGhost(true); setQ(''); stage.current?.goTo(p); }}>
              <span className="text-body-s title">{label(p)}</span> <span className="text-caption muted"><bdi>{T(p.ar, p.en)}</bdi></span></button></li>)}
          </ul>
        )}
      </div>
      {noBody && <p className="chip chip-warn whitespace-normal">{T('The female model needs a connection the first time it is opened, so the male one is shown.', 'نموذج الأنثى محتاج نت أول مرة يتفتح، فاللي ظاهر دلوقتي نموذج الذكر.')}</p>}
      <p className="text-caption muted">{T('Drag to turn, scroll or pinch to zoom, tap to choose.', 'اسحب عشان تلف، وقرّب بالعجلة أو بصباعين، واضغط عشان تختار.')}</p>
      <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label={T('Depth', 'العمق')}>
        <span className="text-label-s muted me-1">{T('Depth', 'العمق')}</span>
        {LEVELS.map((l, i) => <button key={l[0]} type="button" aria-pressed={level === i} className={btn(level === i)} onClick={() => setLevel(i)}>{T(l[0], l[1])}</button>)}
        {hidden.length > 0 && <button type="button" className="btn-ghost btn-sm" onClick={() => setHidden(hidden.slice(0, -1))}><Undo2 size={14} />{T('Bring back the last', 'رجّع آخر واحدة')}</button>}
      </div>
      <p className="text-caption muted">{T('Joint ligaments and menisci are schematic. Model: ', 'أربطة المفاصل والغضاريف الهلالية رسم تخطيطي. النموذج: ')}<a className="underline" href="https://dbarchive.biosciencedbc.jp/en/bodyparts3d/lic.html" target="_blank" rel="noopener noreferrer"><bdi>BodyParts3D, © The Database Center for Life Science, CC BY 4.0</bdi></a>
        {sex === 'f' && <>{T('. Shaped on a female skeleton from ', '. ومضبوط على هيكل أنثى من ')}<a className="underline" href="https://humanatlas.io/3d-reference-library" target="_blank" rel="noopener noreferrer"><bdi>Human Reference Atlas, HuBMAP, CC BY 4.0</bdi></a>{T('; muscle size is estimated.', '، وحجم العضلات تقديري.')}</>}</p>
    </div>
  );
}
