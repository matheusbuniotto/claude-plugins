(() => {
  const PALETTE = ["#0a6cff", "#d95f00", "#0a8a3a", "#7c3aed", "#c62839", "#0f766e"];
  const TAGS = [
    { id: "change", label: "Change" },
    { id: "question", label: "Question" },
    { id: "nit", label: "Nit" },
    { id: "praise", label: "Praise" },
  ];
  const STATUS_LABEL = {
    in_review: "In Review",
    approved: "Approved",
    changes_requested: "Changes Requested",
    commented: "Commented",
  };
  const svgIco = (d) =>
    `<svg class="studio-ico" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const ICONS = {
    pin: svgIco('<path d="M8 14.5s4.5-4.3 4.5-8a4.5 4.5 0 1 0-9 0c0 3.7 4.5 8 4.5 8Z"/><circle cx="8" cy="6.5" r="1.5"/>'),
    comment: svgIco('<path d="M2.5 3.5h11a1 1 0 0 1 1 1v6.5a1 1 0 0 1-1 1H6l-3 2.5V12h-.5a1 1 0 0 1-1-1V4.5a1 1 0 0 1 1-1Z"/>'),
    check: svgIco('<path d="m3 8.5 3.2 3.2L13 4.8"/>'),
    plus: svgIco('<path d="M8 3.5v9M3.5 8h9"/>'),
    close: svgIco('<path d="m4 4 8 8M12 4l-8 8"/>'),
    user: svgIco('<circle cx="8" cy="5.5" r="2.5"/><path d="M3 13.5c.8-2.3 2.7-3.5 5-3.5s4.2 1.2 5 3.5"/>'),
    undo: svgIco('<path d="M3.5 6.5H10a3.5 3.5 0 1 1 0 7H7"/><path d="M6 4 3.5 6.5 6 9"/>'),
    trash: svgIco('<path d="M3 4.5h10M6 4.5V3h4v1.5M5 4.5l.6 8.5h4.8L11 4.5"/>'),
  };

  const clientId = sessionStorage.getItem("studio_cid") || Math.random().toString(36).slice(2, 10);
  sessionStorage.setItem("studio_cid", clientId);
  let author = localStorage.getItem("studio_author") || "Reviewer";
  const myColor = localStorage.getItem("studio_color") || PALETTE[Math.floor(Math.random() * PALETTE.length)];
  localStorage.setItem("studio_color", myColor);

  let state = { review: { revision: 1, status: "in_review", decisions: {}, threads: [] }, peers: [], storeDir: "", hasLoopStatus: false };
  const baseTitle = document.title;
  let pinMode = false;
  let railOpen = false;
  let railFilter = "open";
  let inlineDraft = null;
  let focusInlineComposer = false;
  let pinDraft = null;
  let activePinId = null;
  const expandedResolved = new Set();
  const openReplies = new Set();

  const $ = (id) => document.getElementById(id);
  const esc = (s) =>
    String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

  const api = async (path, method = "GET", body = null) => {
    const res = await fetch(path, {
      method,
      headers: body ? { "Content-Type": "application/json" } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
    if (!res.ok) throw new Error(await res.text());
    return res.json();
  };

  function headingFor(el) {
    let cur = el;
    while (cur && cur !== document.body) {
      let prev = cur.previousElementSibling;
      while (prev) {
        if (/^H[12]$/.test(prev.tagName)) return prev.textContent.trim().slice(0, 36);
        prev = prev.previousElementSibling;
      }
      cur = cur.parentElement;
    }
    return "Plan";
  }

  function enhanceCodeBlocks() {
    document.querySelectorAll("pre").forEach((pre, pi) => {
      if (pre.closest(".studio-ui") || pre.dataset.studioEnhanced) return;
      pre.dataset.studioEnhanced = "1";
      const code = pre.querySelector("code") || pre;
      const lines = code.textContent.replace(/\n$/, "").split("\n");
      const h = headingFor(pre);
      code.textContent = "";
      lines.forEach((line, li) => {
        const row = document.createElement("span");
        row.className = "studio-code-line";
        row.dataset.anchorId = `pre-${pi}-L${li + 1}`;
        row.dataset.anchorLabel = `${h} · Code L${li + 1}`;
        row.innerHTML = `<span class="studio-ln">${li + 1}</span><button type="button" class="studio-line-add studio-ui noprint" title="Comment on line ${li + 1}">${ICONS.plus}</button><span class="studio-code-txt"></span>`;
        row.querySelector(".studio-code-txt").textContent = line || " ";
        row.querySelector(".studio-line-add").addEventListener("click", (e) => {
          e.stopPropagation();
          openInlineComposer({
            kind: "line",
            anchorId: row.dataset.anchorId,
            anchorLabel: row.dataset.anchorLabel,
            quote: line.trim(),
            suggestion: line,
          });
        });
        code.appendChild(row);
        if (li < lines.length - 1) code.appendChild(document.createTextNode("\n"));
      });
    });
  }

  function anchorDocument() {
    enhanceCodeBlocks();
    let idx = 0;
    const selector = [
      "header",
      "h2",
      ".box",
      ".open-question",
      "p:not(.box p):not(.open-question p)",
      "ul > li:not(.box li):not(.open-question li)",
      "table tr:not(:first-child)",
      "svg",
    ].join(", ");
    document.querySelectorAll(selector).forEach((el) => {
      if (el.closest(".studio-ui")) return;
      if (!el.dataset.anchorId) {
        idx += 1;
        const tag = el.tagName.toLowerCase();
        el.dataset.anchorId = `${tag}-${idx}`;
        const h = headingFor(el);
        const snippet =
          tag === "svg"
            ? `Diagram (${el.getAttribute("aria-label") || "SVG"})`
            : el.textContent.trim().replace(/\s+/g, " ").slice(0, 44);
        el.dataset.anchorLabel = el.tagName === "H2" ? snippet : `${h} · ${snippet}`;
      }
      if (el.tagName.toLowerCase() === "svg") return;
      const host = el.tagName === "TR" ? el.firstElementChild : el;
      if (!host || host.querySelector(":scope > .studio-add-btn")) return;
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "studio-add-btn studio-ui noprint";
      btn.innerHTML = ICONS.plus;
      btn.title = "Comment on this block";
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        openInlineComposer({
          kind: "block",
          anchorId: el.dataset.anchorId,
          anchorLabel: el.dataset.anchorLabel,
          quote: el.textContent.trim().replace(/\s+/g, " ").slice(0, 140),
          suggestion: el.matches("ul > li") ? el.textContent.trim() : "",
        });
      });
      host.appendChild(btn);
    });
  }

  function enhanceOpenQuestions() {
    document.querySelectorAll(".open-question[data-qid]").forEach((box) => {
      if (box.dataset.oqWired) return;
      box.dataset.oqWired = "1";
      const qid = box.dataset.qid;
      const qText = box.querySelector(".oq-title-text")?.textContent?.trim() || qid;
      const optsWrap = box.querySelector(".oq-options");
      if (!optsWrap) return;

      const head = box.querySelector(".oq-head");
      if (head && !head.querySelector(".oq-reset")) {
        const reset = document.createElement("button");
        reset.type = "button";
        reset.className = "studio-btn ghost sm oq-reset studio-ui noprint";
        reset.textContent = "Reset";
        reset.style.display = "none";
        reset.onclick = () => saveDecision(qid, qText, "", false);
        head.appendChild(reset);
      }

      if (!optsWrap.querySelector(".oq-opt-custom")) {
        const custom = document.createElement("label");
        custom.className = "oq-opt oq-opt-custom";
        custom.innerHTML = `
          <input type="radio" name="${esc(qid)}" value="__custom__">
          <span class="oq-opt-body">
            <strong>Other</strong>
            <input type="text" class="oq-custom-input" placeholder="Type your answer...">
          </span>`;
        optsWrap.appendChild(custom);
      }

      optsWrap.querySelectorAll('input[type="radio"]').forEach((radio) => {
        radio.addEventListener("change", () => {
          if (radio.value === "__custom__") {
            const inp = optsWrap.querySelector(".oq-custom-input");
            inp?.focus();
            if (inp?.value.trim()) saveDecision(qid, qText, inp.value, true);
            else syncOpenQuestions();
          } else {
            saveDecision(qid, qText, radio.value, false);
          }
        });
      });

      const customInp = optsWrap.querySelector(".oq-custom-input");
      if (customInp) {
        let timer;
        customInp.addEventListener("focus", () => {
          const r = optsWrap.querySelector('input[value="__custom__"]');
          if (r) r.checked = true;
          syncOpenQuestions();
        });
        customInp.addEventListener("input", () => {
          const r = optsWrap.querySelector('input[value="__custom__"]');
          if (r) r.checked = true;
          clearTimeout(timer);
          timer = setTimeout(() => saveDecision(qid, qText, customInp.value, true), 350);
        });
        customInp.addEventListener("keydown", (e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            clearTimeout(timer);
            saveDecision(qid, qText, customInp.value, true);
            customInp.blur();
          }
        });
        customInp.addEventListener("blur", () => {
          const r = optsWrap.querySelector('input[value="__custom__"]');
          if (r?.checked && customInp.value.trim()) {
            clearTimeout(timer);
            saveDecision(qid, qText, customInp.value, true);
          }
        });
      }
    });
  }

  async function saveDecision(qid, question, choice, custom) {
    const res = await api("/api/decision", "PUT", { qid, question, choice, custom, author });
    state.review = res.review;
    renderBarAndRail();
    syncOpenQuestions();
  }

  function syncOpenQuestions() {
    const decisions = state.review.decisions || {};
    document.querySelectorAll(".open-question[data-qid]").forEach((box) => {
      const qid = box.dataset.qid;
      const d = decisions[qid];
      box.classList.toggle("decided", Boolean(d?.choice));
      const badge = box.querySelector(".oq-badge");
      if (badge) {
        badge.className = `badge oq-badge ${d?.choice ? "ok" : "open"}`;
        badge.textContent = d?.choice ? "DECIDED" : "OPEN";
      }
      const reset = box.querySelector(".oq-reset");
      if (reset) reset.style.display = d?.choice ? "inline-flex" : "none";

      const customInp = box.querySelector(".oq-custom-input");
      const customRadio = box.querySelector('input[value="__custom__"]');
      if (d?.custom) {
        if (customRadio) customRadio.checked = true;
        if (customInp && document.activeElement !== customInp) customInp.value = d.choice;
      } else if (d?.choice) {
        const match = [...box.querySelectorAll('input[type="radio"]')].find((r) => r.value === d.choice);
        if (match) match.checked = true;
      } else {
        box.querySelectorAll('input[type="radio"]').forEach((r) => {
          if (!(r.value === "__custom__" && document.activeElement === customInp)) r.checked = false;
        });
        if (customInp && document.activeElement !== customInp) customInp.value = "";
      }
      box.querySelectorAll(".oq-opt").forEach((lbl) => {
        const r = lbl.querySelector('input[type="radio"]');
        lbl.classList.toggle("selected", Boolean(r?.checked));
      });
    });
  }

  function mountUI() {
    document.body.classList.add("studio-mounted");
    const root = document.createElement("div");
    root.className = "studio-ui noprint";
    root.innerHTML = `
      <header id="studio-bar">
        <div class="studio-bar-grp">
          <span id="studio-status" class="studio-status-wrap in_review"><span class="studio-sdot"></span><span id="studio-status-txt">In Review</span></span>
          <span id="studio-rev" class="studio-meta">rev 1</span>
          <span id="studio-oq-prog" class="studio-oq-prog" style="display:none"></span>
        </div>
        <div class="studio-bar-grp">
          <button type="button" id="studio-pin-btn" class="studio-btn">${ICONS.pin}<span>Pin</span><kbd class="studio-kbd">C</kbd></button>
          <button type="button" id="studio-rail-btn" class="studio-btn">${ICONS.comment}<span>Threads</span><span id="studio-rail-cnt" class="studio-count-pill">0</span></button>
          <button type="button" id="studio-me-btn" class="studio-btn studio-hide-sm">${ICONS.user}<span id="studio-me-txt"></span></button>
          <div id="studio-peers" class="studio-peers"></div>
          <button type="button" id="studio-finish-btn" class="studio-btn primary">Review ▾</button>
        </div>
        <div id="studio-verdict" class="studio-verdict" style="display:none"></div>
      </header>
      <div id="studio-pins"></div>
      <div id="studio-pin-pop"></div>
      <div id="studio-cursors"></div>
      <button type="button" id="studio-sel-btn">${ICONS.comment}<span>Comment</span></button>
      <div id="studio-submit-pop">
        <div class="studio-comp-top">
          <strong>Submit Review</strong>
          <button type="button" id="studio-sub-close" class="studio-btn ghost sm">${ICONS.close}</button>
        </div>
        <textarea id="studio-sub-note" class="studio-textarea" placeholder="Overall summary note (optional)..."></textarea>
        <div class="studio-comp-foot">
          <button type="button" data-sub="commented" class="studio-btn sm">Save Note</button>
          <div class="studio-bar-grp">
            <button type="button" data-sub="changes_requested" class="studio-btn warn sm">Request Changes</button>
            <button type="button" data-sub="approved" class="studio-btn ok sm">${ICONS.check}<span>Approve</span></button>
          </div>
        </div>
      </div>
      <aside id="studio-rail">
        <div class="studio-rail-head">
          <strong>Review Threads</strong>
          <button type="button" id="studio-rail-close" class="studio-btn ghost sm">${ICONS.close}</button>
        </div>
        <div class="studio-rail-tabs">
          <button type="button" data-tab="open" class="studio-seg-btn on">Open</button>
          <button type="button" data-tab="resolved" class="studio-seg-btn">Resolved</button>
          <button type="button" data-tab="all" class="studio-seg-btn">All</button>
        </div>
        <div id="studio-rail-list" class="studio-rail-list"></div>
      </aside>
    `;
    document.body.appendChild(root);
    wireEvents();
  }

  function syncBarHeight() {
    const bar = $("studio-bar");
    if (bar) document.documentElement.style.setProperty("--studio-bar-h", `${bar.offsetHeight}px`);
  }

  function setPinMode(on) {
    pinMode = on;
    document.body.classList.toggle("studio-pin-mode", on);
    $("studio-pin-btn").classList.toggle("active", on);
  }

  function openInlineComposer(ctx) {
    closePinPopover();
    inlineDraft = { ...ctx, tag: "change", showSuggest: false };
    focusInlineComposer = true;
    renderInlineSlots();
  }

  function ensureInlineSlot(anchorId) {
    const existing = document.querySelector(`[data-slot-for="${CSS.escape(anchorId)}"]`);
    if (existing) return existing.matches("tr") ? existing.querySelector(".studio-inline-slot") : existing;
    const el = document.querySelector(`[data-anchor-id="${CSS.escape(anchorId)}"]`);
    if (!el) return null;
    if (el.tagName === "TR") {
      const cols = Math.max(1, el.children.length);
      const tr = document.createElement("tr");
      tr.className = "studio-inline-row studio-ui noprint";
      tr.dataset.slotFor = anchorId;
      tr.innerHTML = `<td colspan="${cols}"><div class="studio-inline-slot"></div></td>`;
      el.after(tr);
      return tr.querySelector(".studio-inline-slot");
    }
    const slot = document.createElement("div");
    slot.className = "studio-inline-slot studio-ui noprint";
    slot.dataset.slotFor = anchorId;
    if (el.tagName === "LI") el.appendChild(slot);
    else el.after(slot);
    return slot;
  }

  function renderThreadHtml(t) {
    if (t.resolved && !expandedResolved.has(t.id)) {
      return `<div class="studio-resolved-bar">
        <span>${ICONS.check} #${t.number} Resolved · ${esc(t.messages[0]?.body || "").slice(0, 60)}</span>
        <button type="button" class="studio-btn ghost sm" data-act="expand" data-tid="${t.id}">Show</button>
      </div>`;
    }
    const sug = t.suggestion
      ? `<div class="studio-diff-box">${t.quote ? `<div class="studio-diff-del">- ${esc(t.quote)}</div>` : ""}<div class="studio-diff-add">+ ${esc(t.suggestion)}</div></div>`
      : "";
    const msgs = t.messages
      .map(
        (m) => `<div class="studio-msg-row">
          <span class="studio-msg-author" style="color:${esc(m.color)}">${esc(m.author)}</span>
          <span class="studio-msg-time">${new Date(m.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</span>
          <div class="studio-msg-body">${esc(m.body)}</div>
        </div>`,
      )
      .join("");
    const replyOpen = openReplies.has(t.id);
    return `<div class="studio-thread-card" data-thread-card="${t.id}">
      <div class="studio-thread-head">
        <div class="studio-thread-meta">
          <strong class="studio-num">#${t.number}</strong>
          <span class="studio-tag-pill ${esc(t.tag)}">${esc(t.tag)}</span>
        </div>
        <div class="studio-thread-actions">
          <button type="button" class="studio-btn ghost sm" data-act="reply-toggle" data-tid="${t.id}">Reply</button>
          <button type="button" class="studio-btn ghost sm" data-act="resolve" data-tid="${t.id}">${t.resolved ? "Reopen" : "Resolve"}</button>
          <button type="button" class="studio-btn danger-text sm" data-act="delete" data-tid="${t.id}" title="Delete thread">${ICONS.trash}</button>
        </div>
      </div>
      ${t.quote && !t.suggestion ? `<div class="studio-quote-chip">${esc(t.quote)}</div>` : ""}
      ${sug}
      <div class="studio-msg-list">${msgs}</div>
      <div class="studio-reply-drawer ${replyOpen ? "open" : ""}">
        <textarea class="studio-textarea" data-reply-input="${t.id}" placeholder="Write a reply... (Cmd/Ctrl+Enter)"></textarea>
        <div class="studio-comp-foot">
          <button type="button" class="studio-btn ghost sm" data-act="reply-cancel" data-tid="${t.id}">Cancel</button>
          <button type="button" class="studio-btn primary sm" data-act="reply-send" data-tid="${t.id}">Reply</button>
        </div>
      </div>
    </div>`;
  }

  function renderComposerHtml(draft) {
    return `<div class="studio-composer">
      <div class="studio-comp-top">
        <div class="studio-seg">
          ${TAGS.map((tg) => `<button type="button" class="studio-seg-btn ${draft.tag === tg.id ? "on" : ""}" data-comp-tag="${tg.id}">${tg.label}</button>`).join("")}
        </div>
        <button type="button" class="studio-btn ghost sm" data-comp-suggest="1">± Suggest</button>
      </div>
      ${draft.quote ? `<div class="studio-quote-chip">${esc(draft.quote)}</div>` : ""}
      <textarea id="studio-inline-body" class="studio-textarea" placeholder="Add review comment... (Cmd/Ctrl+Enter)"></textarea>
      <textarea id="studio-inline-sug" class="studio-textarea studio-suggest-input" style="display:${draft.showSuggest ? "block" : "none"}">${esc(draft.suggestion || draft.quote || "")}</textarea>
      <div class="studio-comp-foot">
        <button type="button" class="studio-btn ghost sm" data-comp-cancel="1">Cancel</button>
        <button type="button" class="studio-btn primary sm" data-comp-post="1">Comment</button>
      </div>
    </div>`;
  }

  function wireThreadContainer(container, onDone) {
    container.querySelectorAll("[data-act]").forEach((btn) => {
      btn.onclick = async (e) => {
        e.stopPropagation();
        const tid = btn.dataset.tid;
        const act = btn.dataset.act;
        const t = state.review.threads.find((x) => x.id === tid);
        if (!t) return;
        if (act === "expand") {
          expandedResolved.add(tid);
          renderAll();
        } else if (act === "reply-toggle") {
          openReplies.add(tid);
          renderAll();
          container.querySelector(`[data-reply-input="${tid}"]`)?.focus();
        } else if (act === "reply-cancel") {
          openReplies.delete(tid);
          renderAll();
        } else if (act === "reply-send") {
          const inp = container.querySelector(`[data-reply-input="${tid}"]`);
          const body = inp?.value.trim();
          if (!body) return;
          const res = await api(`/api/thread/${tid}/reply`, "POST", { author, color: myColor, body });
          openReplies.delete(tid);
          state.review = res.review;
          renderAll();
          if (onDone && activePinId === tid) openPinThread(tid);
        } else if (act === "resolve") {
          const res = await api(`/api/thread/${tid}`, "PATCH", { resolved: !t.resolved });
          expandedResolved.delete(tid);
          state.review = res.review;
          renderAll();
          if (onDone && activePinId === tid) openPinThread(tid);
        } else if (act === "delete") {
          const res = await api(`/api/thread/${tid}`, "DELETE");
          state.review = res.review;
          if (activePinId === tid) closePinPopover();
          renderAll();
        }
      };
    });
    container.querySelectorAll("[data-reply-input]").forEach((ta) => {
      ta.addEventListener("keydown", (e) => {
        if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
          e.preventDefault();
          container.querySelector(`[data-act="reply-send"][data-tid="${ta.dataset.replyInput}"]`)?.click();
        }
      });
    });
  }

  function renderInlineSlots() {
    const byAnchor = new Map();
    for (const t of state.review.threads) {
      if (t.kind === "pin" && t.xPct != null) continue;
      if (!byAnchor.has(t.anchorId)) byAnchor.set(t.anchorId, []);
      byAnchor.get(t.anchorId).push(t);
    }

    document.querySelectorAll("[data-slot-for]").forEach((node) => {
      const aid = node.dataset.slotFor;
      if (!byAnchor.has(aid) && inlineDraft?.anchorId !== aid) node.remove();
    });

    const activeIds = new Set(byAnchor.keys());
    if (inlineDraft) activeIds.add(inlineDraft.anchorId);

    for (const aid of activeIds) {
      const slot = ensureInlineSlot(aid);
      if (!slot) continue;
      const list = byAnchor.get(aid) || [];
      const hasDraft = inlineDraft?.anchorId === aid;
      slot.innerHTML = `${list.map(renderThreadHtml).join("")}${hasDraft ? renderComposerHtml(inlineDraft) : ""}`;
      wireThreadContainer(slot, false);
      if (hasDraft) {
        slot.querySelectorAll("[data-comp-tag]").forEach((b) => {
          b.onclick = () => {
            inlineDraft.tag = b.dataset.compTag;
            slot.querySelectorAll("[data-comp-tag]").forEach((x) => x.classList.toggle("on", x === b));
          };
        });
        slot.querySelector("[data-comp-suggest]").onclick = () => {
          inlineDraft.showSuggest = !inlineDraft.showSuggest;
          slot.querySelector("#studio-inline-sug").style.display = inlineDraft.showSuggest ? "block" : "none";
        };
        slot.querySelector("[data-comp-cancel]").onclick = () => {
          inlineDraft = null;
          renderInlineSlots();
        };
        const submit = async () => {
          const body = slot.querySelector("#studio-inline-body").value.trim();
          if (!body) return;
          const sug = inlineDraft.showSuggest ? slot.querySelector("#studio-inline-sug").value : "";
          const res = await api("/api/thread", "POST", {
            kind: inlineDraft.kind,
            anchorId: inlineDraft.anchorId,
            anchorLabel: inlineDraft.anchorLabel,
            quote: inlineDraft.quote || "",
            suggestion: sug,
            tag: inlineDraft.tag,
            author,
            color: myColor,
            body,
          });
          inlineDraft = null;
          state.review = res.review;
          renderAll();
        };
        slot.querySelector("[data-comp-post]").onclick = submit;
        const ta = slot.querySelector("#studio-inline-body");
        ta.addEventListener("keydown", (e) => {
          if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
            e.preventDefault();
            submit();
          } else if (e.key === "Escape") {
            inlineDraft = null;
            renderInlineSlots();
          }
        });
        if (focusInlineComposer) {
          focusInlineComposer = false;
          ta.focus();
        }
      }
    }
  }

  function closePinPopover() {
    pinDraft = null;
    activePinId = null;
    const pop = $("studio-pin-pop");
    if (pop) pop.style.display = "none";
  }

  function placeDocPopover(pop, docX, docY) {
    const w = Math.min(340, window.innerWidth - 24);
    const left = Math.max(12, Math.min(docX - w / 2, document.documentElement.clientWidth - w - 12));
    const top = Math.max(54, docY + 12);
    pop.style.left = `${left}px`;
    pop.style.top = `${top}px`;
  }

  function openPinComposer(ctx) {
    inlineDraft = null;
    renderInlineSlots();
    activePinId = null;
    pinDraft = { ...ctx, tag: "change" };
    const pop = $("studio-pin-pop");
    pop.style.display = "block";
    placeDocPopover(pop, ctx.docX, ctx.docY);
    pop.innerHTML = `<div class="studio-composer">
      <div class="studio-comp-top">
        <span class="studio-card-loc" style="max-width:210px">${esc(ctx.anchorLabel)}</span>
        <button type="button" class="studio-btn ghost sm" id="pin-x">${ICONS.close}</button>
      </div>
      <div class="studio-seg" style="margin-bottom:8px">
        ${TAGS.map((tg) => `<button type="button" class="studio-seg-btn ${tg.id === "change" ? "on" : ""}" data-ptag="${tg.id}">${tg.label}</button>`).join("")}
      </div>
      <textarea id="pin-body" class="studio-textarea" placeholder="Pin note... (Cmd/Ctrl+Enter)"></textarea>
      <div class="studio-comp-foot">
        <button type="button" class="studio-btn ghost sm" id="pin-cancel">Cancel</button>
        <button type="button" class="studio-btn primary sm" id="pin-post">Drop Pin</button>
      </div>
    </div>`;
    pop.querySelector("#pin-x").onclick = closePinPopover;
    pop.querySelector("#pin-cancel").onclick = closePinPopover;
    pop.querySelectorAll("[data-ptag]").forEach((b) => {
      b.onclick = () => {
        pinDraft.tag = b.dataset.ptag;
        pop.querySelectorAll("[data-ptag]").forEach((x) => x.classList.toggle("on", x === b));
      };
    });
    const post = async () => {
      const body = pop.querySelector("#pin-body").value.trim();
      if (!body) return;
      const res = await api("/api/thread", "POST", {
        kind: "pin",
        anchorId: pinDraft.anchorId,
        anchorLabel: pinDraft.anchorLabel,
        xPct: pinDraft.xPct,
        yPct: pinDraft.yPct,
        tag: pinDraft.tag,
        author,
        color: myColor,
        body,
      });
      setPinMode(false);
      closePinPopover();
      state.review = res.review;
      renderAll();
    };
    pop.querySelector("#pin-post").onclick = post;
    const ta = pop.querySelector("#pin-body");
    ta.addEventListener("keydown", (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
        e.preventDefault();
        post();
      }
    });
    ta.focus();
  }

  function openPinThread(tid) {
    const t = state.review.threads.find((x) => x.id === tid);
    if (!t) return closePinPopover();
    activePinId = tid;
    pinDraft = null;
    const pop = $("studio-pin-pop");
    pop.style.display = "block";
    const pinEl = document.querySelector(`.studio-pin[data-tid="${tid}"]`);
    if (pinEl) {
      const r = pinEl.getBoundingClientRect();
      placeDocPopover(pop, r.left + r.width / 2 + window.scrollX, r.bottom + window.scrollY);
    }
    pop.innerHTML = renderThreadHtml(t);
    wireThreadContainer(pop, true);
  }

  function renderPins() {
    const layer = $("studio-pins");
    const layerRect = layer.getBoundingClientRect();
    layer.innerHTML = "";
    document.querySelectorAll(".has-threads").forEach((b) => b.classList.remove("has-threads"));

    for (const t of state.review.threads) {
      const target = document.querySelector(`[data-anchor-id="${CSS.escape(t.anchorId)}"]`);
      if (!target) continue;
      const badgeBtn =
        target.querySelector(":scope > .studio-add-btn") ||
        target.querySelector(":scope > td:first-child > .studio-add-btn") ||
        target.querySelector(":scope > .studio-line-add");
      badgeBtn?.classList.add("has-threads");
      if (t.kind !== "pin" || t.xPct == null || t.yPct == null) continue;
      const rect = target.getBoundingClientRect();
      const pin = document.createElement("button");
      pin.type = "button";
      pin.dataset.tid = t.id;
      pin.className = `studio-pin tag-${t.tag || "change"} ${t.resolved ? "resolved" : ""}`;
      pin.textContent = String(t.number);
      pin.style.left = `${rect.left - layerRect.left + (t.xPct / 100) * rect.width}px`;
      pin.style.top = `${rect.top - layerRect.top + (t.yPct / 100) * rect.height}px`;
      pin.title = `#${t.number} ${t.anchorLabel}`;
      pin.onclick = (e) => {
        e.stopPropagation();
        if (activePinId === t.id) closePinPopover();
        else openPinThread(t.id);
      };
      layer.appendChild(pin);
    }
  }

  function renderBarAndRail() {
    const r = state.review;
    const st = $("studio-status");
    st.className = `studio-status-wrap ${r.status || "in_review"}`;
    $("studio-status-txt").textContent = STATUS_LABEL[r.status] || r.status;
    $("studio-rev").textContent = `rev ${r.revision || 1}`;
    $("studio-me-txt").textContent = author;

    const totalOq = document.querySelectorAll(".open-question[data-qid]").length;
    const oqProg = $("studio-oq-prog");
    if (totalOq > 0) {
      const answered = Object.keys(r.decisions || {}).filter((k) => r.decisions[k]?.choice).length;
      oqProg.style.display = "inline-flex";
      oqProg.textContent = `${answered}/${totalOq} decided`;
      oqProg.classList.toggle("all-done", answered >= totalOq);
    } else {
      oqProg.style.display = "none";
    }

    const openCount = r.threads.filter((t) => !t.resolved).length;
    $("studio-rail-cnt").textContent = String(openCount);

    $("studio-peers").innerHTML = state.peers
      .map((p) => `<span class="studio-dot" style="background:${esc(p.color)}" title="${esc(p.name)}">${esc(p.name[0]?.toUpperCase() || "?")}</span>`)
      .join("");

    const docBadge = document.querySelector("body > header .badge");
    if (docBadge) {
      if (r.status === "approved") {
        docBadge.className = "badge ok";
        docBadge.textContent = "Approved";
      } else if (r.status === "changes_requested") {
        docBadge.className = "badge open";
        docBadge.textContent = "Changes Requested";
      } else {
        docBadge.className = "badge";
        docBadge.textContent = "Draft";
      }
    }

    const finBtn = $("studio-finish-btn");
    if (r.status === "approved") {
      finBtn.className = "studio-btn ok";
      finBtn.textContent = "✓ Approved ▾";
      document.title = `✓ Approved · ${baseTitle}`;
    } else if (r.status === "changes_requested") {
      finBtn.className = "studio-btn warn";
      finBtn.textContent = "↺ Changes Sent ▾";
      document.title = `↺ Changes · ${baseTitle}`;
    } else {
      finBtn.className = "studio-btn primary";
      finBtn.textContent = "Review ▾";
      document.title = baseTitle;
    }

    const verdict = $("studio-verdict");
    if (r.status === "approved" || r.status === "changes_requested") {
      const isApp = r.status === "approved";
      verdict.style.display = "flex";
      verdict.className = `studio-verdict ${r.status}`;
      verdict.innerHTML = `
        <div class="studio-verdict-info">
          <span class="studio-verdict-ico">${isApp ? ICONS.check : ICONS.undo}</span>
          <strong>${isApp ? "Plan approved — handed off to build" : "Changes requested — waiting for revised plan"}</strong>
          <span class="studio-verdict-sub">${isApp ? `Saved to ${esc(state.storeDir || ".loop")}/feedback.md` : `Keep this tab open; rev ${(r.revision || 1) + 1} loads automatically`}</span>
        </div>
        <div class="studio-bar-grp">
          ${isApp && state.hasLoopStatus ? '<a href="/loop-status" class="studio-btn ok sm link">Open Build Board →</a>' : ""}
          <button type="button" id="studio-reopen-btn" class="studio-btn ghost sm">Reopen</button>
        </div>`;
      verdict.querySelector("#studio-reopen-btn").onclick = async () => {
        const res = await api("/api/submit", "POST", { status: "in_review", author });
        state.review = res.review;
        renderAll();
      };
    } else {
      verdict.style.display = "none";
      verdict.innerHTML = "";
    }
    syncBarHeight();

    const list = $("studio-rail-list");
    const filtered = r.threads.filter((t) =>
      railFilter === "open" ? !t.resolved : railFilter === "resolved" ? t.resolved : true,
    );
    list.innerHTML = filtered.length
      ? filtered
          .map(
            (t) => `<button type="button" class="studio-card ${t.resolved ? "resolved" : ""}" data-rail-tid="${esc(t.id)}">
              <div class="studio-card-top">
                <strong class="studio-num">#${t.number} · ${esc(t.tag)}</strong>
                <span class="studio-meta">${t.resolved ? "Resolved" : `${t.messages.length} msg`}</span>
              </div>
              <div class="studio-card-loc">${esc(t.anchorLabel)}</div>
              <div>${esc(t.messages[0]?.body || "").slice(0, 88)}</div>
            </button>`,
          )
          .join("")
      : `<p style="color:var(--mut);font-size:13px;margin:4px 0">No ${railFilter} threads. Hover any block or code line to click <b>+</b>, or press <b>C</b> to pin a diagram.</p>`;

    list.querySelectorAll("[data-rail-tid]").forEach((card) => {
      card.onclick = () => {
        const t = r.threads.find((x) => x.id === card.dataset.railTid);
        if (!t) return;
        const el = document.querySelector(`[data-anchor-id="${CSS.escape(t.anchorId)}"]`);
        if (el) {
          el.scrollIntoView({ behavior: "smooth", block: "center" });
          el.classList.add("studio-flash");
          setTimeout(() => el.classList.remove("studio-flash"), 1200);
        }
        if (t.kind === "pin") setTimeout(() => openPinThread(t.id), 220);
        else if (t.resolved) {
          expandedResolved.add(t.id);
          renderInlineSlots();
        }
      };
    });
  }

  function renderAll() {
    renderBarAndRail();
    syncOpenQuestions();
    renderInlineSlots();
    renderPins();
  }

  function wireEvents() {
    $("studio-pin-btn").onclick = () => setPinMode(!pinMode);
    $("studio-rail-btn").onclick = () => {
      railOpen = !railOpen;
      $("studio-rail").classList.toggle("open", railOpen);
    };
    $("studio-rail-close").onclick = () => {
      railOpen = false;
      $("studio-rail").classList.remove("open");
    };
    $("studio-me-btn").onclick = () => {
      const next = prompt("Reviewer display name:", author);
      if (next?.trim()) {
        author = next.trim().slice(0, 32);
        localStorage.setItem("studio_author", author);
        renderBarAndRail();
        connectSSE();
      }
    };
    $("studio-finish-btn").onclick = (e) => {
      e.stopPropagation();
      const pop = $("studio-submit-pop");
      const open = pop.style.display === "block";
      pop.style.display = open ? "none" : "block";
      if (!open) $("studio-sub-note").value = state.review.summaryNote || "";
    };
    $("studio-sub-close").onclick = () => ($("studio-submit-pop").style.display = "none");
    $("studio-submit-pop")
      .querySelectorAll("[data-sub]")
      .forEach((b) => {
        b.onclick = async () => {
          const res = await api("/api/submit", "POST", {
            status: b.dataset.sub,
            summaryNote: $("studio-sub-note").value,
            author,
          });
          state.review = res.review;
          $("studio-submit-pop").style.display = "none";
          renderAll();
        };
      });
    $("studio-rail")
      .querySelectorAll("[data-tab]")
      .forEach((b) => {
        b.onclick = () => {
          railFilter = b.dataset.tab;
          $("studio-rail")
            .querySelectorAll("[data-tab]")
            .forEach((x) => x.classList.toggle("on", x === b));
          renderBarAndRail();
        };
      });

    document.addEventListener("keydown", (e) => {
      const typing = /^(INPUT|TEXTAREA)$/.test(document.activeElement?.tagName || "");
      if (e.key === "Escape") {
        setPinMode(false);
        closePinPopover();
        $("studio-submit-pop").style.display = "none";
        $("studio-sel-btn").style.display = "none";
      } else if (!typing && e.key.toLowerCase() === "c" && !e.metaKey && !e.ctrlKey) {
        setPinMode(!pinMode);
      }
    });

    document.addEventListener("mousedown", (e) => {
      if (!e.target.closest("#studio-pin-pop, .studio-pin")) closePinPopover();
      if (!e.target.closest("#studio-submit-pop, #studio-finish-btn")) $("studio-submit-pop").style.display = "none";
      if (!e.target.closest("#studio-sel-btn")) $("studio-sel-btn").style.display = "none";
    });

    document.addEventListener(
      "click",
      (e) => {
        if (e.target.closest(".studio-ui")) return;
        if (!pinMode && !e.altKey) return;
        e.preventDefault();
        e.stopPropagation();
        const svg = e.target.closest("svg");
        const anchorEl = svg || e.target.closest("[data-anchor-id]") || document.body;
        const rect = anchorEl.getBoundingClientRect();
        let label = anchorEl.dataset.anchorLabel || "Document";
        if (svg) {
          const groupText = e.target.closest("g")?.querySelector("text")?.textContent?.trim();
          if (groupText) label = `${label} · "${groupText.slice(0, 28)}"`;
        }
        const xPct = Math.max(0, Math.min(100, ((e.clientX - rect.left) / Math.max(1, rect.width)) * 100));
        const yPct = Math.max(0, Math.min(100, ((e.clientY - rect.top) / Math.max(1, rect.height)) * 100));
        openPinComposer({
          anchorId: anchorEl.dataset.anchorId || "doc",
          anchorLabel: label,
          xPct,
          yPct,
          docX: e.clientX + window.scrollX,
          docY: e.clientY + window.scrollY,
        });
      },
      true,
    );

    document.addEventListener("selectionchange", () => {
      const sel = window.getSelection();
      if (!sel || sel.toString().trim().length < 3) $("studio-sel-btn").style.display = "none";
    });

    document.addEventListener("mouseup", () => {
      if (pinMode) return;
      const sel = window.getSelection();
      const text = sel?.toString().trim() || "";
      const btn = $("studio-sel-btn");
      if (text.length < 3 || !sel.rangeCount || sel.anchorNode?.parentElement?.closest?.(".studio-ui")) {
        btn.style.display = "none";
        return;
      }
      const range = sel.getRangeAt(0);
      const r = range.getBoundingClientRect();
      const el = range.startContainer.nodeType === 3 ? range.startContainer.parentElement : range.startContainer;
      const anchorEl = el?.closest("[data-anchor-id]") || document.body;
      btn.style.display = "inline-flex";
      btn.style.left = `${Math.max(12, Math.min(r.left + window.scrollX, document.documentElement.clientWidth - 130))}px`;
      btn.style.top = `${Math.max(54, r.top + window.scrollY - 36)}px`;
      btn.onclick = (e) => {
        e.stopPropagation();
        btn.style.display = "none";
        window.getSelection()?.removeAllRanges();
        openInlineComposer({
          kind: "selection",
          anchorId: anchorEl.dataset.anchorId || "doc",
          anchorLabel: anchorEl.dataset.anchorLabel || "Selection",
          quote: text.slice(0, 180),
          suggestion: text,
        });
      };
    });

    window.addEventListener("resize", () => {
      syncBarHeight();
      renderPins();
    });
    document.querySelectorAll(".scroll").forEach((s) => s.addEventListener("scroll", renderPins, { passive: true }));

    let lastSent = 0;
    document.addEventListener("mousemove", (e) => {
      if (state.peers.length < 2) return;
      const now = Date.now();
      if (now - lastSent < 100) return;
      lastSent = now;
      const xPctDoc = (e.pageX / Math.max(1, document.documentElement.scrollWidth)) * 100;
      fetch("/api/cursor", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ clientId, name: author, color: myColor, xPctDoc, yY: e.pageY }),
      }).catch(() => {});
    });
  }

  let es;
  function connectSSE() {
    es?.close();
    const qs = new URLSearchParams({ clientId, name: author, color: myColor });
    es = new EventSource(`/api/events?${qs}`);
    es.addEventListener("peers", (ev) => {
      state.peers = JSON.parse(ev.data).peers || [];
      const activeIds = new Set(state.peers.map((p) => `cursor-${p.clientId}`));
      $("studio-cursors").querySelectorAll(".studio-peer-cursor").forEach((c) => {
        if (!activeIds.has(c.id)) c.remove();
      });
      renderBarAndRail();
    });
    es.addEventListener("review", (ev) => {
      state.review = JSON.parse(ev.data).review;
      renderAll();
    });
    es.addEventListener("submitted", (ev) => {
      state.review = JSON.parse(ev.data).review;
      renderAll();
    });
    es.addEventListener("cursor", (ev) => {
      const p = JSON.parse(ev.data);
      const wrap = $("studio-cursors");
      let el = document.getElementById(`cursor-${p.clientId}`);
      if (!el) {
        el = document.createElement("div");
        el.id = `cursor-${p.clientId}`;
        el.className = "studio-peer-cursor";
        el.innerHTML = `<svg width="16" height="16" viewBox="0 0 16 16"><path d="M1 1l5 13 2-5 5-2z" fill="${esc(p.color)}" stroke="#fff" stroke-width="1.2"/></svg><span class="studio-peer-label" style="background:${esc(p.color)}">${esc(p.name)}</span>`;
        wrap.appendChild(el);
      }
      el.style.left = `${(p.xPctDoc / 100) * document.documentElement.scrollWidth}px`;
      el.style.top = `${p.yY}px`;
    });
    es.addEventListener("plan_updated", async () => {
      try {
        const html = await (await fetch("/")).text();
        const doc = new DOMParser().parseFromString(html, "text/html");
        const ui = document.body.querySelector(":scope > .studio-ui");
        const nodes = [...doc.body.children].filter(
          (n) => !n.classList.contains("studio-ui") && !n.matches('link[href="/__studio.css"],script[src="/__studio.js"]'),
        );
        document.body.replaceChildren(...nodes);
        if (ui) document.body.appendChild(ui);
        anchorDocument();
        enhanceOpenQuestions();
        document.querySelectorAll(".scroll").forEach((s) => s.addEventListener("scroll", renderPins, { passive: true }));
        const fresh = await api("/api/state");
        state = { ...state, ...fresh };
        renderAll();
      } catch {
        location.reload();
      }
    });
  }

  async function init() {
    anchorDocument();
    enhanceOpenQuestions();
    mountUI();
    state = await api("/api/state");
    renderAll();
    connectSSE();
  }

  init();
})();
