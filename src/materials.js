// E: elastisite modülü (MPa), nu: Poisson oranı, yield: akma/kopma dayanımı (MPa), density: g/cm³
// Değerler yaklaşık ve tipiktir; üreticinin verisi varsa "Özel malzeme" ile girilmelidir.
export const MATERIALS = [
  { id: 'steel', name: 'Çelik (S235)', E: 210000, nu: 0.3, yield: 235, density: 7.85 },
  { id: 'stainless', name: 'Paslanmaz çelik (304)', E: 193000, nu: 0.29, yield: 215, density: 8.0 },
  { id: 'al', name: 'Alüminyum (6061-T6)', E: 69000, nu: 0.33, yield: 275, density: 2.7 },
  { id: 'pla', name: 'PLA (3D baskı)', E: 3500, nu: 0.36, yield: 50, density: 1.24,
    note: '3D baskı parçalar katman yönünde %30–50 daha zayıftır. Yük katmanları ayırmaya çalışıyorsa güvenlik katsayısını buna göre yorumlayın.' },
  { id: 'petg', name: 'PETG (3D baskı)', E: 2100, nu: 0.38, yield: 45, density: 1.27,
    note: '3D baskı parçalar katman yönünde %30–50 daha zayıftır.' },
  { id: 'abs', name: 'ABS', E: 2200, nu: 0.35, yield: 40, density: 1.05 },
  { id: 'pine', name: 'Ahşap (çam, lif yönünde)', E: 10000, nu: 0.3, yield: 40, density: 0.5,
    note: 'Ahşap yöne bağlı bir malzemedir; burada her yönde aynı kabul edilir. Sonuç kaba tahmindir.' },
  { id: 'custom', name: 'Özel malzeme…', E: 200000, nu: 0.3, yield: 250, density: 7.8 },
];
