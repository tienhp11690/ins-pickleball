import { ICONS } from './illustrations.js';
import { renderAvatar } from './avatars.js';

export function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function formatMoney(amount) {
  const num = Number(amount || 0);
  return new Intl.NumberFormat('vi-VN').format(num) + ' ₫';
}

const WEEKDAYS_VI = ['Chủ nhật', 'Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7'];

export function dayOfWeekName(dow) {
  // 1=Mon .. 7=Sun
  const map = { 1: 'Thứ 2', 2: 'Thứ 3', 3: 'Thứ 4', 4: 'Thứ 5', 5: 'Thứ 6', 6: 'Thứ 7', 7: 'Chủ nhật' };
  return map[Number(dow)] || `Thứ ${dow}`;
}

export function formatDateVi(isoDate) {
  if (!isoDate) return '';
  const parts = String(isoDate).slice(0, 10).split('-');
  if (parts.length !== 3) return isoDate;
  const d = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
  const wd = WEEKDAYS_VI[d.getDay()];
  return `${wd}, ${parts[2]}/${parts[1]}/${parts[0]}`;
}

export function formatDateShort(isoDate) {
  if (!isoDate) return '';
  const parts = String(isoDate).slice(0, 10).split('-');
  if (parts.length !== 3) return isoDate;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

export function formatDateTimeVi(isoStr) {
  if (!isoStr) return '';
  const d = new Date(isoStr);
  if (Number.isNaN(d.getTime())) return isoStr;
  return d.toLocaleString('vi-VN', {
    hour: '2-digit',
    minute: '2-digit',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}

export function todayIso() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function renderLabels(labels, alignLeft = true) {
  if (!labels || labels.length === 0) return '';
  return `<div class="labels-wrap ${alignLeft ? 'left' : ''}">
    ${labels
      .map(
        (l) =>
          `<span class="label-pill" style="color:${esc(l.color || '#059669')}">${esc(l.name)}</span>`
      )
      .join('')}
  </div>`;
}

export function renderEventStatusBadge(event) {
  if (event.status === 'cancelled') return '<span class="badge badge-cancelled">Đã hủy</span>';
  if (event.status === 'closed') return '<span class="badge badge-closed">Đã kết thúc</span>';
  if (event.is_full) return '<span class="badge badge-full">Đã đủ chỗ</span>';
  return '<span class="badge badge-open">Đang mở đăng ký</span>';
}

export function genderLabel(gender) {
  if (gender === 'female') return 'Nữ';
  if (gender === 'other') return 'Khác';
  return 'Nam';
}

export function genderSymbol(gender) {
  if (gender === 'female') return '♀';
  if (gender === 'other') return '•';
  return '♂';
}

export function genderIconSvg(gender) {
  if (gender === 'female') return ICONS.female;
  if (gender === 'other') return ICONS.genderOther;
  return ICONS.male;
}

export function renderGenderPill(gender) {
  if (gender === 'female') {
    return `<span class="gender-dot gender-female" title="Nữ">${ICONS.female} Nữ</span>`;
  }
  if (gender === 'other') {
    return `<span class="gender-dot gender-other" title="Khác">${ICONS.genderOther} Khác</span>`;
  }
  return `<span class="gender-dot gender-male" title="Nam">${ICONS.male} Nam</span>`;
}

export function renderAvatarWithGender(renderAvatarFn, avatarId, gender, sizeClass = 'avatar-md') {
  const gClass = gender === 'female' ? 'female' : gender === 'other' ? 'other' : 'male';
  const title = gender === 'female' ? 'Giới tính: Nữ' : gender === 'other' ? 'Giới tính: Khác' : 'Giới tính: Nam';
  return `
    <span class="avatar-gender-box">
      ${renderAvatarFn(avatarId, sizeClass)}
      <span class="avatar-gender-badge ${gClass}" title="${title}" aria-label="${title}">
        ${genderIconSvg(gender)}
      </span>
    </span>
  `;
}

export function renderGenderSummaryPills(ev) {
  const m = Number(ev.male_count || 0);
  const f = Number(ev.female_count || 0);
  const o = Number(ev.other_count || 0);
  return `
    <span class="gender-stat gender-male">${ICONS.male} ${m} Nam</span>
    <span class="gender-stat gender-female">${ICONS.female} ${f} Nữ</span>
    ${o > 0 ? `<span class="gender-stat gender-other">${o} Khác</span>` : ''}
  `;
}

export function renderLineupHighlight(ev) {
  const total = Number(ev.registered_count || 0);
  const max = Math.max(1, Number(ev.max_players || 1));
  const male = Number(ev.male_count || 0);
  const female = Number(ev.female_count || 0);
  const remaining = Math.max(0, Number(ev.remaining_slots ?? max - total));
  const pct = Math.min(100, Math.round((total / max) * 100));
  const barMood = ev.is_full ? 'full' : pct >= 75 ? 'almost' : '';

  return `
    <div class="lineup-highlight">
      <div class="lineup-highlight-head">
        <span class="lineup-highlight-title">${ICONS.users} Đội hình tham gia</span>
        <span class="lineup-highlight-slots ${ev.is_full ? 'is-full' : ''}">
          ${ev.is_full ? 'Đã đủ chỗ' : `Còn ${remaining} chỗ`}
        </span>
      </div>
      <div class="lineup-metrics">
        <div class="lineup-metric metric-total">
          <div class="lineup-metric-num">${total}<span class="lineup-metric-den">/${max}</span></div>
          <div class="lineup-metric-label">Tổng người</div>
        </div>
        <div class="lineup-metric metric-male">
          <div class="lineup-metric-num">${ICONS.male} ${male}</div>
          <div class="lineup-metric-label">Nam</div>
        </div>
        <div class="lineup-metric metric-female">
          <div class="lineup-metric-num">${ICONS.female} ${female}</div>
          <div class="lineup-metric-label">Nữ</div>
        </div>
      </div>
      <div class="slot-bar mt-8">
        <div class="slot-bar-fill ${barMood}" style="width:${pct}%"></div>
      </div>
    </div>
  `;
}

export function renderTxStatusBadge(status) {
  const map = {
    confirmed: '<span class="badge badge-confirmed">Đã xác nhận</span>',
    pending: '<span class="badge badge-pending">Chờ xác nhận</span>',
    rejected: '<span class="badge badge-rejected">Từ chối</span>',
    self_reported: '<span class="badge badge-self">Do thành viên tự khai</span>',
  };
  return map[status] || `<span class="badge">${esc(status)}</span>`;
}

export function renderTxTypeLabel(type) {
  const map = {
    fund_income: 'Thu quỹ',
    fund_expense: 'Chi từ quỹ',
    personal_expense: 'Chi cá nhân tự khai',
  };
  return map[type] || type;
}

export function showToast(message, type = 'info', duration = 3500) {
  const root = document.getElementById('toast-root');
  if (!root) return;
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  const icon = type === 'success' ? '🎉' : type === 'error' ? '⚠️' : '💬';
  el.innerHTML = `<span aria-hidden="true">${icon}</span><span>${esc(message)}</span>`;
  root.appendChild(el);
  setTimeout(() => {
    el.style.opacity = '0';
    el.style.transform = 'translateY(-6px)';
    setTimeout(() => el.remove(), 220);
  }, duration);
}

export function openModal({ title, bodyHtml, onMount }) {
  const root = document.getElementById('modal-root');
  root.innerHTML = `
    <div class="modal-backdrop" id="active-modal-backdrop">
      <div class="modal-dialog" role="dialog" aria-modal="true" aria-label="${esc(title)}">
        <div class="modal-head">
          <h3>${esc(title)}</h3>
          <button type="button" class="modal-close" id="active-modal-close" aria-label="Đóng">×</button>
        </div>
        <div id="active-modal-body">${bodyHtml}</div>
      </div>
    </div>
  `;
  const close = () => {
    root.innerHTML = '';
  };
  document.getElementById('active-modal-close')?.addEventListener('click', close);
  document.getElementById('active-modal-backdrop')?.addEventListener('click', (e) => {
    if (e.target.id === 'active-modal-backdrop') close();
  });
  if (onMount) {
    onMount(document.getElementById('active-modal-body'), close);
  }
  return close;
}

export async function copyToClipboard(text, successMsg = 'Đã sao chép vào bộ nhớ tạm!') {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
    } else {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
    }
    showToast(successMsg, 'success');
    return true;
  } catch {
    showToast('Không thể sao chép tự động, bạn hãy chọn và copy thủ công nhé.', 'error');
    return false;
  }
}

export async function shareInviteLink({ title, text, url }) {
  if (navigator.share) {
    try {
      await navigator.share({ title, text, url });
      return true;
    } catch (err) {
      if (err && err.name === 'AbortError') return false;
    }
  }
  return copyToClipboard(url, 'Đã sao chép liên kết lời mời! Dán vào Zalo/Teams để gửi nhé.');
}

export function readImageFileAsBase64(file) {
  return new Promise((resolve, reject) => {
    if (!file) return reject(new Error('Chưa chọn tệp ảnh.'));
    const allowed = ['image/png', 'image/jpeg', 'image/webp'];
    if (!allowed.includes(file.type)) {
      return reject(new Error('Chỉ chấp nhận ảnh định dạng PNG, JPG hoặc WEBP.'));
    }
    if (file.size > 5 * 1024 * 1024) {
      return reject(new Error('Ảnh vượt quá kích thước tối đa 5MB.'));
    }
    const reader = new FileReader();
    reader.onload = () => resolve({ base64: reader.result, name: file.name, type: file.type });
    reader.onerror = () => reject(new Error('Không thể đọc tệp ảnh.'));
    reader.readAsDataURL(file);
  });
}

export function getPlayerNickname(p) {
  const nick = String(p?.nickname || '').trim();
  if (nick && nick !== 'Khách mời') return nick;
  const full = String(p?.name || p?.full_name || '').trim();
  return full || 'Người chơi';
}

export function openPlayerPreviewModal(player) {
  const nick = getPlayerNickname(player);
  const fullName = player.full_name || player.name || nick;
  const dept = player.is_guest
    ? 'Khách mời / Định danh mới'
    : player.department || 'Bộ phận Giải pháp Bảo hiểm';
  const birthYear = player.birth_year ? String(player.birth_year) : 'Chưa cập nhật';

  openModal({
    title: 'Thông tin người chơi',
    bodyHtml: `
      <div style="display:flex;align-items:center;gap:14px;margin-bottom:16px">
        ${renderAvatarWithGender(renderAvatar, player.avatar_id || 'duck-paddle', player.gender, 'avatar-lg')}
        <div style="min-width:0;flex:1">
          <div style="display:flex;align-items:center;gap:7px;flex-wrap:wrap">
            <h3 style="margin:0;font-size:19px;font-weight:800">${esc(nick)}</h3>
            ${renderGenderPill(player.gender)}
            ${player.role === 'admin' ? '<span class="badge badge-admin">Admin</span>' : ''}
            ${player.is_guest ? '<span class="badge badge-guest">Khách mời</span>' : ''}
          </div>
          ${player.labels && player.labels.length ? `<div class="mt-8">${renderLabels(player.labels, true)}</div>` : ''}
        </div>
      </div>

      <div class="bank-info-list">
        <div class="bank-row">
          <div>
            <div class="bank-row-label">Họ tên thật</div>
            <div class="bank-row-val">${esc(fullName)}</div>
          </div>
        </div>
        <div class="bank-row">
          <div>
            <div class="bank-row-label">Đơn vị công tác</div>
            <div class="bank-row-val">${esc(dept)}</div>
          </div>
        </div>
        <div class="bank-row">
          <div>
            <div class="bank-row-label">Năm sinh</div>
            <div class="bank-row-val">${esc(birthYear)}</div>
          </div>
        </div>
        ${
          player.note
            ? `<div class="bank-row">
                 <div>
                   <div class="bank-row-label">Ghi chú buổi chơi</div>
                   <div class="bank-row-val" style="font-weight:600">${esc(player.note)}</div>
                 </div>
               </div>`
            : ''
        }
      </div>
    `,
  });
}

export function buildInviteUrl(token) {
  const base = `${window.location.origin}${window.location.pathname}`;
  return `${base}#/invite/${encodeURIComponent(token)}`;
}
