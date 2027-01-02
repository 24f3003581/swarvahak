(() => {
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
      },
      ...opts,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(data.error || `HTTP ${res.status}`);
      err.status = res.status;
      throw err;
    }
    return data;
  }

  function statusBadge(s) {
    if (s === "paid") return `<span class="badge badge-emerald">paid</span>`;
    if (s === "pending_review") return `<span class="badge badge-amber">pending_review</span>`;
    if (s === "rejected") return `<span class="badge badge-red">rejected</span>`;
    return `<span class="badge badge-cyan">${esc(s)}</span>`;
  }

  function fmtDate(ts) {
    if (!ts) return "—";
    return new Date(ts * 1000).toLocaleString("en-IN", {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone: "Asia/Kolkata",
    });
  }

  const root = document.getElementById("admin-root");

  function renderLogin(errMsg = "") {
    root.innerHTML = `
      <div class="glass adm-login">
        <span class="section-eyebrow">Protected Console</span>
        <h2 style="margin:6px 0 8px;">Admin Sign In</h2>
        <p style="font-size:0.86rem;color:var(--muted);margin:0 0 16px;">Enter your <code>ADMIN_KEY</code> or sign in on the main site with a <code>role = 'admin'</code> account.</p>
        <form id="adm-login-form" class="modal-form">
          <label class="field-lbl">
            <span>Admin Key</span>
            <input name="adminKey" type="password" required autocomplete="off" placeholder="••••••••" />
          </label>
          ${errMsg ? `<div class="form-error">${esc(errMsg)}</div>` : ""}
          <button type="submit" class="btn btn-primary" style="width:100%;">Unlock Admin Console</button>
        </form>
      </div>
    `;
    root.querySelector("#adm-login-form")?.addEventListener("submit", async (ev) => {
      ev.preventDefault();
      const fd = new FormData(ev.currentTarget);
      try {
        await req("/api/admin/orders", {
          method: "POST",
          body: JSON.stringify({ action: "login", adminKey: fd.get("adminKey") }),
        });
        loadDashboard();
      } catch (e) {
        renderLogin(e.message);
      }
    });
  }

  async function loadDashboard() {
    let data;
    try {
      data = await req("/api/admin/orders");
    } catch (e) {
      if (e.status === 401) return renderLogin();
      root.innerHTML = `<div class="glass adm-login"><strong>Error:</strong> ${esc(e.message)}</div>`;
      return;
    }

    const { stats, orders, users, plans } = data;
    root.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;">
        <div>
          <span class="section-eyebrow">SwarVahak Ledger</span>
          <h1 style="margin:4px 0 0;font-size:1.85rem;">Direct UPI Orders &amp; Users</h1>
        </div>
        <div style="display:flex;gap:8px;">
          <button type="button" class="btn btn-glass btn-sm" id="adm-refresh">↻ Refresh</button>
          <button type="button" class="btn btn-glass btn-sm" id="adm-logout">Log Out</button>
        </div>
      </div>

      <div class="adm-kpis">
        <div class="glass adm-kpi"><strong>${stats.pendingCount}</strong><span>Pending UTR Review</span></div>
        <div class="glass adm-kpi"><strong>${stats.paidCount}</strong><span>Paid Orders</span></div>
        <div class="glass adm-kpi"><strong>₹${stats.paidRevenue}</strong><span>Verified Revenue</span></div>
        <div class="glass adm-kpi"><strong>${stats.totalUsers}</strong><span>Users (${stats.subscribers} Subscribed)</span></div>
      </div>

      <section class="glass" style="padding:20px;margin-bottom:20px;">
        <h2 style="margin:0 0 6px;font-size:1.15rem;">Orders (${orders.length})</h2>
        <div class="adm-table-wrap">
          <table class="adm-table">
            <thead>
              <tr><th>Order</th><th>Buyer</th><th>Plan</th><th>Amount</th><th>12-Digit UTR</th><th>Status</th><th>Action</th></tr>
            </thead>
            <tbody>
              ${
                orders.length === 0
                  ? `<tr><td colspan="7" style="color:var(--muted);">No orders yet.</td></tr>`
                  : orders
                      .map(
                        (o) => `<tr>
                          <td><code>${esc(o.order_ref)}</code><div style="font-size:0.74rem;color:var(--muted);">${esc(fmtDate(o.created_at))}</div></td>
                          <td><strong>${esc(o.buyer_name)}</strong><div style="font-size:0.76rem;color:var(--muted);">${esc(o.buyer_email)}${o.buyer_phone ? `<br/>${esc(o.buyer_phone)}` : ""}</div></td>
                          <td>${esc(o.service_title)}${o.buyer_note ? `<div style="font-size:0.75rem;color:var(--cyan-bright);margin-top:3px;">Note: ${esc(o.buyer_note)}</div>` : ""}</td>
                          <td style="font-family:var(--mono);">₹${esc(o.amount_inr)}</td>
                          <td><code>${esc(o.utr || "—")}</code></td>
                          <td>${statusBadge(o.status)}</td>
                          <td style="white-space:nowrap;">
                            ${
                              o.status === "pending_review"
                                ? `<button type="button" class="btn btn-primary btn-sm" data-approve="${esc(o.id)}">Approve</button>
                                   <button type="button" class="btn btn-glass btn-sm" data-reject="${esc(o.id)}">Reject</button>`
                                : `<a class="btn btn-glass btn-sm" href="/api/orders/${encodeURIComponent(o.id)}/receipt" target="_blank" rel="noopener">Receipt</a>`
                            }
                          </td>
                        </tr>`
                      )
                      .join("")
              }
            </tbody>
          </table>
        </div>
      </section>

      <div class="grid-2">
        <section class="glass" style="padding:20px;">
          <h2 style="margin:0 0 6px;font-size:1.1rem;">Users (${users.length})</h2>
          <div class="adm-table-wrap">
            <table class="adm-table">
              <thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Joined</th></tr></thead>
              <tbody>
                ${users.map((u) => `<tr><td>${esc(u.name)}</td><td>${esc(u.email)}</td><td><code>${esc(u.role)}</code></td><td style="font-size:0.76rem;color:var(--muted);">${esc(fmtDate(u.created_at))}</td></tr>`).join("")}
              </tbody>
            </table>
          </div>
        </section>

        <section class="glass" style="padding:20px;">
          <h2 style="margin:0 0 6px;font-size:1.1rem;">D1 Plans (${plans.length})</h2>
          <div class="adm-table-wrap">
            <table class="adm-table">
              <thead><tr><th>Code</th><th>Title</th><th>Price</th><th>State</th></tr></thead>
              <tbody>
                ${plans.map((p) => `<tr><td><code>${esc(p.code)}</code></td><td>${esc(p.title)}</td><td style="font-family:var(--mono);">${esc(p.billing_label)}</td><td><code>${esc(p.availability)}</code></td></tr>`).join("")}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    `;

    root.querySelector("#adm-refresh")?.addEventListener("click", loadDashboard);
    root.querySelector("#adm-logout")?.addEventListener("click", async () => {
      await req("/api/admin/orders", { method: "POST", body: JSON.stringify({ action: "logout" }) }).catch(() => {});
      renderLogin();
    });
    root.querySelectorAll("[data-approve]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        btn.disabled = true;
        try {
          await req("/api/admin/orders", {
            method: "POST",
            body: JSON.stringify({ action: "approve", orderId: btn.getAttribute("data-approve") }),
          });
          loadDashboard();
        } catch (e) {
          alert(e.message);
          btn.disabled = false;
        }
      });
    });
    root.querySelectorAll("[data-reject]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        btn.disabled = true;
        try {
          await req("/api/admin/orders", {
            method: "POST",
            body: JSON.stringify({ action: "reject", orderId: btn.getAttribute("data-reject") }),
          });
          loadDashboard();
        } catch (e) {
          alert(e.message);
          btn.disabled = false;
        }
      });
    });
  }

  loadDashboard();
})();
