import 'dart:io';
import 'package:path/path.dart' as p;
import 'package:shelf/shelf.dart';
import 'package:shelf_router/shelf_router.dart';
import '../config.dart';
import '../db/database.dart';
import '../security/pin_hasher.dart';
import '../services/auth_service.dart';
import '../services/media_service.dart';
import '../services/schedule_service.dart';
import 'http_helpers.dart';
import 'queries.dart';

class ApiRouter {
  final AppDatabase appDb;
  final AppConfig config;
  final AuthService authService;
  final ScheduleService scheduleService;
  final MediaService mediaService;
  final AppQueries queries;

  ApiRouter({
    required this.appDb,
    required this.config,
    required this.authService,
    required this.scheduleService,
    required this.mediaService,
  }) : queries = AppQueries(appDb);

  Handler get handler {
    final r = Router();

    // Health, Public Auth Config & Bootstrap
    r.get('/health', _handleHealth);
    r.get('/auth/config', _handleAuthConfig);
    r.get('/bootstrap', _handleBootstrap);
    r.get('/club', _handleGetClubInfo);
    r.get('/profiles', _handleListProfiles);

    // Supabase Auth & Own Profile
    r.post('/auth/supabase/session', _handleSupabaseSession);
    r.post('/auth/select-profile', _handleSelectProfileDeprecated);
    r.post('/auth/logout', _handleLogout);
    r.get('/auth/me', _handleGetMe);
    r.put('/me/profile', _handleUpdateMyProfile);
    r.post('/me/profile-edit-requests', _handleCreateProfileEditRequest);
    r.put('/me/pin', _handleUpdateMyPinDeprecated);

    // Events & Registrations
    r.get('/events', _handleListEvents);
    r.get('/events/<id>', _handleGetEventDetail);
    r.post('/events/<id>/register', _handleRegisterEvent);
    r.post('/events/<id>/cancel', _handleCancelRegistration);

    // Public Invite Links (never grants admin)
    r.get('/invites/<token>', _handleGetInvite);
    r.post('/invites/<token>/register', _handleRegisterViaInvite);

    // Finance (Player + Public summary)
    r.get('/finance/summary', _handleFinanceSummary);
    r.get('/finance/transactions', _handleFinanceTransactions);
    r.get('/finance/collections', _handleFinanceCollections);
    r.post('/finance/submissions', _handleMemberFinanceSubmission);

    // Controlled Media Access (never exposed as raw public folder)
    r.get('/media/qr', _handleServeQr);
    r.get('/media/cover', _handleServeClubCover);
    r.get('/media/<id>', _handleServeMedia);

    // Admin Endpoints (strictly enforced backend RBAC)
    r.get('/admin/overview', _handleAdminOverview);
    r.get('/admin/venues', _handleAdminListVenues);
    r.post('/admin/venues', _handleAdminCreateVenue);
    r.put('/admin/venues/<id>', _handleAdminUpdateVenue);
    r.delete('/admin/venues/<id>', _handleAdminDeleteVenue);

    r.get('/admin/schedules', _handleAdminListSchedules);
    r.post('/admin/schedules', _handleAdminCreateSchedule);
    r.put('/admin/schedules/<id>', _handleAdminUpdateSchedule);
    r.delete('/admin/schedules/<id>', _handleAdminDeleteSchedule);
    r.post('/admin/schedules/generate', _handleAdminGenerateSchedules);

    r.post('/admin/events', _handleAdminCreateEvent);
    r.put('/admin/events/<id>', _handleAdminUpdateEvent);
    r.delete('/admin/events/<id>', _handleAdminDeleteEvent);
    r.post('/admin/events/<id>/remove-registration', _handleAdminRemoveRegistration);

    r.get('/admin/members', _handleAdminListMembers);
    r.post('/admin/members', _handleAdminCreateMember);
    r.put('/admin/members/<id>', _handleAdminUpdateMember);
    r.delete('/admin/members/<id>', _handleAdminDeleteMember);
    r.post('/admin/members/<id>/reset-pin', _handleAdminResetMemberPin);

    r.get('/admin/profile-edit-requests', _handleAdminListProfileEditRequests);
    r.post('/admin/profile-edit-requests/<id>/review', _handleAdminReviewProfileEditRequest);

    r.get('/admin/labels', _handleAdminListLabels);
    r.post('/admin/labels', _handleAdminCreateLabel);
    r.put('/admin/labels/<id>', _handleAdminUpdateLabel);
    r.delete('/admin/labels/<id>', _handleAdminDeleteLabel);

    r.get('/admin/guest-logs', _handleAdminGuestLogs);
    r.post('/admin/guest-logs/<id>/promote', _handleAdminPromoteGuest);

    r.post('/admin/transactions', _handleAdminCreateTransaction);
    r.post('/admin/transactions/<id>/review', _handleAdminReviewTransaction);

    // Admin Fund Collections (Khoản phải thu & xác nhận từng thành viên)
    r.get('/admin/collections', _handleAdminListCollections);
    r.post('/admin/collections', _handleAdminCreateCollection);
    r.put('/admin/collections/<id>', _handleAdminUpdateCollection);
    r.delete('/admin/collections/<id>', _handleAdminDeleteCollection);
    r.put('/admin/collections/<id>/items/<itemId>', _handleAdminUpdateCollectionItem);
    r.post('/admin/collections/<id>/items/<itemId>/confirm', _handleAdminConfirmCollectionItem);
    r.post('/admin/collections/<id>/items/<itemId>/unconfirm', _handleAdminUnconfirmCollectionItem);

    r.get('/admin/invites', _handleAdminListInvites);
    r.post('/admin/invites', _handleAdminCreateInvite);
    r.post('/admin/invites/quick-share', _handleAdminQuickShareInvite);
    r.post('/admin/invites/<id>/revoke', _handleAdminRevokeInvite);

    r.get('/admin/settings', _handleAdminGetSettings);
    r.put('/admin/settings', _handleAdminUpdateSettings);
    r.post('/admin/settings/qr', _handleAdminUploadQr);
    r.post('/admin/settings/cover', _handleAdminUploadClubCover);

    r.get('/admin/audit-logs', _handleAdminAuditLogs);
    r.get('/admin/backup/download', _handleAdminDownloadBackup);

    return (Request req) async {
      try {
        final rawToken = extractSessionToken(req);
        final session = await authService.resolveRequestSession(
          rawToken,
          ipAddress: extractClientIp(req),
        );
        final authedReq = session != null
            ? req.change(context: {'auth_session': session})
            : req;
        return await r.call(authedReq);
      } on ApiError catch (e) {
        return jsonError(e.statusCode, e.message, extra: e.extra);
      } on SupabaseAuthException catch (e) {
        return jsonError(e.statusCode, e.message);
      } on MediaUploadException catch (e) {
        return jsonError(400, e.message);
      } catch (e, st) {
        stderr.writeln('Unhandled API error on ${req.method} ${req.requestedUri}: $e\n$st');
        return jsonError(500, 'Đã xảy ra lỗi hệ thống. Vui lòng thử lại sau.');
      }
    };
  }

  AuthSession? _optionalSession(Request req) {
    final fromCtx = req.context['auth_session'];
    if (fromCtx is AuthSession) return fromCtx;
    return authService.resolveSession(extractSessionToken(req));
  }

  AuthSession _requireAuth(Request req) {
    final session = _optionalSession(req);
    if (session == null) {
      throw ApiError(401, 'Vui lòng đăng nhập bằng Email Magic Link để truy cập.');
    }
    return session;
  }

  AuthSession _requireAdmin(Request req) {
    final session = _requireAuth(req);
    if (!session.isAdmin) {
      throw ApiError(403, 'Chỉ Admin mới có quyền thực hiện thao tác này.');
    }
    return session;
  }

  Map<String, Object?> _publicAuthConfigPayload(Map<String, String> settings) {
    return {
      'provider': 'supabase',
      'configured': config.isSupabaseConfigured,
      'supabase_url': config.supabaseUrl ?? '',
      'supabase_publishable_key': config.supabasePublishableKey ?? '',
      'magic_link_enabled': true,
      'allow_signup': config.supabaseAutoProvisionMembers,
      'group_name': settings['group_name'] ?? 'CLB Pickleball Giải pháp Bảo hiểm',
      'organization_name': settings['organization_name'] ?? 'Bộ phận Giải pháp Bảo hiểm • Techcombank',
    };
  }

  // =========================================================================
  // Health, Auth Config & Bootstrap
  // =========================================================================

  Response _handleHealth(Request req) {
    return jsonOk({
      'status': 'ok',
      'time': AppDatabase.nowIso(),
      'supabase_configured': config.isSupabaseConfigured,
    });
  }

  Response _handleAuthConfig(Request req) {
    final settings = appDb.getAllSettings();
    return jsonOk(_publicAuthConfigPayload(settings));
  }

  Response _handleBootstrap(Request req) {
    final session = _optionalSession(req);
    final settings = appDb.getAllSettings();
    final authConfig = _publicAuthConfigPayload(settings);

    // Unauthenticated callers only receive public branding & Supabase config (no private club data)
    if (session == null) {
      return jsonOk({
        'mode': 'live',
        'authenticated': false,
        'auth': authConfig,
        'settings': {
          'group_name': settings['group_name'] ?? 'CLB Pickleball Giải pháp Bảo hiểm',
          'organization_name': settings['organization_name'] ?? 'Bộ phận Giải pháp Bảo hiểm • Techcombank',
          'welcome_message': settings['welcome_message'] ?? '',
        },
        'me': null,
        'labels': const <Object>[],
        'venues': const <Object>[],
        'avatars': kValidAvatarIds,
        'quick_stats': const <String, Object>{},
      });
    }

    scheduleService.generateUpcomingEvents();
    final labels = queries.listLabels();
    final venues = appDb.db
        .select('SELECT * FROM venues WHERE is_active = 1 ORDER BY name ASC')
        .map((r) => Map<String, Object?>.from(r))
        .toList();

    final officialFinance = appDb.db.select('''
      SELECT
        COALESCE(SUM(CASE WHEN type = 'fund_income' AND status = 'confirmed' THEN amount ELSE 0 END), 0) AS inc,
        COALESCE(SUM(CASE WHEN type = 'fund_expense' AND status = 'confirmed' THEN amount ELSE 0 END), 0) AS exp,
        COUNT(CASE WHEN status = 'pending' THEN 1 END) AS pending_count
      FROM transactions
    ''').first;

    return jsonOk({
      'mode': 'live',
      'authenticated': true,
      'auth': authConfig,
      'settings': {
        'group_name': settings['group_name'] ?? 'CLB Pickleball Giải pháp Bảo hiểm',
        'organization_name': settings['organization_name'] ?? 'Bộ phận Giải pháp Bảo hiểm • Techcombank',
        'welcome_message': settings['welcome_message'] ?? '',
        'bank_name': settings['bank_name'] ?? '',
        'bank_account_number': settings['bank_account_number'] ?? '',
        'bank_account_holder': settings['bank_account_holder'] ?? '',
        'transfer_note_template': settings['transfer_note_template'] ?? '',
        'qr_url': (settings['qr_file_id'] ?? '').isNotEmpty ? '/api/media/qr?v=${settings['qr_file_id']}' : null,
        'club_cover_url': (settings['club_cover_file_id'] ?? '').isNotEmpty
            ? '/api/media/cover?v=${settings['club_cover_file_id']}'
            : null,
        'allow_member_self_edit': (settings['allow_member_self_edit'] ?? 'false') == 'true',
        'pin_notice': settings['pin_notice'] ?? '',
        'default_weeks_ahead': int.tryParse(settings['default_weeks_ahead'] ?? '') ?? 4,
        'schedule_effective_from': settings['schedule_effective_from'] ?? '',
        'default_invite_expiry_hours': int.tryParse(settings['default_invite_expiry_hours'] ?? '') ?? 168,
      },
      'me': queries.getMemberProfileDetail(session.memberId),
      'labels': labels,
      'venues': venues,
      'avatars': kValidAvatarIds,
      'quick_stats': {
        'official_balance': (officialFinance['inc'] as int) - (officialFinance['exp'] as int),
        'pending_transactions': officialFinance['pending_count'],
      },
    });
  }

  Response _handleGetClubInfo(Request req) {
    final session = _requireAuth(req);
    final settings = appDb.getAllSettings();
    final schedules = appDb.db.select('''
      SELECT rs.*, v.name AS venue_name, v.address AS venue_address,
             v.directions AS venue_directions, v.map_url AS venue_map_url, v.note AS venue_note
      FROM recurring_schedules rs
      JOIN venues v ON v.id = rs.venue_id
      WHERE rs.is_active = 1
      ORDER BY rs.day_of_week ASC, rs.start_time ASC
    ''').map((r) => Map<String, Object?>.from(r)).toList();

    final venues = appDb.db
        .select('SELECT * FROM venues WHERE is_active = 1 ORDER BY name ASC')
        .map((r) => Map<String, Object?>.from(r))
        .toList();

    final members = queries.listProfiles();
    final pendingEditCount = appDb.db
        .select("SELECT COUNT(*) AS c FROM profile_edit_requests WHERE status = 'pending'")
        .first['c'] as int;

    final myEditRequests = appDb.db.select(
      '''
      SELECT per.*, rb.full_name AS reviewed_by_name
      FROM profile_edit_requests per
      LEFT JOIN members rb ON rb.id = per.reviewed_by_member_id
      WHERE per.member_id = ?
      ORDER BY per.id DESC
      LIMIT 10
      ''',
      [session.memberId],
    ).map((r) => Map<String, Object?>.from(r)).toList();

    return jsonOk({
      'club': {
        'group_name': settings['group_name'] ?? 'CLB Pickleball Giải pháp Bảo hiểm',
        'organization_name': settings['organization_name'] ?? 'Bộ phận Giải pháp Bảo hiểm • Techcombank',
        'welcome_message': settings['welcome_message'] ?? 'Cùng chơi — Cùng rèn luyện — Cùng tiến bộ!',
        'cover_url': (settings['club_cover_file_id'] ?? '').isNotEmpty
            ? '/api/media/cover?v=${settings['club_cover_file_id']}'
            : null,
        'allow_member_self_edit': (settings['allow_member_self_edit'] ?? 'false') == 'true',
      },
      'schedules': schedules,
      'venues': venues,
      'members': members,
      'labels': queries.listLabels(),
      'pending_edit_requests_count': session.isAdmin ? pendingEditCount : 0,
      'my_edit_requests': myEditRequests,
    });
  }

  Response _handleListProfiles(Request req) {
    _requireAuth(req);
    final labelIdStr = req.url.queryParameters['label_id'];
    final labelId = labelIdStr != null ? int.tryParse(labelIdStr) : null;
    return jsonOk({'profiles': queries.listProfiles(labelId: labelId)});
  }

  // =========================================================================
  // Supabase Auth & Own Profile
  // =========================================================================

  Future<Response> _handleSupabaseSession(Request req) async {
    final body = await readJsonBody(req);
    final fromBody = (body['access_token'] ?? '').toString().trim();
    final fromHeader = extractSessionToken(req) ?? '';
    final accessToken = fromBody.isNotEmpty ? fromBody : fromHeader;

    if (accessToken.isEmpty) {
      throw ApiError(400, 'Thiếu Supabase access_token để xác thực phiên đăng nhập.');
    }

    final result = await authService.authenticateSupabaseToken(
      accessToken: accessToken,
      ipAddress: extractClientIp(req),
      userAgent: req.headers['user-agent'] ?? '',
    );

    final detail = queries.getMemberProfileDetail(result.session.memberId);
    final maxAge = config.sessionTtlHours * 3600;
    return jsonOk(
      {
        'token': result.sessionToken,
        'member': detail,
        'provisioned': result.provisioned,
        'message': result.provisioned
            ? 'Chào mừng ${result.session.fullName} tham gia CLB!'
            : 'Đăng nhập thành công. Xin chào ${result.session.fullName}!',
      },
      headers: {'set-cookie': buildSessionCookie(result.sessionToken, maxAge)},
    );
  }

