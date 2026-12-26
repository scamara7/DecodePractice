// Position-based cloth (XPBD, small substeps) against a signed distance grid, with self contact.
// Built by cloth.py with: g++ -O3 -march=native -shared -fPIC. Single threaded on purpose: it shares the machine.
#include <algorithm>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <random>
#include <unordered_map>
#include <vector>

struct Grid {
  const float* d; int nx, ny, nz; double lx, ly, lz, h;
  double at(double x, double y, double z) const {
    double fx = (x - lx) / h, fy = (y - ly) / h, fz = (z - lz) / h;
    fx = std::min(std::max(fx, 0.0), nx - 1.001); fy = std::min(std::max(fy, 0.0), ny - 1.001); fz = std::min(std::max(fz, 0.0), nz - 1.001);
    int i = (int)fx, j = (int)fy, k = (int)fz;
    double u = fx - i, v = fy - j, w = fz - k;
    const float* p = d + ((size_t)i * ny + j) * nz + k;
    const float* q = p + (size_t)ny * nz;
    double c00 = p[0] * (1 - w) + p[1] * w, c01 = p[nz] * (1 - w) + p[nz + 1] * w;
    double c10 = q[0] * (1 - w) + q[1] * w, c11 = q[nz] * (1 - w) + q[nz + 1] * w;
    return (c00 * (1 - v) + c01 * v) * (1 - u) + (c10 * (1 - v) + c11 * v) * u;
  }
  void grad(double x, double y, double z, double* g) const {
    double e = h * 0.7;
    g[0] = at(x + e, y, z) - at(x - e, y, z); g[1] = at(x, y + e, z) - at(x, y - e, z); g[2] = at(x, y, z + e) - at(x, y, z - e);
    double l = std::sqrt(g[0] * g[0] + g[1] * g[1] + g[2] * g[2]) + 1e-12;
    g[0] /= l; g[1] /= l; g[2] /= l;
  }
};

