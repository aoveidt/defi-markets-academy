(() => {
  "use strict";

  const EXPECTED_TRACK_ID = "defi-markets";
  const EXPECTED_FORMAT = "academy-lesson@1";
  const LESSON_URL = "./data/defi-markets/lessons/funding-rate-arb.lesson.json";
  const STORAGE_KEY = "defi-markets:progress:v1";

  const TIER_ORDER = ["beginner", "intermediate", "advanced"];
  const TIER_LABELS = {
    beginner: "Beginner",
    intermediate: "Intermediate",
    advanced: "Advanced"
  };

  const CONCEPT_TITLES = {
    "funding-rate-arb": "Funding-Rate Arbitrage"
  };

  const KIND_LABELS = {
    mcq: "Multiple Choice",
    true_false: "True / False",
    ordering: "Sequence Order",
    slider_estimate: "Slider Estimate"
  };

  const LEARN_KIND_LABELS = {
    analogy: "Analogy",
    formula: "Formula",
    terms: "Key Terms"
  };

  const PYODIDE_PRIMARY_SCRIPT = "https://cdn.jsdelivr.net/npm/pyodide@314.0.8/pyodide.min.js";
  const PYODIDE_PRIMARY_INDEX = "https://cdn.jsdelivr.net/npm/pyodide@314.0.8/";
  const PYODIDE_FALLBACK_SCRIPT = "https://cdn.jsdelivr.net/pyodide/v0.27.2/full/pyodide.js";
  const PYODIDE_FALLBACK_INDEX = "https://cdn.jsdelivr.net/pyodide/v0.27.2/full/";

  // Application runtime state (strictly scoped to defi-markets closure)
  let lessonData = null;
  let progressState = null;
  let toastTimer = null;
  let isReviewingLesson = false;
  let reviewLearnIndex = 0;

  // Transient UI state for the currently displayed active-recall card
  let cardSession = {
    drillId: null,
    isSubmitted: false,
    mcqSelectedIndex: null,
    tfSelectedValue: null,
    orderingItems: [],
    sliderValue: 0,
    sliderMin: 0,
    sliderMax: 10,
    sliderStep: 1,
    sliderUnit: "",
    sliderInputEl: null,
    sliderValueEl: null,
    sliderDecBtn: null,
    sliderIncBtn: null,
    choiceButtons: [],
    orderItemEls: [],
    orderMoveBtns: []
  };

  // Lazy Pyodide runtime cache (loaded ONLY on #run-python-btn tap)
  let pyodideInstance = null;
  let pyodideLoadPromise = null;
  let lastRenderedLabTier = null;

  const dom = {};

  function cacheDom() {
    dom.trackLabel = document.getElementById("track-label");
    dom.lessonTitle = document.getElementById("lesson-title");
    dom.resetProgressBtn = document.getElementById("reset-progress-btn");
    dom.tierProgressBar = document.getElementById("tier-progress-bar");
    dom.tierProgressFill = document.getElementById("tier-progress-fill");
    dom.cardCounter = document.getElementById("card-counter");
    dom.accuracyPill = document.getElementById("accuracy-pill");

    dom.tabs = {
      beginner: document.getElementById("tab-beginner"),
      intermediate: document.getElementById("tab-intermediate"),
      advanced: document.getElementById("tab-advanced")
    };
    dom.tabStatuses = {
      beginner: document.getElementById("tab-status-beginner"),
      intermediate: document.getElementById("tab-status-intermediate"),
      advanced: document.getElementById("tab-status-advanced")
    };

    dom.lockToast = document.getElementById("lock-toast");
    dom.statusBanner = document.getElementById("status-banner");

    dom.mentalModelCard = document.getElementById("mental-model-card");
    dom.mentalModelText = document.getElementById("mental-model-text");
    dom.diagramBox = document.getElementById("diagram-box");
    dom.diagramSpecText = document.getElementById("diagram-spec-text");

    dom.learnDeckCard = document.getElementById("learn-deck-card");
    dom.learnStepBadge = document.getElementById("learn-step-badge");
    dom.learnKindPill = document.getElementById("learn-kind-pill");
    dom.learnCardTitle = document.getElementById("learn-card-title");
    dom.learnCardBody = document.getElementById("learn-card-body");
    dom.learnFormulaBox = document.getElementById("learn-formula-box");
    dom.learnFormulaText = document.getElementById("learn-formula-text");
    dom.learnExampleText = document.getElementById("learn-example-text");
    dom.learnTermsList = document.getElementById("learn-terms-list");
    dom.learnPrevBtn = document.getElementById("learn-prev-btn");
    dom.learnNextBtn = document.getElementById("learn-next-btn");
    dom.startDrillsBtn = document.getElementById("start-drills-btn");

    dom.drillCard = document.getElementById("drill-card");
    dom.drillKindBadge = document.getElementById("drill-kind-badge");
    dom.drillModeBadge = document.getElementById("drill-mode-badge");
    dom.reviewLessonBtn = document.getElementById("review-lesson-btn");
    dom.drillKeywords = document.getElementById("drill-keywords");
    dom.drillPrompt = document.getElementById("drill-prompt");
    dom.drillInputArea = document.getElementById("drill-input-area");
    dom.hintBtn = document.getElementById("hint-btn");
    dom.hintBox = document.getElementById("hint-box");
    dom.hintText = document.getElementById("hint-text");
    dom.feedbackBox = document.getElementById("feedback-box");
    dom.feedbackTitle = document.getElementById("feedback-title");
    dom.feedbackDetail = document.getElementById("feedback-detail");
    dom.submitDrillBtn = document.getElementById("submit-drill-btn");
    dom.nextDrillBtn = document.getElementById("next-drill-btn");

    dom.tierSummaryCard = document.getElementById("tier-summary-card");
    dom.summaryTitle = document.getElementById("summary-title");
    dom.summarySubtitle = document.getElementById("summary-subtitle");
    dom.summaryFirstTry = document.getElementById("summary-first-try");
    dom.summaryThresholdLabel = document.getElementById("summary-threshold-label");
    dom.summaryRetakeStat = document.getElementById("summary-retake-stat");
    dom.summaryRetakeNote = document.getElementById("summary-retake-note");
    dom.retakeMissedBtn = document.getElementById("retake-missed-btn");
    dom.unlockNextBtn = document.getElementById("unlock-next-btn");
    dom.restartTierBtn = document.getElementById("restart-tier-btn");

    dom.pythonLabCard = document.getElementById("python-lab-card");
    dom.pyodideStatus = document.getElementById("pyodide-status");
    dom.labIntroText = document.getElementById("lab-intro-text");
    dom.pythonCodeInput = document.getElementById("python-code-input");
    dom.runPythonBtn = document.getElementById("run-python-btn");
    dom.resetPythonBtn = document.getElementById("reset-python-btn");
    dom.pythonOutputBox = document.getElementById("python-output-box");
    dom.expectedOutputLabel = document.getElementById("expected-output-label");
    dom.pythonStdout = document.getElementById("python-stdout");
    dom.pythonFeedbackBox = document.getElementById("python-feedback-box");
    dom.pythonFeedbackTitle = document.getElementById("python-feedback-title");
    dom.pythonFeedbackDetail = document.getElementById("python-feedback-detail");
  }

  function setClassFlag(el, className, enabled) {
    if (!el || !el.classList) return;
    if (enabled) {
      el.classList.add(className);
    } else {
      el.classList.remove(className);
    }
  }

  function clearChildren(el) {
    if (!el) return;
    if (typeof el.replaceChildren === "function") {
      el.replaceChildren();
      return;
    }
    while (el.firstChild) {
      el.removeChild(el.firstChild);
    }
  }

  function formatConceptTitle(conceptId) {
    if (CONCEPT_TITLES[conceptId]) {
      return CONCEPT_TITLES[conceptId];
    }
    return String(conceptId || "")
      .split("-")
      .filter(Boolean)
      .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
      .join(" ");
  }

  function safeStorageGet() {
    try {
      if (typeof window !== "undefined" && window.localStorage) {
        return window.localStorage.getItem(STORAGE_KEY);
      }
    } catch (_err) {
      // Safari Private Browsing or disabled storage: continue gracefully in memory
    }
    return null;
  }

  function safeStorageSet(serialized) {
    try {
      if (typeof window !== "undefined" && window.localStorage) {
        window.localStorage.setItem(STORAGE_KEY, serialized);
      }
    } catch (_err) {
      // Safari Private Browsing quota errors ignored safely
    }
  }

  function safeStorageRemove() {
    try {
      if (typeof window !== "undefined" && window.localStorage) {
        window.localStorage.removeItem(STORAGE_KEY);
      }
    } catch (_err) {
      // Ignore storage errors safely
    }
  }

  function getTierDrillIds(tierKey) {
    const tier = lessonData && lessonData.tiers ? lessonData.tiers[tierKey] : null;
    if (!tier || !Array.isArray(tier.drills)) return [];
    return tier.drills.map((d) => d.id);
  }

  function getTierLearnCards(tierKey) {
    const tier = lessonData && lessonData.tiers ? lessonData.tiers[tierKey] : null;
    if (!tier || !Array.isArray(tier.learn_cards)) return [];
    return tier.learn_cards;
  }

  function createFreshTierState(tierKey) {
    const hasLearn = getTierLearnCards(tierKey).length > 0;
    return {
      firstTryResults: {},
      firstTryAccuracy: null,
      passed: false,
      missedIds: [],
      retakeResults: {},
      mode: "full",
      queueIds: getTierDrillIds(tierKey),
      currentIndex: 0,
      learnCompleted: false,
      learnIndex: 0,
      view: hasLearn ? "learn" : "drill",
      pythonDraft: null
    };
  }

  function createDefaultProgressState() {
    const tiers = {};
    for (let i = 0; i < TIER_ORDER.length; i += 1) {
      const tierKey = TIER_ORDER[i];
      tiers[tierKey] = createFreshTierState(tierKey);
    }
    return {
      version: 1,
      trackId: EXPECTED_TRACK_ID,
      conceptId: lessonData ? lessonData.concept_id : "funding-rate-arb",
      activeTier: "beginner",
      tiers
    };
  }

  function sanitizeLoadedProgress(raw) {
    const base = createDefaultProgressState();
    if (!raw || typeof raw !== "object" || raw.trackId !== EXPECTED_TRACK_ID) {
      return base;
    }
    if (lessonData && raw.conceptId && raw.conceptId !== lessonData.concept_id) {
      return base;
    }

    const threshold = lessonData ? lessonData.pass_threshold : 0.8;

    for (let i = 0; i < TIER_ORDER.length; i += 1) {
      const tierKey = TIER_ORDER[i];
      const validIds = getTierDrillIds(tierKey);
      const validIdSet = new Set(validIds);
      const savedTier = raw.tiers && typeof raw.tiers[tierKey] === "object" ? raw.tiers[tierKey] : null;
      if (!savedTier) continue;

      const target = base.tiers[tierKey];

      if (savedTier.firstTryResults && typeof savedTier.firstTryResults === "object") {
        const cleanedFirstTry = {};
        for (let j = 0; j < validIds.length; j += 1) {
          const id = validIds[j];
          if (typeof savedTier.firstTryResults[id] === "boolean") {
            cleanedFirstTry[id] = savedTier.firstTryResults[id];
          }
        }
        target.firstTryResults = cleanedFirstTry;
      }

      if (
        typeof savedTier.firstTryAccuracy === "number" &&
        Number.isFinite(savedTier.firstTryAccuracy) &&
        savedTier.firstTryAccuracy >= 0 &&
        savedTier.firstTryAccuracy <= 1
      ) {
        target.firstTryAccuracy = savedTier.firstTryAccuracy;
      } else if (validIds.length > 0 && Object.keys(target.firstTryResults).length === validIds.length) {
        const hits = validIds.filter((id) => target.firstTryResults[id] === true).length;
        target.firstTryAccuracy = hits / validIds.length;
      }

      // A tier can only be marked passed if previously passed via a full attempt meeting pass_threshold
      const meetsCurrentAttempt =
        typeof target.firstTryAccuracy === "number" && target.firstTryAccuracy >= threshold;
      target.passed = Boolean(savedTier.passed === true || meetsCurrentAttempt);

      if (Array.isArray(savedTier.missedIds)) {
        target.missedIds = savedTier.missedIds.filter((id) => validIdSet.has(id));
      } else if (Object.keys(target.firstTryResults).length === validIds.length) {
        target.missedIds = validIds.filter((id) => target.firstTryResults[id] === false);
      }

      if (savedTier.retakeResults && typeof savedTier.retakeResults === "object") {
        const cleanedRetakes = {};
        Object.keys(savedTier.retakeResults).forEach((id) => {
          if (validIdSet.has(id) && typeof savedTier.retakeResults[id] === "boolean") {
            cleanedRetakes[id] = savedTier.retakeResults[id];
          }
        });
        target.retakeResults = cleanedRetakes;
      }

      target.mode = savedTier.mode === "retake" ? "retake" : "full";

      if (target.mode === "retake" && Array.isArray(savedTier.queueIds)) {
        const filteredQueue = savedTier.queueIds.filter((id) => validIdSet.has(id));
        if (filteredQueue.length > 0) {
          target.queueIds = filteredQueue;
        } else {
          target.mode = "full";
          target.queueIds = validIds.slice();
        }
      } else {
        target.mode = "full";
        target.queueIds = validIds.slice();
      }

      const learnCards = getTierLearnCards(tierKey);
      const hasAnsweredAny = Object.keys(target.firstTryResults).length > 0;
      target.learnCompleted = Boolean(
        savedTier.learnCompleted === true ||
          hasAnsweredAny ||
          savedTier.view === "summary" ||
          target.passed
      );

      if (typeof savedTier.learnIndex === "number" && Number.isInteger(savedTier.learnIndex)) {
        target.learnIndex = Math.max(0, Math.min(savedTier.learnIndex, Math.max(0, learnCards.length - 1)));
      }

      if (savedTier.view === "summary") {
        target.view = "summary";
      } else if (savedTier.view === "learn" && learnCards.length > 0) {
        target.view = "learn";
      } else if (savedTier.view === "drill" && target.learnCompleted) {
        target.view = "drill";
      } else if (learnCards.length > 0 && !target.learnCompleted) {
        target.view = "learn";
      } else {
        target.view = "drill";
      }

      if (typeof savedTier.currentIndex === "number" && Number.isInteger(savedTier.currentIndex)) {
        target.currentIndex = Math.max(0, Math.min(savedTier.currentIndex, Math.max(0, target.queueIds.length - 1)));
      }

      // If reloading mid-run in full mode, align cursor with first unanswered drill (or summary if complete)
      if (target.mode === "full" && target.view === "drill" && validIds.length > 0) {
        const answeredCount = Object.keys(target.firstTryResults).length;
        if (answeredCount >= validIds.length) {
          target.view = "summary";
          target.currentIndex = Math.max(0, validIds.length - 1);
        } else {
          const nextUnansweredIdx = target.queueIds.findIndex(
            (id) => !Object.prototype.hasOwnProperty.call(target.firstTryResults, id)
          );
          if (nextUnansweredIdx >= 0) {
            target.currentIndex = nextUnansweredIdx;
          }
        }
      }

      if (typeof savedTier.pythonDraft === "string") {
        target.pythonDraft = savedTier.pythonDraft;
      }
    }

    // Enforce strict sequential tier lock chain: Beginner -> Intermediate -> Advanced
    if (!base.tiers.beginner.passed) {
      base.tiers.intermediate.passed = false;
      base.tiers.advanced.passed = false;
    } else if (!base.tiers.intermediate.passed) {
      base.tiers.advanced.passed = false;
    }

    if (TIER_ORDER.includes(raw.activeTier) && isTierUnlockedInState(base, raw.activeTier)) {
      base.activeTier = raw.activeTier;
    } else {
      base.activeTier = "beginner";
    }

    return base;
  }

  function loadProgressState() {
    const rawStr = safeStorageGet();
    if (!rawStr) {
      return createDefaultProgressState();
    }
    try {
      const parsed = JSON.parse(rawStr);
      return sanitizeLoadedProgress(parsed);
    } catch (_err) {
      return createDefaultProgressState();
    }
  }

  function saveProgressState() {
    if (!progressState) return;
    safeStorageSet(JSON.stringify(progressState));
  }

  function isTierUnlockedInState(stateObj, tierKey) {
    if (!stateObj || !stateObj.tiers) return tierKey === "beginner";
    if (tierKey === "beginner") return true;
    if (tierKey === "intermediate") return Boolean(stateObj.tiers.beginner.passed);
    if (tierKey === "advanced") {
      return Boolean(stateObj.tiers.beginner.passed && stateObj.tiers.intermediate.passed);
    }
    return false;
  }

  function isTierUnlocked(tierKey) {
    return isTierUnlockedInState(progressState, tierKey);
  }

  function getNextTierKey(tierKey) {
    const idx = TIER_ORDER.indexOf(tierKey);
    if (idx >= 0 && idx < TIER_ORDER.length - 1) {
      return TIER_ORDER[idx + 1];
    }
    return null;
  }

  function getPrerequisiteTierKey(tierKey) {
    if (tierKey === "intermediate") return "beginner";
    if (tierKey === "advanced") {
      return progressState && progressState.tiers.beginner.passed ? "intermediate" : "beginner";
    }
    return "beginner";
  }

  function showToast(message) {
    if (!dom.lockToast) return;
    if (toastTimer) {
      clearTimeout(toastTimer);
      toastTimer = null;
    }
    dom.lockToast.textContent = message;
    dom.lockToast.hidden = false;
    toastTimer = setTimeout(() => {
      if (dom.lockToast) {
        dom.lockToast.hidden = true;
      }
      toastTimer = null;
    }, 4500);
    if (toastTimer && typeof toastTimer.unref === "function") {
      toastTimer.unref();
    }
  }

  function hideToast() {
    if (toastTimer) {
      clearTimeout(toastTimer);
      toastTimer = null;
    }
    if (dom.lockToast) {
      dom.lockToast.hidden = true;
    }
  }

  function findDrillById(tierKey, drillId) {
    const tier = lessonData.tiers[tierKey];
    if (!tier || !Array.isArray(tier.drills)) return null;
    for (let i = 0; i < tier.drills.length; i += 1) {
      if (tier.drills[i].id === drillId) {
        return tier.drills[i];
      }
    }
    return null;
  }

  function renderHeaderAndTabs() {
    if (!lessonData || !progressState) return;

    const thresholdPct = Math.round(lessonData.pass_threshold * 100);
    if (dom.trackLabel) {
      dom.trackLabel.textContent = `${lessonData.track_id} · ${lessonData.course_id}`;
    }
    if (dom.lessonTitle) {
      dom.lessonTitle.textContent = formatConceptTitle(lessonData.concept_id);
    }
    if (dom.summaryThresholdLabel) {
      dom.summaryThresholdLabel.textContent = `Unlock target: ${thresholdPct}%`;
    }

    // Update Tier Tabs
    for (let i = 0; i < TIER_ORDER.length; i += 1) {
      const tierKey = TIER_ORDER[i];
      const tabEl = dom.tabs[tierKey];
      const statusEl = dom.tabStatuses[tierKey];
      const tierState = progressState.tiers[tierKey];
      const unlocked = isTierUnlocked(tierKey);
      const isActive = progressState.activeTier === tierKey;
      const isPassed = Boolean(tierState.passed);

      if (tabEl) {
        setClassFlag(tabEl, "is-active", isActive);
        setClassFlag(tabEl, "is-locked", !unlocked);
        setClassFlag(tabEl, "is-passed", isPassed);
        if (!unlocked) {
          tabEl.setAttribute("aria-disabled", "true");
        } else {
          tabEl.removeAttribute("aria-disabled");
        }
        if (isActive) {
          tabEl.setAttribute("aria-current", "step");
        } else {
          tabEl.removeAttribute("aria-current");
        }
      }

      if (statusEl) {
        if (!unlocked) {
          statusEl.textContent = "Locked";
        } else if (isPassed) {
          statusEl.textContent = "Passed";
        } else if (isActive) {
          statusEl.textContent = "Active";
        } else {
          statusEl.textContent = "Unlocked";
        }
      }
    }

    updateProgressHeader();
  }

  function updateProgressHeader() {
    if (!lessonData || !progressState) return;
    const tierKey = progressState.activeTier;
    const tierState = progressState.tiers[tierKey];
    const total = tierState.queueIds.length;
    const learnCards = getTierLearnCards(tierKey);

    let pct = 0;
    if (isReviewingLesson && learnCards.length > 0) {
      const completedCount = cardSession.isSubmitted
        ? Math.min(total, tierState.currentIndex + 1)
        : Math.min(total, tierState.currentIndex);
      pct = total > 0 ? Math.round((completedCount / total) * 100) : 0;
      if (dom.cardCounter) {
        const displayLearn = Math.min(learnCards.length, reviewLearnIndex + 1);
        dom.cardCounter.textContent = `Review · Learn ${displayLearn} of ${learnCards.length}`;
      }
    } else if (tierState.view === "learn" && learnCards.length > 0) {
      pct = 0;
      if (dom.cardCounter) {
        const displayLearn = Math.min(learnCards.length, tierState.learnIndex + 1);
        dom.cardCounter.textContent = `Learn ${displayLearn} of ${learnCards.length}`;
      }
    } else if (tierState.view === "summary") {
      pct = 100;
      if (dom.cardCounter) {
        dom.cardCounter.textContent =
          tierState.mode === "retake"
            ? `Retake complete (${total} of ${total})`
            : `Tier complete (${total} of ${total})`;
      }
    } else {
      const completedCount = cardSession.isSubmitted
        ? Math.min(total, tierState.currentIndex + 1)
        : Math.min(total, tierState.currentIndex);
      pct = total > 0 ? Math.round((completedCount / total) * 100) : 0;
      if (dom.cardCounter) {
        const displayIdx = Math.min(total, tierState.currentIndex + 1);
        dom.cardCounter.textContent =
          tierState.mode === "retake"
            ? `Retake ${displayIdx} of ${total}`
            : `Card ${displayIdx} of ${total}`;
      }
    }

    if (dom.tierProgressBar) {
      dom.tierProgressBar.setAttribute("aria-valuenow", String(pct));
    }
    if (dom.tierProgressFill) {
      dom.tierProgressFill.style.width = `${pct}%`;
    }

    if (dom.accuracyPill) {
      if (typeof tierState.firstTryAccuracy === "number") {
        dom.accuracyPill.textContent = `First-try: ${Math.round(tierState.firstTryAccuracy * 100)}%`;
      } else {
        const recordedIds = Object.keys(tierState.firstTryResults);
        if (recordedIds.length > 0) {
          const hits = recordedIds.filter((id) => tierState.firstTryResults[id] === true).length;
          dom.accuracyPill.textContent = `First-try: ${hits}/${recordedIds.length}`;
        } else {
          dom.accuracyPill.textContent = "First-try: —";
        }
      }
    }
  }

  function renderMentalModel() {
    const tierKey = progressState.activeTier;
    const tierData = lessonData.tiers[tierKey];
    if (!dom.mentalModelCard || !tierData) return;

    dom.mentalModelCard.hidden = false;
    if (dom.mentalModelText) {
      dom.mentalModelText.textContent = tierData.mental_model || "";
    }

    if (dom.diagramBox && dom.diagramSpecText) {
      if (typeof tierData.diagram_spec === "string" && tierData.diagram_spec.trim().length > 0) {
        dom.diagramSpecText.textContent = tierData.diagram_spec;
        dom.diagramBox.hidden = false;
      } else {
        dom.diagramSpecText.textContent = "";
        dom.diagramBox.hidden = true;
      }
    }
  }

  function renderLearnDeckCard() {
    if (!lessonData || !progressState) return;
    const tierKey = progressState.activeTier;
    const tierState = progressState.tiers[tierKey];
    const cards = getTierLearnCards(tierKey);

    if (cards.length === 0 || !dom.learnDeckCard) {
      isReviewingLesson = false;
      tierState.learnCompleted = true;
      tierState.view = "drill";
      renderActiveDrillCard();
      return;
    }

    const rawIndex = isReviewingLesson ? reviewLearnIndex : tierState.learnIndex;
    const idx = Math.max(0, Math.min(rawIndex, cards.length - 1));
    if (isReviewingLesson) {
      reviewLearnIndex = idx;
    } else {
      tierState.learnIndex = idx;
    }

    const card = cards[idx];

    if (dom.drillCard) dom.drillCard.hidden = true;
    if (dom.tierSummaryCard) dom.tierSummaryCard.hidden = true;
    dom.learnDeckCard.hidden = false;

    if (dom.learnStepBadge) {
      dom.learnStepBadge.textContent = `Learn · Card ${idx + 1} of ${cards.length}`;
    }
    if (dom.learnKindPill) {
      dom.learnKindPill.textContent = LEARN_KIND_LABELS[card.kind] || String(card.kind || "Learn");
    }
    if (dom.learnCardTitle) {
      dom.learnCardTitle.textContent = card.title || "";
    }
    if (dom.learnCardBody) {
      dom.learnCardBody.textContent = card.body || "";
    }

    if (dom.learnFormulaBox) {
      const hasFormula = typeof card.formula === "string" && card.formula.trim().length > 0;
      const hasExample = typeof card.example === "string" && card.example.trim().length > 0;
      dom.learnFormulaBox.hidden = !(hasFormula || hasExample);
      if (dom.learnFormulaText) {
        dom.learnFormulaText.textContent = hasFormula ? card.formula : "";
        dom.learnFormulaText.hidden = !hasFormula;
      }
      if (dom.learnExampleText) {
        dom.learnExampleText.textContent = hasExample ? card.example : "";
        dom.learnExampleText.hidden = !hasExample;
      }
    }

    if (dom.learnTermsList) {
      clearChildren(dom.learnTermsList);
      const terms = Array.isArray(card.terms) ? card.terms : [];
      if (terms.length === 0) {
        dom.learnTermsList.hidden = true;
      } else {
        dom.learnTermsList.hidden = false;
        terms.forEach((entry) => {
          const itemWrap = document.createElement("div");
          itemWrap.className = "term-peek-item";

          const btn = document.createElement("button");
          btn.type = "button";
          btn.className = "term-peek-btn";
          btn.setAttribute("aria-expanded", "false");

          const termLabel = document.createElement("span");
          termLabel.className = "term-peek-label";
          termLabel.textContent = String(entry && entry.term ? entry.term : "");

          const peekHint = document.createElement("span");
          peekHint.className = "term-peek-hint";
          peekHint.textContent = "Tap to peek";

          btn.appendChild(termLabel);
          btn.appendChild(peekHint);

          const defEl = document.createElement("p");
          defEl.className = "term-peek-def";
          defEl.hidden = true;
          defEl.textContent = String(entry && entry.def ? entry.def : "");

          btn.addEventListener("click", () => {
            const willOpen = defEl.hidden;
            defEl.hidden = !willOpen;
            btn.setAttribute("aria-expanded", willOpen ? "true" : "false");
            peekHint.textContent = willOpen ? "Hide" : "Tap to peek";
          });

          itemWrap.appendChild(btn);
          itemWrap.appendChild(defEl);
          dom.learnTermsList.appendChild(itemWrap);
        });
      }
    }

    if (dom.learnPrevBtn) {
      const isFirst = idx === 0;
      dom.learnPrevBtn.disabled = isFirst;
      dom.learnPrevBtn.hidden = isFirst;
    }

    if (dom.learnNextBtn) {
      const isLast = idx >= cards.length - 1;
      dom.learnNextBtn.disabled = isLast;
      dom.learnNextBtn.hidden = isLast;
    }

    if (dom.startDrillsBtn) {
      dom.startDrillsBtn.hidden = false;
      dom.startDrillsBtn.textContent = isReviewingLesson ? "Back to Drills" : "Got it — start drills";
    }

    updateProgressHeader();
  }

  function handleLearnPrev() {
    if (!lessonData || !progressState) return;
    if (isReviewingLesson) {
      if (reviewLearnIndex > 0) {
        reviewLearnIndex -= 1;
        renderLearnDeckCard();
      }
      return;
    }
    const tierState = progressState.tiers[progressState.activeTier];
    if (tierState.learnIndex > 0) {
      tierState.learnIndex -= 1;
      saveProgressState();
      renderLearnDeckCard();
    }
  }

  function handleLearnNext() {
    if (!lessonData || !progressState) return;
    const cards = getTierLearnCards(progressState.activeTier);
    if (isReviewingLesson) {
      if (reviewLearnIndex < cards.length - 1) {
        reviewLearnIndex += 1;
        renderLearnDeckCard();
      }
      return;
    }
    const tierState = progressState.tiers[progressState.activeTier];
    if (tierState.learnIndex < cards.length - 1) {
      tierState.learnIndex += 1;
      saveProgressState();
      renderLearnDeckCard();
    }
  }

  function handleStartDrillsFromLearn() {
    if (!lessonData || !progressState) return;
    if (isReviewingLesson) {
      isReviewingLesson = false;
      if (dom.learnDeckCard) dom.learnDeckCard.hidden = true;
      if (dom.tierSummaryCard) dom.tierSummaryCard.hidden = true;
      if (dom.drillCard) dom.drillCard.hidden = false;
      updateProgressHeader();
      return;
    }
    const tierState = progressState.tiers[progressState.activeTier];
    tierState.learnCompleted = true;
    tierState.view = "drill";
    saveProgressState();
    renderHeaderAndTabs();
    renderActiveDrillCard();
  }

  function handleReviewLesson() {
    if (!lessonData || !progressState) return;
    const cards = getTierLearnCards(progressState.activeTier);
    if (cards.length === 0) return;
    isReviewingLesson = true;
    reviewLearnIndex = 0;
    renderLearnDeckCard();
  }

  function resetCardFeedbackAndHint(drill) {
    if (dom.hintText) {
      dom.hintText.textContent = drill && drill.hint ? drill.hint : "";
    }
    if (dom.hintBox) {
      dom.hintBox.hidden = true;
    }
    if (dom.hintBtn) {
      dom.hintBtn.hidden = !(drill && drill.hint);
      dom.hintBtn.setAttribute("aria-expanded", "false");
      dom.hintBtn.textContent = "Show Hint";
    }
    if (dom.feedbackBox) {
      dom.feedbackBox.hidden = true;
      setClassFlag(dom.feedbackBox, "is-pass", false);
      setClassFlag(dom.feedbackBox, "is-fail", false);
      setClassFlag(dom.feedbackBox, "is-info", false);
    }
    if (dom.feedbackTitle) dom.feedbackTitle.textContent = "";
    if (dom.feedbackDetail) dom.feedbackDetail.textContent = "";

    if (dom.submitDrillBtn) {
      dom.submitDrillBtn.hidden = false;
      dom.submitDrillBtn.disabled = false;
    }
    if (dom.nextDrillBtn) {
      dom.nextDrillBtn.hidden = true;
    }
  }

  function showCardFeedback(kind, title, detail) {
    if (!dom.feedbackBox) return;
    setClassFlag(dom.feedbackBox, "is-pass", kind === "pass");
    setClassFlag(dom.feedbackBox, "is-fail", kind === "fail");
    setClassFlag(dom.feedbackBox, "is-info", kind === "info");
    if (dom.feedbackTitle) dom.feedbackTitle.textContent = title;
    if (dom.feedbackDetail) dom.feedbackDetail.textContent = detail;
    dom.feedbackBox.hidden = false;
  }

  function renderMcqInput(drill) {
    const list = document.createElement("div");
    list.className = "choice-list";
    list.setAttribute("role", "radiogroup");
    list.setAttribute("aria-label", "Multiple choice options");

    const options = Array.isArray(drill.options) ? drill.options : [];
    cardSession.choiceButtons = [];

    options.forEach((optText, idx) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "choice-btn";
      btn.setAttribute("data-index", String(idx));
      btn.setAttribute("role", "radio");
      btn.setAttribute("aria-checked", "false");

      const keySpan = document.createElement("span");
      keySpan.className = "choice-key";
      keySpan.textContent = String.fromCharCode(65 + idx);

      const textSpan = document.createElement("span");
      textSpan.className = "choice-text";
      textSpan.textContent = String(optText);

      btn.appendChild(keySpan);
      btn.appendChild(textSpan);

      btn.addEventListener("click", () => {
        if (cardSession.isSubmitted) return;
        cardSession.mcqSelectedIndex = idx;
        cardSession.choiceButtons.forEach((b, bIdx) => {
          const selected = bIdx === idx;
          setClassFlag(b, "is-selected", selected);
          b.setAttribute("aria-checked", selected ? "true" : "false");
        });
        if (dom.feedbackBox && !dom.feedbackBox.hidden) {
          dom.feedbackBox.hidden = true;
        }
      });

      cardSession.choiceButtons.push(btn);
      list.appendChild(btn);
    });

    dom.drillInputArea.appendChild(list);
  }

  function renderTrueFalseInput() {
    const list = document.createElement("div");
    list.className = "choice-list";
    list.setAttribute("role", "radiogroup");
    list.setAttribute("aria-label", "True or False");

    const entries = [
      { key: "T", label: "True", value: true },
      { key: "F", label: "False", value: false }
    ];

    cardSession.choiceButtons = [];

    entries.forEach((entry, idx) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "choice-btn";
      btn.setAttribute("data-index", String(idx));
      btn.setAttribute("data-value", String(entry.value));
      btn.setAttribute("role", "radio");
      btn.setAttribute("aria-checked", "false");

      const keySpan = document.createElement("span");
      keySpan.className = "choice-key";
      keySpan.textContent = entry.key;

      const textSpan = document.createElement("span");
      textSpan.className = "choice-text";
      textSpan.textContent = entry.label;

      btn.appendChild(keySpan);
      btn.appendChild(textSpan);

      btn.addEventListener("click", () => {
        if (cardSession.isSubmitted) return;
        cardSession.tfSelectedValue = entry.value;
        cardSession.choiceButtons.forEach((b, bIdx) => {
          const selected = bIdx === idx;
          setClassFlag(b, "is-selected", selected);
          b.setAttribute("aria-checked", selected ? "true" : "false");
        });
        if (dom.feedbackBox && !dom.feedbackBox.hidden) {
          dom.feedbackBox.hidden = true;
        }
      });

      cardSession.choiceButtons.push(btn);
      list.appendChild(btn);
    });

    dom.drillInputArea.appendChild(list);
  }

  function renderOrderingListItems(listContainer) {
    clearChildren(listContainer);
    cardSession.orderItemEls = [];
    cardSession.orderMoveBtns = [];

    const items = cardSession.orderingItems;

    items.forEach((itemText, idx) => {
      const row = document.createElement("div");
      row.className = "order-item";
      row.setAttribute("role", "listitem");
      row.setAttribute("data-index", String(idx));

      const rank = document.createElement("span");
      rank.className = "order-rank";
      rank.textContent = String(idx + 1);

      const text = document.createElement("span");
      text.className = "order-text";
      text.textContent = String(itemText);

      const controls = document.createElement("div");
      controls.className = "order-controls";

      const upBtn = document.createElement("button");
      upBtn.type = "button";
      upBtn.className = "order-move-btn";
      upBtn.setAttribute("data-dir", "up");
      upBtn.setAttribute("data-index", String(idx));
      upBtn.setAttribute("aria-label", `Move step ${idx + 1} up`);
      upBtn.textContent = "↑";
      upBtn.disabled = cardSession.isSubmitted || idx === 0;
      upBtn.addEventListener("click", () => {
        if (cardSession.isSubmitted || idx === 0) return;
        const tmp = items[idx - 1];
        items[idx - 1] = items[idx];
        items[idx] = tmp;
        renderOrderingListItems(listContainer);
      });

      const downBtn = document.createElement("button");
      downBtn.type = "button";
      downBtn.className = "order-move-btn";
      downBtn.setAttribute("data-dir", "down");
      downBtn.setAttribute("data-index", String(idx));
      downBtn.setAttribute("aria-label", `Move step ${idx + 1} down`);
      downBtn.textContent = "↓";
      downBtn.disabled = cardSession.isSubmitted || idx === items.length - 1;
      downBtn.addEventListener("click", () => {
        if (cardSession.isSubmitted || idx === items.length - 1) return;
        const tmp = items[idx + 1];
        items[idx + 1] = items[idx];
        items[idx] = tmp;
        renderOrderingListItems(listContainer);
      });

      controls.appendChild(upBtn);
      controls.appendChild(downBtn);

      row.appendChild(rank);
      row.appendChild(text);
      row.appendChild(controls);

      cardSession.orderItemEls.push(row);
      cardSession.orderMoveBtns.push(upBtn, downBtn);
      listContainer.appendChild(row);
    });
  }

  function renderOrderingInput(drill) {
    const sourceOptions = Array.isArray(drill.options) ? drill.options.slice() : [];
    // If options happened to equal the exact answer array, rotate by 1 so learner actively orders
    if (
      sourceOptions.length > 1 &&
      Array.isArray(drill.answer) &&
      sourceOptions.length === drill.answer.length &&
      sourceOptions.every((v, i) => v === drill.answer[i])
    ) {
      cardSession.orderingItems = sourceOptions.slice(1).concat(sourceOptions[0]);
    } else {
      cardSession.orderingItems = sourceOptions;
    }

    const list = document.createElement("div");
    list.className = "order-list";
    list.setAttribute("role", "list");
    list.setAttribute("aria-label", "Reorderable sequence");

    renderOrderingListItems(list);
    dom.drillInputArea.appendChild(list);
  }

  function deriveSliderConfig(drill) {
    const target = Number(drill.answer);
    const safeTarget = Number.isFinite(target) ? target : 0;
    const min =
      typeof drill.min === "number"
        ? drill.min
        : safeTarget < 0
        ? -Math.max(10, Math.abs(safeTarget) * 5)
        : 0;
    const max =
      typeof drill.max === "number" ? drill.max : Math.max(10, Math.abs(safeTarget) * 5);
    const step = typeof drill.step === "number" && drill.step > 0 ? drill.step : 1;

    let initial = Math.round((min + max) / 2);
    // Snap initial to valid step offset from min
    initial = min + Math.round((initial - min) / step) * step;
    if (initial === safeTarget) {
      initial = initial + step <= max ? initial + step : Math.max(min, initial - step);
    }

    let unit = "";
    if (typeof drill.unit === "string") {
      unit = drill.unit;
    } else if (/\bbps\b/i.test(String(drill.prompt || ""))) {
      unit = "bps";
    }

    return { min, max, step, initial, unit };
  }

  function syncSliderUi(newVal) {
    const clamped = Math.max(cardSession.sliderMin, Math.min(cardSession.sliderMax, Number(newVal)));
    cardSession.sliderValue = clamped;
    if (cardSession.sliderInputEl) {
      cardSession.sliderInputEl.value = String(clamped);
    }
    if (cardSession.sliderValueEl) {
      cardSession.sliderValueEl.textContent = String(clamped);
    }
    if (cardSession.sliderDecBtn) {
      cardSession.sliderDecBtn.disabled =
        cardSession.isSubmitted || clamped <= cardSession.sliderMin;
    }
    if (cardSession.sliderIncBtn) {
      cardSession.sliderIncBtn.disabled =
        cardSession.isSubmitted || clamped >= cardSession.sliderMax;
    }
  }

  function renderSliderInput(drill) {
    const cfg = deriveSliderConfig(drill);
    cardSession.sliderMin = cfg.min;
    cardSession.sliderMax = cfg.max;
    cardSession.sliderStep = cfg.step;
    cardSession.sliderValue = cfg.initial;
    cardSession.sliderUnit = cfg.unit;

    const widget = document.createElement("div");
    widget.className = "slider-widget";

    const readout = document.createElement("div");
    readout.className = "slider-readout";

    const valSpan = document.createElement("span");
    valSpan.id = "slider-value";
    valSpan.className = "slider-value";
    valSpan.textContent = String(cfg.initial);
    readout.appendChild(valSpan);

    if (cfg.unit) {
      const unitSpan = document.createElement("span");
      unitSpan.className = "slider-unit";
      unitSpan.textContent = cfg.unit;
      readout.appendChild(unitSpan);
    }

    const controls = document.createElement("div");
    controls.className = "slider-controls";

    const decBtn = document.createElement("button");
    decBtn.type = "button";
    decBtn.id = "slider-dec-btn";
    decBtn.className = "stepper-btn";
    decBtn.setAttribute("aria-label", "Decrease estimate");
    decBtn.textContent = "−";

    const rangeInput = document.createElement("input");
    rangeInput.type = "range";
    rangeInput.id = "estimate-slider";
    rangeInput.className = "estimate-slider";
    rangeInput.min = String(cfg.min);
    rangeInput.max = String(cfg.max);
    rangeInput.step = String(cfg.step);
    rangeInput.value = String(cfg.initial);
    rangeInput.setAttribute("aria-label", "Estimate value");

    const incBtn = document.createElement("button");
    incBtn.type = "button";
    incBtn.id = "slider-inc-btn";
    incBtn.className = "stepper-btn";
    incBtn.setAttribute("aria-label", "Increase estimate");
    incBtn.textContent = "+";

    cardSession.sliderInputEl = rangeInput;
    cardSession.sliderValueEl = valSpan;
    cardSession.sliderDecBtn = decBtn;
    cardSession.sliderIncBtn = incBtn;

    decBtn.addEventListener("click", () => {
      if (cardSession.isSubmitted) return;
      syncSliderUi(cardSession.sliderValue - cardSession.sliderStep);
    });

    incBtn.addEventListener("click", () => {
      if (cardSession.isSubmitted) return;
      syncSliderUi(cardSession.sliderValue + cardSession.sliderStep);
    });

    const onSliderChange = () => {
      if (cardSession.isSubmitted) return;
      syncSliderUi(Number(rangeInput.value));
    };
    rangeInput.addEventListener("input", onSliderChange);
    rangeInput.addEventListener("change", onSliderChange);

    controls.appendChild(decBtn);
    controls.appendChild(rangeInput);
    controls.appendChild(incBtn);

    const scale = document.createElement("div");
    scale.className = "slider-scale";
    const minLabel = document.createElement("span");
    minLabel.textContent = cfg.unit ? `${cfg.min} ${cfg.unit}` : String(cfg.min);
    const maxLabel = document.createElement("span");
    maxLabel.textContent = cfg.unit ? `${cfg.max} ${cfg.unit}` : String(cfg.max);
    scale.appendChild(minLabel);
    scale.appendChild(maxLabel);

    widget.appendChild(readout);
    widget.appendChild(controls);
    widget.appendChild(scale);

    dom.drillInputArea.appendChild(widget);
    syncSliderUi(cfg.initial);
  }

  function renderActiveDrillCard() {
    const tierKey = progressState.activeTier;
    const tierState = progressState.tiers[tierKey];
    const drillId = tierState.queueIds[tierState.currentIndex];
    const drill = findDrillById(tierKey, drillId);

    if (!drill) {
      tierState.view = "summary";
      saveProgressState();
      renderSummaryCard();
      return;
    }

    if (dom.learnDeckCard) dom.learnDeckCard.hidden = true;
    if (dom.tierSummaryCard) dom.tierSummaryCard.hidden = true;
    if (dom.drillCard) dom.drillCard.hidden = false;

    cardSession = {
      drillId: drill.id,
      isSubmitted: false,
      mcqSelectedIndex: null,
      tfSelectedValue: null,
      orderingItems: [],
      sliderValue: 0,
      sliderMin: 0,
      sliderMax: 10,
      sliderStep: 1,
      sliderUnit: "",
      sliderInputEl: null,
      sliderValueEl: null,
      sliderDecBtn: null,
      sliderIncBtn: null,
      choiceButtons: [],
      orderItemEls: [],
      orderMoveBtns: []
    };

    if (dom.drillKindBadge) {
      dom.drillKindBadge.textContent = KIND_LABELS[drill.kind] || drill.kind;
    }
    if (dom.drillModeBadge) {
      dom.drillModeBadge.hidden = tierState.mode !== "retake";
      dom.drillModeBadge.textContent = "Targeted Retake";
    }
    if (dom.reviewLessonBtn) {
      dom.reviewLessonBtn.hidden = getTierLearnCards(tierKey).length === 0;
    }

    if (dom.drillKeywords) {
      clearChildren(dom.drillKeywords);
      const keywords = Array.isArray(drill.keywords) ? drill.keywords : [];
      keywords.forEach((kw) => {
        const chip = document.createElement("span");
        chip.className = "keyword-chip";
        chip.textContent = String(kw);
        dom.drillKeywords.appendChild(chip);
      });
    }

    if (dom.drillPrompt) {
      dom.drillPrompt.textContent = drill.prompt || "";
    }

    clearChildren(dom.drillInputArea);

    if (drill.kind === "mcq") {
      renderMcqInput(drill);
    } else if (drill.kind === "true_false") {
      renderTrueFalseInput();
    } else if (drill.kind === "ordering") {
      renderOrderingInput(drill);
    } else if (drill.kind === "slider_estimate") {
      renderSliderInput(drill);
    }

    resetCardFeedbackAndHint(drill);
    updateProgressHeader();
  }

  function finalizeFullTierAttemptIfComplete(tierKey) {
    const tierState = progressState.tiers[tierKey];
    const allIds = getTierDrillIds(tierKey);
    if (allIds.length === 0) return;

    const allRecorded = allIds.every((id) =>
      Object.prototype.hasOwnProperty.call(tierState.firstTryResults, id)
    );
    if (!allRecorded) return;

    const correctCount = allIds.filter((id) => tierState.firstTryResults[id] === true).length;
    const accuracy = correctCount / allIds.length;
    tierState.firstTryAccuracy = accuracy;
    tierState.missedIds = allIds.filter((id) => tierState.firstTryResults[id] !== true);

    // Only a full-tier attempt achieving >= pass_threshold sets passed = true
    if (accuracy >= lessonData.pass_threshold) {
      tierState.passed = true;
    }
  }

  function handleDrillSubmit() {
    if (!lessonData || !progressState || cardSession.isSubmitted) return;

    const tierKey = progressState.activeTier;
    const tierState = progressState.tiers[tierKey];
    const drillId = tierState.queueIds[tierState.currentIndex];
    const drill = findDrillById(tierKey, drillId);
    if (!drill) return;

    let isCorrect = false;
    let correctExplanation = "";

    if (drill.kind === "mcq") {
      if (cardSession.mcqSelectedIndex === null) {
        showCardFeedback("info", "Select an option", "Tap one of the choices above before checking your answer.");
        return;
      }
      const options = Array.isArray(drill.options) ? drill.options : [];
      const chosen = options[cardSession.mcqSelectedIndex];
      isCorrect = chosen === drill.answer;
      correctExplanation = `Correct answer: ${String(drill.answer)}`;

      cardSession.choiceButtons.forEach((btn, idx) => {
        btn.disabled = true;
        if (options[idx] === drill.answer) {
          setClassFlag(btn, "is-correct", true);
        } else if (idx === cardSession.mcqSelectedIndex && !isCorrect) {
          setClassFlag(btn, "is-wrong", true);
        }
      });
    } else if (drill.kind === "true_false") {
      if (cardSession.tfSelectedValue === null) {
        showCardFeedback("info", "Select True or False", "Choose True or False above before checking your answer.");
        return;
      }
      const expectedBool = Boolean(drill.answer);
      isCorrect = cardSession.tfSelectedValue === expectedBool;
      correctExplanation = `Correct answer: ${expectedBool ? "True" : "False"}`;

      const values = [true, false];
      cardSession.choiceButtons.forEach((btn, idx) => {
        btn.disabled = true;
        if (values[idx] === expectedBool) {
          setClassFlag(btn, "is-correct", true);
        } else if (values[idx] === cardSession.tfSelectedValue && !isCorrect) {
          setClassFlag(btn, "is-wrong", true);
        }
      });
    } else if (drill.kind === "ordering") {
      const expectedOrder = Array.isArray(drill.answer) ? drill.answer : [];
      isCorrect =
        cardSession.orderingItems.length === expectedOrder.length &&
        cardSession.orderingItems.every((item, idx) => item === expectedOrder[idx]);
      correctExplanation = `Expected order: ${expectedOrder
        .map((step, idx) => `${idx + 1}. ${step}`)
        .join(" → ")}`;

      cardSession.orderItemEls.forEach((itemEl, idx) => {
        const slotMatches = cardSession.orderingItems[idx] === expectedOrder[idx];
        setClassFlag(itemEl, "is-correct", slotMatches);
        setClassFlag(itemEl, "is-wrong", !slotMatches);
      });
      cardSession.orderMoveBtns.forEach((btn) => {
        btn.disabled = true;
      });
    } else if (drill.kind === "slider_estimate") {
      if (cardSession.sliderInputEl) {
        cardSession.sliderValue = Number(cardSession.sliderInputEl.value);
        if (cardSession.sliderValueEl) {
          cardSession.sliderValueEl.textContent = String(cardSession.sliderValue);
        }
      }
      const targetNum = Number(drill.answer);
      isCorrect = Number(cardSession.sliderValue) === targetNum;
      const unitSuffix = cardSession.sliderUnit ? ` ${cardSession.sliderUnit}` : "";
      correctExplanation = `Exact target: ${targetNum}${unitSuffix}`;

      if (cardSession.sliderInputEl) cardSession.sliderInputEl.disabled = true;
      if (cardSession.sliderDecBtn) cardSession.sliderDecBtn.disabled = true;
      if (cardSession.sliderIncBtn) cardSession.sliderIncBtn.disabled = true;
    }

    cardSession.isSubmitted = true;

    // Record strictly according to mode: NEVER mutate firstTryResults/firstTryAccuracy/passed in retake mode
    if (tierState.mode === "retake") {
      tierState.retakeResults[drill.id] = isCorrect;
    } else {
      if (!Object.prototype.hasOwnProperty.call(tierState.firstTryResults, drill.id)) {
        tierState.firstTryResults[drill.id] = isCorrect;
      }
      finalizeFullTierAttemptIfComplete(tierKey);
    }

    saveProgressState();

    const explanationText =
      typeof drill.explanation === "string" && drill.explanation.trim().length > 0
        ? drill.explanation.trim()
        : "";

    if (isCorrect) {
      const modeNote =
        tierState.mode === "retake"
          ? "Logged in Retake Practice (first-try accuracy stays separate)."
          : "First-try hit recorded for this tier.";
      const detail = explanationText ? `${explanationText} (${modeNote})` : modeNote;
      showCardFeedback("pass", "Correct!", detail);
    } else {
      const detail = explanationText
        ? `${correctExplanation}. ${explanationText}`
        : correctExplanation;
      showCardFeedback("fail", "Not quite", detail);
    }

    if (dom.submitDrillBtn) {
      dom.submitDrillBtn.hidden = true;
    }
    if (dom.nextDrillBtn) {
      const isLastInQueue = tierState.currentIndex >= tierState.queueIds.length - 1;
      dom.nextDrillBtn.textContent = isLastInQueue ? "View Tier Summary →" : "Continue →";
      dom.nextDrillBtn.hidden = false;
    }

    renderHeaderAndTabs();
  }

  function handleNextDrill() {
    if (!lessonData || !progressState) return;
    const tierKey = progressState.activeTier;
    const tierState = progressState.tiers[tierKey];

    if (tierState.currentIndex < tierState.queueIds.length - 1) {
      tierState.currentIndex += 1;
      saveProgressState();
      renderActiveDrillCard();
    } else {
      if (tierState.mode === "full") {
        finalizeFullTierAttemptIfComplete(tierKey);
      }
      tierState.view = "summary";
      saveProgressState();
      renderHeaderAndTabs();
      renderSummaryCard();
    }
  }

  function handleHintToggle() {
    if (!dom.hintBox || !dom.hintBtn) return;
    const willOpen = dom.hintBox.hidden;
    dom.hintBox.hidden = !willOpen;
    dom.hintBtn.setAttribute("aria-expanded", willOpen ? "true" : "false");
    dom.hintBtn.textContent = willOpen ? "Hide Hint" : "Show Hint";
  }

  function renderSummaryCard() {
    const tierKey = progressState.activeTier;
    const tierState = progressState.tiers[tierKey];
    const tierLabel = TIER_LABELS[tierKey];
    const allIds = getTierDrillIds(tierKey);
    const totalCount = allIds.length;
    const thresholdPct = Math.round(lessonData.pass_threshold * 100);
    const nextTierKey = getNextTierKey(tierKey);
    const nextTierLabel = nextTierKey ? TIER_LABELS[nextTierKey] : null;

    if (dom.learnDeckCard) dom.learnDeckCard.hidden = true;
    if (dom.drillCard) dom.drillCard.hidden = true;
    if (dom.tierSummaryCard) dom.tierSummaryCard.hidden = false;

    const accuracyVal =
      typeof tierState.firstTryAccuracy === "number" ? tierState.firstTryAccuracy : 0;
    const accuracyPct = Math.round(accuracyVal * 100);
    const correctFirstTryCount = allIds.filter((id) => tierState.firstTryResults[id] === true).length;

    if (dom.summaryFirstTry) {
      dom.summaryFirstTry.textContent =
        typeof tierState.firstTryAccuracy === "number"
          ? `${accuracyPct}% (${correctFirstTryCount}/${totalCount})`
          : "—";
    }

    const missedCount = tierState.missedIds.length;
    const practicedIds = tierState.missedIds.filter((id) =>
      Object.prototype.hasOwnProperty.call(tierState.retakeResults, id)
    );
    const unresolvedMissedIds = tierState.missedIds.filter(
      (id) => tierState.retakeResults[id] !== true
    );

    if (dom.summaryRetakeStat && dom.summaryRetakeNote) {
      if (missedCount === 0) {
        dom.summaryRetakeStat.textContent = "0 missed";
        dom.summaryRetakeNote.textContent = "Clean first-try sweep";
      } else if (practicedIds.length === 0) {
        dom.summaryRetakeStat.textContent = `0/${missedCount} practiced`;
        dom.summaryRetakeNote.textContent = "Tracked separately";
      } else if (unresolvedMissedIds.length === 0) {
        dom.summaryRetakeStat.textContent = `${practicedIds.length}/${missedCount} practiced`;
        dom.summaryRetakeNote.textContent = "All missed drills practiced · Tracked separately";
      } else {
        dom.summaryRetakeStat.textContent = `${practicedIds.length}/${missedCount} practiced`;
        dom.summaryRetakeNote.textContent = `${unresolvedMissedIds.length} missed again · Tracked separately`;
      }
    }

    const latestAttemptPassed =
      typeof tierState.firstTryAccuracy === "number" &&
      tierState.firstTryAccuracy >= lessonData.pass_threshold;

    if (tierState.mode === "retake") {
      if (dom.summaryTitle) {
        dom.summaryTitle.textContent =
          unresolvedMissedIds.length === 0
            ? `${tierLabel} Targeted Retake Complete`
            : `${tierLabel} Retake — ${unresolvedMissedIds.length} Still Missed`;
      }
      if (dom.summarySubtitle) {
        if (tierState.passed) {
          dom.summarySubtitle.textContent =
            "Retake practice updated separately from your passing first-try record.";
        } else if (unresolvedMissedIds.length === 0) {
          dom.summarySubtitle.textContent = `You practiced every missed drill! Targeted retakes never alter first-try accuracy (${accuracyPct}%). Tap "Start Fresh Full Attempt" to earn ≥ ${thresholdPct}% first-try accuracy${
            nextTierLabel ? ` and unlock ${nextTierLabel}` : ""
          }.`;
        } else {
          dom.summarySubtitle.textContent = `${unresolvedMissedIds.length} drill(s) missed during retake. Practice the remaining missed drills or tap "Start Fresh Full Attempt" to go for ≥ ${thresholdPct}% first-try accuracy.`;
        }
      }
    } else if (latestAttemptPassed) {
      if (dom.summaryTitle) {
        dom.summaryTitle.textContent = nextTierLabel
          ? `${tierLabel} Passed — ${nextTierLabel} Unlocked!`
          : `All 3 Tiers Mastered!`;
      }
      if (dom.summarySubtitle) {
        dom.summarySubtitle.textContent = nextTierLabel
          ? `You hit ${accuracyPct}% first-try accuracy (target: ${thresholdPct}%). ${nextTierLabel} tier is now unlocked.`
          : `You hit ${accuracyPct}% first-try accuracy on Advanced and completed the entire Funding-Rate Arbitrage lesson.`;
      }
    } else {
      if (dom.summaryTitle) {
        dom.summaryTitle.textContent = `${tierLabel} First-Try: ${accuracyPct}% (${thresholdPct}% Required)`;
      }
      if (dom.summarySubtitle) {
        dom.summarySubtitle.textContent = tierState.passed
          ? `This attempt scored ${accuracyPct}% (below ${thresholdPct}%), though ${tierLabel} remains unlocked from an earlier passing run.`
          : `You need at least ${thresholdPct}% first-try accuracy across a full ${tierLabel} run${
              nextTierLabel ? ` to unlock ${nextTierLabel}` : ""
            }. Practice your missed drills below, then start a fresh full attempt.`;
      }
    }

    if (dom.retakeMissedBtn) {
      const retakeTargets =
        unresolvedMissedIds.length > 0 ? unresolvedMissedIds : [];
      if (retakeTargets.length > 0) {
        dom.retakeMissedBtn.textContent = `Retake Missed Drills (${retakeTargets.length})`;
        dom.retakeMissedBtn.hidden = false;
      } else {
        dom.retakeMissedBtn.hidden = true;
      }
    }

    if (dom.unlockNextBtn) {
      if (tierState.passed && nextTierKey) {
        dom.unlockNextBtn.textContent = `Continue to ${TIER_LABELS[nextTierKey]} →`;
        dom.unlockNextBtn.hidden = false;
      } else {
        dom.unlockNextBtn.hidden = true;
      }
    }

    if (dom.restartTierBtn) {
      dom.restartTierBtn.textContent = "Start Fresh Full Attempt";
      dom.restartTierBtn.hidden = false;
    }

    updateProgressHeader();
  }

  function handleStartTargetedRetake() {
    if (!lessonData || !progressState) return;
    const tierKey = progressState.activeTier;
    const tierState = progressState.tiers[tierKey];

    const unresolvedIds = tierState.missedIds.filter(
      (id) => tierState.retakeResults[id] !== true
    );
    const targets = unresolvedIds.length > 0 ? unresolvedIds : tierState.missedIds.slice();
    if (targets.length === 0) return;

    tierState.mode = "retake";
    tierState.queueIds = targets.slice();
    tierState.currentIndex = 0;
    tierState.view = "drill";
    // Clear prior retake results for the queued missed drills so this retake pass grades fresh
    targets.forEach((id) => {
      delete tierState.retakeResults[id];
    });

    saveProgressState();
    renderHeaderAndTabs();
    renderActiveDrillCard();
  }

  function handleRestartFullTier() {
    if (!lessonData || !progressState) return;
    const tierKey = progressState.activeTier;
    const tierState = progressState.tiers[tierKey];

    // Preserve prior tierState.passed if previously earned; reset attempt metrics cleanly
    tierState.firstTryResults = {};
    tierState.firstTryAccuracy = null;
    tierState.missedIds = [];
    tierState.retakeResults = {};
    tierState.mode = "full";
    tierState.queueIds = getTierDrillIds(tierKey);
    tierState.currentIndex = 0;
    tierState.view = "drill";

    saveProgressState();
    renderHeaderAndTabs();
    renderActiveDrillCard();
  }

  function handleUnlockNextTier() {
    if (!lessonData || !progressState) return;
    const nextTierKey = getNextTierKey(progressState.activeTier);
    if (!nextTierKey || !isTierUnlocked(nextTierKey)) return;

    hideToast();
    isReviewingLesson = false;
    reviewLearnIndex = 0;
    progressState.activeTier = nextTierKey;
    saveProgressState();
    renderActiveTier();
  }

  function handleTabSelection(tierKey) {
    if (!lessonData || !progressState) return;
    if (!isTierUnlocked(tierKey)) {
      const prereqKey = getPrerequisiteTierKey(tierKey);
      const thresholdPct = Math.round(lessonData.pass_threshold * 100);
      showToast(
        `Reach at least ${thresholdPct}% first-try accuracy in ${TIER_LABELS[prereqKey]} to unlock ${TIER_LABELS[tierKey]}.`
      );
      return;
    }

    hideToast();
    if (progressState.activeTier === tierKey) return;
    isReviewingLesson = false;
    reviewLearnIndex = 0;
    progressState.activeTier = tierKey;
    saveProgressState();
    renderActiveTier();
  }

  function clearPythonLabOutputAndFeedback() {
    if (dom.pythonOutputBox) dom.pythonOutputBox.hidden = true;
    if (dom.pythonStdout) dom.pythonStdout.textContent = "";
    if (dom.pythonFeedbackBox) {
      dom.pythonFeedbackBox.hidden = true;
      setClassFlag(dom.pythonFeedbackBox, "is-pass", false);
      setClassFlag(dom.pythonFeedbackBox, "is-fail", false);
      setClassFlag(dom.pythonFeedbackBox, "is-info", false);
    }
    if (dom.pythonFeedbackTitle) dom.pythonFeedbackTitle.textContent = "";
    if (dom.pythonFeedbackDetail) dom.pythonFeedbackDetail.textContent = "";
  }

  function handleResetAllProgress() {
    if (!lessonData) return;
    isReviewingLesson = false;
    reviewLearnIndex = 0;
    safeStorageRemove();
    progressState = createDefaultProgressState();
    lastRenderedLabTier = null;
    clearPythonLabOutputAndFeedback();
    saveProgressState();
    renderActiveTier();
    showToast("Progress reset. Starting fresh at Beginner Learn Card 1.");
  }

  // ---- Lazy In-Browser Python Lab (Pyodide) ----

  function setPyodidePill(state, text) {
    if (!dom.pyodideStatus) return;
    setClassFlag(dom.pyodideStatus, "is-loading", state === "loading");
    setClassFlag(dom.pyodideStatus, "is-ready", state === "ready");
    setClassFlag(dom.pyodideStatus, "is-error", state === "error");
    dom.pyodideStatus.textContent = text;
  }

  function renderPythonLabForActiveTier() {
    if (!dom.pythonLabCard || !lessonData || !progressState) return;
    const tierKey = progressState.activeTier;
    const tierData = lessonData.tiers[tierKey];
    const tierState = progressState.tiers[tierKey];
    const lab = tierData && tierData.python_lab ? tierData.python_lab : null;

    if (!lab || typeof lab !== "object") {
      dom.pythonLabCard.hidden = true;
      lastRenderedLabTier = null;
      return;
    }

    dom.pythonLabCard.hidden = false;

    if (dom.labIntroText) {
      const promptText =
        typeof lab.prompt === "string" && lab.prompt.trim().length > 0
          ? lab.prompt.trim()
          : "Edit the Python snippet below and tap Run Python to verify net funding carry right in your browser.";
      dom.labIntroText.textContent = promptText;
    }

    if (dom.expectedOutputLabel) {
      dom.expectedOutputLabel.textContent = `Expected: ${String(lab.expected_output ?? "")}`;
    }

    if (lastRenderedLabTier !== tierKey) {
      if (dom.pythonCodeInput) {
        dom.pythonCodeInput.value =
          typeof tierState.pythonDraft === "string"
            ? tierState.pythonDraft
            : String(lab.starter_code || "");
      }
      clearPythonLabOutputAndFeedback();
      if (pyodideInstance) {
        setPyodidePill("ready", "Pyodide · Ready");
      } else {
        setPyodidePill("idle", "Pyodide · Loads on tap");
      }
      lastRenderedLabTier = tierKey;
    }
  }

  function injectScriptOnce(src) {
    return new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = src;
      script.async = true;
      script.addEventListener("load", () => resolve());
      script.addEventListener("error", () => {
        if (script.parentNode) {
          script.parentNode.removeChild(script);
        }
        reject(new Error(`Failed to load script: ${src}`));
      });
      const container = document.head || document.documentElement || document.body;
      container.appendChild(script);
    });
  }

  function ensurePyodideRuntime() {
    if (pyodideInstance) {
      return Promise.resolve(pyodideInstance);
    }
    if (pyodideLoadPromise) {
      return pyodideLoadPromise;
    }

    pyodideLoadPromise = (async () => {
      // If loadPyodide is already present on window (e.g. cached or test environment), initialize directly
      if (typeof window !== "undefined" && typeof window.loadPyodide === "function") {
        pyodideInstance = await window.loadPyodide({ indexURL: PYODIDE_PRIMARY_INDEX });
        return pyodideInstance;
      }

      try {
        await injectScriptOnce(PYODIDE_PRIMARY_SCRIPT);
        if (typeof window === "undefined" || typeof window.loadPyodide !== "function") {
          throw new Error("Primary Pyodide script did not expose loadPyodide");
        }
        pyodideInstance = await window.loadPyodide({ indexURL: PYODIDE_PRIMARY_INDEX });
        return pyodideInstance;
      } catch (_primaryErr) {
        // Graceful fallback to official Pyodide CDN if version 314.0.8 is unavailable on jsDelivr npm
        await injectScriptOnce(PYODIDE_FALLBACK_SCRIPT);
        if (typeof window === "undefined" || typeof window.loadPyodide !== "function") {
          throw new Error("Fallback Pyodide script did not expose loadPyodide");
        }
        pyodideInstance = await window.loadPyodide({ indexURL: PYODIDE_FALLBACK_INDEX });
        return pyodideInstance;
      }
    })().catch((err) => {
      pyodideLoadPromise = null;
      throw err;
    });

    return pyodideLoadPromise;
  }

  function summarizePythonException(err) {
    const raw = String((err && err.message) || err || "Unknown Python error").trim();
    const lines = raw
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean);
    return lines.length > 0 ? lines[lines.length - 1] : raw;
  }

  function showPythonFeedback(passed, title, detail) {
    if (!dom.pythonFeedbackBox) return;
    setClassFlag(dom.pythonFeedbackBox, "is-pass", passed);
    setClassFlag(dom.pythonFeedbackBox, "is-fail", !passed);
    setClassFlag(dom.pythonFeedbackBox, "is-info", false);
    if (dom.pythonFeedbackTitle) dom.pythonFeedbackTitle.textContent = title;
    if (dom.pythonFeedbackDetail) dom.pythonFeedbackDetail.textContent = detail;
    dom.pythonFeedbackBox.hidden = false;
  }

  async function handleRunPython() {
    if (!lessonData || !progressState) return;
    const tierKey = progressState.activeTier;
    const tierData = lessonData.tiers[tierKey];
    const lab = tierData && tierData.python_lab ? tierData.python_lab : null;
    if (!lab) return;

    const code = dom.pythonCodeInput ? dom.pythonCodeInput.value : "";

    if (dom.runPythonBtn) {
      dom.runPythonBtn.disabled = true;
      dom.runPythonBtn.textContent = pyodideInstance ? "Running…" : "Loading Python…";
    }
    if (!pyodideInstance) {
      setPyodidePill("loading", "Pyodide · Loading…");
    }

    let runtime;
    try {
      runtime = await ensurePyodideRuntime();
      setPyodidePill("ready", "Pyodide · Ready");
    } catch (_loadErr) {
      setPyodidePill("error", "Pyodide · Load failed");
      showPythonFeedback(
        false,
        "Could not load Python runtime",
        "Check your internet connection and tap Run Python to retry."
      );
      if (dom.runPythonBtn) {
        dom.runPythonBtn.disabled = false;
        dom.runPythonBtn.textContent = "Run Python";
      }
      return;
    }

    if (dom.runPythonBtn) {
      dom.runPythonBtn.textContent = "Running…";
    }

    const stdoutLines = [];
    const stderrLines = [];

    try {
      if (typeof runtime.setStdout === "function") {
        runtime.setStdout({
          batched: (line) => {
            stdoutLines.push(String(line));
          }
        });
      }
      if (typeof runtime.setStderr === "function") {
        runtime.setStderr({
          batched: (line) => {
            stderrLines.push(String(line));
          }
        });
      }

      if (typeof runtime.runPythonAsync === "function") {
        await runtime.runPythonAsync(code);
      } else if (typeof runtime.runPython === "function") {
        runtime.runPython(code);
      } else {
        throw new Error("Pyodide execution method unavailable.");
      }

      const capturedStdout = stdoutLines.join("\n");
      const actualTrimmed = capturedStdout.trim();
      const expectedTrimmed = String(lab.expected_output ?? "").trim();
      const isMatch = actualTrimmed === expectedTrimmed;

      if (dom.pythonOutputBox) dom.pythonOutputBox.hidden = false;
      if (dom.pythonStdout) {
        dom.pythonStdout.textContent =
          capturedStdout.length > 0 ? capturedStdout : "(no output printed)";
      }

      if (isMatch) {
        showPythonFeedback(
          true,
          "Output matches expected net carry!",
          `Your script printed "${actualTrimmed}", matching the expected value "${expectedTrimmed}".`
        );
      } else {
        const mismatchDetail =
          actualTrimmed.length > 0
            ? `Your script printed "${actualTrimmed}", but this lab expects "${expectedTrimmed}". Check your carry calculation and print() output.`
            : `Nothing was printed to stdout. Use print(...) to output "${expectedTrimmed}".`;
        showPythonFeedback(false, "Output does not match expected value", mismatchDetail);
      }
    } catch (pyErr) {
      const errSummary = summarizePythonException(pyErr);
      const combinedOut = stdoutLines
        .concat(stderrLines)
        .concat(errSummary)
        .filter(Boolean)
        .join("\n");
      if (dom.pythonOutputBox) dom.pythonOutputBox.hidden = false;
      if (dom.pythonStdout) {
        dom.pythonStdout.textContent = combinedOut;
      }
      showPythonFeedback(
        false,
        "Python execution error",
        `${errSummary}. Fix the error above and tap Run Python again.`
      );
    } finally {
      if (dom.runPythonBtn) {
        dom.runPythonBtn.disabled = false;
        dom.runPythonBtn.textContent = "Run Python";
      }
    }
  }

  function handleResetPython() {
    if (!lessonData || !progressState) return;
    const tierKey = progressState.activeTier;
    const tierData = lessonData.tiers[tierKey];
    const tierState = progressState.tiers[tierKey];
    const lab = tierData && tierData.python_lab ? tierData.python_lab : null;
    if (!lab) return;

    tierState.pythonDraft = null;
    saveProgressState();

    if (dom.pythonCodeInput) {
      dom.pythonCodeInput.value = String(lab.starter_code || "");
    }
    clearPythonLabOutputAndFeedback();
  }

  function handlePythonInputDraft() {
    if (!lessonData || !progressState || !dom.pythonCodeInput) return;
    const tierKey = progressState.activeTier;
    const tierState = progressState.tiers[tierKey];
    tierState.pythonDraft = dom.pythonCodeInput.value;
    saveProgressState();
  }

  function renderActiveTier() {
    if (!lessonData || !progressState) return;

    if (!isTierUnlocked(progressState.activeTier)) {
      progressState.activeTier = "beginner";
      saveProgressState();
    }

    isReviewingLesson = false;
    reviewLearnIndex = 0;

    renderHeaderAndTabs();
    renderMentalModel();

    const tierKey = progressState.activeTier;
    const tierState = progressState.tiers[tierKey];
    const learnCards = getTierLearnCards(tierKey);

    if (tierState.view === "summary") {
      renderSummaryCard();
    } else if (learnCards.length > 0 && (!tierState.learnCompleted || tierState.view === "learn")) {
      tierState.view = "learn";
      renderLearnDeckCard();
    } else {
      tierState.view = "drill";
      renderActiveDrillCard();
    }

    renderPythonLabForActiveTier();
  }

  function validateLessonPayload(payload) {
    if (!payload || typeof payload !== "object") {
      throw new Error("Lesson payload is empty or invalid JSON.");
    }
    if (payload.format !== EXPECTED_FORMAT) {
      throw new Error(
        `Unsupported lesson format "${String(payload.format)}" (expected "${EXPECTED_FORMAT}").`
      );
    }
    if (payload.track_id !== EXPECTED_TRACK_ID) {
      throw new Error(
        `Track isolation mismatch: received "${String(payload.track_id)}" (expected "${EXPECTED_TRACK_ID}").`
      );
    }
    if (
      typeof payload.pass_threshold !== "number" ||
      !Number.isFinite(payload.pass_threshold) ||
      payload.pass_threshold <= 0 ||
      payload.pass_threshold > 1
    ) {
      throw new Error("Lesson pass_threshold must be a valid number in (0, 1].");
    }
    if (!payload.tiers || typeof payload.tiers !== "object") {
      throw new Error("Lesson payload is missing tiers.");
    }
    for (let i = 0; i < TIER_ORDER.length; i += 1) {
      const tierKey = TIER_ORDER[i];
      const tier = payload.tiers[tierKey];
      if (!tier || !Array.isArray(tier.drills) || tier.drills.length === 0) {
        throw new Error(`Lesson tier "${tierKey}" is missing active-recall drills.`);
      }
    }
  }

  function bindStaticEvents() {
    TIER_ORDER.forEach((tierKey) => {
      const tabEl = dom.tabs[tierKey];
      if (tabEl) {
        tabEl.addEventListener("click", () => handleTabSelection(tierKey));
      }
    });

    if (dom.resetProgressBtn) {
      dom.resetProgressBtn.addEventListener("click", handleResetAllProgress);
    }
    if (dom.learnPrevBtn) {
      dom.learnPrevBtn.addEventListener("click", handleLearnPrev);
    }
    if (dom.learnNextBtn) {
      dom.learnNextBtn.addEventListener("click", handleLearnNext);
    }
    if (dom.startDrillsBtn) {
      dom.startDrillsBtn.addEventListener("click", handleStartDrillsFromLearn);
    }
    if (dom.reviewLessonBtn) {
      dom.reviewLessonBtn.addEventListener("click", handleReviewLesson);
    }
    if (dom.hintBtn) {
      dom.hintBtn.addEventListener("click", handleHintToggle);
    }
    if (dom.submitDrillBtn) {
      dom.submitDrillBtn.addEventListener("click", handleDrillSubmit);
    }
    if (dom.nextDrillBtn) {
      dom.nextDrillBtn.addEventListener("click", handleNextDrill);
    }
    if (dom.retakeMissedBtn) {
      dom.retakeMissedBtn.addEventListener("click", handleStartTargetedRetake);
    }
    if (dom.unlockNextBtn) {
      dom.unlockNextBtn.addEventListener("click", handleUnlockNextTier);
    }
    if (dom.restartTierBtn) {
      dom.restartTierBtn.addEventListener("click", handleRestartFullTier);
    }
    if (dom.runPythonBtn) {
      dom.runPythonBtn.addEventListener("click", () => {
        handleRunPython();
      });
    }
    if (dom.resetPythonBtn) {
      dom.resetPythonBtn.addEventListener("click", handleResetPython);
    }
    if (dom.pythonCodeInput) {
      dom.pythonCodeInput.addEventListener("input", handlePythonInputDraft);
    }
  }

  async function init() {
    cacheDom();
    bindStaticEvents();

    try {
      const response = await fetch(LESSON_URL, { cache: "no-cache" });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status} fetching ${LESSON_URL}`);
      }
      const payload = await response.json();
      validateLessonPayload(payload);

      lessonData = payload;
      progressState = loadProgressState();
      saveProgressState();

      if (dom.statusBanner) {
        dom.statusBanner.hidden = true;
      }

      renderActiveTier();
    } catch (err) {
      if (dom.statusBanner) {
        dom.statusBanner.hidden = false;
        dom.statusBanner.textContent = `Unable to load defi-markets lesson bundle (${
          (err && err.message) || "fetch failed"
        }). Serve this folder over a static HTTP server (for example: python3 -m http.server 8000).`;
      }
    }
  }

  if (typeof document !== "undefined") {
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", init);
    } else {
      init();
    }
  }
})();
