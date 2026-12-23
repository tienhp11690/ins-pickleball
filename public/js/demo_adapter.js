// Browser-only Demo Mode API adapter for GitHub Pages / static hosting.
// IMPORTANT: Data is stored solely in this browser's localStorage and does NOT sync across users.

import { AVATARS } from './avatars.js';

const STORAGE_KEY = 'tcb_pb_demo_db_v1';

export function isDemoForced() {
  return new URLSearchParams(window.location.search).get('demo') === '1';
}

export function resetDemoData() {
  localStorage.removeItem(STORAGE_KEY);
}

function nowIso() {
  return new Date().toISOString();
}

function formatDate(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function addDays(base, days) {
  const d = new Date(base.getFullYear(), base.getMonth(), base.getDate() + days);
  return d;
}

// Simple SHA-256 hex in browser via SubtleCrypto (async) so demo mode also avoids plain PIN storage
async function hashDemoPin(pin, salt) {
  const data = new TextEncoder().encode(`demo_pin:${salt}:${pin}`);
  const buf = await crypto.subtle.digest('SHA-256', data);
  const hex = Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  return `demo_sha256$${salt}$${hex}`;
}

async function verifyDemoPin(pin, stored) {
  const parts = String(stored || '').split('$');
  if (parts.length !== 3 || parts[0] !== 'demo_sha256') return false;
  const actual = await hashDemoPin(pin, parts[1]);
  return actual === stored;
}

const SAMPLE_QR_DATA_URL =
  'data:image/svg+xml;charset=utf-8,' +
  encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 360" width="320" height="360">
    <rect width="320" height="360" rx="22" fill="#fff5f5"/>
    <rect x="16" y="16" width="288" height="328" rx="16" fill="#fff" stroke="#e2e8f0" stroke-width="2"/>
    <rect x="16" y="16" width="288" height="50" rx="16" fill="#e11d48"/>
    <text x="160" y="47" text-anchor="middle" fill="#fff" font-family="Arial" font-size="14" font-weight="bold">TECHCOMBANK • QR MẪU DEMO</text>
    <g transform="translate(70,84)" fill="#0f172a">
      <rect x="0" y="0" width="48" height="48" rx="6" fill="none" stroke="#0f172a" stroke-width="7"/>
      <rect x="14" y="14" width="20" height="20" fill="#e11d48"/>
      <rect x="132" y="0" width="48" height="48" rx="6" fill="none" stroke="#0f172a" stroke-width="7"/>
      <rect x="146" y="14" width="20" height="20" fill="#059669"/>
      <rect x="0" y="132" width="48" height="48" rx="6" fill="none" stroke="#0f172a" stroke-width="7"/>
      <rect x="14" y="146" width="20" height="20" fill="#0f172a"/>
      <rect x="64" y="16" width="52" height="14"/><rect x="64" y="48" width="24" height="24"/>
      <rect x="72" y="72" width="36" height="36" rx="8" fill="#10b981"/>
      <circle cx="90" cy="90" r="10" fill="#fef08a"/>
      <rect x="122" y="72" width="22" height="40"/><rect x="14" y="74" width="32" height="16"/>
      <rect x="64" y="128" width="42" height="16"/><rect x="122" y="132" width="46" height="36"/>
    </g>
    <text x="160" y="304" text-anchor="middle" fill="#0f172a" font-family="Arial" font-size="13" font-weight="bold">NGUYEN MINH QUAN</text>
    <text x="160" y="324" text-anchor="middle" fill="#475569" font-family="Arial" font-size="12">1903 6868 2026 88 • Techcombank</text>
  </svg>`);

async function loadDemoDb() {
  const raw = localStorage.getItem(STORAGE_KEY);
  if (raw) {
    try {
      return JSON.parse(raw);
    } catch {
      localStorage.removeItem(STORAGE_KEY);
    }
  }

  const today = new Date();
  const adminHash = await hashDemoPin('2468', 'tcbdemo');
  const db = {
    seq: 100,
    settings: {
      group_name: 'CLB Pickleball Giải pháp Bảo hiểm',
      organization_name: 'Bộ phận Giải pháp Bảo hiểm • Techcombank',
      welcome_message: 'Chế độ Demo trên trình duyệt — chọn buổi chơi trong tuần để trải nghiệm!',
      bank_name: 'Techcombank',
      bank_account_number: '1903 6868 2026 88',
      bank_account_holder: 'NGUYEN MINH QUAN',
      transfer_note_template: 'TCB PB [Ten] Dong quy thang',
      qr_data_url: SAMPLE_QR_DATA_URL,
      default_weeks_ahead: 4,
      schedule_effective_from: formatDate(today),
      default_invite_expiry_hours: 168,
      pin_notice: 'Chế độ Demo chỉ chạy trên trình duyệt hiện tại. Triển khai backend SQLite để dùng chung cả nhóm.',
    },
    labels: [
      { id: 1, name: 'Đánh cố định', color: '#059669', description: 'Đóng quỹ cố định hàng tháng', is_system: true },
      { id: 2, name: 'Tham gia xé vé', color: '#d97706', description: 'Tham gia linh hoạt theo buổi', is_system: true },
      { id: 3, name: 'Mới nhập môn', color: '#2563eb', description: 'Mới làm quen Pickleball', is_system: false },
    ],
    members: [
      { id: 1, full_name: 'Nguyễn Minh Quân', nickname: 'Quân Admin', email: 'quan.nm@techcombank.com.vn', phone: '', department: 'Bộ phận Giải pháp Bảo hiểm', avatar_id: 'tiger-pro', gender: 'male', birth_year: 1991, role: 'admin', pin_hash: adminHash, pin_enabled: true, is_active: true, label_ids: [1], created_at: nowIso() },
      { id: 2, full_name: 'Trần Thu Hà', nickname: 'Hà', email: 'ha.tt@techcombank.com.vn', phone: '', department: 'Bộ phận Giải pháp Bảo hiểm', avatar_id: 'cat-headband', gender: 'female', birth_year: 1994, role: 'member', pin_hash: null, pin_enabled: false, is_active: true, label_ids: [1], created_at: nowIso() },
      { id: 3, full_name: 'Lê Hoàng Nam', nickname: 'Nam', email: 'nam.lh@techcombank.com.vn', phone: '', department: 'Bộ phận Giải pháp Bảo hiểm', avatar_id: 'duck-paddle', gender: 'male', birth_year: 1993, role: 'member', pin_hash: null, pin_enabled: false, is_active: true, label_ids: [1], created_at: nowIso() },
      { id: 4, full_name: 'Phạm Bảo Ngọc', nickname: 'Ngọc', email: 'ngoc.pb@techcombank.com.vn', phone: '', department: 'Bộ phận Giải pháp Bảo hiểm', avatar_id: 'bunny-spark', gender: 'female', birth_year: 1996, role: 'member', pin_hash: null, pin_enabled: false, is_active: true, label_ids: [1], created_at: nowIso() },
      { id: 5, full_name: 'Vũ Thảo Linh', nickname: 'Linh', email: 'linh.vt@techcombank.com.vn', phone: '', department: 'Bộ phận Giải pháp Bảo hiểm', avatar_id: 'unicorn-pastel', gender: 'female', birth_year: 1997, role: 'member', pin_hash: null, pin_enabled: false, is_active: true, label_ids: [2], created_at: nowIso() },
      { id: 6, full_name: 'Bùi Đức Anh', nickname: 'Đức Anh', email: 'anh.bd@techcombank.com.vn', phone: '', department: 'Bộ phận Giải pháp Bảo hiểm', avatar_id: 'shiba-happy', gender: 'male', birth_year: 1995, role: 'member', pin_hash: null, pin_enabled: false, is_active: true, label_ids: [1], created_at: nowIso() },
    ],
    venues: [
      { id: 1, name: 'Sân Pickleball Mỹ Đình Indoor', address: 'Ngõ 18 Lê Đức Thọ, Nam Từ Liêm, Hà Nội', directions: 'Cổng số 2 rẽ phải vào nhà thi đấu có mái che.', map_url: 'https://maps.google.com/?q=My+Dinh+Pickleball+Ha+Noi', note: '2 sân số 3 & 4 đặt cố định.', is_active: true },
      { id: 2, name: 'Cụm Sân Pickleball Tây Hồ Riverside', address: '156 Trích Sài, Tây Hồ, Hà Nội', directions: 'Đối diện hồ Tây, đi thẳng 50m.', map_url: 'https://maps.google.com/?q=Trich+Sai+Tay+Ho+Ha+Noi', note: 'Sân thoáng mát có đèn LED.', is_active: true },
    ],
    schedules: [
      { id: 1, title: 'Kèo Thứ 3 • Giải pháp Bảo hiểm', day_of_week: 2, start_time: '18:00', end_time: '20:00', venue_id: 1, max_players: 12, note: 'Nhớ mang giày đế bằng.', effective_from: formatDate(today), weeks_ahead: 4, is_active: true },
      { id: 2, title: 'Kèo Thứ 5 • Giao lưu & Xé vé', day_of_week: 4, start_time: '18:00', end_time: '20:00', venue_id: 2, max_players: 10, note: 'Khởi động từ 17:50.', effective_from: formatDate(today), weeks_ahead: 4, is_active: true },
    ],
    events: [
      { id: 1, recurring_schedule_id: 1, title: 'Kèo Tuần Trước • Khởi động', event_date: formatDate(addDays(today, -4)), start_time: '18:00', end_time: '20:00', venue_id: 1, max_players: 12, status: 'closed', admin_note: 'Đủ 2 sân rất vui!', is_custom_override: true },
      { id: 2, recurring_schedule_id: 1, title: 'Kèo Thứ 3 • Giải pháp Bảo hiểm', event_date: formatDate(addDays(today, 2)), start_time: '18:00', end_time: '20:00', venue_id: 1, max_players: 12, status: 'open', admin_note: '2 sân số 3 & 4 trong nhà.', is_custom_override: false },
      { id: 3, recurring_schedule_id: 2, title: 'Kèo Thứ 5 • Giao lưu & Xé vé', event_date: formatDate(addDays(today, 4)), start_time: '18:00', end_time: '20:00', venue_id: 2, max_players: 10, status: 'open', admin_note: 'Chào đón anh chị em xé vé.', is_custom_override: false },
    ],
    registrations: [
      { id: 1, event_id: 1, member_id: 1, is_guest: false, guest_name: '', note: '', status: 'registered', created_at: nowIso() },
      { id: 2, event_id: 1, member_id: 2, is_guest: false, guest_name: '', note: '', status: 'registered', created_at: nowIso() },
      { id: 3, event_id: 2, member_id: 1, is_guest: false, guest_name: '', note: '', status: 'registered', created_at: nowIso() },
      { id: 4, event_id: 2, member_id: 2, is_guest: false, guest_name: '', note: '', status: 'registered', created_at: nowIso() },
      { id: 5, event_id: 2, member_id: 3, is_guest: false, guest_name: '', note: '', status: 'registered', created_at: nowIso() },
      { id: 6, event_id: 2, member_id: null, is_guest: true, guest_name: 'Nguyễn Hải Đăng', note: 'Bạn anh Nam', status: 'registered', created_at: nowIso() },
    ],
    guestLogs: [
      { id: 1, event_id: 2, guest_name: 'Nguyễn Hải Đăng', guest_name_normalized: 'nguyễn hải đăng', note: 'Bạn anh Nam', promoted_member_id: null, created_at: nowIso() },
    ],
    transactions: [
      { id: 1, type: 'fund_income', amount: 500000, description: 'Đóng quỹ cố định tháng này', transaction_date: formatDate(addDays(today, -6)), member_id: 1, created_by_member_id: 1, status: 'confirmed', note: '', reviewed_by_member_id: 1, review_note: 'Admin tạo', receipt_data_url: null, created_at: nowIso(), history: [{ action: 'created', actor_name: 'Nguyễn Minh Quân', old_status: '', new_status: 'confirmed', note: 'Đóng quỹ', created_at: nowIso() }] },
      { id: 2, type: 'fund_income', amount: 500000, description: 'Đóng quỹ cố định tháng này', transaction_date: formatDate(addDays(today, -5)), member_id: 2, created_by_member_id: 2, status: 'confirmed', note: '', reviewed_by_member_id: 1, review_note: 'Đã đối soát', receipt_data_url: null, created_at: nowIso(), history: [{ action: 'created', actor_name: 'Trần Thu Hà', old_status: '', new_status: 'pending', note: 'Nộp quỹ', created_at: nowIso() }, { action: 'confirmed', actor_name: 'Nguyễn Minh Quân', old_status: 'pending', new_status: 'confirmed', note: 'Đã đối soát', created_at: nowIso() }] },
      { id: 3, type: 'fund_expense', amount: 480000, description: 'Đặt cọc thuê 2 sân Mỹ Đình', transaction_date: formatDate(addDays(today, -3)), member_id: 1, created_by_member_id: 1, status: 'confirmed', note: '', reviewed_by_member_id: 1, review_note: 'Admin tạo', receipt_data_url: null, created_at: nowIso(), history: [{ action: 'created', actor_name: 'Nguyễn Minh Quân', old_status: '', new_status: 'confirmed', note: 'Thuê sân', created_at: nowIso() }] },
      { id: 4, type: 'fund_income', amount: 500000, description: 'Nộp quỹ tháng này', transaction_date: formatDate(addDays(today, -1)), member_id: 6, created_by_member_id: 6, status: 'pending', note: 'Vừa CK qua TCB', reviewed_by_member_id: null, review_note: '', receipt_data_url: null, created_at: nowIso(), history: [{ action: 'created', actor_name: 'Bùi Đức Anh', old_status: '', new_status: 'pending', note: 'Chờ xác nhận', created_at: nowIso() }] },
      { id: 5, type: 'personal_expense', amount: 145000, description: 'Mua nước điện giải cho cả đội', transaction_date: formatDate(addDays(today, -2)), member_id: 3, created_by_member_id: 3, status: 'self_reported', note: 'Tự ứng trước', reviewed_by_member_id: null, review_note: '', receipt_data_url: null, created_at: nowIso(), history: [{ action: 'created', actor_name: 'Lê Hoàng Nam', old_status: '', new_status: 'self_reported', note: 'Tự khai chi cá nhân', created_at: nowIso() }] },
    ],
    invites: [
      { id: 1, token: 'demo-tcb-invite-01', event_id: 2, title: 'Mời giao lưu Pickleball (Demo)', created_by_member_id: 1, expires_at: new Date(Date.now() + 7 * 86400000).toISOString(), revoked_at: null, uses_count: 1, created_at: nowIso() },
    ],
    collections: [
      {
        id: 1,
        title: 'Đóng quỹ cố định tháng này',
        amount_per_member: 500000,
        due_date: formatDate(addDays(today, 7)),
        note: 'Thu quỹ cố định thuê sân & bóng hàng tuần.',
        status: 'open',
        created_by_member_id: 1,
        created_at: nowIso(),
        items: [
          { id: 11, member_id: 1, amount: 500000, status: 'paid', paid_at: nowIso(), confirmed_by_member_id: 1, transaction_id: 1 },
          { id: 12, member_id: 2, amount: 500000, status: 'paid', paid_at: nowIso(), confirmed_by_member_id: 1, transaction_id: 2 },
          { id: 13, member_id: 3, amount: 500000, status: 'unpaid', paid_at: null, confirmed_by_member_id: null, transaction_id: null },
          { id: 14, member_id: 4, amount: 500000, status: 'unpaid', paid_at: null, confirmed_by_member_id: null, transaction_id: null },
        ],
      },
    ],
    sessions: {},
    pinFails: {},
    editRequests: [],
    auditLogs: [
      { id: 1, actor_name: 'Hệ thống Demo', action: 'demo.initialized', target_type: 'system', target_id: '', details_json: '{"note":"Dữ liệu mẫu cục bộ trình duyệt"}', created_at: nowIso() },
    ],
  };

  saveDemoDb(db);
  return db;
}

function saveDemoDb(db) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
}

function fail(status, message, data = {}) {
  const err = new Error(message);
  err.status = status;
  err.data = { error: message, ...data };
  throw err;
}

function getMemberLabels(db, member) {
  const ids = new Set(member.label_ids || []);
  return db.labels.filter((l) => ids.has(l.id));
}

function serializeMemberProfile(db, m) {
  const today = formatDate(new Date());
  const regs = db.registrations.filter((r) => r.member_id === m.id && r.status === 'registered');
  const attended = regs.filter((r) => {
    const ev = db.events.find((e) => e.id === r.event_id);
    return ev && ev.status !== 'cancelled' && (ev.event_date < today || ev.status === 'closed');
  }).length;
  const txs = db.transactions.filter((t) => t.member_id === m.id);
  const myDues = (db.collections || []).flatMap((c) =>
    (c.items || [])
      .filter((it) => it.member_id === m.id)
      .map((it) => ({
        ...it,
        collection_id: c.id,
        collection_title: c.title,
        due_date: c.due_date,
        collection_note: c.note,
        collection_status: c.status,
      }))
  );
  const myUnpaid = myDues.filter((d) => d.status === 'unpaid' && d.collection_status === 'open');
  return {
    id: m.id,
    full_name: m.full_name,
    nickname: m.nickname,
    email: m.email,
    phone: m.phone,
    department: m.department,
    avatar_id: m.avatar_id,
    gender: m.gender || 'male',
    birth_year: m.birth_year ?? null,
    can_self_edit: m.role === 'admin' || Boolean(m.can_self_edit),
    role: m.role,
    pin_enabled: Boolean(m.pin_enabled),
    requires_pin: m.role === 'admin' || Boolean(m.pin_enabled),
    is_active: m.is_active !== false,
    labels: getMemberLabels(db, m),
    stats: {
      registered_sessions: regs.length,
      attended_sessions: attended,
      total_paid_confirmed: txs.filter((t) => t.type === 'fund_income' && t.status === 'confirmed').reduce((a, b) => a + b.amount, 0),
      total_paid_pending: txs.filter((t) => t.type === 'fund_income' && t.status === 'pending').reduce((a, b) => a + b.amount, 0),
      total_personal_expense: txs.filter((t) => t.type === 'personal_expense').reduce((a, b) => a + b.amount, 0),
      unpaid_dues_count: myUnpaid.length,
      unpaid_dues_total: myUnpaid.reduce((a, b) => a + b.amount, 0),
    },
    my_dues: myDues,
    my_edit_requests: (db.editRequests || []).filter((r) => r.member_id === m.id),
    recent_events: db.registrations
      .filter((r) => r.member_id === m.id)
      .map((r) => {
        const ev = db.events.find((e) => e.id === r.event_id);
        const v = ev ? db.venues.find((x) => x.id === ev.venue_id) : null;
        return ev
          ? { id: ev.id, title: ev.title, event_date: ev.event_date, start_time: ev.start_time, venue_name: v?.name || '', registration_status: r.status }
          : null;
      })
      .filter(Boolean),
    recent_transactions: txs.map((t) => ({ ...t, has_receipt: Boolean(t.receipt_data_url) })),
  };
}

function serializeEvent(db, ev, currentMemberId) {
  const venue = db.venues.find((v) => v.id === ev.venue_id) || { id: 0, name: 'Sân mẫu', address: '', directions: '', map_url: '', note: '' };
  const regs = db.registrations.filter((r) => r.event_id === ev.id && r.status === 'registered');
  const participants = [];
  const guests = [];
  let myRegId = null;
  let maleCount = 0;
  let femaleCount = 0;
  let otherCount = 0;

  for (const r of regs) {
    if (r.is_guest) {
      const g = r.guest_gender || 'male';
      if (g === 'female') femaleCount++;
      else if (g === 'male') maleCount++;
      else otherCount++;
      guests.push({ registration_id: r.id, member_id: null, is_guest: true, name: r.guest_name, full_name: r.guest_name, nickname: r.guest_name, department: 'Khách mời / Định danh mới', birth_year: null, gender: g, avatar_id: r.guest_avatar_id || 'pickle-smile', role: 'guest', labels: [], note: r.note, created_at: r.created_at });
    } else {
      const m = db.members.find((x) => x.id === r.member_id);
      if (!m) continue;
      const g = m.gender || 'male';
      if (g === 'female') femaleCount++;
      else if (g === 'male') maleCount++;
      else otherCount++;
      if (m.id === currentMemberId) myRegId = r.id;
      participants.push({ registration_id: r.id, member_id: m.id, is_guest: false, name: m.full_name, full_name: m.full_name, nickname: m.nickname || m.full_name, department: m.department || 'Bộ phận Giải pháp Bảo hiểm', birth_year: m.birth_year ?? null, gender: g, avatar_id: m.avatar_id, role: m.role, labels: getMemberLabels(db, m), note: r.note, created_at: r.created_at });
    }
  }

  const total = participants.length + guests.length;
  return {
    ...ev,
    venue,
    venue_name: venue.name,
    venue_address: venue.address,
    venue_map_url: venue.map_url,
    registered_count: total,
    member_count: participants.length,
    guest_count: guests.length,
    male_count: maleCount,
    female_count: femaleCount,
    other_count: otherCount,
    remaining_slots: Math.max(0, ev.max_players - total),
    is_full: total >= ev.max_players,
    is_registered: myRegId !== null,
    my_registration_id: myRegId,
    preview_participants: [...participants, ...guests].slice(0, 6).map((p) => ({ id: p.registration_id, name: p.name, avatar_id: p.avatar_id, is_guest: p.is_guest })),
    participants,
    guests,
  };
}

function generateDemoEvents(db) {
  const today = new Date();
  let created = 0;
  for (const s of db.schedules.filter((x) => x.is_active)) {
    const start = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    const end = addDays(start, (s.weeks_ahead || 4) * 7);
    for (let d = new Date(start); d <= end; d = addDays(d, 1)) {
      const dow = d.getDay() === 0 ? 7 : d.getDay();
      if (dow !== s.day_of_week) continue;
      const dateStr = formatDate(d);
      const exists = db.events.some((e) => e.recurring_schedule_id === s.id && e.event_date === dateStr);
      if (!exists) {
        db.events.push({
          id: ++db.seq,
          recurring_schedule_id: s.id,
          title: s.title,
          event_date: dateStr,
          start_time: s.start_time,
          end_time: s.end_time,
          venue_id: s.venue_id,
          max_players: s.max_players,
          status: 'open',
          admin_note: s.note || '',
          is_custom_override: false,
        });
        created++;
      }
    }
  }
  return created;
}

export async function handleDemoRequest(method, rawPath, body, token) {
  const db = await loadDemoDb();
  const [path, qs] = rawPath.split('?');
  const params = new URLSearchParams(qs || '');

  const currentMemberId = token && db.sessions[token] ? db.sessions[token] : null;
  const me = currentMemberId ? db.members.find((m) => m.id === currentMemberId && m.is_active) : null;
  const requireAuth = () => {
    if (!me) fail(401, 'Vui lòng chọn hồ sơ thành viên trước.');
    return me;
  };
  const requireAdmin = () => {
    const u = requireAuth();
    if (u.role !== 'admin') fail(403, 'Chỉ Admin mới có quyền thực hiện thao tác này.');
    return u;
  };
  const addAudit = (action, targetType, targetId = '', details = {}) => {
    db.auditLogs.unshift({
      id: ++db.seq,
      actor_name: me?.full_name || 'Khách',
      action,
      target_type: targetType,
      target_id: String(targetId),
      details_json: JSON.stringify(details),
      created_at: nowIso(),
    });
  };

  const demoAuthConfig = {
    provider: 'supabase',
    configured: true,
    supabase_url: 'demo://supabase-local',
    supabase_publishable_key: 'sb_publishable_demo',
    magic_link_enabled: true,
    allow_signup: true,
    group_name: db.settings.group_name,
    organization_name: db.settings.organization_name,
  };

  if (method === 'GET' && path === '/auth/config') {
    return demoAuthConfig;
  }

  // Bootstrap & Profiles
  if (method === 'GET' && path === '/bootstrap') {
    if (!me) {
      return {
        mode: 'demo',
        authenticated: false,
        auth: demoAuthConfig,
        settings: {
          group_name: db.settings.group_name,
          organization_name: db.settings.organization_name,
          welcome_message: db.settings.welcome_message,
        },
        me: null,
        labels: [],
        venues: [],
        avatars: AVATARS.map((a) => a.id),
        quick_stats: {},
      };
    }
    const inc = db.transactions.filter((t) => t.type === 'fund_income' && t.status === 'confirmed').reduce((a, b) => a + b.amount, 0);
    const exp = db.transactions.filter((t) => t.type === 'fund_expense' && t.status === 'confirmed').reduce((a, b) => a + b.amount, 0);
    return {
      mode: 'demo',
      authenticated: true,
      auth: demoAuthConfig,
      settings: { ...db.settings, qr_url: db.settings.qr_data_url },
      me: serializeMemberProfile(db, me),
      labels: db.labels.map((l) => ({ ...l, member_count: db.members.filter((m) => (m.label_ids || []).includes(l.id)).length })),
      venues: db.venues.filter((v) => v.is_active),
      avatars: AVATARS.map((a) => a.id),
      quick_stats: {
        official_balance: inc - exp,
        pending_transactions: db.transactions.filter((t) => t.status === 'pending').length,
      },
    };
  }

  if (method === 'GET' && path === '/club') {
    const u = requireAuth();
    const schedules = (db.schedules || [])
      .filter((s) => s.is_active)
      .map((s) => {
        const v = db.venues.find((x) => x.id === s.venue_id) || {};
        return {
          ...s,
          venue_name: v.name || '',
          venue_address: v.address || '',
          venue_directions: v.directions || '',
          venue_map_url: v.map_url || '',
          venue_note: v.note || '',
        };
      });
    const pendingEditCount = (db.editRequests || []).filter((r) => r.status === 'pending').length;
    return {
      club: {
        group_name: db.settings.group_name,
        organization_name: db.settings.organization_name,
        welcome_message: db.settings.welcome_message,
        cover_url: db.settings.cover_data_url || null,
        allow_member_self_edit: Boolean(db.settings.allow_member_self_edit),
      },
      schedules,
      venues: db.venues.filter((v) => v.is_active),
      members: db.members.filter((m) => m.is_active).map((m) => serializeMemberProfile(db, m)),
      labels: db.labels,
      pending_edit_requests_count: u.role === 'admin' ? pendingEditCount : 0,
      my_edit_requests: (db.editRequests || []).filter((r) => r.member_id === u.id),
    };
  }

  if (method === 'GET' && path === '/profiles') {
    requireAuth();
    return { profiles: db.members.filter((m) => m.is_active).map((m) => serializeMemberProfile(db, m)) };
  }

  if (method === 'POST' && path === '/auth/demo-magic-link') {
    const email = String(body.email || '').trim().toLowerCase();
    if (!email || !email.includes('@')) fail(400, 'Vui lòng nhập email hợp lệ.');
    db.demoMagicTokens = db.demoMagicTokens || {};
    const magicToken = `demo_sb_${Date.now()}_${Math.random().toString(36).slice(2)}`;
    db.demoMagicTokens[magicToken] = email;
    saveDemoDb(db);
    return { email, demo_access_token: magicToken, message: 'Đã tạo Magic Link mẫu (Demo).' };
  }

  if (method === 'POST' && path === '/auth/supabase/session') {
    const accessToken = String(body.access_token || '').trim();
    db.demoMagicTokens = db.demoMagicTokens || {};
    const email = db.demoMagicTokens[accessToken];
    if (!email) fail(401, 'Phiên Magic Link Demo không hợp lệ hoặc đã hết hạn.');
    delete db.demoMagicTokens[accessToken];

    let m = db.members.find((x) => (x.email || '').trim().toLowerCase() === email);
    let provisioned = false;
    if (m && !m.is_active) fail(403, 'Tài khoản này đã bị Admin tạm khóa.');
    if (!m) {
      const prefix = email.split('@')[0];
      const name = prefix
        .split(/[._\-+]+/)
        .filter(Boolean)
        .map((w) => w[0].toUpperCase() + w.slice(1))
        .join(' ');
      m = {
        id: ++db.seq,
        full_name: name || email,
        nickname: (name || email).split(' ').pop(),
        email,
        phone: '',
        department: 'Bộ phận Giải pháp Bảo hiểm',
        avatar_id: 'duck-paddle',
        gender: 'male',
        birth_year: null,
        role: 'member',
        pin_hash: null,
        pin_enabled: false,
        is_active: true,
        label_ids: [],
        created_at: nowIso(),
      };
      db.members.push(m);
      provisioned = true;
    }

    const newToken = `demo_${Date.now()}_${Math.random().toString(36).slice(2)}`;
    db.sessions[newToken] = m.id;
    addAudit('auth.supabase_login', 'member', m.id, { email, provisioned });
    saveDemoDb(db);
    return {
      token: newToken,
      member: serializeMemberProfile(db, m),
      provisioned,
      message: `Đăng nhập thành công (${m.full_name})!`,
    };
  }

  if (method === 'POST' && path === '/auth/select-profile') {
    fail(410, 'Đăng nhập bằng chọn hồ sơ/PIN đã được thay thế bằng Supabase Magic Link.');
  }

  if (method === 'POST' && path === '/auth/logout') {
    if (token) delete db.sessions[token];
    saveDemoDb(db);
    return { message: 'Đã thoát hồ sơ.' };
  }

  if (method === 'GET' && path === '/auth/me') {
    return { member: me ? serializeMemberProfile(db, me) : null };
  }

  if (method === 'PUT' && path === '/me/profile') {
    const u = requireAuth();
    if (u.role !== 'admin' && !u.can_self_edit && !db.settings.allow_member_self_edit) {
      fail(403, 'Thông tin do Admin quản lý. Vui lòng gửi yêu cầu chỉnh sửa.');
    }
    u.full_name = String(body.full_name || '').trim() || u.full_name;
    u.nickname = String(body.nickname || '').trim();
    if (body.gender) u.gender = body.gender;
    if ('birth_year' in body) u.birth_year = body.birth_year ? Number(body.birth_year) : null;
    if (body.department) u.department = String(body.department).trim();
    u.phone = String(body.phone || '').trim();
    u.email = String(body.email || '').trim();
    if (body.avatar_id) u.avatar_id = body.avatar_id;
    saveDemoDb(db);
    return { member: serializeMemberProfile(db, u), message: 'Đã cập nhật hồ sơ (Demo).' };
  }

  if (method === 'POST' && path === '/me/profile-edit-requests') {
    const u = requireAuth();
    db.editRequests = db.editRequests || [];
    const reqObj = {
      id: ++db.seq,
      member_id: u.id,
      proposed_full_name: body.full_name || u.full_name,
      proposed_nickname: body.nickname || '',
      proposed_gender: body.gender || u.gender || 'male',
      proposed_birth_year: body.birth_year ? Number(body.birth_year) : null,
      proposed_department: body.department || u.department || '',
      proposed_phone: body.phone || '',
      proposed_email: body.email || '',
      proposed_avatar_id: body.avatar_id || u.avatar_id,
      reason: body.reason || '',
      status: 'pending',
      review_note: '',
      created_at: nowIso(),
    };
    db.editRequests.unshift(reqObj);
    saveDemoDb(db);
    return { id: reqObj.id, message: 'Đã gửi yêu cầu chỉnh sửa tới Admin (Demo)!' };
  }

  if (method === 'PUT' && path === '/me/pin') {
    const u = requireAuth();
    if (u.pin_enabled) {
      const ok = await verifyDemoPin(String(body.current_pin || ''), u.pin_hash);
      if (!ok) fail(401, 'Mã PIN hiện tại không đúng.');
    }
    if (body.disable_pin) {
      if (u.role === 'admin') fail(400, 'Admin không thể tắt mã PIN.');
      u.pin_hash = null;
      u.pin_enabled = false;
    } else {
      const np = String(body.new_pin || '').trim();
      if (!/^\d{4,6}$/.test(np)) fail(400, 'PIN mới phải gồm 4-6 chữ số.');
      u.pin_hash = await hashDemoPin(np, `m${u.id}`);
      u.pin_enabled = true;
    }
    saveDemoDb(db);
    return { member: serializeMemberProfile(db, u), message: 'Đã cập nhật mã PIN (Demo).' };
  }

  // Events
  if (method === 'GET' && path === '/events') {
    const scope = params.get('scope') || 'upcoming';
    const today = formatDate(new Date());
    let list = [...db.events];
    if (scope === 'upcoming') list = list.filter((e) => e.event_date >= today && e.status !== 'closed').sort((a, b) => a.event_date.localeCompare(b.event_date));
    else if (scope === 'past') list = list.filter((e) => e.event_date < today || e.status === 'closed').sort((a, b) => b.event_date.localeCompare(a.event_date));
    else list.sort((a, b) => b.event_date.localeCompare(a.event_date));
    return { events: list.map((e) => serializeEvent(db, e, currentMemberId)) };
  }

  const evDetailMatch = path.match(/^\/events\/(\d+)$/);
  if (method === 'GET' && evDetailMatch) {
    const ev = db.events.find((e) => e.id === Number(evDetailMatch[1]));
    if (!ev) fail(404, 'Không tìm thấy sự kiện.');
    return { event: serializeEvent(db, ev, currentMemberId) };
  }

  const evRegMatch = path.match(/^\/events\/(\d+)\/register$/);
  if (method === 'POST' && evRegMatch) {
    const ev = db.events.find((e) => e.id === Number(evRegMatch[1]));
    if (!ev || ev.status !== 'open') fail(409, 'Sự kiện không mở đăng ký.');
    const activeRegs = db.registrations.filter((r) => r.event_id === ev.id && r.status === 'registered');
    if (activeRegs.length >= ev.max_players) fail(409, 'Sự kiện đã đủ chỗ.');

    if (body.is_guest) {
      const name = String(body.guest_name || '').trim();
      if (!name) fail(400, 'Vui lòng nhập tên hiển thị.');
      const g = body.guest_gender || 'male';
      const norm = name.toLowerCase();
      if (activeRegs.some((r) => r.is_guest && r.guest_name.toLowerCase() === norm)) fail(409, 'Khách mời này đã đăng ký rồi.');
      db.registrations.push({ id: ++db.seq, event_id: ev.id, member_id: null, is_guest: true, guest_name: name, guest_gender: g, guest_avatar_id: body.guest_avatar_id || 'pickle-smile', note: body.note || '', status: 'registered', created_at: nowIso() });
      db.guestLogs.unshift({ id: ++db.seq, event_id: ev.id, guest_name: name, guest_name_normalized: norm, guest_gender: g, guest_avatar_id: body.guest_avatar_id || 'pickle-smile', note: body.note || '', promoted_member_id: null, created_at: nowIso() });
      saveDemoDb(db);
      return { event: serializeEvent(db, ev, currentMemberId), message: `Đã đăng ký "${name}" tham gia thành công!` };
    }
    const mid = Number(body.member_id || currentMemberId);
    if (!mid) fail(400, 'Vui lòng chọn thành viên.');
    if (activeRegs.some((r) => r.member_id === mid)) fail(409, 'Thành viên này đã đăng ký rồi.');
    db.registrations.push({ id: ++db.seq, event_id: ev.id, member_id: mid, is_guest: false, guest_name: '', note: body.note || '', status: 'registered', created_at: nowIso() });
    saveDemoDb(db);
    return { event: serializeEvent(db, ev, currentMemberId), message: 'Đăng ký tham gia thành công!' };
  }

  const evCancelMatch = path.match(/^\/events\/(\d+)\/cancel$/);
  if (method === 'POST' && evCancelMatch) {
    const u = requireAuth();
    const evId = Number(evCancelMatch[1]);
    const reg = body.registration_id
      ? db.registrations.find((r) => r.id === Number(body.registration_id) && r.event_id === evId)
      : db.registrations.find((r) => r.event_id === evId && r.member_id === u.id && r.status === 'registered');
    if (!reg) fail(404, 'Không tìm thấy lượt đăng ký.');
    reg.status = 'cancelled';
    saveDemoDb(db);
    return { message: 'Đã hủy đăng ký.' };
  }

  // Invites
  const invMatch = path.match(/^\/invites\/([^/]+)$/);
  if (method === 'GET' && invMatch) {
    const inv = db.invites.find((i) => i.token === decodeURIComponent(invMatch[1]));
    if (!inv || inv.revoked_at || new Date(inv.expires_at) < new Date()) fail(410, 'Liên kết mời đã hết hạn hoặc bị thu hồi.');
    const evs = inv.event_id
      ? db.events.filter((e) => e.id === inv.event_id)
      : db.events.filter((e) => e.status === 'open');
    return {
      invite: inv,
      group_name: db.settings.group_name,
      organization_name: db.settings.organization_name,
      events: evs.map((e) => serializeEvent(db, e, null)),
      profiles: db.members.filter((m) => m.is_active).map((m) => serializeMemberProfile(db, m)),
    };
  }
  const invRegMatch = path.match(/^\/invites\/([^/]+)\/register$/);
  if (method === 'POST' && invRegMatch) {
    const inv = db.invites.find((i) => i.token === decodeURIComponent(invRegMatch[1]));
    if (!inv || inv.revoked_at || new Date(inv.expires_at) < new Date()) fail(410, 'Liên kết mời không còn hiệu lực.');
    const evId = inv.event_id || Number(body.event_id);
    if (body.is_guest === false && body.member_id) {
      const m = db.members.find((x) => x.id === Number(body.member_id));
      if (m && (m.role === 'admin' || m.pin_enabled)) {
        const ok = await verifyDemoPin(String(body.pin || ''), m.pin_hash);
        if (!ok) fail(401, 'Mã PIN không đúng (PIN Admin mẫu: 2468).', { requires_pin: true });
      }
      const res = await handleDemoRequest('POST', `/events/${evId}/register`, { member_id: body.member_id }, token);
      inv.uses_count = (inv.uses_count || 0) + 1;
      saveDemoDb(db);
      return res;
    }
    const res = await handleDemoRequest('POST', `/events/${evId}/register`, { is_guest: true, guest_name: body.guest_name, guest_gender: body.guest_gender || 'male', guest_avatar_id: body.guest_avatar_id || 'pickle-smile', note: body.note }, null);
    inv.uses_count = (inv.uses_count || 0) + 1;
    saveDemoDb(db);
    return res;
  }

  // Finance
  if (method === 'GET' && path === '/finance/summary') {
    const inc = db.transactions.filter((t) => t.type === 'fund_income' && t.status === 'confirmed').reduce((a, b) => a + b.amount, 0);
    const exp = db.transactions.filter((t) => t.type === 'fund_expense' && t.status === 'confirmed').reduce((a, b) => a + b.amount, 0);
    return {
      official_balance: inc - exp,
      official_total_income: inc,
      official_total_expense: exp,
      pending_count: db.transactions.filter((t) => t.status === 'pending').length,
      pending_income: db.transactions.filter((t) => t.status === 'pending' && t.type === 'fund_income').reduce((a, b) => a + b.amount, 0),
      filtered: { total_income: inc, total_expense: exp, net: inc - exp },
      bank: {
        bank_name: db.settings.bank_name,
        account_number: db.settings.bank_account_number,
        account_holder: db.settings.bank_account_holder,
        transfer_note_template: db.settings.transfer_note_template,
        qr_url: db.settings.qr_data_url,
      },
      member_totals: db.members.filter((m) => m.is_active).map((m) => {
        const mt = db.transactions.filter((t) => t.member_id === m.id);
        return {
          member_id: m.id,
          full_name: m.full_name,
          avatar_id: m.avatar_id,
          labels: getMemberLabels(db, m),
          confirmed_income: mt.filter((t) => t.type === 'fund_income' && t.status === 'confirmed').reduce((a, b) => a + b.amount, 0),
          pending_income: mt.filter((t) => t.type === 'fund_income' && t.status === 'pending').reduce((a, b) => a + b.amount, 0),
          personal_self_reported: mt.filter((t) => t.type === 'personal_expense' && t.status === 'self_reported').reduce((a, b) => a + b.amount, 0),
        };
      }),
    };
  }

  if (method === 'GET' && path === '/finance/transactions') {
    let list = [...db.transactions];
    if (params.get('from')) list = list.filter((t) => t.transaction_date >= params.get('from'));
    if (params.get('to')) list = list.filter((t) => t.transaction_date <= params.get('to'));
    if (params.get('type')) list = list.filter((t) => t.type === params.get('type'));
    if (params.get('status')) list = list.filter((t) => t.status === params.get('status'));
    if (params.get('member_id')) list = list.filter((t) => String(t.member_id) === params.get('member_id'));
    list.sort((a, b) => b.transaction_date.localeCompare(a.transaction_date) || b.id - a.id);
    return {
      transactions: list.map((t) => {
        const m = db.members.find((x) => x.id === t.member_id);
        const cb = db.members.find((x) => x.id === t.created_by_member_id);
        const rb = db.members.find((x) => x.id === t.reviewed_by_member_id);
        const canSee = Boolean(t.receipt_data_url) && (me?.role === 'admin' || me?.id === t.member_id);
        return {
          ...t,
          member_name: m?.full_name || 'Quỹ chung',
          member_avatar: m?.avatar_id || 'pickle-smile',
          created_by_name: cb?.full_name || 'Hệ thống',
          reviewed_by_name: rb?.full_name || null,
          has_receipt: Boolean(t.receipt_data_url),
          receipt_url: canSee ? t.receipt_data_url : null,
        };
      }),
    };
  }

  if (method === 'GET' && path === '/finance/collections') {
    const serializeCols = () =>
      (db.collections || []).map((c) => {
        const items = (c.items || []).map((it) => {
          const m = db.members.find((x) => x.id === it.member_id);
          const cb = db.members.find((x) => x.id === it.confirmed_by_member_id);
          return {
            ...it,
            collection_id: c.id,
            full_name: m?.full_name || 'Thành viên',
            nickname: m?.nickname || m?.full_name || 'Thành viên',
            avatar_id: m?.avatar_id || 'duck-paddle',
            gender: m?.gender || 'male',
            confirmed_by_name: cb?.full_name || null,
          };
        });
        const paid = items.filter((i) => i.status === 'paid');
        return {
          ...c,
          total_count: items.length,
          paid_count: paid.length,
          unpaid_count: items.length - paid.length,
          expected_amount: items.reduce((a, b) => a + b.amount, 0),
          collected_amount: paid.reduce((a, b) => a + b.amount, 0),
          items,
        };
      });
    const myDues = me ? serializeMemberProfile(db, me).my_dues : [];
    const myUnpaid = myDues.filter((d) => d.status === 'unpaid' && d.collection_status === 'open');
    return {
      collections: serializeCols(),
      my_dues: myDues,
      my_unpaid: myUnpaid,
      my_unpaid_total: myUnpaid.reduce((a, b) => a + b.amount, 0),
    };
  }

  if (method === 'POST' && path === '/finance/submissions') {
    const u = requireAuth();
    const status = body.type === 'fund_income' ? 'pending' : 'self_reported';
    const tx = {
      id: ++db.seq,
      type: body.type,
      amount: Number(body.amount),
      description: body.description,
      transaction_date: body.transaction_date || formatDate(new Date()),
      member_id: u.id,
      created_by_member_id: u.id,
      status,
      note: body.note || '',
      receipt_data_url: body.receipt_base64 || null,
      reviewed_by_member_id: null,
      review_note: '',
      created_at: nowIso(),
      history: [{ action: 'created', actor_name: u.full_name, old_status: '', new_status: status, note: body.description, created_at: nowIso() }],
    };
    db.transactions.unshift(tx);
    saveDemoDb(db);
    return { id: tx.id, status, message: status === 'pending' ? 'Đã gửi yêu cầu xác nhận nộp quỹ (Demo).' : 'Đã lưu khoản chi cá nhân tự khai (Demo).' };
  }

  // Admin endpoints
  if (path.startsWith('/admin/')) {
    const adm = requireAdmin();

    if (method === 'GET' && path === '/admin/overview') {
      const inc = db.transactions.filter((t) => t.type === 'fund_income' && t.status === 'confirmed').reduce((a, b) => a + b.amount, 0);
      const exp = db.transactions.filter((t) => t.type === 'fund_expense' && t.status === 'confirmed').reduce((a, b) => a + b.amount, 0);
      return {
        kpis: {
          upcoming_events: db.events.filter((e) => e.status === 'open').length,
          active_members: db.members.filter((m) => m.is_active).length,
          active_schedules: db.schedules.filter((s) => s.is_active).length,
          pending_transactions: db.transactions.filter((t) => t.status === 'pending').length,
          self_reported_expenses: db.transactions.filter((t) => t.status === 'self_reported').length,
          unpromoted_guests: db.guestLogs.filter((g) => !g.promoted_member_id).length,
          official_balance: inc - exp,
        },
        recent_audit_logs: db.auditLogs.slice(0, 15),
      };
    }

    if (method === 'GET' && path === '/admin/venues') return { venues: db.venues };
    if (method === 'POST' && path === '/admin/venues') {
      db.venues.push({ id: ++db.seq, ...body, is_active: true });
      addAudit('admin.venue_created', 'venue', db.seq);
      saveDemoDb(db);
      return { message: 'Đã thêm địa điểm (Demo).' };
    }
    const vMatch = path.match(/^\/admin\/venues\/(\d+)$/);
    if (vMatch && method === 'PUT') {
      const v = db.venues.find((x) => x.id === Number(vMatch[1]));
      if (v) Object.assign(v, body);
      saveDemoDb(db);
      return { message: 'Đã cập nhật địa điểm (Demo).' };
    }
    if (vMatch && method === 'DELETE') {
      const v = db.venues.find((x) => x.id === Number(vMatch[1]));
      if (v) v.is_active = false;
      saveDemoDb(db);
      return { message: 'Đã ẩn địa điểm (Demo).' };
    }

    if (method === 'GET' && path === '/admin/schedules') {
      return { schedules: db.schedules.map((s) => ({ ...s, venue_name: db.venues.find((v) => v.id === s.venue_id)?.name || '' })) };
    }
    if (method === 'POST' && path === '/admin/schedules') {
      db.schedules.push({ id: ++db.seq, ...body });
      const created = generateDemoEvents(db);
      saveDemoDb(db);
      return { message: `Đã tạo lịch cố định và sinh ${created} sự kiện (Demo).` };
    }
    if (method === 'POST' && path === '/admin/schedules/generate') {
      const created = generateDemoEvents(db);
      saveDemoDb(db);
      return { created_count: created, message: `Đã tạo mới ${created} sự kiện định kỳ (không trùng).` };
    }
    const scMatch = path.match(/^\/admin\/schedules\/(\d+)$/);
    if (scMatch && method === 'PUT') {
      const s = db.schedules.find((x) => x.id === Number(scMatch[1]));
      if (s) Object.assign(s, body);
      generateDemoEvents(db);
      saveDemoDb(db);
      return { message: 'Đã cập nhật lịch cố định (Demo).' };
    }
    if (scMatch && method === 'DELETE') {
      db.schedules = db.schedules.filter((x) => x.id !== Number(scMatch[1]));
      saveDemoDb(db);
      return { message: 'Đã xóa lịch cố định.' };
    }

    if (method === 'POST' && path === '/admin/events') {
      db.events.push({ id: ++db.seq, recurring_schedule_id: null, status: 'open', is_custom_override: true, ...body });
      saveDemoDb(db);
      return { message: 'Đã tạo sự kiện mới (Demo).' };
    }
    const aeMatch = path.match(/^\/admin\/events\/(\d+)$/);
    if (aeMatch && method === 'PUT') {
      const ev = db.events.find((e) => e.id === Number(aeMatch[1]));
      if (ev) Object.assign(ev, body, { is_custom_override: true });
      saveDemoDb(db);
      return { message: 'Đã cập nhật sự kiện (Demo).' };
    }
    if (aeMatch && method === 'DELETE') {
      const ev = db.events.find((e) => e.id === Number(aeMatch[1]));
      if (ev) ev.status = 'cancelled';
      saveDemoDb(db);
      return { message: 'Đã hủy sự kiện.' };
    }
    const remReg = path.match(/^\/admin\/events\/(\d+)\/remove-registration$/);
    if (remReg && method === 'POST') {
      const r = db.registrations.find((x) => x.id === Number(body.registration_id));
      if (r) r.status = 'cancelled';
      saveDemoDb(db);
      return { message: 'Đã xóa người tham gia.' };
    }

    if (method === 'GET' && path === '/admin/members') return { members: db.members.map((m) => serializeMemberProfile(db, m)) };
    if (method === 'POST' && path === '/admin/members') {
      const id = ++db.seq;
      const pinHash = body.pin ? await hashDemoPin(body.pin, `m${id}`) : null;
      db.members.push({ id, ...body, pin_hash: pinHash, pin_enabled: Boolean(pinHash), is_active: true, created_at: nowIso() });
      saveDemoDb(db);
      return { message: 'Đã thêm thành viên (Demo).' };
    }
    const amMatch = path.match(/^\/admin\/members\/(\d+)$/);
    if (amMatch && method === 'PUT') {
      const m = db.members.find((x) => x.id === Number(amMatch[1]));
      if (m) {
        Object.assign(m, body);
        if (body.pin) {
          m.pin_hash = await hashDemoPin(body.pin, `m${m.id}`);
          m.pin_enabled = true;
        }
      }
      saveDemoDb(db);
      return { message: 'Đã cập nhật thành viên (Demo).' };
    }
    if (amMatch && method === 'DELETE') {
      const id = Number(amMatch[1]);
      if (id === me.id) fail(400, 'Không thể tự xóa chính tài khoản Admin đang đăng nhập.');
      const idx = db.members.findIndex((x) => x.id === id);
      if (idx === -1) fail(404, 'Không tìm thấy thành viên cần xóa.');
      const [removed] = db.members.splice(idx, 1);
      saveDemoDb(db);
      return { message: `Đã xóa thành viên "${removed.full_name}" (Demo).` };
    }
    const rpMatch = path.match(/^\/admin\/members\/(\d+)\/reset-pin$/);
    if (rpMatch && method === 'POST') {
      const m = db.members.find((x) => x.id === Number(rpMatch[1]));
      if (m) {
        if (body.clear_pin) {
          m.pin_hash = null;
          m.pin_enabled = false;
        } else {
          m.pin_hash = await hashDemoPin(body.new_pin, `m${m.id}`);
          m.pin_enabled = true;
        }
      }
      saveDemoDb(db);
      return { message: 'Đã cập nhật PIN cho thành viên.' };
    }

    if (method === 'GET' && path === '/admin/labels') return { labels: db.labels.map((l) => ({ ...l, member_count: db.members.filter((m) => (m.label_ids || []).includes(l.id)).length })) };
    if (method === 'POST' && path === '/admin/labels') {
      db.labels.push({ id: ++db.seq, name: body.name, color: body.color || '#10b981', description: body.description || '', is_system: false });
      saveDemoDb(db);
      return { message: 'Đã thêm nhãn mới (Demo).' };
    }
    const labDel = path.match(/^\/admin\/labels\/(\d+)$/);
    if (labDel && method === 'DELETE') {
      db.labels = db.labels.filter((l) => l.id !== Number(labDel[1]) || l.is_system);
      saveDemoDb(db);
      return { message: 'Đã xóa nhãn.' };
    }

    if (method === 'GET' && path === '/admin/guest-logs') {
      return {
        logs: db.guestLogs.map((g) => {
          const ev = db.events.find((e) => e.id === g.event_id);
          const pm = db.members.find((m) => m.id === g.promoted_member_id);
          return {
            ...g,
            event_title: ev?.title || '',
            event_date: ev?.event_date || '',
            promoted_member_name: pm?.full_name || null,
            visit_count: db.guestLogs.filter((x) => x.guest_name_normalized === g.guest_name_normalized).length,
          };
        }),
      };
    }
    const pgMatch = path.match(/^\/admin\/guest-logs\/(\d+)\/promote$/);
    if (pgMatch && method === 'POST') {
      const log = db.guestLogs.find((x) => x.id === Number(pgMatch[1]));
      if (!log) fail(404, 'Không tìm thấy log khách mời.');
      const mid = ++db.seq;
      db.members.push({ id: mid, full_name: body.full_name || log.guest_name, nickname: '', email: '', phone: '', department: 'Bộ phận Giải pháp Bảo hiểm', avatar_id: 'duck-paddle', role: 'member', pin_hash: null, pin_enabled: false, is_active: true, label_ids: body.label_ids || [2], created_at: nowIso() });
      db.guestLogs.filter((x) => x.guest_name_normalized === log.guest_name_normalized).forEach((x) => (x.promoted_member_id = mid));
      saveDemoDb(db);
      return { member_id: mid, message: `Đã thêm "${log.guest_name}" thành thành viên!` };
    }

    if (method === 'POST' && path === '/admin/transactions') {
      const tx = {
        id: ++db.seq,
        type: body.type,
        amount: Number(body.amount),
        description: body.description,
        transaction_date: body.transaction_date || formatDate(new Date()),
        member_id: body.member_id ? Number(body.member_id) : null,
        created_by_member_id: adm.id,
        status: 'confirmed',
        note: body.note || '',
        reviewed_by_member_id: adm.id,
        review_note: 'Admin tạo trực tiếp',
        receipt_data_url: null,
        created_at: nowIso(),
        history: [{ action: 'created', actor_name: adm.full_name, old_status: '', new_status: 'confirmed', note: 'Admin ghi nhận', created_at: nowIso() }],
      };
      db.transactions.unshift(tx);
      saveDemoDb(db);
      return { id: tx.id, message: 'Đã ghi nhận giao dịch quỹ (Demo).' };
    }
    const rvMatch = path.match(/^\/admin\/transactions\/(\d+)\/review$/);
    if (rvMatch && method === 'POST') {
      const tx = db.transactions.find((t) => t.id === Number(rvMatch[1]));
      if (!tx) fail(404, 'Không tìm thấy giao dịch.');
      const oldStatus = tx.status;
      tx.status = body.action === 'confirm' ? 'confirmed' : 'rejected';
      if (body.action === 'confirm' && tx.type === 'personal_expense' && body.convert_to_fund_expense) {
        tx.type = 'fund_expense';
      }
      tx.reviewed_by_member_id = adm.id;
      tx.review_note = body.review_note || '';
      tx.history.push({ action: body.action === 'confirm' ? 'confirmed' : 'rejected', actor_name: adm.full_name, old_status: oldStatus, new_status: tx.status, note: tx.review_note, created_at: nowIso() });
      saveDemoDb(db);
      return { message: body.action === 'confirm' ? 'Đã xác nhận giao dịch!' : 'Đã từ chối giao dịch.' };
    }

    if (method === 'GET' && path === '/admin/collections') {
      const r = await handleDemoRequest('GET', '/finance/collections', null, token);
      return { collections: r.collections };
    }
    if (method === 'POST' && path === '/admin/collections') {
      db.collections = db.collections || [];
      const colId = ++db.seq;
      const amt = Number(body.amount_per_member || 100000);
      const rawList = Array.isArray(body.items)
        ? body.items
        : (body.member_ids || []).map((mid) => ({ member_id: mid, amount: amt }));
      const items = rawList.map((entry) => ({
        id: ++db.seq,
        member_id: Number(entry.member_id),
        amount: Number(entry.amount || amt),
        status: 'unpaid',
        paid_at: null,
        confirmed_by_member_id: null,
        transaction_id: null,
      }));
      db.collections.unshift({
        id: colId,
        title: body.title,
        amount_per_member: amt,
        due_date: body.due_date || '',
        note: body.note || '',
        status: 'open',
        created_by_member_id: adm.id,
        created_at: nowIso(),
        items,
      });
      saveDemoDb(db);
      return { id: colId, message: `Đã tạo khoản thu "${body.title}" cho ${items.length} thành viên (Demo)!` };
    }
    const colItemEdit = path.match(/^\/admin\/collections\/(\d+)\/items\/(\d+)$/);
    if (colItemEdit && method === 'PUT') {
      const col = (db.collections || []).find((c) => c.id === Number(colItemEdit[1]));
      const it = col?.items.find((i) => i.id === Number(colItemEdit[2]));
      if (!col || !it) fail(404, 'Không tìm thấy khoản cần sửa.');
      if (it.status === 'paid') fail(409, 'Thành viên đã nộp. Hãy Hoàn tác trước khi sửa tiền.');
      it.amount = Number(body.amount);
      if ('note' in body) it.note = body.note;
      saveDemoDb(db);
      return { id: it.id, amount: it.amount, message: 'Đã cập nhật số tiền (Demo).' };
    }
    const colConfirm = path.match(/^\/admin\/collections\/(\d+)\/items\/(\d+)\/confirm$/);
    if (colConfirm && method === 'POST') {
      const col = (db.collections || []).find((c) => c.id === Number(colConfirm[1]));
      const it = col?.items.find((i) => i.id === Number(colConfirm[2]));
      if (!col || !it) fail(404, 'Không tìm thấy mục cần xác nhận.');
      const txId = ++db.seq;
      db.transactions.unshift({
        id: txId,
        type: 'fund_income',
        amount: it.amount,
        description: col.title,
        transaction_date: formatDate(new Date()),
        member_id: it.member_id,
        created_by_member_id: adm.id,
        status: 'confirmed',
        note: 'Thu theo khoản phải thu',
        reviewed_by_member_id: adm.id,
        review_note: 'Admin xác nhận đã nộp',
        receipt_data_url: null,
        created_at: nowIso(),
        history: [{ action: 'confirmed', actor_name: adm.full_name, old_status: 'unpaid', new_status: 'confirmed', note: col.title, created_at: nowIso() }],
      });
      it.status = 'paid';
      it.paid_at = nowIso();
      it.confirmed_by_member_id = adm.id;
      it.transaction_id = txId;
      saveDemoDb(db);
      return { transaction_id: txId, message: 'Đã xác nhận nộp quỹ và cộng vào tổng kết thu chi (Demo)!' };
    }
    const colUnconfirm = path.match(/^\/admin\/collections\/(\d+)\/items\/(\d+)\/unconfirm$/);
    if (colUnconfirm && method === 'POST') {
      const col = (db.collections || []).find((c) => c.id === Number(colUnconfirm[1]));
      const it = col?.items.find((i) => i.id === Number(colUnconfirm[2]));
      if (!col || !it) fail(404, 'Không tìm thấy mục cần hoàn tác.');
      if (it.transaction_id) db.transactions = db.transactions.filter((t) => t.id !== it.transaction_id);
      it.status = 'unpaid';
      it.paid_at = null;
      it.confirmed_by_member_id = null;
      it.transaction_id = null;
      saveDemoDb(db);
      return { message: 'Đã hoàn tác trạng thái chưa nộp (Demo).' };
    }
    const colEdit = path.match(/^\/admin\/collections\/(\d+)$/);
    if (colEdit && method === 'PUT') {
      const col = (db.collections || []).find((c) => c.id === Number(colEdit[1]));
      if (col) {
        if (body.title) col.title = body.title;
        if (body.amount_per_member) col.amount_per_member = Number(body.amount_per_member);
        if ('due_date' in body) col.due_date = body.due_date;
        if ('note' in body) col.note = body.note;
        if (body.status) col.status = body.status;
        const incoming = Array.isArray(body.items)
          ? body.items
          : Array.isArray(body.member_ids)
          ? body.member_ids.map((mid) => ({ member_id: mid, amount: col.amount_per_member }))
          : null;
        if (incoming) {
          const desiredMap = new Map(incoming.map((x) => [Number(x.member_id), Number(x.amount)]));
          for (const [mid, amt] of desiredMap.entries()) {
            const existing = col.items.find((i) => i.member_id === mid);
            if (!existing) {
              col.items.push({ id: ++db.seq, member_id: mid, amount: amt, status: 'unpaid', paid_at: null, confirmed_by_member_id: null, transaction_id: null });
            } else if (existing.status === 'unpaid') {
              existing.amount = amt;
            }
          }
          col.items = col.items.filter((i) => i.status === 'paid' || desiredMap.has(i.member_id));
        }
      }
      saveDemoDb(db);
      return { message: 'Đã cập nhật khoản thu (Demo).' };
    }
    if (colEdit && method === 'DELETE') {
      const col = (db.collections || []).find((c) => c.id === Number(colEdit[1]));
      if (col) {
        if (col.items.some((i) => i.status === 'paid')) col.status = 'closed';
        else db.collections = db.collections.filter((c) => c.id !== col.id);
      }
      saveDemoDb(db);
      return { message: 'Đã xử lý khoản thu (Demo).' };
    }

    if (method === 'GET' && path === '/admin/invites') {
      return {
        invites: db.invites.map((i) => {
          const ev = db.events.find((e) => e.id === i.event_id);
          const isExp = new Date(i.expires_at) < new Date();
          return { ...i, event_title: ev?.title || null, event_date: ev?.event_date || null, is_expired: isExp, is_revoked: Boolean(i.revoked_at), is_active: !isExp && !i.revoked_at };
        }),
      };
    }
    if (method === 'POST' && path === '/admin/invites/quick-share') {
      const evId = body.event_id ? Number(body.event_id) : null;
      const existing = db.invites.find((i) => i.event_id === evId && !i.revoked_at && new Date(i.expires_at) > new Date());
      if (existing) return { id: existing.id, token: existing.token, reused: true, message: 'Đã lấy link gửi group chat!' };
      const tok = `demo-${Math.random().toString(36).slice(2, 10)}`;
      const exp = new Date(Date.now() + 7 * 86400000).toISOString();
      db.invites.unshift({ id: ++db.seq, token: tok, event_id: evId, title: 'Lịch đánh Pickleball tuần này', created_by_member_id: adm.id, expires_at: exp, revoked_at: null, uses_count: 0, created_at: nowIso() });
      saveDemoDb(db);
      return { token: tok, expires_at: exp, reused: false, message: 'Đã tạo link gửi group chat!' };
    }
    if (method === 'POST' && path === '/admin/invites') {
      const tok = `demo-${Math.random().toString(36).slice(2, 10)}`;
      const exp = new Date(Date.now() + Number(body.expires_in_hours || 168) * 3600000).toISOString();
      db.invites.unshift({ id: ++db.seq, token: tok, event_id: body.event_id ? Number(body.event_id) : null, title: body.title || 'Lời mời Pickleball', created_by_member_id: adm.id, expires_at: exp, revoked_at: null, uses_count: 0, created_at: nowIso() });
      saveDemoDb(db);
      return { token: tok, expires_at: exp, message: 'Đã tạo link mời (Demo).' };
    }
    const revInv = path.match(/^\/admin\/invites\/(\d+)\/revoke$/);
    if (revInv && method === 'POST') {
      const inv = db.invites.find((i) => i.id === Number(revInv[1]));
      if (inv) inv.revoked_at = nowIso();
      saveDemoDb(db);
      return { message: 'Đã thu hồi liên kết mời.' };
    }

    if (method === 'GET' && path === '/admin/settings') return { settings: { ...db.settings, qr_url: db.settings.qr_data_url } };
    if (method === 'PUT' && path === '/admin/settings') {
      Object.assign(db.settings, body);
      saveDemoDb(db);
      return { message: 'Đã lưu cài đặt (Demo).' };
    }
    if (method === 'GET' && path === '/admin/profile-edit-requests') {
      return {
        requests: (db.editRequests || []).map((r) => {
          const m = db.members.find((x) => x.id === r.member_id) || {};
          return { ...r, current_full_name: m.full_name || '', current_avatar_id: m.avatar_id || 'duck-paddle' };
        }),
      };
    }
    const perRev = path.match(/^\/admin\/profile-edit-requests\/(\d+)\/review$/);
    if (perRev && method === 'POST') {
      const r = (db.editRequests || []).find((x) => x.id === Number(perRev[1]));
      if (!r) fail(404, 'Không tìm thấy yêu cầu.');
      r.status = body.action === 'approve' ? 'approved' : 'rejected';
      r.review_note = body.review_note || '';
      if (body.action === 'approve') {
        const m = db.members.find((x) => x.id === r.member_id);
        if (m) {
          m.full_name = r.proposed_full_name;
          m.nickname = r.proposed_nickname;
          m.gender = r.proposed_gender;
          m.birth_year = r.proposed_birth_year;
          m.department = r.proposed_department;
          m.phone = r.proposed_phone;
          m.email = r.proposed_email;
          m.avatar_id = r.proposed_avatar_id;
          if (body.grant_self_edit) m.can_self_edit = true;
        }
      }
      saveDemoDb(db);
      return { message: body.action === 'approve' ? 'Đã duyệt cập nhật thông tin (Demo)!' : 'Đã từ chối yêu cầu (Demo).' };
    }

    if (method === 'POST' && path === '/admin/settings/cover') {
      db.settings.cover_data_url = body.image_base64;
      saveDemoDb(db);
      return { cover_url: db.settings.cover_data_url, message: 'Đã cập nhật ảnh bìa CLB (Demo)!' };
    }
    if (method === 'POST' && path === '/admin/settings/qr') {
      db.settings.qr_data_url = body.image_base64;
      saveDemoDb(db);
      return { qr_url: db.settings.qr_data_url, message: 'Đã cập nhật ảnh QR mới (Demo).' };
    }
    if (method === 'GET' && path === '/admin/audit-logs') return { logs: db.auditLogs };
  }

  fail(404, `Demo API chưa hỗ trợ endpoint: ${method} ${path}`);
}