extern "C" int drape(
    int n, double* x, const double* w,                      // positions n*3, inverse mass (0 = held)
    const double* goal, int goalSteps,                      // held vertices travel here over goalSteps
    int ne, const int* e, const double* rest, const double* kStretch, double kCompress,
    int nb, const int* b, const double* brest, const double* kBend,
    int nx, int ny, int nz, const double* lo, double h, const float* sdf, double thick, double friction,
    int steps, double dt, double gravity, double damping, double selfRadius, double wind, int seed, int report) {
  Grid G{sdf, nx, ny, nz, lo[0], lo[1], lo[2], h};
  std::vector<double> v(n * 3, 0.0), p(n * 3), start(x, x + n * 3);
  std::vector<int> order(ne), border(nb);
  for (int i = 0; i < ne; i++) order[i] = i;
  for (int i = 0; i < nb; i++) border[i] = i;
  std::mt19937 rng(seed);
  std::shuffle(order.begin(), order.end(), rng);
  std::shuffle(border.begin(), border.end(), rng);
  std::vector<std::vector<int>> nearRest;                   // vertices too close at rest to count as self contact
  std::vector<int> cellStart, cellItem, cellOf(n);
  const double inv2 = 1.0 / (dt * dt);
  std::uniform_real_distribution<double> U(-1, 1);
  double wx = 0, wy = 0, wz = 0;
  for (int s = 0; s < steps; s++) {
    if (wind > 0 && s % 60 == 0) { wx = U(rng) * wind; wy = U(rng) * wind * 0.5; wz = U(rng) * wind; }
    double t = goalSteps > 0 ? std::min(1.0, (s + 1.0) / goalSteps) : 1.0;
    t = t * t * (3 - 2 * t);
    double fade = s > steps * 0.7 ? 0.0 : 1.0;
    for (int i = 0; i < n; i++) {
      double* q = x + i * 3;
      p[i * 3] = q[0]; p[i * 3 + 1] = q[1]; p[i * 3 + 2] = q[2];
      if (w[i] == 0) {
        for (int k = 0; k < 3; k++) q[k] = start[i * 3 + k] + (goal[i * 3 + k] - start[i * 3 + k]) * t;
        continue;
      }
      double* u = &v[i * 3];
      double f = std::exp(-damping * dt);
      // wind varies over the garment so the folds are not symmetric
      double a = std::sin(q[0] * 9 + q[1] * 13 + s * 0.013) * fade;
      u[0] = (u[0] + wx * a * dt) * f; u[1] = (u[1] + (wy * a - gravity) * dt) * f; u[2] = (u[2] + wz * a * dt) * f;
      for (int k = 0; k < 3; k++) q[k] += u[k] * dt;
    }
    for (int oi = 0; oi < ne; oi++) {
      int c = order[oi], i = e[c * 2], j = e[c * 2 + 1];
      double wi = w[i], wj = w[j], ws = wi + wj;
      if (ws == 0) continue;
      double *a = x + i * 3, *bb = x + j * 3;
      double dx = a[0] - bb[0], dy = a[1] - bb[1], dz = a[2] - bb[2];
      double l = std::sqrt(dx * dx + dy * dy + dz * dz) + 1e-12, C = l - rest[c];
      double comp = (C > 0 ? kStretch[c] : kCompress) * inv2;
      double L = -C / (ws + comp) / l;
      a[0] += wi * L * dx; a[1] += wi * L * dy; a[2] += wi * L * dz;
      bb[0] -= wj * L * dx; bb[1] -= wj * L * dy; bb[2] -= wj * L * dz;
    }
    for (int oi = 0; oi < nb; oi++) {
      int c = border[oi], i = b[c * 2], j = b[c * 2 + 1];
      double wi = w[i], wj = w[j], ws = wi + wj;
      if (ws == 0) continue;
      double *a = x + i * 3, *bb = x + j * 3;
      double dx = a[0] - bb[0], dy = a[1] - bb[1], dz = a[2] - bb[2];
      double l = std::sqrt(dx * dx + dy * dy + dz * dz) + 1e-12, C = l - brest[c];
      double L = -C / (ws + kBend[c] * inv2) / l;
      a[0] += wi * L * dx; a[1] += wi * L * dy; a[2] += wi * L * dz;
      bb[0] -= wj * L * dx; bb[1] -= wj * L * dy; bb[2] -= wj * L * dz;
    }
    if (selfRadius > 0 && s % 2 == 0) {
      // hash grid of vertices; push apart pairs closer than selfRadius that were not close at the start
      const double hc = selfRadius;
      const uint32_t M = 1u << 17;
      auto key = [&](int a, int bq, int c) { return ((uint32_t)(a * 73856093) ^ (uint32_t)(bq * 19349663) ^ (uint32_t)(c * 83492791)) & (M - 1); };
      cellStart.assign(M + 1, 0);
      for (int i = 0; i < n; i++) { cellOf[i] = key((int)std::floor(x[i * 3] / hc), (int)std::floor(x[i * 3 + 1] / hc), (int)std::floor(x[i * 3 + 2] / hc)); cellStart[cellOf[i] + 1]++; }
      for (uint32_t i = 0; i < M; i++) cellStart[i + 1] += cellStart[i];
      cellItem.resize(n);
      std::vector<int> cur(cellStart.begin(), cellStart.end() - 1);
      for (int i = 0; i < n; i++) cellItem[cur[cellOf[i]]++] = i;
      for (int i = 0; i < n; i++) {
        int ci = (int)std::floor(x[i * 3] / hc), cj = (int)std::floor(x[i * 3 + 1] / hc), ck = (int)std::floor(x[i * 3 + 2] / hc);
        for (int a = -1; a <= 1; a++) for (int bq = -1; bq <= 1; bq++) for (int c = -1; c <= 1; c++) {
          uint32_t kk = key(ci + a, cj + bq, ck + c);
          for (int r = cellStart[kk]; r < cellStart[kk + 1]; r++) {
            int j = cellItem[r];
            if (j <= i) continue;
            double dx = x[i * 3] - x[j * 3], dy = x[i * 3 + 1] - x[j * 3 + 1], dz = x[i * 3 + 2] - x[j * 3 + 2];
            double l2 = dx * dx + dy * dy + dz * dz;
            if (l2 > hc * hc || l2 < 1e-16) continue;
            double sx = start[i * 3] - start[j * 3], sy = start[i * 3 + 1] - start[j * 3 + 1], sz = start[i * 3 + 2] - start[j * 3 + 2];
            if (sx * sx + sy * sy + sz * sz < 6.25 * hc * hc) continue;
            double ws = w[i] + w[j];
            if (ws == 0) continue;
            double l = std::sqrt(l2), L = 0.5 * (hc - l) / (ws * l);
            for (int k = 0; k < 3; k++) { double dd = x[i * 3 + k] - x[j * 3 + k]; x[i * 3 + k] += w[i] * L * dd; x[j * 3 + k] -= w[j] * L * dd; }
          }
        }
      }
    }
    double worst = 0, sum = 0;
    for (int i = 0; i < n; i++) {
      double* q = x + i * 3;
      if (w[i] != 0) {
        double d = G.at(q[0], q[1], q[2]);
        if (d < thick) {
          double g[3];
          G.grad(q[0], q[1], q[2], g);
          double push = thick - d;
          for (int k = 0; k < 3; k++) q[k] += g[k] * push;
          // Coulomb friction on the tangential part of this step's motion
          double m[3] = {q[0] - p[i * 3], q[1] - p[i * 3 + 1], q[2] - p[i * 3 + 2]};
          double dn = m[0] * g[0] + m[1] * g[1] + m[2] * g[2];
          double tx = m[0] - dn * g[0], ty = m[1] - dn * g[1], tz = m[2] - dn * g[2];
          double tl = std::sqrt(tx * tx + ty * ty + tz * tz);
          double f = tl > 1e-12 ? std::min(1.0, friction * push / tl) : 0;
          q[0] -= tx * f; q[1] -= ty * f; q[2] -= tz * f;
        }
      }
      for (int k = 0; k < 3; k++) {
        double u = (q[k] - p[i * 3 + k]) / dt;
        u = std::min(std::max(u, -2.5), 2.5);
        v[i * 3 + k] = u;
      }
      double sp = v[i * 3] * v[i * 3] + v[i * 3 + 1] * v[i * 3 + 1] + v[i * 3 + 2] * v[i * 3 + 2];
      worst = std::max(worst, sp); sum += sp;
    }
    if (report > 0 && (s + 1) % report == 0) { std::printf("  step %d  rms speed %.4f  worst %.3f m/s\n", s + 1, std::sqrt(sum / n), std::sqrt(worst)); std::fflush(stdout); }
  }
  return 0;
}

