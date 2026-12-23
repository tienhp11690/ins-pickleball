import { api } from '../api.js';
import { renderAvatar } from '../avatars.js';
import {
  ICONS,
  renderEmptyCourtState,
  renderPickleballLoader,
} from '../illustrations.js';
import {
  buildInviteUrl,
  copyToClipboard,
  esc,
  formatDateVi,
  openModal,
  renderEventStatusBadge,
  renderLineupHighlight,
  shareInviteLink,
  showToast,
  todayIso,
} from '../utils.js';

export async function renderEventsListView(container, ctx) {
  const { state, navigate } = ctx;
  const scope = state.eventsListScope || 'upcoming';

  container.innerHTML = renderPickleballLoader('Đang tải danh sách lịch chơi & lịch sử...');

  let events = [];
  try {
    const res = await api.get(`/events?scope=${encodeURIComponent(scope)}`);
    events = res.events || [];
  } catch (err) {
    container.innerHTML = `<div class="callout callout-warn">${esc(err.message)}</div>`;
    return;
  }

  const me = state.me;
  const isAdmin = me?.role === 'admin';
  const todayStr = todayIso();

  container.innerHTML = `
    <div class="section-header" style="margin-top:0">
      <div>
        <h2>Lịch chơi & Lịch sử sự kiện</h2>
        <p class="text-sm text-muted" style="margin:3px 0 0">Xem toàn bộ các buổi đánh sắp tới và lịch sử các buổi đã diễn ra.</p>
      </div>
      <div class="btn-row">
        <button class="btn btn-outline btn-sm" id="el-go-current">${ICONS.paddle} Về kèo tuần này</button>
        ${
          isAdmin
            ? `<button class="btn btn-court btn-sm" id="el-share-week">${ICONS.share} Link lịch tuần</button>
               <button class="btn btn-primary btn-sm" id="el-go-admin">+ Quản lý lịch</button>`
            : ''
        }
      </div>
    </div>

    <div class="tabs">
      <button class="tab-btn ${scope === 'upcoming' ? 'active' : ''}" data-el-scope="upcoming">Sắp tới</button>
      <button class="tab-btn ${scope === 'past' ? 'active' : ''}" data-el-scope="past">Lịch sử đã qua</button>
      <button class="tab-btn ${scope === 'all' ? 'active' : ''}" data-el-scope="all">Tất cả</button>
    </div>

    ${
      events.length === 0
        ? renderEmptyCourtState({
            title: 'Chưa có sự kiện nào trong mục này',
            subtitle: 'Thử chuyển tab Sắp tới / Lịch sử đã qua nhé.',
          })
        : `<div class="grid-2">
            ${events
              .map((ev) => {
                const isToday = ev.event_date === todayStr;
                return `
                  <article class="event-card">
                    <div>
                      <div class="event-date-row">
                        <span class="event-date-pill">${ICONS.calendar} ${esc(formatDateVi(ev.event_date))} • ${esc(ev.start_time)}–${esc(ev.end_time)}</span>
                        <div class="btn-row" style="gap:5px">
                          ${isToday ? '<span class="badge badge-next">⚡ Hôm nay</span>' : ''}
                          ${renderEventStatusBadge(ev)}
                        </div>
                      </div>
                      <h3 class="event-title" data-open-ev="${ev.id}">${esc(ev.title)}</h3>
                      <div class="event-meta">
                        <div class="meta-line">${ICONS.pin} <span><strong>${esc(ev.venue_name)}</strong></span></div>
                      </div>
                    </div>

                    ${renderLineupHighlight(ev)}

                    <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap">
                      <div class="avatar-stack">
                        ${(ev.preview_participants || [])
                          .map((p) => renderAvatar(p.avatar_id, 'avatar-xs'))
                          .join('')}
                        ${
                          ev.registered_count > 6
                            ? `<span class="avatar-stack-more">+${ev.registered_count - 6}</span>`
                            : ''
                        }
                      </div>
                      <button class="btn btn-outline btn-sm" data-open-ev="${ev.id}">Xem chi tiết →</button>
                    </div>
                  </article>
                `;
              })
              .join('')}
          </div>`
    }
  `;

  document.getElementById('el-go-current')?.addEventListener('click', () => navigate('#/'));
  document.getElementById('el-go-admin')?.addEventListener('click', () => navigate('#/admin?tab=schedules'));
  document.getElementById('el-share-week')?.addEventListener('click', async () => {
    try {
      const res = await api.post('/admin/invites/quick-share', { event_id: null });
      const url = buildInviteUrl(res.token);
      await copyToClipboard(url, 'Đã sao chép link lịch tuần này!');
      openModal({
        title: 'Link lịch đánh tuần này',
        bodyHtml: `
          <input class="input mb-12" readonly value="${esc(url)}" />
          <div class="btn-row">
            <button class="btn btn-court btn-sm" id="el-share-native">${ICONS.share} Chia sẻ qua chat</button>
            <button class="btn btn-outline btn-sm" id="el-preview-inv">Xem thử</button>
          </div>
        `,
        onMount(el, close) {
          el.querySelector('#el-share-native')?.addEventListener('click', () =>
            shareInviteLink({ title: 'Lịch Pickleball tuần này', text: 'Mời đồng đội vào xem lịch & đăng ký nhé:', url })
          );
          el.querySelector('#el-preview-inv')?.addEventListener('click', () => {
            close();
            navigate(`#/invite/${encodeURIComponent(res.token)}`);
          });
        },
      });
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  container.querySelectorAll('[data-el-scope]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.eventsListScope = btn.dataset.elScope;
      renderEventsListView(container, ctx);
    });
  });

  container.querySelectorAll('[data-open-ev]').forEach((el) => {
    el.addEventListener('click', () => navigate(`#/events/${el.dataset.openEv}`));
  });
}
