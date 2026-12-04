# PatiDeneyim — İzmir Veteriner Klinik Deneyim ve Değerlendirme Rehberi

İzmir ili ve 30 ilçesindeki veteriner klinikleri için ücretsiz, düşük veri trafikli, topluluk odaklı deneyim ve değerlendirme rehberi web uygulamasıdır. GitHub Pages (statik barındırma) ve Supabase (ücretsiz PostgreSQL + Auth) üzerinde çalışacak şekilde tasarlanmıştır.

## Kapsam ve Tasarım İlkeleri

- **Yalnızca İzmir Odaklı:** Uygulama ve veritabanı şeması yalnızca İzmir ili ve İzmir'in 30 ilçesi ile sınırlandırılmıştır.
- **Kota ve Veri Trafiği Koruması:**
  - İlçe listesi, hayvan türleri ve bildirim kategorileri veritabanından çekilmez; statik `izmir-districts.js` dosyasından okunur.
  - Veritabanı sorgularında `SELECT *` kullanılmaz; yalnızca ihtiyaç duyulan sütunlar seçilir.
  - Tüm listeleme ve moderasyon ekranlarında sayfa başı **15 kayıt** olacak şekilde sayfalama uygulanır.
  - Fotoğraf veya belge yükleme özelliği bulunmaz (yalnızca metin ve sayısal puanlar).
- **Hukuki ve Moderasyon Güvenliği:**
  - Yeni gönderilen tüm deneyimler varsayılan olarak `pending` (onay bekliyor) durumunda kaydedilir; moderatör onayı olmadan yayınlanmaz.
  - İstemci tarafında telefon numarası, T.C. kimlik numarası, e-posta, IBAN ve hakaret/suç isnadı ifadelerine karşı doğrulama uygulanır.
  - Her onaylı deneyimin altında **İçerik Bildir / Cevap Hakkı** mekanizması bulunur; klinikler cevap hakkı kullanabilir veya içerik inceleme talebi oluşturabilir.

## Dosya Yapısı

- `index.html` — İzmir ilçe/7-24/hayvan türü filtreleme, sayfalı onaylı deneyim listesi, çok kategorili deneyim formu ve bildirim modalı.
- `style.css` — Dış CSS kütüphanesi gerektirmeyen, mobil uyumlu, hızlı yüklenen arayüz stilleri.
- `izmir-districts.js` — İzmir'in 30 ilçesi ve statik uygulama sabitleri.
- `app.js` — Supabase istemci yapılandırması, sayfalı listeleme, `pending` kayıt ekleme, istemci tarafı kişisel veri/yasaklı ifade doğrulaması ve bildirim gönderme mantığı.
- `admin.html` — Supabase Auth ile korunan moderatör paneli (`pending` yorum onay/ret, itiraz/kaldırma talepleri yönetimi, klinik cevap hakkı yanıtı ekleme).
- `supabase-schema.sql` — `moderators`, `clinics`, `reviews`, `clinic_responses` ve `takedown_reports` tabloları, indeksler ve Row Level Security (RLS) politikaları.
- `README.md` — Proje kurulum ve kullanım dokümanı.

## Kurulum Adımları

### 1. Supabase Projesini Hazırlama

1. Supabase üzerinde yeni bir ücretsiz proje oluşturun.
2. **SQL Editor** ekranını açın ve `supabase-schema.sql` dosyasının içeriğini yapıştırıp çalıştırın.
3. **Authentication > Providers > Email** ayarlarında herkese açık kayıtları (**Allow new users to sign up**) kapatmanız önerilir; böylece yalnızca panelden eklediğiniz moderatör hesapları giriş yapabilir.

### 2. Moderatör Kullanıcısı Tanımlama

1. Supabase Dashboard üzerinden **Authentication > Users > Add user** adımından bir moderatör kullanıcısı oluşturun.
2. Oluşan kullanıcının `UUID` değerini kopyalayın ve **SQL Editor** içinde şu komutu çalıştırın:

```sql
INSERT INTO public.moderators (user_id)
VALUES ('<SUPABASE_AUTH_USER_UUID>');
```

### 3. İstemci Yapılandırması (`app.js` ve `admin.html`)

`app.js` ve `admin.html` dosyalarının üst kısmındaki `SUPABASE_CONFIG` nesnesini kendi proje bilgilerinizle güncelleyin:

```js
const SUPABASE_CONFIG = {
  url: "https://<PROJE_REF>.supabase.co",
  anonKey: "<SUPABASE_ANON_PUBLIC_KEY>"
};
```

> **Güvenlik Uyarısı:** İstemci koduna yalnızca herkese açık `anon` (public) anahtarını ekleyin. `service_role` gizli anahtarını asla `app.js`, `admin.html` veya herhangi bir statik dosyaya yazmayın.

### 4. GitHub Pages ile Yayınlama

1. Depoyu GitHub'a gönderin.
2. GitHub depo ayarlarından **Settings > Pages > Build and deployment** bölümünde kaynak olarak ilgili dalı (ör. `main` / `/ (root)`) seçin.
3. Yayınlanan adres üzerinden `index.html` herkese açık rehber olarak, `admin.html` ise moderatör giriş ekranı olarak erişilebilir olur.

## İletişim

Proje ile ilgili tüm bildirim, düzeltme, kaldırılma talebi ve klinik cevap hakkı başvuruları için tek iletişim adresi:

- **E-posta:** `patideneyim@proton.me`
