import '../config.dart';
import '../db/database.dart';
import '../security/pin_hasher.dart';
import 'supabase_auth_service.dart';

class AuthSession {
  final int memberId;
  final String fullName;
  final String role;
  final String avatarId;
  final String tokenHash;
  final String? email;
  final String? externalSubject;

  const AuthSession({
    required this.memberId,
    required this.fullName,
    required this.role,
    required this.avatarId,
    required this.tokenHash,
    this.email,
    this.externalSubject,
  });

  bool get isAdmin => role == 'admin';
}

class SupabaseAuthException implements Exception {
  final int statusCode;
  final String message;

  const SupabaseAuthException(this.statusCode, this.message);
}

class SupabaseLoginResult {
  final AuthSession session;
  final String sessionToken;
  final bool provisioned;

  const SupabaseLoginResult({
    required this.session,
    required this.sessionToken,
    required this.provisioned,
  });
}

class PinVerificationResult {
  final bool ok;
  final bool locked;
  final int retryAfterSeconds;
  final int remainingAttempts;
  final String message;

  const PinVerificationResult({
    required this.ok,
    this.locked = false,
    this.retryAfterSeconds = 0,
    this.remainingAttempts = 0,
    this.message = '',
  });
}

class AuthService {
  final AppDatabase appDb;
  final AppConfig config;
  final SupabaseTokenVerifier? supabaseVerifier;

  AuthService(this.appDb, this.config, {this.supabaseVerifier});

  bool get isSupabaseEnabled => supabaseVerifier != null;

  /// Verifies a Supabase access token, resolves/links/provisions the matching
  /// SQLite member, and mints an HttpOnly-backed server session token.
  Future<SupabaseLoginResult> authenticateSupabaseToken({
    required String accessToken,
    required String ipAddress,
    required String userAgent,
  }) async {
    final verifier = supabaseVerifier;
    if (verifier == null) {
      throw const SupabaseAuthException(
        503,
        'Supabase Auth chưa được cấu hình trên máy chủ (thiếu SUPABASE_URL / SUPABASE_PUBLISHABLE_KEY).',
      );
    }

    final SupabaseAuthUser? sbUser;
    try {
      sbUser = await verifier.verifyAccessToken(accessToken);
    } catch (_) {
      throw const SupabaseAuthException(
        502,
        'Không thể kết nối tới Supabase Auth để xác minh phiên đăng nhập.',
      );
    }

    if (sbUser == null) {
      throw const SupabaseAuthException(
        401,
        'Phiên đăng nhập Supabase không hợp lệ hoặc đã hết hạn. Vui lòng yêu cầu Magic Link mới.',
      );
    }

    final linked = _resolveOrLinkSupabaseMember(sbUser, ipAddress: ipAddress);
    final token = createSession(
      memberId: linked.memberId,
      role: linked.role,
      ipAddress: ipAddress,
      userAgent: userAgent,
    );
    final tokenHash = PinHasher.sha256Hex(token);

    appDb.logAudit(
      actorMemberId: linked.memberId,
      actorName: linked.fullName,
      action: 'auth.supabase_login',
      targetType: 'member',
      targetId: linked.memberId.toString(),
      details: {'email': sbUser.email, 'provisioned': linked.provisioned},
      ipAddress: ipAddress,
    );

    return SupabaseLoginResult(
      session: AuthSession(
        memberId: linked.memberId,
        fullName: linked.fullName,
        role: linked.role,
        avatarId: linked.avatarId,
        tokenHash: tokenHash,
        email: linked.email,
        externalSubject: sbUser.id,
      ),
      sessionToken: token,
      provisioned: linked.provisioned,
    );
  }

  /// Resolves either a DB-backed `pb_session` token or a direct Supabase JWT Bearer token.
  Future<AuthSession?> resolveRequestSession(
    String? rawToken, {
    String ipAddress = '127.0.0.1',
  }) async {
    if (rawToken == null || rawToken.trim().isEmpty) return null;
    final trimmed = rawToken.trim();

    final local = resolveSession(trimmed);
    if (local != null) return local;

    // Fallback: direct Supabase JWT Bearer token (3 dot-separated segments)
    final verifier = supabaseVerifier;
    if (verifier != null && '.'.allMatches(trimmed).length == 2) {
      try {
        final sbUser = await verifier.verifyAccessToken(trimmed);
        if (sbUser == null) return null;
        final linked = _resolveOrLinkSupabaseMember(sbUser, ipAddress: ipAddress);
        return AuthSession(
          memberId: linked.memberId,
          fullName: linked.fullName,
          role: linked.role,
          avatarId: linked.avatarId,
          tokenHash: PinHasher.sha256Hex(trimmed),
          email: linked.email,
          externalSubject: sbUser.id,
        );
      } on SupabaseAuthException {
        return null;
      } catch (_) {
        return null;
      }
    }
    return null;
  }

