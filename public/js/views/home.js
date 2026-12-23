import { api } from '../api.js';
import { renderGameCourtLobby } from '../game_court.js';
import {
  ICONS,
  renderEmptyCourtState,
  renderPickleballLoader,
  triggerJoinCelebration,
} from '../illustrations.js';
import { openTwoStepJoinModal } from '../join_flow.js';
import {
  buildInviteUrl,
  copyToClipboard,
  esc,
  formatDateShort,
  formatDateVi,
  formatMoney,
  openModal,
  openPlayerPreviewModal,
  shareInviteLink,
  showToast,
} from '../utils.js';

export async function renderHomeView(container, ctx) {
  const { state, navigate, refreshBootstrap } = ctx;
  container.innerHTML = `<div class="game-lobby-wrap">${renderPickleballLoader('Đang mở sân Pickleball tuần này...')}</div>`;

  let upcomingList = [];
  let profiles = [];
  try {
    const [evRes, profRes] = await Promise.all([
      api.get('/events?scope=upcoming'),
      api.get('/profiles'),
    ]);
    upcomingList = (evRes.events || []).filter((e) => e.status === 'open');
    profiles = profRes.profiles || [];
  } catch (err) {
    container.innerHTML = `<div class="game-lobby-wrap"><div class="callout callout-warn">${esc(err.message)}</div></div>`;
    return;
  }

  const me = state.me;
  const isAdmin = me?.role === 'admin';
  const groupName = state.settings?.group_name || 'CLB Pickleball Giải pháp Bảo hiểm';

  if (upcomingList.length === 0) {
    const unpaidCount = state.me?.stats?.unpaid_dues_count || 0;
    const unpaidTotal = state.me?.stats?.unpaid_dues_total || 0;

    container.innerHTML = `
      <div class="game-lobby-wrap">
        ${
          unpaidCount > 0
            ? `<div class="callout callout-warn" style="justify-content:space-between;align-items:center;flex-wrap:wrap">
                 <span>💳 Bạn có <strong>${unpaidCount} khoản cần đóng quỹ</strong> (<strong>${formatMoney(unpaidTotal)}</strong>).</span>
                 <button type="button" class="btn btn-primary btn-xs" id="home-pay-dues-btn">Xem QR & thanh toán →</button>
               </div>`
            : ''
        }
        ${renderEmptyCourtState({
          title: 'Tuần này chưa có kèo Pickleball nào đang mở',
          subtitle: 'Mở menu góc trái để xem lịch sử sự kiện, quỹ câu lạc bộ hoặc liên hệ Admin tạo lịch mới.',
          actionHtml: `
            <div class="btn-row" style="justify-content:center">
              <button class="btn btn-outline btn-sm" id="home-empty-history">${ICONS.history} Xem lịch sử sự kiện</button>
              ${isAdmin ? `<button class="btn btn-court btn-sm" id="home-empty-admin">+ Tạo lịch ngay</button>` : ''}
            </div>
          `,
        })}
      </div>
    `;
    document.getElementById('home-empty-history')?.addEventListener('click', () => navigate('#/events'));
    document.getElementById('home-empty-admin')?.addEventListener('click', () => navigate('#/admin?tab=schedules'));
    return;
  }

  // Focus on this week's sessions (up to 4 nearest upcoming open events)
  const weekSessions = upcomingList.slice(0, 4);
  let selectedEventId =
    state.homeSelectedEventId && weekSessions.some((e) => e.id === state.homeSelectedEventId)
      ? state.homeSelectedEventId
      : weekSessions[0].id;
  let lastJoinedName = '';

  const loadAndDraw = async () => {
    state.homeSelectedEventId = selectedEventId;
    let currentEv;
    try {
      const detailRes = await api.get(`/events/${selectedEventId}`);
      currentEv = detailRes.event;
    } catch (err) {
      container.innerHTML = `<div class="game-lobby-wrap"><div class="callout callout-warn">${esc(err.message)}</div></div>`;
      return;
    }

    const unpaidCount = state.me?.stats?.unpaid_dues_count || 0;
    const unpaidTotal = state.me?.stats?.unpaid_dues_total || 0;

    container.innerHTML = `
      <div class="game-lobby-wrap">
        ${
          unpaidCount > 0
            ? `<div class="callout callout-warn" style="justify-content:space-between;align-items:center;flex-wrap:wrap">
                 <span>💳 Bạn có <strong>${unpaidCount} khoản cần đóng quỹ</strong> (<strong>${formatMoney(unpaidTotal)}</strong>).</span>
                 <button type="button" class="btn btn-primary btn-xs" id="home-pay-dues-btn">Xem QR & thanh toán →</button>
               </div>`
            : ''
        }
        ${
          weekSessions.length > 1
            ? `
              <div class="session-pill-row" role="tablist" aria-label="Chọn buổi đánh tuần này">
                ${weekSessions
                  .map((item) => {
                    const isSelected = item.id === currentEv.id;
                    const count = isSelected ? currentEv.registered_count : item.registered_count;
                    const male = isSelected ? currentEv.male_count : item.male_count;
                    const female = isSelected ? currentEv.female_count : item.female_count;
                    return `
                      <button type="button" class="session-pill ${isSelected ? 'active' : ''}" data-pick-home-ev="${item.id}">
                        <div class="session-pill-day">${esc(formatDateVi(item.event_date).split(',')[0])} • ${esc(formatDateShort(item.event_date))}</div>
                        <div class="session-pill-sub">${esc(item.start_time)} • ${count}/${item.max_players} (${male || 0}♂ ${female || 0}♀)</div>
                      </button>
                    `;
                  })
                  .join('')}
              </div>
            `
            : ''
        }

        ${renderGameCourtLobby({
          ev: currentEv,
          groupName,
          me: state.me,
          lastJoinedName,
          showAdminActions: state.me?.role === 'admin',
        })}
      </div>
    `;

    document.getElementById('home-pay-dues-btn')?.addEventListener('click', () => navigate('#/finance'));

    container.querySelectorAll('[data-pick-home-ev]').forEach((btn) => {
      btn.addEventListener('click', () => {
        selectedEventId = Number(btn.dataset.pickHomeEv);
        lastJoinedName = '';
        loadAndDraw();
      });
    });

    let joiningNow = false;

    const openWhoAreYou = () => {
      openTwoStepJoinModal({
        ev: currentEv,
        profiles,
        currentMe: state.me,
        async onSuccess(updatedEvent, joinedName) {
          lastJoinedName = joinedName;
          await refreshBootstrap();
          // Refresh profiles list too in case nickname/gender was updated
          const pRes = await api.get('/profiles').catch(() => null);
          if (pRes?.profiles) profiles = pRes.profiles;
          await loadAndDraw();
        },
      });
    };

    const handleArenaJoinClick = async () => {
      // Nếu đã đăng nhập và chưa đăng ký buổi này -> tham gia trực tiếp bằng định danh hiện tại
      if (state.me && !currentEv.is_registered) {
        if (joiningNow) return;
        joiningNow = true;
        const ctaBtn = document.getElementById('btn-arena-join-cta');
        if (ctaBtn) ctaBtn.disabled = true;
        try {
          const res = await api.post(`/events/${currentEv.id}/register`, {
            member_id: state.me.id,
          });
          triggerJoinCelebration();
          showToast(res.message || `Đã đăng ký ${state.me.nickname || state.me.full_name} vào sân!`, 'success');
          lastJoinedName = state.me.nickname || state.me.full_name;
          await refreshBootstrap();
          await loadAndDraw();
        } catch (err) {
          showToast(err.message, 'error');
          if (ctaBtn) ctaBtn.disabled = false;
        } finally {
          joiningNow = false;
        }
        return;
      }

      // Chưa đăng nhập (hoặc đã đăng ký rồi muốn thêm khách mời / đăng ký hộ) -> mở màn chọn định danh
      openWhoAreYou();
    };

    document.getElementById('btn-arena-join-cta')?.addEventListener('click', handleArenaJoinClick);
    container.querySelectorAll('[data-arena-join]').forEach((slotBtn) => {
      slotBtn.addEventListener('click', handleArenaJoinClick);
    });

    const allPlayers = [...(currentEv.participants || []), ...(currentEv.guests || [])];
    container.querySelectorAll('[data-preview-player]').forEach((el) => {
      el.addEventListener('click', () => {
        const regId = Number(el.dataset.previewPlayer);
        const found = allPlayers.find((p) => p.registration_id === regId);
        if (found) openPlayerPreviewModal(found);
      });
    });

    document.getElementById('arena-cancel-mine')?.addEventListener('click', async () => {
      try {
        await api.post(`/events/${currentEv.id}/cancel`, {
          registration_id: currentEv.my_registration_id,
        });
        showToast('Đã hủy đăng ký buổi chơi này.', 'info');
        lastJoinedName = '';
        await refreshBootstrap();
        await loadAndDraw();
      } catch (err) {
        showToast(err.message, 'error');
      }
    });

    document.getElementById('arena-share-btn')?.addEventListener('click', () => {
      quickShareGroupLink({
        eventId: currentEv.id,
        label: `${currentEv.title} (${formatDateVi(currentEv.event_date)} • ${currentEv.start_time})`,
        navigate,
      });
    });
  };

  await loadAndDraw();
}

