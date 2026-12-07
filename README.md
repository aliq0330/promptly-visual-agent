# Promptly Visual Agent

Promptly'nin ana reposundan ayrı çalışan otomatik Visual Trend Generator.

## Akış

GitHub Actions → güncel görsel trend sinyalleri + Promptly'nin popüler promptları → Cloudflare AI ile özgün konsept → FLUX.1 Schnell görseli → Promptly özel taslağı + görsel eki.

## Güvenlik

- Promptly API key yalnız GitHub Actions secret olarak kullanılır.
- Cloudflare API token ve account ID yalnız GitHub Actions secret olarak kullanılır.
- Otomatik yayınlama yoktur; oluşturulan içerik private draft olarak kalır.
- Ana Promptly uygulama reposuna kod yazılmaz.

## Zamanlama

Her 30 dakikada bir (`*/30 * * * *`). İki tetikleyici vardır: GitHub Actions `schedule` ve `scheduler/` altındaki Cloudflare Worker (`workflow_dispatch`). GitHub zamanlanmış workflow'ları yük altında geciktirebilir veya atlayabilir; bu yüzden Worker asıl güvenilir tetikleyicidir. `concurrency` ayarı aynı anda tek çalıştırma sağlar. Ayrıca GitHub Actions içinden manuel çalıştırılabilir.

## Sağlayıcılar

- Popüler prompt araştırması: Promptly herkese açık `prompts/popular` endpoint'i (anahtar gerekmez). Beğeni/kayıt/kopya skoru en az 3 olan görsel promptlar arasından rastgele 3 tanesi seçilir. Model bunları kopyalamaz, neden sevildiklerini (format, kişiselleştirme, değişken mantığı) yeni bir konsepte uygular; kullanıldığında açıklamaya kaynak kredisi eklenir. Yalnızca `all`/`year` dönemleri kullanılır, çünkü kısa dönemler ajanın kendi taslaklarıyla dolar.
- Trend sinyalleri: Google News RSS, Google Trends, Wikipedia, dev.to, Wikimedia, Hugging Face
- Konsept üretimi: Cloudflare Workers AI, Llama 3.2 3B
- Görsel üretimi: Cloudflare Workers AI, FLUX.1 Schnell
- Draft + görsel depolama: Promptly API / media-upload

## GitHub Secrets

- PROMPTLY_API_KEY
- CLOUDFLARE_API_TOKEN
- CLOUDFLARE_ACCOUNT_ID

Secret değerlerini repoya commit etmeyin.
