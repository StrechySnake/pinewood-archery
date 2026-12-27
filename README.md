# Pinewood Archery Range

A simulation of Olympic recurve target archery in a forest, for Quest headsets (WebXR) and desktop browsers.
The playable site is the `docs/` folder.

## Publish
Settings > Pages > Deploy from a branch > `main`, folder `/docs`. Open the resulting https address in the Quest browser and press **Enter VR**.

## Shoot (right-handed; settings has a left-handed option)
1. Reach your right hand to the quiver at your hip and squeeze the trigger.
2. Touch the arrow to the middle of the string.
3. Hold the trigger, draw to under your chin, put the red dot on gold.
4. Keep pulling until the clicker snaps, then release the trigger. Ease forward first to let down.

Right stick: distance mark. Left stick: sight clicks. A: walk to the target and back. B: recentre while facing the target.
Start with **Sighting in**: its first three arrows fit the sight and clicker to your anchor and draw length.

## What is simulated
- Launch speed from the stored energy of a recurve draw-force curve at your actual draw length and chosen draw weight.
- Gravity, drag, fletching torque and side force, integrated at 1000 steps per second.
- Gusts that travel downwind, with speed rising with height above ground. Trees, grass, flags, leaves, sound and arrows share one wind field.
- Bow-hand motion at release, string-hand pluck, cant, and tremor from holding too long.

Drag, side-force and pluck values are chosen to match typical recurve figures, not measured from one specific arrow. The controller has no mass, so aim is lightly filtered to stand in for a stabilised bow's inertia.

## Develop
`npm install`, `npm run build`, `npm test`, `npm run test:vr`. Assets are generated with Blender's Python module: `tools/textures.py`, `tools/models.py`.

Uses three.js (MIT) and the hand models from webxr-input-profiles (MIT, Amazon).
