// Shared 2-step registration flow modal:
// Step 1: Pick an existing pre-configured member OR create a new identity.
// Step 2: Enter/confirm Nickname + select Gender (Nam / Nữ) (+ PIN if required) -> Confirm Join.

import { api } from './api.js';
import { AVATARS, renderAvatar } from './avatars.js';
import { ICONS, triggerJoinCelebration } from './illustrations.js';
import { signInWithPin } from './supabase_auth.js';
import {
  esc,
  formatDateVi,
  genderIconSvg,
  openModal,
  renderAvatarWithGender,
  showToast,
} from './utils.js';

export function openTwoStepJoinModal({
  ev,
  profiles,
  currentMe = null,
  inviteToken = null,
  onSuccess,
}) {
  const joinedMemberIds = new Set((ev.participants || []).map((p) => p.member_id));

  let step = 1; // 1 = select existing or new identity, 2 = enter nickname + gender & confirm
  let search = '';
  let identityMode = 'new'; // 'member' | 'new'
  let selectedMember = null;

  let nicknameInput = '';
  let selectedGender = 'male';
  let selectedAvatar = 'duck-paddle';
  let noteInput = '';
  let pinInput = '';

  const close = openModal({
    title: 'Bạn là ai? 🏸',
    bodyHtml: `<div id="tsj-root"></div>`,
    onMount(bodyEl, closeModal) {
      const render = () => {
        const isExistingStep = identityMode === 'member' && selectedMember;
        const needsPinStep =
          Boolean(isExistingStep) &&
          !currentMe &&
          Boolean(selectedMember.pin_enabled || selectedMember.requires_pin || selectedMember.role === 'admin');

        const stepperHtml = `
          <div class="join-stepper" aria-label="Tiến trình đăng ký">
            <div class="join-step-pill ${step === 1 ? 'active' : 'done'}">
              <span class="join-step-num">${step > 1 ? '✓' : '1'}</span>
              <span>Chọn định danh</span>
            </div>
            <div class="join-step-pill ${step === 2 ? 'active' : ''}">
              <span class="join-step-num">2</span>
              <span>${needsPinStep ? 'Xác nhận PIN & Tham gia' : 'Nickname & Giới tính'}</span>
            </div>
          </div>
        `;

        if (step === 1) {
          const q = search.trim().toLowerCase();
          const filtered = profiles.filter(
            (p) =>
              !q ||
              p.full_name.toLowerCase().includes(q) ||
              (p.nickname || '').toLowerCase().includes(q)
          );

          bodyEl.innerHTML = `
            <div class="text-xs text-muted mb-12">
              ${ICONS.calendar} <strong>${esc(formatDateVi(ev.event_date))}</strong> • ${esc(ev.start_time)} • ${esc(ev.venue?.name || ev.venue_name || '')}
            </div>
            ${stepperHtml}

            <button type="button" class="new-identity-cta" id="tsj-create-new">
              <span style="display:inline-flex;align-items:center;gap:8px">${ICONS.sparkle} Tôi là người mới — Tạo định danh mới</span>
              <span>Tiếp →</span>
            </button>

            <div class="field mb-12">
              <label for="tsj-search">Hoặc chọn tên từ danh sách thành viên (${profiles.length})</label>
              <input id="tsj-search" class="input" placeholder="Gõ nhanh tên hoặc nickname..." value="${esc(search)}" />
            </div>

            <div class="quick-member-grid">
              ${filtered
                .map((p) => {
                  const already = joinedMemberIds.has(p.id);
                  const gLabel = p.gender === 'female' ? 'Nữ' : 'Nam';
                  return `
                    <button type="button" class="quick-member-btn ${already ? 'joined' : ''}" data-tsj-member="${p.id}" ${already ? 'disabled' : ''}>
                      ${renderAvatarWithGender(renderAvatar, p.avatar_id, p.gender, 'avatar-sm')}
                      <div style="min-width:0;flex:1">
                        <div class="quick-member-name">${esc(p.full_name)}</div>
                        <div class="quick-member-sub">
                          ${
                            already
                              ? '✓ Đã vào sân'
                              : `${p.nickname ? `${esc(p.nickname)} • ` : ''}${gLabel}${!currentMe && (p.pin_enabled || p.requires_pin || p.role === 'admin') ? ' • 🔒 PIN' : ''}`
                          }
                        </div>
                      </div>
                    </button>
                  `;
                })
                .join('')}
            </div>
          `;

          const searchEl = bodyEl.querySelector('#tsj-search');
          searchEl?.addEventListener('input', (e) => {
            search = e.target.value;
            render();
            const refocus = bodyEl.querySelector('#tsj-search');
            if (refocus) {
              refocus.focus();
              refocus.setSelectionRange(search.length, search.length);
            }
          });

          bodyEl.querySelector('#tsj-create-new')?.addEventListener('click', () => {
            identityMode = 'new';
            selectedMember = null;
            nicknameInput = '';
            selectedGender = 'male';
            selectedAvatar = 'duck-paddle';
            noteInput = '';
            pinInput = '';
            step = 2;
            render();
            setTimeout(() => bodyEl.querySelector('#tsj-nickname')?.focus(), 40);
          });

          bodyEl.querySelectorAll('[data-tsj-member]').forEach((btn) => {
            btn.addEventListener('click', () => {
              const mid = Number(btn.dataset.tsjMember);
              const prof = profiles.find((p) => p.id === mid);
              if (!prof) return;
              identityMode = 'member';
              selectedMember = prof;
              nicknameInput = prof.nickname || prof.full_name;
              selectedGender = prof.gender === 'female' ? 'female' : 'male';
              noteInput = '';
              pinInput = '';
              step = 2;
              render();
              setTimeout(() => {
                const pinField = bodyEl.querySelector('#tsj-pin');
                if (pinField) pinField.focus();
                else bodyEl.querySelector('#tsj-nickname')?.focus();
              }, 40);
            });
          });
          return;
        }

        // STEP 2: Nickname + Gender (+ PIN verify & auto-login if not logged in) -> Confirm Join
        const isExisting = isExistingStep;
        const needsPin = needsPinStep;

        bodyEl.innerHTML = `
          ${stepperHtml}

          <div class="step2-identity-banner">
            ${
              isExisting
                ? `${renderAvatarWithGender(renderAvatar, selectedMember.avatar_id, selectedGender, 'avatar-md')}
                   <div style="min-width:0;flex:1">
                     <div class="fw-700">${esc(selectedMember.full_name)}</div>
                     <div class="text-xs text-muted">Thành viên trong danh sách • Kiểm tra lại Nickname & Giới tính</div>
                   </div>`
                : `${renderAvatarWithGender(renderAvatar, selectedAvatar, selectedGender, 'avatar-md')}
                   <div style="min-width:0;flex:1">
                     <div class="fw-700">Định danh mới (Khách mời)</div>
                     <div class="text-xs text-muted">Nhập Nickname, chọn giới tính & avatar đại diện để vào sân ngay</div>
                   </div>`
            }
          </div>

          <form id="tsj-step2-form" class="form-grid" novalidate>
            <div class="field">
              <label for="tsj-nickname">Nickname / Tên hiển thị *</label>
              <input
                id="tsj-nickname"
                class="input"
                value="${esc(nicknameInput)}"
                placeholder="${isExisting ? 'VD: Quân, Hà, Nam...' : 'VD: Minh Tuấn / Thảo Vy...'}"
                maxlength="80"
              />
              <div id="tsj-nick-err" class="field-error" style="display:none"></div>
            </div>

            <div class="field">
              <label>Giới tính *</label>
              <div class="gender-toggle-group">
                <button type="button" class="gender-toggle-btn ${selectedGender === 'male' ? 'active-male' : ''}" data-tsj-gender="male">
                  ${genderIconSvg('male')} Nam
                </button>
                <button type="button" class="gender-toggle-btn ${selectedGender === 'female' ? 'active-female' : ''}" data-tsj-gender="female">
                  ${genderIconSvg('female')} Nữ
                </button>
              </div>
            </div>

            ${
              !isExisting
                ? `
                  <div class="field">
                    <label>Chọn Avatar đại diện</label>
                    <div class="avatar-picker-grid" style="max-height:176px;overflow-y:auto;padding:2px">
                      ${AVATARS.map(
                        (a) => `
                          <button type="button" class="avatar-choice ${a.id === selectedAvatar ? 'selected' : ''}" data-tsj-avatar="${a.id}">
                            ${renderAvatar(a.id, 'avatar-sm')}
                            <span>${esc(a.label)}</span>
                          </button>
                        `
                      ).join('')}
                    </div>
                  </div>
                `
                : ''
            }

            ${
              needsPin
                ? `
                  <div class="field">
                    <label for="tsj-pin">🔐 Mã PIN xác nhận định danh (${esc(selectedMember.full_name)}) *</label>
                    <input
                      id="tsj-pin"
                      type="password"
                      inputmode="numeric"
                      pattern="[0-9]{4,6}"
                      maxlength="6"
                      autocomplete="one-time-code"
                      class="input pin-input"
                      placeholder="••••"
                      value="${esc(pinInput)}"
                    />
                    <div class="text-xs text-muted" style="margin-top:4px">
                      Nhập mã PIN do Admin cấp để xác nhận chính chủ, <strong>tự động đăng nhập</strong> và vào sân ngay.
                    </div>
                    <div id="tsj-pin-err" class="field-error" style="display:none"></div>
                  </div>
                `
                : ''
            }

            <div class="field">
              <label for="tsj-note">Ghi chú thêm (tùy chọn)</label>
              <input
                id="tsj-note"
                class="input"
                value="${esc(noteInput)}"
                placeholder="VD: Đến muộn 10 phút / bạn của Nam..."
                maxlength="200"
              />
            </div>

            <div class="btn-row mt-8" style="justify-content:space-between">
              <button type="button" class="btn btn-outline" id="tsj-back">${ICONS.arrowLeft} Quay lại</button>
              <button type="submit" class="btn btn-court" style="flex:1" id="tsj-confirm">
                ${ICONS.paddle} ${needsPin ? 'Xác nhận PIN & Tham gia' : 'Xác nhận tham gia'}
              </button>
            </div>
          </form>
        `;

        bodyEl.querySelector('#tsj-nickname')?.addEventListener('input', (e) => {
          nicknameInput = e.target.value;
        });
        bodyEl.querySelector('#tsj-note')?.addEventListener('input', (e) => {
          noteInput = e.target.value;
        });
        bodyEl.querySelector('#tsj-pin')?.addEventListener('input', (e) => {
          pinInput = e.target.value;
        });

        bodyEl.querySelectorAll('[data-tsj-gender]').forEach((btn) => {
          btn.addEventListener('click', () => {
            selectedGender = btn.dataset.tsjGender;
            render();
          });
        });

        bodyEl.querySelectorAll('[data-tsj-avatar]').forEach((btn) => {
          btn.addEventListener('click', () => {
            selectedAvatar = btn.dataset.tsjAvatar;
            render();
          });
        });

        bodyEl.querySelector('#tsj-back')?.addEventListener('click', () => {
          step = 1;
          render();
        });

        bodyEl.querySelector('#tsj-step2-form')?.addEventListener('submit', async (e) => {
          e.preventDefault();
          const nickEl = bodyEl.querySelector('#tsj-nickname');
          const nickErr = bodyEl.querySelector('#tsj-nick-err');
          const pinEl = bodyEl.querySelector('#tsj-pin');
          const pinErr = bodyEl.querySelector('#tsj-pin-err');

          const cleanNick = nickEl.value.trim();
          const cleanNote = bodyEl.querySelector('#tsj-note')?.value.trim() || '';
          const cleanPin = pinEl?.value.trim() || '';

          if (!cleanNick) {
            nickEl.classList.add('input-invalid');
            nickErr.textContent = 'Vui lòng nhập Nickname / Tên hiển thị.';
            nickErr.style.display = 'block';
            nickEl.focus();
            return;
          }
          nickEl.classList.remove('input-invalid');
          nickErr.style.display = 'none';

          if (needsPin && !/^\d{4,6}$/.test(cleanPin)) {
            pinEl.classList.add('input-invalid');
            pinErr.textContent = cleanPin
              ? 'Mã PIN phải gồm 4 đến 6 chữ số.'
              : 'Vui lòng nhập mã PIN để xác minh hồ sơ và đăng nhập.';
            pinErr.style.display = 'block';
            pinEl.focus();
            return;
          }
          if (pinEl && pinErr) {
            pinEl.classList.remove('input-invalid');
            pinErr.style.display = 'none';
          }

          const submitBtn = bodyEl.querySelector('#tsj-confirm');
          submitBtn.disabled = true;
          if (needsPin) {
            submitBtn.textContent = 'Đang xác thực PIN & đăng nhập...';
          }

          try {
            let res;
            let joinedDisplayName = cleanNick;
            let loggedInNow = false;

            if (!isExisting) {
              // New identity (Guest) with chosen avatar!
              if (inviteToken) {
                res = await api.post(`/invites/${encodeURIComponent(inviteToken)}/register`, {
                  event_id: ev.id,
                  is_guest: true,
                  guest_name: cleanNick,
                  guest_gender: selectedGender,
                  guest_avatar_id: selectedAvatar,
                  note: cleanNote,
                });
              } else {
                res = await api.post(`/events/${ev.id}/register`, {
                  is_guest: true,
                  guest_name: cleanNick,
                  guest_gender: selectedGender,
                  guest_avatar_id: selectedAvatar,
                  note: cleanNote,
                });
              }
            } else {
              // Existing pre-configured member
              joinedDisplayName = selectedMember.full_name;

              // If visitor is NOT logged in and profile requires PIN -> verify PIN & sign into real Supabase Auth session first!
              if (needsPin) {
                await signInWithPin({ memberId: selectedMember.id, pin: cleanPin });
                loggedInNow = true;
                // Sync nickname & gender if updated on Step 2 (best effort when member has self-edit permission)
                if (
                  cleanNick !== (selectedMember.nickname || selectedMember.full_name) ||
                  selectedGender !== (selectedMember.gender || 'male')
                ) {
                  await api
                    .put('/me/profile', {
                      full_name: selectedMember.full_name,
                      nickname: cleanNick,
                      gender: selectedGender,
                      birth_year: selectedMember.birth_year ?? null,
                      department: selectedMember.department || 'Bộ phận Giải pháp Bảo hiểm',
                      phone: selectedMember.phone || '',
                      email: selectedMember.email || '',
                      avatar_id: selectedMember.avatar_id,
                    })
                    .catch(() => {});
                }
              }

              if (inviteToken) {
                res = await api.post(`/invites/${encodeURIComponent(inviteToken)}/register`, {
                  event_id: ev.id,
                  is_guest: false,
                  member_id: selectedMember.id,
                  pin: cleanPin,
                  note: cleanNote,
                });
              } else {
                // Authenticated app flow: register directly
                const isNowSelf = (currentMe && currentMe.id === selectedMember.id) || loggedInNow;
                if (
                  isNowSelf &&
                  !loggedInNow &&
                  (cleanNick !== (selectedMember.nickname || selectedMember.full_name) ||
                    selectedGender !== (selectedMember.gender || 'male'))
                ) {
                  await api
                    .put('/me/profile', {
                      full_name: selectedMember.full_name,
                      nickname: cleanNick,
                      gender: selectedGender,
                      birth_year: selectedMember.birth_year ?? null,
                      department: selectedMember.department || 'Bộ phận Giải pháp Bảo hiểm',
                      phone: selectedMember.phone || '',
                      email: selectedMember.email || '',
                      avatar_id: selectedMember.avatar_id,
                    })
                    .catch(() => {});
                }
                res = await api.post(`/events/${ev.id}/register`, {
                  member_id: selectedMember.id,
                  note: cleanNote,
                });
              }
            }

            triggerJoinCelebration();
            showToast(
              loggedInNow
                ? `Đã đăng nhập ${joinedDisplayName} và ghi tên vào sân thành công!`
                : res.message || `Đã xác nhận ${joinedDisplayName} tham gia!`,
              'success'
            );
            closeModal();
            if (onSuccess) {
              await onSuccess(res.event, joinedDisplayName, { loggedIn: loggedInNow });
            }
          } catch (err) {
            if (pinEl && pinErr && (err.status === 401 || err.status === 403 || err.status === 429)) {
              pinEl.classList.add('input-invalid');
              pinErr.textContent = err.message;
              pinErr.style.display = 'block';
              pinEl.value = '';
              pinInput = '';
              pinEl.focus();
            } else {
              showToast(err.message, 'error');
            }
            submitBtn.disabled = false;
            submitBtn.innerHTML = `${ICONS.paddle} ${needsPin ? 'Xác nhận PIN & Tham gia' : 'Xác nhận tham gia'}`;
          }
        });
      };

      render();
    },
  });

  return close;
}
