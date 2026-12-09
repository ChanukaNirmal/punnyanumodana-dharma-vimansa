/**
 * පුණ්‍යානුමෝදනා ධර්මවිමංසා — ඉදිරිපස පිටුවේ අන්තර්ක්‍රියාව (client script)
 * ලොග් වීමක් නැත; කිසිදු පෞද්ගලික දත්තයක් ගබඩා නොකෙරේ.
 */
(function () {
  "use strict";

  const MAX_LEN = 1200;
  const LOADING_MESSAGES = [
    "ධර්මය සිතමින්...",
    "ත්‍රිපිටකය පිරික්සමින්...",
    "පිළිතුර සකසමින්...",
    "මොහොතක් කරුණාකර ඉන්න...",
  ];

  /** GitHub Pages ස්ථිතික අනුවාදයේද (build:pages) පමණක් true */
  const DEMO = document.querySelector('meta[name="pds-mode"]')?.content === "demo";

  const $ = (sel, root = document) => root.querySelector(sel);
  const form = $("#ask-form");
  const questionInput = $("#question");
  const charCount = $("#char-count");
  const submitBtn = $("#ask-submit");
  const clearBtn = $("#ask-clear");
  const area = $("#answer-area");
  const questionText = $("#answer-question-text");
  const loadingBox = $("#answer-loading");
  const loadingText = $("#loading-text");
  const card = $("#answer-card");
  const errorBox = $("#answer-error");
  const errorText = $("#answer-error-text");

  let lastQuestion = "";
  let busy = false;
  let loadingTimer = null;

  /* ── අක්ෂර ගණන ── */
  function updateCount() {
    const n = questionInput.value.length;
    charCount.textContent = n + " / " + MAX_LEN;
    charCount.classList.toggle("warn", n > MAX_LEN * 0.9);
    clearBtn.hidden = n === 0;
  }
  questionInput.addEventListener("input", updateCount);
  updateCount();

  clearBtn.addEventListener("click", () => {
    questionInput.value = "";
    updateCount();
    questionInput.focus();
  });

  /* ── උදාහරණ ප්‍රශ්න → පෙට්ටියට ── */
  function fillQuestion(text) {
    if (busy) return;
    questionInput.value = text;
    updateCount();
    questionInput.focus();
    const top = questionInput.getBoundingClientRect().top + window.scrollY - 120;
    window.scrollTo({ top, behavior: "smooth" });
    questionInput.classList.add("filled");
    setTimeout(() => questionInput.classList.remove("filled"), 700);
  }
  document.querySelectorAll(".sample").forEach((btn) => {
    btn.addEventListener("click", () => fillQuestion(btn.dataset.q || btn.textContent));
  });
  document.querySelectorAll(".guide").forEach((btn) => {
    btn.addEventListener("click", () => fillQuestion(btn.dataset.q || ""));
  });

  /* ── කීබෝඩ්: Ctrl/Cmd + Enter ── */
  questionInput.addEventListener("keydown", (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
      e.preventDefault();
      form.requestSubmit();
    }
  });

  /* ── තත්ත්ව දර්ශන ── */
  function setBusy(on) {
    busy = on;
    submitBtn.disabled = on;
    submitBtn.querySelector(".btn-label").textContent = on ? "පිළිතුර සකසමින්..." : "පිළිතුර ඉල්ලන්න";
    questionInput.readOnly = on;
  }
  function showOnly(box) {
    [loadingBox, card, errorBox].forEach((el) => {
      if (!el) return;
      const show = el === box;
      el.hidden = !show;
      if (show) {
        el.style.animation = "none";
        void el.offsetWidth;
        el.style.animation = "";
      }
    });
  }
  function startLoading() {
    area.hidden = false;
    showOnly(loadingBox);
    let i = 0;
    loadingText.textContent = LOADING_MESSAGES[0];
    clearInterval(loadingTimer);
    loadingTimer = setInterval(() => {
      i = (i + 1) % LOADING_MESSAGES.length;
      loadingText.textContent = LOADING_MESSAGES[i];
    }, 3200);
  }
  function stopLoading() {
    clearInterval(loadingTimer);
    loadingTimer = null;
  }
  function scrollToAnswer() {
    const top = area.getBoundingClientRect().top + window.scrollY - 90;
    window.scrollTo({ top, behavior: "smooth" });
  }

  /* ── පිළිතුර සැකසීම (XSS ආරක්ෂිත: හැමවිටම textContent) ── */
  function renderAnswer(data) {
    const answer = data.answer || {};
    const inScope = answer.inScope !== false;
    card.classList.toggle("out-of-scope", !inScope);
    $("#answer-kicker").textContent = inScope ? "ධර්ම පිළිතුර" : "ධර්ම පරාසයෙන් බැහැර";
    $("#answer-title").textContent = answer.title || "ධර්ම පිළිතුර";
    $("#answer-body").replaceChildren(...renderRichText(answer.answer || ""));

    const points = Array.isArray(answer.keyPoints) ? answer.keyPoints : [];
    const sources = Array.isArray(answer.sources) ? answer.sources : [];
    const practice = Array.isArray(answer.practice) ? answer.practice : [];

    const pointsList = $("#key-points");
    pointsList.replaceChildren(...points.map((p) => li(p)));
    $("#key-points-block").hidden = points.length === 0;

    const sourcesList = $("#sources");
    sourcesList.replaceChildren(
      ...sources.map((s) => {
        const item = li();
        const name = document.createElement("span");
        name.className = "src-name";
        name.textContent = s.name || "ධර්ම මූලාශ්‍රය";
        item.appendChild(name);
        if (s.ref) {
          const ref = document.createElement("span");
          ref.className = "src-ref";
          ref.textContent = s.ref;
          item.appendChild(ref);
        }
        if (s.note) {
          const note = document.createElement("span");
          note.className = "src-note";
          note.textContent = s.note;
          item.appendChild(note);
        }
        return item;
      })
    );
    $("#sources-block").hidden = sources.length === 0;

    $("#practice").replaceChildren(...practice.map((p) => li(p)));
    $("#practice-block").hidden = practice.length === 0;

    showOnly(card);
  }

  function li(text) {
    const el = document.createElement("li");
    if (text !== undefined) el.textContent = text;
    return el;
  }

  /** AI පෙළේ **තද**, - ලැයිස්තු සහ ඡේද පමණක් ආරක්ෂිතව පෙන්වීම */
  function renderRichText(text) {
    const nodes = [];
    const paragraphs = String(text).replace(/\r\n/g, "\n").split(/\n\s*\n/);
    paragraphs.forEach((para) => {
      const lines = para.split("\n").filter((l) => l.trim() !== "");
      if (!lines.length) return;
      const allBullets = lines.every((l) => /^\s*([-•*]|\d+[.)])\s+/.test(l));
      if (allBullets) {
        const ordered = lines.every((l) => /^\s*\d+[.)]\s+/.test(l));
        const list = document.createElement(ordered ? "ol" : "ul");
        lines.forEach((l) => list.appendChild(li(inlineNodes(l.replace(/^\s*([-•*]|\d+[.)])\s+/, "")))));
        nodes.push(list);
        return;
      }
      const heading = lines[0].match(/^#{2,4}\s+(.*)$/);
      if (heading && lines.length === 1) {
        const h4 = document.createElement("h4");
        h4.appendChild(inlineNodes(heading[1]));
        nodes.push(h4);
        return;
      }
      const p = document.createElement("p");
      lines.forEach((line, idx) => {
        if (idx) p.appendChild(document.createTextNode(" "));
        p.appendChild(inlineNodes(line));
      });
      nodes.push(p);
    });
    return nodes;
  }

  function inlineNodes(text) {
    const frag = document.createDocumentFragment();
    const parts = String(text).split(/(\*\*[^*]+\*\*|\*[^*\n]+\*)/g);
    parts.forEach((part) => {
      if (!part) return;
      if (/^\*\*[^*]+\*\*$/.test(part)) {
        const strong = document.createElement("strong");
        strong.textContent = part.slice(2, -2);
        frag.appendChild(strong);
      } else if (/^\*[^*\n]+\*$/.test(part)) {
        const em = document.createElement("em");
        em.textContent = part.slice(1, -1);
        frag.appendChild(em);
      } else {
        frag.appendChild(document.createTextNode(part));
      }
    });
    return frag;
  }

  /* ── නිදර්ශන අනුවාදය (GitHub Pages): AI සේවාවක් නොමැත ── */
  function showDemoNotice() {
    questionText.textContent = questionInput.value.trim();
    area.hidden = false;
    card.classList.add("out-of-scope");
    $("#answer-kicker").textContent = "නිදර්ශන අනුවාදය";
    $("#answer-title").textContent = "සජීවී AI පිළිතුරු සේවාව මෙහි සක්‍රීය නොවේ";
    $("#answer-body").replaceChildren(
      ...renderRichText(
        "මෙය GitHub Pages හි සත්කාරක ස්ථිතික (static) අනුවාදයයි. මෙහි සර්වරයක් (server) නොමැති බැවින් AI පිළිතුරු නිපදවිය නොහැක.\n\n" +
          "සජීවී පිළිතුරු සඳහා AI සේවාව සමඟ සත්කාරක වූ අනුවාදය (Vercel) භාවිත කරන්න — සබැඳිය README හි ඇත."
      )
    );
    $("#key-points-block").hidden = true;
    $("#sources-block").hidden = true;
    $("#practice-block").hidden = true;
    showOnly(card);
    scrollToAnswer();
  }

  /* ── API ඉල්ලීම ── */
  async function ask(question) {
    lastQuestion = question;
    questionText.textContent = question;
    setBusy(true);
    startLoading();
    scrollToAnswer();
    try {
      const res = await fetch("/api/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "පිළිතුරු ලබා ගැනීමට නොහැකි විය.");
      stopLoading();
      renderAnswer(data);
    } catch (err) {
      stopLoading();
      errorText.textContent = err && err.message ? err.message : "දෝෂයක් ඇති විය. නැවත උත්සාහ කරන්න.";
      showOnly(errorBox);
    } finally {
      setBusy(false);
    }
  }

  form.addEventListener("submit", (e) => {
    e.preventDefault();
    if (busy) return;
    const q = questionInput.value.trim();
    if (q.length < 3) {
      questionInput.focus();
      questionInput.style.borderColor = "rgba(224, 122, 95, 0.6)";
      setTimeout(() => (questionInput.style.borderColor = ""), 1400);
      return;
    }
    if (DEMO) {
      area.hidden = false;
      card.classList.remove("out-of-scope");
      showDemoNotice();
      return;
    }
    ask(q);
  });

  $("#retry").addEventListener("click", () => {
    if (lastQuestion && !busy) ask(lastQuestion);
  });
  $("#answer-new").addEventListener("click", newQuestion);
  $("#ask-again").addEventListener("click", newQuestion);
  $("#copy-answer").addEventListener("click", async function () {
    const label = this;
    const text = card.innerText;
    try {
      await navigator.clipboard.writeText(text);
      const original = label.textContent;
      label.textContent = "පිටපත් විය ✓";
      setTimeout(() => (label.textContent = original), 1600);
    } catch {
      label.textContent = "පිටපත් කළ නොහැක";
    }
  });

  function newQuestion() {
    if (busy) return;
    area.hidden = true;
    questionInput.value = "";
    updateCount();
    questionInput.focus();
    const top = form.getBoundingClientRect().top + window.scrollY - 120;
    window.scrollTo({ top, behavior: "smooth" });
  }
})();