  Response _handleSelectProfileDeprecated(Request req) {
    return jsonError(
      410,
      'Đăng nhập bằng chọn hồ sơ/PIN đã được thay thế bằng Supabase Magic Link. Vui lòng đăng nhập qua email.',
    );
  }

  Response _handleLogout(Request req) {
    final token = extractSessionToken(req);
    if (token != null) {
      authService.revokeSession(token);
    }
    return jsonOk(
      {'message': 'Đã đăng xuất khỏi hồ sơ hiện tại.'},
      headers: {'set-cookie': buildClearSessionCookie()},
    );
  }

  Response _handleGetMe(Request req) {
    final session = _optionalSession(req);
    if (session == null) {
      return jsonOk({'member': null});
    }
    return jsonOk({'member': queries.getMemberProfileDetail(session.memberId)});
  }

  Future<Response> _handleUpdateMyProfile(Request req) async {
    final session = _requireAuth(req);
    final body = await readJsonBody(req);

    // Check self-edit permission: Admin always allowed; members need can_self_edit flag or global allow_member_self_edit
    if (!session.isAdmin) {
      final globalAllowed = (appDb.getSetting('allow_member_self_edit') ?? 'false') == 'true';
      final mRow = appDb.db.select('SELECT can_self_edit FROM members WHERE id = ?', [session.memberId]).first;
      final memberAllowed = (mRow['can_self_edit'] as int? ?? 0) == 1;
      if (!globalAllowed && !memberAllowed) {
        throw ApiError(
          403,
          'Thông tin thành viên do Admin quản lý. Vui lòng gửi Yêu cầu chỉnh sửa để Admin duyệt hoặc mở quyền tự chỉnh sửa.',
        );
      }
    }

    final fullName = reqString(body, 'full_name', 'Họ và tên', maxLen: 100);
    final nickname = optString(body, 'nickname', maxLen: 60);
    final phone = optString(body, 'phone', maxLen: 30);
    final email = optString(body, 'email', maxLen: 120);
    final department = optString(body, 'department', fallback: 'Bộ phận Giải pháp Bảo hiểm', maxLen: 120);
    final avatarId = optString(body, 'avatar_id', fallback: session.avatarId);
    final gender = optString(body, 'gender', fallback: 'male');
    final birthYear = _parseOptionalBirthYear(body['birth_year']);
    if (!['male', 'female', 'other'].contains(gender)) {
      throw ApiError(400, 'Giới tính không hợp lệ.');
    }

    if (!kValidAvatarIds.contains(avatarId)) {
      throw ApiError(400, 'Avatar đã chọn không hợp lệ.');
    }

    appDb.db.execute(
      '''
      UPDATE members
      SET full_name = ?, nickname = ?, phone = ?, email = ?, department = ?, avatar_id = ?, gender = ?, birth_year = ?, updated_at = ?
      WHERE id = ?
      ''',
      [fullName, nickname, phone, email, department, avatarId, gender, birthYear, AppDatabase.nowIso(), session.memberId],
    );

    appDb.logAudit(
      actorMemberId: session.memberId,
      actorName: fullName,
      action: 'profile.updated',
      targetType: 'member',
      targetId: session.memberId.toString(),
      ipAddress: extractClientIp(req),
    );

    return jsonOk({
      'member': queries.getMemberProfileDetail(session.memberId),
      'message': 'Đã cập nhật hồ sơ cá nhân.',
    });
  }

  Future<Response> _handleCreateProfileEditRequest(Request req) async {
    final session = _requireAuth(req);
    final body = await readJsonBody(req);

    final fullName = reqString(body, 'full_name', 'Họ và tên thật', maxLen: 100);
    final nickname = optString(body, 'nickname', maxLen: 60);
    final gender = optString(body, 'gender', fallback: 'male');
    if (!['male', 'female', 'other'].contains(gender)) {
      throw ApiError(400, 'Giới tính không hợp lệ.');
    }
    final birthYear = _parseOptionalBirthYear(body['birth_year']);
    final department = optString(body, 'department', fallback: 'Bộ phận Giải pháp Bảo hiểm', maxLen: 120);
    final phone = optString(body, 'phone', maxLen: 30);
    final email = optString(body, 'email', maxLen: 120);
    final avatarId = optString(body, 'avatar_id', fallback: session.avatarId);
    if (!kValidAvatarIds.contains(avatarId)) {
      throw ApiError(400, 'Avatar không hợp lệ.');
    }
    final reason = optString(body, 'reason', maxLen: 400);

    final now = AppDatabase.nowIso();
    appDb.db.execute(
      '''
      INSERT INTO profile_edit_requests
      (member_id, proposed_full_name, proposed_nickname, proposed_gender, proposed_birth_year, proposed_department, proposed_phone, proposed_email, proposed_avatar_id, reason, status, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?)
      ''',
      [session.memberId, fullName, nickname, gender, birthYear, department, phone, email, avatarId, reason, now],
    );
    final reqId = appDb.db.lastInsertRowId;

    appDb.logAudit(
      actorMemberId: session.memberId,
      actorName: session.fullName,
      action: 'profile.edit_requested',
      targetType: 'profile_edit_request',
      targetId: reqId.toString(),
      details: {'nickname': nickname, 'birth_year': birthYear, 'reason': reason},
      ipAddress: extractClientIp(req),
    );

    return jsonOk(
      {
        'id': reqId,
        'message': 'Đã gửi yêu cầu chỉnh sửa thông tin! Admin sẽ xem xét và duyệt sớm.',
      },
      statusCode: 201,
    );
  }

  Response _handleUpdateMyPinDeprecated(Request req) {
    _requireAuth(req);
    return jsonError(
      410,
      'Mã PIN đã được thay thế bằng đăng nhập Supabase Magic Link qua email.',
    );
  }

  // =========================================================================
  // Events & Registrations (Protected — Requires Supabase Auth)
  // =========================================================================

  Response _handleListEvents(Request req) {
    final session = _requireAuth(req);
    scheduleService.generateUpcomingEvents();
    final scope = req.url.queryParameters['scope'] ?? 'upcoming';
    return jsonOk({
      'events': queries.listEvents(scope: scope, currentMemberId: session.memberId),
    });
  }

  Response _handleGetEventDetail(Request req, String id) {
    final session = _requireAuth(req);
    final eventId = int.tryParse(id);
    if (eventId == null) throw ApiError(400, 'Mã sự kiện không hợp lệ.');
    final detail = queries.getEventDetail(eventId, currentMemberId: session.memberId);
    if (detail == null) throw ApiError(404, 'Không tìm thấy sự kiện.');
    return jsonOk({'event': detail});
  }

  Future<Response> _handleRegisterEvent(Request req, String id) async {
    final eventId = int.tryParse(id);
    if (eventId == null) throw ApiError(400, 'Mã sự kiện không hợp lệ.');

    final session = _requireAuth(req);
    final body = await readJsonBody(req);
    final isGuest = body['is_guest'] == true;
    final note = optString(body, 'note', maxLen: 200);
    final ip = extractClientIp(req);

    if (isGuest) {
      final guestName = reqString(body, 'guest_name', 'tên khách mời', maxLen: 80);
      final guestGender = optString(body, 'guest_gender', fallback: 'male');
      if (!['male', 'female', 'other'].contains(guestGender)) {
        throw ApiError(400, 'Giới tính không hợp lệ.');
      }
      final guestAvatarId = optString(body, 'guest_avatar_id', fallback: 'pickle-smile');
      if (!kValidAvatarIds.contains(guestAvatarId)) {
        throw ApiError(400, 'Avatar đã chọn không hợp lệ.');
      }
      final inviteToken = optString(body, 'invite_token', maxLen: 120);
      int? inviteLinkId;
      if (inviteToken.isNotEmpty) {
        inviteLinkId = _validateInviteToken(inviteToken, targetEventId: eventId)['id'] as int;
      }
      final regId = _registerGuestInTransaction(
        eventId: eventId,
        guestName: guestName,
        guestGender: guestGender,
        guestAvatarId: guestAvatarId,
        note: note,
        registeredByMemberId: session.memberId,
        inviteLinkId: inviteLinkId,
        ipAddress: ip,
      );
      return jsonOk(
        {
          'registration_id': regId,
          'event': queries.getEventDetail(eventId, currentMemberId: session.memberId),
          'message': 'Đã đăng ký "$guestName" tham gia thành công!',
        },
        statusCode: 201,
      );
    }

    // Member registration: regular members register themselves; Admin can register any active member.
    final requestedMemberId = body['member_id'] != null
        ? reqInt(body, 'member_id', 'Mã thành viên', min: 1)
        : session.memberId;

    if (!session.isAdmin && requestedMemberId != session.memberId) {
      throw ApiError(403, 'Bạn chỉ có thể đăng ký tham gia cho chính tài khoản của mình hoặc khách mời đi kèm.');
    }

    final memberRows = appDb.db.select(
      'SELECT id, full_name, role, is_active FROM members WHERE id = ?',
      [requestedMemberId],
    );
    if (memberRows.isEmpty || (memberRows.first['is_active'] as int) != 1) {
      throw ApiError(404, 'Thành viên không tồn tại hoặc đã ngừng hoạt động.');
    }
    final targetMember = memberRows.first;

    final regId = _registerMemberInTransaction(
      eventId: eventId,
      memberId: requestedMemberId,
      memberName: targetMember['full_name'] as String,
      note: note,
      registeredByMemberId: session.memberId,
      ipAddress: ip,
    );

    return jsonOk(
      {
        'registration_id': regId,
        'event': queries.getEventDetail(eventId, currentMemberId: session.memberId),
        'message': 'Đã đăng ký tham gia cho ${targetMember['full_name']}!',
      },
      statusCode: 201,
    );
  }

  int _registerMemberInTransaction({
    required int eventId,
    required int memberId,
    required String memberName,
    required String note,
    int? registeredByMemberId,
    required String ipAddress,
  }) {
    return appDb.inTransaction(() {
      final eventRows = appDb.db.select('SELECT * FROM events WHERE id = ?', [eventId]);
      if (eventRows.isEmpty) throw ApiError(404, 'Sự kiện không tồn tại.');
      final event = eventRows.first;
      if (event['status'] != 'open') {
        throw ApiError(409, 'Sự kiện này hiện không mở đăng ký.');
      }

      final dup = appDb.db.select(
        "SELECT id FROM event_registrations WHERE event_id = ? AND member_id = ? AND status = 'registered'",
        [eventId, memberId],
      );
      if (dup.isNotEmpty) {
        throw ApiError(409, '$memberName đã đăng ký sự kiện này rồi.');
      }

      final count = appDb.db.select(
        "SELECT COUNT(*) AS c FROM event_registrations WHERE event_id = ? AND status = 'registered'",
        [eventId],
      ).first['c'] as int;
      final maxPlayers = event['max_players'] as int;
      if (count >= maxPlayers) {
        throw ApiError(409, 'Sự kiện đã đủ chỗ ($count/$maxPlayers). Liên hệ Admin nếu muốn mở thêm slot.');
      }

      final now = AppDatabase.nowIso();
      appDb.db.execute(
        '''
        INSERT INTO event_registrations
        (event_id, member_id, is_guest, note, registered_by_member_id, status, created_at, updated_at)
        VALUES (?, ?, 0, ?, ?, 'registered', ?, ?)
        ''',
        [eventId, memberId, note, registeredByMemberId, now, now],
      );
      final regId = appDb.db.lastInsertRowId;

      appDb.logAudit(
        actorMemberId: registeredByMemberId,
        actorName: memberName,
        action: 'event.register_member',
        targetType: 'event',
        targetId: eventId.toString(),
        details: {'member_id': memberId, 'member_name': memberName},
        ipAddress: ipAddress,
      );
      return regId;
    });
  }

  int _registerGuestInTransaction({
    required int eventId,
    required String guestName,
    String guestGender = 'male',
    String guestAvatarId = 'pickle-smile',
    required String note,
    int? registeredByMemberId,
    int? inviteLinkId,
    required String ipAddress,
  }) {
    final normalized = guestName.trim().toLowerCase().replaceAll(RegExp(r'\s+'), ' ');
    return appDb.inTransaction(() {
      final eventRows = appDb.db.select('SELECT * FROM events WHERE id = ?', [eventId]);
      if (eventRows.isEmpty) throw ApiError(404, 'Sự kiện không tồn tại.');
      final event = eventRows.first;
      if (event['status'] != 'open') {
        throw ApiError(409, 'Sự kiện này hiện không mở đăng ký.');
      }

      final dup = appDb.db.select(
        "SELECT id FROM event_registrations WHERE event_id = ? AND is_guest = 1 AND guest_name_normalized = ? AND status = 'registered'",
        [eventId, normalized],
      );
      if (dup.isNotEmpty) {
        throw ApiError(409, 'Khách mời "$guestName" đã có trong danh sách tham gia buổi này.');
      }

      final count = appDb.db.select(
        "SELECT COUNT(*) AS c FROM event_registrations WHERE event_id = ? AND status = 'registered'",
        [eventId],
      ).first['c'] as int;
      final maxPlayers = event['max_players'] as int;
      if (count >= maxPlayers) {
        throw ApiError(409, 'Sự kiện đã đủ chỗ ($count/$maxPlayers).');
      }

      final now = AppDatabase.nowIso();
      appDb.db.execute(
        '''
        INSERT INTO event_registrations
        (event_id, member_id, guest_name, guest_name_normalized, guest_gender, guest_avatar_id, is_guest, note, registered_by_member_id, invite_link_id, status, created_at, updated_at)
        VALUES (?, NULL, ?, ?, ?, ?, 1, ?, ?, ?, 'registered', ?, ?)
        ''',
        [eventId, guestName.trim(), normalized, guestGender, guestAvatarId, note, registeredByMemberId, inviteLinkId, now, now],
      );
      final regId = appDb.db.lastInsertRowId;

      appDb.db.execute(
        '''
        INSERT INTO guest_registration_logs
        (event_id, registration_id, guest_name, guest_name_normalized, guest_gender, guest_avatar_id, invite_link_id, note, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        ''',
        [eventId, regId, guestName.trim(), normalized, guestGender, guestAvatarId, inviteLinkId, note, now],
      );

      if (inviteLinkId != null) {
        appDb.db.execute(
          'UPDATE invite_links SET uses_count = uses_count + 1 WHERE id = ?',
          [inviteLinkId],
        );
      }

      appDb.logAudit(
        actorMemberId: registeredByMemberId,
        actorName: guestName.trim(),
        action: 'event.register_guest',
        targetType: 'event',
        targetId: eventId.toString(),
        details: {'guest_name': guestName.trim(), 'guest_gender': guestGender, 'invite_link_id': inviteLinkId},
        ipAddress: ipAddress,
      );
      return regId;
    });
  }

