# Hamdi Photography teknik veri akışları

Bu envanter 4 Aralık 2026 üretim denetimine ve eşitlenen kaynak sürümüne dayanır. Siteye yayımlanan aydınlatma metni değildir. Önceki incelemedeki taslak ve kanıtlar [KVKK inceleme notunda](privacy-kvkk-review.md) korunur.

| Akış | Veri ve hedef | Teknik kontroller ve kanıt sınırı |
| --- | --- | --- |
| Nur danışma | Mikrofon sesi, ziyaretçi tarayıcısından Google Gemini Live'a geçer. Cloudflare Worker oturum ve kısa ömürlü bağlantı erişimini yönetir. | Yaş beyanı ve ses tercihi ayrı. İzin aynı tarayıcı sekmesinde hatırlanabilir; geri çekme gelecekteki aktarımı durdurur. Canlı durum 120 saniyelik pilotu bildirir; gerçek proje, model yetkisi, işleme ve kota şartları teyit edilmedi. |
| Rehberli çekim talebi | Ses seçilirse ses Cloudflare Workers AI ile yazıya çevrilir. E-posta kanalı Web3Forms üzerinden stüdyo posta kutusuna iletir. Arşiv akışı talep numarası, hizmet ve önerilen zamanı Apps Script'e gönderebilir. | Ses tercihi talep bilgilendirmesinden ayrıdır, yazılı yol kullanılabilir. Geçici oturum, kuyruk ve API kotaları kaynakta mevcut. Doğrulanmış 7 günlük form ayarı posta, yedek veya arşiv kopyaları için silme kanıtı değildir. |
| Manuel talep | Ziyaretçi seçerse tarayıcıdaki taslak metin Gmail'e taşınır; gönderimi ziyaretçi yapar. | Mikrofon şartı yok. Bilgilendirme ve form öncesi akış kontrol edildi. İşletme posta kutusunun fiilî saklama ve silme süresi henüz belgelenmedi. |
| Altyapı ve statik varlıklar | Cloudflare Worker, AI, statik varlıklar ve dört Durable Object. Tarayıcıda Google Fonts ve Cloudflare Insights istekleri gözlendi. | Anahtarlar Worker secret bağlantılarıdır. Genel API durum yanıtları no-store. Tarihsel kuyruk/nesne depolaması, Cloudflare günlük saklama ve analitik yapılandırması ayrıca teyit edilmeli. D1/KV bağlantısı görülmedi. |

## İnceleme ve kanıt sahipliği

- Yeni sağlayıcı, alıcı, kullanım amacı, veri alanı veya saklama değişikliği için envanteri ve ilgili aydınlatmayı veri işlenmeden önce yeniden değerlendirin. Sağlayıcı sözleşmesi, olası alt işleyenler ve yurt dışı aktarım dayanağı işletme dosyasında tutulmalıdır.
- Arşiv, posta, sağlayıcı formu ve Worker oturumları ayrı kopyalardır. Her biri için onaylı saklama süresi, silme yöntemi, yedek davranışı ve kontrol sahibi gereklidir. Kanıt olmadan azami silme süresi beyan edilmez.
- Kurul kararı, onaylı nihai metinlerin ve ilgili kişi başvuru yolunun yerine geçmez. Aydınlatma, isteğe bağlı ses izninden bağımsız kalır. Olay yönetimi için [müdahale planına](veri-ihlali.md) bakın.