  _LinkedMember _resolveOrLinkSupabaseMember(
    SupabaseAuthUser sbUser, {
    required String ipAddress,
  }) {
    final normalizedEmail = sbUser.email.trim().toLowerCase();
    final shouldBeAdmin = config.adminEmails.contains(normalizedEmail);

    // 1. Lookup by external_auth_provider + external_auth_subject (immutable Supabase UUID)
    final bySub = appDb.db.select(
      '''
      SELECT id, full_name, email, role, avatar_id, is_active
      FROM members
      WHERE external_auth_provider = 'supabase' AND external_auth_subject = ?
      LIMIT 1
      ''',
      [sbUser.id],
    );
    if (bySub.isNotEmpty) {
      final m = bySub.first;
      if ((m['is_active'] as int) != 1) {
        throw const SupabaseAuthException(
          403,
          'Tài khoản thành viên này đã bị Admin tạm khóa. Vui lòng liên hệ Admin CLB.',
        );
      }
      final memberId = m['id'] as int;
      var role = m['role'] as String;
      if (shouldBeAdmin && role != 'admin') {
        role = 'admin';
        appDb.db.execute(
          'UPDATE members SET role = ?, updated_at = ? WHERE id = ?',
          [role, AppDatabase.nowIso(), memberId],
        );
      }
      return _LinkedMember(
        memberId: memberId,
        fullName: m['full_name'] as String,
        email: (m['email'] as String? ?? normalizedEmail),
        role: role,
        avatarId: m['avatar_id'] as String,
        provisioned: false,
      );
    }

    // 2. Lookup by existing member email (case-insensitive) and bind Supabase subject
    final byEmail = appDb.db.select(
      '''
      SELECT id, full_name, email, role, avatar_id, is_active, external_auth_subject
      FROM members
      WHERE LOWER(TRIM(email)) = ?
      ORDER BY id ASC
      LIMIT 1
      ''',
      [normalizedEmail],
    );
    if (byEmail.isNotEmpty) {
      final m = byEmail.first;
      if ((m['is_active'] as int) != 1) {
        throw const SupabaseAuthException(
          403,
          'Tài khoản thành viên này đã bị Admin tạm khóa. Vui lòng liên hệ Admin CLB.',
        );
      }
      final existingSub = (m['external_auth_subject'] as String? ?? '').trim();
      if (existingSub.isNotEmpty && existingSub != sbUser.id) {
        throw const SupabaseAuthException(
          409,
          'Email này đã được liên kết với một tài khoản Supabase khác. Vui lòng liên hệ Admin.',
        );
      }
      final memberId = m['id'] as int;
      var role = m['role'] as String;
      if (shouldBeAdmin && role != 'admin') {
        role = 'admin';
      }
      appDb.db.execute(
        '''
        UPDATE members
        SET external_auth_provider = 'supabase',
            external_auth_subject = ?,
            email = ?,
            role = ?,
            updated_at = ?
        WHERE id = ?
        ''',
        [sbUser.id, normalizedEmail, role, AppDatabase.nowIso(), memberId],
      );
      appDb.logAudit(
        actorMemberId: memberId,
        actorName: m['full_name'] as String,
        action: 'auth.supabase_linked',
        targetType: 'member',
        targetId: memberId.toString(),
        details: {'email': normalizedEmail, 'supabase_uid': sbUser.id},
        ipAddress: ipAddress,
      );
      return _LinkedMember(
        memberId: memberId,
        fullName: m['full_name'] as String,
        email: normalizedEmail,
        role: role,
        avatarId: m['avatar_id'] as String,
        provisioned: false,
      );
    }

    // 3. Auto-provision a new member if allowed
    if (!config.supabaseAutoProvisionMembers) {
      throw SupabaseAuthException(
        403,
        'Email $normalizedEmail chưa có trong danh sách thành viên CLB. Vui lòng liên hệ Admin để thêm email của bạn.',
      );
    }

    final initialFullName = _deriveInitialName(sbUser.displayName, normalizedEmail);
    final initialNickname = initialFullName.split(RegExp(r'\s+')).last;
    final role = shouldBeAdmin ? 'admin' : 'member';
    final nowIso = AppDatabase.nowIso();

    appDb.db.execute(
      '''
      INSERT INTO members
      (full_name, nickname, email, department, avatar_id, gender, role, pin_enabled, is_active, external_auth_provider, external_auth_subject, created_at, updated_at)
      VALUES (?, ?, ?, 'Bộ phận Giải pháp Bảo hiểm', 'duck-paddle', 'male', ?, 0, 1, 'supabase', ?, ?, ?)
      ''',
      [initialFullName, initialNickname, normalizedEmail, role, sbUser.id, nowIso, nowIso],
    );
    final newId = appDb.db.lastInsertRowId;

    appDb.logAudit(
      actorMemberId: newId,
      actorName: initialFullName,
      action: 'auth.supabase_provisioned',
      targetType: 'member',
      targetId: newId.toString(),
      details: {'email': normalizedEmail, 'role': role},
      ipAddress: ipAddress,
    );

    return _LinkedMember(
      memberId: newId,
      fullName: initialFullName,
      email: normalizedEmail,
      role: role,
      avatarId: 'duck-paddle',
      provisioned: true,
    );
  }