  Future<Response> _handleCancelRegistration(Request req, String id) async {
    final eventId = int.tryParse(id);
    if (eventId == null) throw ApiError(400, 'Mã sự kiện không hợp lệ.');

    final session = _requireAuth(req);
    final body = await readJsonBody(req);
    final regId = body['registration_id'] != null
        ? reqInt(body, 'registration_id', 'Mã đăng ký', min: 1)
        : null;

    final rows = regId != null
        ? appDb.db.select(
            "SELECT * FROM event_registrations WHERE id = ? AND event_id = ? AND status = 'registered'",
            [regId, eventId],
          )
        : appDb.db.select(
            "SELECT * FROM event_registrations WHERE event_id = ? AND member_id = ? AND status = 'registered'",
            [eventId, session.memberId],
          );

    if (rows.isEmpty) {
      throw ApiError(404, 'Không tìm thấy lượt đăng ký đang hoạt động để hủy.');
    }
    final reg = rows.first;
    final targetMemberId = reg['member_id'] as int?;
    final isGuest = (reg['is_guest'] as int) == 1;

    // Authorization check: Admin can cancel anyone; member can cancel self or a guest they registered.
    if (!session.isAdmin) {
      if (!isGuest && targetMemberId != session.memberId) {
        throw ApiError(403, 'Bạn chỉ có thể hủy đăng ký của chính mình.');
      }
      if (isGuest && reg['registered_by_member_id'] != session.memberId) {
        throw ApiError(403, 'Chỉ người đăng ký hộ hoặc Admin mới có thể hủy khách mời này.');
      }
    }

    appDb.db.execute(
      "UPDATE event_registrations SET status = 'cancelled', updated_at = ? WHERE id = ?",
      [AppDatabase.nowIso(), reg['id']],
    );

    appDb.logAudit(
      actorMemberId: session.memberId,
      actorName: session.fullName,
      action: 'event.cancel_registration',
      targetType: 'event',
      targetId: eventId.toString(),
      details: {
        'registration_id': reg['id'],
        'member_id': targetMemberId,
        'guest_name': reg['guest_name'],
      },
      ipAddress: extractClientIp(req),
    );

    return jsonOk({
      'event': queries.getEventDetail(eventId, currentMemberId: session.memberId),
      'message': 'Đã hủy đăng ký thành công.',
    });
  }

  // =========================================================================
  // Invite Links (Public Landing — Strictly Non-Admin)
  // =========================================================================

  Map<String, Object?> _validateInviteToken(String token, {int? targetEventId}) {
    final rows = appDb.db.select('SELECT * FROM invite_links WHERE token = ?', [token]);
    if (rows.isEmpty) {
      throw ApiError(404, 'Liên kết lời mời không tồn tại.');
    }
    final invite = Map<String, Object?>.from(rows.first);
    if (invite['revoked_at'] != null) {
      throw ApiError(410, 'Liên kết lời mời này đã bị Admin thu hồi.');
    }
    final expiresAt = DateTime.tryParse(invite['expires_at'] as String);
    if (expiresAt == null || expiresAt.isBefore(DateTime.now().toUtc())) {
      throw ApiError(410, 'Liên kết lời mời này đã hết hạn.');
    }
    final scopedEventId = invite['event_id'] as int?;
    if (targetEventId != null && scopedEventId != null && scopedEventId != targetEventId) {
      throw ApiError(400, 'Liên kết lời mời không áp dụng cho sự kiện này.');
    }
    return invite;
  }

  Response _handleGetInvite(Request req, String token) {
    scheduleService.generateUpcomingEvents();
    final invite = _validateInviteToken(token);
    final scopedEventId = invite['event_id'] as int?;
    final session = _optionalSession(req);

    final settings = appDb.getAllSettings();
    final List<Map<String, Object?>> events;
    if (scopedEventId != null) {
      final detail = queries.getEventDetail(scopedEventId, currentMemberId: session?.memberId);
      events = detail != null ? [detail] : [];
    } else {
      // Return full details for upcoming open events (prioritizing this week's sessions)
      final upcoming = queries.listEvents(scope: 'upcoming', currentMemberId: session?.memberId)
          .where((e) => e['status'] == 'open')
          .take(8)
          .toList();
      events = upcoming
          .map((e) => queries.getEventDetail(e['id'] as int, currentMemberId: session?.memberId))
          .whereType<Map<String, Object?>>()
          .toList();
    }

    // Sanitize profiles on public invite endpoint — never leak private email/phone!
    final publicProfiles = queries.listProfiles().map((p) {
      return {
        'id': p['id'],
        'full_name': p['full_name'],
        'nickname': p['nickname'],
        'department': p['department'],
        'avatar_id': p['avatar_id'],
        'gender': p['gender'],
        'birth_year': p['birth_year'],
        'role': p['role'],
        'requires_pin': false,
        'labels': p['labels'],
      };
    }).toList();

    return jsonOk({
      'invite': {
        'token': invite['token'],
        'title': invite['title'],
        'event_id': scopedEventId,
        'expires_at': invite['expires_at'],
        'uses_count': invite['uses_count'],
      },
      'group_name': settings['group_name'] ?? 'CLB Pickleball Giải pháp Bảo hiểm',
      'organization_name': settings['organization_name'] ?? 'Bộ phận Giải pháp Bảo hiểm • Techcombank',
      'events': events,
      'profiles': publicProfiles,
    });
  }

  Future<Response> _handleRegisterViaInvite(Request req, String token) async {
    final invite = _validateInviteToken(token);
    final session = _optionalSession(req);
    final body = await readJsonBody(req);
    final ip = extractClientIp(req);
    final scopedEventId = invite['event_id'] as int?;
    final eventId = scopedEventId ?? reqInt(body, 'event_id', 'Sự kiện muốn tham gia', min: 1);
    final note = optString(body, 'note', maxLen: 200);
    final isGuest = body['is_guest'] == true || body['member_id'] == null;

    if (!isGuest) {
      // Member quick-join from pre-configured list (never grants admin or session token!)
      final memberId = reqInt(body, 'member_id', 'Thành viên', min: 1);
      final memberRows = appDb.db.select(
        'SELECT id, full_name, role, is_active FROM members WHERE id = ?',
        [memberId],
      );
      if (memberRows.isEmpty || (memberRows.first['is_active'] as int) != 1) {
        throw ApiError(404, 'Không tìm thấy thành viên trong danh sách.');
      }
      final target = memberRows.first;
      if ((target['role'] as String) == 'admin') {
        final alreadyAuthorized = session != null && (session.isAdmin || session.memberId == memberId);
        if (!alreadyAuthorized) {
          throw ApiError(
            401,
            'Tài khoản Admin cần đăng nhập qua Email Magic Link để đăng ký buổi chơi.',
          );
        }
      }

      final regId = _registerMemberInTransaction(
        eventId: eventId,
        memberId: memberId,
        memberName: target['full_name'] as String,
        note: note,
        registeredByMemberId: session?.memberId ?? memberId,
        ipAddress: ip,
      );
      appDb.db.execute('UPDATE invite_links SET uses_count = uses_count + 1 WHERE id = ?', [invite['id']]);

      return jsonOk(
        {
          'registration_id': regId,
          'event': queries.getEventDetail(eventId, currentMemberId: session?.memberId),
          'message': 'Đã ghi tên ${target['full_name']} vào sân! Hẹn gặp trên sân nhé 🏸',
        },
        statusCode: 201,
      );
    }

    // New user / Guest registration: display name + gender + avatar!
    final guestName = reqString(body, 'guest_name', 'tên hiển thị', maxLen: 80);
    final guestGender = optString(body, 'guest_gender', fallback: 'male');
    if (!['male', 'female', 'other'].contains(guestGender)) {
      throw ApiError(400, 'Giới tính không hợp lệ.');
    }
    final guestAvatarId = optString(body, 'guest_avatar_id', fallback: 'pickle-smile');
    if (!kValidAvatarIds.contains(guestAvatarId)) {
      throw ApiError(400, 'Avatar đã chọn không hợp lệ.');
    }

    final regId = _registerGuestInTransaction(
      eventId: eventId,
      guestName: guestName,
      guestGender: guestGender,
      guestAvatarId: guestAvatarId,
      note: note,
      inviteLinkId: invite['id'] as int,
      ipAddress: ip,
    );

    return jsonOk(
      {
        'registration_id': regId,
        'event': queries.getEventDetail(eventId, currentMemberId: session?.memberId),
        'message': 'Chào mừng $guestName! Bạn đã vào danh sách tham gia buổi chơi 🏸',
      },
      statusCode: 201,
    );
  }

  // =========================================================================
  // Finance (Protected — Requires Supabase Auth)
  // =========================================================================

  Response _handleFinanceSummary(Request req) {
    _requireAuth(req);
    final from = req.url.queryParameters['from'];
    final to = req.url.queryParameters['to'];
    final memberId = int.tryParse(req.url.queryParameters['member_id'] ?? '');
    return jsonOk(queries.getFinanceSummary(fromDate: from, toDate: to, memberId: memberId));
  }

  Response _handleFinanceTransactions(Request req) {
    final session = _requireAuth(req);
    final qp = req.url.queryParameters;
    final list = queries.listTransactions(
      fromDate: qp['from'],
      toDate: qp['to'],
      type: qp['type'],
      status: qp['status'],
      memberId: int.tryParse(qp['member_id'] ?? ''),
      viewerMemberId: session.memberId,
      viewerIsAdmin: session.isAdmin,
    );
    return jsonOk({'transactions': list});
  }

  Response _handleFinanceCollections(Request req) {
    final session = _requireAuth(req);
    final collections = queries.listFundCollections();
    final myDues = queries.listMemberDues(session.memberId);
    final myUnpaid = myDues.where((d) => d['status'] == 'unpaid' && d['collection_status'] == 'open').toList();
    final myUnpaidTotal = myUnpaid.fold<int>(0, (sum, d) => sum + (d['amount'] as int));

    return jsonOk({
      'collections': collections,
      'my_dues': myDues,
      'my_unpaid': myUnpaid,
      'my_unpaid_total': myUnpaidTotal,
    });
  }

  Future<Response> _handleMemberFinanceSubmission(Request req) async {
    final session = _requireAuth(req);
    final body = await readJsonBody(req);

    final type = reqString(body, 'type', 'Loại giao dịch');
    if (type != 'fund_income' && type != 'personal_expense') {
      throw ApiError(400, 'Thành viên chỉ có thể gửi yêu cầu nộp quỹ hoặc tự khai khoản chi cá nhân.');
    }

    final amount = reqInt(body, 'amount', 'Số tiền', min: 1000, max: 500000000);
    final description = reqString(body, 'description', 'Nội dung giao dịch', maxLen: 240);
    final txDate = optString(body, 'transaction_date', fallback: AppDatabase.formatDate(DateTime.now()));
    if (!isValidIsoDate(txDate)) {
      throw ApiError(400, 'Ngày giao dịch không hợp lệ (YYYY-MM-DD).');
    }
    final note = optString(body, 'note', maxLen: 500);

    String? receiptFileId;
    final receiptBase64 = body['receipt_base64']?.toString().trim() ?? '';
    if (receiptBase64.isNotEmpty) {
      final receiptName = optString(body, 'receipt_name', fallback: 'minh-chung.jpg', maxLen: 120);
      final saved = mediaService.saveBase64Image(
        base64Data: receiptBase64,
        originalName: receiptName,
        purpose: 'receipt',
        uploadedByMemberId: session.memberId,
      );
      receiptFileId = saved.id;
    }

    // Crucial business rule: Member submissions NEVER auto-confirm or change official balance!
    final status = type == 'fund_income' ? 'pending' : 'self_reported';
    final now = AppDatabase.nowIso();

    final txId = appDb.inTransaction(() {
      appDb.db.execute(
        '''
        INSERT INTO transactions
        (type, amount, description, transaction_date, member_id, created_by_member_id, status, note, receipt_file_id, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ''',
        [
          type,
          amount,
          description,
          txDate,
          session.memberId,
          session.memberId,
          status,
          note,
          receiptFileId,
          now,
          now,
        ],
      );
      final id = appDb.db.lastInsertRowId;

      appDb.db.execute(
        '''
        INSERT INTO transaction_history
        (transaction_id, action, actor_member_id, actor_name, old_status, new_status, note, created_at)
        VALUES (?, 'created', ?, ?, '', ?, ?, ?)
        ''',
        [
          id,
          session.memberId,
          session.fullName,
          status,
          type == 'fund_income' ? 'Thành viên gửi yêu cầu xác nhận nộp quỹ' : 'Thành viên tự ghi nhận khoản chi cá nhân',
          now,
        ],
      );

      appDb.logAudit(
        actorMemberId: session.memberId,
        actorName: session.fullName,
        action: 'finance.member_submit',
        targetType: 'transaction',
        targetId: id.toString(),
        details: {'type': type, 'amount': amount, 'status': status},
        ipAddress: extractClientIp(req),
      );
      return id;
    });

    return jsonOk(
      {
        'id': txId,
        'status': status,
        'message': type == 'fund_income'
            ? 'Đã gửi yêu cầu xác nhận nộp quỹ. Giao dịch sẽ cộng vào số dư sau khi Admin xác nhận.'
            : 'Đã ghi nhận khoản chi cá nhân (trạng thái: Do thành viên tự khai, chưa làm thay đổi số dư quỹ chính thức).',
      },
      statusCode: 201,
    );
  }

  // =========================================================================
  // Controlled Media Access (Protected — Requires Supabase Auth)
  // =========================================================================

  Response _handleServeQr(Request req) {
    _requireAuth(req);
    final qrId = appDb.getSetting('qr_file_id');
    if (qrId == null || qrId.isEmpty) {
      throw ApiError(404, 'Chưa cấu hình mã QR đóng quỹ.');
    }
    final record = mediaService.findById(qrId);
    if (record == null || record.purpose != 'qr') {
      throw ApiError(404, 'Không tìm thấy ảnh QR.');
    }
    final file = mediaService.getFile(record);
    if (file == null) {
      throw ApiError(404, 'Tệp ảnh QR không còn tồn tại trên máy chủ.');
    }
    return Response.ok(
      file.readAsBytesSync(),
      headers: {
        'content-type': record.mimeType,
        'cache-control': 'private, max-age=300',
        'x-content-type-options': 'nosniff',
      },
    );
  }

  Response _handleServeClubCover(Request req) {
    _requireAuth(req);
    final coverId = appDb.getSetting('club_cover_file_id');
    if (coverId == null || coverId.isEmpty) {
      throw ApiError(404, 'Chưa tải ảnh bìa câu lạc bộ.');
    }
    final record = mediaService.findClubAssetById(coverId);
    if (record == null) {
      throw ApiError(404, 'Không tìm thấy ảnh bìa câu lạc bộ.');
    }
    final file = mediaService.getFile(record);
    if (file == null) {
      throw ApiError(404, 'Tệp ảnh bìa không còn tồn tại trên máy chủ.');
    }
    return Response.ok(
      file.readAsBytesSync(),
      headers: {
        'content-type': record.mimeType,
        'cache-control': 'private, max-age=300',
        'x-content-type-options': 'nosniff',
      },
    );
  }

  Response _handleServeMedia(Request req, String id) {
    final session = _requireAuth(req);
    final record = mediaService.findById(id);
    if (record == null) {
      throw ApiError(404, 'Không tìm thấy tệp hình ảnh.');
    }

    if (record.purpose == 'receipt') {
      if (!session.isAdmin && record.uploadedByMemberId != session.memberId) {
        final txRows = appDb.db.select(
          'SELECT member_id, created_by_member_id FROM transactions WHERE receipt_file_id = ? LIMIT 1',
          [id],
        );
        final allowed = txRows.isNotEmpty &&
            (txRows.first['member_id'] == session.memberId ||
                txRows.first['created_by_member_id'] == session.memberId);
        if (!allowed) {
          throw ApiError(403, 'Bạn không có quyền xem ảnh minh chứng này.');
        }
      }
    }

    final file = mediaService.getFile(record);
    if (file == null) {
      throw ApiError(404, 'Tệp không tồn tại trên máy chủ.');
    }

    return Response.ok(
      file.readAsBytesSync(),
      headers: {
        'content-type': record.mimeType,
        'cache-control': 'private, no-store',
        'x-content-type-options': 'nosniff',
        'content-disposition': 'inline; filename="${record.originalName}"',
      },
    );
  }

  // =========================================================================
  // Admin Overview & Management
  // =========================================================================

