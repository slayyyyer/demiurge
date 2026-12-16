# Stage 0 results

## Test 1: does rising clay look like creation?

**Verdict:** waiting for Justin. Open the page and watch `first-arch` at 8×, then at 1×.

### Speed, measured 2026-12-16

Chrome at 1920 × 1080, laptop with an i5-12500H, plugged in, 144 Hz screen. Chrome ran without a visible window,
in a throwaway profile. Times cover every frame while the clay was moving.

| Graphics card | Moment | Average | Slowest 5% | Target | |
|---|---|---|---|---|---|
| RTX 3050 Ti | arch rising, 8× | 144 fps | 141 fps | 60 average, 45 slowest | pass |
| RTX 3050 Ti | arch rising, 1× | 144 fps | 141 fps | same | pass |
| RTX 3050 Ti | hill rising, 8× | 144 fps | 141 fps | same | pass |
| Intel Iris Xe | arch rising, 8× | 68 fps | 36 fps | 30 average | pass |
| Intel Iris Xe | arch rising, 1× | 70 fps | 36 fps | same | pass |
| Intel Iris Xe | hill rising, 8× | 67 fps | 36 fps | same | pass |

144 is the screen's limit, so the NVIDIA card has room left over.

The clay itself gets a new shape less often than the screen redraws: every 45 to 110 ms for the arch and up to 215 ms
for the hill. Each new surface slides from the old one in between, so this doesn't show as steps.

### Not measured

Edge, Safari, Firefox, phones, and any other computer. Nor a visible Chrome window with other programs busy.

### Known limits

- Small round things show their corners up close. The glowing ball is 3 m wide on a half-metre grid.
- The hill is the slowest thing to reshape. If larger acts look late, that work can be split or moved to the graphics card.
