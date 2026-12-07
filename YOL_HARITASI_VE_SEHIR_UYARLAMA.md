# PatiDeneyim — Proje Yol Haritası ve Farklı Şehirler İçin Uyarlama Rehberi

Bu belge, **PatiDeneyim (İzmir Veteriner Klinik Deneyim ve Değerlendirme Rehberi)** uygulamasının geliştirme sürecini kronolojik olarak özetler ve aynı mimariyi başka bir şehir veya bölge için uyarlamak isteyen geliştirici ya da gönüllülere adım adım kurulum rehberi sunar.

---

## 1. Temel Mimari ve Güvenlik İlkeleri

Uygulama tamamen statik ön yüz (**GitHub Pages**) ve ücretsiz katman veritabanı/kimlik doğrulama (**Supabase PostgreSQL + Auth**) ikilisi üzerinde çalışacak biçimde tasarlanmıştır:

- **Sıfır Kişisel Veri İzolasyonu (`PROJECT_RULES.md`):** Kodlarda, yorum satırlarında, belgelerde ve şema dosyalarında gerçek kişi adı, kişisel e-posta, telefon numarası, açık adres veya yerel sistem yolu tutulmaz. Proje iletişim kanalı yalnızca `patideneyim@proton.me` adresidir.
- **Kota ve Trafik Koruması:**
  - Tüm veritabanı sorgularında `SELECT *` yerine yalnızca ekranda gereken sütunlar seçilir.
  - Tüm listeleme ve moderasyon ekranlarında sayfa başı **15 kayıt** (`PAGE_SIZE = 15`) sınırı uygulanır.
  - Kullanıcılar tarafından fotoğraf veya belge yüklemesi kapalı tutulur (`<input type="file">` yoktur).
  - Sabit ilçe listesi, hayvan türleri ve puan kategorileri veritabanından çekilmez; doğrudan yerel statik `izmir-districts.js` dosyasından okunur.
  - Harici CSS, font veya ikon CDN'i kullanılmaz (yalnızca `@supabase/supabase-js@2` istemci kütüphanesi yüklenir; ikonlar ve logo yerel `gorseller/` SVG dosyalarından gelir).
- **Hukuki ve Ön Moderasyon Güvenliği:**
  - Kullanıcı deneyimleri ve eksik klinik önerileri varsayılan olarak `pending` (onay bekliyor) durumunda kaydedilir; moderatör onayı olmadan herkese açık yayınlanmaz.
  - İstemci tarafında telefon, T.C. kimlik numarası, e-posta, IBAN ve hakaret/suç isnadı taraması yapılır.
  - Her onaylı deneyimde **İçerik Bildir / Cevap Hakkı** ve **Yasal Uyarı** mekanizması bulunur.

---

## 2. Kronolojik Geliştirme Yol Haritası

### Aşama 1: Proje Kuralları ve 7 Kategorili Puanlama Modeli
- **`PROJECT_RULES.md`** oluşturuldu: kimlik/veri izolasyonu, kota koruması, ön moderasyon ve çalışma sonu GitHub onay kuralı tanımlandı.
- **`izmir-districts.js`** oluşturuldu: İzmir'in 30 resmi ilçesi, 3 hayvan türü (`kedi`, `kopek`, `egzotik`), bildirim/cevap hakkı türleri ve **7 isteğe bağlı puan kategorisi** tanımlandı:
  1. Ön Bilgilendirme ve Ücret Şeffaflığı (`rating_fee_transparency`)
  2. Maliyet ve Ücretlendirme Makullüğü (`rating_cost_fairness`)
  3. Tetkik ve Tedavi Gerekçelendirmesi (`rating_treatment_justification`)
  4. Sokak Hayvanlarına Yaklaşım ve Destek (`rating_stray_support`)
  5. Hayvana Yaklaşım, Sabır ve Özen (`rating_animal_approach`)
  6. İletişim ve Süreç Bilgilendirmesi (`rating_communication`)
  7. Klinik Hijyeni, Düzen ve Bekleme Yönetimi (`rating_hygiene_equipment`)
- Puan kategorilerinin tamamı isteğe bağlıdır; kullanıcının deneyimlemediği alanlar `"Boş"` bırakılabilir ve genel ortalama (`overall_score`) veritabanında yalnızca dolu kategoriler üzerinden üretilen sütun (`GENERATED ALWAYS AS ... STORED`) ile hesaplanır.