  Response _handleAdminOverview(Request req) {
    _requireAdmin(req);
    scheduleService.generateUpcomingEvents();
    final today = AppDatabase.formatDate(DateTime.now());

    final upcomingCount = appDb.db.select(
      "SELECT COUNT(*) AS c FROM events WHERE event_date >= ? AND status = 'open'",
      [today],
    ).first['c'] as int;
    final memberCount = appDb.db.select(
      'SELECT COUNT(*) AS c FROM members WHERE is_active = 1',
    ).first['c'] as int;
    final venueCount = appDb.db.select(
      'SELECT COUNT(*) AS c FROM venues WHERE is_active = 1',
    ).first['c'] as int;
    final activeScheduleCount = appDb.db.select(
      'SELECT COUNT(*) AS c FROM recurring_schedules WHERE is_active = 1',
    ).first['c'] as int;
    final pendingTxCount = appDb.db.select(
      "SELECT COUNT(*) AS c FROM transactions WHERE status = 'pending'",
    ).first['c'] as int;
    final selfReportedCount = appDb.db.select(
      "SELECT COUNT(*) AS c FROM transactions WHERE status = 'self_reported'",
    ).first['c'] as int;
    final unpromotedGuests = appDb.db.select(
      'SELECT COUNT(DISTINCT guest_name_normalized) AS c FROM guest_registration_logs WHERE promoted_member_id IS NULL',
    ).first['c'] as int;

    final finance = queries.getFinanceSummary();
    final recentAudits = appDb.db
        .select('SELECT * FROM audit_logs ORDER BY id DESC LIMIT 20')
        .map((r) => Map<String, Object?>.from(r))
        .toList();

    return jsonOk({
      'kpis': {
        'upcoming_events': upcomingCount,
        'active_members': memberCount,
        'active_venues': venueCount,
        'active_schedules': activeScheduleCount,
        'pending_transactions': pendingTxCount,
        'self_reported_expenses': selfReportedCount,
        'unpromoted_guests': unpromotedGuests,
        'official_balance': finance['official_balance'],
      },
      'recent_audit_logs': recentAudits,
    });
  }

  // ---- Venues ----

  Response _handleAdminListVenues(Request req) {
    _requireAdmin(req);
    final rows = appDb.db
        .select('SELECT * FROM venues ORDER BY is_active DESC, name ASC')
        .map((r) => {...Map<String, Object?>.from(r), 'is_active': (r['is_active'] as int) == 1})
        .toList();
    return jsonOk({'venues': rows});
  }

  Future<Response> _handleAdminCreateVenue(Request req) async {
    final admin = _requireAdmin(req);
    final body = await readJsonBody(req);
    final name = reqString(body, 'name', 'tên địa điểm', maxLen: 150);
    final address = optString(body, 'address', maxLen: 300);
    final directions = optString(body, 'directions', maxLen: 600);
    final mapUrl = optString(body, 'map_url', maxLen: 400);
    final note = optString(body, 'note', maxLen: 600);
    if (!isSafeHttpUrl(mapUrl)) {
      throw ApiError(400, 'Liên kết bản đồ phải bắt đầu bằng http:// hoặc https://');
    }
    final now = AppDatabase.nowIso();
    appDb.db.execute(
      '''
      INSERT INTO venues (name, address, directions, map_url, note, is_active, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, 1, ?, ?)
      ''',
      [name, address, directions, mapUrl, note, now, now],
    );
    final id = appDb.db.lastInsertRowId;
    appDb.logAudit(
      actorMemberId: admin.memberId,
      actorName: admin.fullName,
      action: 'admin.venue_created',
      targetType: 'venue',
      targetId: id.toString(),
      details: {'name': name},
      ipAddress: extractClientIp(req),
    );
    return jsonOk({'id': id, 'message': 'Đã thêm địa điểm "$name".'}, statusCode: 201);
  }

  Future<Response> _handleAdminUpdateVenue(Request req, String idStr) async {
    final admin = _requireAdmin(req);
    final id = int.tryParse(idStr);
    if (id == null) throw ApiError(400, 'Mã địa điểm không hợp lệ.');
    final body = await readJsonBody(req);
    final name = reqString(body, 'name', 'tên địa điểm', maxLen: 150);
    final address = optString(body, 'address', maxLen: 300);
    final directions = optString(body, 'directions', maxLen: 600);
    final mapUrl = optString(body, 'map_url', maxLen: 400);
    final note = optString(body, 'note', maxLen: 600);
    final isActive = body['is_active'] == false ? 0 : 1;
    if (!isSafeHttpUrl(mapUrl)) {
      throw ApiError(400, 'Liên kết bản đồ phải bắt đầu bằng http:// hoặc https://');
    }

    appDb.db.execute(
      '''
      UPDATE venues
      SET name = ?, address = ?, directions = ?, map_url = ?, note = ?, is_active = ?, updated_at = ?
      WHERE id = ?
      ''',
      [name, address, directions, mapUrl, note, isActive, AppDatabase.nowIso(), id],
    );
    if (appDb.db.updatedRows == 0) throw ApiError(404, 'Không tìm thấy địa điểm.');

    appDb.logAudit(
      actorMemberId: admin.memberId,
      actorName: admin.fullName,
      action: 'admin.venue_updated',
      targetType: 'venue',
      targetId: id.toString(),
      details: {'name': name, 'is_active': isActive == 1},
      ipAddress: extractClientIp(req),
    );
    return jsonOk({'message': 'Đã cập nhật địa điểm "$name".'});
  }

  Response _handleAdminDeleteVenue(Request req, String idStr) {
    final admin = _requireAdmin(req);
    final id = int.tryParse(idStr);
    if (id == null) throw ApiError(400, 'Mã địa điểm không hợp lệ.');

    final used = appDb.db.select(
      'SELECT COUNT(*) AS c FROM events WHERE venue_id = ?',
      [id],
    ).first['c'] as int;
    if (used > 0) {
      // Soft deactivate instead of breaking history
      appDb.db.execute(
        'UPDATE venues SET is_active = 0, updated_at = ? WHERE id = ?',
        [AppDatabase.nowIso(), id],
      );
      appDb.logAudit(
        actorMemberId: admin.memberId,
        actorName: admin.fullName,
        action: 'admin.venue_deactivated',
        targetType: 'venue',
        targetId: id.toString(),
        ipAddress: extractClientIp(req),
      );
      return jsonOk({'message': 'Địa điểm đang gắn với sự kiện cũ nên đã chuyển sang trạng thái tạm ẩn.'});
    }

    appDb.db.execute('DELETE FROM venues WHERE id = ?', [id]);
    appDb.logAudit(
      actorMemberId: admin.memberId,
      actorName: admin.fullName,
      action: 'admin.venue_deleted',
      targetType: 'venue',
      targetId: id.toString(),
      ipAddress: extractClientIp(req),
    );
    return jsonOk({'message': 'Đã xóa địa điểm.'});
  }

  // ---- Recurring Schedules ----

  Response _handleAdminListSchedules(Request req) {
    _requireAdmin(req);
    final rows = appDb.db.select('''
      SELECT rs.*, v.name AS venue_name
      FROM recurring_schedules rs
      JOIN venues v ON v.id = rs.venue_id
      ORDER BY rs.is_active DESC, rs.day_of_week ASC, rs.start_time ASC
    ''').map((r) => {...Map<String, Object?>.from(r), 'is_active': (r['is_active'] as int) == 1}).toList();
    return jsonOk({'schedules': rows});
  }

  Future<Response> _handleAdminCreateSchedule(Request req) async {
    final admin = _requireAdmin(req);
    final body = await readJsonBody(req);
    final title = reqString(body, 'title', 'tên lịch cố định', maxLen: 150);
    final dayOfWeek = reqInt(body, 'day_of_week', 'Thứ trong tuần', min: 1, max: 7);
    final startTime = reqString(body, 'start_time', 'giờ bắt đầu');
    final endTime = reqString(body, 'end_time', 'giờ kết thúc');
    if (!isValidTime(startTime) || !isValidTime(endTime)) {
      throw ApiError(400, 'Giờ bắt đầu/kết thúc phải đúng định dạng HH:MM.');
    }
    final venueId = reqInt(body, 'venue_id', 'Địa điểm', min: 1);
    final maxPlayers = reqInt(body, 'max_players', 'Số lượng tối đa', min: 2, max: 100);
    final note = optString(body, 'note', maxLen: 500);
    final effectiveFrom =
        optString(body, 'effective_from', fallback: AppDatabase.formatDate(DateTime.now()));
    if (!isValidIsoDate(effectiveFrom)) {
      throw ApiError(400, 'Ngày bắt đầu áp dụng không hợp lệ.');
    }
    final weeksAhead = body['weeks_ahead'] != null
        ? reqInt(body, 'weeks_ahead', 'Số tuần tạo trước', min: 1, max: 24)
        : (int.tryParse(appDb.getSetting('default_weeks_ahead') ?? '') ?? 4);
    final isActive = body['is_active'] == false ? 0 : 1;

    final now = AppDatabase.nowIso();
    appDb.db.execute(
      '''
      INSERT INTO recurring_schedules
      (title, day_of_week, start_time, end_time, venue_id, max_players, note, effective_from, weeks_ahead, is_active, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ''',
      [
        title,
        dayOfWeek,
        startTime,
        endTime,
        venueId,
        maxPlayers,
        note,
        effectiveFrom,
        weeksAhead,
        isActive,
        now,
        now,
      ],
    );
    final id = appDb.db.lastInsertRowId;
    final generated = scheduleService.generateUpcomingEvents();

    appDb.logAudit(
      actorMemberId: admin.memberId,
      actorName: admin.fullName,
      action: 'admin.schedule_created',
      targetType: 'recurring_schedule',
      targetId: id.toString(),
      details: {'title': title, 'generated_events': generated},
      ipAddress: extractClientIp(req),
    );
    return jsonOk(
      {'id': id, 'generated_events': generated, 'message': 'Đã tạo lịch cố định và sinh $generated sự kiện mới.'},
      statusCode: 201,
    );
  }

  Future<Response> _handleAdminUpdateSchedule(Request req, String idStr) async {
    final admin = _requireAdmin(req);
    final id = int.tryParse(idStr);
    if (id == null) throw ApiError(400, 'Mã lịch cố định không hợp lệ.');
    final body = await readJsonBody(req);

    final title = reqString(body, 'title', 'tên lịch cố định', maxLen: 150);
    final dayOfWeek = reqInt(body, 'day_of_week', 'Thứ trong tuần', min: 1, max: 7);
    final startTime = reqString(body, 'start_time', 'giờ bắt đầu');
    final endTime = reqString(body, 'end_time', 'giờ kết thúc');
    if (!isValidTime(startTime) || !isValidTime(endTime)) {
      throw ApiError(400, 'Giờ bắt đầu/kết thúc phải đúng định dạng HH:MM.');
    }
    final venueId = reqInt(body, 'venue_id', 'Địa điểm', min: 1);
    final maxPlayers = reqInt(body, 'max_players', 'Số lượng tối đa', min: 2, max: 100);
    final note = optString(body, 'note', maxLen: 500);
    final effectiveFrom =
        optString(body, 'effective_from', fallback: AppDatabase.formatDate(DateTime.now()));
    final weeksAhead = reqInt(body, 'weeks_ahead', 'Số tuần tạo trước', min: 1, max: 24);
    final isActive = body['is_active'] == false ? 0 : 1;

    appDb.db.execute(
      '''
      UPDATE recurring_schedules
      SET title = ?, day_of_week = ?, start_time = ?, end_time = ?, venue_id = ?,
          max_players = ?, note = ?, effective_from = ?, weeks_ahead = ?, is_active = ?, updated_at = ?
      WHERE id = ?
      ''',
      [
        title,
        dayOfWeek,
        startTime,
        endTime,
        venueId,
        maxPlayers,
        note,
        effectiveFrom,
        weeksAhead,
        isActive,
        AppDatabase.nowIso(),
        id,
      ],
    );
    if (appDb.db.updatedRows == 0) throw ApiError(404, 'Không tìm thấy lịch cố định.');
    final generated = scheduleService.generateUpcomingEvents();

    appDb.logAudit(
      actorMemberId: admin.memberId,
      actorName: admin.fullName,
      action: 'admin.schedule_updated',
      targetType: 'recurring_schedule',
      targetId: id.toString(),
      details: {'title': title, 'is_active': isActive == 1},
      ipAddress: extractClientIp(req),
    );
    return jsonOk({'generated_events': generated, 'message': 'Đã cập nhật lịch cố định.'});
  }

  Response _handleAdminDeleteSchedule(Request req, String idStr) {
    final admin = _requireAdmin(req);
    final id = int.tryParse(idStr);
    if (id == null) throw ApiError(400, 'Mã lịch cố định không hợp lệ.');
    appDb.db.execute('DELETE FROM recurring_schedules WHERE id = ?', [id]);
    appDb.logAudit(
      actorMemberId: admin.memberId,
      actorName: admin.fullName,
      action: 'admin.schedule_deleted',
      targetType: 'recurring_schedule',
      targetId: id.toString(),
      ipAddress: extractClientIp(req),
    );
    return jsonOk({'message': 'Đã xóa lịch cố định (các sự kiện đã tạo trước đó vẫn được giữ nguyên).'});
  }

  Response _handleAdminGenerateSchedules(Request req) {
    final admin = _requireAdmin(req);
    final created = scheduleService.generateUpcomingEvents();
    appDb.logAudit(
      actorMemberId: admin.memberId,
      actorName: admin.fullName,
      action: 'admin.schedule_generate_run',
      targetType: 'system',
      details: {'created_count': created},
      ipAddress: extractClientIp(req),
    );
    return jsonOk({
      'created_count': created,
      'message': created > 0
          ? 'Đã tạo mới $created sự kiện theo lịch cố định (không trùng lặp).'
          : 'Tất cả sự kiện theo lịch cố định đã được tạo đầy đủ, không có sự kiện trùng.',
    });
  }

  // ---- Events Admin ----

  Future<Response> _handleAdminCreateEvent(Request req) async {
    final admin = _requireAdmin(req);
    final body = await readJsonBody(req);
    final title = reqString(body, 'title', 'tên sự kiện', maxLen: 160);
    final eventDate = reqString(body, 'event_date', 'ngày diễn ra');
    if (!isValidIsoDate(eventDate)) throw ApiError(400, 'Ngày sự kiện phải có dạng YYYY-MM-DD.');
    final startTime = reqString(body, 'start_time', 'giờ bắt đầu');
    final endTime = reqString(body, 'end_time', 'giờ kết thúc');
    if (!isValidTime(startTime) || !isValidTime(endTime)) {
      throw ApiError(400, 'Giờ bắt đầu/kết thúc không hợp lệ.');
    }
    final venueId = reqInt(body, 'venue_id', 'Địa điểm', min: 1);
    final maxPlayers = reqInt(body, 'max_players', 'Số lượng tối đa', min: 2, max: 100);
    final adminNote = optString(body, 'admin_note', maxLen: 600);
    final now = AppDatabase.nowIso();

    appDb.db.execute(
      '''
      INSERT INTO events
      (recurring_schedule_id, title, event_date, start_time, end_time, venue_id, max_players, status, admin_note, is_custom_override, created_at, updated_at)
      VALUES (NULL, ?, ?, ?, ?, ?, ?, 'open', ?, 1, ?, ?)
      ''',
      [title, eventDate, startTime, endTime, venueId, maxPlayers, adminNote, now, now],
    );
    final id = appDb.db.lastInsertRowId;
    appDb.logAudit(
      actorMemberId: admin.memberId,
      actorName: admin.fullName,
      action: 'admin.event_created',
      targetType: 'event',
      targetId: id.toString(),
      details: {'title': title, 'event_date': eventDate},
      ipAddress: extractClientIp(req),
    );
    return jsonOk({'id': id, 'message': 'Đã tạo sự kiện "$title".'}, statusCode: 201);
  }

