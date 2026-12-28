[English](README.md) | [Türkçe](README.tr.md)

# laterkit

[`fetchLater()`](https://developer.mozilla.org/en-US/docs/Web/API/Window/fetchLater) API'si için sıfır bağımlılıklı TypeScript araç seti.

## `fetchLater` nedir, boşluk nerede?

Chromium, **Fetch Later** arayüzünü sunar (`window.fetchLater`, Chrome / Edge 135+). Bu API, terk edilen PendingBeacon önerisinin standart karşılığıdır. Ertelenmiş istek; belge yok edilene, geri/ileri önbelleğine girene veya isteğe bağlı `activateAfter` süresi dolana kadar bekler. Çağrı, salt okunur `activated` alanı olan bir `FetchLaterResult` döndürür. Yanıt yok sayılır; analitik ve RUM işaretçileri için doğru model budur.

Safari ve Firefox bu API'yi henüz uygulamaz. npm üzerinde bakımı yapılan bir kütüphane yoktur: `pending-beacon-polyfill@0.1.0` (2022) terk edilmiştir ve eski API'yi hedefler. Üretim kodu hâlâ `navigator.sendBeacon` ile `visibilitychange` / `pagehide` dinleyicilerini elle kurar.

**laterkit** bu boşluğu doldurur: özellik tespiti, keepalive / `sendBeacon` yedekli tipli `deferFetch` sarmalayıcısı, tek bekleyen ertelenmiş isteği güncel tutan bir beacon kuyruğu ve React kancaları.

## Özellikler

- `isFetchLaterSupported()` — SSR ve Node ortamında güvenli
- `deferFetch(url, init?)` — varsa yerel `fetchLater`, yoksa yaşam döngüsü yedeği
- Yedek gönderim: `fetch(..., { keepalive: true })`, ardından POST gövdeleri için `navigator.sendBeacon`
- `createBeaconQueue(options)` — JSON olaylarını biriktirir, her enqueue'da iptal edip yeniden kaydeder, boyut sınırlarına ve `QuotaExceededError` durumuna uyar
- JSON dizi ve NDJSON serileştiricileri
- React 18+ için `laterkit/react` kancaları
- ESM + tip bildirimleri, çalışma zamanı bağımlılığı yok

## Kurulum

laterkit GitHub üzerinden kurulur (npm'e yayınlanmaz):

```bash
npm install github:yilmazmurad/laterkit
```

Paketin `prepare` betiği kurulum sırasında `dist` üretir.

## Kullanım

### Özellik tespiti

```ts
import { isFetchLaterSupported } from "laterkit";

if (isFetchLaterSupported()) {
  // Yerel ertelenmiş fetch kullanılabilir.
}
```

### Ertelenmiş fetch

```ts
import { deferFetch } from "laterkit";

const handle = deferFetch("/analytics", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ event: "page_view" }),
  activateAfter: 60_000,
});

handle.abort();

handle.update("/analytics", {
  method: "POST",
  body: JSON.stringify({ event: "page_view", engaged: true }),
});

console.log(handle.activated);
```

### Beacon kuyruğu

`fetchLater` istekleri değiştirilemez. Kuyruk **tam olarak bir** bekleyen ertelenmiş istek tutar; her `enqueue` çağrısında öncekini iptal eder ve tüm yığını içeren yeni bir istek kaydeder.

```ts
import { createBeaconQueue, ndjsonSerializer } from "laterkit";

const queue = createBeaconQueue<{ name: string; value: number }>({
  endpoint: "/analytics",
  activateAfter: 30_000,
  maxEvents: 50,
  serialize: ndjsonSerializer,
  onFlush(events) {
    console.debug("gönderildi", events.length);
  },
  onError(error) {
    console.error(error);
  },
});

queue.enqueue({ name: "CLS", value: 0.02 });
queue.enqueue({ name: "LCP", value: 1800 });

await queue.flush();
queue.dispose();
```

Yığın `maxBatchBytes` veya `maxEvents` sınırını aşacaksa mevcut yığın hemen gönderilir ve yeni bir bekleyen yığın başlar. Yerel `fetchLater` `QuotaExceededError` fırlatırsa kuyruk hatayı bildirir, hemen flush eder ve yedek zamanlayıcıyla devam eder.

Yerel istek `activated` olduktan sonra sonraki `enqueue` / `flush` / `size` okuması yeni bir yığın başlatır; olaylar iki kez gönderilmez.

### React

```tsx
import { useBeaconQueue, useDeferredFetch, useFetchLaterSupport } from "laterkit/react";

function MetricsReporter() {
  const supported = useFetchLaterSupport();
  const queue = useBeaconQueue<{ name: string; value: number }>({
    endpoint: "/analytics",
    activateAfter: 15_000,
  });

  useDeferredFetch("/session", { method: "POST", body: "open" }, []);

  return (
    <button type="button" onClick={() => queue.enqueue({ name: "click", value: 1 })}>
      {supported ? "yerel fetchLater" : "yedek"}
    </button>
  );
}
```

`useBeaconQueue` bileşen ömrü boyunca tek kuyruk tutar ve unmount sırasında kuyruktaki olayları flush eder. Tüm kancalar SSR uyumludur.

### Örnek: Web Vitals benzeri metrikleri biriktirmek

Bu örnek `web-vitals` paketine bağlı değildir. `reportMetric` çağrılarını kendi ölçüm geri çağrılarınıza bağlayın.

```ts
import { createBeaconQueue } from "laterkit";

type Metric = { name: "CLS" | "INP" | "LCP"; value: number };

const vitals = createBeaconQueue<Metric>({
  endpoint: "/analytics/vitals",
  activateAfter: 60 * 60 * 1000,
  maxBatchBytes: 60 * 1024,
});

function reportMetric(metric: Metric) {
  vitals.enqueue(metric);
}

reportMetric({ name: "LCP", value: 2100 });
reportMetric({ name: "CLS", value: 0.01 });
reportMetric({ name: "INP", value: 120 });
```

Her güncelleme tek bekleyen beacon'ı yeniden yazar; böylece çıkış yükü en güncel değerleri taşır ve her metrik değişiminde ayrı istek gitmez.

## API referansı

### `isFetchLaterSupported(): boolean`

Yalnızca yerel `fetchLater` fonksiyonu varsa `true` döner. `window` tanımsızsa `false` döner.

### `deferFetch(url, init?): DeferredFetchHandle`

| Üye | Açıklama |
| --- | --- |
| `activated` | İstek gönderildikten sonra `true` |
| `abort()` | Bekleyen yerel veya yedek isteği iptal eder |
| `update(url, init?)` | Bekleyen isteği iptal edip yenisini zamanlar |

`init`, alışılmış `fetch` seçeneklerine ek olarak `activateAfter` (milisaniye) alır. Negatif `activateAfter` `RangeError` fırlatır. Yerel `QuotaExceededError` iletilir.

Yedek etkinleşme sırası: `activateAfter` zamanlayıcısı, `hidden` olan `visibilitychange` veya `pagehide` — hangisi önce gelirse. Gönderim keepalive `fetch` kullanır. Bu yoksa veya başarısız olursa POST gövdeleri `navigator.sendBeacon` ile iletilir.

Node / SSR ortamında `deferFetch` hiç göndermeyen etkisiz bir tutamaç döndürür.

### `createBeaconQueue(options): BeaconQueue`

| Seçenek | Varsayılan | Açıklama |
| --- | --- | --- |
| `endpoint` | — | Hedef URL |
| `method` | `"POST"` | HTTP yöntemi |
| `headers` | JSON içerik tipi | İstek başlıkları |
| `activateAfter` | — | Ertelenmiş isteğe aktarılır |
| `maxBatchBytes` | `60 * 1024` | 64 KiB köken kotasının altında yumuşak gövde sınırı |
| `maxEvents` | — | İsteğe bağlı olay sayısı sınırı |
| `serialize` | JSON dizi | `(events) => string` |
| `onFlush` | — | Anlık flush başarılı olunca çağrılır |
| `onError` | — | Kota ve gönderim hatalarında çağrılır |

| Metot / alan | Açıklama |
| --- | --- |
| `enqueue(event)` | Olay ekler ve bekleyen isteği yeniler |
| `flush()` | Bekleyen isteği iptal eder ve yığını şimdi gönderir (`Promise`) |
| `size` | Kuyruktaki olay sayısı |
| `bytes` | Serileştirilmiş yığının UTF-8 boyutu |
| `dispose()` | Kalan olayları flush eder ve sonraki enqueue çağrılarını reddeder |

Ayrıca dışa aktarılanlar: `jsonArraySerializer`, `ndjsonSerializer`, `isQuotaExceededError`, `DEFAULT_MAX_BATCH_BYTES`.

### `laterkit/react`

| Kanca | Açıklama |
| --- | --- |
| `useBeaconQueue(options)` | Kararlı kuyruk; unmount'ta flush edilir |
| `useDeferredFetch(url, init, deps)` | `deps`'e bağlı ertelenmiş istek; değişince/unmount'ta iptal |
| `useFetchLaterSupport()` | SSR ve ilk istemci çiziminde `false`, ardından gerçek değer |

`react` isteğe bağlı peer bağımlılıktır (`>=18`).

## Tarayıcı desteği ve yedek davranış

| Ortam | Davranış |
| --- | --- |
| Chrome / Edge 135+, Opera 120+, Samsung Internet 29+ | Yerel `fetchLater` |
| Firefox, Safari, eski Chromium | Yedek: yaşam döngüsü olayları + keepalive `fetch` / `sendBeacon` |
| Node / SSR | Tespit `false` döner; `deferFetch` ağ I/O yapmaz |

Yedek yol, her mobil tarayıcıda yerel güvenilirliğe ulaşamaz; ancak analitik kütüphanelerinin zaten kullandığı stratejiyi aynı tutamaç API'sinin arkasına alır.

## Kota notları

Ertelenmiş fetch'ler kıt bir bütçeyi paylaşır (üst düzey belge başına 640 KiB, raporlama kökeni başına eşzamanlı 64 KiB). Başlıklar ve gövdeler birlikte sayılır. laterkit `maxBatchBytes` varsayılanını 60 KiB tutar; böylece tek bekleyen kuyruk isteği, başlıklar için pay bırakarak köken sınırının altında kalır.

`fetchLater` her zaman `QuotaExceededError` fırlatabilir (kota veya Permissions Policy). Beacon kuyruğu bu hatayı yakalar, keepalive `fetch` ile flush eder ve sonraki bekleyen işi yedek yola alır.

Keepalive `fetch` ve `sendBeacon` için de yaklaşık 64 KiB yük sınırı vardır; aynı yığın tavanı flush işlemlerini bu sınırların içinde tutar.

## Test komutları

```bash
npm ci
npm run lint
npm run typecheck
npm test
npm run build
```

## Lisans

MIT © Murat Yılmaz
