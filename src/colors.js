// Mavi → camgöbeği → yeşil → sarı → turuncu → koyu kırmızı
const STOPS = [
  [0.19, 0.25, 0.62], [0.13, 0.55, 0.9], [0.16, 0.8, 0.6], [0.86, 0.86, 0.22], [0.97, 0.5, 0.12], [0.72, 0.08, 0.06],
];

export function colormap(t) {
  t = Math.min(1, Math.max(0, Number.isFinite(t) ? t : 0));
  const x = t * (STOPS.length - 1), i = Math.min(STOPS.length - 2, Math.floor(x)), f = x - i;
  return STOPS[i].map((c, k) => c + (STOPS[i + 1][k] - c) * f);
}

export function gradientCSS() {
  const parts = [];
  for (let i = 0; i <= 10; i++) {
    const [r, g, b] = colormap(i / 10);
    parts.push(`rgb(${(r * 255) | 0},${(g * 255) | 0},${(b * 255) | 0}) ${i * 10}%`);
  }
  return `linear-gradient(90deg, ${parts.join(',')})`;
}
