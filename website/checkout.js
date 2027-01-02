// SwarVahak Auth, Account Modal & Private Direct UPI Checkout
// Mirrors BharatRig-Site and Udaan-visuals website:
// - Private UPI ID, payee name, and QR PNG are strictly served AFTER sign-in.
// - Authoritative prices come from D1 /api/plans and /api/orders/create.
// - 12-digit numeric UTR is globally replay-blocked and enters pending_review.

(() => {
  const state = {
    plans: [],
    selectedPlanId: "managed-wa-relay",
    user: null,
    orders: [],
    payConfig: {
      upiManualEnabled: true,
      upiConfigured: false,
      upiAutoVerifyEnabled: false,
      razorpayEnabled: false,
      upiId: null,
      payeeName: null,
      whatsapp: null,
    },
    activeOrder: null,
    authTab: "login",
    acctTab: "orders",
  };

  const esc = (s) =>
    String(s ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");

  async function req(url, opts = {}) {
    const res = await fetch(url, {
      credentials: "same-origin",
      headers: {
        ...(opts.body ? { "Content-Type": "application/json" } : {}),
        ...(opts.headers || {}),
      },
      ...opts,
    });
    const text = await res.text();
    let data = {};
    try {
      data = text ? JSON.parse(text) : {};
    } catch {
      data = { error: text || `HTTP ${res.status}` };
    }
    if (!res.ok) {
      const err = new Error(data.error || `Request failed (${res.status})`);
      err.status = res.status;
      throw err;
    }
    return data;
  }

  let toastTimer = null;
  function toast(msg, kind = "info") {
    let el = document.getElementById("sw-toast");
    if (!el) {
      el = document.createElement("div");
      el.id = "sw-toast";
      el.className = "sw-toast";
      document.body.appendChild(el);
    }
    el.textContent = msg;
    el.dataset.kind = kind;
    el.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove("show"), 3200);
  }

  function selectedPlan() {
    return (
      state.plans.find((p) => p.id === state.selectedPlanId) ||
      state.plans[0] || {
        id: "managed-wa-relay",
        title: "Managed WhatsApp Relay",
        billingLabel: "₹199/mo",
        shortLabel: "Managed WA Relay",
        summary: "24/7 away reply · no Mac",
        note: "24/7 hosted QR away auto-reply & scheduled follow-ups — no Mac left on.",
        priceInr: 199,
      }
    );
  }

  function statusBadge(status) {
    if (status === "paid") return `<span class="badge badge-emerald">Paid &amp; Verified</span>`;
    if (status === "pending_review") return `<span class="badge badge-amber">Pending Review</span>`;
    if (status === "rejected") return `<span class="badge badge-red">Rejected</span>`;
    return `<span class="badge badge-cyan">Awaiting UTR</span>`;
  }

  function renderNavAuth() {
    const label = state.user ? state.user.name.split(/\s+/)[0] : "Account";
    const desk = document.getElementById("nav-account-btn");
    const mob = document.getElementById("mobile-account-link");
    if (desk) {
      desk.textContent = state.user ? `● ${label}` : "Sign In";
      desk.classList.toggle("signed-in", Boolean(state.user));
    }
    if (mob) {
      mob.textContent = state.user ? `Account (${label})` : "Sign In / Account";
    }
  }

  function renderPlans() {
    const grid = document.getElementById("plan-grid");
    if (!grid || state.plans.length === 0) return;
    grid.innerHTML = state.plans
      .map((p) => {
        const active = p.id === state.selectedPlanId ? " active" : "";
        return `<button type="button" class="qp-btn${active}" data-plan-id="${esc(p.id)}">
          <strong>${esc(p.billingLabel)}</strong>
          <span>${esc(p.shortLabel)}</span>
          <small>${esc(p.summary)}</small>
        </button>`;
      })
      .join("");
    grid.querySelectorAll(".qp-btn[data-plan-id]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.selectedPlanId = btn.getAttribute("data-plan-id");
        // Reset active order if user switched to a different plan
        if (state.activeOrder && state.activeOrder.planId !== state.selectedPlanId) {
          state.activeOrder = null;
        }
        renderPlans();
        renderPayCard();
      });
    });
  }

  function renderPayCard() {
    const card = document.getElementById("qr-card");
    if (!card) return;
    const plan = selectedPlan();
    const locked = !state.user;

    if (locked) {
      card.innerHTML = `
        <div class="qr-preview-top"><b>● Protected QR</b><span>UPI · ₹0 Fee</span></div>
        <div class="qr-lock-box">
          <span class="qr-lock-icon" aria-hidden="true">🔒</span>
          <strong>Sign In to View UPI QR</strong>
          <span>Create a free account or log in to unlock the private UPI QR, UPI ID, and cross-device order tracking.</span>
        </div>
        <div class="qr-selected">
          <div class="qr-payee">${esc(plan.title)}</div>
          <div class="qr-price">${esc(plan.billingLabel)}</div>
          <div class="qr-note">${esc(plan.note)}</div>
        </div>
        <button type="button" class="btn btn-primary btn-sm" id="qr-signin-btn" style="width:100%;">Sign Up / Log In to Pay</button>
        <a class="btn btn-glass btn-sm" href="https://x.com/SwarVahak" target="_blank" rel="noopener noreferrer" style="width:100%;">Questions? DM @SwarVahak ↗</a>
      `;
      card.querySelector("#qr-signin-btn")?.addEventListener("click", () => openModal("signup"));
      return;
    }

    const upi = state.payConfig;
    const ord = state.activeOrder;
    const isPending = ord && ord.status === "pending_review";
    const isPaid = ord && ord.status === "paid";

    card.innerHTML = `
      <div class="qr-preview-top">
        <b style="color:var(--emerald);">● Unlocked for ${esc(state.user.name.split(/\s+/)[0])}</b>
        <span>UPI · ₹0 Fee</span>
      </div>
      ${
        upi.upiConfigured
          ? `<div class="qr-live-box">
               <img src="/api/payments/qr" alt="Authenticated Direct UPI QR code" width="220" height="220" />
               <div class="qr-live-meta">
                 <div class="qr-payee-name">${esc(upi.payeeName || "SwarVahak")}</div>
                 <div class="qr-upi-row">
                   <code id="qr-upi-text">${esc(upi.upiId)}</code>
                   <button type="button" class="copy-btn" id="qr-copy-upi">Copy</button>
                 </div>
                 <a class="qr-save-link" href="/api/payments/qr?full=1" download="SwarVahak-UPI-QR.png">↓ Save full QR image</a>
               </div>
             </div>`
          : `<div class="qr-lock-box">
               <strong>UPI Temporarily Unconfigured</strong>
               <span>Admin has not configured UPI credentials yet. Please try again shortly.</span>
             </div>`
      }
      <div class="qr-selected">
        <div class="qr-payee">${esc(plan.title)}</div>
        <div class="qr-price">${esc(plan.billingLabel)}</div>
        <div class="qr-note">${esc(plan.note)}</div>
      </div>

      ${
        isPaid
          ? `<div class="order-done-box">
               <div><strong>✓ Verified:</strong> <code>${esc(ord.orderRef)}</code></div>
               <div style="display:flex;gap:8px;margin-top:8px;flex-wrap:wrap;">
                 <a class="btn btn-primary btn-sm" href="${esc(ord.receiptViewUrl)}" target="_blank" rel="noopener">View Receipt</a>
                 <button type="button" class="btn btn-glass btn-sm" id="qr-new-order-btn">New Order</button>
               </div>
             </div>`
          : isPending
          ? `<div class="order-done-box amber">
               <div><strong>● Submitted for Review:</strong> <code>${esc(ord.orderRef)}</code></div>
               <div style="font-size:0.78rem;color:var(--muted);margin-top:4px;">UTR <code>${esc(ord.utr)}</code> is queued for verification.</div>
               <div style="display:flex;gap:8px;margin-top:8px;flex-wrap:wrap;">
                 <button type="button" class="btn btn-glass btn-sm" id="qr-view-orders-btn">Track Orders</button>
                 <button type="button" class="btn btn-glass btn-sm" id="qr-new-order-btn">New Order</button>
               </div>
             </div>`
          : ord
          ? `<form id="utr-form" class="utr-box" novalidate>
               <div class="utr-head">
                 <span>Order <code>${esc(ord.orderRef)}</code> · Pay <strong>₹${esc(ord.amount)}</strong></span>
               </div>
               <label class="field-lbl" style="margin-top:6px;">
                 <span>12-Digit Numeric UPI UTR / Ref ID</span>
                 <input id="utr-input" type="text" inputmode="numeric" maxlength="12" pattern="\\d{12}" placeholder="e.g. 412345678901" required autocomplete="off" />
               </label>
               <button type="submit" class="btn btn-primary btn-sm" id="utr-submit-btn" style="width:100%;margin-top:8px;">Submit 12-Digit UTR</button>
               <div id="utr-error" class="form-error" role="alert"></div>
             </form>`
          : `<label class="field-lbl">
               <span>Optional Note (city / OS / language)</span>
               <input id="order-note-input" type="text" maxlength="240" placeholder="e.g. iPhone 13 + Mac, Hindi/English" />
             </label>
             <button type="button" class="btn btn-primary btn-sm" id="create-order-btn" style="width:100%;">Create Order · Pay ${esc(plan.billingLabel)}</button>`
      }

      <div style="display:flex;gap:8px;">
        <button type="button" class="btn btn-glass btn-sm" id="qr-open-acct" style="flex:1;">My Orders (${state.orders.length})</button>
        ${
          upi.whatsapp
            ? `<a class="btn btn-glass btn-sm" href="https://wa.me/${encodeURIComponent(upi.whatsapp)}?text=${encodeURIComponent(`Hi SwarVahak, question about ${plan.title} (${plan.billingLabel})`)}" target="_blank" rel="noopener noreferrer">WhatsApp ↗</a>`
            : ""
        }
      </div>
    `;

    card.querySelector("#qr-copy-upi")?.addEventListener("click", async () => {
      if (!upi.upiId) return;
      try {
        await navigator.clipboard.writeText(upi.upiId);
        toast("UPI ID copied.", "ok");
      } catch {
        toast("Select and copy the UPI ID.", "err");
      }
    });

    card.querySelector("#qr-open-acct")?.addEventListener("click", () => openModal("orders"));
    card.querySelector("#qr-view-orders-btn")?.addEventListener("click", () => openModal("orders"));
    card.querySelector("#qr-new-order-btn")?.addEventListener("click", () => {
      state.activeOrder = null;
      renderPayCard();
    });

    card.querySelector("#create-order-btn")?.addEventListener("click", async (ev) => {
      const btn = ev.currentTarget;
      const note = (card.querySelector("#order-note-input")?.value || "").trim();
      btn.disabled = true;
      btn.textContent = "Creating order...";
      try {
        const res = await req("/api/orders/create", {
          method: "POST",
          body: JSON.stringify({ planId: plan.id, note: note || undefined }),
        });
        state.orders = res.orders || state.orders;
        state.activeOrder =
          state.orders.find((o) => o.id === res.orderId) || {
            id: res.orderId,
            orderRef: res.orderRef,
            planId: res.planId,
            amount: res.amountInr,
            status: "created",
          };
        renderPayCard();
        toast(`Order ${res.orderRef} created. Pay via UPI and enter the 12-digit UTR.`, "ok");
      } catch (e) {
        toast(e.message, "err");
        btn.disabled = false;
        btn.textContent = `Create Order · Pay ${plan.billingLabel}`;
      }
    });

    card.querySelector("#utr-form")?.addEventListener("submit", async (ev) => {
      ev.preventDefault();
      const inp = card.querySelector("#utr-input");
      const errEl = card.querySelector("#utr-error");
      const btn = card.querySelector("#utr-submit-btn");
      const utr = (inp?.value || "").replace(/\s+/g, "");
      if (!/^\d{12}$/.test(utr)) {
        if (errEl) errEl.textContent = "Enter the exact 12-digit numeric UPI UTR / Ref ID.";
        return;
      }
      if (errEl) errEl.textContent = "";
      btn.disabled = true;
      btn.textContent = "Submitting...";
      try {
        const res = await req("/api/orders/submit-utr", {
          method: "POST",
          body: JSON.stringify({ orderId: state.activeOrder.id, utr }),
        });
        state.orders = res.orders || state.orders;
        state.activeOrder = res.order;
        renderPayCard();
        toast("UTR submitted! Pending manual verification.", "ok");
      } catch (e) {
        if (errEl) errEl.textContent = e.message;
        btn.disabled = false;
        btn.textContent = "Submit 12-Digit UTR";
      }
    });
  }

  function renderModal() {
    const modal = document.getElementById("account-modal");
    const body = document.getElementById("account-modal-body");
    if (!modal || !body) return;

    if (!state.user) {
      const isSignup = state.authTab === "signup";
      body.innerHTML = `
        <div class="modal-head">
          <div>
            <span class="section-eyebrow" style="margin-bottom:2px;">SwarVahak Account</span>
            <h3>${isSignup ? "Create Free Account" : "Sign In"}</h3>
          </div>
          <button type="button" class="icon-btn" data-close-modal aria-label="Close">✕</button>
        </div>
        <div class="modal-tabs" role="tablist">
          <button type="button" class="mtab${!isSignup ? " active" : ""}" data-auth-tab="login">Log In</button>
          <button type="button" class="mtab${isSignup ? " active" : ""}" data-auth-tab="signup">Sign Up</button>
        </div>
        <form id="auth-form" class="modal-form">
          ${
            isSignup
              ? `<label class="field-lbl"><span>Full Name</span><input name="name" type="text" required minlength="2" maxlength="80" placeholder="Your name" /></label>`
              : ""
          }
          <label class="field-lbl"><span>Email</span><input name="email" type="email" required maxlength="120" placeholder="you@example.com" /></label>
          ${
            isSignup
              ? `<label class="field-lbl"><span>Phone / WhatsApp (Optional)</span><input name="phone" type="tel" maxlength="24" placeholder="+91 98..." /></label>`
              : ""
          }
          <label class="field-lbl"><span>Password${isSignup ? " (8+ chars)" : ""}</span><input name="password" type="password" required minlength="${isSignup ? 8 : 1}" maxlength="128" placeholder="••••••••" /></label>
          ${
            isSignup
              ? `<label class="chk-row"><input name="newsletter" type="checkbox" checked /><span>Notify me about firmware releases &amp; new plans</span></label>`
              : ""
          }
          <div id="auth-error" class="form-error" role="alert"></div>
          <button type="submit" class="btn btn-primary" style="width:100%;">${isSignup ? "Create Account & Unlock UPI" : "Log In & Unlock UPI"}</button>
        </form>
        <p style="font-size:0.76rem;color:var(--muted);margin:12px 0 0;text-align:center;">Secured with PBKDF2-SHA256 &amp; 30-day HttpOnly cookie. No trackers.</p>
      `;

      body.querySelectorAll("[data-auth-tab]").forEach((b) => {
        b.addEventListener("click", () => {
          state.authTab = b.getAttribute("data-auth-tab");
          renderModal();
        });
      });

      body.querySelector("#auth-form")?.addEventListener("submit", async (ev) => {
        ev.preventDefault();
        const form = ev.currentTarget;
        const fd = new FormData(form);
        const errEl = body.querySelector("#auth-error");
        const submitBtn = form.querySelector('button[type="submit"]');
        if (errEl) errEl.textContent = "";
        submitBtn.disabled = true;
        try {
          const payload = isSignup
            ? {
                name: fd.get("name"),
                email: fd.get("email"),
                phone: fd.get("phone") || undefined,
                password: fd.get("password"),
                newsletter: Boolean(fd.get("newsletter")),
              }
            : { email: fd.get("email"), password: fd.get("password") };
          const res = await req(isSignup ? "/api/auth/signup" : "/api/auth/login", {
            method: "POST",
            body: JSON.stringify(payload),
          });
          state.user = res.user;
          state.orders = res.orders || [];
          state.payConfig = await req("/api/payments/config");
          renderNavAuth();
          renderPayCard();
          toast(isSignup ? "Account created! Private UPI QR unlocked." : "Signed in!", "ok");
          closeModal();
          document.getElementById("pay-direct")?.scrollIntoView({ behavior: "smooth", block: "center" });
        } catch (e) {
          if (errEl) errEl.textContent = e.message;
          submitBtn.disabled = false;
        }
      });
    } else {
      const isOrders = state.acctTab !== "settings";
      const ordersHtml =
        state.orders.length === 0
          ? `<div class="empty-orders">No orders yet. Pick a plan below to create a Direct UPI order.</div>`
          : state.orders
              .map(
                (o) => `<div class="order-item">
                  <div class="order-top">
                    <div><strong>${esc(o.service)}</strong><div class="order-meta"><code>${esc(o.orderRef)}</code> · ${esc(o.createdAt)} · ₹${esc(o.amount)}</div></div>
                    ${statusBadge(o.status)}
                  </div>
                  ${o.utr ? `<div class="order-meta">UTR: <code>${esc(o.utr)}</code></div>` : ""}
                  <div class="order-actions">
                    <a class="btn btn-glass btn-sm" href="${esc(o.receiptViewUrl)}" target="_blank" rel="noopener">Receipt</a>
                    ${
                      o.status === "created"
                        ? `<button type="button" class="btn btn-primary btn-sm" data-resume-order="${esc(o.id)}">Enter 12-Digit UTR</button>`
                        : ""
                    }
                  </div>
                </div>`
              )
              .join("");

      body.innerHTML = `
        <div class="modal-head">
          <div>
            <span class="section-eyebrow" style="margin-bottom:2px;">Signed In</span>
            <h3>${esc(state.user.name)}</h3>
            <div style="font-size:0.8rem;color:var(--muted);">${esc(state.user.email)}${state.user.role === "admin" ? ` · <a href="/admin" style="color:var(--cyan-bright);">Admin Console →</a>` : ""}</div>
          </div>
          <button type="button" class="icon-btn" data-close-modal aria-label="Close">✕</button>
        </div>
        <div class="modal-tabs" role="tablist">
          <button type="button" class="mtab${isOrders ? " active" : ""}" data-acct-tab="orders">Orders (${state.orders.length})</button>
          <button type="button" class="mtab${!isOrders ? " active" : ""}" data-acct-tab="settings">Settings</button>
        </div>
        ${
          isOrders
            ? `<div class="orders-list">${ordersHtml}</div>`
            : `<div class="settings-box">
                 <label class="chk-row" style="margin-bottom:14px;">
                   <input id="pref-newsletter" type="checkbox" ${state.user.newsletter ? "checked" : ""} />
                   <span>Receive release &amp; plan updates</span>
                 </label>
                 <form id="pw-form" class="modal-form" style="border-top:1px solid var(--border);padding-top:14px;">
                   <label class="field-lbl"><span>Current Password</span><input name="currentPassword" type="password" required /></label>
                   <label class="field-lbl"><span>New Password (8+ chars)</span><input name="newPassword" type="password" minlength="8" maxlength="128" required /></label>
                   <div id="pw-msg" class="form-error" role="alert"></div>
                   <button type="submit" class="btn btn-glass btn-sm">Update Password</button>
                 </form>
                 <div style="display:flex;justify-content:space-between;margin-top:16px;border-top:1px solid var(--border);padding-top:14px;">
                   <a class="btn btn-glass btn-sm" href="/admin">Admin Console</a>
                   <button type="button" class="btn btn-glass btn-sm" id="logout-btn" style="color:#fda4af;border-color:rgba(244,63,94,0.35);">Log Out</button>
                 </div>
               </div>`
        }
      `;

      body.querySelectorAll("[data-acct-tab]").forEach((b) => {
        b.addEventListener("click", () => {
          state.acctTab = b.getAttribute("data-acct-tab");
          renderModal();
        });
      });

      body.querySelectorAll("[data-resume-order]").forEach((b) => {
        b.addEventListener("click", () => {
          const id = b.getAttribute("data-resume-order");
          const ord = state.orders.find((o) => o.id === id);
          if (ord) {
            state.activeOrder = ord;
            if (ord.planId) state.selectedPlanId = ord.planId;
            renderPlans();
            renderPayCard();
            closeModal();
            document.getElementById("pay-direct")?.scrollIntoView({ behavior: "smooth", block: "center" });
          }
        });
      });

      body.querySelector("#pref-newsletter")?.addEventListener("change", async (ev) => {
        try {
          const r = await req("/api/auth/preferences", {
            method: "POST",
            body: JSON.stringify({ newsletter: ev.target.checked }),
          });
          state.user = r.user;
          toast("Preference saved.", "ok");
        } catch (e) {
          toast(e.message, "err");
        }
      });

      body.querySelector("#pw-form")?.addEventListener("submit", async (ev) => {
        ev.preventDefault();
        const fd = new FormData(ev.currentTarget);
        const msg = body.querySelector("#pw-msg");
        try {
          await req("/api/auth/change-password", {
            method: "POST",
            body: JSON.stringify({
              currentPassword: fd.get("currentPassword"),
              newPassword: fd.get("newPassword"),
            }),
          });
          ev.currentTarget.reset();
          if (msg) {
            msg.style.color = "var(--emerald)";
            msg.textContent = "Password updated.";
          }
        } catch (e) {
          if (msg) {
            msg.style.color = "#fda4af";
            msg.textContent = e.message;
          }
        }
      });

      body.querySelector("#logout-btn")?.addEventListener("click", async () => {
        await req("/api/auth/logout", { method: "POST" }).catch(() => {});
        state.user = null;
        state.orders = [];
        state.activeOrder = null;
        state.payConfig = await req("/api/payments/config").catch(() => ({
          upiManualEnabled: true,
          upiConfigured: false,
          upiId: null,
          payeeName: null,
          whatsapp: null,
        }));
        renderNavAuth();
        renderPayCard();
        closeModal();
        toast("Signed out.", "info");
      });
    }

    body.querySelector("[data-close-modal]")?.addEventListener("click", closeModal);
  }

  function openModal(tab) {
    const modal = document.getElementById("account-modal");
    if (!modal) return;
    if (tab === "login" || tab === "signup") state.authTab = tab;
    if (tab === "orders" || tab === "settings") state.acctTab = tab;
    renderModal();
    modal.hidden = false;
    document.body.style.overflow = "hidden";
  }

  function closeModal() {
    const modal = document.getElementById("account-modal");
    if (!modal) return;
    modal.hidden = true;
    document.body.style.overflow = "";
  }

  async function init() {
    document.getElementById("nav-account-btn")?.addEventListener("click", () => {
      openModal(state.user ? "orders" : "login");
    });
    document.getElementById("mobile-account-link")?.addEventListener("click", (ev) => {
      ev.preventDefault();
      document.getElementById("mobile-drawer")?.classList.remove("open");
      openModal(state.user ? "orders" : "login");
    });
    document.getElementById("account-modal")?.addEventListener("click", (ev) => {
      if (ev.target.id === "account-modal") closeModal();
    });
    document.addEventListener("keydown", (ev) => {
      if (ev.key === "Escape") closeModal();
    });

    // Bind fallback buttons right away before API finishes
    document.querySelectorAll("#plan-grid .qp-btn[data-plan-id]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.selectedPlanId = btn.getAttribute("data-plan-id");
        document.querySelectorAll("#plan-grid .qp-btn").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        renderPayCard();
      });
    });

    const [plansRes, meRes, cfgRes] = await Promise.all([
      req("/api/plans").catch(() => ({ plans: [] })),
      req("/api/auth/me").catch(() => ({ user: null, orders: [] })),
      req("/api/payments/config").catch(() => state.payConfig),
    ]);

    if (Array.isArray(plansRes.plans) && plansRes.plans.length > 0) {
      state.plans = plansRes.plans;
      if (!state.plans.some((p) => p.id === state.selectedPlanId)) {
        state.selectedPlanId = state.plans[0].id;
      }
      renderPlans();
    }
    state.user = meRes.user || null;
    state.orders = meRes.orders || [];
    state.payConfig = cfgRes || state.payConfig;

    // Resume latest unpaid order for convenience
    const openOrd = state.orders.find((o) => o.status === "created");
    if (openOrd) {
      state.activeOrder = openOrd;
      if (openOrd.planId) {
        state.selectedPlanId = openOrd.planId;
        renderPlans();
      }
    }

    renderNavAuth();
    renderPayCard();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
