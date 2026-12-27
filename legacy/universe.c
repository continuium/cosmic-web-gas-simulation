/* Gas on a periodic grid in expanding (comoving) space. Time variable is the scale factor a.
 * du/da = -(3/2a)(u + grad phi) - cs^2 grad(rho)/rho ,  lap(phi) = (rho - 1)/a   (flat, matter only)
 * No particles. Box side = 1, mean density = 1. */
#include <stdint.h>
#include <math.h>
#define EXPORT(n) __attribute__((export_name(n)))
#define NX 512U /* box is 1 wide, 0.5 tall: screen shaped */
#define NY 256U
#define NN (NX * NY)
#define MAXPIX (1440U * 1440U)
#define TAU 6.2831853f
#define CS 0.008f
#define HX 1024U /* detail picture, twice the gas grid */
#define HY 512U
#define HN (HX * HY)
#define NT HN /* tracers: carried by the gas, only used to draw it */
#define A0 0.02f
#define FLOOR 0.002f
#define OM 0.31f /* today: 31% matter, 69% dark energy */

static float s_r[NN], s_mx[NN], s_my[NN], s_re[NN], s_im[NN], s_wr[NX / 2U], s_wi[NX / 2U];
static uint32_t s_pix[MAXPIX], s_col[HN], s_lut[1024], s_rng, s_n;
static float s_a;
static float s_cs = CS; /* sound speed; falls as the gas cools */
static float s_tx[NT], s_ty[NT], s_d[HN]; /* tracer positions in gas cells */

static float frand(void)
{
    s_rng ^= s_rng << 13U; s_rng ^= s_rng >> 17U; s_rng ^= s_rng << 5U;
    return (float)(s_rng >> 8U) / 16777216.0f;
}

static void fft1(float *re, float *im, uint32_t st, uint32_t n, float dir)
{
    for (uint32_t i = 1U, j = 0U; i < n; i++) {
        uint32_t b = n >> 1U;
        for (; (j & b) != 0U; b >>= 1U) { j ^= b; }
        j |= b;
        if (i < j) {
            float t = re[i * st]; re[i * st] = re[j * st]; re[j * st] = t;
            t = im[i * st]; im[i * st] = im[j * st]; im[j * st] = t;
        }
    }
    for (uint32_t len = 2U; len <= n; len <<= 1U) {
        for (uint32_t i = 0U; i < n; i += len) {
            for (uint32_t k = 0U; k < len / 2U; k++) {
                const float wr = s_wr[k * (NX / len)], wi = dir * s_wi[k * (NX / len)];
                const uint32_t p = (i + k) * st, q = p + (len / 2U) * st;
                const float tr = re[q] * wr - im[q] * wi, ti = re[q] * wi + im[q] * wr;
                re[q] = re[p] - tr; im[q] = im[p] - ti; re[p] += tr; im[p] += ti;
            }
        }
    }
}

static void fft2(float dir)
{
    for (uint32_t y = 0U; y < NY; y++) { fft1(&s_re[y * NX], &s_im[y * NX], 1U, NX, dir); }
    for (uint32_t x = 0U; x < NX; x++) { /* copy the column out: much kinder to the cache */
        float re[NY], im[NY];
        for (uint32_t y = 0U; y < NY; y++) { re[y] = s_re[y * NX + x]; im[y] = s_im[y * NX + x]; }
        fft1(re, im, 1U, NY, dir);
        for (uint32_t y = 0U; y < NY; y++) { s_re[y * NX + x] = re[y]; s_im[y * NX + x] = im[y]; }
    }
}

/* Wavenumbers: x spans 1 unit, y spans 0.5. */
static float kx_of(uint32_t i) { const uint32_t c = i % NX; return TAU * (float)((c < NX / 2U) ? (int32_t)c : (int32_t)c - (int32_t)NX); }
static float ky_of(uint32_t i) { const uint32_t r = i / NX; return 2.0f * TAU * (float)((r < NY / 2U) ? (int32_t)r : (int32_t)r - (int32_t)NY); }

/* In: source in s_re. Out: potential in s_re. */
static void poisson(void)
{
    for (uint32_t i = 0U; i < NN; i++) { s_im[i] = 0.0f; }
    fft2(-1.0f);
    for (uint32_t i = 0U; i < NN; i++) {
        const float kx = kx_of(i), ky = ky_of(i), k2 = kx * kx + ky * ky;
        const float f = (k2 > 0.0f) ? -1.0f / (k2 * (float)NN) : 0.0f;
        s_re[i] *= f; s_im[i] *= f;
    }
    fft2(1.0f);
}

