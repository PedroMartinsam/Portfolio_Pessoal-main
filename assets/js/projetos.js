/* Listagem pública e gerenciamento administrativo de projetos. */
(() => {
  const SUPABASE_URL = "https://wvmllpqjtmahmddiswhz.supabase.co";
  const SUPABASE_ANON_KEY = "sb_publishable_-2SZLG2R6fqeagjaECLWtg_mKp679bz";
  const TABLE_NAME = "projetos";
  const STORAGE_BUCKET = "projetos";
  const container = document.getElementById("projects-container");
  const form = document.getElementById("project-form");
  const list = document.getElementById("project-list");
  const galleryPreview = document.getElementById("project-gallery-current");
  const db = window.adminSupabase ||
    (window.supabase ? window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY) : null);
  let projects = [];
  let currentGallery = [];
  let adminInitialized = false;
  let projectDialog;
  let lightbox;
  let lightboxImage;
  let lightboxGallery = [];
  let lightboxIndex = 0;
  let lightboxTrigger;
  let previousFocus;
  let previousBodyOverflow;

  const escapeHtml = (value = "") => String(value).replace(/[&<>"']/g, char => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;"
  }[char]));

  function safeLink(value) {
    if (!value) return "";
    try {
      const url = new URL(String(value).trim());
      return ["http:", "https:"].includes(url.protocol) ? url.href : "";
    } catch (error) {
      return "";
    }
  }

  function normalizePublicGallery(value) {
    let gallery = value;
    if (typeof gallery === "string") {
      try {
        gallery = JSON.parse(gallery);
      } catch (error) {
        return [];
      }
    }
    if (!Array.isArray(gallery)) return [];
    return gallery.map(item => {
      if (typeof item === "string") return safeLink(item);
      if (item && typeof item === "object") {
        return safeLink(item.url || item.image_url || item.src);
      }
      return "";
    }).filter(Boolean);
  }

  const legacyTechnologyNames = [
    "JWT (JSON Web Token)", "Spring Data JPA", "Spring Validation", "Tailwind CSS",
    "Spring Security", "Spring Boot 3.2", "React Router", "Lucide React",
    "JavaScript", "PostgreSQL", "Spring Boot", "Spring Web", "API REST",
    "Cloudinary", "Java 17", "React.js", "HTML5", "CSS3", "Axios",
    "Maven", "GitHub", "Git", "Vite", "React", "Java"
  ].sort((a, b) => b.length - a.length);

  function normalizeTechnologies(value) {
    const entries = Array.isArray(value) ? value : typeof value === "string" ? [value] : [];
    return entries.flatMap(entry => {
      if (typeof entry !== "string" || !entry.trim()) return [];
      const text = entry.trim();
      const separated = text.split(/[,;\n|]/).map(item => item.trim()).filter(Boolean);
      if (separated.length > 1) return separated;
      if (!/(?:Front-End|Back-End|Banco de Dados e Serviços|Ferramentas)\s*:/i.test(text)) {
        return [text];
      }

      const categorized = text.replace(
        /(?:Front-End|Back-End|Banco de Dados e Serviços|Ferramentas)\s*:/gi,
        ""
      ).trim();
      const parsed = [];
      let offset = 0;
      while (offset < categorized.length) {
        while (/\s/.test(categorized[offset] || "")) offset += 1;
        if (offset >= categorized.length) break;
        const remaining = categorized.slice(offset);
        const matched = legacyTechnologyNames.find(name =>
          remaining.toLowerCase().startsWith(name.toLowerCase()) &&
          (remaining.length === name.length || /[\s()[\].,:;]/.test(remaining[name.length]))
        );
        if (matched) {
          parsed.push(matched);
          offset += matched.length;
          continue;
        }
        const nextMatch = legacyTechnologyNames
          .map(name => ({ name, index: categorized.toLowerCase().indexOf(name.toLowerCase(), offset + 1) }))
          .filter(candidate => candidate.index >= 0)
          .sort((a, b) => a.index - b.index)[0];
        if (!nextMatch) {
          parsed.push(categorized.slice(offset).trim());
          break;
        }
        parsed.push(categorized.slice(offset, nextMatch.index).trim());
        offset = nextMatch.index;
      }
      return parsed.filter(Boolean);
    });
  }

  function createProjectDialog() {
    if (!container || projectDialog) return;

    projectDialog = document.createElement("dialog");
    projectDialog.className = "project-modal";
    projectDialog.setAttribute("aria-labelledby", "project-modal-title");

    const panel = document.createElement("div");
    panel.className = "project-modal__panel";
    panel.innerHTML = `
      <header class="project-modal__header">
        <p class="project-modal__eyebrow">Detalhes do projeto</p>
        <button class="project-modal__close" type="button" aria-label="Fechar detalhes">&times;</button>
      </header>
      <div class="project-modal__cover-wrap" hidden>
        <button class="project-modal__cover-button" type="button" aria-label="Ampliar imagem principal">
          <img class="project-modal__cover" alt="">
        </button>
      </div>
      <div class="project-modal__body">
        <h2 id="project-modal-title"></h2>
        <div class="project-modal__details"></div>
        <section class="project-modal__section project-modal__links-section" hidden>
          <h3>Links do projeto</h3>
          <div class="project-modal__actions"></div>
        </section>
      </div>
      <div class="project-modal__gallery"></div>
      <div class="project-lightbox" hidden role="dialog" aria-modal="true" aria-label="Imagem da galeria">
        <button class="project-lightbox__close" type="button" aria-label="Fechar imagem">&times;</button>
        <button class="project-lightbox__nav project-lightbox__prev" type="button" aria-label="Imagem anterior">&#8249;</button>
        <img class="project-lightbox__image" alt="">
        <button class="project-lightbox__nav project-lightbox__next" type="button" aria-label="Próxima imagem">&#8250;</button>
      </div>`;
    projectDialog.appendChild(panel);
    document.body.appendChild(projectDialog);

    lightbox = projectDialog.querySelector(".project-lightbox");
    lightboxImage = projectDialog.querySelector(".project-lightbox__image");

    projectDialog.querySelector(".project-modal__close").addEventListener("click", closeProjectDialog);
    projectDialog.querySelector(".project-modal__cover-button").addEventListener("click", event => {
      openLightbox(0, event.currentTarget);
    });
    projectDialog.addEventListener("click", event => {
      if (event.target === projectDialog) closeProjectDialog();
      const imageButton = event.target.closest("[data-gallery-index]");
      if (imageButton) openLightbox(Number(imageButton.dataset.galleryIndex), imageButton);
    });
    projectDialog.addEventListener("cancel", event => {
      if (!lightbox.hidden) {
        event.preventDefault();
        closeLightbox();
      }
    });
    document.addEventListener("keydown", event => {
      if (!projectDialog.open) return;
      if (!lightbox.hidden && (event.key === "ArrowLeft" || event.key === "ArrowRight")) {
        event.preventDefault();
        moveLightbox(event.key === "ArrowLeft" ? -1 : 1);
        return;
      }
      if (event.key !== "Escape") return;
      event.preventDefault();
      if (!lightbox.hidden) {
        closeLightbox();
      } else {
        closeProjectDialog();
      }
    }, true);
    projectDialog.addEventListener("close", () => {
      document.body.style.overflow = previousBodyOverflow;
      if (previousFocus && typeof previousFocus.focus === "function") previousFocus.focus();
    });

    lightbox.querySelector(".project-lightbox__close").addEventListener("click", closeLightbox);
    lightbox.addEventListener("click", event => {
      if (event.target === lightbox) closeLightbox();
    });
    lightbox.querySelector(".project-lightbox__prev").addEventListener("click", () => moveLightbox(-1));
    lightbox.querySelector(".project-lightbox__next").addEventListener("click", () => moveLightbox(1));
  }

  function addDetailSection(parent, title, content, className) {
    if (!content || !String(content).trim()) return null;
    const section = document.createElement("section");
    section.className = "project-modal__section";
    const heading = document.createElement("h3");
    heading.textContent = title;
    const text = document.createElement("p");
    text.className = className || "";
    text.textContent = String(content).trim();
    section.append(heading, text);
    parent.appendChild(section);
    return section;
  }

  function addFeatureSection(parent, value) {
    if (!value || !String(value).trim()) return;
    const features = String(value).split(/\r?\n/).map(item =>
      item.trim().replace(/^(?:[-*•]|\d+[.)])\s*/, "")
    ).filter(Boolean);
    if (!features.length) return;
    const section = document.createElement("section");
    section.className = "project-modal__section";
    const heading = document.createElement("h3");
    heading.textContent = "Funcionalidades";
    const list = document.createElement("ul");
    list.className = "project-features";
    features.forEach(feature => {
      const item = document.createElement("li");
      item.textContent = feature;
      list.appendChild(item);
    });
    section.append(heading, list);
    parent.appendChild(section);
  }

  function addExternalAction(parent, value, label, github) {
    const href = safeLink(value);
    if (!href) return;
    const link = document.createElement("a");
    link.className = parent.classList.contains("project-links")
      ? "project-action"
      : "btn btn--ghost project-modal__action";
    link.href = href;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    if (github) {
      const icon = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      icon.setAttribute("viewBox", "0 0 24 24");
      icon.setAttribute("aria-hidden", "true");
      icon.setAttribute("fill", "currentColor");
      const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
      path.setAttribute("d", "M12 .5a11.5 11.5 0 0 0-3.64 22.41c.58.1.79-.25.79-.56v-2c-3.2.7-3.88-1.37-3.88-1.37-.53-1.33-1.28-1.69-1.28-1.69-1.05-.71.08-.7.08-.7 1.16.08 1.77 1.19 1.77 1.19 1.03 1.77 2.7 1.26 3.36.96.1-.75.4-1.26.73-1.55-2.55-.29-5.24-1.28-5.24-5.68 0-1.26.45-2.28 1.19-3.09-.12-.29-.52-1.46.11-3.05 0 0 .97-.31 3.17 1.18a11 11 0 0 1 5.77 0c2.2-1.49 3.17-1.18 3.17-1.18.63 1.59.23 2.76.11 3.05.74.81 1.19 1.83 1.19 3.09 0 4.41-2.69 5.38-5.25 5.67.41.36.78 1.06.78 2.14v3.17c0 .31.21.67.8.56A11.5 11.5 0 0 0 12 .5z");
      icon.appendChild(path);
      link.appendChild(icon);
    }
    link.appendChild(document.createTextNode(label));
    parent.appendChild(link);
  }

  function showProjectDetails(project, trigger) {
    createProjectDialog();
    previousFocus = trigger;
    previousBodyOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const title = projectDialog.querySelector("#project-modal-title");
    const details = projectDialog.querySelector(".project-modal__details");
    const actions = projectDialog.querySelector(".project-modal__actions");
    const coverWrap = projectDialog.querySelector(".project-modal__cover-wrap");
    const cover = projectDialog.querySelector(".project-modal__cover");
    const coverButton = projectDialog.querySelector(".project-modal__cover-button");
    const galleryContainer = projectDialog.querySelector(".project-modal__gallery");
    const linksSection = projectDialog.querySelector(".project-modal__links-section");
    const coverUrl = safeLink(project.imagem_capa);
    let lightboxCoverAvailable = Boolean(coverUrl);
    title.textContent = project.titulo || "Projeto";
    details.replaceChildren();
    actions.replaceChildren();
    galleryContainer.replaceChildren();

    coverWrap.hidden = !coverUrl;
    cover.onerror = null;
    if (coverUrl) {
      cover.src = coverUrl;
      cover.alt = `Imagem de capa do projeto ${project.titulo || ""}`;
      coverButton.setAttribute("aria-label", `Ampliar imagem principal de ${project.titulo || "projeto"}`);
      cover.onerror = () => {
        coverWrap.hidden = true;
        lightboxCoverAvailable = false;
        if (lightboxGallery[0] && lightboxGallery[0].url === coverUrl) lightboxGallery.shift();
        projectDialog.querySelectorAll(".project-gallery__item").forEach((item, index) => {
          item.dataset.galleryIndex = String(index);
        });
      };
    } else {
      cover.removeAttribute("src");
    }

    addDetailSection(details, "Descrição", project.descricao || project.resumo);
    addDetailSection(details, "Problema que resolve", project.problema);
    addFeatureSection(details, project.funcionalidades);

    const technologies = normalizeTechnologies(project.tecnologias);
    if (technologies.length) {
      const section = document.createElement("section");
      section.className = "project-modal__section";
      const heading = document.createElement("h3");
      heading.textContent = "Tecnologias";
      const list = document.createElement("ul");
      list.className = "tags project-modal__tags";
      technologies.forEach(item => {
        const tag = document.createElement("li");
        tag.textContent = item;
        list.appendChild(tag);
      });
      section.append(heading, list);
      details.appendChild(section);
    }

    const projectGallery = normalizePublicGallery(project.galeria);
    lightboxGallery = [
      ...(coverUrl ? [{ url: coverUrl, alt: `Imagem principal do projeto ${project.titulo || ""}` }] : []),
      ...projectGallery.map((url, index) => ({
        url,
        alt: `Imagem ${index + 1} do projeto ${project.titulo || ""}`
      }))
    ];
    const gallerySection = document.createElement("section");
    gallerySection.className = "project-modal__section project-modal__gallery-section";
    const galleryHeading = document.createElement("h3");
    galleryHeading.textContent = "Galeria";
    const galleryGrid = document.createElement("div");
    galleryGrid.className = "project-gallery";
    projectGallery.forEach((url, index) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "project-gallery__item";
      button.dataset.galleryIndex = String(index + (coverUrl ? 1 : 0));
      button.setAttribute("aria-label", `Ampliar imagem ${index + 1} da galeria`);
      const image = document.createElement("img");
      image.src = url;
      image.alt = `Imagem ${index + 1} do projeto ${project.titulo || ""}`;
      image.loading = "lazy";
      image.addEventListener("error", () => {
        const galleryIndex = Number(button.dataset.galleryIndex);
        if (lightboxGallery[galleryIndex] && lightboxGallery[galleryIndex].url === url) {
          lightboxGallery.splice(galleryIndex, 1);
        }
        button.remove();
        galleryGrid.querySelectorAll("[data-gallery-index]").forEach((item, itemIndex) => {
          item.dataset.galleryIndex = String(itemIndex + (lightboxCoverAvailable ? 1 : 0));
        });
        if (!galleryGrid.children.length) gallerySection.remove();
      }, { once: true });
      button.appendChild(image);
      galleryGrid.appendChild(button);
    });
    if (projectGallery.length) {
      gallerySection.append(galleryHeading, galleryGrid);
      galleryContainer.appendChild(gallerySection);
    }

    addExternalAction(actions, project.link_github, "Ver código", true);
    addExternalAction(actions, project.link_demo, "Ver demonstração", false);
    linksSection.hidden = !actions.children.length;
    projectDialog.showModal();
    projectDialog.querySelector(".project-modal__close").focus();
  }

  function closeProjectDialog() {
    if (projectDialog && projectDialog.open) projectDialog.close();
  }

  function openLightbox(index, trigger) {
    if (!lightboxGallery.length) return;
    lightboxIndex = index;
    lightboxTrigger = trigger;
    updateLightboxImage();
    lightbox.hidden = false;
    lightbox.querySelector(".project-lightbox__close").focus({ preventScroll: true });
  }

  function updateLightboxImage() {
    const image = lightboxGallery[lightboxIndex];
    if (!image) return;
    lightboxImage.src = image.url;
    lightboxImage.alt = image.alt;
    const multiple = lightboxGallery.length > 1;
    lightbox.querySelector(".project-lightbox__prev").hidden = !multiple;
    lightbox.querySelector(".project-lightbox__next").hidden = !multiple;
  }

  function moveLightbox(direction) {
    if (!lightboxGallery.length) return;
    lightboxIndex = (lightboxIndex + direction + lightboxGallery.length) % lightboxGallery.length;
    updateLightboxImage();
  }

  function closeLightbox() {
    if (!lightbox) return;
    lightbox.hidden = true;
    if (lightboxTrigger && lightboxTrigger.isConnected) lightboxTrigger.focus({ preventScroll: true });
    else if (projectDialog && projectDialog.open) {
      projectDialog.querySelector(".project-modal__close").focus({ preventScroll: true });
    }
  }

  function projectForCard(card) {
    return projects.find(project => String(project.id) === card.dataset.projectId);
  }

  function projectCard(project) {
    const card = document.createElement("article");
    card.className = "card project-card";
    card.dataset.projectId = String(project.id);

    const imageUrl = safeLink(project.imagem_capa);
    if (imageUrl) {
      const cover = document.createElement("div");
      cover.className = "project-card__cover";
      const image = document.createElement("img");
      image.className = "project-cover";
      image.src = imageUrl;
      image.alt = `Imagem de capa do projeto ${project.titulo || ""}`;
      image.loading = "lazy";
      image.addEventListener("error", () => image.remove(), { once: true });
      cover.appendChild(image);
      card.appendChild(cover);
    } else {
      const cover = document.createElement("div");
      cover.className = "project-card__cover project-card__cover--empty";
      cover.setAttribute("aria-hidden", "true");
      card.appendChild(cover);
    }

    const top = document.createElement("div");
    top.className = "card__top";
    const tag = document.createElement("span");
    tag.className = project.destaque ? "card__tag project-featured" : "card__tag";
    tag.textContent = project.destaque ? "Projeto em destaque" : "Projeto";
    top.appendChild(tag);

    const title = document.createElement("h3");
    title.textContent = project.titulo || "Projeto";
    const summary = document.createElement("p");
    summary.className = "project-card__summary";
    summary.textContent = project.resumo || "";
    const body = document.createElement("div");
    body.className = "project-card__body";
    body.append(top, title, summary);

    const technologies = normalizeTechnologies(project.tecnologias);
    if (technologies.length) {
      const list = document.createElement("ul");
      list.className = "tags project-card__tags";
      technologies.slice(0, 4).forEach(item => {
        const technology = document.createElement("li");
        technology.textContent = item;
        list.appendChild(technology);
      });
      if (technologies.length > 4) {
        const more = document.createElement("li");
        more.textContent = `+${technologies.length - 4}`;
        more.setAttribute("aria-label", `${technologies.length - 4} tecnologias adicionais`);
        list.appendChild(more);
      }
      body.appendChild(list);
    }

    const actions = document.createElement("div");
    actions.className = "project-links";
    const details = document.createElement("button");
    details.type = "button";
    details.className = "project-action project-action--details";
    details.dataset.projectDetails = "";
    details.textContent = "Ver detalhes";
    actions.appendChild(details);
    addExternalAction(actions, project.link_github, "Ver código", true);
    body.appendChild(actions);
    card.appendChild(body);
    return card;
  }

  async function loadPublicProjects() {
    if (!container) return;
    if (!db) {
      container.textContent = "Não foi possível carregar os projetos.";
      container.classList.add("projects-empty");
      return;
    }
    const { data, error } = await db.from(TABLE_NAME)
      .select("id,titulo,resumo,descricao,problema,funcionalidades,tecnologias,imagem_capa,galeria,link_github,link_demo,destaque,ordem,ativo,created_at,updated_at")
      .eq("ativo", true)
      .order("ordem", { ascending: true })
      .order("created_at", { ascending: false });

    if (error) {
      console.error("Erro ao carregar projetos:", error);
      container.textContent = "Não foi possível carregar os projetos agora.";
      container.classList.add("projects-empty");
      return;
    }
    if (!data || !data.length) {
      container.textContent = "Nenhum projeto ativo no momento.";
      container.classList.add("projects-empty");
      return;
    }
    projects = data;
    container.classList.remove("projects-empty");
    container.replaceChildren(...projects.map(projectCard));
  }

  if (container) {
    container.addEventListener("click", event => {
      if (event.target.closest("a, button")) return;
      const card = event.target.closest(".project-card");
      const project = card && projectForCard(card);
      if (project) showProjectDetails(project, card);
    });
    container.addEventListener("click", event => {
      const button = event.target.closest("[data-project-details]");
      if (!button) return;
      const card = button.closest(".project-card");
      const project = card && projectForCard(card);
      if (project) showProjectDetails(project, button);
    });
  }

  function setMessage(text, isError = false) {
    const element = document.getElementById("project-message");
    if (!element) return;
    element.textContent = text || "";
    element.classList.toggle("is-error", Boolean(isError));
    element.classList.toggle("is-success", Boolean(text) && !isError);
  }

  function normalizeGallery(value) {
    if (!Array.isArray(value)) return [];
    return value.map(item => {
      const url = typeof item === "string"
        ? item
        : item && typeof item === "object"
          ? item.url || item.image_url || item.src
          : "";
      const safeUrl = typeof url === "string" ? url : "";
      if (!safeUrl) return null;
      const filename = safeUrl.split("?")[0].split("/").pop() || "Imagem existente";
      return { kind: "existing", url: safeUrl, name: filename };
    }).filter(Boolean);
  }

  function releaseGalleryPreviews() {
    currentGallery.forEach(item => {
      if (item.kind === "new" && item.previewUrl) URL.revokeObjectURL(item.previewUrl);
    });
  }

  function renderGallery() {
    if (!galleryPreview) return;
    galleryPreview.replaceChildren();
    if (!currentGallery.length) {
      const empty = document.createElement("p");
      empty.className = "admin-empty";
      empty.textContent = "Nenhuma imagem na galeria.";
      galleryPreview.appendChild(empty);
      return;
    }

    currentGallery.forEach((item, index) => {
      const preview = document.createElement("div");
      preview.className = "gallery-item";
      preview.draggable = true;
      preview.dataset.galleryIndex = String(index);

      const image = document.createElement("img");
      image.src = item.kind === "new" ? item.previewUrl : item.url;
      image.alt = `Pré-visualização de ${item.name}`;
      image.loading = "lazy";
      preview.appendChild(image);

      const name = document.createElement("span");
      name.className = "gallery-item__name";
      name.textContent = item.name;
      preview.appendChild(name);

      if (item.kind === "existing") {
        const status = document.createElement("small");
        status.className = "gallery-item__status";
        status.textContent = "Já cadastrada";
        preview.appendChild(status);
      } else if (item.uploadedUrl) {
        const status = document.createElement("small");
        status.className = "gallery-item__status";
        status.textContent = "Enviada";
        preview.appendChild(status);
      } else if (item.error) {
        const status = document.createElement("small");
        status.className = "gallery-item__error";
        status.textContent = item.error;
        preview.appendChild(status);
      }

      const controls = document.createElement("div");
      controls.className = "gallery-item__controls";
      const moveUp = document.createElement("button");
      moveUp.type = "button";
      moveUp.className = "btn btn--ghost";
      moveUp.dataset.galleryMove = "-1";
      moveUp.dataset.galleryIndex = String(index);
      moveUp.textContent = "Subir";
      moveUp.disabled = index === 0;
      const moveDown = document.createElement("button");
      moveDown.type = "button";
      moveDown.className = "btn btn--ghost";
      moveDown.dataset.galleryMove = "1";
      moveDown.dataset.galleryIndex = String(index);
      moveDown.textContent = "Descer";
      moveDown.disabled = index === currentGallery.length - 1;
      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "btn btn--ghost";
      remove.dataset.galleryRemove = String(index);
      remove.textContent = "Remover";
      remove.setAttribute("aria-label", `Remover imagem ${index + 1}: ${item.name}`);
      controls.append(moveUp, moveDown, remove);
      preview.appendChild(controls);
      if (item.error) preview.classList.add("has-error");
      galleryPreview.appendChild(preview);
    });
  }

  async function refreshProjectList() {
    if (!list || !window.adminSession) return;
    const { data, error } = await db.from(TABLE_NAME).select("*")
      .order("ordem", { ascending: true })
      .order("created_at", { ascending: false });
    if (error) {
      console.error("Erro ao carregar lista administrativa de projetos:", error);
      list.textContent = "Não foi possível carregar os projetos.";
      return;
    }
    projects = data || [];
    list.innerHTML = projects.map(project => `
      <div class="admin-row">
        <div>
          <strong>${escapeHtml(project.titulo)}</strong>
          <br><small>Ordem ${Number(project.ordem) || 0} · ${project.ativo ? "Ativo" : "Inativo"} · ${project.destaque ? "Destaque" : "Normal"}</small>
        </div>
        <div class="row-actions">
          <button class="btn btn--ghost" data-project-edit="${escapeHtml(project.id)}" type="button">Editar</button>
          <button class="btn btn--ghost" data-project-delete="${escapeHtml(project.id)}" type="button">Excluir</button>
        </div>
      </div>`).join("") || '<p class="admin-empty">Nenhum projeto cadastrado.</p>';
  }

  function resetForm() {
    if (!form) return;
    form.reset();
    document.getElementById("project-id").value = "";
    document.getElementById("project-form-title").textContent = "Adicionar projeto";
    document.getElementById("project-order").value = "0";
    document.getElementById("project-active").checked = true;
    releaseGalleryPreviews();
    currentGallery = [];
    renderGallery();
    setMessage("");
  }

  function fillForm(project) {
    releaseGalleryPreviews();
    document.getElementById("project-id").value = project.id;
    document.getElementById("project-form-title").textContent = "Editar projeto";
    document.getElementById("project-title").value = project.titulo || "";
    document.getElementById("project-summary").value = project.resumo || "";
    document.getElementById("project-description").value = project.descricao || "";
    document.getElementById("project-problem").value = project.problema || "";
    document.getElementById("project-features").value = project.funcionalidades || "";
    document.getElementById("project-technologies").value =
      normalizeTechnologies(project.tecnologias).join(", ");
    document.getElementById("project-github").value = project.link_github || "";
    document.getElementById("project-demo").value = project.link_demo || "";
    document.getElementById("project-order").value = Number(project.ordem) || 0;
    document.getElementById("project-featured").checked = Boolean(project.destaque);
    document.getElementById("project-active").checked = Boolean(project.ativo);
    document.getElementById("project-cover").value = "";
    currentGallery = normalizeGallery(project.galeria);
    renderGallery();
    form.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function validateImage(file) {
    if (!file) return;
    const extension = file.name.split(".").pop().toLowerCase();
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) &&
      !["jpg", "jpeg", "png", "webp"].includes(extension)) {
      throw new Error("Use imagens nos formatos JPG, JPEG, PNG ou WebP.");
    }
    if (file.size > 20 * 1024 * 1024) {
      throw new Error("Cada imagem deve ter no máximo 20 MB.");
    }
  }

  async function uploadImage(file, folder) {
    validateImage(file);
    const safeName = file.name.toLowerCase().replace(/[^a-z0-9._-]/g, "-");
    const extension = file.name.split(".").pop().toLowerCase();
    const contentType = ["image/jpeg", "image/png", "image/webp"].includes(file.type)
      ? file.type
      : ({ jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp" })[extension];
    const path = `${folder}/${crypto.randomUUID()}-${safeName}`;
    const { error } = await db.storage.from(STORAGE_BUCKET).upload(path, file, {
      upsert: false,
      contentType
    });
    if (error) throw error;
    return db.storage.from(STORAGE_BUCKET).getPublicUrl(path).data.publicUrl;
  }

  async function initializeAdmin() {
    if (adminInitialized || !form || !window.adminSession || !db) return;
    adminInitialized = true;
    renderGallery();

    form.addEventListener("submit", async event => {
      event.preventDefault();
      if (!window.adminSession) return;
      const submit = form.querySelector('[type="submit"]');
      submit.disabled = true;
      setMessage("Salvando projeto...");

      try {
        const id = document.getElementById("project-id").value;
        const existing = projects.find(project => String(project.id) === String(id)) || {};
        const coverFile = document.getElementById("project-cover").files[0];
        currentGallery.filter(item => item.kind === "new").forEach(item => validateImage(item.file));
        const coverUrl = coverFile
          ? await uploadImage(coverFile, "capas")
          : existing.imagem_capa || null;
        const galleryItems = currentGallery.filter(item => item.kind === "new");
        const uploadErrors = [];
        for (let index = 0; index < galleryItems.length; index += 1) {
          const item = galleryItems[index];
          if (item.uploadedUrl) continue;
          setMessage(`Enviando foto ${index + 1} de ${galleryItems.length}: ${item.name}`);
          try {
            item.uploadedUrl = await uploadImage(item.file, "galeria");
            item.error = "";
          } catch (error) {
            item.error = error.message || "Falha no envio.";
            uploadErrors.push(`${item.name}: ${item.error}`);
          }
          renderGallery();
        }
        if (uploadErrors.length) {
          throw new Error(`Não foi possível enviar todas as imagens. ${uploadErrors.join(" | ")}`);
        }
        if (galleryItems.length) setMessage("Uploads concluídos. Salvando projeto...");
        const payload = {
          titulo: document.getElementById("project-title").value.trim(),
          resumo: document.getElementById("project-summary").value.trim(),
          descricao: document.getElementById("project-description").value.trim() || null,
          problema: document.getElementById("project-problem").value.trim() || null,
          funcionalidades: document.getElementById("project-features").value.trim() || null,
          tecnologias: document.getElementById("project-technologies").value
            .split(",").map(value => value.trim()).filter(Boolean),
          imagem_capa: coverUrl,
          galeria: currentGallery.map(item => item.kind === "existing" ? item.url : item.uploadedUrl),
          link_github: document.getElementById("project-github").value.trim() || null,
          link_demo: document.getElementById("project-demo").value.trim() || null,
          ordem: Number.parseInt(document.getElementById("project-order").value, 10) || 0,
          destaque: document.getElementById("project-featured").checked,
          ativo: document.getElementById("project-active").checked
        };
        const result = id
          ? await db.from(TABLE_NAME).update(payload).eq("id", id)
          : await db.from(TABLE_NAME).insert(payload);
        if (result.error) throw result.error;
        resetForm();
        await refreshProjectList();
        if (container) await loadPublicProjects();
        setMessage("Projeto salvo com sucesso. Todas as imagens foram enviadas.");
      } catch (error) {
        console.error("Erro ao salvar projeto:", error);
        setMessage(error.message || "Não foi possível salvar o projeto.", true);
      } finally {
        submit.disabled = false;
      }
    });

    document.getElementById("project-cancel").addEventListener("click", resetForm);
    list.addEventListener("click", async event => {
      const button = event.target.closest("button");
      if (!button || !window.adminSession) return;
      if (button.dataset.projectEdit) {
        const project = projects.find(item => String(item.id) === button.dataset.projectEdit);
        if (project) fillForm(project);
      } else if (button.dataset.projectDelete && window.confirm("Deseja realmente excluir este projeto?")) {
        button.disabled = true;
        const { error } = await db.from(TABLE_NAME).delete().eq("id", button.dataset.projectDelete);
        if (error) {
          console.error("Erro ao excluir projeto:", error);
          setMessage("Não foi possível excluir o projeto.", true);
          button.disabled = false;
          return;
        }
        setMessage("Projeto excluído com sucesso.");
        await refreshProjectList();
        if (container) await loadPublicProjects();
      }
    });

    galleryPreview.addEventListener("click", event => {
      const button = event.target.closest("[data-gallery-remove]");
      if (button) {
        const [removed] = currentGallery.splice(Number(button.dataset.galleryRemove), 1);
        if (removed && removed.kind === "new" && removed.previewUrl) {
          URL.revokeObjectURL(removed.previewUrl);
        }
        renderGallery();
        return;
      }
      const moveButton = event.target.closest("[data-gallery-move]");
      if (!moveButton) return;
      const index = Number(moveButton.dataset.galleryIndex);
      const nextIndex = index + Number(moveButton.dataset.galleryMove);
      if (nextIndex < 0 || nextIndex >= currentGallery.length) return;
      const [moved] = currentGallery.splice(index, 1);
      currentGallery.splice(nextIndex, 0, moved);
      renderGallery();
    });

    const galleryInput = document.getElementById("project-gallery");
    document.getElementById("project-gallery-add").addEventListener("click", () => galleryInput.click());
    galleryInput.addEventListener("change", () => {
      const selectedFiles = Array.from(galleryInput.files || []);
      const errors = [];
      let added = 0;
      selectedFiles.forEach(file => {
        try {
          validateImage(file);
          currentGallery.push({
            kind: "new",
            file,
            name: file.name,
            previewUrl: URL.createObjectURL(file),
            uploadedUrl: null,
            error: ""
          });
          added += 1;
        } catch (error) {
          errors.push(`${file.name}: ${error.message}`);
        }
      });
      galleryInput.value = "";
      renderGallery();
      if (errors.length) {
        setMessage(`${added} imagem(ns) adicionada(s). ${errors.join(" | ")}`, true);
      } else if (added) {
        setMessage(`${added} imagem(ns) adicionada(s) à galeria.`);
      }
    });

    galleryPreview.addEventListener("dragstart", event => {
      const item = event.target.closest(".gallery-item");
      if (!item) return;
      event.dataTransfer.setData("text/plain", item.dataset.galleryIndex);
      event.dataTransfer.effectAllowed = "move";
    });
    galleryPreview.addEventListener("dragover", event => {
      if (event.target.closest(".gallery-item")) event.preventDefault();
    });
    galleryPreview.addEventListener("drop", event => {
      const target = event.target.closest(".gallery-item");
      if (!target) return;
      event.preventDefault();
      const from = Number(event.dataTransfer.getData("text/plain"));
      const to = Number(target.dataset.galleryIndex);
      if (!Number.isInteger(from) || from === to || from < 0 || from >= currentGallery.length) return;
      const [moved] = currentGallery.splice(from, 1);
      currentGallery.splice(to, 0, moved);
      renderGallery();
    });

    await refreshProjectList();
  }

  window.addEventListener("admin:ready", initializeAdmin);
  window.addEventListener("admin:ended", () => {
    if (form) resetForm();
  });

  if (container) loadPublicProjects();
  if (form && window.adminSession) initializeAdmin();
})();
