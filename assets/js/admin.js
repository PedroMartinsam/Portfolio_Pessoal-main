/* Autenticação e navegação do painel administrativo. */
(() => {
  const SUPABASE_URL = "https://wvmllpqjtmahmddiswhz.supabase.co";
  const SUPABASE_ANON_KEY = "sb_publishable_-2SZLG2R6fqeagjaECLWtg_mKp679bz";
  const client = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

  window.adminSupabase = client;
  window.adminSession = null;

  const login = document.getElementById("admin-login");
  const panel = document.getElementById("admin-panel");
  const loginForm = document.getElementById("admin-login-form");
  const loginMessage = document.getElementById("admin-login-message");
  const panelMessage = document.getElementById("admin-panel-message");
  const logoutButton = document.getElementById("admin-logout");
  const tabButtons = document.querySelectorAll("[data-admin-tab]");
  const tabSections = document.querySelectorAll("[data-admin-section]");
  let modulesPromise = null;

  function setMessage(element, text, isError) {
    if (!element) return;
    element.textContent = text || "";
    element.classList.toggle("is-error", Boolean(isError));
    element.classList.toggle("is-success", Boolean(text) && !isError);
  }

  function showTab(name) {
    tabSections.forEach(section => {
      section.hidden = section.dataset.adminSection !== name;
    });
    tabButtons.forEach(button => {
      const active = button.dataset.adminTab === name;
      button.classList.toggle("active", active);
      button.setAttribute("aria-selected", String(active));
      button.tabIndex = active ? 0 : -1;
    });
  }

  tabButtons.forEach(button => {
    button.addEventListener("click", () => showTab(button.dataset.adminTab));
  });

  function loadModule(path) {
    return new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = path;
      script.onload = resolve;
      script.onerror = () => reject(new Error(`Não foi possível carregar ${path}.`));
      document.body.appendChild(script);
    });
  }

  async function loadAdminModules() {
    if (!modulesPromise) {
      modulesPromise = (async () => {
        await loadModule("assets/js/certificados.js");
        await loadModule("assets/js/projetos.js");
      })();
    }

    try {
      await modulesPromise;
      window.dispatchEvent(new CustomEvent("admin:ready", {
        detail: { user: window.adminSession.user }
      }));
    } catch (error) {
      modulesPromise = null;
      console.error("Erro ao carregar módulos administrativos:", error);
      setMessage(panelMessage, error.message, true);
    }
  }

  async function updateSession(session) {
    const wasAuthenticated = Boolean(window.adminSession);
    window.adminSession = session || null;
    const authenticated = Boolean(session);
    login.hidden = authenticated;
    panel.hidden = !authenticated;

    if (authenticated) {
      document.getElementById("admin-user-email").textContent =
        session.user.email || "Administrador";
      if (!wasAuthenticated) showTab("certificados");
      setMessage(loginMessage, "");
      await loadAdminModules();
    } else {
      setMessage(panelMessage, "");
      window.dispatchEvent(new CustomEvent("admin:ended"));
    }
  }

  loginForm.addEventListener("submit", async event => {
    event.preventDefault();
    const email = document.getElementById("admin-email").value.trim();
    const password = document.getElementById("admin-password").value;
    const submit = loginForm.querySelector('[type="submit"]');

    if (!email || !password) {
      setMessage(loginMessage, "Informe seu e-mail e sua senha.", true);
      return;
    }

    submit.disabled = true;
    submit.textContent = "Entrando...";
    setMessage(loginMessage, "Verificando acesso...");

    try {
      const { data, error } = await client.auth.signInWithPassword({ email, password });
      if (error) throw error;
      loginForm.reset();
      await updateSession(data.session);
    } catch (error) {
      console.error("Erro no login:", error);
      setMessage(loginMessage, "Não foi possível entrar. Confira seu e-mail e senha.", true);
    } finally {
      submit.disabled = false;
      submit.textContent = "Entrar";
    }
  });

  logoutButton.addEventListener("click", async () => {
    logoutButton.disabled = true;
    setMessage(panelMessage, "Encerrando sessão...");
    try {
      const { error } = await client.auth.signOut();
      if (error) throw error;
      await updateSession(null);
    } catch (error) {
      console.error("Erro ao sair:", error);
      setMessage(panelMessage, "Não foi possível encerrar a sessão. Tente novamente.", true);
    } finally {
      logoutButton.disabled = false;
    }
  });

  client.auth.onAuthStateChange((event, session) => {
    if (event === "SIGNED_OUT" || event === "SIGNED_IN" || event === "TOKEN_REFRESHED") {
      setTimeout(() => updateSession(session), 0);
    }
  });

  (async () => {
    loginForm.querySelector('[type="submit"]').disabled = true;
    setMessage(loginMessage, "Verificando sessão...");
    const { data, error } = await client.auth.getSession();
    if (error) {
      console.error("Erro ao verificar sessão:", error);
      setMessage(loginMessage, "Não foi possível verificar sua sessão. Recarregue a página.", true);
      loginForm.querySelector('[type="submit"]').disabled = false;
      return;
    }
    await updateSession(data.session);
    loginForm.querySelector('[type="submit"]').disabled = false;
  })();
})();