  Future<Response> _handleAdminUpdateEvent(Request req, String idStr) async {
    final admin = _requireAdmin(req);
    final id = int.tryParse(idStr);
    if (id == null) throw ApiError(400, 'Mã sự kiện không hợp lệ.');
    final body = await readJsonBody(req);

    final title = reqString(body, 'title', 'tên sự kiện', maxLen: 160);
    final eventDate = reqString(body, 'event_date', 'ngày diễn ra');
    if (!isValidIsoDate(eventDate)) throw ApiError(400, 'Ngày không hợp lệ.');
    final startTime = reqString(body, 'start_time', 'giờ bắt đầu');
    final endTime = reqString(body, 'end_time', 'giờ kết thúc');
    final venueId = reqInt(body, 'venue_id', 'Địa điểm', min: 1);
    final maxPlayers = reqInt(body, 'max_players', 'Số lượng tối đa', min: 2, max: 100);
    final status = optString(body, 'status', fallback: 'open');
    if (!['open', 'closed', 'cancelled'].contains(status)) {
      throw ApiError(400, 'Trạng thái sự kiện không hợp lệ.');
    }
    final adminNote = optString(body, 'admin_note', maxLen: 600);

    appDb.db.execute(
      '''
      UPDATE events
      SET title = ?, event_date = ?, start_time = ?, end_time = ?, venue_id = ?,
          max_players = ?, status = ?, admin_note = ?, is_custom_override = 1, updated_at = ?
      WHERE id = ?
      ''',
      [title, eventDate, startTime, endTime, venueId, maxPlayers, status, adminNote, AppDatabase.nowIso(), id],
    );
    if (appDb.db.updatedRows == 0) throw ApiError(404, 'Không tìm thấy sự kiện.');

    appDb.logAudit(
      actorMemberId: admin.memberId,
      actorName: admin.fullName,
      action: 'admin.event_updated',
      targetType: 'event',
      targetId: id.toString(),
      details: {'title': title, 'status': status, 'max_players': maxPlayers},
      ipAddress: extractClientIp(req),
    );
    return jsonOk({
      'event': queries.getEventDetail(id, currentMemberId: admin.memberId),
      'message': 'Đã cập nhật sự kiện (lịch cố định gốc không bị thay đổi).',
    });
  }

  Response _handleAdminDeleteEvent(Request req, String idStr) {
    final admin = _requireAdmin(req);
    final id = int.tryParse(idStr);
    if (id == null) throw ApiError(400, 'Mã sự kiện không hợp lệ.');
    appDb.db.execute(
      "UPDATE events SET status = 'cancelled', is_custom_override = 1, updated_at = ? WHERE id = ?",
      [AppDatabase.nowIso(), id],
    );
    if (appDb.db.updatedRows == 0) throw ApiError(404, 'Không tìm thấy sự kiện.');
    appDb.logAudit(
      actorMemberId: admin.memberId,
      actorName: admin.fullName,
      action: 'admin.event_cancelled',
      targetType: 'event',
      targetId: id.toString(),
      ipAddress: extractClientIp(req),
    );
    return jsonOk({'message': 'Đã hủy sự kiện này (lịch cố định không bị ảnh hưởng).'});
  }

  Future<Response> _handleAdminRemoveRegistration(Request req, String idStr) async {
    final admin = _requireAdmin(req);
    final eventId = int.tryParse(idStr);
    if (eventId == null) throw ApiError(400, 'Mã sự kiện không hợp lệ.');
    final body = await readJsonBody(req);
    final regId = reqInt(body, 'registration_id', 'Mã đăng ký', min: 1);

    appDb.db.execute(
      "UPDATE event_registrations SET status = 'cancelled', updated_at = ? WHERE id = ? AND event_id = ?",
      [AppDatabase.nowIso(), regId, eventId],
    );
    appDb.logAudit(
      actorMemberId: admin.memberId,
      actorName: admin.fullName,
      action: 'admin.registration_removed',
      targetType: 'event',
      targetId: eventId.toString(),
      details: {'registration_id': regId},
      ipAddress: extractClientIp(req),
    );
    return jsonOk({
      'event': queries.getEventDetail(eventId, currentMemberId: admin.memberId),
      'message': 'Đã xóa người tham gia khỏi danh sách.',
    });
  }

  // ---- Members & Labels ----

  Response _handleAdminListMembers(Request req) {
    _requireAdmin(req);
    final labelId = int.tryParse(req.url.queryParameters['label_id'] ?? '');
    return jsonOk({'members': queries.listProfiles(includeInactive: true, labelId: labelId)});
  }

  Future<Response> _handleAdminCreateMember(Request req) async {
    final admin = _requireAdmin(req);
    final body = await readJsonBody(req);
    final fullName = reqString(body, 'full_name', 'họ và tên', maxLen: 100);
    final nickname = optString(body, 'nickname', maxLen: 60);
    final email = optString(body, 'email', maxLen: 120);
    final phone = optString(body, 'phone', maxLen: 30);
    final department = optString(body, 'department', fallback: 'Bộ phận Giải pháp Bảo hiểm', maxLen: 120);
    final avatarId = optString(body, 'avatar_id', fallback: kValidAvatarIds.first);
    if (!kValidAvatarIds.contains(avatarId)) {
      throw ApiError(400, 'Avatar không hợp lệ.');
    }
    final gender = optString(body, 'gender', fallback: 'male');
    if (!['male', 'female', 'other'].contains(gender)) {
      throw ApiError(400, 'Giới tính không hợp lệ.');
    }
    final birthYear = _parseOptionalBirthYear(body['birth_year']);
    final canSelfEdit = body['can_self_edit'] == true ? 1 : 0;
    final role = optString(body, 'role', fallback: 'member');
    if (role != 'admin' && role != 'member') {
      throw ApiError(400, 'Vai trò chỉ nhận admin hoặc member.');
    }
    final pin = optString(body, 'pin');
    String? pinHash;
    int pinEnabled = 0;
    if (role == 'admin' && email.isEmpty) {
      throw ApiError(400, 'Tài khoản Admin cần có Email để đăng nhập qua Supabase Magic Link.');
    }
    if (pin.isNotEmpty) {
      if (!PinHasher.isValidPinFormat(pin)) {
        throw ApiError(400, 'Mã PIN phải gồm 4 đến 6 chữ số.');
      }
      pinHash = PinHasher.hashPin(pin);
      pinEnabled = 1;
    }

    final labelIds = (body['label_ids'] is List)
        ? (body['label_ids'] as List).map((e) => int.tryParse(e.toString())).whereType<int>().toList()
        : <int>[];

    final now = AppDatabase.nowIso();
    final id = appDb.inTransaction(() {
      appDb.db.execute(
        '''
        INSERT INTO members
        (full_name, nickname, email, phone, department, avatar_id, gender, birth_year, can_self_edit, role, pin_hash, pin_enabled, is_active, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
        ''',
        [fullName, nickname, email, phone, department, avatarId, gender, birthYear, canSelfEdit, role, pinHash, pinEnabled, now, now],
      );
      final newId = appDb.db.lastInsertRowId;
      for (final lid in labelIds) {
        appDb.db.execute(
          'INSERT OR IGNORE INTO member_label_assignments (member_id, label_id, assigned_at) VALUES (?, ?, ?)',
          [newId, lid, now],
        );
      }
      appDb.logAudit(
        actorMemberId: admin.memberId,
        actorName: admin.fullName,
        action: 'admin.member_created',
        targetType: 'member',
        targetId: newId.toString(),
        details: {'full_name': fullName, 'role': role},
        ipAddress: extractClientIp(req),
      );
      return newId;
    });

    return jsonOk({'id': id, 'message': 'Đã thêm thành viên "$fullName".'}, statusCode: 201);
  }

  Future<Response> _handleAdminUpdateMember(Request req, String idStr) async {
    final admin = _requireAdmin(req);
    final id = int.tryParse(idStr);
    if (id == null) throw ApiError(400, 'Mã thành viên không hợp lệ.');
    final body = await readJsonBody(req);

    final existing = appDb.db.select('SELECT * FROM members WHERE id = ?', [id]);
    if (existing.isEmpty) throw ApiError(404, 'Không tìm thấy thành viên.');

    final fullName = reqString(body, 'full_name', 'họ và tên', maxLen: 100);
    final nickname = optString(body, 'nickname', maxLen: 60);
    final email = optString(body, 'email', maxLen: 120);
    final phone = optString(body, 'phone', maxLen: 30);
    final department = optString(body, 'department', fallback: 'Bộ phận Giải pháp Bảo hiểm', maxLen: 120);
    final avatarId = optString(body, 'avatar_id', fallback: existing.first['avatar_id'] as String);
    if (!kValidAvatarIds.contains(avatarId)) throw ApiError(400, 'Avatar không hợp lệ.');
    final gender = optString(body, 'gender', fallback: (existing.first['gender'] as String?) ?? 'male');
    if (!['male', 'female', 'other'].contains(gender)) throw ApiError(400, 'Giới tính không hợp lệ.');
    final birthYear = body.containsKey('birth_year')
        ? _parseOptionalBirthYear(body['birth_year'])
        : existing.first['birth_year'] as int?;
    final canSelfEdit = body.containsKey('can_self_edit')
        ? (body['can_self_edit'] == true ? 1 : 0)
        : (existing.first['can_self_edit'] as int? ?? 0);

    final role = optString(body, 'role', fallback: existing.first['role'] as String);
    if (role != 'admin' && role != 'member') throw ApiError(400, 'Vai trò không hợp lệ.');
    final isActive = body['is_active'] == false ? 0 : 1;

    if (id == admin.memberId && (role != 'admin' || isActive == 0)) {
      throw ApiError(400, 'Không thể tự hạ quyền hoặc tự khóa chính tài khoản Admin đang sử dụng.');
    }

    if (role == 'admin' && email.isEmpty) {
      throw ApiError(400, 'Tài khoản Admin cần có Email để đăng nhập qua Supabase Magic Link.');
    }

    String? newPinHash = existing.first['pin_hash'] as String?;
    int newPinEnabled = existing.first['pin_enabled'] as int;
    final suppliedPin = optString(body, 'pin');
    if (suppliedPin.isNotEmpty) {
      if (!PinHasher.isValidPinFormat(suppliedPin)) {
        throw ApiError(400, 'Mã PIN phải gồm 4 đến 6 chữ số.');
      }
      newPinHash = PinHasher.hashPin(suppliedPin);
      newPinEnabled = 1;
    }

    final labelIds = (body['label_ids'] is List)
        ? (body['label_ids'] as List).map((e) => int.tryParse(e.toString())).whereType<int>().toList()
        : null;

    final now = AppDatabase.nowIso();
    appDb.inTransaction(() {
      appDb.db.execute(
        '''
        UPDATE members
        SET full_name = ?, nickname = ?, email = ?, phone = ?, department = ?,
            avatar_id = ?, gender = ?, birth_year = ?, can_self_edit = ?, role = ?, pin_hash = ?, pin_enabled = ?, is_active = ?, updated_at = ?
        WHERE id = ?
        ''',
        [fullName, nickname, email, phone, department, avatarId, gender, birthYear, canSelfEdit, role, newPinHash, newPinEnabled, isActive, now, id],
      );

      if (labelIds != null) {
        appDb.db.execute('DELETE FROM member_label_assignments WHERE member_id = ?', [id]);
        for (final lid in labelIds) {
          appDb.db.execute(
            'INSERT OR IGNORE INTO member_label_assignments (member_id, label_id, assigned_at) VALUES (?, ?, ?)',
            [id, lid, now],
          );
        }
      }

      if (isActive == 0) {
        authService.revokeAllSessionsForMember(id);
      }

      appDb.logAudit(
        actorMemberId: admin.memberId,
        actorName: admin.fullName,
        action: 'admin.member_updated',
        targetType: 'member',
        targetId: id.toString(),
        details: {'full_name': fullName, 'role': role, 'is_active': isActive == 1},
        ipAddress: extractClientIp(req),
      );
    });

    return jsonOk({'message': 'Đã cập nhật thông tin thành viên "$fullName".'});
  }

  Future<Response> _handleAdminDeleteMember(Request req, String idStr) async {
    final admin = _requireAdmin(req);
    final id = int.tryParse(idStr);
    if (id == null) throw ApiError(400, 'Mã thành viên không hợp lệ.');
    if (id == admin.memberId) {
      throw ApiError(400, 'Không thể tự xóa chính tài khoản Admin đang đăng nhập.');
    }

    final rows = appDb.db.select('SELECT id, full_name, email, role, is_active FROM members WHERE id = ?', [id]);
    if (rows.isEmpty) throw ApiError(404, 'Không tìm thấy thành viên cần xóa.');
    final target = rows.first;
    final fullName = target['full_name'] as String;

    if (target['role'] == 'admin' && target['is_active'] == 1) {
      final adminCount = appDb.db
          .select("SELECT COUNT(*) AS c FROM members WHERE role = 'admin' AND is_active = 1")
          .first['c'] as int;
      if (adminCount <= 1) {
        throw ApiError(400, 'Không thể xóa Admin cuối cùng của câu lạc bộ.');
      }
    }

    appDb.inTransaction(() {
      authService.revokeAllSessionsForMember(id);
      appDb.db.execute('DELETE FROM members WHERE id = ?', [id]);
      appDb.logAudit(
        actorMemberId: admin.memberId,
        actorName: admin.fullName,
        action: 'admin.member_deleted',
        targetType: 'member',
        targetId: '$id',
        details: {'full_name': fullName, 'email': target['email'] ?? ''},
        ipAddress: extractClientIp(req),
      );
    });

    return jsonOk({'message': 'Đã xóa thành viên "$fullName" khỏi câu lạc bộ.'});
  }

  Future<Response> _handleAdminResetMemberPin(Request req, String idStr) async {
    final admin = _requireAdmin(req);
    final id = int.tryParse(idStr);
    if (id == null) throw ApiError(400, 'Mã thành viên không hợp lệ.');
    final body = await readJsonBody(req);
    final newPin = optString(body, 'new_pin');
    final clearPin = body['clear_pin'] == true;

    final rows = appDb.db.select('SELECT full_name, role FROM members WHERE id = ?', [id]);
    if (rows.isEmpty) throw ApiError(404, 'Không tìm thấy thành viên.');
    final isTargetAdmin = rows.first['role'] == 'admin';

    if (clearPin) {
      if (isTargetAdmin) {
        throw ApiError(400, 'Không thể xóa PIN của tài khoản Admin, hãy đặt PIN mới.');
      }
      appDb.db.execute(
        'UPDATE members SET pin_hash = NULL, pin_enabled = 0, updated_at = ? WHERE id = ?',
        [AppDatabase.nowIso(), id],
      );
    } else {
      if (!PinHasher.isValidPinFormat(newPin)) {
        throw ApiError(400, 'Mã PIN mới phải gồm 4 đến 6 chữ số.');
      }
      appDb.db.execute(
        'UPDATE members SET pin_hash = ?, pin_enabled = 1, updated_at = ? WHERE id = ?',
        [PinHasher.hashPin(newPin), AppDatabase.nowIso(), id],
      );
    }
    appDb.db.execute('DELETE FROM pin_attempts WHERE member_id = ?', [id]);
    authService.revokeAllSessionsForMember(id);

    appDb.logAudit(
      actorMemberId: admin.memberId,
      actorName: admin.fullName,
      action: 'admin.member_pin_reset',
      targetType: 'member',
      targetId: id.toString(),
      details: {'cleared': clearPin, 'target_name': rows.first['full_name']},
      ipAddress: extractClientIp(req),
    );
    return jsonOk({'message': clearPin ? 'Đã gỡ PIN bảo vệ cho thành viên.' : 'Đã đặt lại mã PIN mới cho thành viên.'});
  }