static uint32_t nb(uint32_t i, int32_t dx, int32_t dy)
{
    return (((i / NX) + (uint32_t)(dy + (int32_t)NY)) % NY) * NX + ((i % NX) + (uint32_t)(dx + (int32_t)NX)) % NX;
}

EXPORT("reset") void gas_reset(uint32_t seed)
{
    s_rng = (seed != 0U) ? seed : 1U; s_a = A0; s_n = 0U; s_cs = CS;
    for (uint32_t k = 0U; k < NX / 2U; k++) {
        const float t = TAU * (float)k / (float)NX;
        s_wr[k] = cosf(t); s_wi[k] = sinf(t);
    }
    /* Random primordial ripples: white noise filtered toward large scales. */
    for (uint32_t i = 0U; i < NN; i++) {
        const float u = frand() + 1.0e-7f;
        s_re[i] = sqrtf(-2.0f * logf(u)) * cosf(TAU * frand()); s_im[i] = 0.0f;
    }
    fft2(-1.0f);
    for (uint32_t i = 0U; i < NN; i++) {
        const float kx = kx_of(i) / TAU, ky = ky_of(i) / TAU, k = sqrtf(kx * kx + ky * ky);
        const float f = (k > 0.0f) ? powf(k, -0.3f) * expf(-(k * k) / (190.0f * 190.0f)) : 0.0f;
        s_re[i] *= f; s_im[i] *= f;
    }
    fft2(1.0f);
    float var = 0.0f;
    for (uint32_t i = 0U; i < NN; i++) { var += s_re[i] * s_re[i]; }
    const float norm = 3.0f / sqrtf(var / (float)NN);
    for (uint32_t i = 0U; i < NN; i++) { s_re[i] *= norm; s_r[i] = fmaxf(1.0f + A0 * s_re[i], FLOOR); }
    for (uint32_t i = 0U; i < NT; i++) { /* jittered lattice */
        s_tx[i] = ((float)(i % 1024U) + frand()) * ((float)NX / 1024.0f);
        s_ty[i] = fmodf(((float)(i / 1024U) + frand()) * ((float)NY / 512.0f), (float)NY);
    }
    poisson(); /* growing mode: u = -grad(psi) */
    for (uint32_t i = 0U; i < NN; i++) {
        s_mx[i] = -s_r[i] * 0.5f * (float)NX * (s_re[nb(i, 1, 0)] - s_re[nb(i, -1, 0)]);
        s_my[i] = -s_r[i] * 0.5f * (float)NX * (s_re[nb(i, 0, 1)] - s_re[nb(i, 0, -1)]);
    }
}

static float mixf(float a, float b, float t) { return a + (b - a) * t; }

static float minmod(float a, float b) { return (a * b <= 0.0f) ? 0.0f : ((fabsf(a) < fabsf(b)) ? a : b); }

/* One MUSCL-Hancock + HLL sweep along a periodic line; mn = momentum along it, mt = across. */
static void sweep(float *r, float *mn, float *mt, uint32_t st, uint32_t n, float lam)
{
    float q[3][NX], lo[3][NX], hi[3][NX], f[3][NX];
    for (uint32_t i = 0U; i < n; i++) {
        q[0][i] = r[i * st]; q[1][i] = mn[i * st] / r[i * st]; q[2][i] = mt[i * st] / r[i * st];
    }
    for (uint32_t i = 0U; i < n; i++) {
        const uint32_t l = (i + n - 1U) % n, h = (i + 1U) % n;
        float d[3];
        for (uint32_t c = 0U; c < 3U; c++) { d[c] = minmod(q[c][i] - q[c][l], q[c][h] - q[c][i]); }
        const float rho = q[0][i], u = q[1][i];
        const float e[3] = { u * d[0] + rho * d[1], u * d[1] + s_cs * s_cs * d[0] / rho, u * d[2] };
        for (uint32_t c = 0U; c < 3U; c++) {
            const float mid = q[c][i] - 0.5f * lam * e[c];
            lo[c][i] = mid - 0.5f * d[c]; hi[c][i] = mid + 0.5f * d[c];
        }
        lo[0][i] = fmaxf(lo[0][i], FLOOR); hi[0][i] = fmaxf(hi[0][i], FLOOR);
    }
    for (uint32_t i = 0U; i < n; i++) { /* face between i and i+1 */
        const uint32_t h = (i + 1U) % n;
        const float rl = hi[0][i], ul = hi[1][i], rr = lo[0][h], ur = lo[1][h];
        const float sl = fminf(fminf(ul, ur) - s_cs, 0.0f), sr = fmaxf(fmaxf(ul, ur) + s_cs, 0.0f);
        const float ql[3] = { rl, rl * ul, rl * hi[2][i] }, qr[3] = { rr, rr * ur, rr * lo[2][h] };
        const float fl[3] = { ql[1], ql[1] * ul + s_cs * s_cs * rl, ql[2] * ul };
        const float fr[3] = { qr[1], qr[1] * ur + s_cs * s_cs * rr, qr[2] * ur };
        for (uint32_t c = 0U; c < 3U; c++) {
            f[c][i] = (sr * fl[c] - sl * fr[c] + sl * sr * (qr[c] - ql[c])) / (sr - sl);
        }
    }
    for (uint32_t i = 0U; i < n; i++) {
        const uint32_t l = (i + n - 1U) % n;
        r[i * st] = fmaxf(r[i * st] - lam * (f[0][i] - f[0][l]), FLOOR);
        mn[i * st] -= lam * (f[1][i] - f[1][l]);
        mt[i * st] -= lam * (f[2][i] - f[2][l]);
    }
}

