// How a spider holds a wheel. Pure maths, no graphics.
// Two steel fingers reach under the tire, fore and aft, and cradle it for lifting. Nothing is ever dragged by its wheels: a winch on the car's frame does that.
// Angles are the direction each finger pushes the wheel: 0 = straight up, + = toward the car's tail.
export const FIN = { low: 40, wide: 50, flat: 60, rim: .64, crush: .025, clear: .01, drag: 95, od: .056, id: .026, reach: .33, arm: .04, root: .03, lip: .03, yield: 900e6, goal: 3, roll: 20, ring: .165, eye: 0 /* the leg is rigid, so the pull no longer twists the grip off */ };
// the pickup spider: thicker, and long enough to go under both rear dual tires
export const FINHD = { od: .075, id: .03, reach: .67, arm: .055 };
const D = Math.PI / 180, sect = () => Math.PI * (FIN.od ** 4 - FIN.id ** 4) / (32 * FIN.od);
export const fingerMass = Math.PI / 4 * (FIN.od ** 2 - FIN.id ** 2) * FIN.reach * 7850;
// Space under a low finger: finger bottom above the road, with the tire squashed by the car's weight.
export const lowClear = (r = .33, ang = FIN.low, squash = .025) => (r - squash) - (r + FIN.od / 2) * Math.cos(ang * D) - FIN.od / 2;
// The low fingers swing between 40 and 50 degrees. This is the tightest angle that clears the road (or mud) by 1 cm; ok = false when even 50 is not enough.
export function lowFit(r = .33, mud = 0, squash = .025, max = FIN.wide) { const need = Math.acos(Math.min(1, (r - squash - FIN.od / 2 - FIN.clear - mud) / (r + FIN.od / 2))) / D; return { ang: Math.min(max, Math.max(FIN.low, need)), ok: need <= max }; }
// A flat tire lets the rim down onto crushed rubber (rim taken as 64% of the tire's radius, rubber 2.5 cm thick).
// The low fingers go in wide, up to 60 degrees, then squeeze inward along the road until they sit under the rim, the way a GoJak does.
export function flatFit(r = .33, mud = 0) { const core = r * FIN.rim + FIN.crush, enter = lowFit(r, mud, r - core, FIN.flat), hold = lowFit(core, mud, 0); return { core, enter, hold, ok: enter.ok && hold.ok, stroke: (r + FIN.od / 2) * Math.sin(enter.ang * D) - (core + FIN.od / 2) * Math.sin(hold.ang * D) }; }
// Push needed on each low finger during the squeeze: dragging the loaded tread over the road (grip .8), or lifting the rim, whichever is worse.
export const squeeze = (load, ang) => Math.max(.8 * load / 2, load / 2 * Math.tan(ang * D));
export const GAPMIN = .055;
// F newtons, ang degrees, lat degrees sideways, low/drag = which fingers are closed
export function grip(F, ang, lat = 0, { low = true, drag = true, r = .33, width = .22, at = lowFit(r).ang } = {}) {
  const f = [['front low', at, low], ['back low', -at, low], ['drag', FIN.drag, drag]].filter(a => a[2]).sort((a, b) => a[1] - b[1]), N = { 'front low': 0, 'back low': 0, drag: 0 }, P = F * Math.cos(lat * D);
  let slip = !f.length, roll = 0; const hook = (a) => { roll = ang - a[1]; if (Math.abs(roll) > FIN.roll) slip = true; N[a[0]] = P; };
  if (f.length) { const i = f.findIndex(a => a[1] >= ang); if (i > 0) { const [a, b] = [f[i - 1], f[i]], s = Math.sin((b[1] - a[1]) * D); N[a[0]] = P * Math.sin((b[1] - ang) * D) / s; N[b[0]] = P * Math.sin((ang - a[1]) * D) / s; } else hook(i === 0 ? f[0] : f[f.length - 1]); }
  // The line sits 20 cm out from the middle of the tread, so the pull also tries to twist the grip off.
  // Rim pads push one way, lips behind the tire pull the other, and the harder it pulls the tighter they seat.
  const h = FIN.ring + r * Math.cos(at * D), twist = P * FIN.eye, pad = twist / h, lips = pad + F * Math.abs(Math.sin(lat * D));
  const arm = FIN.root + width / 2, worst = Math.max(...Object.values(N)), M = worst * arm + lips / Math.max(1, f.length) * (FIN.od / 2 + FIN.lip / 2), stress = M / sect();
  return { N, slip, roll, pad, lips, stress, margin: stress ? FIN.yield / stress : 99 };
}
