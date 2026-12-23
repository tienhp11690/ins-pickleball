// Reusable Game-Style Pickleball Court Lobby Component
// Renders the sunlit stadium/court backdrop, match HUD (venue, time, Nam/Nữ scoreboard),
// interactive player characters standing on the court with open "+" slots,
// and side-by-side Đội Nữ / Đội Nam roster cards.

import { renderAvatar } from './avatars.js';
import { ICONS } from './illustrations.js';
import {
  esc,
  formatDateVi,
  genderIconSvg,
  getPlayerNickname,
  renderAvatarWithGender,
  renderEventStatusBadge,
  todayIso,
} from './utils.js';

export function renderGameCourtBackdropSvg() {
  return `
    <svg class="court-bg-svg" viewBox="0 0 800 440" preserveAspectRatio="xMidYMid slice" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <defs>
        <linearGradient id="skyGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#0EA5E9"/>
          <stop offset="52%" stop-color="#38BDF8"/>
          <stop offset="100%" stop-color="#BAE6FD"/>
        </linearGradient>
        <linearGradient id="courtOuter" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#10B981"/>
          <stop offset="100%" stop-color="#059669"/>
        </linearGradient>
        <linearGradient id="courtInner" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#2563EB"/>
          <stop offset="100%" stop-color="#1D4ED8"/>
        </linearGradient>
        <linearGradient id="kitchenGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#0EA5E9"/>
          <stop offset="100%" stop-color="#0284C7"/>
        </linearGradient>
      </defs>

      <!-- Sunny Sky & Soft Clouds -->
      <rect width="800" height="170" fill="url(#skyGrad)"/>
      <circle cx="695" cy="48" r="28" fill="#FEF08A" opacity="0.88"/>
      <circle cx="695" cy="48" r="44" fill="#FEF08A" opacity="0.24"/>
      <g fill="#FFFFFF" opacity="0.55">
        <ellipse cx="140" cy="48" rx="46" ry="14"/>
        <ellipse cx="170" cy="44" rx="30" ry="12"/>
        <ellipse cx="520" cy="64" rx="52" ry="13"/>
        <ellipse cx="555" cy="59" rx="28" ry="11"/>
      </g>

      <!-- Park Trees Silhouette & Stadium Lights -->
      <g fill="#15803D" opacity="0.55">
        <circle cx="48" cy="142" r="42"/>
        <circle cx="105" cy="148" r="34"/>
        <circle cx="710" cy="144" r="38"/>
        <circle cx="766" cy="138" r="46"/>
      </g>
      <g stroke="#E0F2FE" stroke-width="3" opacity="0.65">
        <line x1="170" y1="68" x2="170" y2="152"/>
        <line x1="630" y1="68" x2="630" y2="152"/>
      </g>
      <rect x="150" y="58" width="40" height="11" rx="5" fill="#FEF9C3" opacity="0.9"/>
      <rect x="610" y="58" width="40" height="11" rx="5" fill="#FEF9C3" opacity="0.9"/>

      <!-- Stadium Fence Band -->
      <rect x="0" y="138" width="800" height="30" fill="#047857" opacity="0.82"/>
      <line x1="0" y1="142" x2="800" y2="142" stroke="#A7F3D0" stroke-width="2" opacity="0.55"/>

      <!-- Outer Green Court Surround -->
      <rect x="0" y="164" width="800" height="276" fill="url(#courtOuter)"/>

      <!-- Perspective Blue Pickleball Court -->
      <polygon points="105,186 695,186 766,422 34,422" fill="url(#courtInner)" stroke="#FFFFFF" stroke-width="5"/>

      <!-- Non-Volley Zone (Kitchen) -->
      <polygon points="328,186 472,186 492,422 308,422" fill="url(#kitchenGrad)" opacity="0.92"/>
      <line x1="328" y1="186" x2="308" y2="422" stroke="#FFFFFF" stroke-width="4"/>
      <line x1="472" y1="186" x2="492" y2="422" stroke="#FFFFFF" stroke-width="4"/>

      <!-- Center Service Lines -->
      <line x1="69" y1="304" x2="318" y2="304" stroke="#FFFFFF" stroke-width="4"/>
      <line x1="482" y1="304" x2="731" y2="304" stroke="#FFFFFF" stroke-width="4"/>

      <!-- 3D Center Net -->
      <line x1="400" y1="168" x2="400" y2="430" stroke="#0F172A" stroke-width="4" opacity="0.28"/>
      <rect x="394" y="164" width="12" height="264" fill="rgba(255,255,255,0.22)"/>
      <line x1="400" y1="164" x2="400" y2="428" stroke="#FFFFFF" stroke-width="3.5" stroke-dasharray="6 5"/>
      <circle cx="400" cy="166" r="6" fill="#FACC15" stroke="#FFFFFF" stroke-width="2"/>
      <circle cx="400" cy="426" r="6" fill="#FACC15" stroke="#FFFFFF" stroke-width="2"/>

      <!-- Floating Pickleball Accents -->
      <g class="anim-ball-float">
        <circle cx="72" cy="222" r="14" fill="#FDE047" stroke="#FFFFFF" stroke-width="2.5"/>
        <circle cx="68" cy="218" r="2" fill="#B45309"/>
        <circle cx="76" cy="219" r="2" fill="#B45309"/>
        <circle cx="72" cy="226" r="2" fill="#B45309"/>
      </g>
      <g class="anim-ball-float" style="animation-delay:0.8s">
        <circle cx="732" cy="216" r="12" fill="#FDE047" stroke="#FFFFFF" stroke-width="2"/>
        <circle cx="729" cy="213" r="1.7" fill="#B45309"/>
        <circle cx="735" cy="217" r="1.7" fill="#B45309"/>
      </g>
    </svg>
  `;
}

