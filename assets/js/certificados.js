/* Catálogo público e gerenciamento administrativo de certificados. */
(() => {
  const SUPABASE_URL = "https://wvmllpqjtmahmddiswhz.supabase.co";
  const SUPABASE_ANON_KEY = "sb_publishable_-2SZLG2R6fqeagjaECLWtg_mKp679bz";
  const STORAGE_BUCKET = "certificados";
  const TABLE_NAME = "certificados";
  const ORDER_COLUMN = "ordem_exibicao";
  const ORDER_MODE_COLUMN = "modo_ordenacao";
  const CATEGORY_ORDER_TABLE = "certificados_categorias_ordem";
  const MODULE_TABLE = "certificado_modulos";
  const MODULE_ITEM_TABLE = "certificado_modulo_itens";
  const db = window.adminSupabase ||
    (window.supabase ? window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY) : null);

  const grid = document.getElementById("cert-grid");
  const statusEl = document.getElementById("cert-status");
  const searchEl = document.getElementById("cert-search");
  const filterEl = document.getElementById("cert-filter");
  const certForm = document.getElementById("cert-form");
  const adminList = document.getElementById("admin-list");
  const certificateOrderList = document.getElementById("cert-order-list");
  const certificateOrderMode = document.getElementById("cert-order-mode");
  const certificateOrderModeSave = document.getElementById("cert-order-mode-save");
  const categorySuggestions = document.getElementById("cert-category-options");
  let certificates = [];
  let editingId = null;
  let editingCertificate = null;
  let adminInitialized = false;
  let orderingColumnsAvailable = null;
  let currentOrderMode = "automatico";
  let orderModeNeedsSync = false;
  let categoryOrderRecords = [];
  let savedCategoryOrderKeys = [];
  let categoryOrderDraftKeys = [];
  let categoryOrderAvailable = null;
  let savingCategoryOrder = false;
  let categoryOrderNeedsPersistence = false;
  let savedCategoryOrders = new Map();
  let savingCategories = new Set();
  let savingOrderMode = false;
  let moduleDrafts = [];
  let deletedModuleIds = new Set();
  let deletedModuleItemIds = new Set();
  let moduleEditor = null;
  const moduleFileInputs = new WeakMap();
  let certificateDialog = null;
  let certificateLightbox = null;
  let certificateLightboxImage = null;
  let certificateImages = [];
  let certificateImageIndex = 0;
  let lightboxTrigger = null;
  let modalTrigger = null;
  let previousBodyOverflow = "";
  let modalRequestId = 0;
  let modalCloseTimer = null;

  document.querySelectorAll("[data-year], #year").forEach(element => {
    element.textContent = new Date().getFullYear();
  });

  function escapeHtml(value = "") {
    return String(value).replace(/[&<>"']/g, char => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#039;"
    }[char]));
  }

  function formatCargaHoraria(value) {
    if (value === null || value === undefined) return "";
    const text = String(value).trim();
    if (!text) return "";
    const numericHours = text.match(/^(\d+(?:[.,]\d+)?)\s*(?:h|horas?)?$/i);
    if (!numericHours) return text;
    const amount = numericHours[1];
    const unit = Number(amount.replace(",", ".")) === 1 ? "hora" : "horas";
    return `${amount} ${unit}`;
  }

  function setMessage(id, text, isError = false) {
    const element = document.getElementById(id);
    if (!element) return;
    element.textContent = text || "";
    element.classList.toggle("is-error", Boolean(isError));
    element.classList.toggle("is-success", Boolean(text) && !isError);
  }

  function validateFile(file, type) {
    if (!file) return;
    const allowedTypes = {
      image: ["image/jpeg", "image/png", "image/webp"],
      pdf: ["application/pdf"]
    };
    if (!allowedTypes[type].includes(file.type)) {
      throw new Error("Formato de arquivo não permitido.");
    }
    if (file.size > 20 * 1024 * 1024) {
      throw new Error("O arquivo ultrapassa o limite de 20 MB.");
    }
  }

  function safeUrl(value) {
    if (!value) return "";
    try {
      const url = new URL(String(value).trim());
      return ["http:", "https:"].includes(url.protocol) ? url.href : "";
    } catch (error) {
      return "";
    }
  }

  function cardTemplate(cert) {
    const imageUrl = safeUrl(cert.link_imagem);
    const metadata = [cert.instituicao, formatCargaHoraria(cert.carga_horaria)]
      .filter(Boolean).join(" · ");
    const image = imageUrl
      ? `<img class="cert-preview" src="${escapeHtml(imageUrl)}" alt="Certificado ${escapeHtml(cert.titulo)}" loading="lazy">`
      : `<div class="cert-placeholder">🏅</div>`;

    return `<article class="cert-card" data-certificate-id="${escapeHtml(cert.id)}"
      tabindex="0" role="button" aria-label="Ver detalhes do certificado ${escapeHtml(cert.titulo)}">
      ${image}
      <div class="cert-card__body">
        <span class="card__tag">${escapeHtml(cert.categoria || "Certificado")}</span>
        <h3>${escapeHtml(cert.titulo)}</h3>
        <p class="cert-meta">${escapeHtml(metadata)}</p>
        ${cert.data_conclusao ? `<p class="cert-meta">${escapeHtml(cert.data_conclusao)}</p>` : ""}
        ${cert.descricao ? `<p class="cert-description">${escapeHtml(cert.descricao)}</p>` : ""}
      </div>
    </article>`;
  }

  function normalizeCategoryName(value) {
    return String(value || "").trim().replace(/\s+/g, " ");
  }

  function getCategoryKey(value) {
    const category = normalizeCategoryName(value);
    return category ? category.toLocaleLowerCase("pt-BR") : "";
  }

  function getCategoryLabel(value) {
    return normalizeCategoryName(value) || "Sem categoria";
  }

  function getUniqueCategoryNames(items = certificates) {
    const categories = new Map();
    items.forEach(certificate => {
      const name = normalizeCategoryName(certificate.categoria);
      const key = getCategoryKey(name);
      if (key && !categories.has(key)) categories.set(key, name);
    });
    return [...categories.values()];
  }

  function compareCategoryNames(first, second) {
    return first.localeCompare(second, "pt-BR");
  }

  function getOrderedCategoryNames() {
    const categories = getUniqueCategoryNames();
    const namesByKey = new Map(categories.map(name => [getCategoryKey(name), name]));

    if (!categoryOrderRecords.length) {
      const initialOrder = categories.sort(compareCategoryNames);
      const developmentIndex = initialOrder.findIndex(name =>
        getCategoryKey(name) === getCategoryKey("Desenvolvimento"));
      if (developmentIndex > 0) initialOrder.unshift(initialOrder.splice(developmentIndex, 1)[0]);
      return initialOrder;
    }

    const orderedKeys = [...categoryOrderRecords]
      .sort((first, second) => Number(first.ordem) - Number(second.ordem))
      .map(row => row.categoria_key);
    const ordered = [];
    const seen = new Set();
    orderedKeys.forEach(key => {
      if (namesByKey.has(key) && !seen.has(key)) {
        ordered.push(namesByKey.get(key));
        seen.add(key);
      }
    });
    categories.forEach(name => {
      const key = getCategoryKey(name);
      if (!seen.has(key)) ordered.push(name);
    });
    return ordered;
  }

  function canonicalCategoryName(value) {
    const category = normalizeCategoryName(value);
    if (!category) return "";
    const existing = certificates.find(cert => getCategoryKey(cert.categoria) === getCategoryKey(category));
    return existing ? normalizeCategoryName(existing.categoria) : category;
  }

  function compareCreatedAt(first, second) {
    const firstTime = Date.parse(first.created_at || "");
    const secondTime = Date.parse(second.created_at || "");
    if (Number.isFinite(firstTime) && Number.isFinite(secondTime) && firstTime !== secondTime) {
      return secondTime - firstTime;
    }
    return String(first.id).localeCompare(String(second.id));
  }

  function compareManualOrder(first, second) {
    const firstOrder = Number(first[ORDER_COLUMN]);
    const secondOrder = Number(second[ORDER_COLUMN]);
    const firstHasOrder = first[ORDER_COLUMN] !== null && first[ORDER_COLUMN] !== "" &&
      Number.isFinite(firstOrder);
    const secondHasOrder = second[ORDER_COLUMN] !== null && second[ORDER_COLUMN] !== "" &&
      Number.isFinite(secondOrder);
    if (firstHasOrder && secondHasOrder && firstOrder !== secondOrder) return firstOrder - secondOrder;
    if (firstHasOrder !== secondHasOrder) return firstHasOrder ? -1 : 1;
    return compareCreatedAt(first, second);
  }

  function getCertificateGroups(items, mode, orderedCategories) {
    const groups = new Map();
    const categoryPositions = orderedCategories
      ? new Map(orderedCategories.map((name, index) => [getCategoryKey(name), index]))
      : null;
    items.forEach(certificate => {
      const key = getCategoryKey(certificate.categoria);
      if (!groups.has(key)) {
        groups.set(key, {
          key,
          label: getCategoryLabel(certificate.categoria),
          certificates: []
        });
      }
      groups.get(key).certificates.push(certificate);
    });

    return [...groups.values()]
      .map(group => ({
        ...group,
        certificates: group.certificates.sort(mode === "manual" ? compareManualOrder : compareCreatedAt)
      }))
      .sort((first, second) => {
        if (categoryPositions) {
          const firstPosition = categoryPositions.get(first.key);
          const secondPosition = categoryPositions.get(second.key);
          if (firstPosition !== undefined && secondPosition !== undefined && firstPosition !== secondPosition) {
            return firstPosition - secondPosition;
          }
        }
        return compareCategoryNames(first.label, second.label);
      });
  }

  function getCertificateOrderMode(items) {
    return items.length && items.every(cert => cert[ORDER_MODE_COLUMN] === "manual")
      ? "manual"
      : "automatico";
  }

  function updateCategories() {
    const categories = getOrderedCategoryNames();

    if (filterEl) {
      const selectedKey = getCategoryKey(filterEl.value);
      const allCategories = document.createElement("option");
      allCategories.value = "";
      allCategories.textContent = "Todas as categorias";
      filterEl.replaceChildren(allCategories);
      categories.forEach(category => {
        const option = document.createElement("option");
        option.value = category;
        option.textContent = category;
        filterEl.appendChild(option);
      });
      filterEl.value = categories.find(category => getCategoryKey(category) === selectedKey) || "";
    }

    if (categorySuggestions) {
      categorySuggestions.replaceChildren();
      categories.forEach(category => {
        const option = document.createElement("option");
        option.value = category;
        categorySuggestions.appendChild(option);
      });
    }
  }

  function renderPublicCertificates() {
    if (!grid || !statusEl) return;
    const query = searchEl ? searchEl.value.trim().toLowerCase() : "";
    const category = filterEl ? filterEl.value : "";
    const filtered = certificates.filter(cert => {
      const content = [cert.titulo, cert.instituicao, cert.categoria, cert.descricao].join(" ").toLowerCase();
      return (!query || content.includes(query)) &&
        (!category || getCategoryKey(cert.categoria) === getCategoryKey(category));
    });
    const mode = getCertificateOrderMode(certificates);
    grid.innerHTML = getCertificateGroups(filtered, mode, getOrderedCategoryNames()).map(group => `
      <section class="cert-category-section" data-category-key="${escapeHtml(group.key)}">
        <h2 class="cert-category-heading">${escapeHtml(group.label)}</h2>
        <div class="cert-category-grid">${group.certificates.map(cardTemplate).join("")}</div>
      </section>`).join("");
    statusEl.textContent = filtered.length
      ? `${filtered.length} certificado(s) encontrado(s).`
      : "Nenhum certificado encontrado.";
    updateCategories();
  }

  function createCertificateDialog() {
    if (!grid || certificateDialog) return;

    certificateDialog = document.createElement("dialog");
    certificateDialog.className = "cert-modal";
    certificateDialog.setAttribute("aria-labelledby", "cert-modal-title");

    const panel = document.createElement("div");
    panel.className = "cert-modal__panel";
    panel.innerHTML = `
      <button class="cert-modal__close" type="button" aria-label="Fechar detalhes">&times;</button>
      <div class="cert-modal__content">
        <div class="cert-modal__cover-wrap" hidden>
          <button class="cert-modal__image-button" type="button" aria-label="Ampliar imagem do certificado">
            <img class="cert-modal__cover" alt="">
          </button>
        </div>
        <div class="cert-modal__body">
          <p class="cert-modal__eyebrow">Certificado</p>
          <h2 id="cert-modal-title"></h2>
          <div class="cert-modal__main-details"></div>
          <div class="cert-modal__modules" hidden></div>
          <div class="cert-modal__actions"></div>
        </div>
      </div>
      <p class="cert-modal__loading" role="status" hidden></p>
      <div class="cert-lightbox" hidden role="dialog" aria-modal="true" aria-label="Imagem do certificado">
        <button class="cert-lightbox__close" type="button" aria-label="Fechar imagem">&times;</button>
        <button class="cert-lightbox__nav cert-lightbox__prev" type="button" aria-label="Imagem anterior">&#8249;</button>
        <img class="cert-lightbox__image" alt="">
        <button class="cert-lightbox__nav cert-lightbox__next" type="button" aria-label="Próxima imagem">&#8250;</button>
      </div>`;
    certificateDialog.appendChild(panel);
    document.body.appendChild(certificateDialog);

    certificateLightbox = certificateDialog.querySelector(".cert-lightbox");
    certificateLightboxImage = certificateDialog.querySelector(".cert-lightbox__image");
    certificateDialog.querySelector(".cert-modal__close")
      .addEventListener("click", closeCertificateDialog);
    certificateDialog.querySelector(".cert-modal__image-button")
      .addEventListener("click", event => openCertificateLightbox(0, event.currentTarget));
    certificateDialog.addEventListener("click", event => {
      if (event.target === certificateDialog) closeCertificateDialog();
      const moduleToggle = event.target.closest("[data-cert-module-toggle]");
      if (moduleToggle) {
        const expanded = moduleToggle.getAttribute("aria-expanded") !== "true";
        const content = moduleToggle.closest(".cert-modal__module")
          .querySelector(".cert-modal__module-content");
        moduleToggle.setAttribute("aria-expanded", String(expanded));
        content.classList.toggle("is-collapsed", !expanded);
        content.inert = !expanded;
        return;
      }
      const imageButton = event.target.closest("[data-cert-image-index]");
      if (imageButton) {
        openCertificateLightbox(Number(imageButton.dataset.certImageIndex), imageButton);
      }
    });
    certificateDialog.addEventListener("cancel", event => {
      event.preventDefault();
      if (!certificateLightbox.hidden) closeCertificateLightbox();
      else closeCertificateDialog();
    });
    certificateDialog.addEventListener("close", () => {
      document.body.style.overflow = previousBodyOverflow;
      if (modalTrigger && modalTrigger.isConnected) modalTrigger.focus();
    });

    certificateLightbox.querySelector(".cert-lightbox__close")
      .addEventListener("click", closeCertificateLightbox);
    certificateLightbox.addEventListener("click", event => {
      if (event.target === certificateLightbox) closeCertificateLightbox();
    });
    certificateLightbox.querySelector(".cert-lightbox__prev")
      .addEventListener("click", () => moveCertificateLightbox(-1));
    certificateLightbox.querySelector(".cert-lightbox__next")
      .addEventListener("click", () => moveCertificateLightbox(1));

    document.addEventListener("keydown", event => {
      if (!certificateDialog.open) return;
      if (!certificateLightbox.hidden && (event.key === "ArrowLeft" || event.key === "ArrowRight")) {
        event.preventDefault();
        moveCertificateLightbox(event.key === "ArrowLeft" ? -1 : 1);
        return;
      }
      if (event.key !== "Escape") return;
      event.preventDefault();
      if (!certificateLightbox.hidden) closeCertificateLightbox();
      else closeCertificateDialog();
    }, true);
  }

  function appendCertificateSection(parent, headingText, value) {
    if (!value || !String(value).trim()) return null;
    const section = document.createElement("section");
    section.className = "cert-modal__section";
    const heading = document.createElement("h3");
    heading.textContent = headingText;
    const text = document.createElement("p");
    text.textContent = String(value).trim();
    section.append(heading, text);
    parent.appendChild(section);
    return section;
  }

  function appendPdfLink(parent, value, label) {
    const href = safeUrl(value);
    if (!href) return;
    const link = document.createElement("a");
    link.className = "btn btn--ghost cert-modal__pdf";
    link.href = href;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.textContent = label;
    parent.appendChild(link);
  }

  function formatCompletionDate(value) {
    if (!value) return "";
    const date = new Date(`${String(value).slice(0, 10)}T12:00:00`);
    if (Number.isNaN(date.getTime())) return String(value);
    return new Intl.DateTimeFormat("pt-BR", {
      day: "2-digit",
      month: "long",
      year: "numeric"
    }).format(date);
  }

  function appendCertificateInfo(details, label, value) {
    if (!value || !String(value).trim()) return;
    const item = document.createElement("div");
    item.className = "cert-modal__info-item";
    const term = document.createElement("dt");
    term.textContent = label;
    const description = document.createElement("dd");
    description.textContent = String(value).trim();
    item.append(term, description);
    details.appendChild(item);
  }

  function renderCertificateModules(modules, items) {
    const modulesContainer = certificateDialog.querySelector(".cert-modal__modules");
    modulesContainer.replaceChildren();
    modulesContainer.hidden = modules.length === 0;
    if (!modules.length) return;

    const heading = document.createElement("h3");
    heading.className = "cert-modal__modules-heading";
    heading.textContent = "Módulos";
    modulesContainer.appendChild(heading);

    modules.forEach((module, moduleIndex) => {
      const section = document.createElement("section");
      section.className = "cert-modal__module";
      const moduleHeading = document.createElement("h4");
      const toggle = document.createElement("button");
      toggle.type = "button";
      toggle.className = "cert-module-toggle cert-modal__module-toggle";
      toggle.id = `cert-modal-module-toggle-${moduleIndex}`;
      toggle.dataset.certModuleToggle = "";
      toggle.setAttribute("aria-expanded", "false");
      toggle.setAttribute("aria-controls", `cert-modal-module-content-${moduleIndex}`);
      toggle.textContent = module.nome;
      moduleHeading.appendChild(toggle);
      section.appendChild(moduleHeading);

      const content = document.createElement("div");
      content.id = `cert-modal-module-content-${moduleIndex}`;
      content.className = "cert-modal__module-content is-collapsed";
      content.setAttribute("role", "region");
      content.setAttribute("aria-labelledby", toggle.id);
      content.inert = true;
      const contentInner = document.createElement("div");
      contentInner.className = "cert-modal__module-content-inner";
      const moduleItems = items.filter(item => item.modulo_id === module.id);
      if (moduleItems.length) {
        const itemList = document.createElement("div");
        itemList.className = "cert-modal__module-items";
        moduleItems.forEach(item => {
          const itemCard = document.createElement("article");
          itemCard.className = "cert-modal__module-item";
          const itemTitle = document.createElement("h5");
          itemTitle.textContent = item.nome;
          itemCard.appendChild(itemTitle);

          const imageUrl = safeUrl(item.link_imagem);
          if (imageUrl) {
            const imageButton = document.createElement("button");
            imageButton.type = "button";
            imageButton.className = "cert-modal__module-image-button";
            imageButton.dataset.certImageIndex = String(certificateImages.length);
            imageButton.setAttribute("aria-label", `Ampliar imagem de ${item.nome}`);
            const image = document.createElement("img");
            image.className = "cert-modal__module-image";
            image.src = imageUrl;
            image.alt = `Certificado: ${item.nome}`;
            image.loading = "lazy";
            image.addEventListener("error", () => imageButton.remove(), { once: true });
            certificateImages.push({ url: imageUrl, alt: image.alt });
            imageButton.appendChild(image);
            itemCard.appendChild(imageButton);
          }

          const itemActions = document.createElement("div");
          itemActions.className = "cert-modal__module-actions";
          appendPdfLink(itemActions, item.link_pdf, "Visualizar PDF");
          if (itemActions.children.length) itemCard.appendChild(itemActions);
          itemList.appendChild(itemCard);
        });
        contentInner.appendChild(itemList);
      }
      content.appendChild(contentInner);
      section.appendChild(content);
      modulesContainer.appendChild(section);
    });
  }

  async function fetchCertificateModules(certificateId) {
    const { data: modules, error: moduleError } = await db
      .from(MODULE_TABLE)
      .select("id,certificado_id,nome,ordem,created_at")
      .eq("certificado_id", certificateId)
      .order("ordem", { ascending: true })
      .order("created_at", { ascending: true });
    if (moduleError) throw moduleError;

    const moduleRows = modules || [];
    if (!moduleRows.length) return { modules: [], items: [] };
    const { data: items, error: itemError } = await db
      .from(MODULE_ITEM_TABLE)
      .select("id,modulo_id,nome,link_imagem,link_pdf,ordem,created_at")
      .in("modulo_id", moduleRows.map(module => module.id))
      .order("ordem", { ascending: true })
      .order("created_at", { ascending: true });
    if (itemError) throw itemError;
    return { modules: moduleRows, items: items || [] };
  }

  async function showCertificateDetails(certificate, trigger) {
    createCertificateDialog();
    if (!certificateDialog || !db) return;
    if (modalCloseTimer) window.clearTimeout(modalCloseTimer);
    certificateDialog.classList.remove("is-closing");
    modalTrigger = trigger;
    previousBodyOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const requestId = ++modalRequestId;
    certificateImages = [];

    const title = certificateDialog.querySelector("#cert-modal-title");
    const details = certificateDialog.querySelector(".cert-modal__main-details");
    const modulesContainer = certificateDialog.querySelector(".cert-modal__modules");
    const actions = certificateDialog.querySelector(".cert-modal__actions");
    const coverWrap = certificateDialog.querySelector(".cert-modal__cover-wrap");
    const cover = certificateDialog.querySelector(".cert-modal__cover");
    const loading = certificateDialog.querySelector(".cert-modal__loading");
    const imageUrl = safeUrl(certificate.link_imagem);

    title.textContent = certificate.titulo || "Certificado";
    details.replaceChildren();
    modulesContainer.replaceChildren();
    modulesContainer.hidden = true;
    actions.replaceChildren();
    loading.hidden = false;
    loading.textContent = "Carregando módulos...";
    coverWrap.hidden = !imageUrl;
    if (imageUrl) {
      cover.src = imageUrl;
      cover.alt = `Certificado ${certificate.titulo || ""}`;
      certificateImages.push({ url: imageUrl, alt: cover.alt });
      cover.onerror = () => { coverWrap.hidden = true; };
    } else {
      cover.removeAttribute("src");
    }

    const info = document.createElement("dl");
    info.className = "cert-modal__metadata";
    appendCertificateInfo(info, "Instituição", certificate.instituicao);
    appendCertificateInfo(info, "Categoria", certificate.categoria);
    appendCertificateInfo(info, "Carga horária", formatCargaHoraria(certificate.carga_horaria));
    appendCertificateInfo(info, "Conclusão", formatCompletionDate(certificate.data_conclusao));
    if (info.children.length) details.appendChild(info);
    appendCertificateSection(details, "Descrição", certificate.descricao);
    appendPdfLink(actions, certificate.link_pdf, "Visualizar PDF");

    if (!certificateDialog.open) certificateDialog.showModal();
    certificateDialog.querySelector(".cert-modal__close").focus();

    try {
      const { modules, items } = await fetchCertificateModules(certificate.id);
      if (requestId !== modalRequestId || !certificateDialog.open) return;
      renderCertificateModules(modules, items);
      loading.hidden = true;
    } catch (error) {
      console.error("Erro ao carregar módulos do certificado:", error);
      if (requestId !== modalRequestId || !certificateDialog.open) return;
      loading.textContent = "Não foi possível carregar os módulos deste certificado.";
    }
  }

  function closeCertificateDialog() {
    if (!certificateDialog || !certificateDialog.open || certificateDialog.classList.contains("is-closing")) return;
    certificateDialog.classList.add("is-closing");
    modalCloseTimer = window.setTimeout(() => {
      if (certificateDialog.open) certificateDialog.close();
      certificateDialog.classList.remove("is-closing");
      modalCloseTimer = null;
    }, 180);
  }

  function openCertificateLightbox(index, trigger) {
    if (!certificateImages.length) return;
    certificateImageIndex = index;
    lightboxTrigger = trigger;
    updateCertificateLightbox();
    certificateLightbox.hidden = false;
    certificateLightbox.querySelector(".cert-lightbox__close").focus();
  }

  function updateCertificateLightbox() {
    const image = certificateImages[certificateImageIndex];
    if (!image) return;
    certificateLightboxImage.src = image.url;
    certificateLightboxImage.alt = image.alt;
    const multiple = certificateImages.length > 1;
    certificateLightbox.querySelector(".cert-lightbox__prev").hidden = !multiple;
    certificateLightbox.querySelector(".cert-lightbox__next").hidden = !multiple;
  }

  function moveCertificateLightbox(direction) {
    if (!certificateImages.length) return;
    certificateImageIndex = (certificateImageIndex + direction + certificateImages.length) % certificateImages.length;
    updateCertificateLightbox();
  }

  function closeCertificateLightbox() {
    if (!certificateLightbox) return;
    certificateLightbox.hidden = true;
    if (lightboxTrigger && lightboxTrigger.isConnected) lightboxTrigger.focus();
    else certificateDialog.querySelector(".cert-modal__close").focus();
  }

  if (grid) {
    grid.addEventListener("click", event => {
      const card = event.target.closest(".cert-card");
      if (!card) return;
      const certificate = certificates.find(item => String(item.id) === card.dataset.certificateId);
      if (certificate) showCertificateDetails(certificate, card);
    });
    grid.addEventListener("keydown", event => {
      if (event.key !== "Enter" && event.key !== " ") return;
      const card = event.target.closest(".cert-card");
      const certificate = card && certificates.find(item => String(item.id) === card.dataset.certificateId);
      if (!certificate) return;
      event.preventDefault();
      showCertificateDetails(certificate, card);
    });
  }

  function isOrderingColumnMissing(error) {
    if (!error) return false;
    const detail = [error.message, error.details, error.hint].filter(Boolean).join(" ").toLowerCase();
    const mentionsOrderingColumn = detail.includes(ORDER_COLUMN) || detail.includes(ORDER_MODE_COLUMN);
    return mentionsOrderingColumn &&
      (error.code === "42703" || error.code === "PGRST204" || detail.includes("schema cache"));
  }

  function orderingColumnsRequiredMessage() {
    return "A organização por categoria exige as colunas public.certificados.ordem_exibicao e public.certificados.modo_ordenacao. Execute o SQL de migração e recarregue o painel.";
  }

  function categoryOrderMigrationMessage() {
    return "A ordenação das categorias exige a tabela public.certificados_categorias_ordem. Execute supabase-certificados-categorias-ordem.sql e recarregue o painel.";
  }

  async function fetchCategoryOrderRecords() {
    const { data, error } = await db.from(CATEGORY_ORDER_TABLE)
      .select("categoria_key,categoria,ordem")
      .order("ordem", { ascending: true })
      .order("categoria_key", { ascending: true });
    if (error) throw error;

    const seen = new Set();
    return (data || []).map(row => {
      const key = getCategoryKey(row.categoria_key);
      const order = Number(row.ordem);
      if (!key || key !== row.categoria_key || seen.has(key) ||
          !Number.isInteger(order) || order < 0) {
        throw new Error("A tabela de ordenação das categorias contém dados inválidos.");
      }
      seen.add(key);
      return {
        categoria_key: key,
        categoria: normalizeCategoryName(row.categoria),
        ordem: order
      };
    });
  }

  async function appendNewCategoryOrderRecords() {
    const knownKeys = new Set(categoryOrderRecords.map(row => row.categoria_key));
    const newCategories = getUniqueCategoryNames()
      .filter(name => !knownKeys.has(getCategoryKey(name)));
    if (!newCategories.length) {
      categoryOrderNeedsPersistence = false;
      return;
    }

    if (!categoryOrderRecords.length) {
      newCategories.sort(compareCategoryNames);
      const developmentIndex = newCategories.findIndex(name =>
        getCategoryKey(name) === getCategoryKey("Desenvolvimento"));
      if (developmentIndex > 0) newCategories.unshift(newCategories.splice(developmentIndex, 1)[0]);
    }

    const highestOrder = categoryOrderRecords.reduce((highest, row) =>
      Math.max(highest, Number(row.ordem)), -1);
    const rows = newCategories.map((name, index) => ({
      categoria_key: getCategoryKey(name),
      categoria: name,
      ordem: highestOrder + index + 1
    }));
    const { error } = await db.from(CATEGORY_ORDER_TABLE)
      .upsert(rows, { onConflict: "categoria_key" });
    if (error) throw error;
    categoryOrderRecords = [...categoryOrderRecords, ...rows];
    categoryOrderNeedsPersistence = false;
  }

  async function fetchCertificatesInDisplayOrder() {
    const ordered = await db.from(TABLE_NAME).select("*")
      .order(ORDER_MODE_COLUMN, { ascending: true })
      .order(ORDER_COLUMN, { ascending: true })
      .order("created_at", { ascending: false });
    if (!ordered.error) {
      return { data: ordered.data || [], error: null, hasOrderingColumns: true };
    }
    if (!isOrderingColumnMissing(ordered.error)) {
      return { data: null, error: ordered.error, hasOrderingColumns: null };
    }

    const legacy = await db.from(TABLE_NAME).select("*").order("created_at", { ascending: false });
    return {
      data: legacy.data || [],
      error: legacy.error,
      hasOrderingColumns: false,
      orderingColumnsError: ordered.error
    };
  }

  async function loadPublicCertificates() {
    if (!db) {
      statusEl.textContent = "Não foi possível conectar ao Supabase.";
      return;
    }
    statusEl.textContent = "Carregando certificados...";
    const result = await fetchCertificatesInDisplayOrder();
    if (result.error) {
      console.error("Erro ao carregar certificados:", result.error);
      statusEl.textContent = "Não foi possível carregar os certificados. Verifique as permissões do Supabase.";
      return;
    }
    if (!result.hasOrderingColumns) {
      console.warn("Colunas de organização ausentes; exibindo categorias e formações pela data até a migração SQL.");
    }
    certificates = result.data;
    try {
      categoryOrderRecords = await fetchCategoryOrderRecords();
    } catch (error) {
      categoryOrderRecords = [];
      console.warn("Não foi possível carregar a ordem persistida das categorias:", error);
    }
    renderPublicCertificates();
  }

  async function uploadFile(file, folder, type) {
    if (!file) return null;
    validateFile(file, type);
    const safeName = file.name.toLowerCase().replace(/[^a-z0-9._-]/g, "-");
    const path = `${folder}/${crypto.randomUUID()}-${safeName}`;
    const { error } = await db.storage.from(STORAGE_BUCKET).upload(path, file, {
      upsert: false,
      contentType: file.type
    });
    if (error) throw error;
    return db.storage.from(STORAGE_BUCKET).getPublicUrl(path).data.publicUrl;
  }

  function determineOrderMode(rows) {
    if (!rows.length) return { mode: "automatico", needsSync: false };
    const allManual = rows.every(cert => cert[ORDER_MODE_COLUMN] === "manual");
    const allAutomatic = rows.every(cert => cert[ORDER_MODE_COLUMN] === "automatico");
    return {
      mode: allManual ? "manual" : "automatico",
      needsSync: !allManual && !allAutomatic
    };
  }

  function nextCategoryOrder(category, excludedId) {
    const key = getCategoryKey(category);
    let highest = -1;
    certificates.forEach(certificate => {
      if (getCategoryKey(certificate.categoria) !== key ||
          (excludedId !== null && String(certificate.id) === String(excludedId))) return;
      const position = certificate[ORDER_COLUMN];
      const numericPosition = Number(position);
      if (position !== null && position !== "" && Number.isFinite(numericPosition)) {
        highest = Math.max(highest, numericPosition);
      }
    });
    return highest + 1;
  }

  function getCategoryOrderList(group) {
    return group.querySelector(".cert-order-category-list");
  }

  function getCategoryOrderIds(list) {
    return [...list.querySelectorAll(".cert-order-item")]
      .map(row => row.dataset.certificateOrderId);
  }

  function hasUnsavedCategoryOrders() {
    if (!certificateOrderList) return false;
    return [...certificateOrderList.querySelectorAll(".cert-order-category-list")].some(list => {
      const key = list.dataset.categoryKey;
      const current = getCategoryOrderIds(list);
      const saved = savedCategoryOrders.get(key) || [];
      return current.length !== saved.length || current.some((id, index) => id !== saved[index]);
    });
  }

  function updateOrderModeControls() {
    if (!certificateOrderMode || !certificateOrderModeSave) return;
    const unavailable = orderingColumnsAvailable !== true || certificates.length === 0;
    certificateOrderMode.disabled = unavailable || savingOrderMode || hasUnsavedCategoryOrders();
    certificateOrderModeSave.disabled = unavailable || savingOrderMode ||
      (certificateOrderMode.value === currentOrderMode && !orderModeNeedsSync);
    const description = document.getElementById("cert-order-mode-description");
    if (description) {
      description.textContent = certificateOrderMode.value === "manual"
        ? "Ordem manual por categoria. Cada grupo tem seu próprio salvamento."
        : "Automática: as formações mais recentes aparecem primeiro dentro de cada categoria.";
    }
  }

  function updateCertificateOrderControls() {
    if (!certificateOrderList) return;
    const modeIsManual = currentOrderMode === "manual" && certificateOrderMode &&
      certificateOrderMode.value === "manual";

    certificateOrderList.querySelectorAll(".cert-order-category").forEach(group => {
      const key = group.dataset.categoryKey;
      const list = getCategoryOrderList(group);
      const rows = [...list.querySelectorAll(".cert-order-item")];
      const saving = savingCategories.has(key);
      rows.forEach((row, index) => {
        const position = row.querySelector("[data-order-position]");
        if (position) position.textContent = String(index + 1);
        row.draggable = orderingColumnsAvailable === true && modeIsManual && !saving && !savingOrderMode;
        row.setAttribute("aria-disabled", String(!modeIsManual || saving || savingOrderMode));
        row.querySelectorAll("[data-order-move]").forEach(button => {
          const direction = Number(button.dataset.orderMove);
          button.disabled = orderingColumnsAvailable !== true || !modeIsManual || saving || savingOrderMode ||
            (direction < 0 && index === 0) ||
            (direction > 0 && index === rows.length - 1);
        });
      });

      const current = getCategoryOrderIds(list);
      const saved = savedCategoryOrders.get(key) || [];
      const changed = current.length !== saved.length || current.some((id, index) => id !== saved[index]);
      const saveButton = group.querySelector("[data-save-category-order]");
      if (saveButton) {
        saveButton.disabled = orderingColumnsAvailable !== true || !modeIsManual ||
          saving || savingOrderMode || !changed;
      }
    });
    updateOrderModeControls();
  }

  function updateCertificateOrderDraft() {
    updateCertificateOrderControls();
    if (orderingColumnsAvailable !== true || savingOrderMode) return;
    if (hasUnsavedCategoryOrders()) {
      setMessage("cert-order-message", "Há alterações manuais não salvas. Salve a categoria antes de trocar o modo.");
    } else if (!orderModeNeedsSync && certificateOrderMode &&
        certificateOrderMode.value === currentOrderMode) {
      setMessage("cert-order-message", "");
    }
  }

  function createOrderMoveButton(label, direction, title) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "btn btn--ghost";
    button.dataset.orderMove = String(direction);
    button.setAttribute("aria-label", title);
    button.textContent = label;
    return button;
  }

  function createCertificateOrderRow(certificate, index, categoryKey) {
    const row = document.createElement("li");
    row.className = "cert-order-item";
    row.dataset.certificateOrderId = String(certificate.id);
    row.dataset.categoryKey = categoryKey;
    row.setAttribute("aria-label", `Formação ${index + 1}: ${certificate.titulo || "sem título"}`);

    const position = document.createElement("span");
    position.className = "cert-order-position";
    position.dataset.orderPosition = "";
    position.textContent = String(index + 1);

    const grip = document.createElement("span");
    grip.className = "cert-order-grip";
    grip.setAttribute("aria-hidden", "true");

    const details = document.createElement("span");
    details.className = "cert-order-details";
    const title = document.createElement("strong");
    title.textContent = certificate.titulo || "Formação sem título";
    const metadata = document.createElement("small");
    metadata.textContent = [
      certificate.instituicao,
      formatCargaHoraria(certificate.carga_horaria)
    ].filter(Boolean).join(" · ");
    details.append(title, metadata);

    const actions = document.createElement("span");
    actions.className = "cert-order-actions";
    actions.append(
      createOrderMoveButton("Subir", -1, `Mover ${title.textContent} para cima`),
      createOrderMoveButton("Descer", 1, `Mover ${title.textContent} para baixo`)
    );
    row.append(position, grip, details, actions);
    return row;
  }

  function createCertificateOrderGroup(group) {
    const section = document.createElement("section");
    section.className = "cert-order-category";
    section.dataset.categoryKey = group.key;

    const heading = document.createElement("div");
    heading.className = "cert-order-category-heading";
    const titleContainer = document.createElement("div");
    const title = document.createElement("h4");
    title.textContent = group.label;
    const count = document.createElement("small");
    count.textContent = `${group.certificates.length} ${group.certificates.length === 1 ? "formação" : "formações"}`;
    titleContainer.append(title, count);

    const saveButton = document.createElement("button");
    saveButton.type = "button";
    saveButton.className = "btn btn--ghost cert-order-category-save";
    saveButton.dataset.saveCategoryOrder = group.key;
    saveButton.textContent = "Salvar ordem desta categoria";
    heading.append(titleContainer, saveButton);

    const list = document.createElement("ol");
    list.className = "cert-order-category-list";
    list.dataset.categoryKey = group.key;
    list.setAttribute("aria-label", `Formações da categoria ${group.label}`);
    group.certificates.forEach((certificate, index) => {
      list.appendChild(createCertificateOrderRow(certificate, index, group.key));
    });

    section.append(heading, list);
    return section;
  }

  function renderCertificateOrderGroups(mode) {
    certificateOrderList.replaceChildren();
    const groups = getCertificateGroups(certificates, mode);
    groups.forEach(group => certificateOrderList.appendChild(createCertificateOrderGroup(group)));

    if (!groups.length) {
      const empty = document.createElement("p");
      empty.className = "admin-empty";
      empty.textContent = "Nenhuma formação cadastrada.";
      certificateOrderList.appendChild(empty);
    }
  }

  function renderCertificateOrder() {
    if (!certificateOrderList) return;
    savedCategoryOrders = new Map(
      getCertificateGroups(certificates, "manual")
        .map(group => [group.key, group.certificates.map(cert => String(cert.id))])
    );

    if (orderingColumnsAvailable === true) {
      const modeState = determineOrderMode(certificates);
      currentOrderMode = modeState.mode;
      orderModeNeedsSync = modeState.needsSync;
      if (certificateOrderMode) certificateOrderMode.value = currentOrderMode;
    } else {
      currentOrderMode = "automatico";
      orderModeNeedsSync = false;
      if (certificateOrderMode) certificateOrderMode.value = "automatico";
    }

    const displayMode = certificateOrderMode ? certificateOrderMode.value : currentOrderMode;
    renderCertificateOrderGroups(displayMode);

    if (orderingColumnsAvailable !== true) {
      setMessage("cert-order-message", orderingColumnsRequiredMessage(), true);
    } else if (orderModeNeedsSync) {
      setMessage("cert-order-message", "O modo salvo está inconsistente entre formações. Salve o modo escolhido para sincronizar todas as categorias.", true);
    } else {
      setMessage("cert-order-message", "");
    }
    updateCertificateOrderControls();
  }

  function hasUnsavedCategoryOrder() {
    return categoryOrderNeedsPersistence ||
      categoryOrderDraftKeys.length !== savedCategoryOrderKeys.length ||
      categoryOrderDraftKeys.some((key, index) => key !== savedCategoryOrderKeys[index]);
  }

  function createCategoryOrderRow(name, index, total) {
    const key = getCategoryKey(name);
    const row = document.createElement("li");
    row.className = "category-order-item";
    row.dataset.categoryKey = key;
    row.draggable = categoryOrderAvailable === true && !savingCategoryOrder;
    row.setAttribute("aria-label", `Categoria ${index + 1}: ${name}`);
    row.setAttribute("aria-posinset", String(index + 1));
    row.setAttribute("aria-setsize", String(total));

    const position = document.createElement("span");
    position.className = "category-order-position";
    position.dataset.categoryOrderPosition = "";
    position.textContent = String(index + 1);

    const grip = document.createElement("span");
    grip.className = "category-order-grip";
    grip.setAttribute("aria-hidden", "true");

    const label = document.createElement("strong");
    label.className = "category-order-name";
    label.textContent = name;

    const moves = document.createElement("span");
    moves.className = "category-order-moves";
    [-1, 1].forEach(direction => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "btn btn--ghost";
      button.dataset.categoryOrderMove = String(direction);
      button.disabled = categoryOrderAvailable !== true || savingCategoryOrder ||
        (direction < 0 && index === 0) || (direction > 0 && index === total - 1);
      button.textContent = direction < 0 ? "Subir" : "Descer";
      button.setAttribute("aria-label",
        `Mover ${name} ${direction < 0 ? "para cima" : "para baixo"}`);
      moves.appendChild(button);
    });

    row.append(position, grip, label, moves);
    row.setAttribute("aria-disabled", String(categoryOrderAvailable !== true || savingCategoryOrder));
    return row;
  }

  function renderCategoryOrderItems() {
    const list = document.getElementById("category-order-list");
    if (!list) return;
    const namesByKey = new Map(getUniqueCategoryNames().map(name => [getCategoryKey(name), name]));
    const names = categoryOrderDraftKeys
      .filter(key => namesByKey.has(key))
      .map(key => namesByKey.get(key));
    list.replaceChildren();
    names.forEach((name, index) => {
      list.appendChild(createCategoryOrderRow(name, index, names.length));
    });
    if (!names.length) {
      const empty = document.createElement("li");
      empty.className = "admin-empty";
      empty.textContent = "Nenhuma categoria com certificados cadastrados.";
      list.appendChild(empty);
    }
  }

  function updateCategoryOrderControls() {
    const saveButton = document.getElementById("category-order-save");
    const cancelButton = document.getElementById("category-order-cancel");
    const unavailable = categoryOrderAvailable !== true;
    const changed = hasUnsavedCategoryOrder();
    if (saveButton) saveButton.disabled = unavailable || savingCategoryOrder || !changed;
    if (cancelButton) cancelButton.disabled = savingCategoryOrder || !changed;
  }

  function renderCategoryOrder(preserveDraft = false, previousDraft = categoryOrderDraftKeys) {
    const orderedNames = getOrderedCategoryNames();
    savedCategoryOrderKeys = orderedNames.map(getCategoryKey);

    if (preserveDraft) {
      const validKeys = new Set(savedCategoryOrderKeys);
      const seen = new Set();
      categoryOrderDraftKeys = previousDraft.filter(key => {
        if (!validKeys.has(key) || seen.has(key)) return false;
        seen.add(key);
        return true;
      });
      savedCategoryOrderKeys.forEach(key => {
        if (!seen.has(key)) categoryOrderDraftKeys.push(key);
      });
    } else {
      categoryOrderDraftKeys = [...savedCategoryOrderKeys];
    }

    renderCategoryOrderItems();
    if (categoryOrderAvailable === false) {
      setMessage("category-order-message", categoryOrderMigrationMessage(), true);
    }
    updateCategoryOrderControls();
  }

  function clearCategoryDropMarkers() {
    document.querySelectorAll("#category-order-list .is-drop-before, #category-order-list .is-drop-after")
      .forEach(row => row.classList.remove("is-drop-before", "is-drop-after"));
  }

  function syncCategoryOrderDraftFromList() {
    const list = document.getElementById("category-order-list");
    if (!list) return;
    categoryOrderDraftKeys = [...list.querySelectorAll(".category-order-item")]
      .map(row => row.dataset.categoryKey);
    [...list.querySelectorAll(".category-order-item")].forEach((row, index) => {
      const position = row.querySelector("[data-category-order-position]");
      if (position) position.textContent = String(index + 1);
      row.setAttribute("aria-posinset", String(index + 1));
      row.setAttribute("aria-label",
        `Categoria ${index + 1}: ${row.querySelector(".category-order-name").textContent}`);
      row.querySelectorAll("[data-category-order-move]").forEach(button => {
        const direction = Number(button.dataset.categoryOrderMove);
        button.disabled = categoryOrderAvailable !== true || savingCategoryOrder ||
          (direction < 0 && index === 0) ||
          (direction > 0 && index === categoryOrderDraftKeys.length - 1);
      });
    });
    updateCategoryOrderControls();
  }

  function initializeCategoryOrderControls() {
    const list = document.getElementById("category-order-list");
    const saveButton = document.getElementById("category-order-save");
    const cancelButton = document.getElementById("category-order-cancel");
    if (!list || !saveButton || !cancelButton) return;

    list.addEventListener("click", event => {
      const button = event.target.closest("[data-category-order-move]");
      if (!button || categoryOrderAvailable !== true || savingCategoryOrder) return;
      const row = button.closest(".category-order-item");
      const direction = Number(button.dataset.categoryOrderMove);
      const neighbor = direction < 0 ? row.previousElementSibling : row.nextElementSibling;
      if (!neighbor || !neighbor.classList.contains("category-order-item")) return;
      if (direction < 0) list.insertBefore(row, neighbor);
      else list.insertBefore(neighbor, row);
      syncCategoryOrderDraftFromList();
    });

    list.addEventListener("dragstart", event => {
      const row = event.target.closest(".category-order-item");
      if (!row || categoryOrderAvailable !== true || savingCategoryOrder ||
          event.target.closest("button")) {
        event.preventDefault();
        return;
      }
      row.classList.add("is-dragging");
      if (event.dataTransfer) {
        event.dataTransfer.effectAllowed = "move";
        event.dataTransfer.setData("text/plain", row.dataset.categoryKey);
      }
    });

    list.addEventListener("dragover", event => {
      event.preventDefault();
      const dragged = list.querySelector(".is-dragging");
      const target = event.target.closest(".category-order-item");
      if (!dragged || !target || dragged === target) return;
      const after = event.clientY > target.getBoundingClientRect().top + target.offsetHeight / 2;
      clearCategoryDropMarkers();
      target.classList.add(after ? "is-drop-after" : "is-drop-before");
      if (after && target.nextElementSibling !== dragged) {
        list.insertBefore(dragged, target.nextElementSibling);
      } else if (!after && target !== dragged.nextElementSibling) {
        list.insertBefore(dragged, target);
      }
    });

    list.addEventListener("drop", event => {
      event.preventDefault();
      clearCategoryDropMarkers();
      syncCategoryOrderDraftFromList();
    });

    list.addEventListener("dragend", event => {
      const row = event.target.closest(".category-order-item");
      if (row) row.classList.remove("is-dragging");
      clearCategoryDropMarkers();
      syncCategoryOrderDraftFromList();
    });

    saveButton.addEventListener("click", saveCategoryOrder);
    cancelButton.addEventListener("click", () => {
      categoryOrderDraftKeys = [...savedCategoryOrderKeys];
      renderCategoryOrderItems();
      setMessage("category-order-message", "Alterações canceladas. A ordem salva foi restaurada.");
      updateCategoryOrderControls();
    });
  }

  async function saveCategoryOrder() {
    if (categoryOrderAvailable !== true || savingCategoryOrder || !window.adminSession) return;
    const categories = getUniqueCategoryNames();
    const namesByKey = new Map(categories.map(name => [getCategoryKey(name), name]));
    const keys = [...categoryOrderDraftKeys];
    const uniqueKeys = new Set(keys);
    if (keys.length !== categories.length || uniqueKeys.size !== keys.length ||
        keys.some(key => !namesByKey.has(key))) {
      setMessage("category-order-message", "A lista de categorias mudou. Recarregue o painel antes de salvar.", true);
      return;
    }
    if (!hasUnsavedCategoryOrder()) return;

    const activeRows = keys.map((key, index) => ({
      categoria_key: key,
      categoria: namesByKey.get(key),
      ordem: index
    }));
    const activeKeys = new Set(keys);
    const inactiveRows = categoryOrderRecords
      .filter(row => !activeKeys.has(row.categoria_key))
      .sort((first, second) => Number(first.ordem) - Number(second.ordem))
      .map((row, index) => ({ ...row, ordem: activeRows.length + index }));
    const rows = [...activeRows, ...inactiveRows];
    savingCategoryOrder = true;
    setMessage("category-order-message", "Salvando a ordem das categorias...");
    updateCategoryOrderControls();

    try {
      const { error } = await db.from(CATEGORY_ORDER_TABLE)
        .upsert(rows, { onConflict: "categoria_key" });
      if (error) throw error;

      categoryOrderRecords = rows;
      categoryOrderNeedsPersistence = false;
      savedCategoryOrderKeys = [...keys];
      categoryOrderDraftKeys = [...keys];
      renderCategoryOrderItems();
      setMessage("category-order-message", "Ordem das categorias salva com sucesso.");
    } catch (error) {
      console.error("Erro ao salvar a ordem das categorias:", error);
      setMessage("category-order-message",
        `Não foi possível salvar a ordem das categorias: ${error.message || "erro desconhecido"}`, true);
    } finally {
      savingCategoryOrder = false;
      renderCategoryOrderItems();
      updateCategoryOrderControls();
    }
  }

  function clearCertificateDropMarkers() {
    if (!certificateOrderList) return;
    certificateOrderList.querySelectorAll(".is-drop-before, .is-drop-after").forEach(row => {
      row.classList.remove("is-drop-before", "is-drop-after");
    });
  }

  function handleOrderModeChange() {
    if (hasUnsavedCategoryOrders()) {
      certificateOrderMode.value = currentOrderMode;
      setMessage("cert-order-message", "Salve a ordem manual pendente antes de alterar o modo.", true);
      updateCertificateOrderControls();
      return;
    }
    setMessage("cert-order-message", certificateOrderMode.value === currentOrderMode && !orderModeNeedsSync
      ? ""
      : "Modo selecionado. Salve o modo para aplicá-lo à página pública.");
    renderCertificateOrderGroups(certificateOrderMode.value);
    updateCertificateOrderControls();
  }

  function initializeCertificateOrderControls() {
    if (!certificateOrderList) return;

    certificateOrderList.addEventListener("click", event => {
      const saveButton = event.target.closest("[data-save-category-order]");
      if (saveButton) {
        saveCategoryOrder(saveButton.dataset.saveCategoryOrder);
        return;
      }
      const button = event.target.closest("[data-order-move]");
      if (!button || currentOrderMode !== "manual" || savingOrderMode) return;
      const row = button.closest(".cert-order-item");
      const list = button.closest(".cert-order-category-list");
      if (!row || !list) return;
      const direction = Number(button.dataset.orderMove);
      const neighbor = direction < 0 ? row.previousElementSibling : row.nextElementSibling;
      if (!neighbor || !neighbor.classList.contains("cert-order-item")) return;
      if (direction < 0) list.insertBefore(row, neighbor);
      else list.insertBefore(neighbor, row);
      updateCertificateOrderDraft();
    });

    certificateOrderList.addEventListener("dragstart", event => {
      const row = event.target.closest(".cert-order-item");
      const list = row && row.closest(".cert-order-category-list");
      if (!row || !list || currentOrderMode !== "manual" || savingOrderMode ||
          savingCategories.has(list.dataset.categoryKey) || event.target.closest("button")) {
        event.preventDefault();
        return;
      }
      row.classList.add("is-dragging");
      if (event.dataTransfer) {
        event.dataTransfer.effectAllowed = "move";
        event.dataTransfer.setData("text/plain", row.dataset.certificateOrderId);
      }
    });

    certificateOrderList.addEventListener("dragover", event => {
      event.preventDefault();
      const dragged = certificateOrderList.querySelector(".is-dragging");
      const target = event.target.closest(".cert-order-item");
      if (!dragged || !target || dragged === target) return;
      const sourceList = dragged.closest(".cert-order-category-list");
      const targetList = target.closest(".cert-order-category-list");
      if (sourceList !== targetList) return;

      const after = event.clientY > target.getBoundingClientRect().top + target.offsetHeight / 2;
      clearCertificateDropMarkers();
      target.classList.add(after ? "is-drop-after" : "is-drop-before");
      if (after && target.nextElementSibling !== dragged) {
        targetList.insertBefore(dragged, target.nextElementSibling);
      } else if (!after && target !== dragged.nextElementSibling) {
        targetList.insertBefore(dragged, target);
      }
    });

    certificateOrderList.addEventListener("drop", event => {
      event.preventDefault();
      clearCertificateDropMarkers();
      updateCertificateOrderDraft();
    });

    certificateOrderList.addEventListener("dragend", event => {
      const row = event.target.closest(".cert-order-item");
      if (row) row.classList.remove("is-dragging");
      clearCertificateDropMarkers();
      updateCertificateOrderDraft();
    });

    if (certificateOrderMode) {
      certificateOrderMode.addEventListener("change", handleOrderModeChange);
    }
    if (certificateOrderModeSave) {
      certificateOrderModeSave.addEventListener("click", saveCertificateOrderMode);
    }
  }

  async function saveCategoryOrder(categoryKey) {
    if (orderingColumnsAvailable !== true || currentOrderMode !== "manual" ||
        savingCategories.has(categoryKey) || savingOrderMode) return;
    const group = [...certificateOrderList.querySelectorAll(".cert-order-category")]
      .find(categoryGroup => categoryGroup.dataset.categoryKey === categoryKey);
    const list = group && getCategoryOrderList(group);
    if (!list) return;

    const orderIds = getCategoryOrderIds(list);
    const saved = savedCategoryOrders.get(categoryKey) || [];
    if (orderIds.length === saved.length && orderIds.every((id, index) => id === saved[index])) return;

    savingCategories.add(categoryKey);
    setMessage("cert-order-message", `Salvando a ordem da categoria "${group.querySelector("h4").textContent}"...`);
    updateCertificateOrderControls();

    try {
      for (let index = 0; index < orderIds.length; index += 1) {
        const { error } = await db.from(TABLE_NAME)
          .update({ [ORDER_COLUMN]: index })
          .eq("id", orderIds[index])
          .select("id")
          .single();
        if (error) throw error;
      }

      const refreshed = await refreshAdminList();
      if (!refreshed) throw new Error("A ordem foi enviada, mas não foi possível atualizar o painel.");
      setMessage("cert-order-message", `Ordem da categoria "${group.querySelector("h4").textContent}" salva.`);
    } catch (error) {
      console.error("Erro ao salvar a ordem da categoria:", error);
      await refreshAdminList();
      setMessage("cert-order-message", isOrderingColumnMissing(error)
        ? orderingColumnsRequiredMessage()
        : `Não foi possível salvar esta categoria: ${error.message || "erro desconhecido"}`, true);
    } finally {
      savingCategories.delete(categoryKey);
      updateCertificateOrderControls();
    }
  }

  async function saveCertificateOrderMode() {
    if (orderingColumnsAvailable !== true || savingOrderMode || !certificates.length) return;
    if (hasUnsavedCategoryOrders()) {
      setMessage("cert-order-message", "Salve a ordem manual pendente antes de alterar o modo.", true);
      return;
    }

    const nextMode = certificateOrderMode.value;
    if (nextMode === currentOrderMode && !orderModeNeedsSync) return;
    savingOrderMode = true;
    setMessage("cert-order-message", "Salvando o modo de ordenação...");
    updateCertificateOrderControls();

    try {
      const { error } = await db.from(TABLE_NAME)
        .update({ [ORDER_MODE_COLUMN]: nextMode })
        .not("id", "is", null);
      if (error) throw error;
      const refreshed = await refreshAdminList();
      if (!refreshed) throw new Error("O modo foi enviado, mas não foi possível atualizar o painel.");
      setMessage("cert-order-message", nextMode === "manual"
        ? "Modo manual salvo. Cada categoria mantém sua própria sequência."
        : "Modo automático salvo. As formações mais recentes aparecem primeiro em cada categoria.");
    } catch (error) {
      console.error("Erro ao salvar o modo de ordenação:", error);
      await refreshAdminList();
      setMessage("cert-order-message", isOrderingColumnMissing(error)
        ? orderingColumnsRequiredMessage()
        : `Não foi possível salvar o modo: ${error.message || "erro desconhecido"}`, true);
    } finally {
      savingOrderMode = false;
      updateCertificateOrderControls();
    }
  }

  async function refreshAdminList() {
    if (!adminList || !window.adminSession) return false;
    const preserveCategoryDraft = hasUnsavedCategoryOrder();
    const previousCategoryDraft = [...categoryOrderDraftKeys];
    const result = await fetchCertificatesInDisplayOrder();
    if (result.error) {
      console.error("Erro ao carregar certificados administrativos:", result.error);
      adminList.textContent = "Não foi possível carregar os certificados.";
      setMessage("cert-order-message", "Não foi possível carregar as formações para organizar.", true);
      if (certificateOrderMode) certificateOrderMode.disabled = true;
      if (certificateOrderModeSave) certificateOrderModeSave.disabled = true;
      return false;
    }

    certificates = result.data;
    orderingColumnsAvailable = result.hasOrderingColumns;
    try {
      categoryOrderRecords = await fetchCategoryOrderRecords();
      categoryOrderAvailable = true;
      try {
        await appendNewCategoryOrderRecords();
      } catch (error) {
        categoryOrderNeedsPersistence = true;
        console.error("Erro ao registrar novas categorias no fim da ordem:", error);
        setMessage("category-order-message",
          `As novas categorias foram carregadas, mas não foi possível registrar sua posição: ${error.message || "erro desconhecido"}`,
          true);
      }
    } catch (error) {
      categoryOrderRecords = [];
      categoryOrderAvailable = false;
      console.error("Erro ao carregar a ordem das categorias:", error);
    }
    adminList.innerHTML = certificates.map(cert => `
      <div class="admin-row">
        <div><strong>${escapeHtml(cert.titulo)}</strong><br><small>${escapeHtml([
          cert.categoria,
          formatCargaHoraria(cert.carga_horaria)
        ].filter(Boolean).join(" · "))}</small></div>
        <div class="row-actions">
          <button class="btn btn--ghost" data-cert-edit="${escapeHtml(cert.id)}" type="button">Editar</button>
          <button class="btn btn--ghost" data-cert-delete="${escapeHtml(cert.id)}" type="button">Excluir</button>
        </div>
      </div>`).join("") || '<p class="admin-empty">Nenhum certificado cadastrado.</p>';
    renderCertificateOrder();
    updateCategories();
    renderCategoryOrder(preserveCategoryDraft, previousCategoryDraft);
    return true;
  }

  async function fetchAdminModules(certificateId) {
      const { data: modules, error: moduleError } = await db
        .from(MODULE_TABLE)
        .select("id,certificado_id,nome,ordem,created_at")
        .eq("certificado_id", certificateId)
        .order("ordem", { ascending: true })
        .order("created_at", { ascending: true });
      if (moduleError) throw moduleError;

      const moduleRows = modules || [];
      if (!moduleRows.length) return [];
      const { data: items, error: itemError } = await db
        .from(MODULE_ITEM_TABLE)
        .select("id,modulo_id,nome,link_imagem,link_pdf,ordem,created_at")
        .in("modulo_id", moduleRows.map(module => module.id))
        .order("ordem", { ascending: true })
        .order("created_at", { ascending: true });
      if (itemError) throw itemError;

      return moduleRows.map(module => ({
        id: module.id,
        nome: module.nome,
        collapsed: false,
        items: (items || []).filter(item => item.modulo_id === module.id).map(item => ({
          id: item.id,
          nome: item.nome,
          link_imagem: item.link_imagem,
          link_pdf: item.link_pdf,
          imageFile: null,
          pdfFile: null
        }))
      }));
  }

  function createModuleEditor() {
      if (!certForm || moduleEditor) return;
      if (!document.getElementById("certificates-admin-styles")) {
        const stylesheet = document.createElement("link");
        stylesheet.id = "certificates-admin-styles";
        stylesheet.rel = "stylesheet";
        stylesheet.href = "assets/css/certificados.css";
        document.head.appendChild(stylesheet);
      }
      moduleEditor = document.createElement("section");
      moduleEditor.className = "cert-module-editor";
      moduleEditor.innerHTML = `
        <div class="cert-module-editor__heading">
          <div>
            <h3>Módulos</h3>
            <p>Adicione módulos e os certificados correspondentes. A imagem de cada item é obrigatória.</p>
          </div>
          <button class="btn btn--ghost" type="button" data-module-add>Adicionar módulo</button>
        </div>
        <div class="cert-module-editor__list"></div>`;
      certForm.querySelector(".admin-actions").before(moduleEditor);
      const list = moduleEditor.querySelector(".cert-module-editor__list");
      moduleEditor.querySelector("[data-module-add]").addEventListener("click", () => {
        moduleDrafts.push({ id: null, nome: "", items: [], collapsed: false });
        renderModuleEditor();
      });
      list.addEventListener("click", event => {
        const header = event.target.closest(".cert-module-card__header");
        if (!header || event.target.closest(".cert-module-controls")) return;

        const card = header.closest(".cert-module-card");
        const cards = [...list.querySelectorAll(".cert-module-card")];
        const module = moduleDrafts[cards.indexOf(card)];
        const toggle = card.querySelector(".cert-module-card__toggle");
        const content = card.querySelector(".cert-module-card__content");
        if (module && toggle && content) {
          setModuleCollapsed(module, card, toggle, content, !module.collapsed);
        }
      });
  }

  function setModuleCollapsed(module, card, toggle, content, collapsed) {
    module.collapsed = collapsed;
    card.classList.toggle("is-collapsed", collapsed);
    content.classList.toggle("is-collapsed", collapsed);
    toggle.setAttribute("aria-expanded", String(!collapsed));
    content.inert = collapsed;
  }

  function getModuleFile(item, type) {
    const input = moduleFileInputs.get(item)?.[type];
    const file = input?.files[0] || null;
    item[`${type}File`] = file;
    return file;
  }

  function updateModuleFileState(item, type) {
    const input = moduleFileInputs.get(item)?.[type];
    const state = input?.closest(".cert-module-item")
      ?.querySelector(`[data-module-file-state="${type}"]`);
    if (!input || !state) return;

    const file = getModuleFile(item, type);
    state.replaceChildren();
    const urlKey = type === "image" ? "link_imagem" : "link_pdf";
    const existingUrl = safeUrl(item[urlKey]);
    if (file) {
      state.textContent = `${type === "image" ? "Nova imagem" : "Novo PDF"}: ${file.name}`;
    } else if (existingUrl && type === "image") {
      state.textContent = "Imagem existente será preservada se não selecionar outra.";
      const preview = document.createElement("img");
      preview.className = "cert-module-item__preview";
      preview.src = existingUrl;
      preview.alt = `Imagem atual: ${item.nome || "certificado"}`;
      preview.addEventListener("error", () => preview.remove(), { once: true });
      state.appendChild(preview);
    } else if (existingUrl) {
      state.textContent = "PDF existente será preservado se não selecionar outro.";
      const pdfLink = document.createElement("a");
      pdfLink.href = existingUrl;
      pdfLink.target = "_blank";
      pdfLink.rel = "noopener noreferrer";
      pdfLink.textContent = "Abrir PDF atual";
      state.append(" ", pdfLink);
    } else {
      state.textContent = type === "image" ? "Selecione uma imagem." : "Nenhum PDF selecionado.";
    }
  }

  function moveDraft(items, index, offset) {
      const nextIndex = index + offset;
      if (nextIndex < 0 || nextIndex >= items.length) return;
      [items[index], items[nextIndex]] = [items[nextIndex], items[index]];
      renderModuleEditor();
  }

  function renderModuleEditor() {
      if (!moduleEditor) return;
      const list = moduleEditor.querySelector(".cert-module-editor__list");
      list.replaceChildren();

      moduleDrafts.forEach((module, moduleIndex) => {
        const card = document.createElement("section");
        card.className = "cert-module-card";

        const content = document.createElement("div");
        content.id = `cert-admin-module-content-${moduleIndex}`;
        content.className = "cert-module-card__content";
        content.setAttribute("role", "region");
        const contentInner = document.createElement("div");
        contentInner.className = "cert-module-card__content-inner";
        content.appendChild(contentInner);

        const header = document.createElement("div");
        header.className = "cert-module-card__header";
        const title = document.createElement("h4");
        const toggle = document.createElement("button");
        toggle.type = "button";
        toggle.className = "cert-module-toggle cert-module-card__toggle";
        toggle.id = `cert-admin-module-toggle-${moduleIndex}`;
        toggle.textContent = `Módulo ${moduleIndex + 1}`;
        toggle.setAttribute("aria-controls", content.id);
        content.setAttribute("aria-labelledby", toggle.id);
        title.appendChild(toggle);
        const moduleControls = document.createElement("div");
        moduleControls.className = "cert-module-controls";
        const up = document.createElement("button");
        up.type = "button";
        up.className = "btn btn--ghost";
        up.textContent = "Subir";
        up.disabled = moduleIndex === 0;
        up.setAttribute("aria-label", `Mover módulo ${moduleIndex + 1} para cima`);
        up.addEventListener("click", () => moveDraft(moduleDrafts, moduleIndex, -1));
        const down = document.createElement("button");
        down.type = "button";
        down.className = "btn btn--ghost";
        down.textContent = "Descer";
        down.disabled = moduleIndex === moduleDrafts.length - 1;
        down.setAttribute("aria-label", `Mover módulo ${moduleIndex + 1} para baixo`);
        down.addEventListener("click", () => moveDraft(moduleDrafts, moduleIndex, 1));
        const removeModule = document.createElement("button");
        removeModule.type = "button";
        removeModule.className = "btn btn--ghost";
        removeModule.textContent = "Excluir módulo";
        removeModule.addEventListener("click", () => {
          if (!window.confirm(`Remover o módulo "${module.nome || `Módulo ${moduleIndex + 1}`}"? A exclusão será aplicada ao salvar o certificado.`)) return;
          const [removed] = moduleDrafts.splice(moduleIndex, 1);
          if (removed.id) deletedModuleIds.add(removed.id);
          renderModuleEditor();
        });
        moduleControls.append(up, down, removeModule);
        header.append(title, moduleControls);
        card.appendChild(header);
        card.appendChild(content);
        setModuleCollapsed(module, card, toggle, content, Boolean(module.collapsed));

        const nameLabel = document.createElement("label");
        nameLabel.textContent = "Nome do módulo";
        const nameInput = document.createElement("input");
        nameInput.type = "text";
        nameInput.maxLength = 160;
        nameInput.required = true;
        nameInput.value = module.nome;
        nameInput.addEventListener("input", () => { module.nome = nameInput.value; });
        nameLabel.appendChild(nameInput);
        contentInner.appendChild(nameLabel);

        const itemHeading = document.createElement("div");
        itemHeading.className = "cert-module-items-heading";
        const itemLabel = document.createElement("h5");
        itemLabel.textContent = "Certificados deste módulo";
        const addItem = document.createElement("button");
        addItem.type = "button";
        addItem.className = "btn btn--ghost";
        addItem.textContent = "Adicionar certificado";
        addItem.addEventListener("click", () => {
          module.items.push({
            id: null,
            nome: "",
            link_imagem: null,
            link_pdf: null,
            imageFile: null,
            pdfFile: null
          });
          renderModuleEditor();
        });
        itemHeading.append(itemLabel, addItem);
        contentInner.appendChild(itemHeading);

        const itemList = document.createElement("div");
        itemList.className = "cert-module-item-list";
        module.items.forEach((item, itemIndex) => {
          const itemCard = document.createElement("div");
          itemCard.className = "cert-module-item";
          const itemTitle = document.createElement("div");
          itemTitle.className = "cert-module-item__heading";
          const itemName = document.createElement("h6");
          itemName.textContent = `Certificado ${itemIndex + 1}`;
          const itemControls = document.createElement("div");
          itemControls.className = "cert-module-controls";
          const itemUp = document.createElement("button");
          itemUp.type = "button";
          itemUp.className = "btn btn--ghost";
          itemUp.textContent = "Subir";
          itemUp.disabled = itemIndex === 0;
          itemUp.setAttribute("aria-label", `Mover certificado ${itemIndex + 1} para cima`);
          itemUp.addEventListener("click", () => moveDraft(module.items, itemIndex, -1));
          const itemDown = document.createElement("button");
          itemDown.type = "button";
          itemDown.className = "btn btn--ghost";
          itemDown.textContent = "Descer";
          itemDown.disabled = itemIndex === module.items.length - 1;
          itemDown.setAttribute("aria-label", `Mover certificado ${itemIndex + 1} para baixo`);
          itemDown.addEventListener("click", () => moveDraft(module.items, itemIndex, 1));
          const removeItem = document.createElement("button");
          removeItem.type = "button";
          removeItem.className = "btn btn--ghost";
          removeItem.textContent = "Excluir";
          removeItem.addEventListener("click", () => {
            if (!window.confirm(`Remover o certificado "${item.nome || `Certificado ${itemIndex + 1}`}"? A exclusão será aplicada ao salvar o certificado.`)) return;
            const [removed] = module.items.splice(itemIndex, 1);
            if (removed.id) deletedModuleItemIds.add(removed.id);
            renderModuleEditor();
          });
          itemControls.append(itemUp, itemDown, removeItem);
          itemTitle.append(itemName, itemControls);
          itemCard.appendChild(itemTitle);

          const certNameLabel = document.createElement("label");
          certNameLabel.textContent = "Nome do certificado";
          const certNameInput = document.createElement("input");
          certNameInput.type = "text";
          certNameInput.maxLength = 160;
          certNameInput.required = true;
          certNameInput.value = item.nome;
          certNameInput.addEventListener("input", () => { item.nome = certNameInput.value; });
          certNameLabel.appendChild(certNameInput);
          itemCard.appendChild(certNameLabel);

          const imageLabel = document.createElement("label");
          imageLabel.textContent = "Imagem do certificado (obrigatória)";
          let fileInputs = moduleFileInputs.get(item);
          if (!fileInputs) {
            const imageInput = document.createElement("input");
            imageInput.type = "file";
            imageInput.accept = "image/png,image/jpeg,image/webp";
            imageInput.addEventListener("change", () => updateModuleFileState(item, "image"));
            const pdfInput = document.createElement("input");
            pdfInput.type = "file";
            pdfInput.accept = "application/pdf";
            pdfInput.addEventListener("change", () => updateModuleFileState(item, "pdf"));
            fileInputs = { image: imageInput, pdf: pdfInput };
            moduleFileInputs.set(item, fileInputs);
          }
          const imageInput = fileInputs.image;
          imageInput.required = !safeUrl(item.link_imagem);
          imageLabel.appendChild(imageInput);
          itemCard.appendChild(imageLabel);

          const imageState = document.createElement("p");
          imageState.className = "cert-module-file-state";
          imageState.dataset.moduleFileState = "image";
          itemCard.appendChild(imageState);
          updateModuleFileState(item, "image");

          const pdfLabel = document.createElement("label");
          pdfLabel.textContent = "Arquivo PDF (opcional)";
          const pdfInput = fileInputs.pdf;
          pdfLabel.appendChild(pdfInput);
          itemCard.appendChild(pdfLabel);

          const pdfState = document.createElement("p");
          pdfState.className = "cert-module-file-state";
          pdfState.dataset.moduleFileState = "pdf";
          itemCard.appendChild(pdfState);
          updateModuleFileState(item, "pdf");
          itemList.appendChild(itemCard);
        });
        contentInner.appendChild(itemList);
        list.appendChild(card);
      });

      if (!moduleDrafts.length) {
        const empty = document.createElement("p");
        empty.className = "admin-empty";
        empty.textContent = "Este certificado ainda não possui módulos.";
        list.appendChild(empty);
      }
  }

  async function saveModuleDrafts(certificateId) {
      for (let moduleIndex = 0; moduleIndex < moduleDrafts.length; moduleIndex += 1) {
        const module = moduleDrafts[moduleIndex];
        const modulePayload = {
          certificado_id: certificateId,
          nome: module.nome.trim(),
          ordem: moduleIndex
        };
        if (module.id) {
          const { error } = await db.from(MODULE_TABLE).update(modulePayload).eq("id", module.id);
          if (error) throw error;
        } else {
          const { data, error } = await db.from(MODULE_TABLE).insert(modulePayload).select("id").single();
          if (error) throw error;
          module.id = data.id;
        }

        for (let itemIndex = 0; itemIndex < module.items.length; itemIndex += 1) {
          const item = module.items[itemIndex];
          let imageUrl = item.link_imagem;
          let pdfUrl = item.link_pdf;
          const imageFile = getModuleFile(item, "image");
          const pdfFile = getModuleFile(item, "pdf");
          if (imageFile) imageUrl = await uploadFile(imageFile, "modulos/imagens", "image");
          if (pdfFile) pdfUrl = await uploadFile(pdfFile, "modulos/pdfs", "pdf");
          if (!imageUrl) throw new Error(`Selecione uma imagem para "${item.nome.trim()}".`);

          const itemPayload = {
            modulo_id: module.id,
            nome: item.nome.trim(),
            link_imagem: imageUrl,
            link_pdf: pdfUrl || null,
            ordem: itemIndex
          };
          if (item.id) {
            const { error } = await db.from(MODULE_ITEM_TABLE).update(itemPayload).eq("id", item.id);
            if (error) throw error;
          } else {
            const { data, error } = await db.from(MODULE_ITEM_TABLE).insert(itemPayload).select("id").single();
            if (error) throw error;
            item.id = data.id;
          }
          item.link_imagem = imageUrl;
          item.link_pdf = pdfUrl || null;
          item.imageFile = null;
          item.pdfFile = null;
        }
      }

      for (const id of deletedModuleItemIds) {
        const { error } = await db.from(MODULE_ITEM_TABLE).delete().eq("id", id);
        if (error) throw error;
      }
      deletedModuleItemIds.clear();

      if (deletedModuleIds.size) {
        const { error } = await db.from(MODULE_TABLE).delete().in("id", [...deletedModuleIds])
          .eq("certificado_id", certificateId);
        if (error) throw error;
        deletedModuleIds.clear();
      }
  }

  function resetForm() {
    if (!certForm) return;
    editingId = null;
    editingCertificate = null;
    certForm.reset();
    document.getElementById("cert-image").required = true;
    moduleDrafts = [];
    deletedModuleIds.clear();
    deletedModuleItemIds.clear();
    document.getElementById("cert-id").value = "";
    document.getElementById("form-title").textContent = "Adicionar certificado";
    renderModuleEditor();
    updateHoursPreview();
    setMessage("cert-message", "");
  }

  function updateHoursPreview() {
    const input = document.getElementById("cert-hours");
    const preview = document.getElementById("cert-hours-preview");
    if (input && preview) preview.textContent = formatCargaHoraria(input.value);
  }

  function validateModuleDrafts() {
    moduleDrafts.forEach((module, moduleIndex) => {
      if (!module.nome.trim()) {
        throw new Error(`Informe o nome do módulo ${moduleIndex + 1}.`);
      }
      if (!module.items.length) {
        throw new Error(`Adicione pelo menos um certificado ao módulo "${module.nome.trim()}".`);
      }
      module.items.forEach((item, itemIndex) => {
        if (!item.nome.trim()) {
          throw new Error(`Informe o nome do certificado ${itemIndex + 1} do módulo "${module.nome.trim()}".`);
        }
        const imageFile = getModuleFile(item, "image");
        const pdfFile = getModuleFile(item, "pdf");
        if (imageFile) validateFile(imageFile, "image");
        if (pdfFile) validateFile(pdfFile, "pdf");
        if (!imageFile && !safeUrl(item.link_imagem)) {
          throw new Error(`Selecione uma imagem para "${item.nome.trim()}".`);
        }
      });
    });
  }

  async function initializeAdmin() {
    if (adminInitialized || !certForm || !window.adminSession || !db) return;
    adminInitialized = true;
    createModuleEditor();
    renderModuleEditor();
    initializeCertificateOrderControls();
    initializeCategoryOrderControls();
    document.getElementById("cert-hours").addEventListener("input", updateHoursPreview);
    updateHoursPreview();
    document.getElementById("cert-category").addEventListener("blur", event => {
      event.target.value = canonicalCategoryName(event.target.value);
    });

    certForm.addEventListener("invalid", event => {
      const card = event.target.closest(".cert-module-card");
      if (!card || !card.classList.contains("is-collapsed")) return;
      const cards = [...moduleEditor.querySelectorAll(".cert-module-card")];
      const module = moduleDrafts[cards.indexOf(card)];
      const toggle = card.querySelector(".cert-module-card__toggle");
      const content = card.querySelector(".cert-module-card__content");
      if (module && toggle && content) setModuleCollapsed(module, card, toggle, content, false);
    }, true);

    certForm.addEventListener("submit", async event => {
      event.preventDefault();
      if (!window.adminSession) return;
      const submit = certForm.querySelector('[type="submit"]');
      submit.disabled = true;
      setMessage("cert-message", "Salvando certificado...");

      try {
        validateModuleDrafts();
        const imageFile = document.getElementById("cert-image").files[0] || null;
        const pdfFile = document.getElementById("cert-pdf").files[0];
        const existing = editingCertificate || {};
        const category = canonicalCategoryName(document.getElementById("cert-category").value);
        if (!imageFile && !safeUrl(existing.link_imagem)) {
          throw new Error("Selecione uma imagem para o certificado.");
        }
        if (imageFile) validateFile(imageFile, "image");
        if (pdfFile) validateFile(pdfFile, "pdf");
        const imageUrl = imageFile ? await uploadFile(imageFile, "imagens", "image") : existing.link_imagem || null;
        const pdfUrl = pdfFile ? await uploadFile(pdfFile, "pdfs", "pdf") : existing.link_pdf || null;
        const payload = {
          titulo: document.getElementById("cert-title").value.trim(),
          instituicao: document.getElementById("cert-institution").value.trim(),
          categoria: category || null,
          carga_horaria: document.getElementById("cert-hours").value.trim() || null,
          descricao: document.getElementById("cert-description").value.trim() || null,
          link_imagem: imageUrl,
          link_pdf: pdfUrl,
          data_conclusao: existing.data_conclusao || null
        };
        if (orderingColumnsAvailable === true) {
          const categoryChanged = !editingId ||
            getCategoryKey(existing.categoria) !== getCategoryKey(category);
          if (categoryChanged) payload[ORDER_COLUMN] = nextCategoryOrder(category, editingId);
          if (!editingId) payload[ORDER_MODE_COLUMN] = currentOrderMode;
        }
        let certificateId = editingId;
        if (editingId) {
          const { error } = await db.from(TABLE_NAME).update(payload).eq("id", editingId);
          if (error) throw error;
        } else {
          const { data, error } = await db.from(TABLE_NAME).insert(payload).select("id").single();
          if (error) throw error;
          certificateId = data.id;
          editingId = certificateId;
          document.getElementById("cert-id").value = certificateId;
          certificates.push({ ...payload, id: certificateId });
        }
        await saveModuleDrafts(certificateId);
        resetForm();
        setMessage("cert-message", "Certificado salvo com sucesso.");
        await refreshAdminList();
        if (grid) await loadPublicCertificates();
      } catch (error) {
        console.error("Erro ao salvar certificado:", error);
        setMessage("cert-message", error.message || "Não foi possível salvar o certificado.", true);
      } finally {
        submit.disabled = false;
      }
    });

    document.getElementById("cert-cancel").addEventListener("click", resetForm);
    adminList.addEventListener("click", async event => {
      const button = event.target.closest("button");
      if (!button || !window.adminSession) return;
      const editId = button.dataset.certEdit;
      const deleteId = button.dataset.certDelete;

      if (editId) {
        const { data, error } = await db.from(TABLE_NAME).select("*").eq("id", editId).single();
        if (error) {
          console.error("Erro ao abrir certificado:", error);
          setMessage("cert-message", "Não foi possível carregar o certificado.", true);
          return;
        }
        let modules;
        try {
          modules = await fetchAdminModules(data.id);
        } catch (moduleError) {
          console.error("Erro ao carregar módulos do certificado:", moduleError);
          setMessage("cert-message", "Não foi possível carregar os módulos. A edição foi cancelada para preservar os dados.", true);
          return;
        }
        editingCertificate = data;
        editingId = data.id;
        moduleDrafts = modules;
        deletedModuleIds.clear();
        deletedModuleItemIds.clear();
        document.getElementById("form-title").textContent = "Editar certificado";
        document.getElementById("cert-id").value = data.id;
        document.getElementById("cert-title").value = data.titulo || "";
        document.getElementById("cert-institution").value = data.instituicao || "";
        document.getElementById("cert-category").value = data.categoria || "";
        document.getElementById("cert-hours").value = data.carga_horaria || "";
        updateHoursPreview();
        document.getElementById("cert-description").value = data.descricao || "";
        document.getElementById("cert-image").required = !safeUrl(data.link_imagem);
        document.getElementById("cert-image").value = "";
        document.getElementById("cert-pdf").value = "";
        renderModuleEditor();
        certForm.scrollIntoView({ behavior: "smooth", block: "start" });
      } else if (deleteId && window.confirm("Deseja realmente excluir este certificado?")) {
        button.disabled = true;
        const { error } = await db.from(TABLE_NAME).delete().eq("id", deleteId);
        if (error) {
          console.error("Erro ao excluir certificado:", error);
          setMessage("cert-message", "Não foi possível excluir o certificado.", true);
          button.disabled = false;
          return;
        }
        setMessage("cert-message", "Certificado excluído com sucesso.");
        await refreshAdminList();
        if (grid) await loadPublicCertificates();
      }
    });

    await refreshAdminList();
  }

  window.addEventListener("admin:ready", initializeAdmin);
  window.addEventListener("admin:ended", () => {
    if (certForm) resetForm();
  });

  if (searchEl) searchEl.addEventListener("input", renderPublicCertificates);
  if (filterEl) filterEl.addEventListener("change", renderPublicCertificates);
  if (grid && statusEl) loadPublicCertificates();
  if (certForm && window.adminSession) initializeAdmin();
})();