EXPORT("step") void gas_step(void)
{
    /* Expanding gas cools, so pressure fades instead of taking over. */
    s_cs = CS * ((s_a > 0.3f) ? powf(0.3f / s_a, 1.5f) : 1.0f);
    float vmax = 0.0f;
    for (uint32_t i = 0U; i < NN; i++) { vmax = fmaxf(vmax, fmaxf(fabsf(s_mx[i]), fabsf(s_my[i])) / s_r[i]); }
    const float da = fminf(0.0015f * fmaxf(s_a, 0.6f), 0.4f / ((float)NX * (vmax + s_cs)));
    const float lam = da * (float)NX;
    for (uint32_t pass = 0U; pass < 2U; pass++) {
        if (((pass + s_n) & 1U) == 0U) {
            for (uint32_t y = 0U; y < NY; y++) { sweep(&s_r[y * NX], &s_mx[y * NX], &s_my[y * NX], 1U, NX, lam); }
        } else {
            for (uint32_t x = 0U; x < NX; x++) { sweep(&s_r[x], &s_my[x], &s_mx[x], NX, NY, lam); }
        }
    }
    s_a += da; s_n++;
    double total = 0.0;
    for (uint32_t i = 0U; i < NN; i++) { total += (double)s_r[i]; }
    const float fix = (float)((double)NN / total);
    for (uint32_t i = 0U; i < NN; i++) { s_r[i] *= fix; s_mx[i] *= fix; s_my[i] *= fix; }
    for (uint32_t i = 0U; i < NN; i++) { s_re[i] = (s_r[i] - 1.0f) / s_a; }
    poisson();
    const float m = OM / (OM + (1.0f - OM) * s_a * s_a * s_a);
    const float k = 1.5f * m / s_a * da, drag = (3.0f - 1.5f * m) / s_a * da;
    for (uint32_t i = 0U; i < NN; i++) {
        const float gx = 0.5f * (float)NX * (s_re[nb(i, 1, 0)] - s_re[nb(i, -1, 0)]);
        const float gy = 0.5f * (float)NX * (s_re[nb(i, 0, 1)] - s_re[nb(i, 0, -1)]);
        s_mx[i] = (s_mx[i] - k * s_r[i] * gx) / (1.0f + drag); /* implicit drag: stable at small a */
        s_my[i] = (s_my[i] - k * s_r[i] * gy) / (1.0f + drag);
    }
    for (uint32_t i = 0U; i < NN; i++) { s_re[i] = s_mx[i] / s_r[i] * lam; s_im[i] = s_my[i] / s_r[i] * lam; } /* cells moved */
    for (uint32_t i = 0U; i < NT; i++) {
        const uint32_t x0 = (uint32_t)s_tx[i] & (NX - 1U), y0 = (uint32_t)s_ty[i] & (NY - 1U);
        const float fx = s_tx[i] - (float)(uint32_t)s_tx[i], fy = s_ty[i] - (float)(uint32_t)s_ty[i];
        const uint32_t a = y0 * NX + x0, b = nb(a, 1, 0), c = nb(a, 0, 1), d = nb(a, 1, 1);
        float x = s_tx[i] + mixf(mixf(s_re[a], s_re[b], fx), mixf(s_re[c], s_re[d], fx), fy);
        float y = s_ty[i] + mixf(mixf(s_im[a], s_im[b], fx), mixf(s_im[c], s_im[d], fx), fy);
        x += (x < 0.0f) ? (float)NX : 0.0f; x -= (x >= (float)NX) ? (float)NX : 0.0f;
        y += (y < 0.0f) ? (float)NY : 0.0f; y -= (y >= (float)NY) ? (float)NY : 0.0f;
        s_tx[i] = x; s_ty[i] = y;
    }
}


