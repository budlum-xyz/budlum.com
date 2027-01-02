import type { Told } from '../../../lib/told.ts';

/** What the documents say, in Turkish. Every sentence is one of the protocol's own, only shorter. */
export const TR: Readonly<Record<string, Told>> = {
  consensus: { say: 'Her ağ kendi kuralını korur\nBudlum yalnız *kanıtını* sorar', text: [
    'Her sistem Budlum’a bir domain olarak bağlanır. Budlum onun içine karışmaz; bir sonucun orada gerçekten [kesinleştiğini](#finality) denetler ve herkesin kullanabileceği tek bir kayda yazar.'] },
  finality: { say: 'İki *şerit* de imzalamadan\nhiçbir şey kesinleşmez', text: [
    'Her 3 saniyede bir blok gelir: A şeridi önerir, B şeridi kilitler. İki şeridin de ayrı ayrı üçte ikisi imzalayınca kontrol noktası kesinleşir. Bu, testnette 15 ile 30 saniye sürer.',
    'Başka ağların yankısı kesinliğin derecesini yükseltir ama kesinlik onu beklemez. Bir şerit susarsa bloklar sürer, kesinlik o şerit dönene kadar bekler.'], whole: '/README.tr.md#bir-blok-nasıl-kesinleşir' },
  settlement: { say: 'Taşıyana değil\n*kanıta* bakılır', text: [
    'Bir domain bloğunu kendi kuralıyla kesinleştirir, sonucunu kanıtıyla birlikte gönderir. Budlum kanıtı o domainin [bağdaştırıcısıyla](#adapters) denetler, kanıtlanamayanı reddeder.',
    'Kanıtı herkes taşıyabilir, teminat gerekmez. İşe yarayan bir taşıma ücretinin bir bölümünü geri alır. Teminatı yalnız söz veren yatırır.'] },
  shared: { say: 'Ethereum’daki *teminat*\nBudlum’u da koruyabilir', text: [
    'Ethereum’da yeniden stake eden bir işletmeci, aynı teminatla Budlum validatörü de olabilir. Anahtarlar ayrıdır. Bu yoldan gelen ağırlık toplamın en çok yüzde 30’udur, tek başına hiçbir şeyi kesinleştiremez.',
    'Aynı yükseklikte iki ayrı bloğa imza atan iki ağda da ceza alır. Testnette henüz kapalı.'] },
  light: { say: 'Bütün zinciri indirmeden\n*kendin* doğrula', text: [
    'Hafif istemci tek bir güvenilir kontrol noktasından başlar. O nokta ağdan alınmaz, uygulamanın içinde gelir.',
    'Sonra gelen başlıkları ve iki şeridin imzalarını telefonda kendisi doğrular, işlemlerin gövdesini indirmez. Neyin doğru olduğunu söyler; verinin her an erişilebilir olduğunu söylemez.'] },

  validators: { say: 'Ağı iki *şerit* ayakta tutar\nsen birini seçersin', text: [
    'A şeridi blok önerir, oy verir ve dosyaların paylarını saklar. B şeridi her bloğu kilitler, kontrol noktasını tasdik eder. İkisinde de en az 1.000 BUD yatırılır.'] },
  guide: { say: 'Anahtar üret, teminat yatır\n*düğümü* aç', text: [
    'Şeridini seçtikten sonra üç komut yeter: `bud validator init`, `bud validator join`, `budlum-core`. Bir adres tek şeritte çalışır, şeridini ancak dönem sınırında değiştirir.',
    'Aynı anahtarı iki makinede çalıştırma, eski bir kopyasını geri getirme. İki farklı kontrol noktasına imza atmak teminatın tamamını yakar.'] },
  roles: { say: 'Görevin *konsensüs*\nyapay zekâ isteğe bağlı', text: [
    'Blok üretmek ve oy vermek validatörün asıl işidir. Tam sınıftaysan dosyaların paylarını da saklarsın. Yapay zekâya donanım vermek ayrı bir roldür, bunun için validatör olman gerekmez.',
    'Her rolün teminatı ayrıdır: yapay zekâdaki bir hata konsensüs payına dokunmaz.'] },
  delegation: { say: 'BUD’unu bir validatöre ver\n*ödülü* de riski de paylaş', text: [
    'Payın onun oy ağırlığına eklenir, gerçekten aldığı ödülden pay alırsın. Sabit bir getiri yoktur; validatör ceza alırsa sen de kaybedersin.',
    'Testnette komisyon en çok yüzde 20’dir. Ayrılmak 48 saat sürer, başka bir validatöre ise beklemeden geçersin.'] },
  node: { say: 'Zincir yeniden iner\n*anahtarın* inmez', text: [
    'Testnet düğümünü `budlum-core --config config/testnet.toml` başlatır. Her saat doğrulanmış bir yedek yazar, son 24’ünü tutar. Yedeğin olmasa da blokları öbür düğümlerden alır.',
    'Gizli dosyalarını şifreli, çevrimdışı ve iki ayrı yerde sakla. Kaybolan bir validatör anahtarı geri gelmez.'] },

  contracts: { say: 'Bildiğin *sözleşme*\ndeğişmeden çalışır', text: [
    'Ethereum, CosmWasm, Solana, Move ve BudZero sözleşmeleri tek zincirde, aynı BUD ile çalışır. Her ortamın kendi süreci vardır; biri çökerse düğüm ayakta kalır.'] },
  execution: { say: 'Beş ortam, tek zincir\ntek *durum*', text: [
    'Bütün ortamlar aynı BUD’u ve aynı durum kökünü paylaşır. Bir ortamdaki sözleşme öbür ortamdakini çağırabilir.',
    'Taban ücretin yüzde 10’u yakılır, yüzde 90’ı ödül havuzuna gider. Bahşiş bloğu üretenindir.'] },
  limits: { say: 'Neyin *olmadığı* da\naçıkça yazılı', text: [
    'Bir blok en çok 60 milyon, bir işlem en çok 15 milyon gaz harcar. Sözleşme kodu 512 KiB’ı, ortamlar arası çağrı 8 katı aşamaz.',
    'Ethereum’un blob işlemleri alınmaz, çünkü dosyanın yeri [B.U.D.](#bud) katmanıdır. Belge her reddin nedenini ve onu sınayan testi yazar.'] },
  parallel: { say: 'Aynı anda yürüse de\nsonuç *değişmez*', text: [
    'Birbirine dokunmayan aktarımlar aynı anda yürütülebilir. Sonuç, sırayla yürütülmüş gibi bayt bayt aynı çıkmak zorundadır; çakışan işlem sırasını bekler.',
    'Testnette henüz kapalı: bugün işlemler sırayla yürür.'] },

  budzero: { say: 'Yeniden hesaplama\n*kanıtına* bak', text: [
    'BudZero bir programı çalıştırır ve doğru çalıştığını gösteren bir STARK kanıtı üretir. Kanıta bakan, programı yeniden çalıştırmadan sonucu doğrular. Kanıt burada hiçbir zaman tek güvence değildir.'] },
  proofs: { say: 'Kanıtları *kanıtlayan*\ntek bir kanıt', text: [
    'Birçok kanıtı tek bir kanıtta toplar: okuyan hepsine değil, yalnız birine bakar. Yalnız özet fonksiyonlarına dayanır ve en az 128 bit güvenlik hedefler.',
    'Planın dokuz adımı da kodda. Bağımsız bir inceleme görmedi ve hiçbir konsensüs kuralı ona dayanmıyor.'] },
  hashes: { say: 'Her özet, hangi *hash* ile\nyazıldığını söyler', text: [
    'BudZero üç özet fonksiyonu kullanır: kanıtın içinde Poseidon, zincirde SHA3-256, dosya parçalarında BLAKE3. Hangisi olduğu kaydın ilk baytında yazar.',
    'Özetler 256 bittir. 64 bite kısaltılmış bir özet kabul edilmez.'] },

  ai: { say: 'Bir yanıtın ne kadar\n*doğrulandığı* bellidir', text: [
    'Her yanıt dört düzeyden birini taşır: hiç denetlenmemiş çıktıdan tam kanıta kadar. Yapay zekâ katmanı testnette henüz kapalı; önce doğrulaması tamamlanacak.'] },
  levels: { say: 'Dört *düzey* var\nhiçbiri geriye düşmez', text: [
    '0’da yanıt denetlenmemiştir. 1’de beş kişilik kurulun dördü aynı sonucu bulur. 2’de her adıma itiraz edilebilir; değer taşıyan işler en az bunu ister. 3’te tam bir kanıt vardır.',
    'Yanlış çıkan yanıt silinmez, çürütüldüğü yazılır.'] },
  status: { say: 'Neyin *çalıştığı* belli\nneyin beklediği de', text: [
    'Model kaydı, işletmeci teminatı ve veriye izinli erişim kodda çalışıyor. Bir çıkarımın kanıtını zincirde doğrulamak ise kapalı, çünkü kanıt çıktıyı henüz bağlamıyor.',
    'Yapay zekâ katmanı bu yüzden testnette kapalı.'] },

  security: { say: 'Tek bir *imzaya*\ngüvenilmez', text: [
    'Değer taşıyan her anahtar, farklı varsayımlara dayanan birden çok imza ister. Kod henüz bağımsız denetimden geçmedi ve ana ağ yok; bunu bilerek kullan.'] },
  policy: { say: 'Açığı herkese değil\nbize *özel* yaz', text: [
    'Bulduğun açığı GitHub’daki [özel bildirim formuyla](/security/advisories/new) gönder. Rapor da konuşma da düzeltme çıkana kadar gizli kalır. Nasıl yinelendiğini ve hangi sürümde gördüğünü yaz.',
    'Budlum henüz bir araştırma sürümüdür; düzeltmeler ana dala gelir.'] },
  quantum: { say: 'Bir imza düşse de\n*öbürü* tutar', text: [
    'Tam yetkili bir işlem üç imzayı birlikte ister: klasik Ed25519, kafes tabanlı ML-DSA-87 ve o cihaza ait bir hash imzası. Kesinlik iki ayrı hash ailesine dayanır.',
    'Bu bir garanti değildir: her iddia bir teste bağlıdır, bağımsız denetim ise henüz yapılmadı.'] },
  threats: { say: 'Saldırganı *güçlü* sayarız\nöyle tasarlarız', text: [
    'Model, saldırganın kuantum bilgisayarı olduğunu, bugünkü trafiği kaydedip ileride çözdüğünü ve bulduğu kırığı gizlediğini varsayar. Tasarım hepsine birden karşı yargılanır.',
    'Genesis, gizli anahtarını kimsenin bilmediği yem anahtarlar yayımlar. Biri kırılırsa zincir o imza türünü kendiliğinden kapatır.'] },

  networks: { say: 'Her ağ Budlum’a\nkendi *diliyle* gelir', text: [
    'Bağdaştırıcı, bir ağın kesinlik kanıtını okur. Geçit, o ağın istemcisine kendi dilinde yanıt verir. Budlum hiçbir varlığı kasada tutmaz.'] },
  adapters: { say: 'Başka bir ağın *kanıtını*\nokuyan kod', text: [
    'Bağdaştırıcı, bir ağın neyi kesinleştirdiğini Budlum’a söyler. Emin değilse reddeder, yarım yanıt vermez.',
    'Kaydolmak için doğru bir örneği kabul etmesi ve yazarının saydığı hataları tek tek reddetmesi gerekir. Bu onun doğru olduğunu kanıtlamaz; arkasında yatırılmış bir teminat durur.'] },
  gateways: { say: 'Bilmediğini *uydurmaz*\nkapısını gösterir', text: [
    'Geçit, başka bir ağın istemcisine onun diliyle yanıt verir; yanıt hep Budlum zincirinden okunur. Düğümler Ethereum, Solana ve Aptos dillerini konuşur.',
    'Yanıtlayamadığını adıyla reddeder, aynı soruyu yanıtlayan Budlum yöntemini söyler. Bugün bu dillerin küçük bir bölümü açık.'] },
  solana: { say: 'Solana istemcisi\n*dört* soruya yanıt alır', text: [
    'Düğüm sağlığını, sürümünü, slotunu ve blok yüksekliğini Solana’nın diliyle söyler. Bakiye ya da işlem için Budlum’un kendi yöntemini gösterir.',
    'Bu bir Solana düğümü değildir, öyleymiş gibi de davranmaz.'] },
  aptos: { say: 'Aptos’un sorduğunu *tanır*\nikisini kendi yanıtlar', text: [
    'On sekiz Aptos yolundan ikisi yanıtlanır: düğümün sağlığı ve zincirin bilgisi. Öbürleri açıkça reddedilir ve Budlum’daki karşılığı söylenir.',
    'İşletmeci isterse hepsini seçtiği bir Aptos düğümüne iletir. O zaman gelen yanıt Aptos’undur, Budlum’un değil.'] },
  ethereum: { say: 'Sözleşmen aynı\n*adresle* gelir', text: [
    'Ethereum’da ya da Sepolia’da kurduğun sözleşme, kodu ve deposu kanıtlanarak Budlum’da aynı adreste açılır. Taşımayı yalnız onu kuran imzalayabilir; bir fabrika sözleşmesinin kurdukları alınmaz.',
    'Oradaki ETH taşınmaz: sözleşme Budlum’da sıfır bakiyeyle başlar.'] },
  objects: { say: 'Varlık *kopyalanmadan*\nburada da yaşar', text: [
    'Başka bir ağdaki varlık, sarmalanmış bir kopyası basılmadan Budlum’da kullanılır. Tek kimliği vardır ve her an tek bir yerdedir. Evindeki karşılığı eksilirse o tür dondurulur, çıkış açık kalır.',
    'Testnette henüz kapalı.'] },
  bridge: { say: 'Köprü bir *kasa* değil\nkanıtla açılan bir kilit', text: [
    'Varlık kaynağında kilitlenir, Budlum’da kanıtıyla basılır, dönerken kilidi yine kanıtla açılır. Kimliğinin başında geldiği domainin numarası vardır; iki domain aynı kimliği alamaz.',
    'Dışarıdan gelen bir akış, yönetişim ona bir tavan koyana kadar reddedilir.'] },
  standards: { say: 'Başkalarının da okuduğu\n*biçimlerle* yazar', text: [
    'Ağ adı için CAIP-2, hesap için CAIP-10, adres için ERC-7930, zincirler arası emir için ERC-7683: cüzdanların ve ağların zaten bildiği biçimler.',
    'Başka ağlardaki hesaplarını Budlum hesabına bağlayabilirsin. Her biri kendi anahtarıyla imzalar, en çok sekiz tane.'] },
  apps: { say: 'Uygulama *yerinde* kalır\nsen BUD ile ödersin', text: [
    'Başka bir ağdaki uygulamayı Budlum’un içinden kullanmak için tasarlandı. Onu herkes kaydedebilir, ama kaydetmek sahiplik vermez: gerçek sahibi kendi ağından bir kanıtla gelir ve biriken ödemeyi alır.',
    'Testnette henüz kapalı.'] },

  bud: { say: 'Dosyan sende *mühürlenir*\nağa öyle çıkar', text: [
    'B.U.D., Budlum’un veri katmanıdır. İçerik cihazında şifrelenir, parçaları validatörlere dağılır. Zincir yalnız kaydını bilir; ne olduğunu ve gerçek boyunu bilmez.'] },
  storing: { say: 'Parçalara ayrılır\nkimse *bütününü* tutmaz', text: [
    'En sağlam sınıfta, tutanların üçte birinden azı kaybolsa da dosya geri gelir. Kaybolan pay başka bir validatörde yenilenir.',
    'Testnette 1 GiB’ı bir yıl saklamanın ücreti, sınıfına göre yaklaşık 1,1 ile 1,5 BUD’dur. Sınıfı da süreyi de sen seçersin.'] },
  sharing: { say: 'Kime açılacağını\n*sen* seçersin', text: [
    'Bir kişiyle, bir bağlantıyla, bir grupla ya da tek seferlik paylaşabilir, Polen’de satabilir veya herkese açabilirsin. Zincir içeriğin ne olduğunu da kime açıldığını da görmez.',
    'İzni geri alabilirsin, ama çoktan yapılmış bir kopyayı kimse geri çağıramaz. Herkese açılan içerik yeniden gizli olmaz.'] },
  video: { say: 'Dosya *videoya* dönüşür\nvideo yine dosyaya', text: [
    'İçerik düz metne, metin de QR karelerinden oluşan bir videoya çevrilir. Geri okununca aynı dosya bayt bayt ortaya çıkar. Metin bir tarif değil, verinin kendisidir.',
    'Kareleri bakan cihaz o an üretir. Kamerayla okumak testnette henüz kapalı.'] },
  deleting: { say: 'Silinen şey\n*gerçekten* silinir', text: [
    'Silme kesinleşince validatörler dosyanın paylarını bırakır. İçeriğin bir NFT’si varsa onu yakmak veriyi de siler.',
    'Başka bir içerik senin herkese açık dosyana dayanıyorsa dosya silinmez, yeni bir sahibe devredilir.'] },

  testnet: { say: 'Önce *deneme* ağı\nana ağ henüz yok', text: [
    'Testnet BUD’unun değeri yoktur ve ağ sıfırlanabilir; bir güvenlik olayı dışında bu en az 72 saat önce duyurulur. Genel adresler açılışta yayımlanacak.'] },
  wallet: { say: 'Bütün anahtarların\n24 *sözcükten* doğar', text: [
    '`bud wallet create` cüzdanı açar ve sözcükleri bir kez gösterir. Onları çevrimdışı ve her cihazdan ayrı tut: kök anahtar dahil hepsi onlardan türer.',
    'Her yeni cihaz hesaba kendi anahtarını ekler. [Sözcükler kaybolursa](#lost) mühürlü dosyaların açılmayabilir.'] },
  faucet: { say: 'Test BUD’u *bedava*\ndeğeri de yok', text: [
    'Musluk, küçük bir iş bulmacasını çözene 100 BUD verir: her adrese ve her IP adresine 24 saatte bir. `bud faucet request` bulmacayı senin yerine çözer.',
    '1 BUD, 1.000.000 birimdir.'] },
  numbers: { say: 'Testnetin *sayıları*', text: [], rows: [['Zincir kimliği', '45261'], ['Blok', '3 saniye'], ['Kontrol noktası', '5 blokta bir'], ['Kesinlik', '15 ile 30 saniye arası'], ['Validatör teminatı', 'en az 1.000 BUD'], ['Toplam arz', '100 milyon BUD'], ['Blok ödülü', 'yok']] },

  questions: { say: 'En çok bunlar\n*sorulur*', text: [] },
  what: { say: 'Tek *kanıt*\ntüm ağlar', text: [
    'Budlum, konsensüslerin konsensüsüdür: her ağ kendi kuralıyla çalışmayı sürdürür ve kesinleşen sonucunu kanıtıyla Budlum’a getirir. Bir ağda olan şey, öbüründe aracısız kullanılabilir.',
    'Bugün testnet aşamasında. Ana ağ yok ve kod bağımsız denetimden geçmedi.'], whole: '/README.tr.md' },
  valid: { say: 'Bloğa girince *geçerli*\nkesinleşince kalıcı', text: [
    'Çoğu işlem bloğa girdiği anda yürürlüğe girer. Değer bırakan, veri silen ya da anahtar bırakan işlemler [kesinliği](#finality) bekler.',
    '100.000 BUD ve üstünü bırakmak, başka bir konsensüs ailesinden de yankı ister.'] },
  silent: { say: 'Bloklar sürer\n*kesinlik* bekler', text: [
    'Kesinlik isteyen işlemler, şeridin üçte ikisi yeniden imzalayana kadar bekler. A şeridi bir dakika blok önermezse yerine B şeridinin kilit liderleri dakikada bir blok önerir.',
    'Yankı veren ağlar susarsa kesinlik sürer, yalnız derecesi yükselmez.'] },
  record: { say: 'Zincirde yalnız\n*kaydı* durur', text: [
    'Verinin kendisi validatörlerin disklerindedir, mühürlüyse şifreli durur.',
    'NFT’nin altındaki metin bir tarif değil, içeriğin düz metin hâlidir: içerik ondan bayt bayt geri gelir.'] },
  lost: { say: 'Harcamaya devam edersin\n*kuralları* değiştiremezsin', text: [
    'Anahtar dosyası duran bir cihaz harcamayı sürdürür, ama hesabın kurallarını yalnız sözcüklerden türeyen kök anahtar değiştirir.',
    'Önceden koruyucu payları kurduysan onlar veri anahtarını geri getirir, sözcükleri değil. İkisi de yoksa mühürlü verin açılamaz.'] },
  alone: { say: 'Tek cihaz yetmez\nağ *birlikte* kurulur', text: [
    'Budlum’un tek cihazlık bir kipi yoktur; Garden da birden çok cihaz ister.',
    'En küçük sağlıklı ağda sekiz A ve sekiz B şeridi validatörü, dört PoA yetkilisi, dört BFT validatörü ve en az bir PoW madencisi vardır; her biri kendi makinesinde.'] },

  contributing: { say: 'Küçük bir *düzeltme* de\nkatkıdır', text: [
    'Kod Rust ile yazılır. Depoyu al, `cargo build` ile derle, `cargo test --lib` ile sına.',
    'Büyük bir değişiklikten önce konu aç, isteğini tek konuda tut. Bulduğun güvenlik açığını herkese açık yazma, [özel olarak](#policy) bildir.'] },
};
