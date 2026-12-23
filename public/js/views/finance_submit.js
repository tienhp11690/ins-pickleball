import { api } from '../api.js';
import {
  esc,
  readImageFileAsBase64,
  showToast,
  todayIso,
} from '../utils.js';

export async function renderFinanceSubmitView(container, ctx) {
  const { state, navigate, refreshBootstrap } = ctx;
  const me = state.me;

  if (!me) {
    container.innerHTML = `
      <div class="card empty-state">
        <h3>Vui lòng chọn hồ sơ thành viên</h3>
        <p class="text-sm">Bạn cần chọn hồ sơ của mình trước khi gửi xác nhận nộp quỹ hoặc ghi nhận khoản chi cá nhân.</p>
        <button class="btn btn-primary mt-12" id="sub-go-profiles">Chọn hồ sơ ngay</button>
      </div>
    `;
    document.getElementById('sub-go-profiles')?.addEventListener('click', () => navigate('#/login'));
    return;
  }

  let activeTab = state.financeSubmitTab || 'fund_income';
  let receiptPayload = null;

  const draw = () => {
    const isDeposit = activeTab === 'fund_income';
    container.innerHTML = `
      <div class="btn-row mb-12">
        <button class="btn btn-outline btn-sm" id="btn-back-finance">← Quay lại Quỹ & Thu chi</button>
      </div>

      <div class="card">
        <h2 style="margin:0 0 6px;font-size:20px;font-weight:800">Gửi giao dịch tài chính</h2>
        <p class="text-sm text-muted" style="margin:0 0 14px">Đang thao tác dưới hồ sơ: <strong>${esc(me.full_name)}</strong></p>

        <div class="tabs">
          <button class="tab-btn ${isDeposit ? 'active' : ''}" data-subtab="fund_income">💸 Xác nhận đã nộp quỹ</button>
          <button class="tab-btn ${!isDeposit ? 'active' : ''}" data-subtab="personal_expense">🧾 Ghi nhận khoản chi cá nhân</button>
        </div>

        ${
          isDeposit
            ? `<div class="callout callout-info text-xs mb-12">
                 Yêu cầu nộp quỹ sẽ có trạng thái <strong>Chờ xác nhận</strong> và chỉ được cộng vào số dư quỹ chính thức sau khi Admin đối soát và bấm Xác nhận.
               </div>`
            : `<div class="callout callout-warn text-xs mb-12">
                 Khoản chi bạn tự ghi nhận sẽ được gắn nhãn <strong>Do thành viên tự khai</strong> để tổng hợp chi tiêu theo từng người và <strong>không tự động làm thay đổi số dư quỹ chính thức</strong> cho đến khi Admin xác nhận.
               </div>`
        }

        <form id="member-finance-form" class="form-grid">
          <div class="form-grid form-grid-2">
            <div class="field">
              <label for="mf-amount">Số tiền (VNĐ) *</label>
              <input id="mf-amount" type="number" min="1000" step="1000" class="input" placeholder="${isDeposit ? 'VD: 500000' : 'VD: 120000'}" required />
            </div>
            <div class="field">
              <label for="mf-date">Ngày giao dịch *</label>
              <input id="mf-date" type="date" class="input" value="${todayIso()}" required />
            </div>
          </div>

          <div class="field">
            <label for="mf-desc">Nội dung *</label>
            <input id="mf-desc" class="input" placeholder="${
              isDeposit
                ? 'VD: Đóng quỹ cố định tháng này / Xé vé buổi Thứ 5'
                : 'VD: Mua nước suối & đá lạnh cho cả đội'
            }" required maxlength="240" />
          </div>

          <div class="field">
            <label for="mf-note">Ghi chú thêm</label>
            <textarea id="mf-note" class="textarea" placeholder="Thời gian chuyển khoản, số buổi, hoặc ghi chú cho Admin..." maxlength="500"></textarea>
          </div>

          <div class="field">
            <label for="mf-receipt">Ảnh minh chứng (chụp biên lai / hóa đơn — tùy chọn, tối đa 5MB)</label>
            <input id="mf-receipt" type="file" accept="image/png,image/jpeg,image/webp" class="input" />
            <span class="field-hint">Ảnh được lưu riêng tư trên máy chủ, chỉ bạn và Admin xem được.</span>
            <div id="mf-receipt-preview-box" class="mt-8" style="display:none"></div>
          </div>

          <div class="btn-row mt-8">
            <button type="submit" class="btn btn-primary" id="mf-submit-btn">
              ${isDeposit ? 'Gửi yêu cầu xác nhận nộp quỹ' : 'Lưu khoản chi cá nhân tự khai'}
            </button>
          </div>
        </form>
      </div>
    `;

    document.getElementById('btn-back-finance')?.addEventListener('click', () => navigate('#/finance'));

    container.querySelectorAll('[data-subtab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeTab = btn.dataset.subtab;
        state.financeSubmitTab = activeTab;
        receiptPayload = null;
        draw();
      });
    });

    document.getElementById('mf-receipt')?.addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      const previewBox = document.getElementById('mf-receipt-preview-box');
      if (!file) {
        receiptPayload = null;
        previewBox.style.display = 'none';
        return;
      }
      try {
        receiptPayload = await readImageFileAsBase64(file);
        previewBox.style.display = 'block';
        previewBox.innerHTML = `
          <div style="display:flex;flex-direction:column;gap:8px;align-items:flex-start">
            <img src="${receiptPayload.base64}" alt="Xem trước minh chứng" class="receipt-preview" />
            <button type="button" class="btn btn-outline btn-xs" id="btn-clear-receipt">Xóa ảnh đã chọn</button>
          </div>
        `;
        document.getElementById('btn-clear-receipt')?.addEventListener('click', () => {
          receiptPayload = null;
          document.getElementById('mf-receipt').value = '';
          previewBox.style.display = 'none';
        });
      } catch (err) {
        receiptPayload = null;
        e.target.value = '';
        showToast(err.message, 'error');
      }
    });

    document.getElementById('member-finance-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = document.getElementById('mf-submit-btn');
      btn.disabled = true;
      try {
        const res = await api.post('/finance/submissions', {
          type: activeTab,
          amount: Number(document.getElementById('mf-amount').value),
          transaction_date: document.getElementById('mf-date').value,
          description: document.getElementById('mf-desc').value.trim(),
          note: document.getElementById('mf-note').value.trim(),
          receipt_base64: receiptPayload?.base64 || '',
          receipt_name: receiptPayload?.name || '',
        });
        showToast(res.message, 'success', 4500);
        await refreshBootstrap();
        navigate('#/finance');
      } catch (err) {
        showToast(err.message, 'error');
        btn.disabled = false;
      }
    });
  };

  draw();
}