### Aşama 2: Veritabanı Şeması ve Row Level Security (`supabase-schema.sql`)
- `public.moderators`, `public.is_moderator()`, `public.clinics`, `public.reviews`, `public.clinic_responses`, `public.takedown_reports`, `public.clinic_suggestions` ve `public.platform_feedback` tabloları tanımlandı.
- Şehir (`city = 'İzmir'`) ve 30 ilçe `CHECK` kısıtları ile kapsam sınırlandırıldı.
- Sorgu performansını artırmak ve ücretsiz plan I/O kullanımını düşürmek için filtrelere özel kısmi indeksler (`idx_clinics_district_24_7`, `idx_reviews_approved_filters`, `idx_reviews_approved_score`, `idx_platform_feedback_status_created` vb.) eklendi.
- Anonim kullanıcıların yalnızca onaylı yorumları (`status = 'approved'`) okuyabilmesini, yeni kayıtların yalnızca `pending` / `open` / `new` durumunda açılabilmesini ve onay/düzenleme/silme yetkilerinin yalnızca `public.is_moderator()` hesabına verilmesini sağlayan katı RLS politikaları ve `GRANT` tanımları yazıldı.

### Aşama 3: 581 İzmir Veteriner Kliniği Verisinin Hazırlanması (`seed-clinics-izmir.sql`)
- Resmi kaynak JSON dosyaları incelenerek belediye bakımevleri, sınır kontrol noktaları, laboratuvarlar, pet shop'lar ve ecza depoları ayıklandı.
- Mükerrer kayıtlar ilçe + klinik adı bazında tekilleştirildi, ilçe adları `izmir-districts.js` ile birebir eşlendi ve "7/24" / "acil" göstergeleri doğrulandı.
- Toplam **581** temizlenmiş kurumsal kayıt, kota dostu `INSERT ... ON CONFLICT DO NOTHING;` paketleri halinde `seed-clinics-izmir.sql` dosyasına aktarıldı ve Supabase SQL Editor üzerinden veritabanına işlendi.

### Aşama 4: Veteriner Arama Dizini ve Eksik Klinik Öneri Akışı (`klinikler.html` + `clinics.js`)
- Kullanıcıların İzmir genelindeki klinikleri kelime, klinik adı, yer/semt/mahalle, ilçe ve 7/24 ölçütleriyle 15 kayıt/sayfa düzeninde arayabileceği `klinikler.html` ve `clinics.js` eklendi.
- Her klinik kartına **Google Haritalar** bağlantısı, kurumsal telefon varsa `tel:` bağlantısı ve doğrudan o klinik seçili halde deneyim yazma bağlantısı eklendi.
- Listede olmayan klinikler için **Eksik Klinik Önerme Formu** eklendi; öneriler `public.clinic_suggestions` tablosuna `status = 'pending'` olarak kaydedilip moderatör onayına yönlendirildi.

### Aşama 5: Deneyim Gösterme ve Paylaşma Sayfalarının Ayrılması
- **`index.html` + `app.js`:** Onaylanmış deneyimlerin görüntülenmesi, hızlı filtreler (`Tümü`, `7/24 Açık`, `En Yüksek Puanlı`), ilerleme çubuklu kategori puanları ve her kartın altında **İçerik Bildir / Cevap Hakkı** modalı sunuldu.
- **`deneyim-paylas.html` + `share.js`:** Deneyim gönderim formu ayrı sayfaya taşındı.
  - İlçe açılır kutusuna **Tümü (Tüm İzmir Klinikleri)** (`__all__`) seçeneği eklendi; ilçesini bilmeyen kullanıcılar aktif klinikleri Türkçe alfabetik sırayla (`localeCompare(..., "tr-TR")`) ilçe/semt bilgisiyle seçebilir hale getirildi.
  - Listede olmayan klinikler için **elle klinik girme** seçeneği eklendi; kullanıcı yeni klinik yazdığında hem `reviews` kaydı hem de `clinic_suggestions` (`pending`) kaydı eş zamanlı oluşturuldu.
- **Canlı Klinik Sayısı:** Hem `index.html` hem de `klinikler.html` üst açıklamasına sıfır satır yüküyle (`select("id", { count: "exact", head: true })`) veritabanındaki güncel aktif klinik sayısını yansıtan dinamik sayaçlar eklendi.

