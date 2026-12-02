import { memo, useEffect, useRef, type CSSProperties } from 'react';
import { motion } from 'motion/react';
import { ChevronRight } from 'lucide-react';

const part = '/assets/intro/';
const stage = { width: 407, height: 292 };
const bed = {
  width: stage.width * .65,
  height: stage.width * .65 * 111 / 369,
  top: stage.height * .42,
  angle: -30,
};
const pivot = { x: bed.width * .07, y: bed.height * .88 };
const lip = { x: -.01, y: .26 };
const cargoSeat = .45;
const stop = .145;
const angle = bed.angle * Math.PI / 180;

function onRaisedBed(x: number, y: number) {
  const horizontal = x - pivot.x;
  const vertical = y - pivot.y;
  return {
    x: pivot.x + horizontal * Math.cos(angle) - vertical * Math.sin(angle),
    y: bed.top + pivot.y + horizontal * Math.sin(angle) + vertical * Math.cos(angle),
  };
}

const lipAtRelease = onRaisedBed(bed.width * lip.x, bed.height * lip.y);
const sceneStyle = {
  '--stop': stop * 100 + '%',
  '--bed-width': bed.width / stage.width * 100 + '%',
  '--bed-top': bed.top / stage.height * 100 + '%',
  '--tip-angle': bed.angle + 'deg',
  '--lip-local-x': lip.x * 100 + '%',
  '--lip-local-y': lip.y * 100 + '%',
  '--lip-stage-x': (stop + lipAtRelease.x / stage.width) * 100 + '%',
  '--lip-stage-y': lipAtRelease.y / stage.height * 100 + '%',
} as CSSProperties;

const gifts = [
  { color: 'red', cargoX: 9, stack: 2, size: 12, travel: -10, ground: 98, turn: -38 },
  { color: 'green', cargoX: 23, stack: 3, size: 10, travel: -4, ground: 93, turn: 8 },
  { color: 'cream', cargoX: 16, stack: 31, size: 9, travel: -13.6, ground: 95, turn: -16 },
  { color: 'berry', cargoX: 36, stack: 8, size: 12, travel: 1, ground: 98, turn: 14 },
  { color: 'gold', cargoX: 45, stack: 34, size: 10, travel: -9, ground: 89, turn: -8 },
  { color: 'green', cargoX: 52, stack: 13, size: 11, travel: -14.5, ground: 94, turn: -22 },
  { color: 'red', cargoX: 64, stack: 26, size: 10, travel: -4, ground: 100, turn: -10 },
  { color: 'cream', cargoX: 67, stack: 5, size: 11, travel: -11, ground: 98, turn: 17 },
  { color: 'berry', cargoX: 76, stack: 11, size: 9, travel: -1, ground: 89, turn: 25 },
].map((gift, index) => {
  const release = 3.28 + index * .115;
  const slide = .22 + index * .045;
  return {
    src: part + 'gift-' + gift.color + '.webp',
    cargoStyle: {
      '--cargo-x': gift.cargoX + '%',
      '--cargo-y': (cargoSeat * 100 - gift.stack) + '%',
      '--cargo-size': gift.size / .65 + '%',
      '--slide': slide + 's',
      '--slide-start': release - slide + 's',
    } as CSSProperties,
    spillStyle: {
      '--spill-size': gift.size + '%',
      '--release': release + 's',
      '--travel': gift.travel + 'cqw',
      '--drop': (gift.ground * stage.height / 100 - lipAtRelease.y) * 100 / stage.width + 'cqw',
      '--turn': gift.turn + 'deg',
    } as CSSProperties,
  };
});

const snow = Array.from({ length: 32 }, (_, index) => ({
  left: (index * 37.77) % 100 + '%',
  width: 2 + index % 4,
  height: 2 + index % 4,
  animationDuration: 3.1 + (index * 0.53) % 5 + 's',
  animationDelay: -(index * 0.47) % 8 + 's',
}));

const pageSnow = Array.from({ length: 28 }, (_, index) => {
  const size = 1.5 + index % 5 * .5;
  const duration = 13 + index * 2.71 % 12;
  return {
    left: (index * 37.77 + 3) % 100 + '%',
    width: size,
    height: size,
    opacity: .3 + index % 5 * .05,
    animationDuration: duration + 's',
    animationDelay: -duration * ((index * .618 + .15) % 1) + 's',
    '--snow-drift': (index % 2 ? -1 : 1) * (12 + index % 6 * 5) + 'px',
  } as CSSProperties;
});

export const Snow = memo(function Snow({ ambient = false }: { ambient?: boolean }) {
  return <div className={ambient ? 'snow page-snow' : 'snow'} aria-hidden="true">
    {(ambient ? pageSnow : snow).map((style, index) => <i key={index} style={style} />)}
  </div>;
});

export default function Intro({ finish, title }: { finish: () => void; title: string }) {
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const timer = window.setTimeout(finish, 11500);
    button.current?.focus();
    const backdrop = new Image();
    backdrop.onerror = finish;
    backdrop.src = matchMedia('(max-width: 700px)').matches ? '/assets/backgrounds/intro-mobile.webp' : '/assets/backgrounds/intro.webp';
    const media = matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = () => { if (media.matches) finish(); };
    media.addEventListener('change', onChange);
    return () => { backdrop.onerror = null; clearTimeout(timer); media.removeEventListener('change', onChange); };
  }, [finish]);

  return <motion.div className="intro" role="dialog" aria-modal="true" aria-label="Вступительная заставка"
    initial={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.45 }}
    onKeyDown={event => {
      if (event.key === 'Escape') finish();
      if (event.key === 'Tab') event.preventDefault();
    }}>
    <Snow />
    <div className="intro-caption" onAnimationEnd={finish}><h2>{title}</h2><p>Новогодняя игра с подарками</p></div>
    <div className="intro-stage" style={sceneStyle} aria-hidden="true">
      <div className="truck">
        <div className="truck-shadow" />
        <div className="truck-lift" />
        <div className="truck-bed">
          {gifts.map((gift, index) => <img className="cargo-gift" key={index} src={gift.src} style={gift.cargoStyle} alt="" onError={finish} />)}
          <img className="bed-image" src={part + 'bed-lettered.webp'} alt="" onError={finish} />
        </div>
        <img className="truck-chassis" src={part + 'chassis.webp'} alt="" onError={finish} />
      </div>
      {gifts.map((gift, index) => <img className="falling-gift" key={index} src={gift.src} style={gift.spillStyle} alt="" onError={finish} />)}
    </div>
    <button className="skip" ref={button} onClick={finish}>Пропустить <ChevronRight size={16} aria-hidden="true" /></button>
  </motion.div>;
}
