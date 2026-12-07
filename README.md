# Promptly Visual Agent

Promptly'nin ana reposundan ayrı çalışan otomatik Visual Trend Generator.

## Akış

GitHub Actions → güncel görsel trend sinyalleri + dışarıdaki popüler promptlar → Cloudflare AI ile özgün konsept → FLUX.1 Schnell görseli → Promptly özel taslağı + görsel eki.

## Güvenlik

- Promptly API key yalnız GitHub Actions secret olarak kullanılır.
- Cloudflare API token ve account ID yalnız GitHub Actions secret olarak kullanılır.
- Otomatik yayınlama yoktur; oluşturulan içerik private draft olarak kalır.
- Ana Promptly uygulama reposuna kod yazılmaz.

## Zamanlama

Her 30 dakikada bir (`*/30 * * * *`). İki tetikleyici vardır: GitHub Actions `schedule` ve `scheduler/` altındaki Cloudflare Worker (`workflow_dispatch`). GitHub zamanlanmış workflow'ları yük altında geciktirebilir veya atlayabilir; bu yüzden Worker asıl güvenilir tetikleyicidir. `concurrency` ayarı aynı anda tek çalıştırma sağlar. Ayrıca GitHub Actions içinden manuel çalıştırılabilir.

## Sağlayıcılar

- Popüler prompt araştırması (her çalışmada bu üç kaynaktan biri rastgele seçilir, 4 prompt alınır):
  - **Civitai**: haftanın/ayın en çok tepki alan görselleri ve prompt'ları (tepki sayısı ile sıralı).
  - **GitHub prompt kütüphaneleri**: `YouMind-OpenLab/awesome-nano-banana-pro-prompts`, `Evolink-AI/awesome-gpt-image-2-API-Prompts` (README'den ayrıştırılır; Evolink'te X yazarı ve tweet linki de gelir).
  - **X**: Google News RSS üzerinden `site:x.com` + Midjourney bayrakları (`--sref`, `--ar`, `prompt:`) ile son günlerin paylaşımları.
  - Cinsel, şiddet ve siyasi içerik anahtar kelime filtresiyle elenir. Model bu prompt'ları kopyalamaz, neden sevildiklerini yeni bir konsepte uygular; kullanılan kaynak açıklamaya kredi olarak eklenir.
  - Promptly'nin kendi kütüphanesi bilerek kaynak olarak kullanılmaz (ajanın kendi çıktısını okumasını önlemek için).
- Trend sinyalleri: Google News RSS, Google Trends, Wikipedia, dev.to, Wikimedia, Hugging Face
- Konsept üretimi: Cloudflare Workers AI, Llama 3.2 3B
- Görsel üretimi: Cloudflare Workers AI, FLUX.1 Schnell
- Draft + görsel depolama: Promptly API / media-upload

## GitHub Secrets

- PROMPTLY_API_KEY
- CLOUDFLARE_API_TOKEN
- CLOUDFLARE_ACCOUNT_ID

Secret değerlerini repoya commit etmeyin.