### Aşama 6: Yerel SVG Görseller, Sabit Butonlu Üst Menü ve Karanlık Mod
- `gorseller/pati_deneyim_log.svg` ve `gorseller/ikon_seti.svg` yerel sprite ikonu arayüze entegre edildi.
- Tüm genel sayfalarda (`index.html`, `klinikler.html`, `deneyim-paylas.html`, `gorus-oneri.html`) üst menü sabit (`position: sticky`) modern buton çubuğuna dönüştürüldü; masaüstünde tek satırda, mobilde ise kırpılma olmadan iki kompakt satırda **Deneyimler**, **Veteriner Ara**, **Görüş Bildir**, **Yasal Uyarı**, tema düğmesi ve **Deneyim Paylaş** butonları yerleştirildi.
- **`style.css` + `theme.js`:** Saf CSS değişkenleri (`:root[data-theme="dark"]`), sistem tercihi (`prefers-color-scheme: dark`) ve `localStorage` (`patideneyim_theme`) ile sayfa geçişlerinde korunan Karanlık/Açık Mod desteği ile tüm sayfalarda çalışan ortak `#legal-modal` yöneticisi oluşturuldu.

### Aşama 7: Platform Görüş ve Önerileri Modülü (`gorus-oneri.html` + `feedback.js`)
- Platform önerisi, hata bildirimi, mobil/arayüz geri bildirimi ve veri güncelleme talepleri için `gorus-oneri.html` ve `feedback.js` eklendi (isteğe bağlı `WEB3FORMS_ACCESS_KEY` e-posta bildirimi desteğiyle; anahtar boşsa veya e-posta gönderilemezse bile Supabase kaydını kesmeden başarı bildirir).
- Canlı mobil test sırasında ortaya çıkan sütun adı uyuşmazlıkları (`author_alias` / `message` / `title` / `topic` ile şema sütunları arasındaki farklar) giderilerek `feedback.js`, `admin.html`, `gorus-oneri.html` ve `supabase-schema.sql` içindeki `public.platform_feedback` sorguları `feedback_type`, `subject`, `message_text`, `sender_alias`, `accepted_no_pii`, `status`, `moderator_note`, `reviewed_at`, `created_at` sütun adlarıyla 1:1 hizalandı; önbellek yenilemesi için sürüm parametresi eklendi.

### Aşama 8: Moderatör Paneli (`admin.html`)
Supabase Auth + `public.moderators` tablosu doğrulamasıyla çalışan 6 sekmeli yönetim paneli geliştirildi:
1. **Onay Bekleyen Yorumlar:** Bekleyen (`pending`) deneyimleri inceleme, yayın öncesi metin düzenleme/üstünü çizme/çıkarma, taslak kaydetme, arşive kopyalama, onaylama (`approved`), reddetme (`rejected`) ve arşivde saklayarak kalıcı silme.
2. **İtiraz / Kaldırma Talepleri:** Bildirim durumunu güncelleme, arşive kopyalama veya ilgili yorumu arşivleyip yayından kaldırarak talebi çözümleme.
3. **Yayın & Kaldırılan Yorumlar:** Yorum durumu (`approved`, `removed`, `rejected`, `all`), klinik adı/metin arama + ilçe filtresi; yayındaki ve yayından kaldırılmış/reddedilmiş yorumların tüm alanlarını/puanlamalarını düzenleme (üstünü çizme/çıkarma dahil), arşive kopyalama, yayından kaldırma (`removed`), **Tekrar Yayına Al / Düzenleyip Tekrar Yayına Al** (`approved`), kalıcı silme (`delete`) ve klinik cevap hakkı yanıtı ekleme/güncelleme.
4. **İzmir Klinik Yönetimi:** Tekli klinik ekleme, 50'li paketlerle toplu JSON aktarımı, liste üzerinde satır içi düzenleme, Google Haritalar bağlantısı ve bekleyen klinik önerilerini onaylama/reddetme.
5. **Görüş ve Öneriler:** `platform_feedback` kayıtlarını `new` / `reviewed` / `archived` olarak filtreleme, ayrı arşive kopyalama, moderatör notuyla güncelleme ve arşivde saklayarak silme.
6. **Mesaj Arşivi:** Ayrı arşivlenen, yayın öncesi/sonrası düzenlenen, reddedilen, yayından kaldırılan veya silinen kayıtların orijinal ve düzenlenmiş biçimlerini görüntüleme, arşiv notu güncelleme ve moderatör onayıyla arşivden kalıcı olarak silme (`Arşivden Kalıcı Sil`).

