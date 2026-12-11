# Quarantine Sector // Tactical 2.5D Top-Down Shooter

A Three.js + TypeScript + Vite 2.5D tactical top-down shooter featuring heavy gunplay (weighted weapon turn lag, enemy hit flinch/stagger, directional camera kickback, tactical magazine reloads, aim settle, cryo-grenades, auto-cover crouch/peek) and a large non-square procedural overcast urban map with strict ecological surface placement rules.

## Controls

- `W A S D` / Arrow keys: Move
- `Mouse`: Aim (instant reticle + weapon turn-weight lag)
- `Left Click`: Fire
- `Right Click` / `G`: Throw Cryo-Grenade
- `R`: Tactical Reload (drops persistent magazine; auto-reloads on empty click)
- `1` / `2` / `Q` / Scroll: Switch Pistol / Rifle
- `C`: Toggle Crouch (auto-crouches & peeks near low cover)
- `N`: Regenerate Procedural Map
- `J`: Open / Close Engine Settings Drawer

## Local Development

```bash
npm install
npm run dev
```

To typecheck and create a production build:

```bash
npm run build
```

## Push to GitHub (`Arnoldijus/top-down-shooter`)

```bash
git init
git add .
git commit -m "Initial commit: Tactical 2.5D top-down shooter"
git branch -M main
git remote add origin https://github.com/Arnoldijus/top-down-shooter.git
git push -u origin main
```
