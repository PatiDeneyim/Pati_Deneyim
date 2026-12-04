(function () {
  "use strict";

  // Supabase bağlantı ayarları (Gerçek anahtar gömülmez; yalnızca herkese açık anon key ve proje URL'si girilir)
  const SUPABASE_CONFIG = {
    url: "https://exdosdwuzmcqicqpuyup.supabase.co",
    anonKey: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImV4ZG9zZHd1em1jcWljcXB1eXVwIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTYxOTUzMDAsImV4cCI6MjExMTc3MTMwMH0.XV-FQX81ULMv4gEKwEVHNY583ZYvHfwGH-UgamFDV2E"
  };

  // İsteğe bağlı Web3Forms e-posta bildirimi anahtarı (boş bırakılırsa yalnızca Supabase kaydı yapılır)
  const WEB3FORMS_ACCESS_KEY = "";
  const WEB3FORMS_ENDPOINT = "https://api.web3forms.com/submit";
  const CONTACT_EMAIL = "patideneyim@proton.me";

  const FEEDBACK_TYPE_LABELS = Object.freeze({
    oneri: "Öneri",
    hata_bildirimi: "Hata Bildirimi",
    mobil_arayuz: "Mobil / Arayüz",
    veri_guncelleme: "Veri Güncelleme",
    diger: "Diğer"
  });

  const PROHIBITED_TERMS = [
    "dolandırıcı",
    "dolandirici",
    "hırsız",
    "hirsiz",
    "katil",
    "sahtekar",
    "üçkağıtçı",
    "uckagitci",
    "düzenbaz",
    "duzenbaz",
    "şerefsiz",
    "serefsiz",
    "namussuz",
    "ahlaksız",
    "ahlaksiz",
    "canavar",
    "yalancı",
    "yalanci",
    "pislik",
    "rezil",
    "alçak",
    "alcak",
    "adi herif",
    "terbiyesiz",
    "aptal",
    "salak",
    "gerizekalı",
    "gerizekali",
    "ahmak"
  ];

  const state = {
    client: null,
    isConfigured: false
  };

  const els = {};

  function cacheElements() {
    els.configBanner = document.getElementById("feedback-config-banner");
    els.form = document.getElementById("platform-feedback-form");
    els.feedbackType = document.getElementById("fb-topic");
    els.subject = document.getElementById("fb-title");
    els.senderAlias = document.getElementById("fb-alias");
    els.messageText = document.getElementById("fb-message");
    els.charCounter = document.getElementById("fb-char-counter");
    els.acceptNoPii = document.getElementById("fb-accept-no-pii");
    els.feedbackAlert = document.getElementById("fb-feedback");
    els.submitBtn = document.getElementById("fb-submit-btn");
  }

  function isSupabaseConfigured() {
    return (
      typeof SUPABASE_CONFIG.url === "string" &&
      typeof SUPABASE_CONFIG.anonKey === "string" &&
      SUPABASE_CONFIG.url.startsWith("https://") &&
      !SUPABASE_CONFIG.url.includes("YOUR_SUPABASE") &&
      !SUPABASE_CONFIG.anonKey.includes("YOUR_SUPABASE") &&
      Boolean(window.supabase && typeof window.supabase.createClient === "function")
    );
  }

  function isJwtAuthError(error) {
    if (!error) {
      return false;
    }
    const text = [error.message, error.details, error.hint, error.code]
      .filter(Boolean)
      .join(" ")
      .toLocaleLowerCase("en-US");
    return (
      text.includes("jwt expired") ||
      text.includes("invalid jwt") ||
      text.includes("refresh_token") ||
      text.includes("pgrst301") ||
      text.includes("pgrst303")
    );
  }

  async function clearExpiredLocalSession(client) {
    if (!client || !client.auth || typeof client.auth.signOut !== "function") {
      return;
    }
    try {
      await client.auth.signOut({ scope: "local" });
    } catch (_err) {
      // Yerel oturum temizlenemezse akışı kesme
    }
  }

  async function cleanupStaleSessionOnInit(client) {
    if (!client || !client.auth || typeof client.auth.getSession !== "function") {
      return;
    }
    try {
      const res = await client.auth.getSession();
      const session = res && res.data ? res.data.session : null;
      if ((res && res.error && isJwtAuthError(res.error)) ||
          (session && typeof session.expires_at === "number" && session.expires_at * 1000 <= Date.now() + 15000)) {
        await clearExpiredLocalSession(client);
      }
    } catch (_err) {
      await clearExpiredLocalSession(client);
    }
  }

  async function runWithJwtRecovery(operation) {
    const first = await operation();
    if (first && first.error && isJwtAuthError(first.error)) {
      await clearExpiredLocalSession(state.client);
      return await operation();
    }
    return first;
  }

  function setAlert(el, type, message) {
    if (!el) {
      return;
    }
    if (!message) {
      el.className = "alert hidden";
      el.textContent = "";
      return;
    }
    el.className = "alert alert-" + type;
    el.textContent = message;
  }

  function detectPiiPatterns(rawText) {
    const text = String(rawText || "");
    const issues = [];

    const phoneRegex = /(?:\+?90[\s.-]?)?(?:0?5\d{2}|0?[2-4]\d{2})[\s.-]?\d{3}[\s.-]?\d{2}[\s.-]?\d{2}\b/;
    if (phoneRegex.test(text)) {
      issues.push("Metinde telefon numarası tespit edildi. Kişisel veri paylaşımı yasaktır.");
    }

    const tcRegex = /(?:^|\D)[1-9](?:[\s.-]?\d){10}(?=\D|$)/;
    if (tcRegex.test(text)) {
      issues.push("Metinde 11 haneli kimlik/numara dizisi (T.C. No benzeri) tespit edildi.");
    }

    const emailRegex = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/;
    if (emailRegex.test(text)) {
      issues.push("Metinde e-posta adresi paylaşılmamalıdır.");
    }

    const ibanRegex = /\bTR\s?\d{2}(?:\s?\d{4}){5}\s?\d{2}\b/i;
    if (ibanRegex.test(text)) {
      issues.push("Metinde IBAN bilgisi paylaşılmamalıdır.");
    }

    return issues;
  }

  function detectProhibitedLanguage(rawText) {
    const normalized = String(rawText || "")
      .toLocaleLowerCase("tr-TR")
      .replace(/[.,!?;:"'()[\]{}]/g, " ")
      .replace(/\s+/g, " ");

    return PROHIBITED_TERMS.some(function (term) {
      return normalized.includes(term);
    });
  }

  function updateCharCounter() {
    if (!els.messageText || !els.charCounter) {
      return;
    }
    const len = els.messageText.value.length;
    els.charCounter.textContent = len + " / 1500";
  }

  function hasWeb3FormsKey() {
    const key = typeof WEB3FORMS_ACCESS_KEY === "string" ? WEB3FORMS_ACCESS_KEY.trim() : "";
    return Boolean(key && !key.includes("YOUR_"));
  }

  async function trySendWeb3FormsNotification(payload) {
    if (!hasWeb3FormsKey()) {
      return { attempted: false, ok: false };
    }

    const typeLabel = FEEDBACK_TYPE_LABELS[payload.feedback_type] || payload.feedback_type;

    try {
      const response = await fetch(WEB3FORMS_ENDPOINT, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json"
        },
        body: JSON.stringify({
          access_key: WEB3FORMS_ACCESS_KEY.trim(),
          subject: "[PatiDeneyim Görüş & Öneri] " + typeLabel + " — " + payload.subject,
          from_name: payload.sender_alias,
          replyto: CONTACT_EMAIL,
          feedback_type: typeLabel,
          message:
            "Konu Türü: " + typeLabel + "\n" +
            "Başlık: " + payload.subject + "\n" +
            "Rumuz: " + payload.sender_alias + "\n\n" +
            payload.message_text
        })
      });

      if (!response.ok) {
        return { attempted: true, ok: false };
      }

      const result = await response.json();
      return { attempted: true, ok: Boolean(result && result.success) };
    } catch (_err) {
      return { attempted: true, ok: false };
    }
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setAlert(els.feedbackAlert, "", "");

    if (!state.isConfigured) {
      setAlert(
        els.feedbackAlert,
        "warning",
        "Veritabanı bağlantısı henüz yapılandırılmadığı için gönderim yapılamıyor."
      );
      return;
    }

    const feedbackType = els.feedbackType.value;
    const subject = els.subject.value.trim();
    const rawAlias = els.senderAlias.value.trim();
    const senderAlias = rawAlias || "Anonim Kullanıcı";
    const messageText = els.messageText.value.trim();

    if (!Object.prototype.hasOwnProperty.call(FEEDBACK_TYPE_LABELS, feedbackType)) {
      setAlert(els.feedbackAlert, "danger", "Lütfen geçerli bir konu türü seçiniz.");
      return;
    }

    if (subject.length < 3 || subject.length > 120) {
      setAlert(els.feedbackAlert, "danger", "Kısa başlık en az 3, en fazla 120 karakter olmalıdır.");
      return;
    }

    if (rawAlias && (rawAlias.length < 2 || rawAlias.length > 40)) {
      setAlert(els.feedbackAlert, "danger", "Rumuz en az 2, en fazla 40 karakter olmalıdır.");
      return;
    }

    if (messageText.length < 15 || messageText.length > 1500) {
      setAlert(els.feedbackAlert, "danger", "Görüş / öneri metni en az 15, en fazla 1500 karakter olmalıdır.");
      return;
    }

    if (!els.acceptNoPii.checked) {
      setAlert(
        els.feedbackAlert,
        "danger",
        "Göndermek için kişisel veri ve hakaret içermeme onayını işaretlemeniz gerekir."
      );
      return;
    }

    const combinedText = [subject, rawAlias, messageText].filter(Boolean).join(" ");
    const piiIssues = detectPiiPatterns(combinedText);
    if (piiIssues.length > 0) {
      setAlert(els.feedbackAlert, "danger", piiIssues[0]);
      return;
    }

    if (detectProhibitedLanguage(combinedText)) {
      setAlert(
        els.feedbackAlert,
        "danger",
        "Metninizde hakaret, küfür veya kesinleşmemiş suç isnadı sayılabilecek ifadeler tespit edildi. Lütfen yapıcı bir dil kullanın."
      );
      return;
    }

    const payload = {
      feedback_type: feedbackType,
      subject: subject,
      message_text: messageText,
      sender_alias: senderAlias,
      accepted_no_pii: true,
      status: "new"
    };

    els.submitBtn.disabled = true;

    let { error } = await runWithJwtRecovery(function () {
      return state.client
        .from("platform_feedback")
        .insert(payload);
    });

    if (
      error &&
      error.code === "23514" &&
      String(error.message || "").includes("feedback_type") &&
      FEEDBACK_TYPE_LABELS[feedbackType]
    ) {
      const retryPayload = Object.assign({}, payload, {
        feedback_type: FEEDBACK_TYPE_LABELS[feedbackType]
      });
      const retryRes = await runWithJwtRecovery(function () {
        return state.client
          .from("platform_feedback")
          .insert(retryPayload);
      });
      error = retryRes.error;
    }

    if (error) {
      els.submitBtn.disabled = false;
      if (error.code === "42P01" || error.code === "PGRST205") {
        setAlert(
          els.feedbackAlert,
          "warning",
          "Görüş/öneri tablosu (platform_feedback) henüz veritabanında oluşturulmamış. Moderatörün supabase-schema.sql dosyasını çalıştırması gerekir."
        );
        return;
      }
      setAlert(els.feedbackAlert, "danger", "Görüşünüz kaydedilemedi: " + error.message);
      return;
    }

    const mailResult = await trySendWeb3FormsNotification(payload);
    els.submitBtn.disabled = false;

    els.form.reset();
    updateCharCounter();

    if (mailResult.attempted && mailResult.ok) {
      setAlert(
        els.feedbackAlert,
        "success",
        "Teşekkürler! Görüş ve öneriniz veritabanına kaydedildi ve " +
          CONTACT_EMAIL +
          " adresine bilgilendirme iletisi gönderildi."
      );
    } else if (mailResult.attempted && !mailResult.ok) {
      setAlert(
        els.feedbackAlert,
        "success",
        "Teşekkürler! Görüş ve öneriniz veritabanına başarıyla kaydedildi ve moderasyon ekibine iletildi. (E-posta bildirimi şu an gönderilemedi; acil durumlarda " +
          CONTACT_EMAIL +
          " adresini kullanabilirsiniz.)"
      );
    } else {
      setAlert(
        els.feedbackAlert,
        "success",
        "Teşekkürler! Görüş ve öneriniz veritabanına başarıyla kaydedildi ve moderasyon ekibinin incelemesine iletildi. Doğrudan e-posta göndermek isterseniz: " +
          CONTACT_EMAIL
      );
    }
  }

  function bindEvents() {
    if (els.messageText) {
      els.messageText.addEventListener("input", updateCharCounter);
    }
    if (els.form) {
      els.form.addEventListener("submit", handleSubmit);
    }
  }

  async function init() {
    cacheElements();
    updateCharCounter();
    bindEvents();

    state.isConfigured = isSupabaseConfigured();
    if (state.isConfigured) {
      state.client = window.supabase.createClient(SUPABASE_CONFIG.url, SUPABASE_CONFIG.anonKey);
      els.configBanner.classList.add("hidden");
      await cleanupStaleSessionOnInit(state.client);
    } else {
      els.configBanner.classList.remove("hidden");
    }
  }

  document.addEventListener("DOMContentLoaded", init);
})();
