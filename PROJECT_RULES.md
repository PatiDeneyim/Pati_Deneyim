# PROJE KURALLARI VE GUVENLIK IZOLASYONU

1. **Kimlik ve Veri Izolasyonu (Kesin Kural):**
   - Bu projede kullanicinin kisisel kimligi, asil e-posta hesaplari, telefon numarasi, acik adresi veya bilgisayarindaki sistem kullanici adi / yerel klasor yollari ASLA kodlara, yorum satirlarina, README, meta etiketlere veya ornek verilere yazilmayacaktir.
   - Proje iletisim adresi olarak yalnizca `patideneyim@proton.me` kullanilacaktir.
   - Git islemlerinde yalnizca bu klasorun `--local` git ayarlari gecerlidir. `--global` git ayarlari veya baska hesaplar kullanilmayacaktir.

2. **Kapsam ve Ucretsiz Veri Trafigi (Kota) Korumasi:**
   - Uygulama ilk etapta yalnizca **Izmir** ili ve ilceleriyle sinirli olacaktir.
   - GitHub Pages ve Supabase ucretsiz plan kotalarini (5 GB aylik cikis trafigi, 500 MB veritabani) asmamak icin veri transferi minimumda tutulacaktir:
     - Veritabani sorgularinda `SELECT *` yerine yalnizca gerekli sutunlar cekilecektir.
     - Klinik listesi ve yorumlarda sayfalama (pagination - sayfa basi en fazla 15-20 kayit) uygulanacaktir.
     - Kullanicilarin yuksek boyutlu fotograf veya belge yuklemesi kapali tutulacaktir (yalnizca metin ve sayisal puan verisi).
     - Ilce listesi ve sabit veriler veritabanindan degil, dogrudan yerel statik JSON/JS dosyasindan okunacaktir.

3. **Hukuki ve Moderasyon Guvenligi:**
   - Kullanici yorumlari veritabaninda varsayilan olarak `pending` (onay bekliyor) durumunda kaydedilir; onaylanmadan herkese acik listelenmez.
   - Formlarda hakaret/suc isnadi uyarisi, kisisel veri paylasmama onayi, klinik cevap hakki ve icerik kaldirma/itiraz bildirimi mekanizmasi bulunacaktir.

4. **GitHub Onay ve Aktarim Kurali:**
   - Kod, içerik veya tasarım üzerinde yapılan her değişiklik tamamlandığında, kullanıcıya mutlaka 'Değişiklikleri GitHub deposuna da aktarayım mı?' diye sor. Kullanıcı onay verirse yerel Git kimliğini (`user.name = PatiDeneyim`, `user.email = patideneyim@proton.me`) doğrulayarak değişiklikleri açıklayıcı Türkçe bir commit mesajıyla `main` dalına commit ve push et; onay vermezse Git işlemi yapma.