export function renderGameCourtLobby({
  ev,
  groupName,
  me = null,
  lastJoinedName = '',
  showAdminActions = false,
}) {
  const allPlayers = [...(ev.participants || []), ...(ev.guests || [])];
  const femalePlayers = allPlayers.filter((p) => p.gender === 'female');
  const malePlayers = allPlayers.filter((p) => p.gender !== 'female');

  const total = Number(ev.registered_count || 0);
  const max = Math.max(1, Number(ev.max_players || 1));
  const male = Number(ev.male_count || malePlayers.length);
  const female = Number(ev.female_count || femalePlayers.length);
  const remaining = Math.max(0, Number(ev.remaining_slots ?? max - total));
  const pct = Math.min(100, Math.round((total / max) * 100));
  const barMood = ev.is_full ? 'full' : pct >= 75 ? 'almost' : '';

  const todayStr = todayIso();
  const isToday = ev.event_date === todayStr;
  const daysUntil = (() => {
    if (!ev.event_date) return 0;
    const a = new Date(`${todayStr}T00:00:00`);
    const b = new Date(`${ev.event_date}T00:00:00`);
    return Math.round((b - a) / 86400000);
  })();
  const arenaTagLabel = isToday
    ? '⚡ KÈO HÔM NAY'
    : daysUntil > 7
    ? `📅 LỊCH SẮP TỚI • CÒN ${daysUntil} NGÀY`
    : '🔥 KÈO TUẦN NÀY';
  const canJoin = ev.status === 'open' && !ev.is_full;

  // Show up to 12 character slots right on the court (players + open glowing "+" spots!)
  const maxCourtDisplay = Math.min(max, 12);
  const visibleOpenSpots = canJoin ? Math.min(remaining, Math.max(0, maxCourtDisplay - allPlayers.length)) : 0;

  return `
    ${
      lastJoinedName
        ? `<div class="callout callout-success text-sm just-joined-pop">
             🎉 <span><strong>${esc(lastJoinedName)}</strong> đã lên sân thành công! Chuẩn bị vợt và hẹn gặp đồng đội nhé.</span>
           </div>`
        : ''
    }

    <section class="game-arena-card">
      ${renderGameCourtBackdropSvg()}

      <div class="game-arena-overlay">
        <!-- Match Top HUD -->
        <div class="arena-top-row">
          <span class="arena-pill-tag">
            ${arenaTagLabel}
          </span>
          <div class="btn-row" style="gap:6px">
            ${renderEventStatusBadge(ev)}
            ${
              showAdminActions
                ? `<button type="button" class="btn btn-xs" style="background:rgba(255,255,255,0.92);color:var(--court-deeper)" id="arena-share-btn">${ICONS.share} Gửi group</button>`
                : ''
            }
          </div>
        </div>

        <!-- Match Title & Venue/Time HUD -->
        <div class="arena-title-block">
          <div class="arena-club-sub">${esc(groupName)}</div>
          <h1 class="arena-title">${esc(ev.title)}</h1>

          <div class="arena-hud-chips">
            <div class="hud-chip">
              ${ICONS.calendar}
              <span><strong>${esc(formatDateVi(ev.event_date))}</strong> • ${esc(ev.start_time)}–${esc(ev.end_time)}</span>
            </div>
            <div class="hud-chip">
              ${ICONS.pin}
              <span><strong>${esc(ev.venue?.name || ev.venue_name || '')}</strong>${ev.venue?.address ? ` — ${esc(ev.venue.address)}` : ''}</span>
              ${
                ev.venue?.map_url
                  ? `<a class="hud-map-link" href="${esc(ev.venue.map_url)}" target="_blank" rel="noopener noreferrer">${ICONS.map} Map</a>`
                  : ''
              }
            </div>
          </div>
        </div>

        <!-- Scoreboard HUD: Total / Nam / Nữ / Remaining -->
        <div class="arena-scoreboard">
          <div class="score-tile tile-total">
            <div class="score-val">${total}<span>/${max}</span></div>
            <div class="score-lbl">Đã đăng ký</div>
          </div>
          <div class="score-tile tile-male">
            <div class="score-val">${genderIconSvg('male')} ${male}</div>
            <div class="score-lbl">Nam</div>
          </div>
          <div class="score-tile tile-female">
            <div class="score-val">${genderIconSvg('female')} ${female}</div>
            <div class="score-lbl">Nữ</div>
          </div>
          <div class="score-tile tile-left ${ev.is_full ? 'is-full' : ''}">
            <div class="score-val">${ev.is_full ? 'FULL' : remaining}</div>
            <div class="score-lbl">${ev.is_full ? 'Đã đủ chỗ' : 'Chỗ trống'}</div>
          </div>
        </div>

        <div class="arena-bar-wrap">
          <div class="slot-bar">
            <div class="slot-bar-fill ${barMood}" style="width:${pct}%"></div>
          </div>
        </div>

        <!-- Game-Style Characters ON THE COURT -->
        <div class="court-characters-stage">
          <div class="court-stage-label">
            <span>🎮 ĐỘI HÌNH TRÊN SÂN</span>
            <span>${allPlayers.length > 0 ? `${allPlayers.length} tuyển thủ` : 'Đang chờ người mở sân!'}</span>
          </div>

          <div class="court-players-grid">
            ${allPlayers
              .map((p) => {
                const displayNick = getPlayerNickname(p);
                const isNew = p.name === lastJoinedName || displayNick === lastJoinedName;
                return `
                  <button type="button" class="court-char-token ${p.gender === 'female' ? 'char-female' : 'char-male'} ${isNew ? 'just-joined-pop' : ''}" data-preview-player="${p.registration_id}" title="Bấm để xem thông tin ${esc(displayNick)}" style="cursor:pointer">
                    ${renderAvatarWithGender(renderAvatar, p.avatar_id, p.gender, 'avatar-md')}
                    <div class="court-char-name">${esc(displayNick)}</div>
                    ${p.is_guest ? '<span class="court-char-tag">Mới</span>' : ''}
                  </button>
                `;
              })
              .join('')}

            ${Array.from({ length: visibleOpenSpots })
              .map(
                () => `
                <button type="button" class="court-char-token char-open" data-arena-join="1" title="Bấm để vào sân">
                  <span class="open-slot-circle">+</span>
                  <div class="court-char-name">Chờ bạn!</div>
                </button>
              `
              )
              .join('')}
          </div>
        </div>
      </div>
    </section>

    ${
      ev.admin_note
        ? `<div class="admin-note-box">${ICONS.note} <span><strong>Lưu ý của Admin:</strong> ${esc(ev.admin_note)}</span></div>`
        : ''
    }

    <!-- Poster-Style Side-by-Side Squad Cards (Đội Nữ / Đội Nam) -->
    <section class="squad-grid">
      <div class="squad-card squad-female">
        <div class="squad-head">
          <span class="squad-title">${genderIconSvg('female')} ĐỘI NỮ</span>
          <span class="squad-count">${femalePlayers.length}</span>
        </div>
        ${
          femalePlayers.length === 0
            ? `<div class="squad-empty">Chưa có tuyển thủ nữ — vào sân mở hàng nhé!</div>`
            : `<ol class="squad-list">
                ${femalePlayers
                  .map(
                    (p, i) => `
                    <li class="squad-row" data-preview-player="${p.registration_id}" role="button" tabindex="0" style="cursor:pointer" title="Xem thông tin cơ bản">
                      <span class="squad-num">${i + 1}</span>
                      ${renderAvatar(p.avatar_id, 'avatar-xs')}
                      <span class="squad-name">${esc(getPlayerNickname(p))}</span>
                      ${p.is_guest ? '<span class="badge badge-guest" style="font-size:10px;padding:2px 6px">Mới</span>' : ''}
                    </li>
                  `
                  )
                  .join('')}
              </ol>`
        }
      </div>

      <div class="squad-card squad-male">
        <div class="squad-head">
          <span class="squad-title">${genderIconSvg('male')} ĐỘI NAM</span>
          <span class="squad-count">${malePlayers.length}</span>
        </div>
        ${
          malePlayers.length === 0
            ? `<div class="squad-empty">Chưa có tuyển thủ nam — vào sân mở hàng nhé!</div>`
            : `<ol class="squad-list">
                ${malePlayers
                  .map(
                    (p, i) => `
                    <li class="squad-row" data-preview-player="${p.registration_id}" role="button" tabindex="0" style="cursor:pointer" title="Xem thông tin cơ bản">
                      <span class="squad-num">${i + 1}</span>
                      ${renderAvatar(p.avatar_id, 'avatar-xs')}
                      <span class="squad-name">${esc(getPlayerNickname(p))}</span>
                      ${p.is_guest ? '<span class="badge badge-guest" style="font-size:10px;padding:2px 6px">Mới</span>' : ''}
                    </li>
                  `
                  )
                  .join('')}
              </ol>`
        }
      </div>
    </section>

    ${
      me && ev.is_registered
        ? `<div class="callout callout-success" style="justify-content:space-between;align-items:center;flex-wrap:wrap">
             <span>✅ Bạn (<strong>${esc(me.full_name)}</strong>) đã có tên trong đội hình buổi này.</span>
             <button type="button" class="btn btn-danger btn-xs" id="arena-cancel-mine">Hủy đăng ký của tôi</button>
           </div>`
        : ''
    }

    <!-- Big Prominent Game-Style Call To Action -->
    <div class="arena-sticky-cta">
      <div class="arena-cta-inner">
        <button type="button" class="btn-arcade-cta ${canJoin ? '' : 'is-disabled'}" id="btn-arena-join-cta" ${canJoin ? '' : 'disabled'}>
          ${
            canJoin
              ? me
                ? ev.is_registered
                  ? `${ICONS.sparkle} <span>${me.role === 'admin' ? 'ĐĂNG KÝ HỘ / THÊM KHÁCH MỜI' : 'ĐĂNG KÝ THÊM KHÁCH MỜI'}</span> <span class="cta-sub-pill">Còn ${remaining} chỗ</span>`
                  : `${ICONS.paddle} <span>THAM GIA NGAY • ${esc(me.nickname || me.full_name)}</span> <span class="cta-sub-pill">Còn ${remaining} chỗ</span>`
                : `${ICONS.paddle} <span>THAM GIA NGAY!</span> <span class="cta-sub-pill">Còn ${remaining} chỗ</span>`
              : ev.is_full
              ? '<span>BUỔI NÀY ĐÃ ĐỦ CHỖ</span>'
              : '<span>BUỔI NÀY ĐÃ ĐÓNG ĐĂNG KÝ</span>'
          }
        </button>
      </div>
    </div>
  `;
}
