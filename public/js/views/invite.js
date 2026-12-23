import { api } from '../api.js';
import { renderGameCourtLobby } from '../game_court.js';
import {
  renderEmptyCourtState,
  renderPickleballLoader,
  triggerJoinCelebration,
} from '../illustrations.js';
import { openTwoStepJoinModal } from '../join_flow.js';
import {
  esc,
  formatDateShort,
  formatDateVi,
  openPlayerPreviewModal,
  showToast,
} from '../utils.js';

export async function renderInviteView(container, ctx, token) {
  const { state, navigate, refreshBootstrap } = ctx;
  container.innerHTML = `<div class="game-lobby-wrap">${renderPickleballLoader('Đang mở sân Pickleball...')}</div>`;

  let data;
  try {
    data = await api.get(`/invites/${encodeURIComponent(token)}`);
  } catch (err) {
    container.innerHTML = `
      <div class="game-lobby-wrap">
        ${renderEmptyCourtState({
          title: 'Liên kết không còn hiệu lực',
          subtitle: esc(err.message),
          actionHtml: `<button class="btn btn-court btn-sm" id="inv-go-home">Mở trang chủ CLB</button>`,
        })}
      </div>
    `;
    document.getElementById('inv-go-home')?.addEventListener('click', () => navigate('#/'));
    return;
  }

  let events = data.events || [];
  const profiles = data.profiles || [];
  let selectedEventId = events[0]?.id || null;
  let lastJoinedName = '';

  const draw = () => {
    const viewEl = document.getElementById('view-container') || container;
    const ev = events.find((e) => e.id === selectedEventId) || events[0];

    if (!ev) {
      viewEl.innerHTML = `
        <div class="game-lobby-wrap">
          ${renderEmptyCourtState({
            title: 'Tuần này chưa có buổi chơi nào đang mở',
            subtitle: 'Bạn có thể mở menu góc trái để xem lịch các tuần tới hoặc quỹ câu lạc bộ.',
            actionHtml: `<button class="btn btn-court btn-sm" id="min-go-home">Về trang chủ</button>`,
          })}
        </div>
      `;
      document.getElementById('min-go-home')?.addEventListener('click', () => navigate('#/'));
      return;
    }

    viewEl.innerHTML = `
      <div class="game-lobby-wrap">
        ${
          events.length > 1
            ? `
              <div class="session-pill-row" role="tablist" aria-label="Chọn buổi chơi tuần này">
                ${events
                  .map(
                    (item) => `
                    <button type="button" class="session-pill ${item.id === ev.id ? 'active' : ''}" data-pick-ev="${item.id}">
                      <div class="session-pill-day">${esc(formatDateVi(item.event_date).split(',')[0])} • ${esc(formatDateShort(item.event_date))}</div>
                      <div class="session-pill-sub">${esc(item.start_time)} • ${item.registered_count}/${item.max_players} (${item.male_count || 0}♂ ${item.female_count || 0}♀)</div>
                    </button>
                  `
                  )
                  .join('')}
              </div>
            `
            : ''
        }

        ${renderGameCourtLobby({
          ev,
          groupName: data.group_name,
          me: state.me || null,
          lastJoinedName,
          showAdminActions: false,
        })}
      </div>
    `;

    viewEl.querySelectorAll('[data-pick-ev]').forEach((btn) => {
      btn.addEventListener('click', () => {
        selectedEventId = Number(btn.dataset.pickEv);
        lastJoinedName = '';
        draw();
      });
    });

    let joiningNow = false;

    const openWhoAreYou = () => {
      openTwoStepJoinModal({
        ev,
        profiles,
        currentMe: state.me || null,
        inviteToken: token,
        async onSuccess(updatedEvent, joinedName, meta = {}) {
          if (meta?.loggedIn) {
            // User verified PIN and signed in -> hydrate session, update topbar/drawer & refresh invite state
            await refreshBootstrap().catch(() => {});
            const refreshed = await api.get(`/invites/${encodeURIComponent(token)}`).catch(() => null);
            if (refreshed?.events) {
              events = refreshed.events;
            } else if (updatedEvent) {
              events = events.map((item) => (item.id === updatedEvent.id ? updatedEvent : item));
            }
          } else if (updatedEvent) {
            events = events.map((item) => (item.id === updatedEvent.id ? updatedEvent : item));
          }
          lastJoinedName = joinedName;
          draw();
        },
      });
    };

    const handleInviteJoinClick = async () => {
      // Nếu người mở link đã đăng nhập và chưa đăng ký -> truyền định danh hiện tại tham gia ngay
      if (state.me && !ev.is_registered) {
        if (joiningNow) return;
        joiningNow = true;
        const ctaBtn = document.getElementById('btn-arena-join-cta');
        if (ctaBtn) ctaBtn.disabled = true;
        try {
          const res = await api.post(`/invites/${encodeURIComponent(token)}/register`, {
            event_id: ev.id,
            is_guest: false,
            member_id: state.me.id,
          });
          triggerJoinCelebration();
          showToast(res.message || `Đã ghi tên ${state.me.nickname || state.me.full_name} vào sân!`, 'success');
          if (res.event) {
            events = events.map((item) => (item.id === res.event.id ? res.event : item));
          }
          lastJoinedName = state.me.nickname || state.me.full_name;
          await refreshBootstrap().catch(() => {});
          draw();
        } catch (err) {
          showToast(err.message, 'error');
          if (ctaBtn) ctaBtn.disabled = false;
        } finally {
          joiningNow = false;
        }
        return;
      }

      // Chưa đăng nhập (hoặc đã đăng ký rồi muốn thêm khách mời) -> mở màn chọn định danh
      openWhoAreYou();
    };

    document.getElementById('btn-arena-join-cta')?.addEventListener('click', handleInviteJoinClick);
    viewEl.querySelectorAll('[data-arena-join]').forEach((btn) => {
      btn.addEventListener('click', handleInviteJoinClick);
    });

    document.getElementById('arena-cancel-mine')?.addEventListener('click', async () => {
      if (!state.me || !ev.my_registration_id) return;
      try {
        const res = await api.post(`/events/${ev.id}/cancel`, {
          registration_id: ev.my_registration_id,
        });
        showToast('Đã hủy đăng ký buổi chơi này.', 'info');
        if (res.event) {
          events = events.map((item) => (item.id === res.event.id ? res.event : item));
        }
        lastJoinedName = '';
        await refreshBootstrap().catch(() => {});
        draw();
      } catch (err) {
        showToast(err.message, 'error');
      }
    });

    const allPlayers = [...(ev.participants || []), ...(ev.guests || [])];
    viewEl.querySelectorAll('[data-preview-player]').forEach((el) => {
      el.addEventListener('click', () => {
        const regId = Number(el.dataset.previewPlayer);
        const found = allPlayers.find((p) => p.registration_id === regId);
        if (found) openPlayerPreviewModal(found);
      });
    });
  };

  draw();
}