async function quickShareGroupLink({ eventId, label, navigate }) {
  try {
    const res = await api.post('/admin/invites/quick-share', { event_id: eventId });
    const url = buildInviteUrl(res.token);
    await copyToClipboard(url, 'Đã sao chép link gửi group chat! Dán vào Zalo/Teams ngay nhé.');
    openModal({
      title: 'Link gửi vào group chat',
      bodyHtml: `
        <p class="text-sm text-muted mb-12">
          Đồng nghiệp bấm link này sẽ vào thẳng sân Pickleball tuần này để xem đội hình Nam/Nữ và bấm <strong>THAM GIA NGAY</strong>.
        </p>
        <div class="field mb-12">
          <label>Buổi chơi chia sẻ</label>
          <div class="fw-700 text-sm">${esc(label)}</div>
        </div>
        <div class="field mb-12">
          <label>Liên kết đã sao chép sẵn</label>
          <input class="input" readonly value="${esc(url)}" />
        </div>
        <div class="btn-row">
          <button type="button" class="btn btn-primary" id="qs-copy">Sao chép lại</button>
          <button type="button" class="btn btn-court" id="qs-share">${ICONS.share} Chia sẻ Zalo / Chat</button>
          <button type="button" class="btn btn-outline" id="qs-preview">Xem thử link này</button>
        </div>
      `,
      onMount(bodyEl, close) {
        bodyEl.querySelector('#qs-copy')?.addEventListener('click', () =>
          copyToClipboard(url, 'Đã sao chép liên kết!')
        );
        bodyEl.querySelector('#qs-share')?.addEventListener('click', () =>
          shareInviteLink({
            title: label,
            text: `🏸 ${label} — Vào xem đội hình trên sân và đăng ký ngay nhé:`,
            url,
          })
        );
        bodyEl.querySelector('#qs-preview')?.addEventListener('click', () => {
          close();
          navigate(`#/invite/${encodeURIComponent(res.token)}`);
        });
      },
    });
  } catch (err) {
    showToast(err.message, 'error');
  }
}
