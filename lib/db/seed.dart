import '../config.dart';
import '../security/pin_hasher.dart';
import '../services/media_service.dart';
import '../services/schedule_service.dart';
import 'database.dart';

class SeedResult {
  final bool seeded;
  final String? initialAdminPinUsed;
  final bool usedDefaultDevPin;

  SeedResult({
    required this.seeded,
    this.initialAdminPinUsed,
    this.usedDefaultDevPin = false,
  });
}

class DatabaseSeeder {
  final AppDatabase appDb;
  final MediaService mediaService;
  final ScheduleService scheduleService;
  final AppConfig config;

  DatabaseSeeder({
    required this.appDb,
    required this.mediaService,
    required this.scheduleService,
    required this.config,
  });

  SeedResult seedIfEmpty() {
    final existingMembers = appDb.db.select('SELECT COUNT(*) AS c FROM members').first['c'] as int;
    if (existingMembers > 0) {
      // Ensure upcoming events exist on restart
      scheduleService.generateUpcomingEvents();
      _ensureSampleCollectionForUpgradedDb();
      return SeedResult(seeded: false);
    }

    final envPin = config.adminInitPin?.trim();
    final bool usedDefaultDevPin = envPin == null || !PinHasher.isValidPinFormat(envPin);
    final adminPin = usedDefaultDevPin ? '2468' : envPin;
    final adminPinHash = PinHasher.hashPin(adminPin);

    final now = DateTime.now();
    final today = DateTime(now.year, now.month, now.day);
    final nowIso = AppDatabase.nowIso();

    // Generate default sample QR SVG stored in private media folder
    final sampleQr = mediaService.saveSystemSvg(
      svgContent: _sampleQrSvg,
      originalName: 'tcb-quy-pickleball-mau.svg',
      purpose: 'qr',
    );

    appDb.inTransaction(() {
      // 1. Default app settings
      final defaults = <String, String>{
        'group_name': 'CLB Pickleball Giải pháp Bảo hiểm',
        'organization_name': 'Bộ phận Giải pháp Bảo hiểm • Techcombank',
        'welcome_message': 'Chào đồng đội! Chọn buổi chơi trong tuần để giữ sân nhé.',
        'bank_name': 'Techcombank',
        'bank_account_number': '1903 6868 2026 88',
        'bank_account_holder': 'NGUYEN MINH QUAN',
        'transfer_note_template': 'TCB PB [Ten] Dong quy thang',
        'qr_file_id': sampleQr.id,
        'default_weeks_ahead': '4',
        'schedule_effective_from': AppDatabase.formatDate(today),
        'default_invite_expiry_hours': '168',
        'pin_notice':
            'Mã PIN giúp bảo vệ hồ sơ khỏi chọn nhầm trong nội bộ nhóm, không thay thế đăng nhập SSO chính thức.',
      };
      for (final entry in defaults.entries) {
        appDb.setSetting(entry.key, entry.value);
      }

      // 2. Member labels
      final labelRows = [
        ('Đánh cố định', '#059669', 'Thành viên tham gia đều hàng tuần và đóng quỹ cố định', 1),
        ('Tham gia xé vé', '#d97706', 'Thành viên tham gia linh hoạt theo từng buổi', 1),
        ('Mới nhập môn', '#2563eb', 'Thành viên mới làm quen bộ môn Pickleball', 0),
      ];
      final labelIds = <String, int>{};
      for (final l in labelRows) {
        appDb.db.execute(
          '''
          INSERT INTO member_labels (name, color, description, is_system, created_at)
          VALUES (?, ?, ?, ?, ?)
          ''',
          [l.$1, l.$2, l.$3, l.$4, nowIso],
        );
        labelIds[l.$1] = appDb.db.lastInsertRowId;
      }

      // 3. Members
      final sampleMembers = [
        (
          'Nguyễn Minh Quân',
          'Quân Admin',
          'quan.nm@techcombank.com.vn',
          'admin',
          'tiger-pro',
          adminPinHash,
          1,
          ['Đánh cố định'],
          'male',
          1991,
        ),
        (
          'Trần Thu Hà',
          'Hà',
          'ha.tt@techcombank.com.vn',
          'member',
          'cat-headband',
          null,
          0,
          ['Đánh cố định'],
          'female',
          1994,
        ),
        (
          'Lê Hoàng Nam',
          'Nam',
          'nam.lh@techcombank.com.vn',
          'member',
          'duck-paddle',
          null,
          0,
          ['Đánh cố định'],
          'male',
          1993,
        ),
        (
          'Phạm Bảo Ngọc',
          'Ngọc',
          'ngoc.pb@techcombank.com.vn',
          'member',
          'bunny-spark',
          null,
          0,
          ['Đánh cố định'],
          'female',
          1996,
        ),
        (
          'Đỗ Quốc Khánh',
          'Khánh',
          'khanh.dq@techcombank.com.vn',
          'member',
          'fox-glasses',
          null,
          0,
          ['Đánh cố định'],
          'male',
          1992,
        ),
        (
          'Vũ Thảo Linh',
          'Linh',
          'linh.vt@techcombank.com.vn',
          'member',
          'unicorn-pastel',
          null,
          0,
          ['Tham gia xé vé'],
          'female',
          1997,
        ),
        (
          'Bùi Đức Anh',
          'Đức Anh',
          'anh.bd@techcombank.com.vn',
          'member',
          'shiba-happy',
          null,
          0,
          ['Đánh cố định'],
          'male',
          1995,
        ),
        (
          'Ngô Phương Anh',
          'Phương Anh',
          'anh.np@techcombank.com.vn',
          'member',
          'panda-rally',
          null,
          0,
          ['Tham gia xé vé', 'Mới nhập môn'],
          'female',
          1998,
        ),
        (
          'Hoàng Tuấn Kiệt',
          'Kiệt',
          'kiet.ht@techcombank.com.vn',
          'member',
          'frog-energy',
          null,
          0,
          ['Tham gia xé vé'],
          'male',
          1994,
        ),
        (
          'Đinh Mai Chi',
          'Chi',
          'chi.dm@techcombank.com.vn',
          'member',
          'penguin-cool',
          null,
          0,
          ['Mới nhập môn', 'Tham gia xé vé'],
          'female',
          1999,
        ),
      ];

      final memberIds = <String, int>{};
      for (final m in sampleMembers) {
        appDb.db.execute(
          '''
          INSERT INTO members
          (full_name, nickname, email, department, avatar_id, gender, birth_year, role, pin_hash, pin_enabled, is_active, created_at, updated_at)
          VALUES (?, ?, ?, 'Bộ phận Giải pháp Bảo hiểm', ?, ?, ?, ?, ?, ?, 1, ?, ?)
          ''',
          [m.$1, m.$2, m.$3, m.$5, m.$9, m.$10, m.$4, m.$6, m.$7, nowIso, nowIso],
        );
        final id = appDb.db.lastInsertRowId;
        memberIds[m.$1] = id;
        for (final labelName in m.$8) {
          final lid = labelIds[labelName];
          if (lid != null) {
            appDb.db.execute(
              'INSERT INTO member_label_assignments (member_id, label_id, assigned_at) VALUES (?, ?, ?)',
              [id, lid, nowIso],
            );
          }
        }
      }

      // 4. Venues
      appDb.db.execute(
        '''
        INSERT INTO venues (name, address, directions, map_url, note, is_active, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, 1, ?, ?)
        ''',
        [
          'Sân Pickleball Mỹ Đình Indoor',
          'Ngõ 18 Lê Đức Thọ, Nam Từ Liêm, Hà Nội',
          'Đi cổng số 2, rẽ phải vào nhà thi đấu có mái che, gửi xe máy miễn phí trước sảnh.',
          'https://maps.google.com/?q=My+Dinh+Pickleball+Ha+Noi',
          'Có mái che, 2 sân số 3 và số 4 đặt cố định, có nước lọc và chỗ tắm.',
          nowIso,
          nowIso,
        ],
      );
      final venue1Id = appDb.db.lastInsertRowId;

      appDb.db.execute(
        '''
        INSERT INTO venues (name, address, directions, map_url, note, is_active, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, 1, ?, ?)
        ''',
        [
          'Cụm Sân Pickleball Tây Hồ Riverside',
          '156 Trích Sài, Tây Hồ, Hà Nội',
          'Cổng đối diện hồ Tây, đi thẳng 50m tới khu sân ngoài trời có đèn LED.',
          'https://maps.google.com/?q=Trich+Sai+Tay+Ho+Ha+Noi',
          'Sân thoáng mát, phù hợp giao lưu thứ 5 cuối ngày, nên mang áo khoác nhẹ mùa lạnh.',
          nowIso,
          nowIso,
        ],
      );
      final venue2Id = appDb.db.lastInsertRowId;

      // 5. Recurring schedules (Tuesday & Thursday 18:00 - 20:00)
      final effectiveFrom = AppDatabase.formatDate(today);
      appDb.db.execute(
        '''
        INSERT INTO recurring_schedules
        (title, day_of_week, start_time, end_time, venue_id, max_players, note, effective_from, weeks_ahead, is_active, created_at, updated_at)
        VALUES (?, 2, '18:00', '20:00', ?, 12, ?, ?, 4, 1, ?, ?)
        ''',
        [
          'Kèo Thứ 3 • Giải pháp Bảo hiểm',
          venue1Id,
          '2 sân trong nhà (sân 3 & 4). Nhớ mang giày đế bằng không để lại vệt.',
          effectiveFrom,
          nowIso,
          nowIso,
        ],
      );
      final schedTueId = appDb.db.lastInsertRowId;

      appDb.db.execute(
        '''
        INSERT INTO recurring_schedules
        (title, day_of_week, start_time, end_time, venue_id, max_players, note, effective_from, weeks_ahead, is_active, created_at, updated_at)
        VALUES (?, 4, '18:00', '20:00', ?, 10, ?, ?, 4, 1, ?, ?)
        ''',
        [
          'Kèo Thứ 5 • Giao lưu & Xé vé',
          venue2Id,
          'Khuyến khích anh chị em mới tham gia khởi động từ 17:50.',
          effectiveFrom,
          nowIso,
          nowIso,
        ],
      );
      final schedThuId = appDb.db.lastInsertRowId;

      // Create one completed past event (4 days ago) so participation stats are meaningful
      final pastDate = AppDatabase.formatDate(today.subtract(const Duration(days: 4)));
      appDb.db.execute(
        '''
        INSERT INTO events
        (recurring_schedule_id, title, event_date, start_time, end_time, venue_id, max_players, status, admin_note, is_custom_override, created_at, updated_at)
        VALUES (?, ?, ?, '18:00', '20:00', ?, 12, 'closed', ?, 1, ?, ?)
        ''',
        [
          schedTueId,
          'Kèo Tuần Trước • Khởi động tháng mới',
          pastDate,
          venue1Id,
          'Buổi chơi rất vui, đủ 2 sân đánh xoay vòng.',
          nowIso,
          nowIso,
        ],
      );
      final pastEventId = appDb.db.lastInsertRowId;

      for (final name in [
        'Nguyễn Minh Quân',
        'Trần Thu Hà',
        'Lê Hoàng Nam',
        'Phạm Bảo Ngọc',
        'Đỗ Quốc Khánh',
        'Bùi Đức Anh',
      ]) {
        appDb.db.execute(
          '''
          INSERT INTO event_registrations
          (event_id, member_id, is_guest, status, created_at, updated_at)
          VALUES (?, ?, 0, 'registered', ?, ?)
          ''',
          [pastEventId, memberIds[name], nowIso, nowIso],
        );
      }

      // 6. Transactions (confirmed income, confirmed expense, pending income, self-reported personal expense)
      final adminId = memberIds['Nguyễn Minh Quân']!;
      final haId = memberIds['Trần Thu Hà']!;
      final namId = memberIds['Lê Hoàng Nam']!;
      final ngocId = memberIds['Phạm Bảo Ngọc']!;
      final khanhId = memberIds['Đỗ Quốc Khánh']!;
      final linhId = memberIds['Vũ Thảo Linh']!;
      final ducAnhId = memberIds['Bùi Đức Anh']!;

      void addTx({
        required String type,
        required int amount,
        required String desc,
        required int daysAgo,
        required int memberId,
        required int createdBy,
        required String status,
        String note = '',
        int? reviewedBy,
        String reviewNote = '',
      }) {
        final dateStr = AppDatabase.formatDate(today.subtract(Duration(days: daysAgo)));
        appDb.db.execute(
          '''
          INSERT INTO transactions
          (type, amount, description, transaction_date, member_id, created_by_member_id, status, note, reviewed_by_member_id, reviewed_at, review_note, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ''',
          [
            type,
            amount,
            desc,
            dateStr,
            memberId,
            createdBy,
            status,
            note,
            reviewedBy,
            reviewedBy != null ? nowIso : null,
            reviewNote,
            nowIso,
            nowIso,
          ],
        );
        final txId = appDb.db.lastInsertRowId;
        final actorName = sampleMembers
            .firstWhere((e) => memberIds[e.$1] == createdBy)
            .$1;
        appDb.db.execute(
          '''
          INSERT INTO transaction_history
          (transaction_id, action, actor_member_id, actor_name, old_status, new_status, note, created_at)
          VALUES (?, 'created', ?, ?, '', ?, ?, ?)
          ''',
          [txId, createdBy, actorName, status, desc, nowIso],
        );
        if (reviewedBy != null && status == 'confirmed' && createdBy != reviewedBy) {
          appDb.db.execute(
            '''
            INSERT INTO transaction_history
            (transaction_id, action, actor_member_id, actor_name, old_status, new_status, note, created_at)
            VALUES (?, 'confirmed', ?, 'Nguyễn Minh Quân', 'pending', 'confirmed', ?, ?)
            ''',
            [txId, reviewedBy, reviewNote, nowIso],
          );
        }
      }

      addTx(
        type: 'fund_income',
        amount: 500000,
        desc: 'Đóng quỹ cố định tháng này',
        daysAgo: 10,
        memberId: adminId,
        createdBy: adminId,
        status: 'confirmed',
        reviewedBy: adminId,
      );
      addTx(
        type: 'fund_income',
        amount: 500000,
        desc: 'Đóng quỹ cố định tháng này',
        daysAgo: 9,
        memberId: haId,
        createdBy: haId,
        status: 'confirmed',
        reviewedBy: adminId,
        reviewNote: 'Đã nhận qua Techcombank',
      );
      addTx(
        type: 'fund_income',
        amount: 500000,
        desc: 'Đóng quỹ cố định tháng này',
        daysAgo: 8,
        memberId: namId,
        createdBy: namId,
        status: 'confirmed',
        reviewedBy: adminId,
        reviewNote: 'Đã đối soát sao kê',
      );
      addTx(
        type: 'fund_income',
        amount: 500000,
        desc: 'Đóng quỹ cố định tháng này',
        daysAgo: 7,
        memberId: ngocId,
        createdBy: ngocId,
        status: 'confirmed',
        reviewedBy: adminId,
        reviewNote: 'Đã xác nhận',
      );
      addTx(
        type: 'fund_income',
        amount: 500000,
        desc: 'Đóng quỹ cố định tháng này',
        daysAgo: 6,
        memberId: khanhId,
        createdBy: khanhId,
        status: 'confirmed',
        reviewedBy: adminId,
        reviewNote: 'Đã xác nhận',
      );
      addTx(
        type: 'fund_expense',
        amount: 960000,
        desc: 'Đặt cọc thuê 2 sân Mỹ Đình Indoor (tuần 1 & tuần 2)',
        daysAgo: 5,
        memberId: adminId,
        createdBy: adminId,
        status: 'confirmed',
        note: '2 sân x 2 giờ x 2 buổi',
        reviewedBy: adminId,
      );
      addTx(
        type: 'fund_expense',
        amount: 320000,
        desc: 'Mua 2 hộp bóng Pickleball Franklin X-40',
        daysAgo: 4,
        memberId: haId,
        createdBy: adminId,
        status: 'confirmed',
        note: 'Bóng thi đấu màu vàng neon',
        reviewedBy: adminId,
      );
      // Pending member fund deposit (for Admin to review!)
      addTx(
        type: 'fund_income',
        amount: 500000,
        desc: 'Nộp quỹ cố định tháng này',
        daysAgo: 1,
        memberId: ducAnhId,
        createdBy: ducAnhId,
        status: 'pending',
        note: 'Em vừa CK qua TCB lúc 14:20',
      );
      addTx(
        type: 'fund_income',
        amount: 100000,
        desc: 'Đóng tiền xé vé buổi Thứ 5',
        daysAgo: 1,
        memberId: linhId,
        createdBy: linhId,
        status: 'pending',
        note: 'Xé vé 1 buổi',
      );
      // Self-reported personal expense (does NOT change official fund balance!)
      addTx(
        type: 'personal_expense',
        amount: 145000,
        desc: 'Mua nước điện giải & đá lạnh cho cả đội buổi Thứ 3',
        daysAgo: 2,
        memberId: namId,
        createdBy: namId,
        status: 'self_reported',
        note: 'Nam tự ứng trước mua 1 thùng nước ở siêu thị gần sân',
      );

      // Avoid unused variable warning
      assert(schedThuId > 0);

      // 7. Sample Fund Collection ("Đóng quỹ cố định tháng 12") so Admin & Players can try dues checklist right away
      final dueDateStr = AppDatabase.formatDate(today.add(const Duration(days: 7)));
      appDb.db.execute(
        '''
        INSERT INTO fund_collections
        (title, amount_per_member, due_date, note, status, created_by_member_id, created_at, updated_at)
        VALUES (?, 500000, ?, ?, 'open', ?, ?, ?)
        ''',
        [
          'Đóng quỹ cố định tháng này',
          dueDateStr,
          'Thu quỹ cố định thuê sân & mua bóng hàng tuần cho nhóm Đánh cố định.',
          adminId,
          nowIso,
          nowIso,
        ],
      );
      final colId = appDb.db.lastInsertRowId;

      // Mark already-paid members as paid and remaining fixed members as unpaid
      final paidFixed = [adminId, haId, namId, ngocId, khanhId];
      for (final mid in paidFixed) {
        final txRow = appDb.db.select(
          "SELECT id FROM transactions WHERE member_id = ? AND type = 'fund_income' AND status = 'confirmed' ORDER BY id DESC LIMIT 1",
          [mid],
        );
        appDb.db.execute(
          '''
          INSERT OR IGNORE INTO fund_collection_items
          (collection_id, member_id, amount, status, paid_at, confirmed_by_member_id, transaction_id, created_at)
          VALUES (?, ?, 500000, 'paid', ?, ?, ?, ?)
          ''',
          [colId, mid, nowIso, adminId, txRow.isNotEmpty ? txRow.first['id'] : null, nowIso],
        );
      }
      for (final mid in [ducAnhId, linhId]) {
        appDb.db.execute(
          '''
          INSERT OR IGNORE INTO fund_collection_items
          (collection_id, member_id, amount, status, created_at)
          VALUES (?, ?, 500000, 'unpaid', ?)
          ''',
          [colId, mid, nowIso],
        );
      }
    });

    // Generate upcoming events from recurring schedules (4 weeks ahead)
    scheduleService.generateUpcomingEvents(referenceDate: today);

    // Populate first upcoming event with sample registrations + guest logs + invite link
    final upcomingEvents = appDb.db.select('''
      SELECT id, title FROM events
      WHERE event_date >= ? AND status = 'open'
      ORDER BY event_date ASC, start_time ASC
      LIMIT 2
    ''', [AppDatabase.formatDate(today)]);

    if (upcomingEvents.isNotEmpty) {
      final firstEventId = upcomingEvents.first['id'] as int;
      final adminRow = appDb.db.select("SELECT id FROM members WHERE role = 'admin' LIMIT 1");
      final adminId = adminRow.first['id'] as int;
      final memberRows = appDb.db.select('SELECT id, full_name FROM members ORDER BY id ASC LIMIT 6');

      appDb.inTransaction(() {
        for (final m in memberRows) {
          appDb.db.execute(
            '''
            INSERT OR IGNORE INTO event_registrations
            (event_id, member_id, is_guest, status, created_at, updated_at)
            VALUES (?, ?, 0, 'registered', ?, ?)
            ''',
            [firstEventId, m['id'], nowIso, nowIso],
          );
        }

        // Create an active sample invite link
        final inviteToken = PinHasher.generateToken(12);
        final expiresAt = DateTime.now().toUtc().add(const Duration(days: 7)).toIso8601String();
        appDb.db.execute(
          '''
          INSERT INTO invite_links
          (token, event_id, title, created_by_member_id, expires_at, uses_count, created_at)
          VALUES (?, ?, 'Mời đồng nghiệp giao lưu tuần này', ?, ?, 2, ?)
          ''',
          [inviteToken, firstEventId, adminId, expiresAt, nowIso],
        );
        final inviteId = appDb.db.lastInsertRowId;

        // Add 2 sample guest registrations + guest logs
        for (final guest in [
          ('Nguyễn Hải Đăng', 'Bạn của Lê Hoàng Nam • Khối Bán lẻ', 'male'),
          ('Trịnh Minh Thư', 'Đồng nghiệp phòng Sản phẩm BH', 'female'),
        ]) {
          final norm = guest.$1.trim().toLowerCase();
          appDb.db.execute(
            '''
            INSERT OR IGNORE INTO event_registrations
            (event_id, member_id, guest_name, guest_name_normalized, guest_gender, is_guest, note, invite_link_id, status, created_at, updated_at)
            VALUES (?, NULL, ?, ?, ?, 1, ?, ?, 'registered', ?, ?)
            ''',
            [firstEventId, guest.$1, norm, guest.$3, guest.$2, inviteId, nowIso, nowIso],
          );
          final regId = appDb.db.lastInsertRowId;
          appDb.db.execute(
            '''
            INSERT INTO guest_registration_logs
            (event_id, registration_id, guest_name, guest_name_normalized, guest_gender, invite_link_id, note, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            ''',
            [firstEventId, regId, guest.$1, norm, guest.$3, inviteId, guest.$2, nowIso],
          );
        }

        appDb.logAudit(
          actorMemberId: adminId,
          actorName: 'Hệ thống',
          action: 'system.seed',
          targetType: 'system',
          details: {'message': 'Khởi tạo dữ liệu mẫu ban đầu'},
        );
      });
    }

    return SeedResult(
      seeded: true,
      initialAdminPinUsed: adminPin,
      usedDefaultDevPin: usedDefaultDevPin,
    );
  }