// Rasterizes triangles P (x, y, depth) with k values per vertex; nearest depth wins. For pictures of the finished cloth.
extern "C" void flatten(const float* P, const float* A, int k, int nt, const int* T, int w, int h, float* Z, float* O) {
  for (int t = 0; t < nt; t++) {
    const float *a = P + T[t * 3] * 3, *b = P + T[t * 3 + 1] * 3, *c = P + T[t * 3 + 2] * 3;
    float area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    if (std::fabs(area) < 1e-9f) continue;
    int x0 = std::max(0, (int)std::floor(std::min({a[0], b[0], c[0]}))), x1 = std::min(w - 1, (int)std::ceil(std::max({a[0], b[0], c[0]})));
    int y0 = std::max(0, (int)std::floor(std::min({a[1], b[1], c[1]}))), y1 = std::min(h - 1, (int)std::ceil(std::max({a[1], b[1], c[1]})));
    const float *ua = A + (size_t)T[t * 3] * k, *ub = A + (size_t)T[t * 3 + 1] * k, *uc = A + (size_t)T[t * 3 + 2] * k;
    for (int y = y0; y <= y1; y++) for (int x = x0; x <= x1; x++) {
      float px = x + 0.5f, py = y + 0.5f;
      float wa = ((b[0] - px) * (c[1] - py) - (b[1] - py) * (c[0] - px)) / area, wb = ((c[0] - px) * (a[1] - py) - (c[1] - py) * (a[0] - px)) / area, wc = 1 - wa - wb;
      if (wa < 0 || wb < 0 || wc < 0) continue;
      float z = wa * a[2] + wb * b[2] + wc * c[2];
      size_t o = (size_t)y * w + x;
      if (z >= Z[o]) continue;
      Z[o] = z;
      for (int i = 0; i < k; i++) O[o * k + i] = wa * ua[i] + wb * ub[i] + wc * uc[i];
    }
  }
}
