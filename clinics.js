(function () {
  "use strict";

  // Supabase bağlantı ayarları (Gerçek anahtar gömülmez; yalnızca herkese açık anon key ve proje URL'si girilir)
  const SUPABASE_CONFIG = {
    url: "https://exdosdwuzmcqicqpuyup.supabase.co",
    anonKey: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImV4ZG9zZHd1em1jcWljcXB1eXVwIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTYxOTUzMDAsImV4cCI6MjExMTc3MTMwMH0.XV-FQX81ULMv4gEKwEVHNY583ZYvHfwGH-UgamFDV2E"
  };

  const DATA = window.PATI_DENEYIM_DATA;
  const PAGE_SIZE = DATA ? DATA.PAGE_SIZE : 15;

  // Kota koruması: SELECT * yerine yalnızca gerekli sütunlar seçilir
  const CLINIC_COLUMNS = "id,name,district,neighborhood,is_24_7";
  const CLINIC_COLUMNS_WITH_PHONE = "id,name,district,neighborhood,is_24_7,phone";

  const state = {
    client: null,
    isConfigured: false,
    hasPhoneColumn: true,
    currentPage: 1,
    totalCount: 0,
    filters: {
      keyword: "",
      name: "",
      place: "",
      district: "",
      is_24_7: false,
      sort: "name"
    }
  };

  const els = {};

  function cacheElements() {
    els.configBanner = document.getElementById("clinics-config-banner");
    els.quickBtns = Array.from(document.querySelectorAll("[data-clinic-quick]"));
    els.searchForm = document.getElementById("clinic-search-form");
    els.keywordInput = document.getElementById("clinic-keyword");
    els.nameInput = document.getElementById("clinic-name-filter");
    els.placeInput = document.getElementById("clinic-place-filter");
    els.districtSelect = document.getElementById("clinic-district-filter");
    els.sortSelect = document.getElementById("clinic-sort-filter");
    els.is247Checkbox = document.getElementById("clinic-24-7-filter");
    els.resetBtn = document.getElementById("clinic-filter-reset");

    els.resultsSummary = document.getElementById("clinics-results-summary");
    els.directoryClinicCountWrap = document.getElementById("directory-clinic-count-wrap");
    els.directoryClinicCount = document.getElementById("directory-clinic-count");
    els.feedback = document.getElementById("clinics-feedback");
    els.list = document.getElementById("clinics-directory-list");
    els.pagination = document.getElementById("clinics-pagination");
    els.prevBtn = document.getElementById("clinics-prev-btn");
    els.nextBtn = document.getElementById("clinics-next-btn");
    els.pageIndicator = document.getElementById("clinics-page-indicator");

    els.suggestForm = document.getElementById("clinic-suggestion-form");
    els.suggestName = document.getElementById("suggest-name");
    els.suggestDistrict = document.getElementById("suggest-district");
    els.suggestNeighborhood = document.getElementById("suggest-neighborhood");
    els.suggestIs247 = document.getElementById("suggest-24-7");
    els.suggestNote = document.getElementById("suggest-note");
    els.suggestNoPii = document.getElementById("suggest-no-pii");
    els.suggestFeedback = document.getElementById("suggest-feedback");
    els.suggestSubmitBtn = document.getElementById("suggest-submit-btn");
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

  function populateStaticDistricts() {
    if (!DATA || !Array.isArray(DATA.DISTRICTS)) {
      return;
    }
    DATA.DISTRICTS.forEach(function (d) {
      const optFilter = document.createElement("option");
      optFilter.value = d.name;
      optFilter.textContent = d.name;
      els.districtSelect.appendChild(optFilter);

      const optSuggest = document.createElement("option");
      optSuggest.value = d.name;
      optSuggest.textContent = d.name;
      els.suggestDistrict.appendChild(optSuggest);
    });
  }

  function setAlert(target, type, message) {
    if (!message) {
      target.className = "alert hidden";
      target.textContent = "";
      return;
    }
    target.className = "alert alert-" + type;
    target.textContent = message;
  }

  function buildTag(text, extraClass) {
    const span = document.createElement("span");
    span.className = extraClass ? "tag " + extraClass : "tag";
    span.textContent = text;
    return span;
  }

  function sanitizeSearchTerm(raw) {
    return String(raw || "")
      .trim()
      .replace(/[,()*%]/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  function sanitizeTelHref(rawPhone) {
    if (typeof rawPhone !== "string") {
      return null;
    }
    const cleaned = rawPhone.trim().replace(/[^\d+]/g, "");
    const digits = cleaned.replace(/\D/g, "");
    return digits.length >= 7 ? "tel:" + cleaned : null;
  }

  function buildMapsSearchUrl(clinic) {
    const parts = [
      clinic.name,
      clinic.neighborhood || "",
      clinic.district,
      "İzmir",
      "Veteriner"
    ].filter(Boolean);
    return "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(parts.join(" "));
  }

  function hasRestrictedPii(text) {
    const val = String(text || "");
    const phoneRegex = /(?:\+?90[\s.-]?)?(?:0?5\d{2}|0?[2-4]\d{2})[\s.-]?\d{3}[\s.-]?\d{2}[\s.-]?\d{2}\b/;
    const tcRegex = /(?:^|\D)[1-9](?:[\s.-]?\d){10}(?=\D|$)/;
    const emailRegex = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/;
    const ibanRegex = /\bTR\s?\d{2}(?:\s?\d{4}){5}\s?\d{2}\b/i;
    return phoneRegex.test(val) || tcRegex.test(val) || emailRegex.test(val) || ibanRegex.test(val);
  }

  function renderEmpty(message) {
    els.list.textContent = "";
    const box = document.createElement("div");
    box.className = "alert alert-info";
    box.textContent = message;
    els.list.appendChild(box);
  }

  function createPatiIcon(name) {
    const span = document.createElement("span");
    span.className = "pati-icon pati-icon-" + name;
    span.setAttribute("aria-hidden", "true");
    return span;
  }

  function renderClinicCard(clinic) {
    const article = document.createElement("article");
    article.className = "review-card";

    const mainWrap = document.createElement("div");
    mainWrap.className = "review-card-main";

    const top = document.createElement("div");
    top.className = "review-card-top";

    const left = document.createElement("div");

    const tags = document.createElement("div");
    tags.className = "tags-row";
    if (clinic.is_24_7) {
      const tag247 = buildTag("", "tag-24-7");
      tag247.appendChild(createPatiIcon("urgent"));
      const txt247 = document.createElement("span");
      txt247.textContent = "7/24 Açık / Acil";
      tag247.appendChild(txt247);
      tags.appendChild(tag247);
    }
    tags.appendChild(buildTag("İzmir / " + clinic.district, "tag-verified"));
    left.appendChild(tags);

    const h3 = document.createElement("h3");
    h3.className = "review-clinic-title";
    h3.textContent = clinic.name;
    left.appendChild(h3);

    if (clinic.neighborhood) {
      const subtitle = document.createElement("p");
      subtitle.className = "card-subtitle";
      subtitle.textContent = clinic.neighborhood;
      left.appendChild(subtitle);
    }

    top.appendChild(left);
    mainWrap.appendChild(top);
    article.appendChild(mainWrap);

    const actions = document.createElement("div");
    actions.className = "card-actions";

    const mapLink = document.createElement("a");
    mapLink.className = "btn btn-soft btn-sm card-action-link";
    mapLink.href = buildMapsSearchUrl(clinic);
    mapLink.target = "_blank";
    mapLink.rel = "noopener noreferrer";
    mapLink.appendChild(createPatiIcon("pin"));
    const mapTxt = document.createElement("span");
    mapTxt.textContent = "Haritada Gör";
    mapLink.appendChild(mapTxt);
    actions.appendChild(mapLink);

    const telHref = sanitizeTelHref(clinic.phone);
    if (telHref) {
      const telLink = document.createElement("a");
      telLink.className = "btn btn-secondary btn-sm card-action-link";
      telLink.href = telHref;
      telLink.textContent = "Kliniği Ara";
      actions.appendChild(telLink);
    }

    const reviewsLink = document.createElement("a");
    reviewsLink.className = "btn btn-secondary btn-sm card-action-link";
    reviewsLink.href =
      "index.html?district=" +
      encodeURIComponent(clinic.district) +
      "&search=" +
      encodeURIComponent(clinic.name) +
      "#reviews-section";
    reviewsLink.textContent = "Deneyimleri Gör";
    actions.appendChild(reviewsLink);

    const writeLink = document.createElement("a");
    writeLink.className = "btn btn-primary btn-sm card-action-link";
    writeLink.href =
      "deneyim-paylas.html?review_district=" +
      encodeURIComponent(clinic.district) +
      "&review_clinic=" +
      encodeURIComponent(clinic.name) +
      "&review_clinic_id=" +
      encodeURIComponent(clinic.id) +
      "&review_24_7=" +
      (clinic.is_24_7 ? "1" : "0");
    writeLink.appendChild(createPatiIcon("chat"));
    const writeTxt = document.createElement("span");
    writeTxt.textContent = "Deneyim Yaz";
    writeLink.appendChild(writeTxt);
    actions.appendChild(writeLink);

    article.appendChild(actions);
    return article;
  }

  function updatePaginationUI() {
    const totalPages = Math.max(1, Math.ceil(state.totalCount / PAGE_SIZE));
    if (state.totalCount === 0) {
      els.pagination.classList.add("hidden");
      return;
    }
    els.pagination.classList.remove("hidden");
    els.pageIndicator.textContent = "Sayfa " + state.currentPage + " / " + totalPages;
    els.prevBtn.disabled = state.currentPage <= 1;
    els.nextBtn.disabled = state.currentPage >= totalPages;
  }

  function buildClinicQuery(columns) {
    const from = (state.currentPage - 1) * PAGE_SIZE;
    const to = from + PAGE_SIZE - 1;

    let query = state.client
      .from("clinics")
      .select(columns, { count: "exact" })
      .eq("city", "İzmir")
      .eq("is_active", true);

    if (state.filters.district) {
      query = query.eq("district", state.filters.district);
    }
    if (state.filters.is_24_7) {
      query = query.eq("is_24_7", true);
    }
    if (state.filters.name) {
      query = query.ilike("name", "%" + state.filters.name + "%");
    }
    if (state.filters.place) {
      query = query.ilike("neighborhood", "%" + state.filters.place + "%");
    }
    if (state.filters.keyword) {
      const safeKw = sanitizeSearchTerm(state.filters.keyword);
      if (safeKw) {
        query = query.or(
          "name.ilike.%" + safeKw + "%,neighborhood.ilike.%" + safeKw + "%,district.ilike.%" + safeKw + "%"
        );
      }
    }

    if (state.filters.sort === "district") {
      query = query
        .order("district", { ascending: true })
        .order("name", { ascending: true });
    } else {
      query = query.order("name", { ascending: true });
    }

    return query.range(from, to);
  }

  async function loadClinics() {
    setAlert(els.feedback, "", "");

    if (!state.isConfigured) {
      els.resultsSummary.textContent = "Veritabanı bağlantısı bekleniyor";
      els.pagination.classList.add("hidden");
      renderEmpty("Supabase yapılandırması aktif olduğunda İzmir veteriner klinikleri burada sayfalı (15 kayıt/sayfa) olarak listelenecektir.");
      return;
    }

    els.resultsSummary.textContent = "Aranıyor...";
    const cols = state.hasPhoneColumn ? CLINIC_COLUMNS_WITH_PHONE : CLINIC_COLUMNS;
    let res = await runWithJwtRecovery(function () {
      return buildClinicQuery(cols);
    });

    if (res.error && state.hasPhoneColumn) {
      state.hasPhoneColumn = false;
      res = await runWithJwtRecovery(function () {
        return buildClinicQuery(CLINIC_COLUMNS);
      });
    }

    if (res.error) {
      els.resultsSummary.textContent = "Veri alınamadı";
      setAlert(els.feedback, "danger", "Klinikler yüklenirken hata oluştu: " + res.error.message);
      renderEmpty("Klinik listesi şu anda görüntülenemiyor.");
      els.pagination.classList.add("hidden");
      return;
    }

    state.totalCount = typeof res.count === "number" ? res.count : 0;
    els.resultsSummary.textContent = "Toplam " + state.totalCount + " klinik bulundu";

    const hasActiveFilter = Boolean(
      state.filters.district ||
      state.filters.is_24_7 ||
      state.filters.name ||
      state.filters.place ||
      state.filters.keyword
    );
    if (!hasActiveFilter) {
      updateTotalClinicCountUI(state.totalCount);
    }

    if (!Array.isArray(res.data) || res.data.length === 0) {
      renderEmpty("Arama kriterlerinize uygun klinik bulunamadı. Aşağıdaki formdan eksik kliniği önerebilirsiniz.");
      updatePaginationUI();
      return;
    }

    els.list.textContent = "";
    res.data.forEach(function (clinic) {
      els.list.appendChild(renderClinicCard(clinic));
    });
    updatePaginationUI();
  }

  function syncQuickFilterUI() {
    const activeKey = state.filters.is_24_7 ? "24_7" : "all";
    els.quickBtns.forEach(function (btn) {
      const match = btn.getAttribute("data-clinic-quick") === activeKey;
      btn.classList.toggle("active", match);
      btn.setAttribute("aria-pressed", match ? "true" : "false");
    });
  }

  function applyQuickFilter(mode) {
    state.filters.is_24_7 = mode === "24_7";
    els.is247Checkbox.checked = state.filters.is_24_7;
    state.currentPage = 1;
    syncQuickFilterUI();
    loadClinics();
  }

  async function handleSuggestionSubmit(event) {
    event.preventDefault();
    setAlert(els.suggestFeedback, "", "");

    const name = els.suggestName.value.trim();
    const district = els.suggestDistrict.value;
    const neighborhood = els.suggestNeighborhood.value.trim();
    const is247 = els.suggestIs247.checked;
    const note = els.suggestNote.value.trim();
    const validDistricts = DATA ? DATA.DISTRICTS.map(function (d) { return d.name; }) : [];

    const errors = [];
    if (name.length < 2 || name.length > 120) {
      errors.push("Klinik adı 2 ile 120 karakter arasında olmalıdır.");
    }
    if (!validDistricts.includes(district)) {
      errors.push("Lütfen geçerli bir İzmir ilçesi seçiniz.");
    }
    if (neighborhood.length > 80) {
      errors.push("Semt / kurumsal adres alanı en fazla 80 karakter olabilir.");
    }
    if (note.length > 300) {
      errors.push("Kısa not en fazla 300 karakter olabilir.");
    }
    if (!els.suggestNoPii.checked) {
      errors.push("Kişisel veri içermeme onay kutusunu işaretlemeniz zorunludur.");
    }
    if (hasRestrictedPii([name, neighborhood, note].join(" "))) {
      errors.push("Formda telefon numarası, e-posta, T.C. kimlik no veya IBAN paylaşılmamalıdır.");
    }

    if (errors.length > 0) {
      setAlert(els.suggestFeedback, "danger", errors.join(" "));
      return;
    }

    if (!state.isConfigured) {
      setAlert(
        els.suggestFeedback,
        "warning",
        "Veritabanı bağlantısı aktif değil. Klinik önerinizi patideneyim@proton.me adresine iletebilirsiniz."
      );
      return;
    }

    els.suggestSubmitBtn.disabled = true;
    els.suggestSubmitBtn.textContent = "Gönderiliyor...";

    const { error } = await runWithJwtRecovery(function () {
      return state.client.from("clinic_suggestions").insert({
        name: name,
        city: "İzmir",
        district: district,
        neighborhood: neighborhood || null,
        is_24_7: is247,
        suggestion_note: note || null,
        status: "pending"
      });
    });

    els.suggestSubmitBtn.disabled = false;
    els.suggestSubmitBtn.textContent = "Klinik Önerisini Gönder";

    if (error) {
      const msg = String(error.message || "");
      if (error.code === "42P01" || error.code === "PGRST205" || msg.includes("clinic_suggestions")) {
        setAlert(
          els.suggestFeedback,
          "warning",
          "Öneri tablosu veritabanında henüz oluşturulmamış. Talebinizi doğrudan patideneyim@proton.me adresine iletebilirsiniz."
        );
      } else {
        setAlert(els.suggestFeedback, "danger", "Öneri kaydedilemedi: " + msg);
      }
      return;
    }

    els.suggestForm.reset();
    setAlert(
      els.suggestFeedback,
      "success",
      "Klinik öneriniz 'onay bekliyor' (pending) durumunda alındı. Moderatör incelemesinden sonra dizine eklenecektir."
    );
  }

  function bindEvents() {
    els.quickBtns.forEach(function (btn) {
      btn.addEventListener("click", function () {
        applyQuickFilter(btn.getAttribute("data-clinic-quick"));
      });
    });

    els.searchForm.addEventListener("submit", function (event) {
      event.preventDefault();
      state.filters.keyword = els.keywordInput.value.trim();
      state.filters.name = els.nameInput.value.trim();
      state.filters.place = els.placeInput.value.trim();
      state.filters.district = els.districtSelect.value;
      state.filters.sort = els.sortSelect.value;
      state.filters.is_24_7 = els.is247Checkbox.checked;
      state.currentPage = 1;
      syncQuickFilterUI();
      loadClinics();
    });

    els.resetBtn.addEventListener("click", function () {
      els.searchForm.reset();
      state.filters = {
        keyword: "",
        name: "",
        place: "",
        district: "",
        is_24_7: false,
        sort: "name"
      };
      state.currentPage = 1;
      syncQuickFilterUI();
      loadClinics();
    });

    els.prevBtn.addEventListener("click", function () {
      if (state.currentPage > 1) {
        state.currentPage -= 1;
        loadClinics();
      }
    });

    els.nextBtn.addEventListener("click", function () {
      const totalPages = Math.max(1, Math.ceil(state.totalCount / PAGE_SIZE));
      if (state.currentPage < totalPages) {
        state.currentPage += 1;
        loadClinics();
      }
    });

    els.suggestForm.addEventListener("submit", handleSuggestionSubmit);
  }

  function updateTotalClinicCountUI(count) {
    if (!els.directoryClinicCountWrap || !els.directoryClinicCount || typeof count !== "number") {
      return;
    }
    els.directoryClinicCount.textContent = count.toLocaleString("tr-TR");
    els.directoryClinicCountWrap.classList.remove("hidden");
  }

  async function loadTotalClinicCount() {
    if (!state.isConfigured) {
      return;
    }
    const { count, error } = await runWithJwtRecovery(function () {
      return state.client
        .from("clinics")
        .select("id", { count: "exact", head: true })
        .eq("city", "İzmir")
        .eq("is_active", true);
    });

    if (!error && typeof count === "number") {
      updateTotalClinicCountUI(count);
    }
  }

  async function init() {
    cacheElements();
    populateStaticDistricts();
    syncQuickFilterUI();
    bindEvents();

    state.isConfigured = isSupabaseConfigured();
    if (state.isConfigured) {
      state.client = window.supabase.createClient(SUPABASE_CONFIG.url, SUPABASE_CONFIG.anonKey);
      els.configBanner.classList.add("hidden");
      await cleanupStaleSessionOnInit(state.client);
      loadTotalClinicCount();
    } else {
      els.configBanner.classList.remove("hidden");
    }

    loadClinics();
  }

  document.addEventListener("DOMContentLoaded", init);
})();