  void _ensureSampleCollectionForUpgradedDb() {
    final existingCols = appDb.db.select('SELECT COUNT(*) AS c FROM fund_collections').first['c'] as int;
    if (existingCols > 0) return;

    final adminRows = appDb.db.select("SELECT id FROM members WHERE role = 'admin' ORDER BY id ASC LIMIT 1");
    if (adminRows.isEmpty) return;
    final adminId = adminRows.first['id'] as int;

    final members = appDb.db.select('SELECT id FROM members WHERE is_active = 1 ORDER BY id ASC LIMIT 7');
    if (members.isEmpty) return;

    final now = DateTime.now();
    final today = DateTime(now.year, now.month, now.day);
    final dueDateStr = AppDatabase.formatDate(today.add(const Duration(days: 7)));
    final nowIso = AppDatabase.nowIso();

    appDb.inTransaction(() {
      appDb.db.execute(
        '''
        INSERT INTO fund_collections
        (title, amount_per_member, due_date, note, status, created_by_member_id, created_at, updated_at)
        VALUES (?, 500000, ?, ?, 'open', ?, ?, ?)
        ''',
        [
          'Đóng quỹ cố định tháng ${today.month}/${today.year}',
          dueDateStr,
          'Thu quỹ thuê sân & bóng hàng tuần. Chuyển khoản xong Admin sẽ bấm xác nhận.',
          adminId,
          nowIso,
          nowIso,
        ],
      );
      final colId = appDb.db.lastInsertRowId;

      for (var i = 0; i < members.length; i++) {
        final mid = members[i]['id'] as int;
        final txRow = appDb.db.select(
          "SELECT id FROM transactions WHERE member_id = ? AND type = 'fund_income' AND status = 'confirmed' ORDER BY id DESC LIMIT 1",
          [mid],
        );
        final alreadyPaid = txRow.isNotEmpty;
        appDb.db.execute(
          '''
          INSERT OR IGNORE INTO fund_collection_items
          (collection_id, member_id, amount, status, paid_at, confirmed_by_member_id, transaction_id, created_at)
          VALUES (?, ?, 500000, ?, ?, ?, ?, ?)
          ''',
          [
            colId,
            mid,
            alreadyPaid ? 'paid' : 'unpaid',
            alreadyPaid ? nowIso : null,
            alreadyPaid ? adminId : null,
            alreadyPaid ? txRow.first['id'] : null,
            nowIso,
          ],
        );
      }
    });
  }
}