  Response _handleAdminListProfileEditRequests(Request req) {
    _requireAdmin(req);
    final rows = appDb.db.select('''
      SELECT per.*,
             m.full_name AS current_full_name, m.nickname AS current_nickname,
             m.gender AS current_gender, m.birth_year AS current_birth_year,
             m.department AS current_department, m.avatar_id AS current_avatar_id,
             m.can_self_edit AS current_can_self_edit,
             rb.full_name AS reviewed_by_name
      FROM profile_edit_requests per
      JOIN members m ON m.id = per.member_id
      LEFT JOIN members rb ON rb.id = per.reviewed_by_member_id
      ORDER BY CASE WHEN per.status = 'pending' THEN 0 ELSE 1 END, per.id DESC
      LIMIT 100
    ''').map((r) => Map<String, Object?>.from(r)).toList();
    return jsonOk({'requests': rows});
  }

  Future<Response> _handleAdminReviewProfileEditRequest(Request req, String idStr) async {
    final admin = _requireAdmin(req);
    final reqId = int.tryParse(idStr);
    if (reqId == null) throw ApiError(400, 'Mã yêu cầu không hợp lệ.');
    final body = await readJsonBody(req);

    final action = reqString(body, 'action', 'Hành động duyệt');
    if (action != 'approve' && action != 'reject') {
      throw ApiError(400, 'Hành động chỉ nhận approve hoặc reject.');
    }
    final reviewNote = optString(body, 'review_note', maxLen: 400);
    final grantSelfEdit = body['grant_self_edit'] == true;

    final rows = appDb.db.select('SELECT * FROM profile_edit_requests WHERE id = ?', [reqId]);
    if (rows.isEmpty) throw ApiError(404, 'Không tìm thấy yêu cầu chỉnh sửa.');
    final r = rows.first;
    if (r['status'] != 'pending') {
      throw ApiError(409, 'Yêu cầu này đã được xử lý trước đó.');
    }

    final now = AppDatabase.nowIso();
    final memberId = r['member_id'] as int;

    appDb.inTransaction(() {
      if (action == 'approve') {
        appDb.db.execute(
          '''
          UPDATE members
          SET full_name = ?, nickname = ?, gender = ?, birth_year = ?,
              department = ?, phone = ?, email = ?, avatar_id = ?,
              can_self_edit = CASE WHEN ? = 1 THEN 1 ELSE can_self_edit END,
              updated_at = ?
          WHERE id = ?
          ''',
          [
            r['proposed_full_name'],
            r['proposed_nickname'],
            r['proposed_gender'],
            r['proposed_birth_year'],
            r['proposed_department'],
            r['proposed_phone'],
            r['proposed_email'],
            r['proposed_avatar_id'],
            grantSelfEdit ? 1 : 0,
            now,
            memberId,
          ],
        );
      }

      appDb.db.execute(
        '''
        UPDATE profile_edit_requests
        SET status = ?, reviewed_by_member_id = ?, reviewed_at = ?, review_note = ?
        WHERE id = ?
        ''',
        [action == 'approve' ? 'approved' : 'rejected', admin.memberId, now, reviewNote, reqId],
      );

      appDb.logAudit(
        actorMemberId: admin.memberId,
        actorName: admin.fullName,
        action: action == 'approve' ? 'admin.profile_edit_approved' : 'admin.profile_edit_rejected',
        targetType: 'profile_edit_request',
        targetId: reqId.toString(),
        details: {'member_id': memberId, 'grant_self_edit': grantSelfEdit, 'review_note': reviewNote},
        ipAddress: extractClientIp(req),
      );
    });

    return jsonOk({
      'message': action == 'approve'
          ? (grantSelfEdit
              ? 'Đã duyệt cập nhật thông tin và mở quyền tự chỉnh sửa cho thành viên!'
              : 'Đã duyệt và áp dụng thông tin mới cho thành viên!')
          : 'Đã từ chối yêu cầu chỉnh sửa.',
    });
  }

  Response _handleAdminListLabels(Request req) {
    _requireAdmin(req);
    return jsonOk({'labels': queries.listLabels()});
  }

  Future<Response> _handleAdminCreateLabel(Request req) async {
    final admin = _requireAdmin(req);
    final body = await readJsonBody(req);
    final name = reqString(body, 'name', 'tên nhãn', maxLen: 50);
    final color = optString(body, 'color', fallback: '#10b981', maxLen: 20);
    final description = optString(body, 'description', maxLen: 200);

    try {
      appDb.db.execute(
        'INSERT INTO member_labels (name, color, description, is_system, created_at) VALUES (?, ?, ?, 0, ?)',
        [name, color, description, AppDatabase.nowIso()],
      );
    } catch (_) {
      throw ApiError(409, 'Nhãn "$name" đã tồn tại.');
    }
    final id = appDb.db.lastInsertRowId;
    appDb.logAudit(
      actorMemberId: admin.memberId,
      actorName: admin.fullName,
      action: 'admin.label_created',
      targetType: 'member_label',
      targetId: id.toString(),
      details: {'name': name},
      ipAddress: extractClientIp(req),
    );
    return jsonOk({'id': id, 'labels': queries.listLabels(), 'message': 'Đã thêm nhãn "$name".'}, statusCode: 201);
  }

  Future<Response> _handleAdminUpdateLabel(Request req, String idStr) async {
    final admin = _requireAdmin(req);
    final id = int.tryParse(idStr);
    if (id == null) throw ApiError(400, 'Mã nhãn không hợp lệ.');
    final body = await readJsonBody(req);
    final name = reqString(body, 'name', 'tên nhãn', maxLen: 50);
    final color = optString(body, 'color', fallback: '#10b981', maxLen: 20);
    final description = optString(body, 'description', maxLen: 200);

    appDb.db.execute(
      'UPDATE member_labels SET name = ?, color = ?, description = ? WHERE id = ?',
      [name, color, description, id],
    );
    appDb.logAudit(
      actorMemberId: admin.memberId,
      actorName: admin.fullName,
      action: 'admin.label_updated',
      targetType: 'member_label',
      targetId: id.toString(),
      details: {'name': name},
      ipAddress: extractClientIp(req),
    );
    return jsonOk({'labels': queries.listLabels(), 'message': 'Đã cập nhật nhãn "$name".'});
  }

  Response _handleAdminDeleteLabel(Request req, String idStr) {
    final admin = _requireAdmin(req);
    final id = int.tryParse(idStr);
    if (id == null) throw ApiError(400, 'Mã nhãn không hợp lệ.');
    final rows = appDb.db.select('SELECT is_system, name FROM member_labels WHERE id = ?', [id]);
    if (rows.isEmpty) throw ApiError(404, 'Không tìm thấy nhãn.');
    if ((rows.first['is_system'] as int) == 1) {
      throw ApiError(400, 'Không thể xóa nhãn mặc định của hệ thống.');
    }
    appDb.db.execute('DELETE FROM member_labels WHERE id = ?', [id]);
    appDb.logAudit(
      actorMemberId: admin.memberId,
      actorName: admin.fullName,
      action: 'admin.label_deleted',
      targetType: 'member_label',
      targetId: id.toString(),
      details: {'name': rows.first['name']},
      ipAddress: extractClientIp(req),
    );
    return jsonOk({'labels': queries.listLabels(), 'message': 'Đã xóa nhãn.'});
  }

  // ---- Guest Registration Logs & Promote ----

  Response _handleAdminGuestLogs(Request req) {
    _requireAdmin(req);
    final rows = appDb.db.select('''
      SELECT gl.*, e.title AS event_title, e.event_date,
             pm.full_name AS promoted_member_name,
             (SELECT COUNT(*) FROM guest_registration_logs gl2 WHERE gl2.guest_name_normalized = gl.guest_name_normalized) AS visit_count
      FROM guest_registration_logs gl
      JOIN events e ON e.id = gl.event_id
      LEFT JOIN members pm ON pm.id = gl.promoted_member_id
      ORDER BY gl.created_at DESC
      LIMIT 150
    ''').map((r) => Map<String, Object?>.from(r)).toList();
    return jsonOk({'logs': rows});
  }

  Future<Response> _handleAdminPromoteGuest(Request req, String idStr) async {
    final admin = _requireAdmin(req);
    final logId = int.tryParse(idStr);
    if (logId == null) throw ApiError(400, 'Mã log khách mời không hợp lệ.');
    final body = await readJsonBody(req);

    final logRows = appDb.db.select('SELECT * FROM guest_registration_logs WHERE id = ?', [logId]);
    if (logRows.isEmpty) throw ApiError(404, 'Không tìm thấy log khách mời.');
    final log = logRows.first;
    if (log['promoted_member_id'] != null) {
      throw ApiError(409, 'Khách mời này đã được thêm vào danh sách thành viên trước đó.');
    }

    final guestName = optString(body, 'full_name', fallback: log['guest_name'] as String, maxLen: 100);
    final guestGender = optString(body, 'gender', fallback: (log['guest_gender'] as String?) ?? 'male');
    final avatarId = optString(body, 'avatar_id', fallback: (log['guest_avatar_id'] as String?) ?? 'duck-paddle');
    final labelIds = (body['label_ids'] is List)
        ? (body['label_ids'] as List).map((e) => int.tryParse(e.toString())).whereType<int>().toList()
        : <int>[];

    final now = AppDatabase.nowIso();
    final newMemberId = appDb.inTransaction(() {
      appDb.db.execute(
        '''
        INSERT INTO members
        (full_name, nickname, department, avatar_id, gender, role, pin_enabled, is_active, created_at, updated_at)
        VALUES (?, ?, 'Bộ phận Giải pháp Bảo hiểm', ?, ?, 'member', 0, 1, ?, ?)
        ''',
        [guestName, guestName.split(' ').last, avatarId, guestGender, now, now],
      );
      final mid = appDb.db.lastInsertRowId;

      if (labelIds.isNotEmpty) {
        for (final lid in labelIds) {
          appDb.db.execute(
            'INSERT OR IGNORE INTO member_label_assignments (member_id, label_id, assigned_at) VALUES (?, ?, ?)',
            [mid, lid, now],
          );
        }
      } else {
        // Default to "Tham gia xé vé" if exists
        final defaultLabel = appDb.db.select("SELECT id FROM member_labels WHERE name = 'Tham gia xé vé' LIMIT 1");
        if (defaultLabel.isNotEmpty) {
          appDb.db.execute(
            'INSERT OR IGNORE INTO member_label_assignments (member_id, label_id, assigned_at) VALUES (?, ?, ?)',
            [mid, defaultLabel.first['id'], now],
          );
        }
      }

      // Mark all logs with same normalized guest name as promoted
      appDb.db.execute(
        '''
        UPDATE guest_registration_logs
        SET promoted_member_id = ?, promoted_at = ?
        WHERE guest_name_normalized = ? AND promoted_member_id IS NULL
        ''',
        [mid, now, log['guest_name_normalized']],
      );

      appDb.logAudit(
        actorMemberId: admin.memberId,
        actorName: admin.fullName,
        action: 'admin.guest_promoted',
        targetType: 'member',
        targetId: mid.toString(),
        details: {'guest_name': guestName, 'from_log_id': logId},
        ipAddress: extractClientIp(req),
      );
      return mid;
    });

    return jsonOk({
      'member_id': newMemberId,
      'message': 'Đã thêm khách mời "$guestName" vào danh sách thành viên chọn nhanh!',
    });
  }

  // ---- Finance Admin ----

  Future<Response> _handleAdminCreateTransaction(Request req) async {
    final admin = _requireAdmin(req);
    final body = await readJsonBody(req);

    final type = reqString(body, 'type', 'Loại giao dịch');
    if (type != 'fund_income' && type != 'fund_expense') {
      throw ApiError(400, 'Loại giao dịch quỹ phải là fund_income (Thu quỹ) hoặc fund_expense (Chi quỹ).');
    }
    final amount = reqInt(body, 'amount', 'Số tiền', min: 1000, max: 500000000);
    final description = reqString(body, 'description', 'Nội dung giao dịch', maxLen: 240);
    final txDate = optString(body, 'transaction_date', fallback: AppDatabase.formatDate(DateTime.now()));
    if (!isValidIsoDate(txDate)) throw ApiError(400, 'Ngày giao dịch không hợp lệ.');
    final memberId = body['member_id'] != null && body['member_id'].toString().isNotEmpty
        ? int.tryParse(body['member_id'].toString())
        : null;
    final note = optString(body, 'note', maxLen: 500);

    String? receiptFileId;
    final receiptBase64 = body['receipt_base64']?.toString().trim() ?? '';
    if (receiptBase64.isNotEmpty) {
      final saved = mediaService.saveBase64Image(
        base64Data: receiptBase64,
        originalName: optString(body, 'receipt_name', fallback: 'chung-tu.jpg'),
        purpose: 'receipt',
        uploadedByMemberId: admin.memberId,
      );
      receiptFileId = saved.id;
    }

    final now = AppDatabase.nowIso();
    final txId = appDb.inTransaction(() {
      appDb.db.execute(
        '''
        INSERT INTO transactions
        (type, amount, description, transaction_date, member_id, created_by_member_id, status, note, receipt_file_id, reviewed_by_member_id, reviewed_at, review_note, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, 'confirmed', ?, ?, ?, ?, 'Admin tạo trực tiếp', ?, ?)
        ''',
        [type, amount, description, txDate, memberId, admin.memberId, note, receiptFileId, admin.memberId, now, now, now],
      );
      final id = appDb.db.lastInsertRowId;

      appDb.db.execute(
        '''
        INSERT INTO transaction_history
        (transaction_id, action, actor_member_id, actor_name, old_status, new_status, note, created_at)
        VALUES (?, 'created', ?, ?, '', 'confirmed', ?, ?)
        ''',
        [id, admin.memberId, admin.fullName, 'Admin ghi nhận giao dịch quỹ', now],
      );

      appDb.logAudit(
        actorMemberId: admin.memberId,
        actorName: admin.fullName,
        action: 'admin.transaction_created',
        targetType: 'transaction',
        targetId: id.toString(),
        details: {'type': type, 'amount': amount, 'description': description},
        ipAddress: extractClientIp(req),
      );
      return id;
    });

    return jsonOk({'id': txId, 'message': 'Đã ghi nhận giao dịch quỹ thành công.'}, statusCode: 201);
  }

  Future<Response> _handleAdminReviewTransaction(Request req, String idStr) async {
    final admin = _requireAdmin(req);
    final id = int.tryParse(idStr);
    if (id == null) throw ApiError(400, 'Mã giao dịch không hợp lệ.');
    final body = await readJsonBody(req);

    final action = reqString(body, 'action', 'Hành động duyệt');
    if (action != 'confirm' && action != 'reject') {
      throw ApiError(400, 'Hành động chỉ nhận confirm hoặc reject.');
    }
    final reviewNote = optString(body, 'review_note', maxLen: 400);
    final convertToFundExpense = body['convert_to_fund_expense'] == true;

    final rows = appDb.db.select('SELECT * FROM transactions WHERE id = ?', [id]);
    if (rows.isEmpty) throw ApiError(404, 'Không tìm thấy giao dịch.');
    final tx = rows.first;
    final oldStatus = tx['status'] as String;
    final oldType = tx['type'] as String;

    if (oldStatus == 'confirmed' && action == 'confirm') {
      throw ApiError(409, 'Giao dịch này đã được xác nhận trước đó.');
    }

    final newStatus = action == 'confirm' ? 'confirmed' : 'rejected';
    final newType = (action == 'confirm' && oldType == 'personal_expense' && convertToFundExpense)
        ? 'fund_expense'
        : oldType;
    final now = AppDatabase.nowIso();

    appDb.inTransaction(() {
      appDb.db.execute(
        '''
        UPDATE transactions
        SET type = ?, status = ?, reviewed_by_member_id = ?, reviewed_at = ?, review_note = ?, updated_at = ?
        WHERE id = ?
        ''',
        [newType, newStatus, admin.memberId, now, reviewNote, now, id],
      );

      appDb.db.execute(
        '''
        INSERT INTO transaction_history
        (transaction_id, action, actor_member_id, actor_name, old_status, new_status, note, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        ''',
        [
          id,
          action == 'confirm' ? 'confirmed' : 'rejected',
          admin.memberId,
          admin.fullName,
          oldStatus,
          newStatus,
          reviewNote.isNotEmpty
              ? reviewNote
              : (newType != oldType ? 'Admin xác nhận và tính vào khoản chi quỹ chung' : 'Admin xử lý giao dịch'),
          now,
        ],
      );

      appDb.logAudit(
        actorMemberId: admin.memberId,
        actorName: admin.fullName,
        action: action == 'confirm' ? 'admin.transaction_confirmed' : 'admin.transaction_rejected',
        targetType: 'transaction',
        targetId: id.toString(),
        details: {'old_status': oldStatus, 'new_status': newStatus, 'new_type': newType, 'review_note': reviewNote},
        ipAddress: extractClientIp(req),
      );
    });

    return jsonOk({
      'message': action == 'confirm' ? 'Đã xác nhận giao dịch thành công.' : 'Đã từ chối giao dịch.',
    });
  }

