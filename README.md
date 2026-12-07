# Promptly Visual Agent (Image Painter)

Promptly'nin ana reposundan ayrı çalışan otomatik **görsel üretici**. Prompt'u kendisi yazmaz; ChatGPT'nin Promptly'ye kaydettiği hazır prompt taslaklarına görsel üretip ekler.

## Rol dağılımı

| Kim | Ne yapar |
|---|---|
| **ChatGPT** (`chatgpt/promptly-trend-prompt-skill.md`) | Trend araştırması yapar, özgün Türkçe prompt şablonu yazar, değişkenleriyle birlikte Promptly'ye **özel taslak** olarak kaydeder. Görsel üretmez. |
| **Bu repo** (GitHub Actions + Cloudflare) | Taslağı bulur, değişkenleri varsayılan değerleriyle doldurur, FLUX ile görseli üretir ve taslağa ekler. |

## Akış

1. ChatGPT taslağı kaydederken etiketlerine **`gorsel-bekliyor`** ekler.
2. Her 30 dakikada bir workflow çalışır ve son 20 özel taslağı kontrol eder.
3. `gorsel-bekliyor` etiketli, görsel türündeki taslaklar bulunur (en eski önce, çalışma başına en fazla 3).
4. Prompt'taki `{değişken}` ve `{{değişken}}` tokenları varsayılan değerleriyle doldurulur (Türkçe harfli adlar dahil).
5. Dolu Türkçe prompt Cloudflare Workers AI (Gemma) ile İngilizceye çevrilir; FLUX İngilizceyi çok daha iyi izler. Çeviri başarısız olursa özgün metin kullanılır.
6. FLUX.1 Schnell görseli üretir.
7. Görsel taslağa eklenir ve **`gorsel-bekliyor` etiketi kaldırılır**. Bu, taslağın tamamlandığının işaretidir; aynı taslağa ikinci kez görsel üretilmez.

Bekleyen taslak yoksa çalışma hiçbir şey yapmadan başarıyla biter.

## Etiket sözleşmesi

| Etiket | Anlamı |
|---|---|
| `gorsel-bekliyor` | Prompt hazır, görsel üretilecek. Etiket yoksa ajan taslağa dokunmaz. |
| `referans-gerekli` | Kullanıcının kendi fotoğrafı gerekir. Ajan bu taslağı atlar, görseli kullanıcı üretir. |

Senin elle oluşturduğun taslaklar etiketsiz olduğu için asla otomatik çizilmez.

## Güvenlik

- Otomatik yayınlama yoktur; her şey özel taslak olarak kalır.
- Promptly API key ve Cloudflare bilgileri yalnız GitHub Actions secret olarak kullanılır.
- Ana Promptly uygulama reposuna kod yazılmaz.

## Zamanlama

Her 30 dakikada bir (`*/30 * * * *`). İki tetikleyici vardır: GitHub Actions `schedule` ve `scheduler/` altındaki Cloudflare Worker (`workflow_dispatch`). GitHub zamanlanmış workflow'ları yük altında geciktirebilir veya atlayabilir; bu yüzden Worker asıl güvenilir tetikleyicidir. `concurrency` ayarı aynı anda tek çalıştırma sağlar. Worker workflow'u dosya adıyla çağırdığı için `visual-trend-generator.yml` yeniden adlandırılmamalıdır.

## Hata durumları

- Görsel üretimi veya ekleme başarısız olursa etiket kalır, bir sonraki çalışmada yeniden denenir ve çalışma hata ile biter.
- Görsel eklendi ama etiket kaldırılamadıysa çalışma hata verir; taslak tekrar çizilebilir. Loglardan fark edilir.
- `409` çakışmasında (taslak bu arada değiştiyse) etiket güncellemesi 3 kez yeniden denenir.

## Sağlayıcılar

- Görsel üretimi: Cloudflare Workers AI, FLUX.1 Schnell
- Prompt çevirisi: Cloudflare Workers AI, Gemma
- Taslak okuma/yazma ve görsel depolama: Promptly API (`/me/prompts`, `media-upload`)

## GitHub Secrets

- PROMPTLY_API_KEY (okuma ve yazma izni)
- CLOUDFLARE_API_TOKEN
- CLOUDFLARE_ACCOUNT_ID

Secret değerlerini repoya commit etmeyin.

## Not

Önceden bu repo trend araştırmasını ve konsept yazımını kendisi yapıyordu (Civitai, GitHub, X, Google News kaynakları). Bu iş ChatGPT'ye taşındı. Eski kod git geçmişinde duruyor (PR #5, commit `c202215`).
