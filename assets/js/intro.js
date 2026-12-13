// Session-scoped cinematic introduction for the portfolio home page.
(() => {
  const root = document.documentElement;
  const screen = document.getElementById("intro-screen");
  if (!screen) return;
  if (!root.hasAttribute("data-intro-active")) {
    screen.remove();
    return;
  }

  const terminal = screen.querySelector("[data-terminal-lines]");
  const phase = screen.querySelector("[data-intro-phase]");
  const tagline = screen.querySelector("[data-intro-text]");
  if (!terminal || !phase || !tagline) {
    screen.remove();
    root.removeAttribute("data-intro-active");
    return;
  }

  const bootLines = [
    "INITIALIZING SYSTEM...",
    "LOADING ENVIRONMENT...",
    "ESTABLISHING CONNECTION...",
    "ACCESS GRANTED."
  ];
  const phrase = tagline.dataset.introText;
  const motionPreference = window.matchMedia("(prefers-reduced-motion: reduce)");
  const timers = new Set();
  let finished = false;
  let simplified = false;

  function clearTimers() {
    timers.forEach(timer => window.clearTimeout(timer));
    timers.clear();
  }

  function removeMotionListener() {
    if (typeof motionPreference.removeEventListener === "function") {
      motionPreference.removeEventListener("change", handleMotionPreference);
    } else if (typeof motionPreference.removeListener === "function") {
      motionPreference.removeListener(handleMotionPreference);
    }
  }

  function schedule(callback, delay) {
    const timer = window.setTimeout(() => {
      timers.delete(timer);
      if (finished) return;
      try {
        callback();
      } catch (error) {
        console.error("Erro durante a introdução do portfólio:", error);
        finish();
      }
    }, delay);
    timers.add(timer);
  }

  function finish() {
    if (finished) return;
    finished = true;
    clearTimers();
    removeMotionListener();
    screen.classList.add("is-exiting");

    const removalTimer = window.setTimeout(() => {
      timers.delete(removalTimer);
      screen.remove();
      root.removeAttribute("data-intro-active");
    }, motionPreference.matches ? 40 : 840);
    timers.add(removalTimer);
  }

  function renderStaticIntroduction() {
    if (finished || simplified) return;
    simplified = true;
    clearTimers();
    terminal.replaceChildren();
    bootLines.forEach(line => {
      const row = document.createElement("p");
      const prompt = document.createElement("span");
      prompt.className = "intro-screen__prompt";
      prompt.textContent = "> ";
      row.append(prompt, document.createTextNode(line));
      terminal.appendChild(row);
    });

    tagline.textContent = phrase;
    phase.textContent = "IDENTITY VERIFIED";
    screen.classList.add("is-running", "is-interface-ready", "is-revealing", "is-typing");
    tagline.classList.add("is-typed");
    schedule(finish, 360);
  }

  function typePhrase() {
    let index = 0;
    function typeNextCharacter() {
      index += 1;
      tagline.textContent = phrase.slice(0, index);
      if (index < phrase.length) {
        schedule(typeNextCharacter, 22);
        return;
      }

      tagline.classList.add("is-typed");
      schedule(finish, 520);
    }

    typeNextCharacter();
  }

  function revealIdentity() {
    phase.textContent = "IDENTITY VERIFIED";
    screen.classList.add("is-revealing");
    schedule(() => {
      screen.classList.add("is-typing");
      typePhrase();
    }, 650);
  }

  function writeBootLine(lineIndex) {
    if (lineIndex >= bootLines.length) {
      phase.textContent = "INTERFACE MAPPED";
      screen.classList.add("is-interface-ready");
      schedule(revealIdentity, 210);
      return;
    }

    terminal.querySelectorAll(".intro-screen__terminal-cursor").forEach(cursor => cursor.remove());
    const row = document.createElement("p");
    const prompt = document.createElement("span");
    prompt.className = "intro-screen__prompt";
    prompt.textContent = "> ";
    const output = document.createElement("span");
    const cursor = document.createElement("i");
    cursor.className = "intro-screen__terminal-cursor";
    row.append(prompt, output, cursor);
    terminal.appendChild(row);

    let index = 0;
    function typeNextCharacter() {
      index += 1;
      output.textContent = bootLines[lineIndex].slice(0, index);
      if (index < bootLines[lineIndex].length) {
        schedule(typeNextCharacter, 14);
        return;
      }
      schedule(() => writeBootLine(lineIndex + 1), 145);
    }

    typeNextCharacter();
  }

  function handleMotionPreference(event) {
    if (event.matches) renderStaticIntroduction();
  }

  if (typeof motionPreference.addEventListener === "function") {
    motionPreference.addEventListener("change", handleMotionPreference);
  } else if (typeof motionPreference.addListener === "function") {
    motionPreference.addListener(handleMotionPreference);
  }

  if (motionPreference.matches) {
    renderStaticIntroduction();
    return;
  }

  screen.classList.add("is-running");
  schedule(() => writeBootLine(0), 280);
  schedule(finish, 6100);
})();
