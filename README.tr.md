<div align="center">

# 🧊 VoxFEA

### Bu parça dayanır mı? Tarayıcında öğren.

Günlük parçalar için ücretsiz ve açık kaynak sonlu elemanlar analizi.<br>
Kurulum, hesap ya da sunucu gerekmez. Dosyaların bilgisayarından hiç çıkmaz.

[![Lisans: MIT](https://img.shields.io/badge/lisans-MIT-blue.svg)](LICENSE)
![Derleme gerekmez](https://img.shields.io/badge/derleme-gerekmez-brightgreen)
![Tarayıcıda çalışır](https://img.shields.io/badge/çalışır-tarayıcında-orange)
![Bağımlılık](https://img.shields.io/badge/çözücü%20bağımlılığı-0-success)

### [▶ Canlı demoyu dene](https://aliozzkkan.github.io/voxfea/)

[English](README.md) · **Türkçe**

<img src="docs/screenshot-results.jpg" alt="VoxFEA'da çelik bir L braketin gerilme haritası, güvenlik katsayısı 3,7" width="100%">

</div>

---

## Neden?

Profesyonel simülasyon programları güçlü ama pahalı ve öğrenmesi zor. Oysa çoğu insanın aklındaki soru basit:

> *"Bir raf braketi tasarladım. 10 kg taşır mı?"*
> *"3D yazıcıda bir askı basıyorum. Kırılır mı?"*

VoxFEA bu soruyu birkaç tıklamayla cevaplar. Parçayı yükle, nereden tutulduğunu ve yükün nereye geldiğini tıkla, açık bir karar al: **rahatça taşır**, **sınırda** ya da **dayanmaz**. Bunun yanında güvenlik katsayısını, gerilme haritasını ve kalıcı olarak eğilmeden önce kaç kilogram taşıyabileceğini de görürsün.

## ✨ Özellikler

| | |
|---|---|
| 📐 **Hazır şekiller** | L braket (iç köşe radyüslü), konsol kiriş, kutu profil, raf tahtası, delikli plaka. Tüm ölçüler değiştirilebilir. |
| 📦 **STL yükleme** | Herhangi bir STL dosyasını sürükleyip bırak (binary ya da ASCII). Birim seçilebilir: mm, cm, m, inç. |
| 🖱️ **Tıklayarak kurulum** | Düz bir yüze tıklayınca yüzün tamamı seçilir, eğri yüzeyler fırçayla boyanır. Yükler **kilogram** cinsinden, istenen yönde girilir. |
| 🧱 **Malzemeler** | Çelik, paslanmaz çelik, alüminyum, PLA, PETG, ABS ve ahşap. İstersen kendi değerlerini gir. |
| 🎨 **Anlaşılır sonuçlar** | Gerilme, güvenlik katsayısı ve esneme haritaları. Hareketli şekil değişimi, işaretli en zayıf nokta, fareyle üzerine gelince değerler. |
| ⚠️ **Dürüst uyarılar** | Mesnet kenarındaki yapay gerilme tepelerini, büyük esnemeyi, kaba ağı ve yöne bağlı malzemeleri bildirir. |
| 🖨️ **Rapor** | Tek tıkla yazdırılabilir rapor (PDF olarak kaydedilebilir): tüm girdiler, sonuçlar, varsayımlar ve görüntü. |
| ⚡ **Hızlı** | Web Worker içinde çok seviyeli (multigrid) çözücü. Tipik parçalar 1 saniyenin altında çözülür. |

<div align="center">
<img src="docs/screenshot-setup.jpg" alt="Yüklenen STL çubuğun kurulumu: sabit uç mavi, yüklü bölge turuncu ve yük oku" width="100%">
<br><sub>Yüklenen bir STL çubuk: sabit uç mavi, fırçayla seçilen yük bölgesi turuncu.</sub>
</div>

## 🚀 Başlarken

**Sadece denemek mi istiyorsun?** [Canlı demoyu](https://aliozzkkan.github.io/voxfea/) aç, hiçbir şey kurman gerekmez.

Yerelde çalıştırmak için derleme adımı yok. Klasörü herhangi bir statik dosya sunucusuyla açman yeterli:

```bash
git clone https://github.com/aliozzkkan/voxfea.git
cd voxfea
npm start          # python3 -m http.server 5317 ile aynı
```

Sonra **http://localhost:5317** adresini aç. Klasör olduğu gibi GitHub Pages'e ya da herhangi bir statik barındırma hizmetine yüklenebilir.

## 🧭 Kullanım

1. **Parça**: hazır bir şekil seçip ölçülerini değiştir ya da bir STL dosyası bırak.
2. **Malzeme**: listeden seç ya da kendi değerlerini gir.
3. **Sabitleme ve yükler**: bir *sabit yüzey* (parçanın tutulduğu yer) ve bir *yük* (ağırlığın geldiği yer) ekle, sonra modelde yüzeylere tıkla.
4. **Analiz et**: kararı oku, haritaları incele, rapor oluştur.

## 🎯 Doğruluk

Sonuçlar test paketinde (`npm test`) ders kitabı çözümleriyle karşılaştırılır.

| Durum | VoxFEA | Analitik | Fark |
|---|---|---|---|
| Çelik konsol kiriş 100×10×10 mm, 100 N, uç sehimi | 0,1901 mm | 0,1920 mm (Timoshenko) | −%1,0 |
| Aynı kiriş, orta açıklıkta eğilme gerilmesi (voksel merkezi) | 21,94 MPa | 21,94 MPa | %0,0 |
| Aynı kiriş, orta açıklıkta yüzey gerilmesi | 29,53 MPa | 30,00 MPa | −%1,6 |
| Çam raf 600×200×18 mm, 25 kg, iki ucu ankastre, en büyük gerilme | 1,11 MPa | 1,13 MPa | −%1,8 |
| Aynı raf, orta açıklık sehimi | 0,142 mm | 0,142 mm | %0,0 |
| Ø12 mm yuvarlak çelik çubuk (STL), 10 kg konsol, sehim | 0,234 mm | 0,215 mm | +%9 ¹ |

¹ Eğri yüzeyler küplerden oluşan "basamaklara" dönüşür. Çözünürlük arttıkça fark azalır.

## ⚡ Performans

Orta çözünürlük, tek çekirdek, bir dizüstü bilgisayarda Node.js 24. İki çözücünün sonuçları birebir aynıdır (fark %10⁻⁶'dan küçük).

| Parça | Voksel | Basit çözücü (Jacobi-CG) | VoxFEA (multigrid) | Hızlanma |
|---|---:|---:|---:|---:|
| L braket | 5.871 | 1,82 sn · 600 it. | **0,44 sn** · 31 it. | 4,1× |
| Raf tahtası | 9.900 | 2,44 sn · 634 it. | **0,66 sn** · 47 it. | 3,7× |
| Delikli plaka | 6.252 | 0,82 sn · 286 it. | **0,42 sn** · 16 it. | 2,0× |
| Kutu profil (2 mm et) | 33.600 | 34,5 sn · 1.809 it. | **5,0 sn** · 106 it. | 6,9× |

Kendin ölçmek için `npm run bench` (ince çözünürlük için `RES=ince npm run bench`).

## 🔬 Nasıl çalışır?

<details>
<summary><b>Teknik ayrıntılar için tıkla</b></summary>

1. **Vokselleştirme** (`src/geometry.js`). Parça eşit boyutlu küplere bölünür. STL dosyaları dikey ışınlar gönderilip yüzey kesişmeleri sayılarak vokselleştirilir. Izgara parçaya ortalanır, voksel boyu en ince cidar tam sayıda voksel olacak şekilde yuvarlanır ve ana gövdeye bağlı olmayan parçacıklar atılır.
2. **Eleman** (`src/solver.js`). Her voksel, Wilson–Taylor *uyumsuz modlarıyla* zenginleştirilmiş 8 düğümlü bir hexa elemandır. Bu modlar, düz hexa elemanların eğilmede aşırı sert davranmasına yol açan kayma kilitlenmesini ortadan kaldırır. Tüm vokseller aynı olduğu için 24×24 rijitlik matrisi yalnızca bir kez hesaplanır.
3. **Çözücü** (`src/solver.js`, `src/worker.js`). Global matris hiç kurulmaz. Sistem, geometrik multigrid V-döngüsüyle ön koşullanan esnek eşlenik gradyan yöntemiyle çözülür:
   - Voksel ızgarası her seviyede 2× kabalaştırılır. Kaba vokselin rijitliği, içindeki dolu ince voksellerin oranıyla ölçeklenir; böylece ince cidarlar kaba seviyede kalınlaşmaz.
   - Chebyshev düzgünleştirici kullanılır, özdeğer sınırı her seviyede kuvvet iterasyonuyla ölçülür. En kaba seviye yoğun Cholesky ayrıştırmasıyla tam olarak çözülür.
   - En ince seviyede matris-vektör çarpımı düğüm tabanlıdır. Bir düğümün çevresindeki 8 voksel 256 farklı biçimde dolu ya da boş olabilir ve her desenin 27 komşulu katsayıları önceden hesaplanır. Bu, eleman eleman çarpıma göre yaklaşık 2,4 kat daha az işlem demektir.
4. **Gerilme** (`src/solver.js`). von Mises gerilmesi her vokselin 8 köşesinde, uyumsuz mod katkısı da dahil edilerek hesaplanır ve en büyüğü alınır. En büyük gerilme neredeyse her zaman yüzeyde oluşur; merkez değerleri kullanmak güvensiz olurdu.
5. **Sabitleme ve yükler** (`src/bc.js`). Sabit yüzeyler üç yönde de tutulur. Yükler seçilen alana eşit dağıtılır, istenirse parçanın kendi ağırlığı da eklenir.

</details>

## ⚠️ Sınırlar

- Doğrusal elastik, izotropik malzeme ve küçük şekil değiştirme varsayılır. **Temas, plastik akma, burkulma ve yorulma hesaba katılmaz.**
- Eğri yüzeyler küplerle yaklaşık temsil edilir, bu bölgelerdeki yerel gerilmeler yaklaşıktır.
- Sabit yüzeyler tamamen rijittir; bu, kenarlarında yapay gerilme tepeleri oluşturabilir. VoxFEA bu durumda uyarır ve bu kenarlar hariç güvenlik katsayısını da gösterir.
- Ahşap ve 3D baskı parçalar gerçekte yöne bağlıdır ama burada her yönde aynı kabul edilir.

> **VoxFEA ön tasarım ve öğrenme aracıdır. İnsan güvenliğini ilgilendiren her parçada tasarımı yetkin bir mühendise kontrol ettir.**

## 📁 Proje yapısı

```
index.html          Uygulama iskeleti
src/
  app.js            Arayüz ve uygulama durumu
  viewer.js         3B görünüm (three.js): seçim, renklendirme, şekil değişimi
  geometry.js       Şablonlar, STL okuma, vokselleştirme, yüzey seçimi
  bc.js             Sabitleme, yükler ve kendi ağırlığı
  solver.js         Eleman, multigrid çözücü ve gerilme hesabı
  worker.js         Çözücüyü arayüzü kilitlemeden çalıştırır
  materials.js      Malzeme kütüphanesi
test/
  beam.test.mjs     Kiriş teorisiyle doğrulama
  pipeline.test.mjs Geometri → yük → çözüm, uçtan uca
  bench.mjs         Hız karşılaştırması
examples/           Örnek STL dosyası
```

## 🗺️ Yol haritası

- [x] Çok seviyeli (multigrid) çözücü
- [ ] İngilizce arayüz (çoklu dil desteği)
- [x] GitHub Pages'te canlı demo
- [ ] 3D baskı modu: baskı yönüne göre katmanlar arası zayıflık
- [ ] Yerel ağ sıklaştırma ve otomatik yakınsama kontrolü
- [ ] Doğal frekans (titreşim) analizi
- [ ] WebGPU ya da çok çekirdekle daha da hızlı çözüm
- [ ] Projeyi bağlantıyla kaydetme ve paylaşma

## 🤝 Katkı

Issue ve pull request'ler memnuniyetle karşılanır. Pull request açmadan önce lütfen şunu çalıştır:

```bash
npm test
```

Sonuçları değiştiren yeni özellikler, bilinen bir analitik ya da referans çözümle karşılaştıran bir testle birlikte gelmelidir.

## 📄 Lisans

[MIT](LICENSE): ticari kullanım dahil serbestçe kullanabilir, değiştirebilir ve paylaşabilirsin.