const String _sampleQrSvg = '''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 380" width="320" height="380">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#fff5f5"/>
      <stop offset="100%" stop-color="#ecfdf5"/>
    </linearGradient>
  </defs>
  <rect width="320" height="380" rx="24" fill="url(#bg)"/>
  <rect x="16" y="16" width="288" height="348" rx="18" fill="#ffffff" stroke="#e2e8f0" stroke-width="2"/>
  <rect x="16" y="16" width="288" height="54" rx="18" fill="#e11d48"/>
  <rect x="16" y="50" width="288" height="20" fill="#e11d48"/>
  <text x="160" y="42" text-anchor="middle" fill="#ffffff" font-family="Arial, sans-serif" font-size="14" font-weight="bold">TECHCOMBANK • QUỸ PICKLEBALL</text>
  <text x="160" y="61" text-anchor="middle" fill="#ffe4e6" font-family="Arial, sans-serif" font-size="11">Bộ phận Giải pháp Bảo hiểm (QR Mẫu)</text>
  <g transform="translate(60, 88)" fill="#0f172a">
    <rect x="0" y="0" width="54" height="54" rx="6" fill="none" stroke="#0f172a" stroke-width="8"/>
    <rect x="15" y="15" width="24" height="24" rx="3" fill="#e11d48"/>
    <rect x="146" y="0" width="54" height="54" rx="6" fill="none" stroke="#0f172a" stroke-width="8"/>
    <rect x="161" y="15" width="24" height="24" rx="3" fill="#059669"/>
    <rect x="0" y="146" width="54" height="54" rx="6" fill="none" stroke="#0f172a" stroke-width="8"/>
    <rect x="15" y="161" width="24" height="24" rx="3" fill="#0f172a"/>
    <rect x="72" y="8" width="12" height="12"/><rect x="96" y="8" width="12" height="12"/><rect x="120" y="8" width="12" height="12"/>
    <rect x="72" y="32" width="24" height="12"/><rect x="108" y="32" width="24" height="12"/>
    <rect x="8" y="72" width="12" height="24"/><rect x="32" y="72" width="24" height="12"/><rect x="72" y="72" width="12" height="12"/>
    <rect x="120" y="72" width="24" height="12"/><rect x="156" y="72" width="12" height="24"/><rect x="180" y="72" width="12" height="12"/>
    <rect x="80" y="80" width="40" height="40" rx="10" fill="#10b981"/>
    <circle cx="100" cy="100" r="11" fill="#fef08a"/>
    <circle cx="96" cy="96" r="2" fill="#065f46"/><circle cx="104" cy="96" r="2" fill="#065f46"/>
    <circle cx="100" cy="105" r="2" fill="#065f46"/>
    <rect x="8" y="108" width="24" height="12"/><rect x="44" y="108" width="24" height="12"/>
    <rect x="132" y="108" width="12" height="24"/><rect x="156" y="120" width="36" height="12"/>
    <rect x="72" y="136" width="12" height="24"/><rect x="96" y="136" width="24" height="12"/>
    <rect x="72" y="172" width="36" height="12"/><rect x="120" y="156" width="12" height="36"/>
    <rect x="144" y="148" width="24" height="12"/><rect x="176" y="148" width="16" height="24"/>
    <rect x="144" y="176" width="48" height="16"/>
  </g>
  <text x="160" y="318" text-anchor="middle" fill="#0f172a" font-family="Arial, sans-serif" font-size="13" font-weight="bold">NGUYEN MINH QUAN</text>
  <text x="160" y="336" text-anchor="middle" fill="#475569" font-family="Arial, sans-serif" font-size="12">1903 6868 2026 88 • Techcombank</text>
  <text x="160" y="354" text-anchor="middle" fill="#94a3b8" font-family="Arial, sans-serif" font-size="10">Admin có thể thay ảnh VietQR thật trong Cài đặt</text>
</svg>''';