### Aşama 9: Yerel Başlatıcı, Yedekleme, GitHub Yayını ve Auth Yapılandırması
- Windows üzerinde tek tıkla yalnızca `127.0.0.1` arayüzünden statik sunucu açan `yerel-baslat.bat` oluşturuldu.
- Ham veri ve taslak dosyalar `.gitignore` ile hariç tutularak yalnızca `--local` Git kimliği (`PatiDeneyim <patideneyim@proton.me>`) ile `https://github.com/PatiDeneyim/Pati_Deneyim` deposunun `main` dalına aktarım sağlandı.
- Gönderim sırasında karşılaşılan `403` yetki çakışması yerel depo bazlı kimlik doğrulaması (`credential.useHttpPath true` ve ilgili GitHub hesabıyla oturum açma) ile diğer hesapları etkilemeden çözüldü; `GH007` e-posta gizliliği engeli ise e-posta ayarları düzenlenerek aşıldı.
- GitHub deposunda **Settings > Pages** üzerinden `main` dalı ve `/ (root)` klasörü seçilerek canlı yayına alındı; Supabase **Authentication > URL Configuration** bölümünde **Site URL** ve **Redirect URLs** adresleri (`.../Pati_Deneyim/` ve `.../Pati_Deneyim/admin.html`) canlı adresle eşleştirildi.
- Arşiv uzantıları (`*.rar`, `*.zip`) `.gitignore` içine eklenerek yedeklerin Git deposuna karışması engellendi; sistemde WinRAR (`rar.exe`) kurulu olmadığı durumlarda temiz üretim dosyalarından `.zip` yedek arşivi oluşturulup Google Drive'a taşınması ve WinRAR kurulduğunda `.rar` üretilebilmesi kurgulandı.

### Aşama 10: Oturum (`JWT expired`) Kurtarma, Kalıcı Mesaj Arşivi ve Yayın Öncesi Metin Düzenleme
- **Oturum (`JWT expired`) Kurtarma (`app.js`, `clinics.js`, `share.js`, `feedback.js`, `admin.html`):** Süresi dolmuş veya bozuk yerel oturum jetonları açılışta ve hata anında `signOut({ scope: "local" })` ile temizlenir; genel sayfalarda okuma/gönderme işlemleri `anon` yetkisiyle tek seferlik otomatik yenilenir, `admin.html` ise *"Oturum süreniz doldu, lütfen tekrar giriş yapın."* uyarısıyla giriş ekranına yönlendirir.
- **Kalıcı Mesaj Arşivi ve Silme Koruması (`supabase-schema.sql` 8. Bölüm, `admin.html`):** `public.moderation_archive` tablosu ile `reviews`, `platform_feedback`, `takedown_reports` ve `clinic_suggestions` tablolarına `BEFORE DELETE` (`archive_deleted_message()`) tetikleyicileri eklendi. Moderatör ekranında veya doğrudan veritabanından silinen, reddedilen, yayından kaldırılan ya da ayrı arşivlenen tüm mesajların orijinal metni arşivde korunur; **Mesaj Arşivi** sekmesinde kaynak ve arşiv nedeni filtreleriyle incelenir ve moderatörler gerekirse `moderation_archive_moderator_delete` politikası + `GRANT DELETE` yetkisi üzerinden kayıtları arşivden de kalıcı olarak silebilir.
- **Yayın Öncesi/Sonrası Metin Düzenleme, Tekrar Yayına Alma ve Üstünü Çizme (`admin.html`, `app.js`, `style.css`):** Bekleyen, onaylı, yayından kaldırılmış (`removed`) ve reddedilmiş (`rejected`) yorumlarda moderatörlere metin ve puanlama düzenleme, seçili metnin üstünü çizme (`~~metin~~`), `[moderasyonca çıkarıldı]` ile değiştirme, seçili kısmı çıkarma, orijinale dönme ve **Tekrar Yayına Al / Düzenleyip Tekrar Yayına Al** imkânı sağlandı; onaylı yorumlarda `~~...~~` ifadeleri `innerHTML` kullanılmadan yalnızca DOM `TextNode` + `<del class="mod-strike">` düğümleriyle güvenli biçimde gösterilir.

