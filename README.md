# Budlum web

İstenen Figma tasarımının React ve TypeScript uygulaması. Depo özeldir:
https://github.com/budlum-xyz/budlum-web

Gerçek koşum sonuçları ve kapsam sınırları: [doğrulama raporu](verification/RESULTS.md).

## Tasarım kaynağı

- Figma: https://www.figma.com/design/t144j39IzmJn20oI01jtey/budlum?node-id=2273-1012
- Ana düğüm: `2273:1012`.
- Özgün taş/bahçe illüstrasyonu, desen, amblem, yazı logosu ve başlık kullanılır.
- Ana sayfa tek bir ekran görüntüsü değildir. Dekoratif varlıklar ayrı katmanlardır; gezinme, bağlantılar ve diğer sayfalar gerçek React bileşenleridir.
- Renk tabanı `#060705`, yazı rengi `#fbfcfa`. Arayüz yazı tipi yerel sunulan Bricolage Grotesque'tir.
- Tasarımın alt çerçevesi ve taşan illüstrasyonu korunur. Mobil düzen, masaüstü tasarımından uyarlanmıştır.
- Kaynak dosya, düğümler, dışa aktarım sürümü ve varlık SHA-256 değerleri `design/figma-source.json` içinde kayıtlıdır.
- Figma sonradan istek sınırına ulaştı. Arka planın koyu kesikleri indirilen özgün render'dan çıkarıldı. Yeni veya yapay zekâyla üretilmiş görsel kullanılmadı.
- Figma düğümünde prototip etkileşimi yoktu. Docs, menü ve Garden bağlantıları bu uygulamanın işlevsel gezinme kararlarıdır.

## Çalıştırma

Node.js 22.12 veya daha yenisi gerekir.

```bash
npm ci
npm run api
```

Başka bir terminalde:

```bash
npm run dev
```

- React: `http://localhost:5173`
- Salt okunur durum servisi: `http://localhost:8787/api/health`
- Ana sayfa: `/`
- Dokümantasyon: `/docs`
- Gerçek Garden gözlemleri: `/garden`

Tarayıcı yalnızca göreli `/api` adreslerini kullanır. Vite, istekleri ayrı durum servisine iletir. `.e2b.app` önizleme hostları izinlidir.

```bash
npm run build
npm run preview
```

Üretim çıktısı `dist/` altındadır. Kalıcı alan adı, DNS veya genel internetten erişilen bir Garden dağıtımı bu yerel önizlemenin parçası değildir.

## Garden'ın ne olduğu

Bu projede Garden, **Budlum çekirdeğinin Rust modülüdür**, Garden.io aracı değildir.
Kaynak: https://github.com/budlum-xyz/budlum/tree/01a59658b32b855689e46d81dbfa718df3473702/src/garden

Testler gerçek `budlum-core` düğümlerini, gerçek Garden zincirini, gerçek libp2p ağını ve içerik depolamasını kullanır. Çekirdeğin konsensüs veya güvenlik kuralları değiştirilmez.

## Ayrı host laboratuvarı

Laboratuvar, Linux ağ ad alanlarında bağımsız ağ yığınları oluşturur:

```text
                          Garden host
                         203.0.113.1
                         /          \
            198.51.100.1              198.51.100.5
                  |                        |
            198.51.100.2              198.51.100.6
              NAT router 1             NAT router 2
                10.1.0.1                 10.2.0.1
                  |                        |
              Validator 1              Validator 2
                10.1.0.2                 10.2.0.2
```

Bu, **aynı fiziksel makinede ayrı sanal ağ hostları** demektir. Farklı fiziksel sunucular, bulut sağlayıcıları veya gerçek internet bağlantıları üzerinde bir dağıtım doğrulanmış sayılmaz. Bunun için ayrıca kullanıcıya ait host adresleri ve erişimleri gerekir.

### Ön koşullar

- Atılabilir bir Linux geliştirme ortamı.
- `iproute2`, `iptables`, `curl`, Python 3.11+, `sudo`, `setpriv`.
- Laboratuvarın ağ ad alanı işlemleri için parolasız sudo.
- Budlum kaynağının sabitlenmiş Rust sürümü: `1.97.1`.
- Rust derlemesi için `protobuf-compiler`, `pkg-config`, `libssl-dev`, `cmake`, `clang`, `lld`.
- Yeterli derleme belleği. Bu çalışmada küçük sandbox'taki ilk derleme bellek yetersizliğiyle durdu; tek Cargo işi ve geçici swap ile tekrarlandı. Hiçbir protokol kuralı gevşetilmedi.

Kaynağı getirip sabit revizyona geçin:

```bash
git clone https://github.com/budlum-xyz/budlum.git ../budlum
git -C ../budlum checkout 01a59658b32b855689e46d81dbfa718df3473702
```

Önce değişmemiş upstream kabul testlerini çalıştırmak ve ardından ağı açık tutmak için:

```bash
CARGO_BUILD_JOBS=1 \
CARGO_PROFILE_DEV_DEBUG=0 \
CARGO_PROFILE_TEST_DEBUG=0 \
CARGO_INCREMENTAL=0 \
RUSTFLAGS='-C link-arg=-fuse-ld=lld' \
npm run garden:lab -- --core ../budlum --verify-first
```

Yalnızca upstream doğrulama:

```bash
npm run garden:verify -- --core ../budlum
```

Derlenmiş düğümle tek seferlik bağımsız ağ deneyi:

```bash
npm run garden:lab -- --core ../budlum --once
```

Laboratuvar varsayılan olarak çalışmaya devam eder. Ctrl+C veya SIGTERM, sadece bu koşumun oluşturduğu rastgele isimli ağ ad alanlarını ve kendi düğümlerini kapatır. Mevcut bir host ağına rota veya güvenlik duvarı kuralı eklemez. Upstream testlerinin sabit ad alanları önceden varsa doğrulayıcı bunları silmek yerine durur.

### Gerçek kontroller

- Host, doğrulayıcılar ve NAT yönlendiricilerinin ayrı kernel ağ kimlikleri.
- Hostun özel doğrulayıcı ağlarına doğrudan rotası olmaması.
- Davet ile aynı Garden zincirine katılım.
- NAT arkasındaki doğrulayıcıların yalnızca hosta bağlanması.
- Tüm düğümlerde aynı işlemin kesinleşmesi ve gerekli imza sayısı.
- Mesajın başka doğrulayıcıda değişmeden çözülmesi.
- Gerçek PNG'nin diğer özel ağa bayt bayt aynı ulaşması.
- Ters yöndeki gönderinin host ve diğer doğrulayıcı tarafından alınması.
- Ortak akışın aynı yayınları göstermesi.

Upstream senaryo ayrıca host ayrılması/dönüşü, katılımcı ayrılması, veri temizliği, host onaylı kabul ve halka açık RPC sınırını kapsar.

### Kanıt dosyaları

- `.runtime/evidence/garden-verification.json`: kaynak revizyonu, komutlar, süreler, çıkış kodları, test sonuçları ve log hash'leri.
- `.runtime/evidence/*.log`: değiştirilmemiş test çıktıları.
- `.runtime/labs/<run>/topology.json`: gerçek kernel ağ ad alanı kimlikleri.
- `.runtime/labs/<run>/verification.json`: bağımsız ağ deneyi ve ikili dosya hash'i.
- `.runtime/garden-state.json`: canlı gözlemler. Uygulama bayat veriyi başarı saymaz.

## Web ve API testleri

```bash
npm test
npm run build
npx playwright install --with-deps chromium
npm run test:e2e
```

Canlı Garden dahil tam tarayıcı kontrolü, çalışan laboratuvar gerektirir:

```bash
GARDEN_REQUIRE_LIVE=1 npm run test:e2e
```

Canlı ağ seçeneği yokken yalnızca ilgili iki tarayıcı testi açıkça atlanır. Hata durumu arayüz testleri etiketlenmiş fixture kullanır; bunlar Garden'ın çalıştığına kanıt değildir. Canlı Garden testi hiçbir fixture kullanmaz ve taze gerçek gözlem gerektirir.

Ekran görüntülerini üretmek için:

```bash
node scripts/capture.mjs
```

## Güvenlik sınırı

- GitHub veya Figma anahtarları repoya, React paketine veya istemciye girmez.
- Garden operatör RPC'si her ağ ad alanının yerel loopback adresinde kalır.
- Web servisi hiçbir operatör RPC metodunu dışarı aktarmayan, yalnızca GET/HEAD kabul eden bir gözlem servisidir.
- Davetler, özel anahtarlar, dahili dosya yolları ve bilinmeyen alanlar istemci yanıtına aktarılmaz.
- Eksik, bozuk veya bayat gözlem `503` ve açık bir hata durumu üretir.
- Sayfa devnet ile gerçek çok-makineli dağıtım arasındaki farkı görünür biçimde belirtir.

## Sürekli entegrasyon

`Website checks` her push ve pull request'te derleme, birim testi ve masaüstü/mobil tarayıcı testlerini çalıştırır. `Garden acceptance` ağır Rust testlerini ve ağ ad alanı deneyini elle başlatılan ayrı bir iş akışında çalıştırır. Bu iş akışlarının dosyalarının mevcut olması, GitHub'da başarıyla çalıştıkları anlamına gelmez; gerçek koşum durumu ayrıca raporlanır.

## Dosyalar

```text
src/                    React sayfaları ve duyarlı stil
public/assets/          Optimize özgün Figma varlıkları
server/                 Salt okunur durum servisi
scripts/garden/         Gerçek çekirdek doğrulayıcı ve ağ laboratuvarı
tests/unit/             Durum servisi testleri
tests/e2e/              Playwright ve erişilebilirlik kontrolleri
design/                 Figma kaynak ve hash kaydı
```