  // ---- Admin Fund Collections (Khoản phải thu) ----

  Response _handleAdminListCollections(Request req) {
    _requireAdmin(req);
    return jsonOk({'collections': queries.listFundCollections()});
  }

  Map<int, int> _parseCollectionMemberAmounts(
    Map<String, dynamic> body, {
    int? fallbackAmount,
    required bool requireNonEmpty,
  }) {
    final result = <int, int>{};

    final rawItems = body['items'];
    if (rawItems is List) {
      for (final entry in rawItems) {
        if (entry is! Map) {
          throw ApiError(400, 'Định dạng danh sách khoản thu từng thành viên không hợp lệ.');
        }
        final mid = int.tryParse((entry['member_id'] ?? '').toString());
        final amt = int.tryParse((entry['amount'] ?? '').toString());
        if (mid == null || mid < 1) {
          throw ApiError(400, 'Mã thành viên trong khoản thu không hợp lệ.');
        }
        if (amt == null || amt < 1000 || amt > 500000000) {
          throw ApiError(400, 'Số tiền từng thành viên phải từ 1.000 đến 500.000.000 VNĐ.');
        }
        result[mid] = amt;
      }
      if (requireNonEmpty && result.isEmpty) {
        throw ApiError(400, 'Vui lòng chọn ít nhất 1 thành viên cần thu quỹ.');
      }
      return result;
    }

    final rawMemberIds = body['member_ids'];
    if (rawMemberIds is List) {
      final memberIds = rawMemberIds
          .map((e) => int.tryParse(e.toString()))
          .whereType<int>()
          .where((id) => id >= 1)
          .toSet()
          .toList();
      if (requireNonEmpty && memberIds.isEmpty) {
        throw ApiError(400, 'Vui lòng tick chọn ít nhất 1 thành viên cần thu quỹ.');
      }
      if (memberIds.isNotEmpty) {
        final amt = fallbackAmount ??
            reqInt(body, 'amount_per_member', 'Số tiền mỗi thành viên', min: 1000, max: 500000000);
        for (final mid in memberIds) {
          result[mid] = amt;
        }
      }
      return result;
    }

    if (requireNonEmpty) {
      throw ApiError(400, 'Vui lòng tick chọn ít nhất 1 thành viên cần thu quỹ.');
    }
    return result;
  }

  Future<Response> _handleAdminCreateCollection(Request req) async {
    final admin = _requireAdmin(req);
    final body = await readJsonBody(req);

    final title = reqString(body, 'title', 'tên khoản cần thu', maxLen: 180);
    final dueDate = optString(body, 'due_date', maxLen: 20);
    if (dueDate.isNotEmpty && !isValidIsoDate(dueDate)) {
      throw ApiError(400, 'Hạn thanh toán không hợp lệ (YYYY-MM-DD).');
    }
    final note = optString(body, 'note', maxLen: 500);

    final rawDefaultAmount = int.tryParse((body['amount_per_member'] ?? '').toString());
    final memberAmounts = _parseCollectionMemberAmounts(
      body,
      fallbackAmount: (rawDefaultAmount != null && rawDefaultAmount >= 1000) ? rawDefaultAmount : null,
      requireNonEmpty: true,
    );

    final totalExpected = memberAmounts.values.fold<int>(0, (a, b) => a + b);
    final storedAmountPerMember = (rawDefaultAmount != null && rawDefaultAmount >= 1000 && rawDefaultAmount <= 500000000)
        ? rawDefaultAmount
        : (totalExpected / memberAmounts.length).round().clamp(1000, 500000000);

    final now = AppDatabase.nowIso();
    final colId = appDb.inTransaction(() {
      appDb.db.execute(
        '''
        INSERT INTO fund_collections
        (title, amount_per_member, due_date, note, status, created_by_member_id, created_at, updated_at)
        VALUES (?, ?, ?, ?, 'open', ?, ?, ?)
        ''',
        [title, storedAmountPerMember, dueDate, note, admin.memberId, now, now],
      );
      final id = appDb.db.lastInsertRowId;

      for (final entry in memberAmounts.entries) {
        appDb.db.execute(
          '''
          INSERT OR IGNORE INTO fund_collection_items
          (collection_id, member_id, amount, status, created_at)
          VALUES (?, ?, ?, 'unpaid', ?)
          ''',
          [id, entry.key, entry.value, now],
        );
      }

      appDb.logAudit(
        actorMemberId: admin.memberId,
        actorName: admin.fullName,
        action: 'admin.collection_created',
        targetType: 'fund_collection',
        targetId: id.toString(),
        details: {
          'title': title,
          'amount_per_member': storedAmountPerMember,
          'expected_amount': totalExpected,
          'member_count': memberAmounts.length,
        },
        ipAddress: extractClientIp(req),
      );
      return id;
    });

    return jsonOk(
      {
        'id': colId,
        'message': 'Đã tạo khoản cần thu "$title" cho ${memberAmounts.length} thành viên!',
      },
      statusCode: 201,
    );
  }

  Future<Response> _handleAdminUpdateCollection(Request req, String idStr) async {
    final admin = _requireAdmin(req);
    final id = int.tryParse(idStr);
    if (id == null) throw ApiError(400, 'Mã khoản thu không hợp lệ.');
    final body = await readJsonBody(req);

    final existing = appDb.db.select('SELECT * FROM fund_collections WHERE id = ?', [id]);
    if (existing.isEmpty) throw ApiError(404, 'Không tìm thấy khoản cần thu.');
    final col = existing.first;

    final title = optString(body, 'title', fallback: col['title'] as String, maxLen: 180);
    final dueDate = body.containsKey('due_date') ? optString(body, 'due_date', maxLen: 20) : col['due_date'] as String;
    if (dueDate.isNotEmpty && !isValidIsoDate(dueDate)) {
      throw ApiError(400, 'Hạn thanh toán không hợp lệ (YYYY-MM-DD).');
    }
    final note = body.containsKey('note') ? optString(body, 'note', maxLen: 500) : col['note'] as String;
    final status = optString(body, 'status', fallback: col['status'] as String);
    if (status != 'open' && status != 'closed') {
      throw ApiError(400, 'Trạng thái khoản thu không hợp lệ.');
    }

    final rawDefaultAmount = int.tryParse((body['amount_per_member'] ?? '').toString());
    final hasMemberSync = body['items'] is List || body['member_ids'] is List;
    final memberAmounts = hasMemberSync
        ? _parseCollectionMemberAmounts(
            body,
            fallbackAmount: (rawDefaultAmount != null && rawDefaultAmount >= 1000)
                ? rawDefaultAmount
                : col['amount_per_member'] as int,
            requireNonEmpty: true,
          )
        : const <int, int>{};

    var storedAmountPerMember = col['amount_per_member'] as int;
    if (rawDefaultAmount != null && rawDefaultAmount >= 1000 && rawDefaultAmount <= 500000000) {
      storedAmountPerMember = rawDefaultAmount;
    } else if (memberAmounts.isNotEmpty) {
      final avg = (memberAmounts.values.fold<int>(0, (a, b) => a + b) / memberAmounts.length).round();
      storedAmountPerMember = avg.clamp(1000, 500000000);
    }

    final now = AppDatabase.nowIso();
    appDb.inTransaction(() {
      appDb.db.execute(
        '''
        UPDATE fund_collections
        SET title = ?, amount_per_member = ?, due_date = ?, note = ?, status = ?, updated_at = ?
        WHERE id = ?
        ''',
        [title, storedAmountPerMember, dueDate, note, status, now, id],
      );

      if (hasMemberSync) {
        final existingItems = appDb.db.select(
          'SELECT id, member_id, status FROM fund_collection_items WHERE collection_id = ?',
          [id],
        );
        final byMemberId = <int, Map<String, Object?>>{
          for (final it in existingItems) it['member_id'] as int: Map<String, Object?>.from(it),
        };

        for (final entry in memberAmounts.entries) {
          final mid = entry.key;
          final amt = entry.value;
          final cur = byMemberId[mid];
          if (cur == null) {
            appDb.db.execute(
              '''
              INSERT INTO fund_collection_items
              (collection_id, member_id, amount, status, created_at)
              VALUES (?, ?, ?, 'unpaid', ?)
              ''',
              [id, mid, amt, now],
            );
          } else if (cur['status'] == 'unpaid') {
            appDb.db.execute(
              'UPDATE fund_collection_items SET amount = ? WHERE id = ?',
              [amt, cur['id']],
            );
          }
        }

        // Remove only UNPAID items that were unchecked
        for (final it in existingItems) {
          final mid = it['member_id'] as int;
          if (it['status'] == 'unpaid' && !memberAmounts.containsKey(mid)) {
            appDb.db.execute('DELETE FROM fund_collection_items WHERE id = ?', [it['id']]);
          }
        }
      }

      appDb.logAudit(
        actorMemberId: admin.memberId,
        actorName: admin.fullName,
        action: 'admin.collection_updated',
        targetType: 'fund_collection',
        targetId: id.toString(),
        details: {'title': title, 'status': status, 'member_count': memberAmounts.length},
        ipAddress: extractClientIp(req),
      );
    });

    return jsonOk({'message': 'Đã cập nhật khoản thu "$title".'});
  }

  Future<Response> _handleAdminUpdateCollectionItem(Request req, String idStr, String itemIdStr) async {
    final admin = _requireAdmin(req);
    final colId = int.tryParse(idStr);
    final itemId = int.tryParse(itemIdStr);
    if (colId == null || itemId == null) throw ApiError(400, 'Mã khoản thu không hợp lệ.');

    final body = await readJsonBody(req);
    final amount = reqInt(body, 'amount', 'Số tiền cần nộp', min: 1000, max: 500000000);
    final hasNote = body.containsKey('note');
    final note = hasNote ? optString(body, 'note', maxLen: 300) : null;

    final rows = appDb.db.select(
      '''
      SELECT fci.*, m.full_name AS member_name
      FROM fund_collection_items fci
      JOIN members m ON m.id = fci.member_id
      WHERE fci.id = ? AND fci.collection_id = ?
      ''',
      [itemId, colId],
    );
    if (rows.isEmpty) throw ApiError(404, 'Không tìm thấy khoản phải thu của thành viên.');
    final item = rows.first;
    if (item['status'] == 'paid') {
      throw ApiError(
        409,
        '${item['member_name']} đã được xác nhận nộp. Hãy bấm Hoàn tác trước nếu muốn sửa số tiền.',
      );
    }

    final oldAmount = item['amount'] as int;
    appDb.inTransaction(() {
      if (hasNote) {
        appDb.db.execute(
          'UPDATE fund_collection_items SET amount = ?, note = ? WHERE id = ?',
          [amount, note, itemId],
        );
      } else {
        appDb.db.execute(
          'UPDATE fund_collection_items SET amount = ? WHERE id = ?',
          [amount, itemId],
        );
      }
      appDb.logAudit(
        actorMemberId: admin.memberId,
        actorName: admin.fullName,
        action: 'admin.due_amount_updated',
        targetType: 'fund_collection_item',
        targetId: itemId.toString(),
        details: {
          'collection_id': colId,
          'member_name': item['member_name'],
          'old_amount': oldAmount,
          'new_amount': amount,
        },
        ipAddress: extractClientIp(req),
      );
    });

    return jsonOk({
      'id': itemId,
      'amount': amount,
      'message': 'Đã cập nhật số tiền phải nộp của ${item['member_name']}.',
    });
  }

  Response _handleAdminDeleteCollection(Request req, String idStr) {
    final admin = _requireAdmin(req);
    final id = int.tryParse(idStr);
    if (id == null) throw ApiError(400, 'Mã khoản thu không hợp lệ.');

    final paidCount = appDb.db.select(
      "SELECT COUNT(*) AS c FROM fund_collection_items WHERE collection_id = ? AND status = 'paid'",
      [id],
    ).first['c'] as int;

    if (paidCount > 0) {
      appDb.db.execute(
        "UPDATE fund_collections SET status = 'closed', updated_at = ? WHERE id = ?",
        [AppDatabase.nowIso(), id],
      );
      return jsonOk({'message': 'Khoản thu đã có người nộp nên đã chuyển sang trạng thái Đã đóng (giữ nguyên số liệu thu chi).'});
    }

    appDb.db.execute('DELETE FROM fund_collections WHERE id = ?', [id]);
    appDb.logAudit(
      actorMemberId: admin.memberId,
      actorName: admin.fullName,
      action: 'admin.collection_deleted',
      targetType: 'fund_collection',
      targetId: id.toString(),
      ipAddress: extractClientIp(req),
    );
    return jsonOk({'message': 'Đã xóa khoản cần thu.'});
  }

  Future<Response> _handleAdminConfirmCollectionItem(Request req, String idStr, String itemIdStr) async {
    final admin = _requireAdmin(req);
    final colId = int.tryParse(idStr);
    final itemId = int.tryParse(itemIdStr);
    if (colId == null || itemId == null) throw ApiError(400, 'Mã khoản thu không hợp lệ.');
    final body = await readJsonBody(req);
    final note = optString(body, 'note', maxLen: 300);

    final rows = appDb.db.select(
      '''
      SELECT fci.*, fc.title AS collection_title, m.full_name AS member_name
      FROM fund_collection_items fci
      JOIN fund_collections fc ON fc.id = fci.collection_id
      JOIN members m ON m.id = fci.member_id
      WHERE fci.id = ? AND fci.collection_id = ?
      ''',
      [itemId, colId],
    );
    if (rows.isEmpty) throw ApiError(404, 'Không tìm thấy khoản phải thu của thành viên.');
    final item = rows.first;
    if (item['status'] == 'paid') {
      throw ApiError(409, '${item['member_name']} đã được xác nhận nộp khoản này rồi.');
    }

    final now = AppDatabase.nowIso();
    final today = AppDatabase.formatDate(DateTime.now());
    final amount = item['amount'] as int;
    final memberId = item['member_id'] as int;
    final memberName = item['member_name'] as String;
    final colTitle = item['collection_title'] as String;

    final txId = appDb.inTransaction(() {
      // Automatically create confirmed fund_income transaction -> reflects immediately in Official Fund Summary!
      appDb.db.execute(
        '''
        INSERT INTO transactions
        (type, amount, description, transaction_date, member_id, created_by_member_id, status, note, reviewed_by_member_id, reviewed_at, review_note, created_at, updated_at)
        VALUES ('fund_income', ?, ?, ?, ?, ?, 'confirmed', ?, ?, ?, ?, ?, ?)
        ''',
        [
          amount,
          colTitle,
          today,
          memberId,
          admin.memberId,
          note.isNotEmpty ? note : 'Thu theo khoản phải thu #$colId',
          admin.memberId,
          now,
          'Admin xác nhận đã nộp quỹ',
          now,
          now,
        ],
      );
      final newTxId = appDb.db.lastInsertRowId;

      appDb.db.execute(
        '''
        INSERT INTO transaction_history
        (transaction_id, action, actor_member_id, actor_name, old_status, new_status, note, created_at)
        VALUES (?, 'confirmed', ?, ?, 'unpaid', 'confirmed', ?, ?)
        ''',
        [newTxId, admin.memberId, admin.fullName, 'Xác nhận $memberName đã nộp "$colTitle"', now],
      );

      appDb.db.execute(
        '''
        UPDATE fund_collection_items
        SET status = 'paid', paid_at = ?, confirmed_by_member_id = ?, transaction_id = ?, note = ?
        WHERE id = ?
        ''',
        [now, admin.memberId, newTxId, note, itemId],
      );

      appDb.logAudit(
        actorMemberId: admin.memberId,
        actorName: admin.fullName,
        action: 'admin.due_confirmed',
        targetType: 'fund_collection_item',
        targetId: itemId.toString(),
        details: {'collection_id': colId, 'member_id': memberId, 'member_name': memberName, 'amount': amount, 'transaction_id': newTxId},
        ipAddress: extractClientIp(req),
      );
      return newTxId;
    });

    return jsonOk({
      'transaction_id': txId,
      'message': 'Đã xác nhận $memberName nộp quỹ và cộng vào tổng kết thu chi!',
    });
  }

