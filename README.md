# Cosmic web

A browser toy that grows a 2D cosmic web (dark matter and gas, expanding space) on the GPU.
Circle part of it with the lasso to open a 3D sphere, and lasso again to go deeper.

![Gas view of the cosmic web on the Huge grid: orange filaments around dark voids](docs/gas.jpg)
*Gas, Huge grid*

![Dark matter view on the Huge grid: fine blue filaments on a purple background](docs/dark-matter.jpg)
*Dark matter, Huge grid*

![3D lasso sphere with filaments meeting at a bright knot](docs/lasso.jpg)
*A lasso sphere (Small grid, software rendering)*

## Run
Open `index.html` in a browser with WebGL2. No build step or server is needed.
In Firefox, allow "Extract canvas data" if asked. The simulation reads its own data back from the GPU.
Add `#small`, `#big` (default) or `#huge` to the address to set the grid size.

## Layout
| Path | Contents |
|---|---|
| `src/config.js`, `src/gl.js` | constants and WebGL helpers |
| `src/web/` | 2D shaders, time stepping, drawing |
| `src/lasso/` | circle selection and the 3D sphere |
| `src/ui.js`, `src/main.js` | input and frame loop |
| `tests/smoke.py` | browser test of the controls |

Files are plain scripts sharing one global scope, loaded in the order listed in `index.html`,
so the page works straight from disk.

## Test
    pip install playwright && playwright install chromium
    python tests/smoke.py

## Limits
- The 2D web is a flat model, not a full 3D universe.
- The sphere's depth and fine detail are invented from the circled picture.
- Cooling rates and displayed scales are approximate.

## Legacy C version
`legacy/universe.c` is an earlier CPU version that simulates gas only, written to be compiled
to WebAssembly. **The page does not use it**, and it has no lasso or particle dark matter.
It exports `reset`, `step`, `draw` and `scale`; the page that loaded it is not included.