---

## 3. Farklı Şehir veya Bölge İçin Adım Adım Uyarlama Rehberi

Bu projeyi başka bir şehir (ör. **Ankara**, **Antalya**, **Bursa** veya **İstanbul**) için sıfırdan uyarlamak amacıyla aşağıdaki adımları sırasıyla uygulayın:

### Adım 1: Sabit Şehir ve İlçe Listesini Değiştirme
1. `izmir-districts.js` dosyasını yeni şehriniz için kopyalayıp adını örneğin `sehir-districts.js` yapın (veya dosya içeriğini güncelleyin; dosya adını değiştirirseniz tüm HTML dosyalarındaki `<script src="...">` referanslarını da güncelleyin).
2. `DISTRICTS` dizisindeki 30 İzmir ilçesini hedef ilin resmi ilçe listesiyle (`slug` ve `name` biçiminde, Türkçe karakterli) değiştirin.
3. `CONTACT_EMAIL` değerini kendi proje e-posta adresinizle değiştirin. `RATING_CATEGORIES`, `PET_TYPES` ve `PAGE_SIZE: 15` sabitlerini kota koruması için koruyun.

### Adım 2: Veritabanı Şemasındaki Şehir ve İlçe Kısıtlarını Güncelleme (`supabase-schema.sql`)
1. `supabase-schema.sql` içinde `city` varsayılanlarını ve `CHECK (city = 'İzmir')` kısıtlarını hedef il adıyla (ör. `'Ankara'`) değiştirin (`clinics`, `reviews`, `clinic_suggestions` ve RLS `WITH CHECK` ifadeleri dahil).
2. `district IN (...)` `CHECK` listelerini (`clinics`, `reviews` ve `clinic_suggestions` tablolarında) Adım 1'deki ilçe adlarıyla **birebir** aynı olacak şekilde güncelleyin. Tek bir harf veya büyük/küçük harf farkı kayıt eklenmesini engeller.
3. Yeni oluşturduğunuz Supabase projesinde **SQL Editor** üzerinden güncellenmiş `supabase-schema.sql` dosyasını çalıştırın; tablo veya sütun değişikliklerinden sonra PostgREST önbelleğini tazelemek için `NOTIFY pgrst, 'reload schema';` komutunu çalıştırın.

### Adım 3: Yeni Şehrin Klinik Verisini Hazırlama ve Aktarma
1. Resmi il tarım/ormancılık müdürlüğü veya veteriner hekimler odası kayıtlarından yalnızca aktif veteriner klinik, poliklinik ve özel hayvan hastanelerini ayıklayın (belediye barınakları, pet shop'lar, depolar ve laboratuvarları çıkarın).
2. Mükerrer kayıtları ilçe + isim bazında temizleyin, ilçe adlarını Adım 1'deki liste ile eşleyin ve `seed-clinics-<sehir>.sql` dosyasını `ON CONFLICT DO NOTHING` ile oluşturarak Supabase SQL Editor'de çalıştırın (alternatif olarak `admin.html` içindeki 50'li JSON aktarıcıyı da kullanabilirsiniz).
3. Kurumsal telefon/adres dışında hiçbir kişisel veri (hekim adı-soyadı, şahsi cep telefonu, şahsi e-posta) eklemeyin.

### Adım 4: Supabase İstemci ve Moderatör Ayarları
1. Yeni Supabase projenizde **Project Settings > API** bölümünden yalnızca **Project URL** (`https://<PROJE_REF>.supabase.co`) ve herkese açık **`anon` (`public`)** anahtarını alın (`service_role` gizli anahtarını asla istemci koduna yazmayın).
2. `SUPABASE_CONFIG` nesnesini şu 5 dosyada aynı değerlerle güncelleyin:
   - `app.js`
   - `clinics.js`
   - `share.js`
   - `feedback.js`
   - `admin.html`
3. Supabase Dashboard üzerinden **Authentication > Sign In / Providers > Email** ayarında herkese açık yeni kullanıcı kaydını (**Allow new users to sign up**) kapatın.
4. **Authentication > Users** bölümünden moderatör hesabı oluşturup UUID değerini `public.moderators` tablosuna ekleyin:
   ```sql
   INSERT INTO public.moderators (user_id)
   VALUES ('<SUPABASE_AUTH_USER_UUID>');