import { api } from '../api.js';
import { renderAvatar } from '../avatars.js';
import { ICONS, renderEmptyCourtState, renderPickleballLoader } from '../illustrations.js';
import {
  copyToClipboard,
  esc,
  formatDateShort,
  formatDateTimeVi,
  formatMoney,
  getPlayerNickname,
  openModal,
  renderLabels,
  renderTxStatusBadge,
  renderTxTypeLabel,
} from '../utils.js';

export async function renderFinanceView(container, ctx) {
  const { state, navigate } = ctx;
  const f = state.financeFilter || { from: '', to: '', type: 'all', status: 'all', member_id: '' };
  state.financeFilter = f;

  container.innerHTML = renderPickleballLoader('Đang tải quỹ câu lạc bộ & khoản phải đóng...');

  const qs = new URLSearchParams();
  if (f.from) qs.set('from', f.from);
  if (f.to) qs.set('to', f.to);
  if (f.type && f.type !== 'all') qs.set('type', f.type);
  if (f.status && f.status !== 'all') qs.set('status', f.status);
  if (f.member_id) qs.set('member_id', f.member_id);

  let summary;
  let transactions = [];
  let collectionsData;
  let profiles = [];

  try {
    const [sumRes, txRes, colRes, profRes] = await Promise.all([
      api.get(`/finance/summary?${qs.toString()}`),
      api.get(`/finance/transactions?${qs.toString()}`),
      api.get('/finance/collections'),
      api.get('/profiles'),
    ]);
    summary = sumRes;
    transactions = txRes.transactions || [];
    collectionsData = colRes || {};
    profiles = profRes.profiles || [];
  } catch (err) {
    container.innerHTML = `<div class="callout callout-warn">${esc(err.message)}</div>`;
    return;
  }

  const bank = summary.bank || {};
  const me = state.me;
  const collections = collectionsData.collections || [];
  const myUnpaid = collectionsData.my_unpaid || [];
  const myUnpaidTotal = collectionsData.my_unpaid_total || 0;
  const myDues = collectionsData.my_dues || [];

  const suggestedMemo = (bank.transfer_note_template || 'TCB PB [Ten] Dong quy').replace(
    '[Ten]',
    me ? me.nickname || me.full_name : 'HoTen'
  );
  const qrSrc = bank.qr_url ? api.getMediaUrl(bank.qr_url) : null;

  container.innerHTML = `
    <div class="section-header" style="margin-top:0">
      <div>
        <h2>Quỹ câu lạc bộ & Thu chi</h2>
        <p class="text-sm text-muted" style="margin:3px 0 0">Admin tạo khoản cần thu và xác nhận từng người đã nộp để cập nhật trực tiếp vào tổng kết thu chi.</p>
      </div>
      <div class="btn-row">
        ${me?.role === 'admin' ? `<button class="btn btn-court btn-sm" id="btn-go-admin-finance">${ICONS.shield} Quản lý khoản phải thu (Admin)</button>` : ''}
      </div>
    </div>

    ${
      me
        ? myUnpaid.length > 0
          ? `
            <div class="card mb-12" style="border-color:#fdba74;background:linear-gradient(180deg,#fff7ed 0%,#ffffff 70%)">
              <div class="card-header">
                <div>
                  <h3 class="card-title" style="color:#c2410c">🔔 Khoản bạn cần thanh toán (${myUnpaid.length})</h3>
                  <p class="text-xs text-muted" style="margin:3px 0 0">Chuyển khoản theo QR bên dưới, sau đó Admin sẽ xác nhận trực tiếp trên danh sách phải thu.</p>
                </div>
                <span class="badge badge-full" style="font-size:13px;padding:6px 12px">Tổng cần đóng: ${formatMoney(myUnpaidTotal)}</span>
              </div>
              <div class="list-stack">
                ${myUnpaid
                  .map((d) => {
                    const memo = `TCB PB ${me.nickname || me.full_name} ${d.collection_title}`.slice(0, 60);
                    return `
                      <div class="list-row" style="border-color:#fed7aa;background:#ffffff">
                        <div>
                          <div class="fw-700">${esc(d.collection_title)}</div>
                          <div class="text-xs text-muted">
                            ${d.due_date ? `Hạn đóng: <strong>${esc(formatDateShort(d.due_date))}</strong> • ` : ''}
                            ${esc(d.collection_note || 'Chuyển khoản theo QR quỹ bên dưới')}
                          </div>
                        </div>
                        <div class="btn-row">
                          <strong style="color:#c2410c;font-size:15px">${formatMoney(d.amount)}</strong>
                          <button type="button" class="btn btn-outline btn-xs" data-copy-due-memo="${esc(memo)}">Copy nội dung CK</button>
                        </div>
                      </div>
                    `;
                  })
                  .join('')}
              </div>
            </div>
          `
          : `<div class="callout callout-success mb-12">
               ✅ <span>Tuyệt vời <strong>${esc(me.nickname || me.full_name)}</strong>! Bạn không có khoản quỹ nào chưa thanh toán.${
                 myDues.length > 0 ? ` (Đã hoàn thành ${myDues.filter((d) => d.status === 'paid').length} đợt thu quỹ)` : ''
               }</span>
             </div>`
        : `<div class="callout callout-info mb-12" style="justify-content:space-between;align-items:center;flex-wrap:wrap">
             <span>👤 Chọn hồ sơ của bạn để kiểm tra nhanh các khoản quỹ cần thanh toán.</span>
             <button class="btn btn-court btn-xs" id="fin-go-profile">Chọn hồ sơ</button>
           </div>`
    }

    <div class="kpi-grid">
      <div class="kpi-card">
        <div class="kpi-label">Số dư quỹ chính thức</div>
        <div class="kpi-val ${summary.official_balance >= 0 ? 'positive' : 'negative'}">${formatMoney(summary.official_balance)}</div>
        <div class="kpi-sub">Phản ánh từ giao dịch đã xác nhận</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Tổng thu đã xác nhận</div>
        <div class="kpi-val positive">+${formatMoney(summary.official_total_income)}</div>
        <div class="kpi-sub">Theo bộ lọc: ${formatMoney(summary.filtered?.total_income || 0)}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Tổng chi từ quỹ</div>
        <div class="kpi-val negative">-${formatMoney(summary.official_total_expense)}</div>
        <div class="kpi-sub">Theo bộ lọc: ${formatMoney(summary.filtered?.total_expense || 0)}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Đợt thu đang mở</div>
        <div class="kpi-val warning">${collections.filter((c) => c.status === 'open').length} đợt</div>
        <div class="kpi-sub">Tổng lượt chưa nộp: ${collections.filter((c) => c.status === 'open').reduce((a, b) => a + (b.unpaid_count || 0), 0)}</div>
      </div>
    </div>

    <div class="card">
      <div class="card-header">
        <h3 class="card-title">💳 QR & Thông tin chuyển khoản đóng quỹ</h3>
      </div>
      <div class="qr-card">
        <div class="qr-frame">
          ${
            qrSrc
              ? `<img src="${esc(qrSrc)}" alt="Mã QR nhận đóng quỹ CLB Pickleball" />`
              : `<div class="empty-state" style="padding:20px"><p class="text-xs">Chưa tải lên ảnh QR</p></div>`
          }
        </div>
        <div class="bank-info-list">
          <div class="bank-row">
            <div>
              <div class="bank-row-label">Ngân hàng</div>
              <div class="bank-row-val">${esc(bank.bank_name || 'Chưa cấu hình')}</div>
            </div>
          </div>
          <div class="bank-row">
            <div>
              <div class="bank-row-label">Chủ tài khoản</div>
              <div class="bank-row-val">${esc(bank.account_holder || 'Chưa cấu hình')}</div>
            </div>
          </div>
          <div class="bank-row">
            <div>
              <div class="bank-row-label">Số tài khoản</div>
              <div class="bank-row-val">${esc(bank.account_number || 'Chưa cấu hình')}</div>
            </div>
            ${
              bank.account_number
                ? `<button class="btn btn-outline btn-xs" id="btn-copy-stk">Sao chép STK</button>`
                : ''
            }
          </div>
          <div class="bank-row">
            <div>
              <div class="bank-row-label">Nội dung chuyển khoản gợi ý</div>
              <div class="bank-row-val">${esc(suggestedMemo)}</div>
            </div>
            <button class="btn btn-outline btn-xs" id="btn-copy-memo">Sao chép nội dung</button>
          </div>
        </div>
      </div>
    </div>

    ${
      collections.length > 0
        ? `
          <div class="card mt-16">
            <div class="card-header">
              <h3 class="card-title">📌 Tiến độ các đợt thu quỹ (${collections.length})</h3>
            </div>
            <div class="list-stack">
              ${collections
                .map((c) => {
                  const pct = Math.min(100, Math.round(((c.paid_count || 0) / Math.max(1, c.total_count || 1)) * 100));
                  return `
                    <div class="card" style="padding:14px;background:var(--bg)">
                      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
                        <div>
                          <div class="fw-700">${esc(c.title)} <span class="badge ${c.status === 'open' ? 'badge-open' : 'badge-closed'}">${c.status === 'open' ? 'Đang thu' : 'Đã đóng'}</span></div>
                          <div class="text-xs text-muted">Mức thu: ${formatMoney(c.amount_per_member)}/người • Đã nộp: <strong>${c.paid_count}/${c.total_count}</strong> (${formatMoney(c.collected_amount)}/${formatMoney(c.expected_amount)})</div>
                        </div>
                      </div>
                      <div class="slot-bar mt-8 mb-12"><div class="slot-bar-fill" style="width:${pct}%"></div></div>
                      <div class="roster-chips">
                        ${(c.items || [])
                          .map(
                            (it) => `
                            <span class="roster-chip" style="${
                              it.status === 'paid'
                                ? 'background:var(--court-soft);border-color:var(--court-border)'
                                : 'background:#fff7ed;border-color:#fed7aa'
                            }">
                              ${renderAvatar(it.avatar_id, 'avatar-xs')}
                              <span>${esc(getPlayerNickname(it))}</span>
                              <span style="font-size:11px;font-weight:800;color:${it.status === 'paid' ? 'var(--court-dark)' : '#c2410c'}">
                                ${it.status === 'paid' ? '✓' : '• Chưa'}
                              </span>
                            </span>
                          `
                          )
                          .join('')}
                      </div>
                    </div>
                  `;
                })
                .join('')}
            </div>
          </div>
        `
        : ''
    }

    <div class="card mt-16">
      <div class="card-header">
        <h3 class="card-title">🔎 Bộ lọc lịch sử thu chi</h3>
        <button class="btn btn-soft btn-xs" id="btn-reset-filter">Xóa bộ lọc</button>
      </div>
      <form id="finance-filter-form" class="form-grid" style="grid-template-columns:repeat(auto-fit,minmax(160px,1fr))">
        <div class="field">
          <label>Từ ngày</label>
          <input type="date" id="ff-from" class="input" value="${esc(f.from)}" />
        </div>
        <div class="field">
          <label>Đến ngày</label>
          <input type="date" id="ff-to" class="input" value="${esc(f.to)}" />
        </div>
        <div class="field">
          <label>Loại giao dịch</label>
          <select id="ff-type" class="select">
            <option value="all" ${f.type === 'all' ? 'selected' : ''}>Tất cả loại</option>
            <option value="fund_income" ${f.type === 'fund_income' ? 'selected' : ''}>Thu quỹ</option>
            <option value="fund_expense" ${f.type === 'fund_expense' ? 'selected' : ''}>Chi từ quỹ</option>
          </select>
        </div>
        <div class="field">
          <label>Thành viên</label>
          <select id="ff-member" class="select">
            <option value="">Tất cả thành viên</option>
            ${profiles
              .map(
                (p) =>
                  `<option value="${p.id}" ${String(f.member_id) === String(p.id) ? 'selected' : ''}>${esc(p.full_name)}</option>`
              )
              .join('')}
          </select>
        </div>
        <div class="field" style="justify-content:flex-end">
          <button type="submit" class="btn btn-court">Áp dụng lọc</button>
        </div>
      </form>
    </div>

    <div class="card mt-16">
      <div class="card-header">
        <h3 class="card-title">📋 Tổng kết giao dịch thu chi (${transactions.length})</h3>
        <span class="text-xs text-muted">Bấm “Lịch sử” để xem ai xác nhận</span>
      </div>

      ${
        transactions.length === 0
          ? renderEmptyCourtState({
              title: 'Không có giao dịch nào khớp bộ lọc',
              subtitle: 'Thử xóa bộ lọc hoặc chọn khoảng thời gian rộng hơn nhé.',
            })
          : `<div class="list-stack">
              ${transactions
                .map((t) => {
                  const isIncome = t.type === 'fund_income';
                  const sign = isIncome ? '+' : '-';
                  const amtColor =
                    t.status === 'rejected'
                      ? 'var(--ink-muted)'
                      : isIncome
                      ? 'var(--court-dark)'
                      : 'var(--danger)';
                  return `
                    <div class="list-row" style="align-items:flex-start">
                      <div class="list-row-left" style="align-items:flex-start">
                        ${renderAvatar(t.member_avatar, 'avatar-sm')}
                        <div style="min-width:0">
                          <div class="fw-700">${esc(t.description)}</div>
                          <div class="text-xs text-muted">
                            ${esc(formatDateShort(t.transaction_date))} •
                            <strong>${esc(t.member_name)}</strong> •
                            ${esc(renderTxTypeLabel(t.type))}
                          </div>
                          ${t.note ? `<div class="text-xs text-muted">💬 ${esc(t.note)}</div>` : ''}
                          <div class="text-xs text-muted" style="margin-top:3px">
                            Xác nhận bởi: ${esc(t.reviewed_by_name || t.created_by_name)}
                          </div>
                        </div>
                      </div>
                      <div style="text-align:right;display:flex;flex-direction:column;align-items:flex-end;gap:5px">
                        <div class="fw-700" style="font-size:15px;color:${amtColor}">${sign}${formatMoney(t.amount)}</div>
                        ${renderTxStatusBadge(t.status)}
                        <button class="btn btn-soft btn-xs" data-view-history="${t.id}">🕒 Lịch sử (${(t.history || []).length})</button>
                      </div>
                    </div>
                  `;
                })
                .join('')}
            </div>`
      }
    </div>

    <div class="card mt-16">
      <div class="card-header">
        <h3 class="card-title">👥 Tổng hợp đóng quỹ theo từng thành viên</h3>
      </div>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Thành viên</th>
              <th>Phân loại</th>
              <th>Tổng đã đóng (Đã XN)</th>
            </tr>
          </thead>
          <tbody>
            ${(summary.member_totals || [])
              .map(
                (m) => `
                <tr>
                  <td>
                    <div style="display:flex;align-items:center;gap:8px">
                      ${renderAvatar(m.avatar_id, 'avatar-xs')}
                      <span class="fw-700">${esc(m.full_name)}</span>
                    </div>
                  </td>
                  <td>${renderLabels(m.labels, true)}</td>
                  <td class="fw-700" style="color:var(--court-dark)">${formatMoney(m.confirmed_income)}</td>
                </tr>
              `
              )
              .join('')}
          </tbody>
        </table>
      </div>
    </div>
  `;

  document.getElementById('btn-go-admin-finance')?.addEventListener('click', () => navigate('#/admin?tab=finance'));
  document.getElementById('fin-go-profile')?.addEventListener('click', () => navigate('#/login'));

  document.getElementById('btn-copy-stk')?.addEventListener('click', () =>
    copyToClipboard(String(bank.account_number).replace(/\s+/g, ''), 'Đã sao chép số tài khoản!')
  );
  document.getElementById('btn-copy-memo')?.addEventListener('click', () =>
    copyToClipboard(suggestedMemo, 'Đã sao chép nội dung chuyển khoản gợi ý!')
  );
  container.querySelectorAll('[data-copy-due-memo]').forEach((btn) => {
    btn.addEventListener('click', () =>
      copyToClipboard(btn.dataset.copyDueMemo, 'Đã sao chép nội dung chuyển khoản!')
    );
  });

  document.getElementById('finance-filter-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    state.financeFilter = {
      from: document.getElementById('ff-from').value,
      to: document.getElementById('ff-to').value,
      type: document.getElementById('ff-type').value,
      status: 'all',
      member_id: document.getElementById('ff-member').value,
    };
    renderFinanceView(container, ctx);
  });

  document.getElementById('btn-reset-filter')?.addEventListener('click', () => {
    state.financeFilter = { from: '', to: '', type: 'all', status: 'all', member_id: '' };
    renderFinanceView(container, ctx);
  });

  container.querySelectorAll('[data-view-history]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const txId = Number(btn.dataset.viewHistory);
      const tx = transactions.find((t) => t.id === txId);
      if (!tx) return;
      openModal({
        title: `Lịch sử thay đổi • Giao dịch #${tx.id}`,
        bodyHtml: `
          <div class="mb-12">
            <div class="fw-700">${esc(tx.description)}</div>
            <div class="text-sm text-muted">${formatMoney(tx.amount)} • ${renderTxStatusBadge(tx.status)}</div>
          </div>
          <div class="list-stack">
            ${(tx.history || [])
              .map(
                (h) => `
                <div class="list-row">
                  <div>
                    <div class="fw-700">${esc(h.actor_name || 'Hệ thống')} • <span class="text-xs">${esc(h.action)}</span></div>
                    <div class="text-xs text-muted">${esc(h.note || '')}</div>
                  </div>
                  <span class="text-xs text-muted">${esc(formatDateTimeVi(h.created_at))}</span>
                </div>
              `
              )
              .join('')}
          </div>
        `,
      });
    });
  });
}
