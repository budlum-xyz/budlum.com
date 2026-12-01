# Yerel doğrulama sonuçları

**Tarih:** 1 Aralık 2026, UTC.

**Kapsam:** Garden, aynı fiziksel Linux makinesinde bağımsız ağ ad alanlarına sahip sanal hostlarla çalıştırıldı. Farklı fiziksel veya uzak sunucular arasında çalışma doğrulanmadı.

| Kontrol | Geçen | Başarısız | Atlanan |
|---|---:|---:|---:|
| Upstream Garden kabul senaryoları | 18 | 0 | 0 |
| Upstream gerçek NAT testi | 1 | 0 | 0 |
| Yeni bağımsız host laboratuvarı | 10 | 0 | 0 |
| Salt okunur durum servisi birim testleri | 10 | 0 | 0 |
| Üretim paketi, masaüstü ve mobil tarayıcı testleri | 16 | 0 | 0 |

Üretim React derlemesi başarılıdır. Yeni laboratuvar ayrıca ikinci kez başlatıldı ve kapatıldı. Mevcut canlı ağ ad alanları değişmeden kaldı; ikinci koşumun ad alanları temizlendi.

## Gerçek kaynak ve ağ

- Budlum kaynak deposu: https://github.com/budlum-xyz/budlum
- Sabit kaynak revizyonu: `01a59658b32b855689e46d81dbfa718df3473702`
- Çekirdeğin izlenen dosyaları değiştirilmedi.
- Host, iki doğrulayıcı ve iki NAT yönlendiricisinin kernel ağ kimlikleri `live-lab-topology.json` içinde.
- Tüm düğümler aynı Garden zincirine katıldı.
- Özel ağdaki doğrulayıcılar arasında mesaj, gerçek PNG ve gönderi taşındı.
- Mesaj kesinliği bütün düğümlerde görüldü. PNG baytları ve çözülen metinler eşleşti.
- Canlı web testi gerçek API gözlemine bağlandı. Bu testte fixture veya sahte Garden sonucu kullanılmadı.

## Kanıtlar

- `summary.json`: kapsam, sonuçlar, sınırlar ve düzeltilen ilk denemeler.
- `garden-verification.json`: gerçek komutlar, çıkış kodları, süreler ve log hash'leri.
- `garden-scenario.log.txt` ve `garden-nat.log.txt`: değiştirilmemiş upstream test çıktıları.
- `live-lab-verification.json`: ayrı sanal hostların uçtan uca kontrol sonuçları.
- `lab-cleanup.json`: ikinci laboratuvarın mevcut ağı etkilemeden temizlenmesi.
- `browser-results.json`: üretim paketinde Playwright sonuçları.
- `unit-tests.log.txt`: durum servisinin test çıktısı.
- `web-build-final.log.txt`: başarılı TypeScript ve Vite üretim derlemesi.
- `source-sha256.json`: teslim edilen kaynak ve varlıkların parmak izleri.
- `figma-comparison.json`: özgün Figma render'ına karşı masaüstü görüntü farkı ölçümü. Piksel düzeyinde kusursuz eşleşme iddiası değildir.

Orijinal log adlarına `.txt` eklendi; içerikleri değiştirilmedi. Orijinal log hash'leri böylece doğrulanabilir.

## Sınırlar ve düzeltmeler

İlk Rust derlemesi kernel tarafından bellek yetersizliği nedeniyle durduruldu. Tek Cargo işi ve geçici swap ile aynı kaynak başarıyla derlendi. Swap sonradan kaldırıldı. Konsensüs, kriptografi, bağımlılık sürümleri veya test beklentileri değiştirilmedi.

Yeni tarayıcı testindeki geniş DOM türü son TypeScript kontrolünde yakalandı. Görüntü öğesi türü doğru biçimde daraltıldı. Son derleme ve bütün yerel tarayıcı testleri geçti.

Uzak fiziksel host adresleri ve SSH/bulut erişimleri verilmediğinden çok-makineli veya genel internet dağıtımı yapılmadı. Ana ağ, bütün Budlum test paketi ve performans/kapasite sınırları bu doğrulamanın kapsamı değildir.

GitHub iş akışları yerel sonuçlardan ayrıdır. Ağır `Garden acceptance` iş akışının dosyası vardır; GitHub üzerinde çalıştırıldığı iddia edilmez. Otomatik web iş akışında canlı Garden olmadığı için yalnızca ona bağlı tarayıcı testleri açıkça atlanır. Bu klasördeki yerel üretim tarayıcı koşumunda ise canlı Garden zorunluydu ve hiçbir test atlanmadı.
