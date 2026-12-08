[![make.fun](https://make.fun/badge/best-soccer-game-20261207-1600.svg)](https://make.fun/c/best-soccer-game-20261207-1600)
[![rank](https://make.fun/badge/best-soccer-game-20261207-1600/bangfadli121-arch/best-soccer-game-20261207-entry-v2/rank.svg)](https://make.fun/c/best-soccer-game-20261207-1600)
[![reward](https://make.fun/badge/best-soccer-game-20261207-1600/bangfadli121-arch/best-soccer-game-20261207-entry-v2/reward.svg)](https://make.fun/c/best-soccer-game-20261207-1600)

# Night Cup — RIMBA FC vs GARUDA FC

Pertandingan sepak bola 5 lawan 5 di stadion malam, di bawah lampu sorot, untuk
kompetisi [Best Soccer Game](https://make.fun/c/best-soccer-game-20261207-1600) di make.fun.

## Main

Buka `game/index.html` dari server statis apa pun (mis. `node serve.ts`, lalu
http://localhost:8080). Tanpa jaringan, tanpa build step.

- **WASD / panah** — gerakkan pemain berlingkar kuning (otomatis pemain terdekat bola)
- **Spasi / klik mouse** — tendang ke arah kursor (umpan pendek bila dekat, tembakan bila jauh)
- **Shift** — sprint (menguras stamina)
- **P** — jeda, **R** — ulang pertandingan

Satu pertandingan 2 menit. Gol memicu banner GOOOOL, confetti, selebrasi pemain,
dan gelombang penonton. Jam habis menampilkan layar FULL-TIME berisi skor akhir,
tembakan, dan penguasaan bola.

## Cara kerja

- `game/src/sim.js` — simulasi murni 2D: fisika bola, AI kedua tim (kejar bola,
  jaga posisi, kiper), gol, jam, dan skor. Fixed timestep 60 Hz, RNG seeded,
  tanpa dependensi render.
- `game/src/render.js` — Three.js (r160, di-vendor lokal): lapangan malam dengan
  rumput berstrip prosedural, tribun + ~1.500 penonton instanced, menara lampu
  sorot, gawang + jaring, pemain low-poly beranimasi lari/tendangan/selebrasi,
  bola berpanel, dan confetti gol.
- `game/src/main.js` — loop, layar (title / play / jeda / full-time), HUD DOM,
  dan API test `window.__GAME__` (`reset`, `step`, `loadScenario`, `getState`).
- `game/src/shots.js` — adegan deterministik `?shot=kickoff|play|goal|end&seed=42`.

## Lisensi

MIT — lihat `LICENSE`.