  static String _deriveInitialName(String? displayName, String email) {
    final cleaned = (displayName ?? '').trim();
    if (cleaned.isNotEmpty) {
      return cleaned.length > 100 ? cleaned.substring(0, 100) : cleaned;
    }
    final prefix = email.split('@').first;
    final words = prefix
        .split(RegExp(r'[._\-+]+'))
        .where((w) => w.isNotEmpty)
        .map((w) => w[0].toUpperCase() + (w.length > 1 ? w.substring(1) : ''))
        .toList();
    return words.isEmpty ? email : words.join(' ');
  }

  /// Checks lockout window and verifies PIN for [memberId].
  PinVerificationResult verifyMemberPin({
    required int memberId,
    required String pin,
    required String ipAddress,
  }) {
    final nowUtc = DateTime.now().toUtc();
    final windowStart = nowUtc
        .subtract(Duration(minutes: config.pinLockoutMinutes))
        .toIso8601String();

    final recentFails = appDb.db.select(
      '''
      SELECT created_at FROM pin_attempts
      WHERE member_id = ? AND ip_address = ? AND succeeded = 0 AND created_at >= ?
      ORDER BY created_at ASC
      ''',
      [memberId, ipAddress, windowStart],
    );

    if (recentFails.length >= config.pinMaxAttempts) {
      final oldestFail = DateTime.parse(recentFails.first['created_at'] as String);
      final unlockAt = oldestFail.add(Duration(minutes: config.pinLockoutMinutes));
      final remaining = unlockAt.difference(nowUtc).inSeconds.clamp(1, config.pinLockoutMinutes * 60);
      appDb.logAudit(
        actorMemberId: memberId,
        action: 'auth.pin_locked',
        targetType: 'member',
        targetId: memberId.toString(),
        details: {'retry_after_seconds': remaining},
        ipAddress: ipAddress,
      );
      return PinVerificationResult(
        ok: false,
        locked: true,
        retryAfterSeconds: remaining,
        remainingAttempts: 0,
        message: 'Nhập sai PIN quá ${config.pinMaxAttempts} lần. Vui lòng thử lại sau ${(remaining / 60).ceil()} phút.',
      );
    }

    final rows = appDb.db.select(
      'SELECT id, full_name, pin_hash, pin_enabled, role, is_active FROM members WHERE id = ?',
      [memberId],
    );
    if (rows.isEmpty || (rows.first['is_active'] as int) != 1) {
      return const PinVerificationResult(ok: false, message: 'Hồ sơ thành viên không tồn tại hoặc đã tạm khóa.');
    }

    final member = rows.first;
    final storedHash = member['pin_hash'] as String?;
    final fullName = member['full_name'] as String;

    if (storedHash == null || storedHash.isEmpty) {
      return const PinVerificationResult(ok: false, message: 'Hồ sơ này chưa thiết lập mã PIN. Vui lòng liên hệ Admin.');
    }

    final matched = PinHasher.verifyPin(pin, storedHash);
    final nowIso = AppDatabase.nowIso();

    if (matched) {
      // Record success and clear failed attempts for this member/IP
      appDb.db.execute(
        'DELETE FROM pin_attempts WHERE member_id = ? AND ip_address = ? AND succeeded = 0',
        [memberId, ipAddress],
      );
      appDb.db.execute(
        'INSERT INTO pin_attempts (member_id, ip_address, succeeded, created_at) VALUES (?, ?, 1, ?)',
        [memberId, ipAddress, nowIso],
      );
      appDb.logAudit(
        actorMemberId: memberId,
        actorName: fullName,
        action: 'auth.pin_verified',
        targetType: 'member',
        targetId: memberId.toString(),
        ipAddress: ipAddress,
      );
      return const PinVerificationResult(ok: true);
    }

    appDb.db.execute(
      'INSERT INTO pin_attempts (member_id, ip_address, succeeded, created_at) VALUES (?, ?, 0, ?)',
      [memberId, ipAddress, nowIso],
    );
    final failCount = recentFails.length + 1;
    final left = (config.pinMaxAttempts - failCount).clamp(0, config.pinMaxAttempts);

    appDb.logAudit(
      actorMemberId: memberId,
      actorName: fullName,
      action: 'auth.pin_failed',
      targetType: 'member',
      targetId: memberId.toString(),
      details: {'fail_count': failCount, 'remaining_attempts': left},
      ipAddress: ipAddress,
    );

    if (left == 0) {
      return PinVerificationResult(
        ok: false,
        locked: true,
        retryAfterSeconds: config.pinLockoutMinutes * 60,
        remainingAttempts: 0,
        message: 'Sai mã PIN. Hồ sơ tạm khóa ${config.pinLockoutMinutes} phút để bảo vệ.',
      );
    }

    return PinVerificationResult(
      ok: false,
      remainingAttempts: left,
      message: 'Mã PIN không đúng. Bạn còn $left lần thử.',
    );
  }

