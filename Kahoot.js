(() => {
  "use strict";

  const API = "https://damp-leaf-16aa.johnwee.workers.dev/api-proxy/";
  const SEARCH_API = "https://damp-leaf-16aa.johnwee.workers.dev/rest/kahoots/?query=";

  const $ = id => document.getElementById(id);
  const input = $("quizInput");
  const enterButton = $("enterButton");
  const status = $("status");
  const results = $("searchResults");
  const list = $("questionList");
  const count = $("questionCount");
  const questionsHeader = $("questionsHeader");
  const styleSelect = $("answerStyle");
  const languageSelect = $("languageSelect");
  const lightbox = $("lightbox");
  const lightboxImage = $("lightboxImage");

  const showAnswers = true;
  let questionsExpanded = true;
  let currentQuestions = [];

  const words = {
    de: {
      confirm: "BESTÄTIGEN",
      answerStyle: "ANTWORT-DESIGN", styleGrid: "Karten", styleList: "Liste",
      styleCompact: "Kompakt", styleNumbered: "Nummern", styleMinimal: "Minimal",
      allQuestions: "ALLE FRAGEN",
      noQuestions: "Für dieses Quiz wurden keine Fragen gefunden.",
      noOptions: "Keine Antwortmöglichkeiten vorhanden.", options: "ANTWORTMÖGLICHKEITEN",
      needInput: "Bitte einen Kahoot-Link oder eine Quiz-ID eingeben.",
      loading: "Quiz wird geladen ...", loaded: "Fragen geladen.",
      noClipboard: "Zwischenablage konnte nicht gelesen werden. Bitte füge den Link manuell ein.",
      clipboardDone: "Inhalt aus der Zwischenablage eingefügt.",
      choose: "Wähle ein Quiz aus den Suchergebnissen.",
      searchFailed: "Quiz-Suche fehlgeschlagen.", notFound: "Kein passendes Quiz gefunden.",
      loadFailed: "Quiz konnte nicht geladen werden.", question: "Frage"
    },
    en: {
      confirm: "CONFIRM",
      answerStyle: "ANSWER STYLE", styleGrid: "Cards", styleList: "List",
      styleCompact: "Compact", styleNumbered: "Numbered", styleMinimal: "Minimal",
      allQuestions: "ALL QUESTIONS",
      noQuestions: "No questions were found for this quiz.",
      noOptions: "No answer options available.", options: "ANSWER OPTIONS",
      needInput: "Please enter a Kahoot link or quiz ID.",
      loading: "Loading quiz ...", loaded: "questions loaded.",
      noClipboard: "Clipboard access failed. Please paste the link manually.",
      clipboardDone: "Clipboard content inserted.",
      choose: "Choose a quiz from the search results.",
      searchFailed: "Quiz search failed.", notFound: "No matching quiz found.",
      loadFailed: "Could not load the quiz.", question: "Question"
    }
  };

  const t = key => words[languageSelect.value][key] || key;

  function setStatus(message, error = false) {
    if (!status) return;
    status.textContent = message;
    status.classList.toggle("error", error);
  }

  function applyLanguage() {
    document.documentElement.lang = languageSelect.value;
    document.querySelectorAll("[data-i18n]").forEach(node => {
      const key = node.dataset.i18n;
      node.textContent = t(key);
    });
    input.placeholder = languageSelect.value === "de"
      ? "Kahoot-Link oder Quiz-ID einfügen..."
      : "Paste Kahoot link or quiz ID...";
    if (currentQuestions.length) renderQuestions(currentQuestions);
  }

  function extractQuizId(value) {
    const trimmed = value.trim();
    const uuid = trimmed.match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i);
    if (uuid) return uuid[0];
    if (/^[0-9a-f]{32}$/i.test(trimmed)) return trimmed;
    try {
      const url = new URL(trimmed.startsWith("http") ? trimmed : `https://${trimmed}`);
      const parts = url.pathname.split("/").filter(Boolean);
      return parts.pop() || "";
    } catch {
      return trimmed;
    }
  }

  function safeImageUrl(value) {
    if (typeof value !== "string") return "";
    const v = value.trim();
    if (/^https?:\/\/\S+$/i.test(v)) return v;
    if (/^data:image\/(?:png|jpeg|jpg|gif|webp);base64,/i.test(v)) return v;
    return "";
  }

  function findImage(value, depth = 0) {
    if (!value || depth > 4) return "";
    const direct = safeImageUrl(value);
    if (direct) return direct;
    if (Array.isArray(value)) {
      for (const item of value) {
        const found = findImage(item, depth + 1);
        if (found) return found;
      }
    } else if (typeof value === "string") {
      try { return findImage(JSON.parse(value), depth + 1); } catch { return ""; }
    } else if (typeof value === "object") {
      for (const key of ["url", "src", "fullUrl", "imageUrl", "image", "originalUrl", "downloadUrl", "contentUrl", "assetUrl", "mediaUrl"]) {
        if (value[key]) {
          const found = findImage(value[key], depth + 1);
          if (found) return found;
        }
      }
    }
    return "";
  }

  function htmlImage(value) {
    if (typeof value !== "string" || !/<img\b/i.test(value)) return "";
    const doc = new DOMParser().parseFromString(value, "text/html");
    const img = doc.querySelector("img");
    return img ? safeImageUrl(img.getAttribute("src") || img.getAttribute("data-src") || "") : "";
  }

  function plainText(value) {
    if (typeof value !== "string") return "";
    const doc = new DOMParser().parseFromString(value, "text/html");
    return (doc.body.textContent || "").trim();
  }

  function questionImage(q) {
    for (const field of [q.image, q.imageUrl, q.media, q.resources, q.attachment, q.assets]) {
      const found = findImage(field);
      if (found) return found;
    }
    return htmlImage(q.question || "");
  }

  function choiceImage(choice) {
    for (const field of [choice.image, choice.imageUrl, choice.media, choice.mediaUrl, choice.picture, choice.attachment, choice.answer]) {
      const found = findImage(field);
      if (found) return found;
    }
    return htmlImage(typeof choice.answer === "string" ? choice.answer : "");
  }

  function choiceText(choice) {
    if (typeof choice.answer === "string") return plainText(choice.answer);
    if (choice.answer && typeof choice.answer === "object") {
      return choice.answer.text || choice.answer.answer || choice.answer.title || choice.answer.value || "";
    }
    return choice.answerText || choice.text || "";
  }

  function addImage(parent, url, className) {
    if (!url) return;
    const img = document.createElement("img");
    img.className = className;
    img.src = url;
    img.alt = "Quiz image";
    img.loading = "lazy";
    img.addEventListener("click", event => {
      event.stopPropagation();
      lightboxImage.src = url;
      lightbox.hidden = false;
    });
    img.addEventListener("error", () => img.remove());
    parent.appendChild(img);
  }

  function renderQuestions(data) {
    currentQuestions = Array.isArray(data) ? data : [];
    list.replaceChildren();
    const usable = currentQuestions.filter(q => q && (q.question || (Array.isArray(q.choices) && q.choices.length)));
    if (!usable.length) {
      const empty = document.createElement("div");
      empty.className = "empty";
      empty.textContent = t("noQuestions");
      list.appendChild(empty);
      count.textContent = "0";
      return;
    }

    usable.forEach((question, index) => {
      const card = document.createElement("article");
      card.className = "question-card";
      const title = document.createElement("button");
      title.type = "button";
      title.className = "question-title";
      const number = document.createElement("span");
      number.className = "number";
      number.textContent = String(index + 1).padStart(2, "0");
      const label = document.createElement("span");
      label.className = "question-label";
      label.textContent = plainText(question.question || `${t("question")} ${index + 1}`) || `${t("question")} ${index + 1}`;
      const arrow = document.createElement("span");
      arrow.className = "arrow";
      arrow.textContent = "⌄";
      title.append(number, label, arrow);

      const content = document.createElement("div");
      content.className = "question-content";
      const qText = document.createElement("p");
      qText.className = "question-text";
      qText.textContent = plainText(question.question || "");
      content.appendChild(qText);
      addImage(content, questionImage(question), "question-image");

      const choices = Array.isArray(question.choices) ? question.choices : [];
      if (choices.length) {
        const heading = document.createElement("div");
        heading.className = "answer-heading";
        heading.textContent = t("options");
        const grid = document.createElement("div");
        grid.className = `answer-grid style-${styleSelect.value}`;
        choices.forEach((choice, choiceIndex) => {
          const tile = document.createElement("div");
          const correct = choice.correct === true;
          tile.className = "choice" + (showAnswers && correct ? " correct" : "");
          tile.dataset.correct = String(correct);
          const marker = document.createElement("span");
          marker.className = "choice-marker";
          marker.textContent = ["A", "B", "C", "D"][choiceIndex] || String(choiceIndex + 1);
          const text = document.createElement("span");
          text.className = "choice-text";
          text.textContent = choiceText(choice) || "—";
          const check = document.createElement("span");
          check.className = "choice-check";
          check.textContent = "✓";
          tile.append(marker, text, check);
          addImage(tile, choiceImage(choice), "choice-image");
          grid.appendChild(tile);
        });
        content.append(heading, grid);
      } else {
        const empty = document.createElement("div");
        empty.className = "empty";
        empty.textContent = t("noOptions");
        content.appendChild(empty);
      }

      title.addEventListener("click", () => card.classList.toggle("open"));
      card.append(title, content);
      list.appendChild(card);
    });
    count.textContent = String(usable.length);
  }

  function updateAnswerStyle() {
    list.querySelectorAll(".answer-grid").forEach(grid => {
      grid.className = `answer-grid style-${styleSelect.value}`;
    });
  }


  async function loadQuiz(id) {
    const response = await fetch(API + encodeURIComponent(id));
    if (!response.ok) throw new Error(t("loadFailed"));
    const data = await response.json();
    if (!data || !Array.isArray(data.questions) || !data.questions.length) {
      throw new Error(t("noQuestions"));
    }
    return data;
  }

  async function searchQuiz(term) {
    const response = await fetch(SEARCH_API + encodeURIComponent(term));
    if (!response.ok) throw new Error(t("searchFailed"));
    const data = await response.json();
    const entities = Array.isArray(data.entities) ? data.entities : [];
    results.replaceChildren();
    const entries = entities.map(entity => {
      const card = entity.card || {};
      return {
        title: card.title || card.name || "Quiz",
        cover: safeImageUrl(card.cover || card.image || ""),
        id: card.uuid || card.id || ""
      };
    }).filter(item => item.id);
    if (!entries.length) throw new Error(t("notFound"));

    entries.forEach(entry => {
      const item = document.createElement("button");
      item.type = "button";
      item.className = "search-item";
      if (entry.cover) {
        const img = document.createElement("img");
        img.src = entry.cover;
        img.alt = "";
        img.onerror = () => img.remove();
        item.appendChild(img);
      }
      const name = document.createElement("span");
      name.textContent = entry.title;
      item.appendChild(name);
      item.addEventListener("click", () => {
        input.value = entry.id;
        results.hidden = true;
        runLookup(entry.id);
      });
      results.appendChild(item);
    });
    results.hidden = false;
    setStatus(t("choose"));
  }

  async function runLookup(forcedId = "") {
    const id = forcedId || extractQuizId(input.value);
    results.hidden = true;
    if (!id) {
      setStatus(t("needInput"), true);
      return;
    }
    enterButton.disabled = true;
    enterButton.textContent = "LOADING...";
    setStatus(t("loading"));
    try {
      const data = await loadQuiz(id);
      renderQuestions(data.questions);
      setStatus(`${data.questions.length} ${t("loaded")}`);
    } catch (directError) {
      try {
        await searchQuiz(id);
      } catch (searchError) {
        console.error("MIL CHEATS:", directError, searchError);
        setStatus(searchError.message || directError.message || t("loadFailed"), true);
      }
    } finally {
      enterButton.disabled = false;
      enterButton.innerHTML = `${t("confirm")} <span>↗</span>`;
    }
  }


  enterButton.addEventListener("click", () => runLookup());
  input.addEventListener("keydown", event => {
    if (event.key === "Enter") runLookup();
  });
  input.addEventListener("paste", () => {
    setTimeout(() => input.value = input.value.trim(), 0);
  });
  input.addEventListener("input", () => {
    if (!input.value.trim()) results.hidden = true;
  });
  styleSelect.addEventListener("change", updateAnswerStyle);
  languageSelect.addEventListener("change", applyLanguage);
  questionsHeader.addEventListener("click", () => {
    questionsExpanded = !questionsExpanded;
    list.hidden = !questionsExpanded;
    questionsHeader.setAttribute("aria-expanded", String(questionsExpanded));
    questionsHeader.classList.toggle("collapsed", !questionsExpanded);
  });
  $("closeLightbox").addEventListener("click", () => {
    lightbox.hidden = true;
    lightboxImage.removeAttribute("src");
  });
  lightbox.addEventListener("click", event => {
    if (event.target === lightbox) {
      lightbox.hidden = true;
      lightboxImage.removeAttribute("src");
    }
  });

  // Dense, faster winter snowfall: 105 flakes, about three times the previous speed.
  const snow = document.querySelector(".snowfall");
  if (snow) {
    const flakes = ["❄", "❅", "❆", "✦", "·"];
    for (let i = 0; i < 105; i++) {
      const flake = document.createElement("span");
      flake.textContent = flakes[i % flakes.length];
      flake.style.left = `${(i * 37.7) % 100}%`;
      flake.style.fontSize = `${7 + ((i * 13) % 13)}px`;
      flake.style.opacity = `${0.2 + ((i * 7) % 60) / 100}`;
      flake.style.animationDuration = `${8 + ((i * 11) % 41) / 10}s`;
      flake.style.animationDelay = `${-((i * 17) % 120) / 10}s`;
      flake.style.setProperty("--drift", `${-28 + ((i * 19) % 57)}px`);
      snow.appendChild(flake);
    }
  }

  // Brief wave, tiny shake and glow whenever an interactive element is pressed.
  document.addEventListener("click", event => {
    const target = event.target.closest("button, a, select, input, .choice, .question-card");
    if (!target) return;
    target.classList.remove("tap-feedback");
    void target.offsetWidth;
    target.classList.add("tap-feedback");
    target.addEventListener("animationend", () => target.classList.remove("tap-feedback"), { once: true });
    const wave = document.createElement("span");
    wave.className = "click-wave";
    wave.style.left = `${event.clientX}px`;
    wave.style.top = `${event.clientY}px`;
    document.body.appendChild(wave);
    wave.addEventListener("animationend", () => wave.remove(), { once: true });
  }, true);

  // Soft cursor glow; disabled on touch devices.
  if (matchMedia("(pointer:fine)").matches) {
    let moveFrame = 0;
    document.addEventListener("pointermove", event => {
      if (moveFrame) cancelAnimationFrame(moveFrame);
      moveFrame = requestAnimationFrame(() => {
        document.documentElement.style.setProperty("--mouse-x", `${event.clientX}px`);
        document.documentElement.style.setProperty("--mouse-y", `${event.clientY}px`);
        moveFrame = 0;
      });
    }, { passive: true });
  }

  applyLanguage();
})();