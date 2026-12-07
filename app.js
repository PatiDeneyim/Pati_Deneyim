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
  const REVIEW_PUBLIC_COLUMNS = [
    "id",
    "clinic_id",
    "clinic_name",
    "district",
    "is_24_7_visit",
    "pet_type",
    "visit_period",
    "rating_fee_transparency",
    "rating_cost_fairness",
    "rating_treatment_justification",
    "rating_stray_support",
    "rating_animal_approach",
    "rating_communication",
    "rating_hygiene_equipment",
    "overall_score",
    "experience_text",
    "author_alias",
    "created_at",
    "clinic_responses(responder_title,response_text,created_at)"
  ].join(",");

  const CLINIC_LOOKUP_COLUMNS = "id,name,district,neighborhood,is_24_7";
  const CLINIC_LOOKUP_COLUMNS_WITH_PHONE = "id,name,district,neighborhood,is_24_7,phone";

  const state = {
    client: null,
    isConfigured: false,
    hasPhoneColumn: true,
    currentPage: 1,
    totalCount: 0,
    clinics: [],
    filters: {
      district: "",
      pet_type: "",
      is_24_7: false,
      sort: "newest",
      search: ""
    }
  };

  const els = {};

  function cacheElements() {
    els.configBanner = document.getElementById("config-banner");
    els.openLegalModalBtn = document.getElementById("open-legal-modal-btn");
    els.footerLegalModalBtn = document.getElementById("footer-legal-modal-btn");
    els.quickFilterBtns = Array.from(document.querySelectorAll("[data-quick-filter]"));
    els.filterForm = document.getElementById("filter-form");
    els.filterDistrict = document.getElementById("filter-district");
    els.filterPetType = document.getElementById("filter-pet-type");
    els.filterSort = document.getElementById("filter-sort");
    els.filterSearch = document.getElementById("filter-search");
    els.filter247 = document.getElementById("filter-24-7");
    els.filterResetBtn = document.getElementById("filter-reset-btn");

    els.resultsSummary = document.getElementById("results-summary");
    els.reviewsFeedback = document.getElementById("reviews-feedback");
    els.reviewsList = document.getElementById("reviews-list");
    els.paginationControls = document.getElementById("pagination-controls");
    els.prevPageBtn = document.getElementById("prev-page-btn");
    els.nextPageBtn = document.getElementById("next-page-btn");
    els.pageIndicator = document.getElementById("page-indicator");

    els.reportModal = document.getElementById("report-modal");
    els.closeReportModal = document.getElementById("close-report-modal");
    els.cancelReportBtn = document.getElementById("cancel-report-btn");
    els.reportTargetClinic = document.getElementById("report-target-clinic");
    els.reportForm = document.getElementById("report-form");
    els.reportReviewId = document.getElementById("report-review-id");
    els.reportType = document.getElementById("report-type");
    els.reporterRole = document.getElementById("reporter-role");
    els.reportContactNote = document.getElementById("report-contact-note");
    els.reportReason = document.getElementById("report-reason");
    els.reportFormFeedback = document.getElementById("report-form-feedback");
    els.reportSubmitBtn = document.getElementById("report-submit-btn");

    els.legalModal = document.getElementById("legal-modal");
    els.closeLegalModal = document.getElementById("close-legal-modal");
    els.closeLegalModalFooter = document.getElementById("close-legal-modal-footer");
    els.homeClinicCountWrap = document.getElementById("home-clinic-count-wrap");
    els.homeClinicCount = document.getElementById("home-clinic-count");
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

  function populateStaticOptions() {
    if (!DATA) {
      return;
    }

    DATA.DISTRICTS.forEach(function (district) {
      const optFilter = document.createElement("option");
      optFilter.value = district.name;
      optFilter.textContent = district.name;
      els.filterDistrict.appendChild(optFilter);
    });

    DATA.PET_TYPES.forEach(function (pet) {
      const optFilter = document.createElement("option");
      optFilter.value = pet.id;
      optFilter.textContent = pet.label;
      els.filterPetType.appendChild(optFilter);
    });

    DATA.REPORT_TYPES.forEach(function (item) {
      const opt = document.createElement("option");
      opt.value = item.id;
      opt.textContent = item.label;
      els.reportType.appendChild(opt);
    });

    DATA.REPORTER_ROLES.forEach(function (item) {
      const opt = document.createElement("option");
      opt.value = item.id;
      opt.textContent = item.label;
      els.reporterRole.appendChild(opt);
    });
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

  function formatDateTr(isoString) {
    if (!isoString) {
      return "";
    }
    const date = new Date(isoString);
    if (Number.isNaN(date.getTime())) {
      return "";
    }
    return date.toLocaleDateString("tr-TR", {
      year: "numeric",
      month: "long",
      day: "numeric"
    });
  }

  function getPetLabel(petId) {
    if (!DATA) {
      return petId;
    }
    const found = DATA.PET_TYPES.find(function (p) {
      return p.id === petId;
    });
    return found ? found.label : petId;
  }

  function detectPiiPatterns(rawText) {
    const text = String(rawText || "");
    const issues = [];

    // Türkiye cep / sabit telefon numarası kalıpları
    const phoneRegex = /(?:\+?90[\s.-]?)?(?:0?5\d{2}|0?[2-4]\d{2})[\s.-]?\d{3}[\s.-]?\d{2}[\s.-]?\d{2}\b/;
    if (phoneRegex.test(text)) {
      issues.push("Metinde telefon numarası tespit edildi. Kişisel veri paylaşımı yasaktır.");
    }

    // 11 haneli T.C. Kimlik Numarası kalıbı (aralıklı yazımlar dahil)
    const tcRegex = /(?:^|\D)[1-9](?:[\s.-]?\d){10}(?=\D|$)/;
    if (tcRegex.test(text)) {
      issues.push("Metinde 11 haneli kimlik/numara dizisi (T.C. No benzeri) tespit edildi.");
    }

    // E-posta adresi kalıbı
    const emailRegex = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/;
    if (emailRegex.test(text)) {
      issues.push("Metinde e-posta adresi paylaşılmamalıdır.");
    }

    // IBAN kalıbı
    const ibanRegex = /\bTR\s?\d{2}(?:\s?\d{4}){5}\s?\d{2}\b/i;
    if (ibanRegex.test(text)) {
      issues.push("Metinde IBAN bilgisi paylaşılmamalıdır.");
    }

    return issues;
  }

  function buildTag(text, extraClass) {
    const span = document.createElement("span");
    span.className = extraClass ? "tag " + extraClass : "tag";
    span.textContent = text;
    return span;
  }

  function renderFormattedText(container, rawText) {
    container.textContent = "";
    const text = String(rawText || "");
    const regex = /~~([^~\n][\s\S]*?)~~/g;
    let lastIdx = 0;
    let match;

    while ((match = regex.exec(text)) !== null) {
      if (match.index > lastIdx) {
        container.appendChild(document.createTextNode(text.slice(lastIdx, match.index)));
      }
      const delEl = document.createElement("del");
      delEl.className = "mod-strike";
      delEl.textContent = match[1];
      container.appendChild(delEl);
      lastIdx = regex.lastIndex;
    }

    if (lastIdx < text.length) {
      container.appendChild(document.createTextNode(text.slice(lastIdx)));
    }
  }

  function findClinicForReview(review) {
    if (!Array.isArray(state.clinics) || state.clinics.length === 0) {
      return null;
    }
    if (review.clinic_id) {
      const byId = state.clinics.find(function (c) {
        return c.id === review.clinic_id;
      });
      if (byId) {
        return byId;
      }
    }
    const normalizedName = String(review.clinic_name || "").trim().toLocaleLowerCase("tr-TR");
    return state.clinics.find(function (c) {
      return (
        c.district === review.district &&
        c.name.trim().toLocaleLowerCase("tr-TR") === normalizedName
      );
    }) || null;
  }

  function sanitizeTelHref(rawPhone) {
    if (typeof rawPhone !== "string") {
      return null;
    }
    const trimmed = rawPhone.trim();
    if (!trimmed) {
      return null;
    }
    const cleaned = trimmed.replace(/[^\d+]/g, "");
    const digitsOnly = cleaned.replace(/\D/g, "");
    if (digitsOnly.length < 7) {
      return null;
    }
    return "tel:" + cleaned;
  }

  function buildMapsSearchUrl(review, matchedClinic) {
    const parts = [
      review.clinic_name,
      matchedClinic && matchedClinic.neighborhood ? matchedClinic.neighborhood : "",
      review.district,
      "İzmir",
      "Veteriner"
    ].filter(Boolean);
    return "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(parts.join(" "));
  }

  function createPatiIcon(name) {
    const span = document.createElement("span");
    span.className = "pati-icon pati-icon-" + name;
    span.setAttribute("aria-hidden", "true");
    return span;
  }

  function renderReviewCard(review) {
    const article = document.createElement("article");
    article.className = "review-card";
    const matchedClinic = findClinicForReview(review);

    const mainWrap = document.createElement("div");
    mainWrap.className = "review-card-main";

    // Üst kısım: durum rozetleri, klinik adı, ilçe/semt/tür alt satırı ve ortalama puan rozeti
    const top = document.createElement("div");
    top.className = "review-card-top";

    const titleWrap = document.createElement("div");

    const tagsRow = document.createElement("div");
    tagsRow.className = "tags-row";
    if (review.is_24_7_visit || (matchedClinic && matchedClinic.is_24_7)) {
      const tag247 = buildTag("", "tag-24-7");
      tag247.appendChild(createPatiIcon("urgent"));
      const txt247 = document.createElement("span");
      txt247.textContent = "7/24 Açık";
      tag247.appendChild(txt247);
      tagsRow.appendChild(tag247);
    }

    const verifiedTag = buildTag("", "tag-verified");
    verifiedTag.appendChild(createPatiIcon("shield"));
    const verifiedTxt = document.createElement("span");
    verifiedTxt.textContent = "Onaylı";
    verifiedTag.appendChild(verifiedTxt);
    tagsRow.appendChild(verifiedTag);

    tagsRow.appendChild(buildTag(getPetLabel(review.pet_type)));
    if (review.visit_period) {
      tagsRow.appendChild(buildTag(review.visit_period));
    }
    titleWrap.appendChild(tagsRow);

    const heading = document.createElement("h3");
    heading.className = "review-clinic-title";
    heading.textContent = review.clinic_name;
    titleWrap.appendChild(heading);

    const subParts = ["İzmir", review.district];
    if (matchedClinic && matchedClinic.neighborhood) {
      subParts.push(matchedClinic.neighborhood);
    }
    const subtitle = document.createElement("p");
    subtitle.className = "card-subtitle";
    subtitle.textContent = subParts.join(" · ");
    titleWrap.appendChild(subtitle);

    const categories = DATA ? DATA.RATING_CATEGORIES : [];
    const ratedCategories = categories.filter(function (cat) {
      const val = review[cat.key];
      return val !== null && val !== undefined && Number.isFinite(Number(val));
    });

    const badgeWrap = document.createElement("div");
    badgeWrap.className = "score-pill-wrap";

    const badge = document.createElement("span");
    badge.className = "score-pill-badge";
    badge.setAttribute("role", "status");
    const hasOverallScore =
      review.overall_score !== null &&
      review.overall_score !== undefined &&
      Number.isFinite(Number(review.overall_score));
    if (hasOverallScore) {
      badge.appendChild(createPatiIcon("star"));
    }
    const scoreText = document.createElement("span");
    scoreText.textContent = hasOverallScore ? Number(review.overall_score).toFixed(1) : "—";
    badge.appendChild(scoreText);
    badgeWrap.appendChild(badge);

    const scoreSub = document.createElement("span");
    scoreSub.className = "score-pill-sub";
    scoreSub.textContent = hasOverallScore ? ratedCategories.length + "/7 kategori" : "Puan yok";
    badgeWrap.appendChild(scoreSub);

    top.appendChild(titleWrap);
    top.appendChild(badgeWrap);
    mainWrap.appendChild(top);

    // Deneyim metni (XSS önlemi: yalnızca textContent ve güvenli <del> düğümleri)
    const body = document.createElement("p");
    body.className = "review-body";
    renderFormattedText(body, review.experience_text);
    mainWrap.appendChild(body);

    // Yalnızca puanlanan kategoriler için görsel puan çubukları
    if (ratedCategories.length > 0) {
      const breakdown = document.createElement("div");
      breakdown.className = "score-bar-list";
      ratedCategories.forEach(function (cat) {
        const numericVal = Math.min(5, Math.max(1, Number(review[cat.key])));
        const item = document.createElement("div");
        item.className = "score-bar-item";
        if (cat.description) {
          item.title = cat.description;
        }

        const headerRow = document.createElement("div");
        headerRow.className = "score-bar-header";
        const labelSpan = document.createElement("span");
        labelSpan.textContent = cat.label;
        const valStrong = document.createElement("strong");
        valStrong.className = numericVal >= 4 ? "val-high" : (numericVal === 3 ? "val-mid" : "val-low");
        valStrong.textContent = String(numericVal) + " / 5";
        headerRow.appendChild(labelSpan);
        headerRow.appendChild(valStrong);

        const track = document.createElement("div");
        track.className = "score-bar-track";
        track.setAttribute("role", "progressbar");
        track.setAttribute("aria-valuemin", "1");
        track.setAttribute("aria-valuemax", "5");
        track.setAttribute("aria-valuenow", String(numericVal));
        track.setAttribute("aria-label", cat.label + " puanı");

        const fill = document.createElement("div");
        const levelClass = numericVal >= 4 ? "score-high" : (numericVal === 3 ? "score-mid" : "score-low");
        fill.className = "score-bar-fill " + levelClass;
        fill.style.width = String((numericVal / 5) * 100) + "%";
        track.appendChild(fill);

        item.appendChild(headerRow);
        item.appendChild(track);
        breakdown.appendChild(item);
      });
      mainWrap.appendChild(breakdown);
    }

    // Varsa klinik yanıtı
    const rawResponse = Array.isArray(review.clinic_responses)
      ? review.clinic_responses[0]
      : review.clinic_responses;

    if (rawResponse && rawResponse.response_text) {
      const respBox = document.createElement("div");
      respBox.className = "clinic-response-box";

      const respHeader = document.createElement("div");
      respHeader.className = "clinic-response-header";
      const respTitle = document.createElement("span");
      respTitle.className = "clinic-response-title";
      respTitle.appendChild(createPatiIcon("chat"));
      const respTitleText = document.createElement("span");
      respTitleText.textContent = "Klinik Cevap Hakkı — " + (rawResponse.responder_title || "Klinik Yetkilisi");
      respTitle.appendChild(respTitleText);

      const respDate = document.createElement("span");
      respDate.textContent = formatDateTr(rawResponse.created_at);
      respHeader.appendChild(respTitle);
      respHeader.appendChild(respDate);

      const respBody = document.createElement("p");
      respBody.className = "clinic-response-body";
      respBody.textContent = rawResponse.response_text;

      respBox.appendChild(respHeader);
      respBox.appendChild(respBody);
      mainWrap.appendChild(respBox);
    }

    article.appendChild(mainWrap);

    // Alt bilgi, harita/arama bağlantıları ve "İçerik Bildir / Cevap Hakkı" butonu
    const footer = document.createElement("div");
    footer.className = "review-card-footer";

    const meta = document.createElement("span");
    meta.className = "review-card-meta";
    const alias = review.author_alias || "Anonim Pati Dostu";
    const createdStr = formatDateTr(review.created_at);
    meta.textContent = alias + (createdStr ? " · " + createdStr : "");

    const actions = document.createElement("div");
    actions.className = "card-actions";

    const mapLink = document.createElement("a");
    mapLink.className = "btn btn-soft btn-sm card-action-link";
    mapLink.href = buildMapsSearchUrl(review, matchedClinic);
    mapLink.target = "_blank";
    mapLink.rel = "noopener noreferrer";
    mapLink.appendChild(createPatiIcon("pin"));
    const mapText = document.createElement("span");
    mapText.textContent = "Haritada Gör";
    mapLink.appendChild(mapText);
    actions.appendChild(mapLink);

    const telHref = matchedClinic ? sanitizeTelHref(matchedClinic.phone) : null;
    if (telHref) {
      const telLink = document.createElement("a");
      telLink.className = "btn btn-secondary btn-sm card-action-link";
      telLink.href = telHref;
      telLink.textContent = "Kliniği Ara";
      actions.appendChild(telLink);
    }

    const reportBtn = document.createElement("button");
    reportBtn.type = "button";
    reportBtn.className = "btn btn-secondary btn-sm";
    reportBtn.textContent = "İçerik Bildir / Cevap Hakkı";
    reportBtn.addEventListener("click", function () {
      openReportModal(review.id, review.clinic_name + " (" + review.district + ")");
    });
    actions.appendChild(reportBtn);

    footer.appendChild(meta);
    footer.appendChild(actions);
    article.appendChild(footer);

    return article;
  }

  function renderReviewsEmpty(message) {
    els.reviewsList.textContent = "";
    const emptyBox = document.createElement("div");
    emptyBox.className = "alert alert-info";
    emptyBox.textContent = message;
    els.reviewsList.appendChild(emptyBox);
  }

  function updatePaginationUI() {
    const totalPages = Math.max(1, Math.ceil(state.totalCount / PAGE_SIZE));
    if (state.totalCount === 0) {
      els.paginationControls.classList.add("hidden");
      return;
    }
    els.paginationControls.classList.remove("hidden");
    els.pageIndicator.textContent = "Sayfa " + state.currentPage + " / " + totalPages;
    els.prevPageBtn.disabled = state.currentPage <= 1;
    els.nextPageBtn.disabled = state.currentPage >= totalPages;
  }

  async function loadClinicsForDisplayedReviews(reviews) {
    if (!state.isConfigured || !Array.isArray(reviews) || reviews.length === 0) {
      return;
    }
    const districts = Array.from(new Set(reviews.map(function (r) { return r.district; }).filter(Boolean)));
    if (districts.length === 0) {
      return;
    }

    const cols = state.hasPhoneColumn ? CLINIC_LOOKUP_COLUMNS_WITH_PHONE : CLINIC_LOOKUP_COLUMNS;
    let response = await runWithJwtRecovery(function () {
      return state.client
        .from("clinics")
        .select(cols)
        .eq("city", "İzmir")
        .eq("is_active", true)
        .in("district", districts);
    });

    if (response.error && state.hasPhoneColumn) {
      state.hasPhoneColumn = false;
      response = await runWithJwtRecovery(function () {
        return state.client
          .from("clinics")
          .select(CLINIC_LOOKUP_COLUMNS)
          .eq("city", "İzmir")
          .eq("is_active", true)
          .in("district", districts);
      });
    }

    if (!response.error && Array.isArray(response.data)) {
      state.clinics = response.data;
    }
  }

  async function loadReviews() {
    setAlert(els.reviewsFeedback, "", "");

    if (!state.isConfigured) {
      els.resultsSummary.textContent = "Veritabanı bağlantısı bekleniyor";
      els.paginationControls.classList.add("hidden");
      renderReviewsEmpty(
        "Supabase yapılandırması tamamlandığında İzmir ilçelerine ait onaylı veteriner klinik deneyimleri burada sayfalı (15 kayıt/sayfa) olarak listelenecektir."
      );
      return;
    }

    els.resultsSummary.textContent = "Yükleniyor...";
    const from = (state.currentPage - 1) * PAGE_SIZE;
    const to = from + PAGE_SIZE - 1;

    const { data, count, error } = await runWithJwtRecovery(function () {
      let query = state.client
        .from("reviews")
        .select(REVIEW_PUBLIC_COLUMNS, { count: "exact" })
        .eq("city", "İzmir")
        .eq("status", "approved");

      if (state.filters.district) {
        query = query.eq("district", state.filters.district);
      }
      if (state.filters.pet_type) {
        query = query.eq("pet_type", state.filters.pet_type);
      }
      if (state.filters.is_24_7) {
        query = query.eq("is_24_7_visit", true);
      }
      if (state.filters.search) {
        query = query.ilike("clinic_name", "%" + state.filters.search + "%");
      }

      if (state.filters.sort === "highest") {
        query = query
          .order("overall_score", { ascending: false, nullsFirst: false })
          .order("created_at", { ascending: false });
      } else {
        query = query.order("created_at", { ascending: false });
      }

      return query.range(from, to);
    });

    if (error) {
      els.resultsSummary.textContent = "Veri alınamadı";
      setAlert(els.reviewsFeedback, "danger", "Deneyimler yüklenirken bir hata oluştu: " + error.message);
      renderReviewsEmpty("Kayıtlar şu anda görüntülenemiyor.");
      els.paginationControls.classList.add("hidden");
      return;
    }

    state.totalCount = typeof count === "number" ? count : 0;
    els.resultsSummary.textContent = "Toplam " + state.totalCount + " onaylı deneyim";

    if (!Array.isArray(data) || data.length === 0) {
      renderReviewsEmpty("Seçili filtrelere uygun onaylı deneyim bulunamadı.");
      updatePaginationUI();
      return;
    }

    await loadClinicsForDisplayedReviews(data);

    els.reviewsList.textContent = "";
    data.forEach(function (review) {
      els.reviewsList.appendChild(renderReviewCard(review));
    });
    updatePaginationUI();
  }

  function openReportModal(reviewId, clinicDisplay) {
    els.reportReviewId.value = reviewId;
    els.reportTargetClinic.textContent = clinicDisplay;
    els.reportForm.reset();
    els.reportReviewId.value = reviewId;
    setAlert(els.reportFormFeedback, "", "");
    els.reportModal.classList.remove("hidden");
    els.reportReason.focus();
  }

  function closeReportModal() {
    els.reportModal.classList.add("hidden");
  }

  async function handleReportSubmit(event) {
    event.preventDefault();
    setAlert(els.reportFormFeedback, "", "");

    const reviewId = els.reportReviewId.value.trim();
    const reportType = els.reportType.value;
    const reporterRole = els.reporterRole.value;
    const contactNote = els.reportContactNote.value.trim();
    const reasonText = els.reportReason.value.trim();

    if (!reviewId) {
      setAlert(els.reportFormFeedback, "danger", "İlgili deneyim kaydı bulunamadı.");
      return;
    }

    if (reasonText.length < 15 || reasonText.length > 1500) {
      setAlert(
        els.reportFormFeedback,
        "danger",
        "Gerekçe veya cevap hakkı metni 15 ile 1500 karakter arasında olmalıdır."
      );
      return;
    }

    const piiIssues = detectPiiPatterns(reasonText);
    if (piiIssues.length > 0) {
      setAlert(els.reportFormFeedback, "danger", piiIssues.join(" "));
      return;
    }

    if (!state.isConfigured) {
      setAlert(
        els.reportFormFeedback,
        "warning",
        "Supabase bağlantısı yapılandırılmadığı için bildirim kaydedilemedi. Lütfen patideneyim@proton.me üzerinden iletişime geçiniz."
      );
      return;
    }

    els.reportSubmitBtn.disabled = true;
    els.reportSubmitBtn.textContent = "Gönderiliyor...";

    const { error } = await runWithJwtRecovery(function () {
      return state.client.from("takedown_reports").insert({
        review_id: reviewId,
        report_type: reportType,
        reporter_role: reporterRole,
        contact_note: contactNote || null,
        reason_text: reasonText,
        status: "open"
      });
    });

    els.reportSubmitBtn.disabled = false;
    els.reportSubmitBtn.textContent = "Bildirimi Gönder";

    if (error) {
      setAlert(els.reportFormFeedback, "danger", "Bildirim kaydedilemedi: " + error.message);
      return;
    }

    setAlert(
      els.reportFormFeedback,
      "success",
      "Bildiriminiz alındı ve inceleme sırasına eklendi. Resmi klinik doğrulamaları için patideneyim@proton.me adresini kullanabilirsiniz."
    );
    els.reportReason.value = "";
    els.reportContactNote.value = "";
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

  function syncQuickFilterUI() {
    let activeKey = "all";
    if (state.filters.is_24_7) {
      activeKey = "24_7";
    } else if (state.filters.sort === "highest") {
      activeKey = "highest";
    }
    els.quickFilterBtns.forEach(function (btn) {
      const isMatch = btn.getAttribute("data-quick-filter") === activeKey;
      btn.classList.toggle("active", isMatch);
      btn.setAttribute("aria-pressed", isMatch ? "true" : "false");
    });
  }

  function applyQuickFilter(mode) {
    if (mode === "24_7") {
      state.filters.is_24_7 = true;
      state.filters.sort = "newest";
    } else if (mode === "highest") {
      state.filters.is_24_7 = false;
      state.filters.sort = "highest";
    } else {
      state.filters.is_24_7 = false;
      state.filters.sort = "newest";
    }
    els.filter247.checked = state.filters.is_24_7;
    els.filterSort.value = state.filters.sort;
    state.currentPage = 1;
    syncQuickFilterUI();
    loadReviews();
  }

  function bindEvents() {
    els.quickFilterBtns.forEach(function (btn) {
      btn.addEventListener("click", function () {
        applyQuickFilter(btn.getAttribute("data-quick-filter"));
      });
    });

    els.filterForm.addEventListener("submit", function (event) {
      event.preventDefault();
      state.filters.district = els.filterDistrict.value;
      state.filters.pet_type = els.filterPetType.value;
      state.filters.is_24_7 = els.filter247.checked;
      state.filters.sort = els.filterSort.value;
      state.filters.search = els.filterSearch.value.trim();
      state.currentPage = 1;
      syncQuickFilterUI();
      loadReviews();
    });

    els.filterResetBtn.addEventListener("click", function () {
      els.filterForm.reset();
      state.filters = {
        district: "",
        pet_type: "",
        is_24_7: false,
        sort: "newest",
        search: ""
      };
      state.currentPage = 1;
      syncQuickFilterUI();
      loadReviews();
    });

    els.prevPageBtn.addEventListener("click", function () {
      if (state.currentPage > 1) {
        state.currentPage -= 1;
        loadReviews();
      }
    });

    els.nextPageBtn.addEventListener("click", function () {
      const totalPages = Math.max(1, Math.ceil(state.totalCount / PAGE_SIZE));
      if (state.currentPage < totalPages) {
        state.currentPage += 1;
        loadReviews();
      }
    });

    els.closeReportModal.addEventListener("click", closeReportModal);
    els.cancelReportBtn.addEventListener("click", closeReportModal);
    els.reportModal.addEventListener("click", function (event) {
      if (event.target === els.reportModal) {
        closeReportModal();
      }
    });

    if (els.openLegalModalBtn) {
      els.openLegalModalBtn.addEventListener("click", openLegalModal);
    }
    if (els.footerLegalModalBtn) {
      els.footerLegalModalBtn.addEventListener("click", openLegalModal);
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
      if (event.key === "Escape") {
        if (!els.reportModal.classList.contains("hidden")) {
          closeReportModal();
        }
        if (els.legalModal && !els.legalModal.classList.contains("hidden")) {
          closeLegalModal();
        }
      }
    });
    els.reportForm.addEventListener("submit", handleReportSubmit);
  }

  function applyInitialUrlParams() {
    if (typeof window.URLSearchParams !== "function") {
      return;
    }
    const params = new URLSearchParams(window.location.search);
    const validDistricts = DATA && Array.isArray(DATA.DISTRICTS)
      ? DATA.DISTRICTS.map(function (d) { return d.name; })
      : [];

    const filterDist = params.get("district");
    const filterSearch = params.get("search");
    if (filterDist && validDistricts.includes(filterDist)) {
      els.filterDistrict.value = filterDist;
      state.filters.district = filterDist;
    }
    if (filterSearch) {
      const trimmedSearch = filterSearch.trim().slice(0, 80);
      els.filterSearch.value = trimmedSearch;
      state.filters.search = trimmedSearch;
    }
  }

  async function loadActiveClinicCount() {
    if (!state.isConfigured || !els.homeClinicCountWrap || !els.homeClinicCount) {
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
      els.homeClinicCount.textContent = count.toLocaleString("tr-TR");
      els.homeClinicCountWrap.classList.remove("hidden");
    }
  }

  async function init() {
    cacheElements();
    populateStaticOptions();
    applyInitialUrlParams();
    syncQuickFilterUI();
    bindEvents();

    state.isConfigured = isSupabaseConfigured();
    if (state.isConfigured) {
      state.client = window.supabase.createClient(SUPABASE_CONFIG.url, SUPABASE_CONFIG.anonKey);
      els.configBanner.classList.add("hidden");
      await cleanupStaleSessionOnInit(state.client);
      loadActiveClinicCount();
    } else {
      els.configBanner.classList.remove("hidden");
    }

    loadReviews();
  }

  document.addEventListener("DOMContentLoaded", init);
})();