  /// Creates a new DB-backed session token (returns plain token to client, stores SHA-256 hash).
  String createSession({
    required int memberId,
    required String role,
    required String ipAddress,
    required String userAgent,
  }) {
    final token = PinHasher.generateToken(32);
    final tokenHash = PinHasher.sha256Hex(token);
    final nowUtc = DateTime.now().toUtc();
    final expiresAt = nowUtc.add(Duration(hours: config.sessionTtlHours)).toIso8601String();

    appDb.db.execute(
      '''
      INSERT INTO sessions (token_hash, member_id, role, ip_address, user_agent, created_at, expires_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
      ''',
      [tokenHash, memberId, role, ipAddress, userAgent, nowUtc.toIso8601String(), expiresAt],
    );
    return token;
  }

  AuthSession? resolveSession(String? rawToken) {
    if (rawToken == null || rawToken.trim().isEmpty) return null;
    final tokenHash = PinHasher.sha256Hex(rawToken.trim());
    final nowIso = AppDatabase.nowIso();

    final rows = appDb.db.select(
      '''
      SELECT s.token_hash, s.member_id, m.full_name, m.email, m.role, m.avatar_id, m.external_auth_subject
      FROM sessions s
      JOIN members m ON m.id = s.member_id
      WHERE s.token_hash = ?
        AND s.revoked_at IS NULL
        AND s.expires_at > ?
        AND m.is_active = 1
      LIMIT 1
      ''',
      [tokenHash, nowIso],
    );

    if (rows.isEmpty) return null;
    final r = rows.first;
    return AuthSession(
      memberId: r['member_id'] as int,
      fullName: r['full_name'] as String,
      role: r['role'] as String,
      avatarId: r['avatar_id'] as String,
      tokenHash: r['token_hash'] as String,
      email: r['email'] as String?,
      externalSubject: r['external_auth_subject'] as String?,
    );
  }

  void revokeSession(String rawToken) {
    final tokenHash = PinHasher.sha256Hex(rawToken.trim());
    appDb.db.execute(
      'UPDATE sessions SET revoked_at = ? WHERE token_hash = ?',
      [AppDatabase.nowIso(), tokenHash],
    );
  }

  void revokeAllSessionsForMember(int memberId) {
    appDb.db.execute(
      'UPDATE sessions SET revoked_at = ? WHERE member_id = ? AND revoked_at IS NULL',
      [AppDatabase.nowIso(), memberId],
    );
  }
}

class _LinkedMember {
  final int memberId;
  final String fullName;
  final String email;
  final String role;
  final String avatarId;
  final bool provisioned;

  const _LinkedMember({
    required this.memberId,
    required this.fullName,
    required this.email,
    required this.role,
    required this.avatarId,
    required this.provisioned,
  });
}
