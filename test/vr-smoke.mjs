// node test/browser.mjs test/vr-smoke.mjs : shoots the game in an emulated Quest 3 (needs Playwright with Chromium)
import { vr } from './vr-emulator.mjs';
export default async ({ page, base }) => {
  await page.setViewportSize({ width: 500, height: 500 }); await vr(page, base); const ev = f => page.evaluate(f), ok = (n, v) => { console.log(v ? 'ok  ' : 'FAIL', n); if (!v) process.exitCode = 1; };
  await ev(async () => { fast(1); game.start(game.levels[0]); game.wind.u = 0; }); for (let i = 0; i < 3; i++) await ev(() => archer());
  ok('sighters fit the bow to the archer', await ev(() => Math.abs(game.save.fit.e[1] - .112) < .004 && Math.abs(game.save.fit.draw - .68) < .003));
  await ev(() => { game.nextEnd(); return archer(); }); ok('a steady shot at 18 m scores 10 or X', await ev(() => ['10', 'X'].includes(game.round.arrows[0].l)));
  const down = await ev(async () => { const n = game.round.left; await archer({ hold: 1 }); const h = game.xs.drawing, V = game.player.position.constructor; const b = game.bow.g, p = new V(0, 0, .24).applyQuaternion(b.quaternion).add(b.position); setG(R, 's', p); await frames(12); R.updateButtonValue('trigger', 0); await frames(3); return [h, n === game.round.left, game.xs.nocked, game.xs.drawing]; });
  ok('easing the string forward lets down without shooting', down.join() === 'true,true,true,false');
  await ev(async () => { game.start(game.levels[7]); game.wind.u = 0; }); await ev(() => archer()); ok('70 m in still air lands in the gold', await ev(() => +game.round.arrows[0].l >= 9 || game.round.arrows[0].l === 'X'));
};
