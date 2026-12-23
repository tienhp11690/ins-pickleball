// Serverless Supabase Data Adapter — connects the SPA directly to Supabase Auth, Postgres (with RLS), and Storage.
// Exposes the exact same API contract as the Dart backend so every UI view works identically on static hosts
// (Vercel, Cloudflare Pages, GitHub Pages) with $0 backend server cost.

import { AVATARS } from './avatars.js';
import { getSupabaseClient } from './supabase_auth.js';
import { SUPABASE_PUBLIC_CONFIG } from './supabase_config.js';

const STORAGE_BUCKET = 'club-media';
const signedUrlCache = new Map(); // path -> { url, expiresAt }

function apiErr(status, message, data = null) {
  const err = new Error(message || `Yêu cầu thất bại (${status})`);
  err.status = status;
  err.data = data || { error: err.message };
  return err;
}

function todayIso() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function randomToken(bytesLen = 12) {
  const bytes = new Uint8Array(bytesLen);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function throwIfSbError(error, fallbackMsg = 'Thao tác cơ sở dữ liệu thất bại.') {
  if (!error) return;
  const msg = error.message || fallbackMsg;
  const code = String(error.code || '');
  if (code === '42501' || msg.toLowerCase().includes('row-level security') || msg.toLowerCase().includes('permission')) {
    throw apiErr(403, msg);
  }
  if (code === '28000' || msg.toLowerCase().includes('jwt') || msg.toLowerCase().includes('not authenticated')) {
    throw apiErr(401, 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.');
  }
  if (code === '23505') {
    throw apiErr(409, msg);
  }
  if (code === 'P0002') {
    throw apiErr(404, msg);
  }
  if (code === 'P0001') {
    throw apiErr(410, msg);
  }
  throw apiErr(400, msg);
}

function requireClient() {
  const sb = getSupabaseClient();
  if (!sb) {
    throw apiErr(503, 'Supabase client chưa được khởi tạo.');
  }
  return sb;
}

async function getSignedStorageUrl(sb, storagePath) {
  const clean = String(storagePath || '').trim();
  if (!clean) return null;
  const cached = signedUrlCache.get(clean);
  if (cached && cached.expiresAt > Date.now() + 60_000) {
    return cached.url;
  }
  const { data, error } = await sb.storage.from(STORAGE_BUCKET).createSignedUrl(clean, 3600);
  if (error || !data?.signedUrl) return null;
  signedUrlCache.set(clean, { url: data.signedUrl, expiresAt: Date.now() + 3500_000 });
  return data.signedUrl;
}

function decodeBase64DataUrl(dataUrl) {
  const raw = String(dataUrl || '').trim();
  const match = raw.match(/^data:([^;]+);base64,(.+)$/);
  const mime = match ? match[1].toLowerCase() : 'image/png';
  const b64 = match ? match[2] : raw;
  const extMap = {
    'image/png': 'png',
    'image/jpeg': 'jpg',
    'image/jpg': 'jpg',
    'image/webp': 'webp',
    'image/svg+xml': 'svg',
  };
  const ext = extMap[mime];
  if (!ext) {
    throw apiErr(400, 'Chỉ hỗ trợ ảnh định dạng PNG, JPG, WEBP hoặc SVG.');
  }
  const binStr = atob(b64);
  const bytes = new Uint8Array(binStr.length);
  for (let i = 0; i < binStr.length; i++) bytes[i] = binStr.charCodeAt(i);
  if (bytes.length > 5 * 1024 * 1024) {
    throw apiErr(400, 'Kích thước ảnh tối đa là 5MB.');
  }
  return { bytes, mime, ext };
}

async function uploadImageToStorage(sb, base64Data, targetPath) {
  const { bytes, mime } = decodeBase64DataUrl(base64Data);
  const { error } = await sb.storage.from(STORAGE_BUCKET).upload(targetPath, bytes, {
    contentType: mime,
    upsert: true,
  });
  throwIfSbError(error, 'Không thể tải ảnh lên Supabase Storage.');
  signedUrlCache.delete(targetPath);
  return targetPath;
}

async function getCurrentSessionUser(sb) {
  const { data } = await sb.auth.getSession();
  return data?.session?.user || null;
}

async function resolveCurrentMember(sb, { required = false } = {}) {
  const user = await getCurrentSessionUser(sb);
  if (!user) {
    if (required) throw apiErr(401, 'Vui lòng đăng nhập bằng Email Magic Link để truy cập.');
    return null;
  }

  const { data: existing, error } = await sb
    .from('members')
    .select('*')
    .eq('auth_user_id', user.id)
    .eq('is_active', true)
    .maybeSingle();

  if (!error && existing) return existing;

  // Link or auto-provision via hardened RPC
  const { data: ensured, error: rpcErr } = await sb.rpc('ensure_current_member');
  if (rpcErr) {
    if (required) throwIfSbError(rpcErr, 'Không thể xác thực tài khoản thành viên.');
    return null;
  }
  return ensured || null;
}

async function requireAdminMember(sb) {
  const me = await resolveCurrentMember(sb, { required: true });
  if (me.role !== 'admin') {
    throw apiErr(403, 'Chỉ Admin mới có quyền thực hiện thao tác này.');
  }
  return me;
}

async function getSettingsMap(sb) {
  const { data, error } = await sb.from('app_settings').select('key, value');
  throwIfSbError(error);
  const map = {};
  for (const row of data || []) map[row.key] = row.value;
  return map;
}

async function setSetting(sb, key, value) {
  const { error } = await sb.from('app_settings').upsert(
    { key, value: String(value ?? ''), updated_at: new Date().toISOString() },
    { onConflict: 'key' }
  );
  throwIfSbError(error);
}

async function writeAudit(sb, actor, action, targetType = '', targetId = '', details = {}) {
  try {
    await sb.from('audit_logs').insert({
      actor_member_id: actor?.id || null,
      actor_name: actor?.full_name || 'Hệ thống',
      action,
      target_type: targetType,
      target_id: String(targetId || ''),
      details_json: details,
    });
  } catch {
    // Non-fatal audit insert failure
  }
}

async function fetchLabelsWithCounts(sb) {
  const [{ data: labels, error: lErr }, { data: assigns, error: aErr }] = await Promise.all([
    sb.from('member_labels').select('*').order('is_system', { ascending: false }).order('name', { ascending: true }),
    sb.from('member_label_assignments').select('member_id, label_id'),
  ]);
  throwIfSbError(lErr);
  throwIfSbError(aErr);

  const countByLabel = new Map();
  const labelsByMember = new Map();
  const labelMap = new Map((labels || []).map((l) => [l.id, l]));

  for (const a of assigns || []) {
    countByLabel.set(a.label_id, (countByLabel.get(a.label_id) || 0) + 1);
    const lab = labelMap.get(a.label_id);
    if (lab) {
      if (!labelsByMember.has(a.member_id)) labelsByMember.set(a.member_id, []);
      labelsByMember.get(a.member_id).push({
        id: lab.id,
        name: lab.name,
        color: lab.color,
        description: lab.description,
        is_system: lab.is_system,
      });
    }
  }

  const enrichedLabels = (labels || []).map((l) => ({
    ...l,
    member_count: countByLabel.get(l.id) || 0,
  }));

  return { labels: enrichedLabels, labelsByMember };
}

async function listMemberProfiles(sb, { includeInactive = false, labelId = null } = {}) {
  let q = sb.from('members').select('*').order('full_name', { ascending: true });
  if (!includeInactive) q = q.eq('is_active', true);
  const [{ data: rows, error }, { labelsByMember }] = await Promise.all([q, fetchLabelsWithCounts(sb)]);
  throwIfSbError(error);

  let profiles = (rows || []).map((m) => ({
    id: m.id,
    full_name: m.full_name,
    nickname: m.nickname || '',
    email: m.email || '',
    phone: m.phone || '',
    department: m.department || 'Bộ phận Giải pháp Bảo hiểm',
    avatar_id: m.avatar_id || 'duck-paddle',
    gender: m.gender || 'male',
    birth_year: m.birth_year ?? null,
    can_self_edit: Boolean(m.can_self_edit),
    role: m.role,
    pin_enabled: Boolean(m.pin_enabled),
    requires_pin: Boolean(m.pin_enabled) || m.role === 'admin',
    is_active: Boolean(m.is_active),
    labels: labelsByMember.get(m.id) || [],
    created_at: m.created_at,
  }));

  profiles.sort((a, b) => {
    if (a.role === 'admin' && b.role !== 'admin') return -1;
    if (a.role !== 'admin' && b.role === 'admin') return 1;
    return a.full_name.localeCompare(b.full_name, 'vi');
  });

  if (labelId != null) {
    profiles = profiles.filter((p) => p.labels.some((l) => String(l.id) === String(labelId)));
  }
  return profiles;
}

async function listFundCollectionsFormatted(sb) {
  const [{ data: cols, error: cErr }, { data: items, error: iErr }, { data: members, error: mErr }] = await Promise.all([
    sb.from('fund_collections').select('*').order('id', { ascending: false }),
    sb.from('fund_collection_items').select('*'),
    sb.from('members').select('id, full_name, nickname, avatar_id, gender, department'),
  ]);
  throwIfSbError(cErr);
  throwIfSbError(iErr);
  throwIfSbError(mErr);

  const memberById = new Map((members || []).map((m) => [m.id, m]));
  const itemsByCol = new Map();

  for (const it of items || []) {
    const m = memberById.get(it.member_id) || {};
    const cb = it.confirmed_by_member_id ? memberById.get(it.confirmed_by_member_id) : null;
    if (!itemsByCol.has(it.collection_id)) itemsByCol.set(it.collection_id, []);
    itemsByCol.get(it.collection_id).push({
      id: it.id,
      collection_id: it.collection_id,
      member_id: it.member_id,
      full_name: m.full_name || 'Thành viên',
      nickname: (m.nickname || '').trim() || m.full_name || 'Thành viên',
      avatar_id: m.avatar_id || 'duck-paddle',
      gender: m.gender || 'male',
      department: m.department || '',
      amount: Number(it.amount),
      status: it.status,
      paid_at: it.paid_at,
      confirmed_by_member_id: it.confirmed_by_member_id,
      confirmed_by_name: cb?.full_name || null,
      transaction_id: it.transaction_id,
      note: it.note || '',
    });
  }

  const formatted = (cols || []).map((c) => {
    const colItems = (itemsByCol.get(c.id) || []).sort((a, b) => {
      if (a.status === 'unpaid' && b.status !== 'unpaid') return -1;
      if (a.status !== 'unpaid' && b.status === 'unpaid') return 1;
      return a.full_name.localeCompare(b.full_name, 'vi');
    });
    const paidItems = colItems.filter((i) => i.status === 'paid');
    const expectedAmount = colItems.reduce((s, i) => s + i.amount, 0);
    const collectedAmount = paidItems.reduce((s, i) => s + i.amount, 0);
    const distinctAmounts = new Set(colItems.map((i) => i.amount));
    const creator = c.created_by_member_id ? memberById.get(c.created_by_member_id) : null;

    return {
      id: c.id,
      title: c.title,
      amount_per_member: Number(c.amount_per_member),
      has_custom_amounts: distinctAmounts.size > 1,
      due_date: c.due_date || '',
      note: c.note || '',
      status: c.status,
      created_by_name: creator?.full_name || 'Admin',
      created_at: c.created_at,
      total_count: colItems.length,
      paid_count: paidItems.length,
      unpaid_count: colItems.length - paidItems.length,
      expected_amount: expectedAmount,
      collected_amount: collectedAmount,
      items: colItems,
    };
  });

  formatted.sort((a, b) => {
    if (a.status === 'open' && b.status !== 'open') return -1;
    if (a.status !== 'open' && b.status === 'open') return 1;
    return b.id - a.id;
  });
  return formatted;
}

async function getMemberProfileDetail(sb, memberId) {
  const [
    { data: m, error: mErr },
    { labelsByMember },
    { data: regs },
    { data: events },
    { data: venues },
    { data: txs },
    collections,
    settings,
    { data: editReqs },
  ] = await Promise.all([
    sb.from('members').select('*').eq('id', memberId).maybeSingle(),
    fetchLabelsWithCounts(sb),
    sb.from('event_registrations').select('*').eq('member_id', memberId).order('created_at', { ascending: false }),
    sb.from('events').select('id, title, event_date, start_time, end_time, status, venue_id'),
    sb.from('venues').select('id, name'),
    sb.from('transactions').select('*').eq('member_id', memberId).order('transaction_date', { ascending: false }).order('id', { ascending: false }).limit(20),
    listFundCollectionsFormatted(sb),
    getSettingsMap(sb),
    sb.from('profile_edit_requests').select('*').eq('member_id', memberId).order('id', { ascending: false }).limit(10),
  ]);
  throwIfSbError(mErr);
  if (!m) return null;

  const eventById = new Map((events || []).map((e) => [e.id, e]));
  const venueById = new Map((venues || []).map((v) => [v.id, v]));
  const today = todayIso();

  let registeredSessions = 0;
  let attendedSessions = 0;
  const recentEvents = [];
  for (const r of regs || []) {
    const ev = eventById.get(r.event_id);
    if (!ev) continue;
    if (r.status === 'registered' && ev.status !== 'cancelled') {
      registeredSessions++;
      if (ev.event_date < today || ev.status === 'closed') attendedSessions++;
    }
    if (recentEvents.length < 20) {
      recentEvents.push({
        id: ev.id,
        title: ev.title,
        event_date: ev.event_date,
        start_time: ev.start_time,
        end_time: ev.end_time,
        event_status: ev.status,
        venue_name: venueById.get(ev.venue_id)?.name || '',
        registration_status: r.status,
        registered_at: r.created_at,
      });
    }
  }

  const myDues = [];
  for (const col of collections) {
    for (const it of col.items) {
      if (it.member_id === memberId) {
        myDues.push({
          ...it,
          collection_title: col.title,
          due_date: col.due_date,
          collection_note: col.note,
          collection_status: col.status,
        });
      }
    }
  }
  const unpaidDues = myDues.filter((d) => d.status === 'unpaid' && d.collection_status === 'open');
  const unpaidTotal = unpaidDues.reduce((s, d) => s + d.amount, 0);

  const txList = txs || [];
  const totalPaidConfirmed = txList
    .filter((t) => t.type === 'fund_income' && t.status === 'confirmed')
    .reduce((s, t) => s + Number(t.amount), 0);
  const totalPaidPending = txList
    .filter((t) => t.type === 'fund_income' && t.status === 'pending')
    .reduce((s, t) => s + Number(t.amount), 0);
  const totalPersonalExpense = txList
    .filter((t) => t.type === 'personal_expense' && ['self_reported', 'pending', 'confirmed'].includes(t.status))
    .reduce((s, t) => s + Number(t.amount), 0);

  const canSelfEdit = m.role === 'admin' || Boolean(m.can_self_edit) || settings.allow_member_self_edit === 'true';

  return {
    id: m.id,
    full_name: m.full_name,
    nickname: m.nickname || '',
    email: m.email || '',
    phone: m.phone || '',
    department: m.department || 'Bộ phận Giải pháp Bảo hiểm',
    avatar_id: m.avatar_id || 'duck-paddle',
    gender: m.gender || 'male',
    birth_year: m.birth_year ?? null,
    can_self_edit: canSelfEdit,
    member_self_edit_flag: Boolean(m.can_self_edit),
    role: m.role,
    pin_enabled: Boolean(m.pin_enabled),
    requires_pin: Boolean(m.pin_enabled) || m.role === 'admin',
    is_active: Boolean(m.is_active),
    labels: labelsByMember.get(m.id) || [],
    stats: {
      registered_sessions: registeredSessions,
      attended_sessions: attendedSessions,
      total_paid_confirmed: totalPaidConfirmed,
      total_paid_pending: totalPaidPending,
      total_personal_expense: totalPersonalExpense,
      unpaid_dues_count: unpaidDues.length,
      unpaid_dues_total: unpaidTotal,
    },
    my_dues: myDues,
    my_edit_requests: editReqs || [],
    recent_events: recentEvents,
    recent_transactions: txList.map((t) => ({
      ...t,
      amount: Number(t.amount),
      has_receipt: Boolean(t.receipt_path),
    })),
  };
}

function hydrateEventObject(ev, venue, regs, memberById, labelsByMember, currentMemberId) {
  const activeRegs = (regs || []).filter((r) => r.status === 'registered');
  const participants = [];
  const guests = [];
  let myRegId = null;
  let maleCount = 0;
  let femaleCount = 0;
  let otherCount = 0;

  for (const r of activeRegs) {
    if (r.is_guest) {
      const g = r.guest_gender || 'male';
      if (g === 'female') femaleCount++;
      else if (g === 'male') maleCount++;
      else otherCount++;
      guests.push({
        registration_id: r.id,
        member_id: null,
        is_guest: true,
        name: r.guest_name,
        full_name: r.guest_name,
        nickname: r.guest_name,
        department: 'Khách mời / Định danh mới',
        birth_year: null,
        gender: g,
        avatar_id: r.guest_avatar_id || 'pickle-smile',
        role: 'guest',
        labels: [],
        note: r.note || '',
        created_at: r.created_at,
      });
    } else {
      const m = memberById.get(r.member_id);
      if (!m) continue;
      const g = m.gender || 'male';
      if (g === 'female') femaleCount++;
      else if (g === 'male') maleCount++;
      else otherCount++;
      if (m.id === currentMemberId) myRegId = r.id;
      participants.push({
        registration_id: r.id,
        member_id: m.id,
        is_guest: false,
        name: m.full_name,
        full_name: m.full_name,
        nickname: (m.nickname || '').trim() || m.full_name,
        department: m.department || 'Bộ phận Giải pháp Bảo hiểm',
        birth_year: m.birth_year ?? null,
        gender: g,
        avatar_id: m.avatar_id || 'duck-paddle',
        role: m.role,
        labels: labelsByMember.get(m.id) || [],
        note: r.note || '',
        created_at: r.created_at,
      });
    }
  }

  const total = participants.length + guests.length;
  const v = venue || { id: ev.venue_id, name: 'Chưa rõ sân', address: '', directions: '', map_url: '', note: '' };
  return {
    ...ev,
    venue: v,
    venue_name: v.name,
    venue_address: v.address || '',
    venue_map_url: v.map_url || '',
    registered_count: total,
    member_count: participants.length,
    guest_count: guests.length,
    male_count: maleCount,
    female_count: femaleCount,
    other_count: otherCount,
    remaining_slots: Math.max(0, Number(ev.max_players) - total),
    is_full: total >= Number(ev.max_players),
    is_registered: myRegId !== null,
    my_registration_id: myRegId,
    preview_participants: [...participants, ...guests].slice(0, 6).map((p) => ({
      id: p.registration_id,
      name: p.name,
      avatar_id: p.avatar_id,
      is_guest: p.is_guest,
    })),
    participants,
    guests,
  };
}

function hydrateRpcInviteEvent(rawEv) {
  const participants = rawEv.participants || [];
  const guests = rawEv.guests || [];
  const all = [...participants, ...guests];
  let male = 0;
  let female = 0;
  let other = 0;
  for (const p of all) {
    if (p.gender === 'female') female++;
    else if (p.gender === 'male') male++;
    else other++;
  }
  const total = all.length;
  const max = Number(rawEv.max_players || 12);
  return {
    ...rawEv,
    registered_count: total,
    member_count: participants.length,
    guest_count: guests.length,
    male_count: male,
    female_count: female,
    other_count: other,
    remaining_slots: Math.max(0, max - total),
    is_full: total >= max,
    is_registered: rawEv.my_registration_id != null,
  };
}

async function listEventsFormatted(sb, scope, currentMemberId) {
  try {
    await sb.rpc('generate_upcoming_events');
  } catch {
    // Non-fatal schedule generation failure
  }
  const today = todayIso();
  let evQ = sb.from('events').select('*');
  if (scope === 'past') {
    evQ = evQ.or(`event_date.lt.${today},status.eq.closed`).order('event_date', { ascending: false }).order('start_time', { ascending: false });
  } else if (scope === 'all') {
    evQ = evQ.order('event_date', { ascending: false }).order('start_time', { ascending: false });
  } else {
    evQ = evQ.gte('event_date', today).neq('status', 'closed').order('event_date', { ascending: true }).order('start_time', { ascending: true });
  }

  const [{ data: events, error: eErr }, { data: venues }, { data: regs }, { data: members }, { labelsByMember }] =
    await Promise.all([
      evQ,
      sb.from('venues').select('*'),
      sb.from('event_registrations').select('*').eq('status', 'registered').order('created_at', { ascending: true }),
      sb.from('members').select('*'),
      fetchLabelsWithCounts(sb),
    ]);
  throwIfSbError(eErr);

  const venueById = new Map((venues || []).map((v) => [v.id, v]));
  const memberById = new Map((members || []).map((m) => [m.id, m]));
  const regsByEvent = new Map();
  for (const r of regs || []) {
    if (!regsByEvent.has(r.event_id)) regsByEvent.set(r.event_id, []);
    regsByEvent.get(r.event_id).push(r);
  }

  return (events || []).map((ev) =>
    hydrateEventObject(ev, venueById.get(ev.venue_id), regsByEvent.get(ev.id), memberById, labelsByMember, currentMemberId)
  );
}

async function getEventDetailFormatted(sb, eventId, currentMemberId) {
  const [{ data: ev, error: eErr }, { data: regs }, { data: members }, { labelsByMember }] = await Promise.all([
    sb.from('events').select('*').eq('id', eventId).maybeSingle(),
    sb.from('event_registrations').select('*').eq('event_id', eventId).eq('status', 'registered').order('created_at', { ascending: true }),
    sb.from('members').select('*'),
    fetchLabelsWithCounts(sb),
  ]);
  throwIfSbError(eErr);
  if (!ev) throw apiErr(404, 'Không tìm thấy sự kiện.');
  const { data: venue } = await sb.from('venues').select('*').eq('id', ev.venue_id).maybeSingle();
  const memberById = new Map((members || []).map((m) => [m.id, m]));
  return hydrateEventObject(ev, venue, regs, memberById, labelsByMember, currentMemberId);
}

async function getFinanceSummaryFormatted(sb, { fromDate, toDate, memberId, includeDetails = false } = {}) {
  const { data: allTxs, error } = await sb
    .from('transactions')
    .select('type, amount, status, transaction_date, member_id');
  throwIfSbError(error);

  let inc = 0;
  let exp = 0;
  let pendingInc = 0;
  let pendingCount = 0;
  let personalExp = 0;
  let personalCount = 0;
  let selfReportedExp = 0;

  let filteredInc = 0;
  let filteredExp = 0;
  let filteredPersonalUnconfirmed = 0;

  const perMember = new Map();
  const filterMemberId = memberId ? Number(memberId) : null;

  for (const t of allTxs || []) {
    const a = Number(t.amount);
    if (t.type === 'fund_income' && t.status === 'confirmed') inc += a;
    if (t.type === 'fund_expense' && t.status === 'confirmed') exp += a;
    if (t.status === 'pending') {
      pendingCount++;
      if (t.type === 'fund_income') pendingInc += a;
    }
    if (t.type === 'personal_expense' && t.status === 'self_reported') {
      selfReportedExp += a;
    }
    if (t.type === 'personal_expense' && ['self_reported', 'pending', 'confirmed'].includes(t.status)) {
      personalExp += a;
      personalCount++;
    }

    const inDateRange =
      (!fromDate || t.transaction_date >= fromDate) &&
      (!toDate || t.transaction_date <= toDate);

    if (inDateRange && (!filterMemberId || t.member_id === filterMemberId)) {
      if (t.type === 'fund_income' && t.status === 'confirmed') filteredInc += a;
      if (t.type === 'fund_expense' && t.status === 'confirmed') filteredExp += a;
      if (t.type === 'personal_expense' && ['self_reported', 'pending'].includes(t.status)) {
        filteredPersonalUnconfirmed += a;
      }
    }

    if (includeDetails && inDateRange && t.member_id != null) {
      if (!perMember.has(t.member_id)) {
        perMember.set(t.member_id, {
          confirmed_income: 0,
          pending_income: 0,
          confirmed_expense: 0,
          personal_self_reported: 0,
        });
      }
      const agg = perMember.get(t.member_id);
      if (t.type === 'fund_income' && t.status === 'confirmed') agg.confirmed_income += a;
      if (t.type === 'fund_income' && t.status === 'pending') agg.pending_income += a;
      if (t.type === 'fund_expense' && t.status === 'confirmed') agg.confirmed_expense += a;
      if (t.type === 'personal_expense' && ['self_reported', 'pending'].includes(t.status)) {
        agg.personal_self_reported += a;
      }
    }
  }

  const base = {
    official_total_income: inc,
    official_total_expense: exp,
    official_balance: inc - exp,
    pending_count: pendingCount,
    pending_income: pendingInc,
    self_reported_expense: selfReportedExp,
    pending_income_total: pendingInc,
    pending_income_count: pendingCount,
    personal_expense_total: personalExp,
    personal_expense_count: personalCount,
    filtered: {
      total_income: filteredInc,
      total_expense: filteredExp,
      net: filteredInc - filteredExp,
      personal_expense_unconfirmed: filteredPersonalUnconfirmed,
    },
  };

  if (!includeDetails) return base;

  const [settings, { data: activeMembers, error: mErr }, { labelsByMember }] = await Promise.all([
    getSettingsMap(sb),
    sb.from('members').select('id, full_name, avatar_id').eq('is_active', true),
    fetchLabelsWithCounts(sb),
  ]);
  throwIfSbError(mErr);

  const qrUrl = await getSignedStorageUrl(sb, settings.qr_path);

  const memberTotals = (activeMembers || [])
    .map((m) => {
      const agg = perMember.get(m.id) || {
        confirmed_income: 0,
        pending_income: 0,
        confirmed_expense: 0,
        personal_self_reported: 0,
      };
      return {
        member_id: m.id,
        full_name: m.full_name,
        avatar_id: m.avatar_id || 'duck-paddle',
        labels: labelsByMember.get(m.id) || [],
        confirmed_income: agg.confirmed_income,
        pending_income: agg.pending_income,
        confirmed_expense: agg.confirmed_expense,
        personal_self_reported: agg.personal_self_reported,
      };
    })
    .sort((a, b) => {
      if (b.confirmed_income !== a.confirmed_income) return b.confirmed_income - a.confirmed_income;
      return a.full_name.localeCompare(b.full_name, 'vi');
    });

  return {
    ...base,
    bank: {
      bank_name: settings.bank_name || '',
      account_number: settings.bank_account_number || '',
      account_holder: settings.bank_account_holder || '',
      transfer_note_template: settings.transfer_note_template || '',
      qr_url: qrUrl,
    },
    member_totals: memberTotals,
  };
}

export async function handleSupabaseRequest(method, rawPath, body = null) {
  const sb = requireClient();
  const [path, qs] = rawPath.split('?');
  const params = new URLSearchParams(qs || '');

  const publicAuthConfig = {
    provider: 'supabase',
    configured: true,
    supabase_url: SUPABASE_PUBLIC_CONFIG.supabaseUrl,
    supabase_publishable_key: SUPABASE_PUBLIC_CONFIG.publishableKey,
    magic_link_enabled: true,
    allow_signup: SUPABASE_PUBLIC_CONFIG.allowSignup !== false,
  };

  // =========================================================================
  // Public Auth Config, Branding, Session & Bootstrap
  // =========================================================================

  if (method === 'GET' && path === '/auth/login-profiles') {
    const { data, error } = await sb.rpc('get_login_profiles');
    throwIfSbError(error, 'Không thể tải danh sách hồ sơ thành viên.');
    return { profiles: Array.isArray(data) ? data : [] };
  }

  if (method === 'GET' && path === '/auth/config') {
    const { data: brand } = await sb.rpc('get_public_branding');
    return {
      ...publicAuthConfig,
      group_name: brand?.group_name || 'CLB Pickleball Giải pháp Bảo hiểm',
      organization_name: brand?.organization_name || 'Bộ phận Giải pháp Bảo hiểm • Techcombank',
    };
  }

  if (method === 'POST' && path === '/auth/supabase/session') {
    const me = await resolveCurrentMember(sb, { required: true });
    const detail = await getMemberProfileDetail(sb, me.id);
    return {
      token: '',
      member: detail,
      provisioned: false,
      message: `Đăng nhập thành công. Xin chào ${me.full_name}!`,
    };
  }

  if (method === 'POST' && path === '/auth/logout') {
    signedUrlCache.clear();
    return { message: 'Đã đăng xuất khỏi hệ thống.' };
  }

  if (method === 'GET' && path === '/auth/me') {
    const me = await resolveCurrentMember(sb, { required: false });
    if (!me) return { member: null };
    return { member: await getMemberProfileDetail(sb, me.id) };
  }

  if (method === 'POST' && path === '/auth/select-profile') {
    throw apiErr(410, 'Đăng nhập bằng chọn hồ sơ/PIN đã được thay thế bằng Supabase Magic Link.');
  }

  if (method === 'GET' && path === '/bootstrap') {
    const me = await resolveCurrentMember(sb, { required: false });
    if (!me) {
      const { data: brand } = await sb.rpc('get_public_branding');
      return {
        mode: 'supabase',
        authenticated: false,
        auth: {
          ...publicAuthConfig,
          group_name: brand?.group_name || 'CLB Pickleball Giải pháp Bảo hiểm',
          organization_name: brand?.organization_name || 'Bộ phận Giải pháp Bảo hiểm • Techcombank',
        },
        settings: {
          group_name: brand?.group_name || 'CLB Pickleball Giải pháp Bảo hiểm',
          organization_name: brand?.organization_name || 'Bộ phận Giải pháp Bảo hiểm • Techcombank',
          welcome_message: brand?.welcome_message || '',
        },
        me: null,
        labels: [],
        venues: [],
        avatars: AVATARS.map((a) => a.id),
        quick_stats: {},
      };
    }

    try {
      await sb.rpc('generate_upcoming_events');
    } catch {
      // Non-fatal schedule generation failure
    }
    const [settings, { labels }, { data: venues }, detail, fin] = await Promise.all([
      getSettingsMap(sb),
      fetchLabelsWithCounts(sb),
      sb.from('venues').select('*').eq('is_active', true).order('name', { ascending: true }),
      getMemberProfileDetail(sb, me.id),
      getFinanceSummaryFormatted(sb),
    ]);

    const [qrUrl, coverUrl] = await Promise.all([
      getSignedStorageUrl(sb, settings.qr_path),
      getSignedStorageUrl(sb, settings.club_cover_path),
    ]);

    return {
      mode: 'supabase',
      authenticated: true,
      auth: {
        ...publicAuthConfig,
        group_name: settings.group_name || 'CLB Pickleball Giải pháp Bảo hiểm',
        organization_name: settings.organization_name || 'Bộ phận Giải pháp Bảo hiểm • Techcombank',
      },
      settings: {
        group_name: settings.group_name || 'CLB Pickleball Giải pháp Bảo hiểm',
        organization_name: settings.organization_name || 'Bộ phận Giải pháp Bảo hiểm • Techcombank',
        welcome_message: settings.welcome_message || '',
        bank_name: settings.bank_name || '',
        bank_account_number: settings.bank_account_number || '',
        bank_account_holder: settings.bank_account_holder || '',
        transfer_note_template: settings.transfer_note_template || '',
        qr_url: qrUrl,
        club_cover_url: coverUrl,
        allow_member_self_edit: settings.allow_member_self_edit === 'true',
        default_weeks_ahead: Number(settings.default_weeks_ahead || 4),
        schedule_effective_from: settings.schedule_effective_from || '',
        default_invite_expiry_hours: Number(settings.default_invite_expiry_hours || 168),
      },
      me: detail,
      labels,
      venues: venues || [],
      avatars: AVATARS.map((a) => a.id),
      quick_stats: {
        official_balance: fin.official_balance,
        pending_transactions: fin.pending_income_count,
      },
    };
  }

  // =========================================================================
  // Public Invite Links (No Login Required!)
  // =========================================================================

  const invGet = path.match(/^\/invites\/([^/]+)$/);
  if (invGet && method === 'GET') {
    const token = decodeURIComponent(invGet[1]);
    const { data, error } = await sb.rpc('get_public_invite', { p_token: token });
    throwIfSbError(error, 'Liên kết lời mời không tồn tại hoặc đã hết hạn.');
    return {
      ...data,
      events: (data.events || []).map(hydrateRpcInviteEvent),
    };
  }

  const invReg = path.match(/^\/invites\/([^/]+)\/register$/);
  if (invReg && method === 'POST') {
    const token = decodeURIComponent(invReg[1]);
    const { data, error } = await sb.rpc('register_via_invite', {
      p_token: token,
      p_event_id: body?.event_id ? Number(body.event_id) : null,
      p_is_guest: body?.is_guest !== false && !body?.member_id,
      p_member_id: body?.member_id ? Number(body.member_id) : null,
      p_guest_name: body?.guest_name || '',
      p_guest_gender: body?.guest_gender || 'male',
      p_guest_avatar_id: body?.guest_avatar_id || 'pickle-smile',
      p_note: body?.note || '',
    });
    throwIfSbError(error, 'Không thể đăng ký qua liên kết mời.');
    const refreshed = await sb.rpc('get_public_invite', { p_token: token });
    const events = (refreshed.data?.events || []).map(hydrateRpcInviteEvent);
    const updatedEvent = events.find((e) => e.id === Number(body?.event_id)) || events[0] || null;
    return {
      registration_id: data.registration_id,
      event: updatedEvent,
      message: data.message,
    };
  }

  // =========================================================================
  // Protected Member Routes
  // =========================================================================

  if (method === 'GET' && path === '/club') {
    const me = await resolveCurrentMember(sb, { required: true });
    const [settings, { data: schedules }, { data: venues }, members, { labels }, { data: myReqs }] = await Promise.all([
      getSettingsMap(sb),
      sb.from('recurring_schedules').select('*').eq('is_active', true).order('day_of_week', { ascending: true }).order('start_time', { ascending: true }),
      sb.from('venues').select('*').eq('is_active', true).order('name', { ascending: true }),
      listMemberProfiles(sb),
      fetchLabelsWithCounts(sb),
      sb.from('profile_edit_requests').select('*').eq('member_id', me.id).order('id', { ascending: false }).limit(10),
    ]);
    const venueById = new Map((venues || []).map((v) => [v.id, v]));
    const coverUrl = await getSignedStorageUrl(sb, settings.club_cover_path);
    let pendingEditCount = 0;
    if (me.role === 'admin') {
      const { count } = await sb
        .from('profile_edit_requests')
        .select('id', { count: 'exact', head: true })
        .eq('status', 'pending');
      pendingEditCount = count || 0;
    }

    return {
      club: {
        group_name: settings.group_name || 'CLB Pickleball Giải pháp Bảo hiểm',
        organization_name: settings.organization_name || 'Bộ phận Giải pháp Bảo hiểm • Techcombank',
        welcome_message: settings.welcome_message || 'Cùng chơi — Cùng rèn luyện — Cùng tiến bộ!',
        cover_url: coverUrl,
        allow_member_self_edit: settings.allow_member_self_edit === 'true',
      },
      schedules: (schedules || []).map((s) => {
        const v = venueById.get(s.venue_id) || {};
        return {
          ...s,
          venue_name: v.name || '',
          venue_address: v.address || '',
          venue_directions: v.directions || '',
          venue_map_url: v.map_url || '',
          venue_note: v.note || '',
        };
      }),
      venues: venues || [],
      members,
      labels,
      pending_edit_requests_count: pendingEditCount,
      my_edit_requests: myReqs || [],
    };
  }

  if (method === 'GET' && path === '/profiles') {
    await resolveCurrentMember(sb, { required: true });
    const labelId = params.get('label_id') ? Number(params.get('label_id')) : null;
    return { profiles: await listMemberProfiles(sb, { labelId }) };
  }

  if (method === 'PUT' && path === '/me/profile') {
    const me = await resolveCurrentMember(sb, { required: true });
    const { error } = await sb
      .from('members')
      .update({
        full_name: String(body.full_name || '').trim(),
        nickname: String(body.nickname || '').trim(),
        phone: String(body.phone || '').trim(),
        email: String(body.email || '').trim(),
        department: String(body.department || 'Bộ phận Giải pháp Bảo hiểm').trim(),
        avatar_id: body.avatar_id || me.avatar_id,
        gender: body.gender || 'male',
        birth_year: body.birth_year ? Number(body.birth_year) : null,
        updated_at: new Date().toISOString(),
      })
      .eq('id', me.id);
    throwIfSbError(error, 'Bạn không có quyền tự chỉnh sửa thông tin. Hãy gửi Yêu cầu chỉnh sửa cho Admin.');
    await writeAudit(sb, me, 'profile.updated', 'member', me.id);
    return {
      member: await getMemberProfileDetail(sb, me.id),
      message: 'Đã cập nhật hồ sơ cá nhân.',
    };
  }

  if (method === 'PUT' && path === '/me/pin') {
    const me = await resolveCurrentMember(sb, { required: true });
    const { data, error } = await sb.rpc('update_my_pin', {
      p_current_pin: String(body?.current_pin || '').trim(),
      p_new_pin: String(body?.new_pin || '').trim(),
    });
    throwIfSbError(error, 'Không thể cập nhật mã PIN.');
    return {
      member: await getMemberProfileDetail(sb, me.id),
      message: data?.message || 'Đã cập nhật mã PIN đăng nhập thành công!',
    };
  }

  if (method === 'POST' && path === '/me/profile-edit-requests') {
    const me = await resolveCurrentMember(sb, { required: true });
    const { data, error } = await sb
      .from('profile_edit_requests')
      .insert({
        member_id: me.id,
        proposed_full_name: String(body.full_name || '').trim(),
        proposed_nickname: String(body.nickname || '').trim(),
        proposed_gender: body.gender || 'male',
        proposed_birth_year: body.birth_year ? Number(body.birth_year) : null,
        proposed_department: String(body.department || '').trim(),
        proposed_phone: String(body.phone || '').trim(),
        proposed_email: String(body.email || '').trim(),
        proposed_avatar_id: body.avatar_id || me.avatar_id,
        reason: String(body.reason || '').trim(),
        status: 'pending',
      })
      .select('id')
      .single();
    throwIfSbError(error);
    await writeAudit(sb, me, 'profile.edit_requested', 'profile_edit_request', data.id);
    return { id: data.id, message: 'Đã gửi yêu cầu chỉnh sửa thông tin! Admin sẽ xem xét và duyệt sớm.' };
  }

  // ---- Events & Registrations ----

  if (method === 'GET' && path === '/events') {
    const me = await resolveCurrentMember(sb, { required: true });
    const scope = params.get('scope') || 'upcoming';
    return { events: await listEventsFormatted(sb, scope, me.id) };
  }

  const evGet = path.match(/^\/events\/(\d+)$/);
  if (evGet && method === 'GET') {
    const me = await resolveCurrentMember(sb, { required: true });
    return { event: await getEventDetailFormatted(sb, Number(evGet[1]), me.id) };
  }

  const evReg = path.match(/^\/events\/(\d+)\/register$/);
  if (evReg && method === 'POST') {
    const me = await resolveCurrentMember(sb, { required: true });
    const eventId = Number(evReg[1]);
    const ev = await getEventDetailFormatted(sb, eventId, me.id);
    if (ev.status !== 'open') throw apiErr(409, 'Sự kiện này hiện không mở đăng ký.');
    if (ev.is_full) throw apiErr(409, `Sự kiện đã đủ chỗ (${ev.registered_count}/${ev.max_players}).`);

    if (body?.is_guest) {
      const guestName = String(body.guest_name || '').trim();
      if (!guestName) throw apiErr(400, 'Vui lòng nhập tên khách mời.');
      const norm = guestName.toLowerCase().replace(/\s+/g, ' ');
      const { data: reg, error } = await sb
        .from('event_registrations')
        .insert({
          event_id: eventId,
          member_id: null,
          guest_name: guestName,
          guest_name_normalized: norm,
          guest_gender: body.guest_gender || 'male',
          guest_avatar_id: body.guest_avatar_id || 'pickle-smile',
          is_guest: true,
          note: String(body.note || '').trim(),
          registered_by_member_id: me.id,
          status: 'registered',
        })
        .select('id')
        .single();
      throwIfSbError(error, `Khách mời "${guestName}" đã có trong danh sách hoặc không thể đăng ký.`);

      await sb.from('guest_registration_logs').insert({
        event_id: eventId,
        registration_id: reg.id,
        guest_name: guestName,
        guest_name_normalized: norm,
        guest_gender: body.guest_gender || 'male',
        guest_avatar_id: body.guest_avatar_id || 'pickle-smile',
        note: String(body.note || '').trim(),
      });
      await writeAudit(sb, me, 'event.register_guest', 'event', eventId, { guest_name: guestName });
      return {
        registration_id: reg.id,
        event: await getEventDetailFormatted(sb, eventId, me.id),
        message: `Đã đăng ký "${guestName}" tham gia thành công!`,
      };
    }

    const targetMemberId = body?.member_id ? Number(body.member_id) : me.id;
    if (me.role !== 'admin' && targetMemberId !== me.id) {
      throw apiErr(403, 'Bạn chỉ có thể đăng ký cho chính mình hoặc khách mời đi kèm.');
    }
    const { data: reg, error } = await sb
      .from('event_registrations')
      .insert({
        event_id: eventId,
        member_id: targetMemberId,
        is_guest: false,
        note: String(body?.note || '').trim(),
        registered_by_member_id: me.id,
        status: 'registered',
      })
      .select('id')
      .single();
    throwIfSbError(error, 'Thành viên này đã đăng ký buổi chơi rồi.');
    await writeAudit(sb, me, 'event.register_member', 'event', eventId, { member_id: targetMemberId });
    return {
      registration_id: reg.id,
      event: await getEventDetailFormatted(sb, eventId, me.id),
      message: 'Đã đăng ký tham gia thành công!',
    };
  }

  const evCancel = path.match(/^\/events\/(\d+)\/cancel$/);
  if (evCancel && method === 'POST') {
    const me = await resolveCurrentMember(sb, { required: true });
    const eventId = Number(evCancel[1]);
    let q = sb
      .from('event_registrations')
      .update({ status: 'cancelled', updated_at: new Date().toISOString() })
      .eq('event_id', eventId)
      .eq('status', 'registered');
    if (body?.registration_id) {
      q = q.eq('id', Number(body.registration_id));
    } else {
      q = q.eq('member_id', me.id);
    }
    const { error } = await q;
    throwIfSbError(error, 'Không thể hủy đăng ký này.');
    await writeAudit(sb, me, 'event.cancel_registration', 'event', eventId);
    return {
      event: await getEventDetailFormatted(sb, eventId, me.id),
      message: 'Đã hủy đăng ký thành công.',
    };
  }

  // ---- Finance (Member) ----

  if (method === 'GET' && path === '/finance/summary') {
    await resolveCurrentMember(sb, { required: true });
    return getFinanceSummaryFormatted(sb, {
      fromDate: params.get('from'),
      toDate: params.get('to'),
      memberId: params.get('member_id'),
      includeDetails: true,
    });
  }

  if (method === 'GET' && path === '/finance/transactions') {
    const me = await resolveCurrentMember(sb, { required: true });
    let q = sb.from('transactions').select('*').order('transaction_date', { ascending: false }).order('id', { ascending: false });
    if (params.get('from')) q = q.gte('transaction_date', params.get('from'));
    if (params.get('to')) q = q.lte('transaction_date', params.get('to'));
    if (params.get('type') && params.get('type') !== 'all') q = q.eq('type', params.get('type'));
    if (params.get('status') && params.get('status') !== 'all') q = q.eq('status', params.get('status'));
    if (params.get('member_id')) q = q.eq('member_id', Number(params.get('member_id')));

    const [{ data: txs, error }, { data: members }, { data: hist }] = await Promise.all([
      q,
      sb.from('members').select('id, full_name, avatar_id'),
      sb.from('transaction_history').select('*').order('id', { ascending: true }),
    ]);
    throwIfSbError(error);

    const mById = new Map((members || []).map((m) => [m.id, m]));
    const histByTx = new Map();
    for (const h of hist || []) {
      if (!histByTx.has(h.transaction_id)) histByTx.set(h.transaction_id, []);
      histByTx.get(h.transaction_id).push(h);
    }

    const result = await Promise.all(
      (txs || []).map(async (t) => {
        const m = t.member_id ? mById.get(t.member_id) : null;
        const creator = t.created_by_member_id ? mById.get(t.created_by_member_id) : null;
        const rev = t.reviewed_by_member_id ? mById.get(t.reviewed_by_member_id) : null;
        const canSeeReceipt =
          Boolean(t.receipt_path) &&
          (me.role === 'admin' || t.member_id === me.id || t.created_by_member_id === me.id);
        const receiptUrl = canSeeReceipt ? await getSignedStorageUrl(sb, t.receipt_path) : null;
        return {
          ...t,
          amount: Number(t.amount),
          member_name: m?.full_name || 'Quỹ chung CLB',
          member_avatar: m?.avatar_id || 'duck-paddle',
          member_avatar_id: m?.avatar_id || null,
          created_by_name: creator?.full_name || 'Hệ thống',
          reviewed_by_name: rev?.full_name || null,
          has_receipt: Boolean(t.receipt_path),
          can_view_receipt: canSeeReceipt,
          receipt_url: receiptUrl,
          history: histByTx.get(t.id) || [],
        };
      })
    );
    return { transactions: result };
  }

  if (method === 'GET' && path === '/finance/collections') {
    const me = await resolveCurrentMember(sb, { required: true });
    const collections = await listFundCollectionsFormatted(sb);
    const myDues = [];
    for (const c of collections) {
      for (const it of c.items) {
        if (it.member_id === me.id) {
          myDues.push({
            ...it,
            collection_title: c.title,
            due_date: c.due_date,
            collection_note: c.note,
            collection_status: c.status,
          });
        }
      }
    }
    const myUnpaid = myDues.filter((d) => d.status === 'unpaid' && d.collection_status === 'open');
    return {
      collections,
      my_dues: myDues,
      my_unpaid: myUnpaid,
      my_unpaid_total: myUnpaid.reduce((s, d) => s + d.amount, 0),
    };
  }

  if (method === 'POST' && path === '/finance/submissions') {
    const me = await resolveCurrentMember(sb, { required: true });
    const type = body?.type;
    if (type !== 'fund_income' && type !== 'personal_expense') {
      throw apiErr(400, 'Loại giao dịch không hợp lệ.');
    }
    const status = type === 'fund_income' ? 'pending' : 'self_reported';

    let receiptPath = null;
    if (body?.receipt_base64) {
      const { ext } = decodeBase64DataUrl(body.receipt_base64);
      const storagePath = `receipts/${me.id}/${Date.now()}_${randomToken(6)}.${ext}`;
      receiptPath = await uploadImageToStorage(sb, body.receipt_base64, storagePath);
    }

    const { data: tx, error } = await sb
      .from('transactions')
      .insert({
        type,
        amount: Number(body.amount),
        description: String(body.description || '').trim(),
        transaction_date: body.transaction_date || todayIso(),
        member_id: me.id,
        created_by_member_id: me.id,
        status,
        note: String(body.note || '').trim(),
        receipt_path: receiptPath,
      })
      .select('id')
      .single();
    throwIfSbError(error);

    await sb.from('transaction_history').insert({
      transaction_id: tx.id,
      action: 'created',
      actor_member_id: me.id,
      actor_name: me.full_name,
      old_status: '',
      new_status: status,
      note: type === 'fund_income' ? 'Thành viên gửi yêu cầu xác nhận nộp quỹ' : 'Thành viên tự ghi nhận khoản chi cá nhân',
    });
    await writeAudit(sb, me, 'finance.member_submit', 'transaction', tx.id, { type, amount: Number(body.amount) });

    return {
      id: tx.id,
      status,
      message:
        type === 'fund_income'
          ? 'Đã gửi yêu cầu xác nhận nộp quỹ. Giao dịch sẽ cộng vào số dư sau khi Admin xác nhận.'
          : 'Đã ghi nhận khoản chi cá nhân (chưa làm thay đổi số dư quỹ chính thức).',
    };
  }

  // =========================================================================
  // Admin Endpoints (Strictly Admin-Gated via Postgres RLS + Role Check)
  // =========================================================================

  if (path.startsWith('/admin/')) {
    const admin = await requireAdminMember(sb);

    if (method === 'GET' && path === '/admin/overview') {
      try {
        await sb.rpc('generate_upcoming_events');
      } catch {
        // Non-fatal schedule generation failure
      }
      const today = todayIso();
      const [
        { count: upcomingCount },
        { count: memberCount },
        { count: venueCount },
        { count: scheduleCount },
        { count: pendingTxCount },
        { count: selfRepCount },
        { data: guestLogs },
        fin,
        { data: audits },
      ] = await Promise.all([
        sb.from('events').select('id', { count: 'exact', head: true }).gte('event_date', today).eq('status', 'open'),
        sb.from('members').select('id', { count: 'exact', head: true }).eq('is_active', true),
        sb.from('venues').select('id', { count: 'exact', head: true }).eq('is_active', true),
        sb.from('recurring_schedules').select('id', { count: 'exact', head: true }).eq('is_active', true),
        sb.from('transactions').select('id', { count: 'exact', head: true }).eq('status', 'pending'),
        sb.from('transactions').select('id', { count: 'exact', head: true }).eq('status', 'self_reported'),
        sb.from('guest_registration_logs').select('guest_name_normalized').is('promoted_member_id', null),
        getFinanceSummaryFormatted(sb),
        sb.from('audit_logs').select('*').order('id', { ascending: false }).limit(20),
      ]);

      return {
        kpis: {
          upcoming_events: upcomingCount || 0,
          active_members: memberCount || 0,
          active_venues: venueCount || 0,
          active_schedules: scheduleCount || 0,
          pending_transactions: pendingTxCount || 0,
          self_reported_expenses: selfRepCount || 0,
          unpromoted_guests: new Set((guestLogs || []).map((g) => g.guest_name_normalized)).size,
          official_balance: fin.official_balance,
        },
        recent_audit_logs: (audits || []).map((a) => ({
          ...a,
          details_json: typeof a.details_json === 'string' ? a.details_json : JSON.stringify(a.details_json || {}),
        })),
      };
    }

    // ---- Venues ----
    if (method === 'GET' && path === '/admin/venues') {
      const { data, error } = await sb.from('venues').select('*').order('is_active', { ascending: false }).order('name', { ascending: true });
      throwIfSbError(error);
      return { venues: data || [] };
    }
    if (method === 'POST' && path === '/admin/venues') {
      const { data, error } = await sb
        .from('venues')
        .insert({
          name: String(body.name || '').trim(),
          address: String(body.address || '').trim(),
          directions: String(body.directions || '').trim(),
          map_url: String(body.map_url || '').trim(),
          note: String(body.note || '').trim(),
          is_active: true,
        })
        .select('id')
        .single();
      throwIfSbError(error);
      await writeAudit(sb, admin, 'admin.venue_created', 'venue', data.id, { name: body.name });
      return { id: data.id, message: `Đã thêm địa điểm "${body.name}".` };
    }
    const vMatch = path.match(/^\/admin\/venues\/(\d+)$/);
    if (vMatch && method === 'PUT') {
      const id = Number(vMatch[1]);
      const { error } = await sb
        .from('venues')
        .update({
          name: String(body.name || '').trim(),
          address: String(body.address || '').trim(),
          directions: String(body.directions || '').trim(),
          map_url: String(body.map_url || '').trim(),
          note: String(body.note || '').trim(),
          is_active: body.is_active !== false,
          updated_at: new Date().toISOString(),
        })
        .eq('id', id);
      throwIfSbError(error);
      await writeAudit(sb, admin, 'admin.venue_updated', 'venue', id);
      return { message: `Đã cập nhật địa điểm "${body.name}".` };
    }
    if (vMatch && method === 'DELETE') {
      const id = Number(vMatch[1]);
      const { count } = await sb.from('events').select('id', { count: 'exact', head: true }).eq('venue_id', id);
      if ((count || 0) > 0) {
        const { error } = await sb.from('venues').update({ is_active: false, updated_at: new Date().toISOString() }).eq('id', id);
        throwIfSbError(error);
        return { message: 'Địa điểm đang gắn với sự kiện cũ nên đã chuyển sang trạng thái tạm ẩn.' };
      }
      const { error } = await sb.from('venues').delete().eq('id', id);
      throwIfSbError(error);
      return { message: 'Đã xóa địa điểm.' };
    }

    // ---- Recurring Schedules ----
    if (method === 'GET' && path === '/admin/schedules') {
      const [{ data: scheds, error }, { data: venues }] = await Promise.all([
        sb.from('recurring_schedules').select('*').order('is_active', { ascending: false }).order('day_of_week', { ascending: true }).order('start_time', { ascending: true }),
        sb.from('venues').select('id, name'),
      ]);
      throwIfSbError(error);
      const vMap = new Map((venues || []).map((v) => [v.id, v.name]));
      return { schedules: (scheds || []).map((s) => ({ ...s, venue_name: vMap.get(s.venue_id) || '' })) };
    }
    if (method === 'POST' && path === '/admin/schedules') {
      const { data, error } = await sb
        .from('recurring_schedules')
        .insert({
          title: String(body.title || '').trim(),
          day_of_week: Number(body.day_of_week),
          start_time: body.start_time,
          end_time: body.end_time,
          venue_id: Number(body.venue_id),
          max_players: Number(body.max_players || 12),
          note: String(body.note || '').trim(),
          effective_from: body.effective_from || todayIso(),
          weeks_ahead: Number(body.weeks_ahead || 4),
          is_active: body.is_active !== false,
        })
        .select('id')
        .single();
      throwIfSbError(error);
      const { data: createdCount } = await sb.rpc('generate_upcoming_events');
      await writeAudit(sb, admin, 'admin.schedule_created', 'recurring_schedule', data.id);
      return { id: data.id, generated_events: createdCount || 0, message: `Đã tạo lịch cố định và sinh ${createdCount || 0} sự kiện mới.` };
    }
    if (method === 'POST' && path === '/admin/schedules/generate') {
      const { data: createdCount, error } = await sb.rpc('generate_upcoming_events');
      throwIfSbError(error);
      return {
        created_count: createdCount || 0,
        message:
          (createdCount || 0) > 0
            ? `Đã tạo mới ${createdCount} sự kiện theo lịch cố định.`
            : 'Tất cả sự kiện theo lịch cố định đã được tạo đầy đủ.',
      };
    }
    const scMatch = path.match(/^\/admin\/schedules\/(\d+)$/);
    if (scMatch && method === 'PUT') {
      const id = Number(scMatch[1]);
      const { error } = await sb
        .from('recurring_schedules')
        .update({
          title: String(body.title || '').trim(),
          day_of_week: Number(body.day_of_week),
          start_time: body.start_time,
          end_time: body.end_time,
          venue_id: Number(body.venue_id),
          max_players: Number(body.max_players || 12),
          note: String(body.note || '').trim(),
          effective_from: body.effective_from || todayIso(),
          weeks_ahead: Number(body.weeks_ahead || 4),
          is_active: body.is_active !== false,
          updated_at: new Date().toISOString(),
        })
        .eq('id', id);
      throwIfSbError(error);
      const { data: generated } = await sb.rpc('generate_upcoming_events');
      return { generated_events: generated || 0, message: 'Đã cập nhật lịch cố định.' };
    }
    if (scMatch && method === 'DELETE') {
      const { error } = await sb.from('recurring_schedules').delete().eq('id', Number(scMatch[1]));
      throwIfSbError(error);
      return { message: 'Đã xóa lịch cố định.' };
    }

    // ---- Events ----
    if (method === 'POST' && path === '/admin/events') {
      const { data, error } = await sb
        .from('events')
        .insert({
          title: String(body.title || '').trim(),
          event_date: body.event_date,
          start_time: body.start_time,
          end_time: body.end_time,
          venue_id: Number(body.venue_id),
          max_players: Number(body.max_players || 12),
          status: 'open',
          admin_note: String(body.admin_note || '').trim(),
          is_custom_override: true,
        })
        .select('id')
        .single();
      throwIfSbError(error);
      await writeAudit(sb, admin, 'admin.event_created', 'event', data.id);
      return { id: data.id, message: `Đã tạo sự kiện "${body.title}".` };
    }
    const aeMatch = path.match(/^\/admin\/events\/(\d+)$/);
    if (aeMatch && method === 'PUT') {
      const id = Number(aeMatch[1]);
      const { error } = await sb
        .from('events')
        .update({
          title: String(body.title || '').trim(),
          event_date: body.event_date,
          start_time: body.start_time,
          end_time: body.end_time,
          venue_id: Number(body.venue_id),
          max_players: Number(body.max_players || 12),
          status: body.status || 'open',
          admin_note: String(body.admin_note || '').trim(),
          is_custom_override: true,
          updated_at: new Date().toISOString(),
        })
        .eq('id', id);
      throwIfSbError(error);
      return { message: 'Đã cập nhật sự kiện.' };
    }
    if (aeMatch && method === 'DELETE') {
      const { error } = await sb
        .from('events')
        .update({ status: 'cancelled', updated_at: new Date().toISOString() })
        .eq('id', Number(aeMatch[1]));
      throwIfSbError(error);
      return { message: 'Đã hủy sự kiện.' };
    }
    const remReg = path.match(/^\/admin\/events\/(\d+)\/remove-registration$/);
    if (remReg && method === 'POST') {
      const { error } = await sb
        .from('event_registrations')
        .update({ status: 'cancelled', updated_at: new Date().toISOString() })
        .eq('id', Number(body.registration_id))
        .eq('event_id', Number(remReg[1]));
      throwIfSbError(error);
      return { message: 'Đã xóa lượt đăng ký khỏi buổi chơi.' };
    }

    // ---- Members & Labels & Edit Requests ----
    if (method === 'GET' && path === '/admin/members') {
      return { members: await listMemberProfiles(sb, { includeInactive: true }) };
    }
    if (method === 'POST' && path === '/admin/members') {
      const role = body.role || 'member';
      const email = String(body.email || '').trim().toLowerCase();
      const pin = String(body.pin || '').trim();
      if (pin && !/^\d{4,6}$/.test(pin)) {
        throw apiErr(400, 'Mã PIN phải gồm 4 đến 6 chữ số.');
      }
      if (role === 'admin' && !pin) {
        throw apiErr(400, 'Tài khoản Admin cần có mã PIN (4–6 chữ số) để đăng nhập.');
      }
      const { data, error } = await sb
        .from('members')
        .insert({
          full_name: String(body.full_name || '').trim(),
          nickname: String(body.nickname || '').trim(),
          email,
          phone: String(body.phone || '').trim(),
          department: String(body.department || 'Bộ phận Giải pháp Bảo hiểm').trim(),
          avatar_id: body.avatar_id || 'duck-paddle',
          gender: body.gender || 'male',
          birth_year: body.birth_year ? Number(body.birth_year) : null,
          can_self_edit: Boolean(body.can_self_edit),
          role,
          is_active: true,
        })
        .select('id')
        .single();
      throwIfSbError(error);
      if (Array.isArray(body.label_ids) && body.label_ids.length > 0) {
        await sb.from('member_label_assignments').insert(
          body.label_ids.map((lid) => ({ member_id: data.id, label_id: Number(lid) }))
        );
      }
      if (pin) {
        const { error: pinErr } = await sb.rpc('admin_set_member_pin', {
          p_member_id: data.id,
          p_pin: pin,
        });
        throwIfSbError(pinErr, 'Đã tạo thành viên nhưng không thể thiết lập mã PIN.');
      }
      await writeAudit(sb, admin, 'admin.member_created', 'member', data.id, { full_name: body.full_name, pin_set: Boolean(pin) });
      return { id: data.id, message: `Đã thêm thành viên "${body.full_name}"${pin ? ' kèm mã PIN đăng nhập' : ''}.` };
    }
    const amMatch = path.match(/^\/admin\/members\/(\d+)$/);
    if (amMatch && method === 'PUT') {
      const id = Number(amMatch[1]);
      const role = body.role || 'member';
      const isActive = body.is_active !== false;
      const pin = String(body.pin || '').trim();
      if (pin && !/^\d{4,6}$/.test(pin)) {
        throw apiErr(400, 'Mã PIN phải gồm 4 đến 6 chữ số.');
      }
      if (id === admin.id && (role !== 'admin' || !isActive)) {
        throw apiErr(400, 'Không thể tự hạ quyền hoặc tự khóa chính tài khoản Admin đang sử dụng.');
      }
      const { error } = await sb
        .from('members')
        .update({
          full_name: String(body.full_name || '').trim(),
          nickname: String(body.nickname || '').trim(),
          email: String(body.email || '').trim().toLowerCase(),
          phone: String(body.phone || '').trim(),
          department: String(body.department || 'Bộ phận Giải pháp Bảo hiểm').trim(),
          avatar_id: body.avatar_id || 'duck-paddle',
          gender: body.gender || 'male',
          birth_year: body.birth_year ? Number(body.birth_year) : null,
          can_self_edit: Boolean(body.can_self_edit),
          role,
          is_active: isActive,
          updated_at: new Date().toISOString(),
        })
        .eq('id', id);
      throwIfSbError(error);
      if (Array.isArray(body.label_ids)) {
        await sb.from('member_label_assignments').delete().eq('member_id', id);
        if (body.label_ids.length > 0) {
          await sb.from('member_label_assignments').insert(
            body.label_ids.map((lid) => ({ member_id: id, label_id: Number(lid) }))
          );
        }
      }
      if (pin) {
        const { error: pinErr } = await sb.rpc('admin_set_member_pin', {
          p_member_id: id,
          p_pin: pin,
        });
        throwIfSbError(pinErr, 'Không thể cập nhật mã PIN cho thành viên.');
      }
      await writeAudit(sb, admin, 'admin.member_updated', 'member', id, { pin_updated: Boolean(pin) });
      return { message: `Đã cập nhật thành viên "${body.full_name}"${pin ? ' và mã PIN mới' : ''}.` };
    }
    if (amMatch && method === 'DELETE') {
      const id = Number(amMatch[1]);
      if (id === admin.id) {
        throw apiErr(400, 'Không thể tự xóa chính tài khoản Admin đang đăng nhập.');
      }
      const { data: target, error: findErr } = await sb
        .from('members')
        .select('id, full_name, email, role, is_active')
        .eq('id', id)
        .maybeSingle();
      throwIfSbError(findErr);
      if (!target) throw apiErr(404, 'Không tìm thấy thành viên cần xóa.');

      if (target.role === 'admin' && target.is_active) {
        const { count } = await sb
          .from('members')
          .select('id', { count: 'exact', head: true })
          .eq('role', 'admin')
          .eq('is_active', true);
        if ((count || 0) <= 1) {
          throw apiErr(400, 'Không thể xóa Admin cuối cùng của câu lạc bộ.');
        }
      }

      const { error: delErr } = await sb.from('members').delete().eq('id', id);
      throwIfSbError(delErr, 'Không thể xóa thành viên này.');
      await writeAudit(sb, admin, 'admin.member_deleted', 'member', id, {
        full_name: target.full_name,
        email: target.email || '',
      });
      return { message: `Đã xóa thành viên "${target.full_name}" khỏi câu lạc bộ.` };
    }
    const rpMatch = path.match(/^\/admin\/members\/(\d+)\/reset-pin$/);
    if (rpMatch && method === 'POST') {
      const id = Number(rpMatch[1]);
      if (body?.clear_pin) {
        const { data, error } = await sb.rpc('admin_clear_member_pin', { p_member_id: id });
        throwIfSbError(error, 'Không thể gỡ mã PIN.');
        return { message: data?.message || 'Đã gỡ mã PIN.' };
      }
      const newPin = String(body?.new_pin || '').trim();
      const { data, error } = await sb.rpc('admin_set_member_pin', { p_member_id: id, p_pin: newPin });
      throwIfSbError(error, 'Không thể đặt lại mã PIN.');
      return { message: data?.message || 'Đã đặt lại mã PIN thành công.' };
    }

    if (method === 'GET' && path === '/admin/profile-edit-requests') {
      const [{ data: reqs, error }, { data: members }] = await Promise.all([
        sb.from('profile_edit_requests').select('*').order('id', { ascending: false }).limit(50),
        sb.from('members').select('id, full_name, avatar_id'),
      ]);
      throwIfSbError(error);
      const mMap = new Map((members || []).map((m) => [m.id, m]));
      return {
        requests: (reqs || []).map((r) => ({
          ...r,
          current_full_name: mMap.get(r.member_id)?.full_name || '',
          current_avatar_id: mMap.get(r.member_id)?.avatar_id || 'duck-paddle',
          reviewed_by_name: r.reviewed_by_member_id ? mMap.get(r.reviewed_by_member_id)?.full_name : null,
        })),
      };
    }
    const revEdit = path.match(/^\/admin\/profile-edit-requests\/(\d+)\/review$/);
    if (revEdit && method === 'POST') {
      const reqId = Number(revEdit[1]);
      const { data: reqRow, error: fErr } = await sb.from('profile_edit_requests').select('*').eq('id', reqId).maybeSingle();
      throwIfSbError(fErr);
      if (!reqRow) throw apiErr(404, 'Không tìm thấy yêu cầu.');
      const approve = body.action === 'approve';
      if (approve) {
        await sb
          .from('members')
          .update({
            full_name: reqRow.proposed_full_name,
            nickname: reqRow.proposed_nickname,
            gender: reqRow.proposed_gender,
            birth_year: reqRow.proposed_birth_year,
            department: reqRow.proposed_department || 'Bộ phận Giải pháp Bảo hiểm',
            phone: reqRow.proposed_phone,
            email: reqRow.proposed_email,
            avatar_id: reqRow.proposed_avatar_id,
            ...(body.grant_self_edit ? { can_self_edit: true } : {}),
            updated_at: new Date().toISOString(),
          })
          .eq('id', reqRow.member_id);
      }
      const { error } = await sb
        .from('profile_edit_requests')
        .update({
          status: approve ? 'approved' : 'rejected',
          reviewed_by_member_id: admin.id,
          reviewed_at: new Date().toISOString(),
          review_note: String(body.review_note || '').trim(),
        })
        .eq('id', reqId);
      throwIfSbError(error);
      return { message: approve ? 'Đã duyệt và cập nhật thông tin thành viên!' : 'Đã từ chối yêu cầu chỉnh sửa.' };
    }

    if (method === 'GET' && path === '/admin/labels') {
      const { labels } = await fetchLabelsWithCounts(sb);
      return { labels };
    }
    if (method === 'POST' && path === '/admin/labels') {
      const { data, error } = await sb
        .from('member_labels')
        .insert({
          name: String(body.name || '').trim(),
          color: body.color || '#10b981',
          description: String(body.description || '').trim(),
          is_system: false,
        })
        .select('id')
        .single();
      throwIfSbError(error);
      return { id: data.id, message: `Đã thêm nhãn "${body.name}".` };
    }
    const labDel = path.match(/^\/admin\/labels\/(\d+)$/);
    if (labDel && method === 'DELETE') {
      const { error } = await sb.from('member_labels').delete().eq('id', Number(labDel[1])).eq('is_system', false);
      throwIfSbError(error);
      return { message: 'Đã xóa nhãn.' };
    }

    // ---- Guest Logs ----
    if (method === 'GET' && path === '/admin/guest-logs') {
      const [{ data: logs, error }, { data: events }, { data: members }] = await Promise.all([
        sb.from('guest_registration_logs').select('*').order('id', { ascending: false }).limit(100),
        sb.from('events').select('id, title, event_date'),
        sb.from('members').select('id, full_name'),
      ]);
      throwIfSbError(error);
      const eMap = new Map((events || []).map((e) => [e.id, e]));
      const mMap = new Map((members || []).map((m) => [m.id, m.full_name]));
      const counts = new Map();
      for (const g of logs || []) {
        counts.set(g.guest_name_normalized, (counts.get(g.guest_name_normalized) || 0) + 1);
      }
      return {
        logs: (logs || []).map((g) => ({
          ...g,
          event_title: eMap.get(g.event_id)?.title || '',
          event_date: eMap.get(g.event_id)?.event_date || '',
          promoted_member_name: g.promoted_member_id ? mMap.get(g.promoted_member_id) : null,
          visit_count: counts.get(g.guest_name_normalized) || 1,
        })),
      };
    }
    const pgMatch = path.match(/^\/admin\/guest-logs\/(\d+)\/promote$/);
    if (pgMatch && method === 'POST') {
      const { data: log } = await sb.from('guest_registration_logs').select('*').eq('id', Number(pgMatch[1])).maybeSingle();
      if (!log) throw apiErr(404, 'Không tìm thấy nhật ký khách mời.');
      const { data: newMem, error } = await sb
        .from('members')
        .insert({
          full_name: String(body.full_name || log.guest_name).trim(),
          nickname: String(body.full_name || log.guest_name).trim(),
          avatar_id: log.guest_avatar_id || 'duck-paddle',
          gender: log.guest_gender || 'male',
          role: 'member',
          is_active: true,
        })
        .select('id')
        .single();
      throwIfSbError(error);
      if (Array.isArray(body.label_ids) && body.label_ids.length > 0) {
        await sb.from('member_label_assignments').insert(
          body.label_ids.map((lid) => ({ member_id: newMem.id, label_id: Number(lid) }))
        );
      }
      await sb
        .from('guest_registration_logs')
        .update({ promoted_member_id: newMem.id, promoted_at: new Date().toISOString() })
        .eq('guest_name_normalized', log.guest_name_normalized);
      return { member_id: newMem.id, message: `Đã thêm "${log.guest_name}" thành thành viên!` };
    }

    // ---- Transactions ----
    if (method === 'POST' && path === '/admin/transactions') {
      const { data: tx, error } = await sb
        .from('transactions')
        .insert({
          type: body.type,
          amount: Number(body.amount),
          description: String(body.description || '').trim(),
          transaction_date: body.transaction_date || todayIso(),
          member_id: body.member_id ? Number(body.member_id) : null,
          created_by_member_id: admin.id,
          status: 'confirmed',
          note: String(body.note || '').trim(),
          reviewed_by_member_id: admin.id,
          reviewed_at: new Date().toISOString(),
          review_note: 'Admin tạo trực tiếp',
        })
        .select('id')
        .single();
      throwIfSbError(error);
      await sb.from('transaction_history').insert({
        transaction_id: tx.id,
        action: 'created',
        actor_member_id: admin.id,
        actor_name: admin.full_name,
        old_status: '',
        new_status: 'confirmed',
        note: 'Admin ghi nhận trực tiếp',
      });
      return { id: tx.id, message: 'Đã ghi nhận giao dịch vào tổng kết thu chi.' };
    }
    const rvTx = path.match(/^\/admin\/transactions\/(\d+)\/review$/);
    if (rvTx && method === 'POST') {
      const txId = Number(rvTx[1]);
      const { data: cur } = await sb.from('transactions').select('*').eq('id', txId).maybeSingle();
      if (!cur) throw apiErr(404, 'Không tìm thấy giao dịch.');
      const nextStatus = body.action === 'confirm' ? 'confirmed' : 'rejected';
      const nextType = body.action === 'confirm' && cur.type === 'personal_expense' && body.convert_to_fund_expense ? 'fund_expense' : cur.type;
      const { error } = await sb
        .from('transactions')
        .update({
          type: nextType,
          status: nextStatus,
          reviewed_by_member_id: admin.id,
          reviewed_at: new Date().toISOString(),
          review_note: String(body.review_note || '').trim(),
          updated_at: new Date().toISOString(),
        })
        .eq('id', txId);
      throwIfSbError(error);
      await sb.from('transaction_history').insert({
        transaction_id: txId,
        action: nextStatus,
        actor_member_id: admin.id,
        actor_name: admin.full_name,
        old_status: cur.status,
        new_status: nextStatus,
        note: String(body.review_note || '').trim(),
      });
      return { message: nextStatus === 'confirmed' ? 'Đã xác nhận giao dịch!' : 'Đã từ chối giao dịch.' };
    }

    // ---- Fund Collections (Per-member amounts + atomic confirm/unconfirm) ----
    if (method === 'GET' && path === '/admin/collections') {
      return { collections: await listFundCollectionsFormatted(sb) };
    }
    if (method === 'POST' && path === '/admin/collections') {
      const rawItems = Array.isArray(body.items)
        ? body.items
        : (body.member_ids || []).map((mid) => ({ member_id: mid, amount: Number(body.amount_per_member) }));
      if (rawItems.length === 0) throw apiErr(400, 'Vui lòng chọn ít nhất 1 thành viên.');

      const avgAmt = Math.max(
        1000,
        Math.round(rawItems.reduce((s, x) => s + Number(x.amount), 0) / rawItems.length)
      );
      const { data: col, error } = await sb
        .from('fund_collections')
        .insert({
          title: String(body.title || '').trim(),
          amount_per_member: Number(body.amount_per_member || avgAmt),
          due_date: body.due_date || '',
          note: String(body.note || '').trim(),
          status: 'open',
          created_by_member_id: admin.id,
        })
        .select('id')
        .single();
      throwIfSbError(error);

      const { error: iErr } = await sb.from('fund_collection_items').insert(
        rawItems.map((it) => ({
          collection_id: col.id,
          member_id: Number(it.member_id),
          amount: Math.round(Number(it.amount)),
          status: 'unpaid',
        }))
      );
      throwIfSbError(iErr);
      await writeAudit(sb, admin, 'admin.collection_created', 'fund_collection', col.id, { title: body.title });
      return { id: col.id, message: `Đã tạo khoản cần thu "${body.title}" cho ${rawItems.length} thành viên!` };
    }

    const colConfirm = path.match(/^\/admin\/collections\/(\d+)\/items\/(\d+)\/confirm$/);
    if (colConfirm && method === 'POST') {
      const { data, error } = await sb.rpc('confirm_collection_item', {
        p_collection_id: Number(colConfirm[1]),
        p_item_id: Number(colConfirm[2]),
        p_note: body?.note || '',
      });
      throwIfSbError(error);
      return data;
    }

    const colUnconfirm = path.match(/^\/admin\/collections\/(\d+)\/items\/(\d+)\/unconfirm$/);
    if (colUnconfirm && method === 'POST') {
      const { data, error } = await sb.rpc('unconfirm_collection_item', {
        p_collection_id: Number(colUnconfirm[1]),
        p_item_id: Number(colUnconfirm[2]),
      });
      throwIfSbError(error);
      return data;
    }

    const colItemEdit = path.match(/^\/admin\/collections\/(\d+)\/items\/(\d+)$/);
    if (colItemEdit && method === 'PUT') {
      const colId = Number(colItemEdit[1]);
      const itemId = Number(colItemEdit[2]);
      const { data: cur } = await sb.from('fund_collection_items').select('*').eq('id', itemId).eq('collection_id', colId).maybeSingle();
      if (!cur) throw apiErr(404, 'Không tìm thấy khoản phải thu.');
      if (cur.status === 'paid') throw apiErr(409, 'Thành viên đã được xác nhận nộp. Hãy bấm Hoàn tác trước khi sửa số tiền.');
      const { error } = await sb
        .from('fund_collection_items')
        .update({
          amount: Math.round(Number(body.amount)),
          ...('note' in body ? { note: String(body.note || '').trim() } : {}),
        })
        .eq('id', itemId);
      throwIfSbError(error);
      return { id: itemId, amount: Math.round(Number(body.amount)), message: 'Đã cập nhật số tiền phải nộp.' };
    }

    const colMatch = path.match(/^\/admin\/collections\/(\d+)$/);
    if (colMatch && method === 'PUT') {
      const colId = Number(colMatch[1]);
      const { error } = await sb
        .from('fund_collections')
        .update({
          ...(body.title ? { title: String(body.title).trim() } : {}),
          ...(body.amount_per_member ? { amount_per_member: Math.round(Number(body.amount_per_member)) } : {}),
          ...('due_date' in body ? { due_date: body.due_date || '' } : {}),
          ...('note' in body ? { note: String(body.note || '').trim() } : {}),
          ...(body.status ? { status: body.status } : {}),
          updated_at: new Date().toISOString(),
        })
        .eq('id', colId);
      throwIfSbError(error);

      const incoming = Array.isArray(body.items)
        ? body.items
        : Array.isArray(body.member_ids)
        ? body.member_ids.map((mid) => ({ member_id: mid, amount: Number(body.amount_per_member || 100000) }))
        : null;

      if (incoming) {
        const { data: existingItems } = await sb.from('fund_collection_items').select('*').eq('collection_id', colId);
        const byMid = new Map((existingItems || []).map((i) => [i.member_id, i]));
        const desiredMap = new Map(incoming.map((x) => [Number(x.member_id), Math.round(Number(x.amount))]));

        for (const [mid, amt] of desiredMap.entries()) {
          const cur = byMid.get(mid);
          if (!cur) {
            await sb.from('fund_collection_items').insert({ collection_id: colId, member_id: mid, amount: amt, status: 'unpaid' });
          } else if (cur.status === 'unpaid' && Number(cur.amount) !== amt) {
            await sb.from('fund_collection_items').update({ amount: amt }).eq('id', cur.id);
          }
        }
        for (const cur of existingItems || []) {
          if (cur.status === 'unpaid' && !desiredMap.has(cur.member_id)) {
            await sb.from('fund_collection_items').delete().eq('id', cur.id);
          }
        }
      }
      return { message: 'Đã cập nhật khoản thu.' };
    }
    if (colMatch && method === 'DELETE') {
      const colId = Number(colMatch[1]);
      const { count } = await sb
        .from('fund_collection_items')
        .select('id', { count: 'exact', head: true })
        .eq('collection_id', colId)
        .eq('status', 'paid');
      if ((count || 0) > 0) {
        await sb.from('fund_collections').update({ status: 'closed', updated_at: new Date().toISOString() }).eq('id', colId);
        return { message: 'Khoản thu đã có người nộp nên đã chuyển sang Đã đóng.' };
      }
      const { error } = await sb.from('fund_collections').delete().eq('id', colId);
      throwIfSbError(error);
      return { message: 'Đã xóa khoản cần thu.' };
    }

    // ---- Invites ----
    if (method === 'GET' && path === '/admin/invites') {
      const [{ data: invs, error }, { data: events }, { data: members }] = await Promise.all([
        sb.from('invite_links').select('*').order('created_at', { ascending: false }).limit(100),
        sb.from('events').select('id, title, event_date'),
        sb.from('members').select('id, full_name'),
      ]);
      throwIfSbError(error);
      const eMap = new Map((events || []).map((e) => [e.id, e]));
      const mMap = new Map((members || []).map((m) => [m.id, m.full_name]));
      return {
        invites: (invs || []).map((inv) => {
          const isRevoked = Boolean(inv.revoked_at);
          const isExpired = new Date(inv.expires_at) < new Date();
          return {
            ...inv,
            event_title: inv.event_id ? eMap.get(inv.event_id)?.title : null,
            event_date: inv.event_id ? eMap.get(inv.event_id)?.event_date : null,
            created_by_name: inv.created_by_member_id ? mMap.get(inv.created_by_member_id) : 'Admin',
            is_revoked: isRevoked,
            is_expired: isExpired,
            is_active: !isRevoked && !isExpired,
          };
        }),
      };
    }
    if (method === 'POST' && path === '/admin/invites/quick-share') {
      const eventId = body?.event_id ? Number(body.event_id) : null;
      let q = sb.from('invite_links').select('*').is('revoked_at', null).gt('expires_at', new Date().toISOString()).order('id', { ascending: false }).limit(1);
      q = eventId ? q.eq('event_id', eventId) : q.is('event_id', null);
      const { data: existing } = await q;
      if (existing && existing.length > 0) {
        return { id: existing[0].id, token: existing[0].token, reused: true, message: 'Đã lấy liên kết chia sẻ đang hoạt động.' };
      }
      const token = randomToken(12);
      const expiresAt = new Date(Date.now() + 7 * 24 * 3600 * 1000).toISOString();
      const { data, error } = await sb
        .from('invite_links')
        .insert({
          token,
          event_id: eventId,
          title: eventId ? 'Link chia sẻ buổi chơi tuần này' : 'Link chia sẻ lịch chơi tuần này',
          created_by_member_id: admin.id,
          expires_at: expiresAt,
        })
        .select('id, token')
        .single();
      throwIfSbError(error);
      return { id: data.id, token: data.token, reused: false, message: 'Đã tạo liên kết chia sẻ mới!' };
    }
    if (method === 'POST' && path === '/admin/invites') {
      const token = randomToken(12);
      const hours = Number(body.expires_in_hours || 168);
      const expiresAt = new Date(Date.now() + hours * 3600 * 1000).toISOString();
      const { data, error } = await sb
        .from('invite_links')
        .insert({
          token,
          event_id: body.event_id ? Number(body.event_id) : null,
          title: String(body.title || 'Mời tham gia Pickleball').trim(),
          created_by_member_id: admin.id,
          expires_at: expiresAt,
        })
        .select('id, token')
        .single();
      throwIfSbError(error);
      return { id: data.id, token: data.token, message: 'Đã tạo liên kết mời mới!' };
    }
    const invRev = path.match(/^\/admin\/invites\/(\d+)\/revoke$/);
    if (invRev && method === 'POST') {
      const { error } = await sb
        .from('invite_links')
        .update({ revoked_at: new Date().toISOString() })
        .eq('id', Number(invRev[1]));
      throwIfSbError(error);
      return { message: 'Đã thu hồi liên kết mời.' };
    }

    // ---- Settings, QR & Cover ----
    if (method === 'GET' && path === '/admin/settings') {
      const s = await getSettingsMap(sb);
      const [qrUrl, coverUrl] = await Promise.all([
        getSignedStorageUrl(sb, s.qr_path),
        getSignedStorageUrl(sb, s.club_cover_path),
      ]);
      return {
        settings: {
          ...s,
          qr_url: qrUrl,
          club_cover_url: coverUrl,
          allow_member_self_edit: s.allow_member_self_edit === 'true',
          default_weeks_ahead: Number(s.default_weeks_ahead || 4),
          default_invite_expiry_hours: Number(s.default_invite_expiry_hours || 168),
        },
      };
    }
    if (method === 'PUT' && path === '/admin/settings') {
      const allowedKeys = [
        'group_name',
        'organization_name',
        'welcome_message',
        'bank_name',
        'bank_account_number',
        'bank_account_holder',
        'transfer_note_template',
        'allow_member_self_edit',
        'default_weeks_ahead',
        'schedule_effective_from',
        'default_invite_expiry_hours',
        'admin_emails',
      ];
      for (const k of allowedKeys) {
        if (k in (body || {})) {
          await setSetting(sb, k, typeof body[k] === 'boolean' ? String(body[k]) : body[k]);
        }
      }
      await writeAudit(sb, admin, 'admin.settings_updated', 'settings', 'app');
      return { message: 'Đã lưu cài đặt câu lạc bộ.' };
    }
    if (method === 'POST' && path === '/admin/settings/qr') {
      const { ext } = decodeBase64DataUrl(body.image_base64);
      const pathKey = `qr/club-qr.${ext}`;
      await uploadImageToStorage(sb, body.image_base64, pathKey);
      await setSetting(sb, 'qr_path', pathKey);
      const url = await getSignedStorageUrl(sb, pathKey);
      return { qr_url: url, message: 'Đã cập nhật ảnh QR đóng quỹ lên Supabase Storage!' };
    }
    if (method === 'POST' && path === '/admin/settings/cover') {
      const { ext } = decodeBase64DataUrl(body.image_base64);
      const pathKey = `cover/club-cover.${ext}`;
      await uploadImageToStorage(sb, body.image_base64, pathKey);
      await setSetting(sb, 'club_cover_path', pathKey);
      const url = await getSignedStorageUrl(sb, pathKey);
      return { cover_url: url, message: 'Đã cập nhật ảnh bìa CLB lên Supabase Storage!' };
    }

    if (method === 'GET' && path === '/admin/audit-logs') {
      const { data, error } = await sb.from('audit_logs').select('*').order('id', { ascending: false }).limit(100);
      throwIfSbError(error);
      return {
        logs: (data || []).map((a) => ({
          ...a,
          details_json: typeof a.details_json === 'string' ? a.details_json : JSON.stringify(a.details_json || {}),
        })),
      };
    }
  }

  throw apiErr(404, `Không hỗ trợ endpoint ${method} ${path} ở chế độ Supabase.`);
}
