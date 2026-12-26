// الخريطة السريعة: رسمة جسم فيكتور، ذكر أو أنثى، وكل منطقة فيها زرار.
// من قدام: يمين المريض على شمال الصورة، ومن ورا العكس. لون المنطقة تحت طبقات الضل، فالرسمة بتفضل باينة.
import { useState } from 'react';
import { ART } from './bodyArt.js';
import { ZONES, sideName, zoneName, T } from './catalog.js';

const SHADE = [0.07, 0.085, 0.1, 0.13];
const scoreFill = (s) => (s >= 7 ? '#c2271f' : s >= 4 ? '#d07a12' : '#e07a54');

function Figure({ art, v, pains, open, onPick, disabled, onHover }) {
  const front = v === 'front';
  const zones = ZONES[v].flatMap(([key, , , two]) => (two ? ['l', 'r'] : ['']).map((pos) => {
    const side = !pos ? '' : front === (pos === 'l') ? 'R' : 'L';
    return { key, side, d: art.zones[pos ? `${key}:${pos}` : key], hit: pains.find((p) => p.zone === key && (p.side || '') === side), name: [zoneName(key), sideName(side)].filter(Boolean).join(' ') };
  }));
  return (
    <figure className="flex-1 min-w-[140px] max-w-[250px] ltr lg:h-full lg:min-h-0 lg:flex lg:flex-col">
      <figcaption className="text-label-s title text-center mb-1">{front ? T('Front', 'من قدام') : T('Back', 'من ورا')}</figcaption>
      <div className="flex justify-between text-caption muted px-2"><span>{front ? T('Right', 'يمين') : T('Left', 'شمال')}</span><span>{front ? T('Left', 'شمال') : T('Right', 'يمين')}</span></div>
      <svg viewBox={`0 0 ${art.w} 1200`} className="w-full h-auto body-art lg:flex-1 lg:min-h-0">
        <g aria-hidden="true" pointerEvents="none">
          {art.ear && <path d={art.ear} className="ba-ear" />}
          <path d={art.body} className="ba-skin" />
          <path d={art.cloth} className="ba-cloth" /><path d={art.band} className="ba-band" />
          {zones.filter((z) => z.hit).map((z) => <path key={z.key + z.side} d={z.d} fill={scoreFill(z.hit.score || 0)} />)}
          {art.shade.map((d, i) => <path key={i} d={d} fill="#1f3a52" fillOpacity={SHADE[i]} fillRule="evenodd" />)}
          <path d={art.light} fill="#fff" className="ba-light" fillRule="evenodd" />
          <path d={art.body} className="ba-line" />
          <path d={art.hair} className="ba-hair" />{art.bun && <path d={art.bun} className="ba-bun" />}
          {art.face && <><path d={art.eye} className="ba-eye" /><path d={art.face} className="ba-face" /></>}
        </g>
        {zones.map((z) => {
          const pick = () => !disabled && onPick(z.key, z.side);
          return (
            <path key={z.key + z.side} d={z.d} role="button" tabIndex={disabled ? -1 : 0} aria-label={z.name} aria-pressed={!!z.hit} aria-disabled={disabled || undefined}
              className={`ba-zone ${disabled ? '' : 'cursor-pointer ba-live'} ${z.key === 'groin' ? 'ba-quiet' : ''} ${z.hit && open === `${z.key}-${z.side}` ? 'ba-open' : ''}`}
              onClick={pick} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(); } }}
              onPointerEnter={() => onHover(z.name)} onPointerLeave={() => onHover('')} onFocus={() => onHover(z.name)} onBlur={() => onHover('')} />
          );
        })}
      </svg>
    </figure>
  );
}

export default function BodyMap({ pains = [], open, onPick, disabled, sex = 'm' }) {
  const [name, setName] = useState('');
  return (
    <div className="lg:flex-1 lg:min-h-0 lg:flex lg:flex-col">
      <div className="flex justify-center gap-3 sm:gap-5 lg:flex-1 lg:min-h-0">
        {['front', 'back'].map((v) => <Figure key={v} v={v} art={ART[sex][v]} pains={pains} open={open} onPick={onPick} disabled={disabled} onHover={setName} />)}
      </div>
      <p className="text-label-s title text-center h-5 mt-2" aria-hidden="true">{name}</p>
    </div>
  );
}
