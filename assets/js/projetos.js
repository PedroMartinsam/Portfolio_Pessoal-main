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

  function createProjectDialog() {
    if (!container || projectDialog) return;

    projectDialog = document.createElement("dialog");
    projectDialog.className = "project-modal";
    projectDialog.setAttribute("aria-labelledby", "project-modal-title");

    const panel = document.createElement("div");
    panel.className = "project-modal__panel";
    panel.innerHTML = `
      <button class="project-modal__close" type="button" aria-label="Fechar detalhes">&times;</button>
      <div class="project-modal__content">
        <div class="project-modal__cover-wrap" hidden><img class="project-modal__cover" alt=""></div>
        <div class="project-modal__body">
          <p class="project-modal__eyebrow">Detalhes do projeto</p>
          <h2 id="project-modal-title"></h2>
          <div class="project-modal__details"></div>
          <div class="project-modal__actions"></div>
        </div>
      </div>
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
    const coverUrl = safeLink(project.imagem_capa);
    title.textContent = project.titulo || "Projeto";
    details.replaceChildren();
    actions.replaceChildren();

    coverWrap.hidden = !coverUrl;
    if (coverUrl) {
      cover.src = coverUrl;
      cover.alt = `Imagem de capa do projeto ${project.titulo || ""}`;
      cover.onerror = () => { coverWrap.hidden = true; };
    } else {
      cover.removeAttribute("src");
    }

    addDetailSection(details, "Descrição", project.descricao || project.resumo);
    addDetailSection(details, "Problema que resolve", project.problema);
    addDetailSection(details, "Funcionalidades", project.funcionalidades, "project-modal__preserve-lines");

    const technologies = Array.isArray(project.tecnologias)
      ? project.tecnologias.filter(item => typeof item === "string" && item.trim())
      : [];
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
    lightboxGallery = projectGallery;
    const gallerySection = document.createElement("section");
    gallerySection.className = "project-modal__section";
    const galleryHeading = document.createElement("h3");
    galleryHeading.textContent = "Galeria";
    const galleryGrid = document.createElement("div");
    galleryGrid.className = "project-gallery";
    projectGallery.forEach((url, index) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "project-gallery__item";
      button.dataset.galleryIndex = String(index);
      button.setAttribute("aria-label", `Ampliar imagem ${index + 1} da galeria`);
      const image = document.createElement("img");
      image.src = url;
      image.alt = `Imagem ${index + 1} do projeto ${project.titulo || ""}`;
      image.loading = "lazy";
      image.addEventListener("error", () => {
        if (lightboxGallery === projectGallery) {
          projectGallery.splice(Number(button.dataset.galleryIndex), 1);
        }
        button.remove();
        if (lightboxGallery === projectGallery) {
          galleryGrid.querySelectorAll("[data-gallery-index]").forEach((item, itemIndex) => {
            item.dataset.galleryIndex = String(itemIndex);
          });
          if (!galleryGrid.children.length) gallerySection.remove();
        }
      }, { once: true });
      button.appendChild(image);
      galleryGrid.appendChild(button);
    });
    if (lightboxGallery.length) {
      gallerySection.append(galleryHeading, galleryGrid);
      details.appendChild(gallerySection);
    }

    addExternalAction(actions, project.link_github, "Ver código", true);
    addExternalAction(actions, project.link_demo, "Ver demonstração", false);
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
    lightbox.querySelector(".project-lightbox__close").focus();
  }

  function updateLightboxImage() {
    const url = lightboxGallery[lightboxIndex];
    if (!url) return;
    lightboxImage.src = url;
    lightboxImage.alt = `Imagem ${lightboxIndex + 1} da galeria`;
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
    if (lightboxTrigger && lightboxTrigger.isConnected) lightboxTrigger.focus();
    else if (projectDialog && projectDialog.open) projectDialog.querySelector(".project-modal__close").focus();
  }

  function projectForCard(card) {
    return projects.find(project => String(project.id) === card.dataset.projectId);
  }

  function projectCard(project) {
    const card = document.createElement("article");
    card.className = "card project-card";
    card.dataset.projectId = String(project.id);
    card.tabIndex = 0;
    card.setAttribute("role", "button");
    card.setAttribute("aria-label", `Ver detalhes do projeto ${project.titulo || ""}`);

    const imageUrl = safeLink(project.imagem_capa);
    if (imageUrl) {
      const image = document.createElement("img");
      image.className = "project-cover";
      image.src = imageUrl;
      image.alt = `Imagem de capa do projeto ${project.titulo || ""}`;
      image.loading = "lazy";
      image.addEventListener("error", () => image.remove(), { once: true });
      card.appendChild(image);
    }

    const top = document.createElement("div");
    top.className = "card__top";
    const tag = document.createElement("span");
    tag.className = project.destaque ? "card__tag project-featured" : "card__tag";
    tag.textContent = project.destaque ? "Projeto em destaque" : "Projeto";
    top.appendChild(tag);
    card.appendChild(top);

    const title = document.createElement("h3");
    title.textContent = project.titulo || "Projeto";
    const summary = document.createElement("p");
    summary.textContent = project.resumo || "";
    card.append(title, summary);

    const technologies = Array.isArray(project.tecnologias)
      ? project.tecnologias.filter(item => typeof item === "string" && item.trim())
      : [];
    if (technologies.length) {
      const list = document.createElement("ul");
      list.className = "tags";
      technologies.forEach(item => {
        const technology = document.createElement("li");
        technology.textContent = item;
        list.appendChild(technology);
      });
      card.appendChild(list);
    }

    const actions = document.createElement("div");
    actions.className = "project-links";
    addExternalAction(actions, project.link_github, "Ver código", true);
    addExternalAction(actions, project.link_demo, "Ver demonstração", false);
    if (actions.children.length) card.appendChild(actions);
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
    container.addEventListener("keydown", event => {
      if (event.target.closest("a, button")) return;
      if (event.key !== "Enter" && event.key !== " ") return;
      const card = event.target.closest(".project-card");
      const project = card && projectForCard(card);
      if (!project) return;
      event.preventDefault();
      showProjectDetails(project, card);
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
    if (Array.isArray(value)) return value.filter(item => typeof item === "string");
    return [];
  }

  function renderGallery() {
    if (!galleryPreview) return;
    galleryPreview.innerHTML = currentGallery.map((url, index) => `
      <div class="gallery-item">
        <img src="${escapeHtml(url)}" alt="Imagem ${index + 1} da galeria">
        <button type="button" class="btn btn--ghost" data-gallery-remove="${index}" aria-label="Remover imagem ${index + 1}">Remover</button>
      </div>`).join("") || '<p class="admin-empty">Nenhuma imagem salva na galeria.</p>';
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
    currentGallery = [];
    renderGallery();
    setMessage("");
  }

  function fillForm(project) {
    document.getElementById("project-id").value = project.id;
    document.getElementById("project-form-title").textContent = "Editar projeto";
    document.getElementById("project-title").value = project.titulo || "";
    document.getElementById("project-summary").value = project.resumo || "";
    document.getElementById("project-description").value = project.descricao || "";
    document.getElementById("project-problem").value = project.problema || "";
    document.getElementById("project-features").value = project.funcionalidades || "";
    document.getElementById("project-technologies").value =
      (Array.isArray(project.tecnologias) ? project.tecnologias : []).join(", ");
    document.getElementById("project-github").value = project.link_github || "";
    document.getElementById("project-demo").value = project.link_demo || "";
    document.getElementById("project-order").value = Number(project.ordem) || 0;
    document.getElementById("project-featured").checked = Boolean(project.destaque);
    document.getElementById("project-active").checked = Boolean(project.ativo);
    document.getElementById("project-cover").value = "";
    document.getElementById("project-gallery").value = "";
    currentGallery = normalizeGallery(project.galeria);
    renderGallery();
    form.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function validateImage(file) {
    if (!file) return;
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      throw new Error("Use imagens nos formatos JPG, PNG ou WebP.");
    }
    if (file.size > 20 * 1024 * 1024) {
      throw new Error("Cada imagem deve ter no máximo 20 MB.");
    }
  }

  async function uploadImage(file, folder) {
    validateImage(file);
    const safeName = file.name.toLowerCase().replace(/[^a-z0-9._-]/g, "-");
    const path = `${folder}/${crypto.randomUUID()}-${safeName}`;
    const { error } = await db.storage.from(STORAGE_BUCKET).upload(path, file, {
      upsert: false,
      contentType: file.type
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
        const galleryFiles = [...document.getElementById("project-gallery").files];
        galleryFiles.forEach(validateImage);
        const coverUrl = coverFile
          ? await uploadImage(coverFile, "capas")
          : existing.imagem_capa || null;
        const uploadedGallery = [];
        for (const file of galleryFiles) {
          uploadedGallery.push(await uploadImage(file, "galeria"));
        }
        const payload = {
          titulo: document.getElementById("project-title").value.trim(),
          resumo: document.getElementById("project-summary").value.trim(),
          descricao: document.getElementById("project-description").value.trim() || null,
          problema: document.getElementById("project-problem").value.trim() || null,
          funcionalidades: document.getElementById("project-features").value.trim() || null,
          tecnologias: document.getElementById("project-technologies").value
            .split(",").map(value => value.trim()).filter(Boolean),
          imagem_capa: coverUrl,
          galeria: [...currentGallery, ...uploadedGallery],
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
        setMessage("Projeto salvo com sucesso.");
        await refreshProjectList();
        if (container) await loadPublicProjects();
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
      if (!button) return;
      currentGallery.splice(Number(button.dataset.galleryRemove), 1);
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
