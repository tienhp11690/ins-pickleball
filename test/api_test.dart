import 'dart:convert';
import 'dart:io';
import 'package:http/http.dart' as http;
import 'package:path/path.dart' as p;
import 'package:tcb_pickleball/config.dart';
import 'package:tcb_pickleball/server.dart';
import 'package:tcb_pickleball/services/supabase_auth_service.dart';
import 'package:test/test.dart';

// Valid 1x1 transparent PNG in base64 for receipt/QR upload tests
const String kSamplePngBase64 =
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';

class FakeSupabaseTokenVerifier implements SupabaseTokenVerifier {
  final Map<String, SupabaseAuthUser> validTokens = {};

  @override
  Future<SupabaseAuthUser?> verifyAccessToken(String accessToken) async {
    return validTokens[accessToken.trim()];
  }

  @override
  void dispose() {}
}

void main() {
  late Directory tempDir;
  late FakeSupabaseTokenVerifier fakeSupabase;
  late PickleballApp app;
  late HttpServer server;
  late String baseUrl;

  setUp(() async {
    tempDir = Directory.systemTemp.createTempSync('tcb_pb_test_');
    fakeSupabase = FakeSupabaseTokenVerifier();
    final config = AppConfig(
      host: '127.0.0.1',
      port: 0,
      dataDir: tempDir.path,
      dbPath: p.join(tempDir.path, 'test.db'),
      uploadsDir: p.join(tempDir.path, 'uploads'),
      backupsDir: p.join(tempDir.path, 'backups'),
      publicDir: p.join(Directory.current.path, 'public'),
      adminInitPin: '135790',
      sessionTtlHours: 24,
      pinMaxAttempts: 3,
      pinLockoutMinutes: 5,
      autoSeed: true,
      supabaseUrl: 'https://demo-project.supabase.co',
      supabasePublishableKey: 'sb_publishable_test_key',
      adminEmails: const ['quan.nm@techcombank.com.vn'],
      supabaseAutoProvisionMembers: true,
    );
    app = PickleballApp.create(config, supabaseVerifier: fakeSupabase);
    server = await app.start();
    baseUrl = 'http://127.0.0.1:${server.port}';
  });

  tearDown(() async {
    await server.close(force: true);
    app.dispose();
    if (tempDir.existsSync()) {
      tempDir.deleteSync(recursive: true);
    }
  });

  Future<Map<String, dynamic>> loginViaSupabase({
    required String uid,
    required String email,
    String? displayName,
    String? tokenOverride,
  }) async {
    final accessToken = tokenOverride ?? 'hdr.$uid.sig';
    fakeSupabase.validTokens[accessToken] = SupabaseAuthUser(
      id: uid,
      email: email,
      emailConfirmedAt: DateTime.now().toUtc(),
      displayName: displayName,
    );
    final res = await http.post(
      Uri.parse('$baseUrl/api/auth/supabase/session'),
      headers: {'content-type': 'application/json'},
      body: jsonEncode({'access_token': accessToken}),
    );
    return {
      'status': res.statusCode,
      'body': jsonDecode(res.body),
      'cookie': res.headers['set-cookie'],
      'supabase_token': accessToken,
    };
  }

  Future<String> loginAsAdmin() async {
    final res = await loginViaSupabase(
      uid: 'sb-uid-admin-1',
      email: 'quan.nm@techcombank.com.vn',
      displayName: 'Nguyễn Minh Quân',
    );
    expect(res['status'], 200);
    return res['body']['token'] as String;
  }

  Future<String> loginAsMemberById(int memberId) async {
    final row = app.appDb.db
        .select('SELECT email, full_name FROM members WHERE id = ?', [memberId])
        .first;
    final res = await loginViaSupabase(
      uid: 'sb-uid-member-$memberId',
      email: row['email'] as String,
      displayName: row['full_name'] as String,
    );
    expect(res['status'], 200);
    return res['body']['token'] as String;
  }

  test('Supabase Auth protects all internal routes, enforces Admin RBAC, links emails, and deprecates PIN login', () async {
    // 1. Public auth config exposes ONLY publishable key & URL (never secrets)
    final cfgRes = await http.get(Uri.parse('$baseUrl/api/auth/config'));
    expect(cfgRes.statusCode, 200);
    final cfg = jsonDecode(cfgRes.body) as Map<String, dynamic>;
    expect(cfg['configured'], isTrue);
    expect(cfg['supabase_url'], 'https://demo-project.supabase.co');
    expect(cfg['supabase_publishable_key'], 'sb_publishable_test_key');

    // 2. Unauthenticated bootstrap returns NO private club data
    final bootAnon = await http.get(Uri.parse('$baseUrl/api/bootstrap'));
    expect(bootAnon.statusCode, 200);
    final bootBody = jsonDecode(bootAnon.body) as Map<String, dynamic>;
    expect(bootBody['authenticated'], isFalse);
    expect(bootBody['me'], isNull);
    expect((bootBody['venues'] as List), isEmpty);
    expect((bootBody['settings'] as Map).containsKey('bank_account_number'), isFalse);

    // 3. All protected member & admin API endpoints reject unauthenticated callers with 401
    for (final path in [
      '/api/events',
      '/api/club',
      '/api/profiles',
      '/api/finance/summary',
      '/api/finance/transactions',
      '/api/finance/collections',
      '/api/media/qr',
      '/api/admin/overview',
    ]) {
      final res = await http.get(Uri.parse('$baseUrl$path'));
      expect(res.statusCode, 401, reason: 'Expected 401 on unauthenticated GET $path');
    }

    // 4. Legacy PIN profile selection endpoint returns 410 Gone
    final legacyPin = await http.post(
      Uri.parse('$baseUrl/api/auth/select-profile'),
      headers: {'content-type': 'application/json'},
      body: jsonEncode({'member_id': 1, 'pin': '135790'}),
    );
    expect(legacyPin.statusCode, 410);

    // 5. Invalid Supabase token is rejected with 401
    final badToken = await http.post(
      Uri.parse('$baseUrl/api/auth/supabase/session'),
      headers: {'content-type': 'application/json'},
      body: jsonEncode({'access_token': 'invalid.jwt.token'}),
    );
    expect(badToken.statusCode, 401);

    // 6. Valid Admin Supabase token links to seeded admin member, sets HttpOnly cookie, and allows /api/admin/overview
    final adminLogin = await loginViaSupabase(
      uid: 'sb-uid-admin-1',
      email: 'quan.nm@techcombank.com.vn',
    );
    expect(adminLogin['status'], 200);
    expect((adminLogin['cookie'] as String).contains('HttpOnly'), isTrue);
    final adminToken = adminLogin['body']['token'] as String;
    final adminJwt = adminLogin['supabase_token'] as String;

    // Works with session token
    final adminAllowed = await http.get(
      Uri.parse('$baseUrl/api/admin/overview'),
      headers: {'authorization': 'Bearer $adminToken'},
    );
    expect(adminAllowed.statusCode, 200);

    // Also works with direct Supabase JWT Bearer header!
    final directJwtRes = await http.get(
      Uri.parse('$baseUrl/api/events'),
      headers: {'authorization': 'Bearer $adminJwt'},
    );
    expect(directJwtRes.statusCode, 200);

    // 7. Regular member CANNOT access admin API (403), CAN access member APIs (200)
    final memberRow = app.appDb.db.select("SELECT id FROM members WHERE role = 'member' LIMIT 1").first;
    final memberToken = await loginAsMemberById(memberRow['id'] as int);

    final forbidden = await http.get(
      Uri.parse('$baseUrl/api/admin/overview'),
      headers: {'authorization': 'Bearer $memberToken'},
    );
    expect(forbidden.statusCode, 403);

    final memberEvents = await http.get(
      Uri.parse('$baseUrl/api/events'),
      headers: {'authorization': 'Bearer $memberToken'},
    );
    expect(memberEvents.statusCode, 200);

    // 8. Brand-new email auto-provisions a regular member (NEVER admin even if user supplies displayName)
    final newUser = await loginViaSupabase(
      uid: 'sb-uid-new-99',
      email: 'new.player@techcombank.com.vn',
      displayName: 'New Player',
    );
    expect(newUser['status'], 200);
    expect(newUser['body']['provisioned'], isTrue);
    expect(newUser['body']['member']['role'], 'member');

    // 9. Deactivated member is blocked & sessions revoked immediately
    final newMemberId = newUser['body']['member']['id'] as int;
    final newMemberToken = newUser['body']['token'] as String;
    final deactivateRes = await http.put(
      Uri.parse('$baseUrl/api/admin/members/$newMemberId'),
      headers: {'content-type': 'application/json', 'authorization': 'Bearer $adminToken'},
      body: jsonEncode({
        'full_name': 'New Player',
        'email': 'new.player@techcombank.com.vn',
        'role': 'member',
        'is_active': false,
      }),
    );
    expect(deactivateRes.statusCode, 200);

    final afterDeactivate = await http.get(
      Uri.parse('$baseUrl/api/events'),
      headers: {'authorization': 'Bearer $newMemberToken'},
    );
    expect(afterDeactivate.statusCode, 401);
  });

  test('Recurring event generation is idempotent and prevents duplicates', () async {
    final beforeCount = app.appDb.db.select('SELECT COUNT(*) AS c FROM events').first['c'] as int;
    expect(beforeCount, greaterThan(1));

    final run1 = app.scheduleService.generateUpcomingEvents();
    final run2 = app.scheduleService.generateUpcomingEvents();
    expect(run1, 0);
    expect(run2, 0);

    final afterCount = app.appDb.db.select('SELECT COUNT(*) AS c FROM events').first['c'] as int;
    expect(afterCount, beforeCount);
  });

  test('Event registration prevents duplicate member/guest, enforces capacity, logs and promotes guests', () async {
    final adminToken = await loginAsAdmin();
    final venueId = app.appDb.db.select('SELECT id FROM venues LIMIT 1').first['id'] as int;

    // Create a small 2-slot event
    final createRes = await http.post(
      Uri.parse('$baseUrl/api/admin/events'),
      headers: {'content-type': 'application/json', 'authorization': 'Bearer $adminToken'},
      body: jsonEncode({
        'title': 'Kèo test 2 slot',
        'event_date': '2026-12-28',
        'start_time': '18:00',
        'end_time': '20:00',
        'venue_id': venueId,
        'max_players': 2,
      }),
    );
    expect(createRes.statusCode, 201);
    final eventId = jsonDecode(createRes.body)['id'] as int;

    final memberId = app.appDb.db.select("SELECT id FROM members WHERE role = 'member' LIMIT 1").first['id'] as int;
    final memberToken = await loginAsMemberById(memberId);

    // Unauthenticated registration is blocked (401)
    final unauthReg = await http.post(
      Uri.parse('$baseUrl/api/events/$eventId/register'),
      headers: {'content-type': 'application/json'},
      body: jsonEncode({'is_guest': true, 'guest_name': 'Unauth Guest'}),
    );
    expect(unauthReg.statusCode, 401);

    // Register member -> 201
    final r1 = await http.post(
      Uri.parse('$baseUrl/api/events/$eventId/register'),
      headers: {'content-type': 'application/json', 'authorization': 'Bearer $memberToken'},
      body: jsonEncode({'member_id': memberId}),
    );
    expect(r1.statusCode, 201);

    // Duplicate member registration -> 409
    final r1Dup = await http.post(
      Uri.parse('$baseUrl/api/events/$eventId/register'),
      headers: {'content-type': 'application/json', 'authorization': 'Bearer $memberToken'},
      body: jsonEncode({'member_id': memberId}),
    );
    expect(r1Dup.statusCode, 409);

    // Authenticated member registers guest -> 201 (now 2/2 full)
    final rGuest = await http.post(
      Uri.parse('$baseUrl/api/events/$eventId/register'),
      headers: {'content-type': 'application/json', 'authorization': 'Bearer $memberToken'},
      body: jsonEncode({'is_guest': true, 'guest_name': 'Khách Mời Mới'}),
    );
    expect(rGuest.statusCode, 201);

    // 3rd registration when full -> 409
    final rFull = await http.post(
      Uri.parse('$baseUrl/api/events/$eventId/register'),
      headers: {'content-type': 'application/json', 'authorization': 'Bearer $memberToken'},
      body: jsonEncode({'is_guest': true, 'guest_name': 'Khách Thứ Ba'}),
    );
    expect(rFull.statusCode, 409);

    // Guest log recorded and Admin promotes guest to permanent member
    final logsRes = await http.get(
      Uri.parse('$baseUrl/api/admin/guest-logs'),
      headers: {'authorization': 'Bearer $adminToken'},
    );
    final logs = jsonDecode(logsRes.body)['logs'] as List;
    final targetLog = logs.firstWhere((l) => l['guest_name'] == 'Khách Mời Mới');

    final promoteRes = await http.post(
      Uri.parse('$baseUrl/api/admin/guest-logs/${targetLog['id']}/promote'),
      headers: {'content-type': 'application/json', 'authorization': 'Bearer $adminToken'},
      body: jsonEncode({}),
    );
    expect(promoteRes.statusCode, 200);
    expect(jsonDecode(promoteRes.body)['member_id'], isNotNull);
  });

  test('Finance balance excludes unconfirmed/self-reported submissions and protects receipts', () async {
    final members = app.appDb.db.select("SELECT id FROM members WHERE role = 'member' LIMIT 2");
    final m1Id = members[0]['id'] as int;
    final m2Id = members[1]['id'] as int;

    final m1Token = await loginAsMemberById(m1Id);
    final m2Token = await loginAsMemberById(m2Id);
    final adminToken = await loginAsAdmin();

    final beforeBal = jsonDecode(
      (await http.get(Uri.parse('$baseUrl/api/finance/summary'), headers: {'authorization': 'Bearer $adminToken'})).body,
    )['official_balance'] as int;

    // 1. Member 1 submits pending fund payment with receipt
    final subDeposit = await http.post(
      Uri.parse('$baseUrl/api/finance/submissions'),
      headers: {'content-type': 'application/json', 'authorization': 'Bearer $m1Token'},
      body: jsonEncode({
        'type': 'fund_income',
        'amount': 300000,
        'description': 'Nộp quỹ kiểm thử',
        'receipt_base64': kSamplePngBase64,
        'receipt_name': 'bien-lai.png',
      }),
    );
    expect(subDeposit.statusCode, 201);
    final depositId = jsonDecode(subDeposit.body)['id'] as int;

    // 2. Member 1 submits self-reported personal expense
    final subPersonal = await http.post(
      Uri.parse('$baseUrl/api/finance/submissions'),
      headers: {'content-type': 'application/json', 'authorization': 'Bearer $m1Token'},
      body: jsonEncode({
        'type': 'personal_expense',
        'amount': 120000,
        'description': 'Tự mua nước uống',
      }),
    );
    expect(subPersonal.statusCode, 201);
    expect(jsonDecode(subPersonal.body)['status'], 'self_reported');

    // Official balance MUST NOT change before Admin confirmation!
    final midBal = jsonDecode(
      (await http.get(Uri.parse('$baseUrl/api/finance/summary'), headers: {'authorization': 'Bearer $adminToken'})).body,
    )['official_balance'] as int;
    expect(midBal, beforeBal);

    // 3. Receipt access control: Member 2 gets 403, Member 1 and Admin get 200
    final receiptFileId = app.appDb.db
        .select('SELECT receipt_file_id FROM transactions WHERE id = ?', [depositId])
        .first['receipt_file_id'] as String;
    final m2Receipt = await http.get(
      Uri.parse('$baseUrl/api/media/$receiptFileId'),
      headers: {'authorization': 'Bearer $m2Token'},
    );
    expect(m2Receipt.statusCode, 403);

    final m1Receipt = await http.get(
      Uri.parse('$baseUrl/api/media/$receiptFileId'),
      headers: {'authorization': 'Bearer $m1Token'},
    );
    expect(m1Receipt.statusCode, 200);

    final adminReceipt = await http.get(
      Uri.parse('$baseUrl/api/media/$receiptFileId'),
      headers: {'authorization': 'Bearer $adminToken'},
    );
    expect(adminReceipt.statusCode, 200);

    // 4. Admin confirms deposit -> official balance increases by 300,000
    final confirmRes = await http.post(
      Uri.parse('$baseUrl/api/admin/transactions/$depositId/review'),
      headers: {'content-type': 'application/json', 'authorization': 'Bearer $adminToken'},
      body: jsonEncode({'action': 'confirm', 'review_note': 'Đã nhận đủ'}),
    );
    expect(confirmRes.statusCode, 200);

    final afterBal = jsonDecode(
      (await http.get(Uri.parse('$baseUrl/api/finance/summary'), headers: {'authorization': 'Bearer $adminToken'})).body,
    )['official_balance'] as int;
    expect(afterBal, beforeBal + 300000);
  });

  test('Public invite link stays accessible without login, strips PII, can be revoked, and backup downloads valid SQLite DB', () async {
    final adminToken = await loginAsAdmin();

    // Create invite link
    final createInv = await http.post(
      Uri.parse('$baseUrl/api/admin/invites'),
      headers: {'content-type': 'application/json', 'authorization': 'Bearer $adminToken'},
      body: jsonEncode({'title': 'Mời test', 'expires_in_hours': 24}),
    );
    expect(createInv.statusCode, 201);
    final invId = jsonDecode(createInv.body)['id'] as int;
    final invToken = jsonDecode(createInv.body)['token'] as String;

    // Public invite view works WITHOUT auth and does NOT expose email/phone
    final getInv = await http.get(Uri.parse('$baseUrl/api/invites/$invToken'));
    expect(getInv.statusCode, 200);
    final invProfiles = jsonDecode(getInv.body)['profiles'] as List;
    expect(invProfiles, isNotEmpty);
    expect((invProfiles.first as Map).containsKey('email'), isFalse);
    expect((invProfiles.first as Map).containsKey('phone'), isFalse);

    // Revoke invite -> subsequent access returns 410 Gone
    final revokeRes = await http.post(
      Uri.parse('$baseUrl/api/admin/invites/$invId/revoke'),
      headers: {'authorization': 'Bearer $adminToken'},
    );
    expect(revokeRes.statusCode, 200);

    final afterRevoke = await http.get(Uri.parse('$baseUrl/api/invites/$invToken'));
    expect(afterRevoke.statusCode, 410);

    // Atomic SQLite backup download works and starts with SQLite magic header
    final backupRes = await http.get(
      Uri.parse('$baseUrl/api/admin/backup/download'),
      headers: {'authorization': 'Bearer $adminToken'},
    );
    expect(backupRes.statusCode, 200);
    expect(utf8.decode(backupRes.bodyBytes.take(15).toList()), 'SQLite format 3');
  });

  test('Quick-share weekly link shows Nam/Nữ counts and supports member-first + new-user signup', () async {
    final adminToken = await loginAsAdmin();

    // 1. Admin calls quick-share twice -> reuses active weekly link cleanly
    final qs1 = await http.post(
      Uri.parse('$baseUrl/api/admin/invites/quick-share'),
      headers: {'content-type': 'application/json', 'authorization': 'Bearer $adminToken'},
      body: jsonEncode({}),
    );
    expect(qs1.statusCode, 201);
    final token1 = jsonDecode(qs1.body)['token'] as String;

    final qs2 = await http.post(
      Uri.parse('$baseUrl/api/admin/invites/quick-share'),
      headers: {'content-type': 'application/json', 'authorization': 'Bearer $adminToken'},
      body: jsonEncode({}),
    );
    expect(qs2.statusCode, 200);
    expect(jsonDecode(qs2.body)['token'], token1);
    expect(jsonDecode(qs2.body)['reused'], isTrue);

    // 2. Public teammate opens quick-share link -> gets events with male_count, female_count & profiles list
    final invRes = await http.get(Uri.parse('$baseUrl/api/invites/$token1'));
    expect(invRes.statusCode, 200);
    final invData = jsonDecode(invRes.body);
    final events = invData['events'] as List;
    final profiles = invData['profiles'] as List;
    expect(events, isNotEmpty);
    expect(profiles.length, greaterThanOrEqualTo(5));

    final targetEvent = events.first as Map<String, dynamic>;
    final eventId = targetEvent['id'] as int;
    final initialFemale = targetEvent['female_count'] as int;
    final initialMale = targetEvent['male_count'] as int;

    // 3. New user registers with display name + female gender + custom avatar -> female_count increments & avatar stored
    final newUserRes = await http.post(
      Uri.parse('$baseUrl/api/invites/$token1/register'),
      headers: {'content-type': 'application/json'},
      body: jsonEncode({
        'event_id': eventId,
        'is_guest': true,
        'guest_name': 'Trần Thảo Vy',
        'guest_gender': 'female',
        'guest_avatar_id': 'unicorn-pastel',
      }),
    );
    expect(newUserRes.statusCode, 201);
    final afterNewUser = jsonDecode(newUserRes.body)['event'] as Map<String, dynamic>;
    expect(afterNewUser['female_count'], initialFemale + 1);
    expect(afterNewUser['male_count'], initialMale);
    final addedGuest = (afterNewUser['guests'] as List).firstWhere((g) => g['name'] == 'Trần Thảo Vy');
    expect(addedGuest['avatar_id'], 'unicorn-pastel');

    // 4. Pre-configured non-admin member updates via Admin -> joins via invite cleanly
    final joinedIds = (afterNewUser['participants'] as List).map((p) => p['member_id']).toSet();
    final unjoinedMember = profiles.firstWhere(
      (p) => !joinedIds.contains(p['id']) && p['role'] != 'admin',
    );
    final memId = unjoinedMember['id'] as int;
    final adminEditRes = await http.put(
      Uri.parse('$baseUrl/api/admin/members/$memId'),
      headers: {'content-type': 'application/json', 'authorization': 'Bearer $adminToken'},
      body: jsonEncode({
        'full_name': unjoinedMember['full_name'],
        'nickname': 'TayVợt95',
        'gender': unjoinedMember['gender'],
        'birth_year': 1995,
        'department': 'Phòng Sản phẩm Bảo hiểm',
        'avatar_id': unjoinedMember['avatar_id'],
        'role': 'member',
      }),
    );
    expect(adminEditRes.statusCode, 200);

    final memJoinRes = await http.post(
      Uri.parse('$baseUrl/api/invites/$token1/register'),
      headers: {'content-type': 'application/json'},
      body: jsonEncode({
        'event_id': eventId,
        'is_guest': false,
        'member_id': memId,
      }),
    );
    expect(memJoinRes.statusCode, 201);
    final afterMem = jsonDecode(memJoinRes.body)['event'] as Map<String, dynamic>;
    expect(afterMem['registered_count'], (afterNewUser['registered_count'] as int) + 1);
    final joinedPart = (afterMem['participants'] as List).firstWhere((p) => p['member_id'] == memId);
    expect(joinedPart['nickname'], 'TayVợt95');
    expect(joinedPart['birth_year'], 1995);
    expect(joinedPart['department'], 'Phòng Sản phẩm Bảo hiểm');
    expect(joinedPart['full_name'], unjoinedMember['full_name']);
  });

  test('Fund collections: Admin creates dues checklist, player sees unpaid item, 1-tap confirm updates official balance', () async {
    final adminToken = await loginAsAdmin();
    final members = app.appDb.db.select("SELECT id FROM members WHERE role = 'member' LIMIT 2");
    final m1Id = members[0]['id'] as int;
    final m2Id = members[1]['id'] as int;
    final m1Token = await loginAsMemberById(m1Id);

    final beforeBal = jsonDecode(
      (await http.get(Uri.parse('$baseUrl/api/finance/summary'), headers: {'authorization': 'Bearer $adminToken'})).body,
    )['official_balance'] as int;

    // 1. Admin creates a new fund collection and ticks m1 & m2
    final createRes = await http.post(
      Uri.parse('$baseUrl/api/admin/collections'),
      headers: {'content-type': 'application/json', 'authorization': 'Bearer $adminToken'},
      body: jsonEncode({
        'title': 'Chia tiền sân giao lưu cuối tuần',
        'amount_per_member': 150000,
        'due_date': '2026-12-30',
        'member_ids': [m1Id, m2Id],
      }),
    );
    expect(createRes.statusCode, 201);
    final colId = jsonDecode(createRes.body)['id'] as int;

    // 2. Player m1 sees this unpaid item in their finance collections & profile
    final m1ColsRes = await http.get(
      Uri.parse('$baseUrl/api/finance/collections'),
      headers: {'authorization': 'Bearer $m1Token'},
    );
    expect(m1ColsRes.statusCode, 200);
    final m1Unpaid = jsonDecode(m1ColsRes.body)['my_unpaid'] as List;
    final m1DueItem = m1Unpaid.firstWhere((d) => d['collection_id'] == colId);
    expect(m1DueItem['amount'], 150000);
    final itemId = m1DueItem['id'] as int;

    // Official balance has NOT changed yet before Admin confirms
    final midBal = jsonDecode(
      (await http.get(Uri.parse('$baseUrl/api/finance/summary'), headers: {'authorization': 'Bearer $adminToken'})).body,
    )['official_balance'] as int;
    expect(midBal, beforeBal);

    // 3. Admin confirms m1 paid -> official balance increases by 150,000 immediately!
    final confirmRes = await http.post(
      Uri.parse('$baseUrl/api/admin/collections/$colId/items/$itemId/confirm'),
      headers: {'content-type': 'application/json', 'authorization': 'Bearer $adminToken'},
      body: jsonEncode({}),
    );
    expect(confirmRes.statusCode, 200);

    final afterBal = jsonDecode(
      (await http.get(Uri.parse('$baseUrl/api/finance/summary'), headers: {'authorization': 'Bearer $adminToken'})).body,
    )['official_balance'] as int;
    expect(afterBal, beforeBal + 150000);

    // 4. Admin unconfirms (undo) -> official balance reverts cleanly!
    final unconfirmRes = await http.post(
      Uri.parse('$baseUrl/api/admin/collections/$colId/items/$itemId/unconfirm'),
      headers: {'authorization': 'Bearer $adminToken'},
    );
    expect(unconfirmRes.statusCode, 200);

    final revertedBal = jsonDecode(
      (await http.get(Uri.parse('$baseUrl/api/finance/summary'), headers: {'authorization': 'Bearer $adminToken'})).body,
    )['official_balance'] as int;
    expect(revertedBal, beforeBal);
  });

  test('Fund collections support custom per-member amounts and inline unpaid amount editing', () async {
    final adminToken = await loginAsAdmin();
    final members = app.appDb.db.select("SELECT id FROM members WHERE role = 'member' LIMIT 2");
    final m1Id = members[0]['id'] as int;
    final m2Id = members[1]['id'] as int;

    final beforeBal = jsonDecode(
      (await http.get(Uri.parse('$baseUrl/api/finance/summary'), headers: {'authorization': 'Bearer $adminToken'})).body,
    )['official_balance'] as int;

    // 1. Create collection with distinct per-member amounts
    final createRes = await http.post(
      Uri.parse('$baseUrl/api/admin/collections'),
      headers: {'content-type': 'application/json', 'authorization': 'Bearer $adminToken'},
      body: jsonEncode({
        'title': 'Chia tiền sân theo giờ chơi thực tế',
        'items': [
          {'member_id': m1Id, 'amount': 120000},
          {'member_id': m2Id, 'amount': 180000},
        ],
      }),
    );
    expect(createRes.statusCode, 201);
    final colId = jsonDecode(createRes.body)['id'] as int;

    final listRes = await http.get(
      Uri.parse('$baseUrl/api/admin/collections'),
      headers: {'authorization': 'Bearer $adminToken'},
    );
    final cols = jsonDecode(listRes.body)['collections'] as List;
    final created = cols.firstWhere((c) => c['id'] == colId) as Map<String, dynamic>;
    expect(created['has_custom_amounts'], isTrue);
    expect(created['expected_amount'], 300000);

    final m1Item = (created['items'] as List).firstWhere((i) => i['member_id'] == m1Id);
    expect(m1Item['amount'], 120000);

    // 2. Edit m1's specific unpaid amount via PUT /admin/collections/:id/items/:itemId
    final editItemRes = await http.put(
      Uri.parse('$baseUrl/api/admin/collections/$colId/items/${m1Item['id']}'),
      headers: {'content-type': 'application/json', 'authorization': 'Bearer $adminToken'},
      body: jsonEncode({'amount': 150000, 'note': 'Chơi thêm 30 phút'}),
    );
    expect(editItemRes.statusCode, 200);

    // 3. Confirm m1 paid -> official balance increases by the updated 150,000
    final confirmRes = await http.post(
      Uri.parse('$baseUrl/api/admin/collections/$colId/items/${m1Item['id']}/confirm'),
      headers: {'content-type': 'application/json', 'authorization': 'Bearer $adminToken'},
      body: jsonEncode({}),
    );
    expect(confirmRes.statusCode, 200);

    final afterBal = jsonDecode(
      (await http.get(Uri.parse('$baseUrl/api/finance/summary'), headers: {'authorization': 'Bearer $adminToken'})).body,
    )['official_balance'] as int;
    expect(afterBal, beforeBal + 150000);

    // 4. Editing an already-paid item directly is rejected (409) until unconfirmed
    final editPaidRes = await http.put(
      Uri.parse('$baseUrl/api/admin/collections/$colId/items/${m1Item['id']}'),
      headers: {'content-type': 'application/json', 'authorization': 'Bearer $adminToken'},
      body: jsonEncode({'amount': 200000}),
    );
    expect(editPaidRes.statusCode, 409);
  });

  test('Club info endpoint, cover image upload, and member profile edit request approval workflow', () async {
    final adminToken = await loginAsAdmin();
    final memberId = app.appDb.db.select("SELECT id FROM members WHERE role = 'member' LIMIT 1").first['id'] as int;
    final memberToken = await loginAsMemberById(memberId);

    // 1. Authenticated /api/club returns club info, schedules, venues & members
    final clubRes = await http.get(
      Uri.parse('$baseUrl/api/club'),
      headers: {'authorization': 'Bearer $memberToken'},
    );
    expect(clubRes.statusCode, 200);
    final clubData = jsonDecode(clubRes.body);
    expect((clubData['schedules'] as List), isNotEmpty);
    expect((clubData['members'] as List), isNotEmpty);

    // 2. Admin uploads club cover photo -> authenticated /api/media/cover serves it cleanly (unauth returns 401)
    final upCover = await http.post(
      Uri.parse('$baseUrl/api/admin/settings/cover'),
      headers: {'content-type': 'application/json', 'authorization': 'Bearer $adminToken'},
      body: jsonEncode({'image_base64': kSamplePngBase64, 'file_name': 'club-banner.png'}),
    );
    expect(upCover.statusCode, 200);

    final coverAnon = await http.get(Uri.parse('$baseUrl/api/media/cover'));
    expect(coverAnon.statusCode, 401);

    final coverGet = await http.get(
      Uri.parse('$baseUrl/api/media/cover'),
      headers: {'authorization': 'Bearer $memberToken'},
    );
    expect(coverGet.statusCode, 200);
    expect(coverGet.headers['content-type'], 'image/png');

    // 3. Member without can_self_edit is blocked from direct PUT /api/me/profile (403)
    final directEdit = await http.put(
      Uri.parse('$baseUrl/api/me/profile'),
      headers: {'content-type': 'application/json', 'authorization': 'Bearer $memberToken'},
      body: jsonEncode({'full_name': 'Test Blocked', 'nickname': 'Blocked'}),
    );
    expect(directEdit.statusCode, 403);

    // 4. Member submits profile edit request -> 201
    final reqEdit = await http.post(
      Uri.parse('$baseUrl/api/me/profile-edit-requests'),
      headers: {'content-type': 'application/json', 'authorization': 'Bearer $memberToken'},
      body: jsonEncode({
        'full_name': 'Trần Thu Hà',
        'nickname': 'Hà Pro',
        'gender': 'female',
        'birth_year': 1994,
        'department': 'Giải pháp Bảo hiểm Số',
        'avatar_id': 'cat-headband',
        'reason': 'Đổi nickname và cập nhật đơn vị',
      }),
    );
    expect(reqEdit.statusCode, 201);
    final editReqId = jsonDecode(reqEdit.body)['id'] as int;

    // 5. Admin approves edit request + grants self-edit permission -> member updated & can now self-edit!
    final approveRes = await http.post(
      Uri.parse('$baseUrl/api/admin/profile-edit-requests/$editReqId/review'),
      headers: {'content-type': 'application/json', 'authorization': 'Bearer $adminToken'},
      body: jsonEncode({'action': 'approve', 'grant_self_edit': true}),
    );
    expect(approveRes.statusCode, 200);

    final meAfter = jsonDecode(
      (await http.get(Uri.parse('$baseUrl/api/auth/me'), headers: {'authorization': 'Bearer $memberToken'})).body,
    )['member'];
    expect(meAfter['nickname'], 'Hà Pro');
    expect(meAfter['department'], 'Giải pháp Bảo hiểm Số');
    expect(meAfter['can_self_edit'], isTrue);

    // Member can now self-edit directly -> 200
    final directAllowed = await http.put(
      Uri.parse('$baseUrl/api/me/profile'),
      headers: {'content-type': 'application/json', 'authorization': 'Bearer $memberToken'},
      body: jsonEncode({
        'full_name': 'Trần Thu Hà',
        'nickname': 'Hà Smash',
        'gender': 'female',
        'birth_year': 1994,
        'department': 'Giải pháp Bảo hiểm Số',
        'avatar_id': 'cat-headband',
      }),
    );
    expect(directAllowed.statusCode, 200);
  });
}