/* Blend two packed RGB pixels, t = 0..256. Red and blue share one multiply. */
static inline uint32_t mix8(uint32_t a, uint32_t b, uint32_t t)
{
    const uint32_t rb = (((a & 0xFF00FFU) * (256U - t) + (b & 0xFF00FFU) * t) >> 8U) & 0xFF00FFU;
    const uint32_t g = (((a & 0x00FF00U) * (256U - t) + (b & 0x00FF00U) * t) >> 8U) & 0x00FF00U;
    return rb | g;
}

/* cx, cy in box fractions; w x h is the screen-shaped picture. */
EXPORT("draw") uint32_t *gas_draw(float cx, float cy, float zoom, uint32_t w, uint32_t h)
{
    static const float ramp[6][3] = { {6,2,18}, {42,18,82}, {98,46,132}, {168,78,142}, {242,148,82}, {255,236,188} };
    const float heat = expf(-(s_a - A0) / 0.07f);
    const float grow = fminf((s_a - A0) / 0.36f + 0.02f, 1.0f);
    for (uint32_t i = 0U; i < HN; i++) { s_d[i] = 0.0f; }
    for (uint32_t i = 0U; i < NT; i++) { /* spread each tracer over 4 detail pixels */
        const float hx = 2.0f * s_tx[i], hy = 2.0f * s_ty[i];
        const uint32_t x0 = (uint32_t)hx, y0 = (uint32_t)hy;
        const float fx = hx - (float)x0, fy = hy - (float)y0;
        const uint32_t xa = x0 & (HX - 1U), xb = (x0 + 1U) & (HX - 1U), ya = (y0 & (HY - 1U)) * HX, yb = ((y0 + 1U) & (HY - 1U)) * HX;
        s_d[ya + xa] += (1.0f - fx) * (1.0f - fy); s_d[ya + xb] += fx * (1.0f - fy);
        s_d[yb + xa] += (1.0f - fx) * fy; s_d[yb + xb] += fx * fy;
    }
    for (uint32_t n = 0U; n < 1024U; n++) { /* density steps of 1/32 */
        float t = (log10f((float)n / 32.0f + 0.08f) + 0.95f) * 2.6f;
        t = fminf(fmaxf(t, 0.0f), 4.999f);
        const uint32_t j = (uint32_t)t;
        const float hot[3] = { 255.0f, 130.0f + 125.0f * heat, 40.0f + 215.0f * heat * heat };
        uint32_t col = 0U;
        for (uint32_t c = 0U; c < 3U; c++) {
            col |= (uint32_t)mixf(mixf(ramp[j][c], ramp[j + 1U][c], t - (float)j), hot[c], heat) << (8U * c);
        }
        s_lut[n] = col;
    }
    for (uint32_t i = 0U; i < HN; i++) { s_col[i] = s_lut[(uint32_t)fminf(s_d[i] * 32.0f, 1023.0f)]; }
    /* Born as a small circle; grows until it covers the screen corners. */
    const float hw = 0.5f * (float)w, hh = 0.5f * (float)h, rad = 1.1f * sqrtf(hw * hw + hh * hh) * grow;
    const float scale = fminf((float)NX / (float)w, (float)NY / (float)h) / (grow * zoom);
    for (uint32_t py = 0U; py < h; py++) {
        for (uint32_t px = 0U; px < w; px++) {
            const float dx = (float)px - hw, dy = (float)py - hh, d = sqrtf(dx * dx + dy * dy);
            uint32_t out = 0xFF000000U;
            if (d < rad) {
                const float gx = cx * (float)HX + dx * scale * 2.0f, gy = cy * (float)HY + dy * scale * 2.0f;
                const float ix = floorf(gx), iy = floorf(gy), fx = gx - ix, fy = gy - iy;
                const uint32_t x0 = (uint32_t)(int32_t)ix & (HX - 1U), x1 = (x0 + 1U) & (HX - 1U);
                const uint32_t y0 = (uint32_t)(int32_t)iy & (HY - 1U), y1 = (y0 + 1U) & (HY - 1U);
                const uint32_t i00 = y0 * HX + x0, i10 = y0 * HX + x1, i01 = y1 * HX + x0, i11 = y1 * HX + x1;
                const uint32_t wx = (uint32_t)(fx * 256.0f), wy = (uint32_t)(fy * 256.0f);
                const uint32_t e = (uint32_t)(256.0f * fminf((rad - d) / (0.08f * rad + 1.0f), 1.0f));
                const uint32_t top = mix8(s_col[i00], s_col[i10], wx), bot = mix8(s_col[i01], s_col[i11], wx);
                out |= mix8(0U, mix8(top, bot, wy), e);
            }
            s_pix[py * w + px] = out;
        }
    }
    return s_pix;
}
EXPORT("scale") float gas_scale(void) { return s_a; }

