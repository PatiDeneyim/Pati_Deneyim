(function (global) {
  "use strict";

  const DISTRICTS = Object.freeze([
    Object.freeze({ slug: "aliaga", name: "Aliağa" }),
    Object.freeze({ slug: "balcova", name: "Balçova" }),
    Object.freeze({ slug: "bayindir", name: "Bayındır" }),
    Object.freeze({ slug: "bayrakli", name: "Bayraklı" }),
    Object.freeze({ slug: "bergama", name: "Bergama" }),
    Object.freeze({ slug: "beydag", name: "Beydağ" }),
    Object.freeze({ slug: "bornova", name: "Bornova" }),
    Object.freeze({ slug: "buca", name: "Buca" }),
    Object.freeze({ slug: "cesme", name: "Çeşme" }),
    Object.freeze({ slug: "cigli", name: "Çiğli" }),
    Object.freeze({ slug: "dikili", name: "Dikili" }),
    Object.freeze({ slug: "foca", name: "Foça" }),
    Object.freeze({ slug: "gaziemir", name: "Gaziemir" }),
    Object.freeze({ slug: "guzelbahce", name: "Güzelbahçe" }),
    Object.freeze({ slug: "karabaglar", name: "Karabağlar" }),
    Object.freeze({ slug: "karaburun", name: "Karaburun" }),
    Object.freeze({ slug: "karsiyaka", name: "Karşıyaka" }),
    Object.freeze({ slug: "kemalpasa", name: "Kemalpaşa" }),
    Object.freeze({ slug: "kinik", name: "Kınık" }),
    Object.freeze({ slug: "kiraz", name: "Kiraz" }),
    Object.freeze({ slug: "konak", name: "Konak" }),
    Object.freeze({ slug: "menderes", name: "Menderes" }),
    Object.freeze({ slug: "menemen", name: "Menemen" }),
    Object.freeze({ slug: "narlidere", name: "Narlıdere" }),
    Object.freeze({ slug: "odemis", name: "Ödemiş" }),
    Object.freeze({ slug: "seferihisar", name: "Seferihisar" }),
    Object.freeze({ slug: "selcuk", name: "Selçuk" }),
    Object.freeze({ slug: "tire", name: "Tire" }),
    Object.freeze({ slug: "torbali", name: "Torbalı" }),
    Object.freeze({ slug: "urla", name: "Urla" })
  ]);

  const PET_TYPES = Object.freeze([
    Object.freeze({ id: "kedi", label: "Kedi" }),
    Object.freeze({ id: "kopek", label: "Köpek" }),
    Object.freeze({ id: "egzotik", label: "Egzotik / Küçük Memeli" })
  ]);

  const RATING_CATEGORIES = Object.freeze([
    Object.freeze({
      key: "rating_fee_transparency",
      label: "Ön Bilgilendirme ve Ücret Şeffaflığı",
      shortLabel: "Ön Bilgilendirme & Ücret",
      description: "İşlem ve tetkiklere başlamadan önce olası maliyet, alternatifler ve ek ücretler hakkında açık ve anlaşılır bilgi verilip verilmediğini değerlendirir."
    }),
    Object.freeze({
      key: "rating_cost_fairness",
      label: "Maliyet ve Ücretlendirme Makullüğü",
      shortLabel: "Maliyet Makullüğü",
      description: "Talep edilen ücretlerin işlem öncesi paylaşılan bilgiyle tutarlılığını ve yapılan hizmet karşılığındaki genel maliyet algısını yansıtır."
    }),
    Object.freeze({
      key: "rating_treatment_justification",
      label: "Tetkik ve Tedavi Gerekçelendirmesi",
      shortLabel: "Tetkik & Tedavi",
      description: "İstenen tahlil, görüntüleme, ilaç veya müdahalelerin neden gerekli olduğunun hayvan sahibine tıbbi gerekçe ve seçenekleriyle anlaşılır biçimde açıklanma düzeyini ölçer."
    }),
    Object.freeze({
      key: "rating_stray_support",
      label: "Sokak Hayvanlarına Yaklaşım ve Destek",
      shortLabel: "Sokak Hayvanları",
      description: "Yaralı, hasta veya bakıma muhtaç sokak hayvanlarına kabul, ilk müdahale, aciliyet ve destek süreçlerinde gösterilen tutumu değerlendirir."
    }),
    Object.freeze({
      key: "rating_animal_approach",
      label: "Hayvana Yaklaşım, Sabır ve Özen",
      shortLabel: "Hayvana Yaklaşım",
      description: "Muayene ve uygulama sırasında hayvana nazik, sakin, korku/acı yönetimini gözeten ve aceleye getirmeyen bir tavır sergilenip sergilenmediğini gösterir."
    }),
    Object.freeze({
      key: "rating_communication",
      label: "İletişim ve Süreç Bilgilendirmesi",
      shortLabel: "İletişim & Süreç",
      description: "Muayene, yatış veya operasyon süreçlerinde sorulan sorulara yanıt verilme kalitesini, anlaşılır dili ve süreç hakkında düzenli bilgilendirmeyi yansıtır."
    }),
    Object.freeze({
      key: "rating_hygiene_equipment",
      label: "Klinik Hijyeni, Düzen ve Bekleme Yönetimi",
      shortLabel: "Hijyen & Bekleme",
      description: "Muayene ve bekleme alanlarının temizliği, koku/hijyen düzeni, randevu akışı ve acil durumlarda bekleme süresinin yönetilme biçimini puanlar."
    })
  ]);

  const REPORT_TYPES = Object.freeze([
    Object.freeze({ id: "cevap_hakki", label: "Klinik Cevap Hakkı Talebi" }),
    Object.freeze({ id: "hakaret_suc_isnadi", label: "Hakaret / Suç İsnadı" }),
    Object.freeze({ id: "kisisel_veri", label: "Kişisel Veri Paylaşımı" }),
    Object.freeze({ id: "gercege_aykiri", label: "Gerçeğe Aykırı Bilgi" }),
    Object.freeze({ id: "diger", label: "Diğer" })
  ]);

  const REPORTER_ROLES = Object.freeze([
    Object.freeze({ id: "klinik_yetkilisi", label: "Klinik Yetkilisi" }),
    Object.freeze({ id: "kullanici", label: "Kullanıcı / Ziyaretçi" }),
    Object.freeze({ id: "hukuk_temsilcisi", label: "Hukuk Temsilcisi" }),
    Object.freeze({ id: "diger", label: "Diğer" })
  ]);

  global.PATI_DENEYIM_DATA = Object.freeze({
    CITY: "İzmir",
    PAGE_SIZE: 15,
    CONTACT_EMAIL: "patideneyim@proton.me",
    DISTRICTS: DISTRICTS,
    PET_TYPES: PET_TYPES,
    RATING_CATEGORIES: RATING_CATEGORIES,
    REPORT_TYPES: REPORT_TYPES,
    REPORTER_ROLES: REPORTER_ROLES
  });
})(window);
