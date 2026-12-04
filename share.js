(function () {
  "use strict";

  // Supabase bağlantı ayarları (Gerçek anahtar gömülmez; yalnızca herkese açık anon key ve proje URL'si girilir)
  const SUPABASE_CONFIG = {
    url: "https://exdosdwuzmcqicqpuyup.supabase.co",
    anonKey: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImV4ZG9zZHd1em1jcWljcXB1eXVwIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTYxOTUzMDAsImV4cCI6MjExMTc3MTMwMH0.XV-FQX81ULMv4gEKwEVHNY583ZYvHfwGH-UgamFDV2E"
  };

  const DATA = window.PATI_DENEYIM_DATA;
  const MANUAL_VALUE = "__manual__";
  const ALL_DISTRICTS_VALUE = "__all__";

  // Kota koruması: SELECT * yerine yalnızca gerekli sütunlar seçilir
  const CLINIC_SELECT_COLUMNS = "id,name,district,neighborhood,is_24_7";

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
    "ahmak",
    "hayvan düşmanı",
    "hayvan dusmani"
  ];

  const state = {
    client: null,
    isConfigured: false,
    clinicsByDistrict: {}
  };

  const els = {};

  function cacheElements() {
    els.configBanner = document.getElementById("share-config-banner");
    els.openLegalModalBtn = document.getElementById("open-legal-modal-btn");
    els.legalModal = document.getElementById("legal-modal");
    els.closeLegalModal = document.getElementById("close-legal-modal");
    els.closeLegalModalFooter = document.getElementById("close-legal-modal-footer");

    els.reviewForm = document.getElementById("review-form");
    els.reviewDistrict = document.getElementById("review-district");
    els.reviewClinicSelect = document.getElementById("review-clinic-select");
    els.manualClinicToggle = document.getElementById("manual-clinic-toggle");
    els.manualClinicFields = document.getElementById("manual-clinic-fields");
    els.manualClinicName = document.getElementById("manual-clinic-name");
    els.manualClinicNeighborhood = document.getElementById("manual-clinic-neighborhood");
    els.manualClinicNote = document.getElementById("manual-clinic-note");

    els.reviewPetType = document.getElementById("review-pet-type");
    els.reviewVisitPeriod = document.getElementById("review-visit-period");
    els.reviewAlias = document.getElementById("review-alias");
    els.reviewIs247 = document.getElementById("review-is-24-7");
    els.reviewText = document.getElementById("review-text");
    els.reviewCharCounter = document.getElementById("review-char-counter");
    els.acceptGuidelines = document.getElementById("accept-guidelines");
    els.acceptNoPii = document.getElementById("accept-no-pii");
    els.reviewFormFeedback = document.getElementById("review-form-feedback");
    els.reviewSubmitBtn = document.getElementById("review-submit-btn");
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
    if (!message) {
      el.className = "alert hidden";
      el.textContent = "";
      return;
    }
    el.className = "alert alert-" + type;
    el.textContent = message;
  }

  function populateStaticOptions() {
    if (!DATA) {
      return;
    }
    DATA.DISTRICTS.forEach(function (district) {
      const opt = document.createElement("option");
      opt.value = district.name;
      opt.textContent = district.name;
      els.reviewDistrict.appendChild(opt);
    });

    DATA.PET_TYPES.forEach(function (pet) {
      const opt = document.createElement("option");
      opt.value = pet.id;
      opt.textContent = pet.label;
      els.reviewPetType.appendChild(opt);
    });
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

    const matched = PROHIBITED_TERMS.some(function (term) {
      return normalized.includes(term);
    });

    if (matched) {
      return "Metinde hakaret, küfür veya kesinleşmemiş suç isnadı niteliğinde ifade tespit edildi. Lütfen yalnızca gözlemlerinizi nesnel bir dille yazınız.";
    }
    return null;
  }

  function setManualMode(enabled) {
    const isManual = Boolean(enabled);
    els.manualClinicToggle.checked = isManual;
    els.manualClinicFields.classList.toggle("hidden", !isManual);
    els.manualClinicName.required = isManual;

    if (isManual) {
      if (els.reviewClinicSelect.querySelector('option[value="' + MANUAL_VALUE + '"]')) {
        els.reviewClinicSelect.value = MANUAL_VALUE;
      }
    } else if (els.reviewClinicSelect.value === MANUAL_VALUE) {
      els.reviewClinicSelect.value = "";
    }
  }

  function renderClinicSelectOptions(district, clinics, preselect) {
    els.reviewClinicSelect.textContent = "";

    if (!district) {
      els.reviewClinicSelect.disabled = true;
      const opt = document.createElement("option");
      opt.value = "";
      opt.textContent = "Önce ilçe seçiniz...";
      els.reviewClinicSelect.appendChild(opt);
      return;
    }

    const isAll = district === ALL_DISTRICTS_VALUE;
    const sortedClinics = clinics.slice().sort(function (a, b) {
      return (a.name || "").localeCompare(b.name || "", "tr-TR", { sensitivity: "base" });
    });

    els.reviewClinicSelect.disabled = false;
    const defaultOpt = document.createElement("option");
    defaultOpt.value = "";
    if (isAll) {
      defaultOpt.textContent = sortedClinics.length > 0
        ? "Tüm İzmir kliniklerinden seçiniz (" + sortedClinics.length + " kayıt, A–Z)..."
        : "Kayıtlı klinik bulunamadı — elle giriniz";
    } else {
      defaultOpt.textContent = sortedClinics.length > 0
        ? "Klinik seçiniz (" + sortedClinics.length + " kayıt)..."
        : "Bu ilçede kayıtlı klinik bulunamadı — elle giriniz";
    }
    els.reviewClinicSelect.appendChild(defaultOpt);

    sortedClinics.forEach(function (clinic) {
      const opt = document.createElement("option");
      opt.value = clinic.id;
      if (isAll) {
        opt.textContent = clinic.neighborhood
          ? clinic.name + " (" + clinic.district + " — " + clinic.neighborhood + ")"
          : clinic.name + " (" + clinic.district + ")";
      } else {
        opt.textContent = clinic.neighborhood
          ? clinic.name + " — " + clinic.neighborhood
          : clinic.name;
      }
      opt.dataset.clinicName = clinic.name;
      opt.dataset.district = clinic.district || "";
      opt.dataset.is247 = clinic.is_24_7 ? "1" : "0";
      els.reviewClinicSelect.appendChild(opt);
    });

    const manualOpt = document.createElement("option");
    manualOpt.value = MANUAL_VALUE;
    manualOpt.textContent = "+ Listede yok — Kliniği elle gireceğim";
    els.reviewClinicSelect.appendChild(manualOpt);

    if (preselect && (preselect.clinicId || preselect.clinicName)) {
      let matched = null;
      if (preselect.clinicId) {
        matched = sortedClinics.find(function (c) { return c.id === preselect.clinicId; });
      }
      if (!matched && preselect.clinicName) {
        const targetName = preselect.clinicName.trim().toLocaleLowerCase("tr-TR");
        matched = sortedClinics.find(function (c) {
          return c.name.trim().toLocaleLowerCase("tr-TR") === targetName;
        });
      }
      if (matched) {
        els.reviewClinicSelect.value = matched.id;
        setManualMode(false);
      } else if (preselect.clinicName) {
        setManualMode(true);
        els.manualClinicName.value = preselect.clinicName;
      }
    } else if (els.manualClinicToggle.checked) {
      els.reviewClinicSelect.value = MANUAL_VALUE;
    }
  }

  async function fetchAllActiveIzmirClinics() {
    const batchSize = 500;
    const maxRows = 2000;
    const allRows = [];

    for (let from = 0; from < maxRows; from += batchSize) {
      const { data, error } = await runWithJwtRecovery(function () {
        return state.client
          .from("clinics")
          .select(CLINIC_SELECT_COLUMNS)
          .eq("city", "İzmir")
          .eq("is_active", true)
          .order("name", { ascending: true })
          .range(from, from + batchSize - 1);
      });

      if (error || !Array.isArray(data)) {
        return null;
      }

      data.forEach(function (row) {
        allRows.push(row);
      });

      if (data.length < batchSize) {
        break;
      }
    }

    return allRows;
  }

  async function loadClinicsForDistrict(district, preselect) {
    if (!district) {
      renderClinicSelectOptions("", [], null);
      return;
    }

    if (!state.isConfigured) {
      renderClinicSelectOptions(district, [], preselect);
      return;
    }

    if (Array.isArray(state.clinicsByDistrict[district])) {
      renderClinicSelectOptions(district, state.clinicsByDistrict[district], preselect);
      return;
    }

    els.reviewClinicSelect.disabled = true;
    els.reviewClinicSelect.textContent = "";
    const loadingOpt = document.createElement("option");
    loadingOpt.value = "";
    loadingOpt.textContent = district === ALL_DISTRICTS_VALUE
      ? "Tüm İzmir klinikleri yükleniyor..."
      : "Klinikler yükleniyor...";
    els.reviewClinicSelect.appendChild(loadingOpt);

    if (district === ALL_DISTRICTS_VALUE) {
      const allClinics = await fetchAllActiveIzmirClinics();
      if (!allClinics) {
        renderClinicSelectOptions(district, [], preselect);
        return;
      }
      state.clinicsByDistrict[district] = allClinics;
      renderClinicSelectOptions(district, allClinics, preselect);
      return;
    }

    const { data, error } = await runWithJwtRecovery(function () {
      return state.client
        .from("clinics")
        .select(CLINIC_SELECT_COLUMNS)
        .eq("city", "İzmir")
        .eq("district", district)
        .eq("is_active", true)
        .order("name", { ascending: true })
        .limit(250);
    });

    if (error || !Array.isArray(data)) {
      renderClinicSelectOptions(district, [], preselect);
      return;
    }

    state.clinicsByDistrict[district] = data;
    renderClinicSelectOptions(district, data, preselect);
  }

  function getCheckedRating(name) {
    const selected = els.reviewForm.querySelector('input[name="' + name + '"]:checked');
    if (!selected || selected.value === "") {
      return null;
    }
    return Number.parseInt(selected.value, 10);
  }

  function validateForm(payload, manualInfo) {
    const errors = [];
    const validDistricts = DATA ? DATA.DISTRICTS.map(function (d) { return d.name; }) : [];
    const rawDistrictSelected = els.reviewDistrict.value;

    if (manualInfo.isManual) {
      if (!payload.district || !validDistricts.includes(payload.district)) {
        errors.push("Listede olmayan bir kliniği elle girerken lütfen kliniğin bulunduğu İzmir ilçesini seçiniz.");
      }
    } else if (rawDistrictSelected === ALL_DISTRICTS_VALUE && (!payload.clinic_id || !payload.clinic_name)) {
      errors.push("Lütfen açılır listeden bir veteriner kliniği seçiniz veya ilçe seçip elle giriş yapınız.");
    } else if (!payload.district || !validDistricts.includes(payload.district)) {
      errors.push("Lütfen geçerli bir İzmir ilçesi seçiniz.");
    }

    if (manualInfo.isManual) {
      if (!manualInfo.name || manualInfo.name.length < 2 || manualInfo.name.length > 120) {
        errors.push("Elle girilen klinik adı 2 ile 120 karakter arasında olmalıdır.");
      }
      if (manualInfo.neighborhood.length > 80) {
        errors.push("Semt / kurumsal adres en fazla 80 karakter olabilir.");
      }
      if (manualInfo.note.length > 300) {
        errors.push("Klinik hakkındaki kısa not en fazla 300 karakter olabilir.");
      }
    } else if (!payload.clinic_id || !payload.clinic_name) {
      if (rawDistrictSelected !== ALL_DISTRICTS_VALUE) {
        errors.push("Lütfen listeden bir veteriner kliniği seçiniz veya 'Listede yok' seçeneğini işaretleyiniz.");
      }
    }

    if (!payload.pet_type || !["kedi", "kopek", "egzotik"].includes(payload.pet_type)) {
      errors.push("Lütfen hayvan türünü seçiniz.");
    }

    const ratingKeys = DATA && DATA.RATING_CATEGORIES
      ? DATA.RATING_CATEGORIES.map(function (cat) { return cat.key; })
      : [
          "rating_fee_transparency",
          "rating_cost_fairness",
          "rating_treatment_justification",
          "rating_stray_support",
          "rating_animal_approach",
          "rating_communication",
          "rating_hygiene_equipment"
        ];

    ratingKeys.forEach(function (key) {
      const val = payload[key];
      if (val !== null && (!Number.isInteger(val) || val < 1 || val > 5)) {
        errors.push("Puanlanan kategoriler için değer 1 ile 5 arasında olmalıdır.");
      }
    });

    if (!payload.experience_text || payload.experience_text.length < 20 || payload.experience_text.length > 1500) {
      errors.push("Deneyim metni en az 20, en fazla 1500 karakter olmalıdır.");
    }

    if (!payload.accepted_guidelines || !payload.accepted_no_pii) {
      errors.push("Yasal sorumluluk ve kişisel veri paylaşmama onay kutularını işaretlemeniz zorunludur.");
    }

    const combinedText = [
      payload.clinic_name,
      payload.author_alias,
      payload.experience_text,
      manualInfo.name,
      manualInfo.neighborhood,
      manualInfo.note
    ].join(" ");

    detectPiiPatterns(combinedText).forEach(function (msg) {
      errors.push(msg);
    });

    const languageIssue = detectProhibitedLanguage(combinedText);
    if (languageIssue) {
      errors.push(languageIssue);
    }

    return Array.from(new Set(errors));
  }

  async function handleReviewSubmit(event) {
    event.preventDefault();
    setAlert(els.reviewFormFeedback, "", "");

    const district = els.reviewDistrict.value;
    const isManual = els.manualClinicToggle.checked || els.reviewClinicSelect.value === MANUAL_VALUE;
    const manualInfo = {
      isManual: isManual,
      name: els.manualClinicName.value.trim(),
      neighborhood: els.manualClinicNeighborhood.value.trim(),
      note: els.manualClinicNote.value.trim()
    };

    let selectedClinicId = null;
    let selectedClinicName = "";
    let resolvedDistrict = district === ALL_DISTRICTS_VALUE ? "" : district;

    if (isManual) {
      const cachedClinics = state.clinicsByDistrict[district] || [];
      const normalizedManual = manualInfo.name.toLocaleLowerCase("tr-TR");
      const existingMatch = cachedClinics.find(function (c) {
        return c.name.trim().toLocaleLowerCase("tr-TR") === normalizedManual;
      });
      if (existingMatch && (district !== ALL_DISTRICTS_VALUE || existingMatch.district)) {
        selectedClinicId = existingMatch.id;
        selectedClinicName = existingMatch.name;
        resolvedDistrict = existingMatch.district || resolvedDistrict;
        manualInfo.isManual = false;
      } else {
        selectedClinicName = manualInfo.name;
      }
    } else if (els.reviewClinicSelect.value) {
      const selectedOption = els.reviewClinicSelect.options[els.reviewClinicSelect.selectedIndex];
      selectedClinicId = els.reviewClinicSelect.value;
      selectedClinicName = selectedOption ? (selectedOption.dataset.clinicName || selectedOption.textContent) : "";
      if (selectedOption && selectedOption.dataset && selectedOption.dataset.district) {
        resolvedDistrict = selectedOption.dataset.district;
      }
    }

    const payload = {
      clinic_id: selectedClinicId,
      clinic_name: selectedClinicName,
      city: "İzmir",
      district: resolvedDistrict,
      is_24_7_visit: els.reviewIs247.checked,
      pet_type: els.reviewPetType.value,
      visit_period: els.reviewVisitPeriod.value || null,
      rating_fee_transparency: getCheckedRating("rating_fee_transparency"),
      rating_cost_fairness: getCheckedRating("rating_cost_fairness"),
      rating_treatment_justification: getCheckedRating("rating_treatment_justification"),
      rating_stray_support: getCheckedRating("rating_stray_support"),
      rating_animal_approach: getCheckedRating("rating_animal_approach"),
      rating_communication: getCheckedRating("rating_communication"),
      rating_hygiene_equipment: getCheckedRating("rating_hygiene_equipment"),
      experience_text: els.reviewText.value.trim(),
      author_alias: els.reviewAlias.value.trim() || "Anonim Pati Dostu",
      accepted_guidelines: els.acceptGuidelines.checked,
      accepted_no_pii: els.acceptNoPii.checked,
      status: "pending"
    };

    const errors = validateForm(payload, manualInfo);
    if (errors.length > 0) {
      setAlert(els.reviewFormFeedback, "danger", errors.join(" "));
      return;
    }

    if (!state.isConfigured) {
      setAlert(
        els.reviewFormFeedback,
        "warning",
        "İstemci doğrulaması başarılı; ancak Supabase bağlantısı yapılandırılmadığı için kayıt gönderilemedi."
      );
      return;
    }

    els.reviewSubmitBtn.disabled = true;
    const submitLabelSpan = els.reviewSubmitBtn.querySelector("span:last-child");
    if (submitLabelSpan) {
      submitLabelSpan.textContent = "Gönderiliyor...";
    }

    const { error: revErr } = await runWithJwtRecovery(function () {
      return state.client.from("reviews").insert(payload);
    });

    if (revErr) {
      els.reviewSubmitBtn.disabled = false;
      if (submitLabelSpan) {
        submitLabelSpan.textContent = "Deneyimi İncelemeye Gönder";
      }
      setAlert(els.reviewFormFeedback, "danger", "Kayıt sırasında bir sorun oluştu: " + revErr.message);
      return;
    }

    let suggestionMsg = "";
    if (manualInfo.isManual) {
      const { error: sugErr } = await runWithJwtRecovery(function () {
        return state.client.from("clinic_suggestions").insert({
          name: manualInfo.name,
          city: "İzmir",
          district: payload.district,
          neighborhood: manualInfo.neighborhood || null,
          is_24_7: payload.is_24_7_visit,
          suggestion_note: manualInfo.note || "Deneyim paylaşım formundan elle girilen klinik önerisi.",
          status: "pending"
        });
      });

      if (sugErr) {
        suggestionMsg =
          " Ancak yeni klinik önerisi veritabanına iletilemedi; dilerseniz patideneyim@proton.me adresine bildirebilirsiniz.";
      } else {
        suggestionMsg =
          " Elle girdiğiniz klinik bilgisi de moderatör onayına (Bekleyen Klinik Önerileri) iletildi.";
      }
    }

    els.reviewSubmitBtn.disabled = false;
    if (submitLabelSpan) {
      submitLabelSpan.textContent = "Deneyimi İncelemeye Gönder";
    }

    els.reviewForm.reset();
    setManualMode(false);
    renderClinicSelectOptions("", [], null);
    updateCharCounter();
    setAlert(
      els.reviewFormFeedback,
      "success",
      "Deneyiminiz 'onay bekliyor' (pending) durumunda kaydedildi; moderasyon incelemesinden sonra yayınlanacaktır." +
        suggestionMsg
    );
  }

  function updateCharCounter() {
    const length = els.reviewText.value.length;
    els.reviewCharCounter.textContent = length + " / 1500";
  }

  function openLegalModal() {
    if (!els.legalModal) {
      return;
    }
    els.legalModal.classList.remove("hidden");
    if (els.closeLegalModal) {
      els.closeLegalModal.focus();
    }
  }

  function closeLegalModal() {
    if (els.legalModal) {
      els.legalModal.classList.add("hidden");
    }
  }

  async function applyInitialUrlParams() {
    if (typeof window.URLSearchParams !== "function") {
      return;
    }
    const params = new URLSearchParams(window.location.search);
    const validDistricts = DATA && Array.isArray(DATA.DISTRICTS)
      ? DATA.DISTRICTS.map(function (d) { return d.name; })
      : [];

    const revDist = params.get("review_district");
    const revClinic = params.get("review_clinic");
    const revClinicId = params.get("review_clinic_id");
    const rev247 = params.get("review_24_7");

    if (rev247 === "1" || rev247 === "true") {
      els.reviewIs247.checked = true;
    }

    if (revDist && validDistricts.includes(revDist)) {
      els.reviewDistrict.value = revDist;
      await loadClinicsForDistrict(revDist, {
        clinicId: revClinicId || "",
        clinicName: revClinic ? revClinic.trim().slice(0, 120) : ""
      });
    }
  }

  function bindEvents() {
    els.reviewDistrict.addEventListener("change", function () {
      loadClinicsForDistrict(els.reviewDistrict.value, null);
    });

    els.reviewClinicSelect.addEventListener("change", function () {
      const val = els.reviewClinicSelect.value;
      if (val === MANUAL_VALUE) {
        setManualMode(true);
        els.manualClinicName.focus();
      } else {
        setManualMode(false);
        const opt = els.reviewClinicSelect.options[els.reviewClinicSelect.selectedIndex];
        if (opt && opt.dataset && opt.dataset.is247 === "1") {
          els.reviewIs247.checked = true;
        }
      }
    });

    els.manualClinicToggle.addEventListener("change", function () {
      setManualMode(els.manualClinicToggle.checked);
      if (els.manualClinicToggle.checked) {
        els.manualClinicName.focus();
      }
    });

    els.reviewText.addEventListener("input", updateCharCounter);
    els.reviewForm.addEventListener("submit", handleReviewSubmit);

    if (els.openLegalModalBtn) {
      els.openLegalModalBtn.addEventListener("click", openLegalModal);
    }
    if (els.closeLegalModal) {
      els.closeLegalModal.addEventListener("click", closeLegalModal);
    }
    if (els.closeLegalModalFooter) {
      els.closeLegalModalFooter.addEventListener("click", closeLegalModal);
    }
    if (els.legalModal) {
      els.legalModal.addEventListener("click", function (event) {
        if (event.target === els.legalModal) {
          closeLegalModal();
        }
      });
    }
    document.addEventListener("keydown", function (event) {
      if (event.key === "Escape" && els.legalModal && !els.legalModal.classList.contains("hidden")) {
        closeLegalModal();
      }
    });
  }

  async function init() {
    cacheElements();
    populateStaticOptions();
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

    await applyInitialUrlParams();
  }

  document.addEventListener("DOMContentLoaded", init);
})();
