# VoxFEA

**Bu parça dayanır mı?** Herhangi bir parçanın yük altında dayanıp dayanmayacağını **tarayıcıda, kurulum olmadan** hesaplayan açık kaynak sonlu elemanlar aracı.

- Hazır şekil seç ya da STL dosyası yükle
- Malzemeyi seç (çelik, alüminyum, PLA, PETG, ABS, ahşap ya da kendi değerlerin)
- Parçanın tutulduğu yüzeye ve yükün geldiği yere tıkla, yükü kg olarak gir
- Gerilme haritası, güvenlik katsayısı, esneme ve "kaç kg'a kadar dayanır" cevabını al
- Tek tıkla yazdırılabilir rapor oluştur

Tüm hesap senin bilgisayarında yapılır. Dosyaların hiçbir sunucuya gönderilmez.

## Çalıştırma

Derleme adımı yok. Klasörü herhangi bir statik sunucuyla açman yeterli:

```bash
npm start            # python3 -m http.server 5317
```

Sonra tarayıcıda `http://localhost:5317` adresini aç. GitHub Pages'e olduğu gibi yüklenebilir.

## Testler

```bash
npm test
npm run bench       # şablonlarda çözücü hız ölçümü (RES=ince npm run bench)
```

- `test/beam.test.mjs`: konsol kirişi Timoshenko kiriş teorisiyle karşılaştırır (sehim ve gerilme hatası < %2).
- `test/pipeline.test.mjs`: STL okuma, vokselleştirme, yüzey seçimi, yük dağıtımı ve tüm şablonları test eder.

## Nasıl çalışır?

1. **Vokselleştirme:** Parça eşit boyutlu küplere bölünür (`src/geometry.js`). STL dosyaları dikey ışın atma yöntemiyle içi/dışı ayrılarak vokselleştirilir. Ana gövdeye bağlı olmayan parçacıklar atılır.
2. **Eleman:** Her voksel 8 düğümlü bir hexa elemandır. Elemana Wilson–Taylor "eğilme modları" eklenmiştir. Bu sayede standart hexa elemanın eğilmede aşırı sert davranması (kilitlenme) ortadan kalkar. Tüm elemanlar aynı olduğu için rijitlik matrisi yalnızca bir kez hesaplanır (`src/solver.js`).
3. **Çözüm:** Global matris hiç kurulmaz (matrix-free). Bir Web Worker içinde (`src/worker.js`) çok seviyeli (geometrik multigrid) ön koşullayıcılı esnek eşlenik gradyan yöntemiyle çözülür:
   - Voksel ızgarası her seviyede 2× kabalaştırılır. Kaba voksel, içindeki dolu ince vokseller oranında rijitlik alır; böylece ince cidarlar kaba seviyede olduğundan kalın görünmez.
   - Düzgünleştirici olarak Chebyshev kullanılır (aralık, her seviyede kuvvet iterasyonuyla ölçülen en büyük özdeğerden belirlenir). En kaba seviye yoğun Cholesky ayrıştırmasıyla doğrudan çözülür.
   - En ince seviyede çarpım düğüm tabanlıdır: bir düğümün çevresindeki 8 vokselin dolu/boş deseni (256 olasılık) için katsayılar bir kez hesaplanır.
   - Sonuç: iterasyon sayısı yüzlerden onlara iner. Örnek şablonlarda Jacobi'ye göre 2–5 kat daha hızlıdır ve sonuçlar aynıdır.
4. **Gerilme:** von Mises gerilmesi her vokselin köşelerinde hesaplanır ve en büyüğü alınır. En büyük gerilme genelde yüzeyde oluştuğu için güvenlik katsayısı bu değere göre verilir.

## Sınırlar

- Doğrusal elastik, izotropik malzeme ve küçük şekil değiştirme varsayılır. Temas, plastik akma, burkulma ve yorulma hesaba katılmaz.
- Eğri yüzeyler basamaklı temsil edilir. Bu bölgelerdeki yerel gerilmeler yaklaşıktır.
- Sabit yüzeyler her yönde tamamen tutulur. Sabitleme ve yük kenarlarında gerilme olduğundan yüksek çıkabilir; uygulama bu durumda uyarır ve bu kenarlar hariç güvenlik katsayısını da gösterir.
- Ahşap ve 3D baskı parçalar gerçekte yöne bağlıdır. Burada her yönde aynı kabul edilir.

**Sonuçlar ön tasarım içindir. İnsan güvenliğini ilgilendiren parçalarda yetkin bir mühendisin onayı gerekir.**

## Yol haritası

- [x] Çok seviyeli (multigrid) çözücü
- [ ] Daha da hızlı çözüm: WebGPU ya da çok çekirdekli çalışma
- [ ] 3D baskı modu: baskı yönüne göre katman zayıflığı
- [ ] Yerel ağ sıklaştırma ve otomatik yakınsama kontrolü
- [ ] Titreşim (doğal frekans) analizi
- [ ] Projeyi kaydet / paylaş bağlantısı

## Lisans

MIT