  Response _handleAdminUnconfirmCollectionItem(Request req, String idStr, String itemIdStr) {
    final admin = _requireAdmin(req);
    final colId = int.tryParse(idStr);
    final itemId = int.tryParse(itemIdStr);
    if (colId == null || itemId == null) throw ApiError(400, 'Mã khoản thu không hợp lệ.');

    final rows = appDb.db.select(
      '''
      SELECT fci.*, m.full_name AS member_name
      FROM fund_collection_items fci
      JOIN members m ON m.id = fci.member_id
      WHERE fci.id = ? AND fci.collection_id = ?
      ''',
      [itemId, colId],
    );
    if (rows.isEmpty) throw ApiError(404, 'Không tìm thấy mục cần hoàn tác.');
    final item = rows.first;
    if (item['status'] != 'paid') {
      throw ApiError(409, 'Mục này đang ở trạng thái chưa nộp.');
    }

    final linkedTxId = item['transaction_id'] as int?;
    appDb.inTransaction(() {
      appDb.db.execute(
        '''
        UPDATE fund_collection_items
        SET status = 'unpaid', paid_at = NULL, confirmed_by_member_id = NULL, transaction_id = NULL
        WHERE id = ?
        ''',
        [itemId],
      );
      if (linkedTxId != null) {
        appDb.db.execute('DELETE FROM transactions WHERE id = ?', [linkedTxId]);
      }
      appDb.logAudit(
        actorMemberId: admin.memberId,
        actorName: admin.fullName,
        action: 'admin.due_unconfirmed',
        targetType: 'fund_collection_item',
        targetId: itemId.toString(),
        details: {'collection_id': colId, 'member_name': item['member_name'], 'removed_transaction_id': linkedTxId},
        ipAddress: extractClientIp(req),
      );
    });

    return jsonOk({
      'message': 'Đã hoàn tác trạng thái chưa nộp cho ${item['member_name']} và cập nhật lại số dư quỹ.',
    });
  }

  // ---- Invite Links Admin ----

  Response _handleAdminListInvites(Request req) {
    _requireAdmin(req);
    final rows = appDb.db.select('''
      SELECT il.*, e.title AS event_title, e.event_date, m.full_name AS created_by_name
      FROM invite_links il
      LEFT JOIN events e ON e.id = il.event_id
      LEFT JOIN members m ON m.id = il.created_by_member_id
      ORDER BY il.created_at DESC
      LIMIT 100
    ''').map((r) {
      final expiresAt = DateTime.tryParse(r['expires_at'] as String);
      final isExpired = expiresAt == null || expiresAt.isBefore(DateTime.now().toUtc());
      final isRevoked = r['revoked_at'] != null;
      return {
        ...Map<String, Object?>.from(r),
        'is_expired': isExpired,
        'is_revoked': isRevoked,
        'is_active': !isExpired && !isRevoked,
      };
    }).toList();
    return jsonOk({'invites': rows});
  }

  Future<Response> _handleAdminCreateInvite(Request req) async {
    final admin = _requireAdmin(req);
    final body = await readJsonBody(req);

    final title = optString(body, 'title', fallback: 'Lời mời tham gia Pickleball', maxLen: 160);
    final eventId = body['event_id'] != null && body['event_id'].toString().isNotEmpty
        ? int.tryParse(body['event_id'].toString())
        : null;
    final defaultHours = int.tryParse(appDb.getSetting('default_invite_expiry_hours') ?? '') ?? 168;
    final expiresInHours = body['expires_in_hours'] != null
        ? reqInt(body, 'expires_in_hours', 'Thời hạn liên kết (giờ)', min: 1, max: 2160)
        : defaultHours;

    final token = PinHasher.generateToken(16);
    final nowUtc = DateTime.now().toUtc();
    final expiresAt = nowUtc.add(Duration(hours: expiresInHours)).toIso8601String();

    appDb.db.execute(
      '''
      INSERT INTO invite_links (token, event_id, title, created_by_member_id, expires_at, uses_count, created_at)
      VALUES (?, ?, ?, ?, ?, 0, ?)
      ''',
      [token, eventId, title, admin.memberId, expiresAt, nowUtc.toIso8601String()],
    );
    final id = appDb.db.lastInsertRowId;

    appDb.logAudit(
      actorMemberId: admin.memberId,
      actorName: admin.fullName,
      action: 'admin.invite_created',
      targetType: 'invite_link',
      targetId: id.toString(),
      details: {'event_id': eventId, 'expires_at': expiresAt},
      ipAddress: extractClientIp(req),
    );

    return jsonOk(
      {
        'id': id,
        'token': token,
        'expires_at': expiresAt,
        'message': 'Đã tạo liên kết lời mời mới.',
      },
      statusCode: 201,
    );
  }

  /// One-tap share for Admin: reuses an active non-expired invite for the same event/weekly scope, or creates one.
  Future<Response> _handleAdminQuickShareInvite(Request req) async {
    final admin = _requireAdmin(req);
    final body = await readJsonBody(req);
    final eventId = body['event_id'] != null && body['event_id'].toString().isNotEmpty
        ? int.tryParse(body['event_id'].toString())
        : null;
    final nowIso = AppDatabase.nowIso();

    final existing = eventId != null
        ? appDb.db.select(
            '''
            SELECT id, token, title, expires_at FROM invite_links
            WHERE event_id = ? AND revoked_at IS NULL AND expires_at > ?
            ORDER BY id DESC LIMIT 1
            ''',
            [eventId, nowIso],
          )
        : appDb.db.select(
            '''
            SELECT id, token, title, expires_at FROM invite_links
            WHERE event_id IS NULL AND revoked_at IS NULL AND expires_at > ?
            ORDER BY id DESC LIMIT 1
            ''',
            [nowIso],
          );

    if (existing.isNotEmpty) {
      final row = existing.first;
      return jsonOk({
        'id': row['id'],
        'token': row['token'],
        'title': row['title'],
        'expires_at': row['expires_at'],
        'reused': true,
        'message': 'Đã lấy link gửi group chat!',
      });
    }

    String title = 'Lịch đánh Pickleball tuần này • Giải pháp Bảo hiểm';
    if (eventId != null) {
      final evRows = appDb.db.select('SELECT title FROM events WHERE id = ?', [eventId]);
      if (evRows.isEmpty) throw ApiError(404, 'Sự kiện không tồn tại.');
      title = evRows.first['title'] as String;
    }

    final defaultHours = int.tryParse(appDb.getSetting('default_invite_expiry_hours') ?? '') ?? 168;
    final token = PinHasher.generateToken(16);
    final expiresAt = DateTime.now().toUtc().add(Duration(hours: defaultHours)).toIso8601String();
    appDb.db.execute(
      '''
      INSERT INTO invite_links (token, event_id, title, created_by_member_id, expires_at, uses_count, created_at)
      VALUES (?, ?, ?, ?, ?, 0, ?)
      ''',
      [token, eventId, title, admin.memberId, expiresAt, nowIso],
    );
    final id = appDb.db.lastInsertRowId;

    appDb.logAudit(
      actorMemberId: admin.memberId,
      actorName: admin.fullName,
      action: 'admin.invite_quick_shared',
      targetType: 'invite_link',
      targetId: id.toString(),
      details: {'event_id': eventId, 'expires_at': expiresAt},
      ipAddress: extractClientIp(req),
    );

    return jsonOk(
      {
        'id': id,
        'token': token,
        'title': title,
        'expires_at': expiresAt,
        'reused': false,
        'message': 'Đã tạo link gửi group chat!',
      },
      statusCode: 201,
    );
  }

  Response _handleAdminRevokeInvite(Request req, String idStr) {
    final admin = _requireAdmin(req);
    final id = int.tryParse(idStr);
    if (id == null) throw ApiError(400, 'Mã liên kết mời không hợp lệ.');

    appDb.db.execute(
      'UPDATE invite_links SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL',
      [AppDatabase.nowIso(), id],
    );
    appDb.logAudit(
      actorMemberId: admin.memberId,
      actorName: admin.fullName,
      action: 'admin.invite_revoked',
      targetType: 'invite_link',
      targetId: id.toString(),
      ipAddress: extractClientIp(req),
    );
    return jsonOk({'message': 'Đã thu hồi liên kết lời mời.'});
  }

  // ---- Settings, QR & Backup ----

  Response _handleAdminGetSettings(Request req) {
    _requireAdmin(req);
    final settings = appDb.getAllSettings();
    return jsonOk({
      'settings': {
        ...settings,
        'qr_url': (settings['qr_file_id'] ?? '').isNotEmpty ? '/api/media/qr?v=${settings['qr_file_id']}' : null,
      },
    });
  }

  Future<Response> _handleAdminUpdateSettings(Request req) async {
    final admin = _requireAdmin(req);
    final body = await readJsonBody(req);

    const allowedKeys = [
      'group_name',
      'organization_name',
      'welcome_message',
      'bank_name',
      'bank_account_number',
      'bank_account_holder',
      'transfer_note_template',
      'default_weeks_ahead',
      'schedule_effective_from',
      'default_invite_expiry_hours',
      'allow_member_self_edit',
    ];

    if (body.containsKey('default_weeks_ahead')) {
      reqInt(body, 'default_weeks_ahead', 'Số tuần tạo trước mặc định', min: 1, max: 24);
    }
    if (body.containsKey('default_invite_expiry_hours')) {
      reqInt(body, 'default_invite_expiry_hours', 'Thời hạn link mời mặc định (giờ)', min: 1, max: 2160);
    }
    if (body.containsKey('schedule_effective_from')) {
      final dateStr = optString(body, 'schedule_effective_from');
      if (dateStr.isNotEmpty && !isValidIsoDate(dateStr)) {
        throw ApiError(400, 'Ngày áp dụng lịch định kỳ không hợp lệ (YYYY-MM-DD).');
      }
    }

    appDb.inTransaction(() {
      for (final key in allowedKeys) {
        if (body.containsKey(key)) {
          appDb.setSetting(key, optString(body, key, maxLen: 400));
        }
      }
    });

    final generated = scheduleService.generateUpcomingEvents();
    appDb.logAudit(
      actorMemberId: admin.memberId,
      actorName: admin.fullName,
      action: 'admin.settings_updated',
      targetType: 'settings',
      details: {'generated_events': generated},
      ipAddress: extractClientIp(req),
    );

    return jsonOk({
      'generated_events': generated,
      'message': 'Đã lưu cài đặt hệ thống.',
    });
  }

  Future<Response> _handleAdminUploadQr(Request req) async {
    final admin = _requireAdmin(req);
    final body = await readJsonBody(req);
    final imageBase64 = reqString(body, 'image_base64', 'ảnh QR', maxLen: 8 * 1024 * 1024);
    final fileName = optString(body, 'file_name', fallback: 'qr-quy-pickleball.png', maxLen: 120);

    final saved = mediaService.saveBase64Image(
      base64Data: imageBase64,
      originalName: fileName,
      purpose: 'qr',
      uploadedByMemberId: admin.memberId,
    );
    appDb.setSetting('qr_file_id', saved.id);

    appDb.logAudit(
      actorMemberId: admin.memberId,
      actorName: admin.fullName,
      action: 'admin.qr_updated',
      targetType: 'media',
      targetId: saved.id,
      details: {'original_name': saved.originalName, 'size_bytes': saved.sizeBytes},
      ipAddress: extractClientIp(req),
    );

    return jsonOk({
      'qr_file_id': saved.id,
      'qr_url': '/api/media/qr?v=${saved.id}',
      'message': 'Đã cập nhật ảnh QR nhận đóng quỹ mới!',
    });
  }

  Future<Response> _handleAdminUploadClubCover(Request req) async {
    final admin = _requireAdmin(req);
    final body = await readJsonBody(req);
    final imageBase64 = reqString(body, 'image_base64', 'ảnh bìa câu lạc bộ', maxLen: 8 * 1024 * 1024);
    final fileName = optString(body, 'file_name', fallback: 'club-cover.jpg', maxLen: 120);

    final saved = mediaService.saveClubCoverBase64(
      base64Data: imageBase64,
      originalName: fileName,
      uploadedByMemberId: admin.memberId,
    );
    appDb.setSetting('club_cover_file_id', saved.id);

    appDb.logAudit(
      actorMemberId: admin.memberId,
      actorName: admin.fullName,
      action: 'admin.club_cover_updated',
      targetType: 'club_asset',
      targetId: saved.id,
      details: {'original_name': saved.originalName, 'size_bytes': saved.sizeBytes},
      ipAddress: extractClientIp(req),
    );

    return jsonOk({
      'cover_file_id': saved.id,
      'cover_url': '/api/media/cover?v=${saved.id}',
      'message': 'Đã cập nhật ảnh bìa câu lạc bộ thành công!',
    });
  }

  Response _handleAdminAuditLogs(Request req) {
    _requireAdmin(req);
    final rows = appDb.db
        .select('SELECT * FROM audit_logs ORDER BY id DESC LIMIT 150')
        .map((r) => Map<String, Object?>.from(r))
        .toList();
    return jsonOk({'logs': rows});
  }

  Response _handleAdminDownloadBackup(Request req) {
    final admin = _requireAdmin(req);
    final stamp = DateTime.now().toUtc().toIso8601String().replaceAll(RegExp(r'[:.]'), '-');
    final fileName = 'tcb-pickleball-backup-$stamp.db';
    final backupPath = p.join(config.backupsDir, fileName);

    appDb.backupTo(backupPath);
    final bytes = File(backupPath).readAsBytesSync();

    appDb.logAudit(
      actorMemberId: admin.memberId,
      actorName: admin.fullName,
      action: 'admin.backup_downloaded',
      targetType: 'database',
      details: {'file_name': fileName, 'size_bytes': bytes.length},
      ipAddress: extractClientIp(req),
    );

    return Response.ok(
      bytes,
      headers: {
        'content-type': 'application/octet-stream',
        'content-disposition': 'attachment; filename="$fileName"',
        'cache-control': 'no-store',
      },
    );
  }

  int? _parseOptionalBirthYear(Object? raw) {
    if (raw == null) return null;
    final str = raw.toString().trim();
    if (str.isEmpty) return null;
    final parsed = int.tryParse(str);
    if (parsed == null || parsed < 1940 || parsed > 2020) {
      throw ApiError(400, 'Năm sinh không hợp lệ (nhập từ 1940 đến 2020).');
    }
    return parsed;
  }
}
