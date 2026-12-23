import '../db/database.dart';

const List<String> kValidAvatarIds = [
  'duck-paddle',
  'cat-headband',
  'fox-glasses',
  'panda-rally',
  'frog-energy',
  'bunny-spark',
  'shiba-happy',
  'penguin-cool',
  'robot-mini',
  'unicorn-pastel',
  'tiger-pro',
  'owl-coach',
  'dragon-ace',
  'astro-smash',
  'pickle-smile',
  'octo-neon',
];

class AppQueries {
  final AppDatabase appDb;

  AppQueries(this.appDb);

  Map<int, List<Map<String, Object?>>> getLabelsByMemberIds(Iterable<int> memberIds) {
    final ids = memberIds.toSet().toList();
    if (ids.isEmpty) return {};
    final placeholders = List.filled(ids.length, '?').join(',');
    final rows = appDb.db.select(
      '''
      SELECT mla.member_id, ml.id, ml.name, ml.color, ml.description, ml.is_system
      FROM member_label_assignments mla
      JOIN member_labels ml ON ml.id = mla.label_id
      WHERE mla.member_id IN ($placeholders)
      ORDER BY ml.is_system DESC, ml.name ASC
      ''',
      ids,
    );
    final result = <int, List<Map<String, Object?>>>{};
    for (final r in rows) {
      final mid = r['member_id'] as int;
      result.putIfAbsent(mid, () => []).add({
        'id': r['id'],
        'name': r['name'],
        'color': r['color'],
        'description': r['description'],
        'is_system': (r['is_system'] as int) == 1,
      });
    }
    return result;
  }

  List<Map<String, Object?>> listLabels() {
    final rows = appDb.db.select('''
      SELECT ml.*, COUNT(mla.member_id) AS member_count
      FROM member_labels ml
      LEFT JOIN member_label_assignments mla ON mla.label_id = ml.id
      GROUP BY ml.id
      ORDER BY ml.is_system DESC, ml.name ASC
    ''');
    return rows
        .map((r) => {
              'id': r['id'],
              'name': r['name'],
              'color': r['color'],
              'description': r['description'],
              'is_system': (r['is_system'] as int) == 1,
              'member_count': r['member_count'],
            })
        .toList();
  }

  List<Map<String, Object?>> listProfiles({bool includeInactive = false, int? labelId}) {
    final where = <String>[];
    final params = <Object?>[];
    if (!includeInactive) {
      where.add('m.is_active = 1');
    }
    if (labelId != null) {
      where.add('EXISTS (SELECT 1 FROM member_label_assignments mla WHERE mla.member_id = m.id AND mla.label_id = ?)');
      params.add(labelId);
    }
    final whereClause = where.isEmpty ? '' : 'WHERE ${where.join(' AND ')}';
    final rows = appDb.db.select(
      '''
      SELECT m.id, m.full_name, m.nickname, m.email, m.phone, m.department,
             m.avatar_id, m.gender, m.birth_year, m.can_self_edit, m.role, m.pin_enabled, m.is_active, m.created_at
      FROM members m
      $whereClause
      ORDER BY CASE WHEN m.role = 'admin' THEN 0 ELSE 1 END, m.full_name ASC
      ''',
      params,
    );
    final labelMap = getLabelsByMemberIds(rows.map((r) => r['id'] as int));
    return rows.map((r) {
      final id = r['id'] as int;
      final role = r['role'] as String;
      final pinEnabled = (r['pin_enabled'] as int) == 1;
      return {
        'id': id,
        'full_name': r['full_name'],
        'nickname': r['nickname'],
        'email': r['email'],
        'phone': r['phone'],
        'department': r['department'],
        'avatar_id': r['avatar_id'],
        'gender': r['gender'] ?? 'male',
        'birth_year': r['birth_year'],
        'can_self_edit': (r['can_self_edit'] as int? ?? 0) == 1,
        'role': role,
        'pin_enabled': pinEnabled,
        'requires_pin': role == 'admin' || pinEnabled,
        'is_active': (r['is_active'] as int) == 1,
        'labels': labelMap[id] ?? [],
        'created_at': r['created_at'],
      };
    }).toList();
  }

  Map<String, Object?>? getMemberProfileDetail(int memberId) {
    final rows = appDb.db.select(
      '''
      SELECT id, full_name, nickname, email, phone, department,
             avatar_id, gender, birth_year, can_self_edit, role, pin_enabled, is_active, created_at
      FROM members
      WHERE id = ?
      ''',
      [memberId],
    );
    if (rows.isEmpty) return null;
    final r = rows.first;
    final labels = getLabelsByMemberIds([memberId])[memberId] ?? [];
    final today = AppDatabase.formatDate(DateTime.now());

    final statsRow = appDb.db.select(
      '''
      SELECT
        COUNT(CASE WHEN er.status = 'registered' THEN 1 END) AS registered_count,
        COUNT(CASE WHEN er.status = 'registered' AND (e.event_date < ? OR e.status = 'closed') THEN 1 END) AS attended_count
      FROM event_registrations er
      JOIN events e ON e.id = er.event_id
      WHERE er.member_id = ? AND e.status != 'cancelled'
      ''',
      [today, memberId],
    ).first;

    final finRow = appDb.db.select(
      '''
      SELECT
        COALESCE(SUM(CASE WHEN type = 'fund_income' AND status = 'confirmed' THEN amount ELSE 0 END), 0) AS total_paid_confirmed,
        COALESCE(SUM(CASE WHEN type = 'fund_income' AND status = 'pending' THEN amount ELSE 0 END), 0) AS total_paid_pending,
        COALESCE(SUM(CASE WHEN type = 'personal_expense' AND status IN ('self_reported', 'pending', 'confirmed') THEN amount ELSE 0 END), 0) AS total_personal_expense
      FROM transactions
      WHERE member_id = ?
      ''',
      [memberId],
    ).first;

    final recentEvents = appDb.db.select(
      '''
      SELECT e.id, e.title, e.event_date, e.start_time, e.end_time, e.status AS event_status,
             v.name AS venue_name, er.status AS registration_status, er.created_at AS registered_at
      FROM event_registrations er
      JOIN events e ON e.id = er.event_id
      JOIN venues v ON v.id = e.venue_id
      WHERE er.member_id = ?
      ORDER BY e.event_date DESC, e.start_time DESC
      LIMIT 20
      ''',
      [memberId],
    ).map((e) => Map<String, Object?>.from(e)).toList();

    final recentTxs = appDb.db.select(
      '''
      SELECT id, type, amount, description, transaction_date, status, note, review_note, receipt_file_id, created_at
      FROM transactions
      WHERE member_id = ?
      ORDER BY transaction_date DESC, id DESC
      LIMIT 20
      ''',
      [memberId],
    )
        .map((t) => {
              ...Map<String, Object?>.from(t),
              'has_receipt': t['receipt_file_id'] != null,
            })
        .toList();

    final myDues = listMemberDues(memberId);
    final unpaidDues = myDues.where((d) => d['status'] == 'unpaid' && d['collection_status'] == 'open').toList();
    final unpaidTotal = unpaidDues.fold<int>(0, (sum, d) => sum + (d['amount'] as int));
    final globalSelfEdit = (appDb.getSetting('allow_member_self_edit') ?? 'false') == 'true';
    final canSelfEdit = (r['role'] == 'admin') || ((r['can_self_edit'] as int? ?? 0) == 1) || globalSelfEdit;
    final myEditRequests = appDb.db.select(
      '''
      SELECT per.*, rb.full_name AS reviewed_by_name
      FROM profile_edit_requests per
      LEFT JOIN members rb ON rb.id = per.reviewed_by_member_id
      WHERE per.member_id = ?
      ORDER BY per.id DESC
      LIMIT 10
      ''',
      [memberId],
    ).map((e) => Map<String, Object?>.from(e)).toList();

    return {
      'id': r['id'],
      'full_name': r['full_name'],
      'nickname': r['nickname'],
      'email': r['email'],
      'phone': r['phone'],
      'department': r['department'],
      'avatar_id': r['avatar_id'],
      'gender': r['gender'] ?? 'male',
      'birth_year': r['birth_year'],
      'can_self_edit': canSelfEdit,
      'member_self_edit_flag': (r['can_self_edit'] as int? ?? 0) == 1,
      'role': r['role'],
      'pin_enabled': (r['pin_enabled'] as int) == 1,
      'requires_pin': r['role'] == 'admin' || (r['pin_enabled'] as int) == 1,
      'is_active': (r['is_active'] as int) == 1,
      'labels': labels,
      'stats': {
        'registered_sessions': statsRow['registered_count'],
        'attended_sessions': statsRow['attended_count'],
        'total_paid_confirmed': finRow['total_paid_confirmed'],
        'total_paid_pending': finRow['total_paid_pending'],
        'total_personal_expense': finRow['total_personal_expense'],
        'unpaid_dues_count': unpaidDues.length,
        'unpaid_dues_total': unpaidTotal,
      },
      'my_dues': myDues,
      'my_edit_requests': myEditRequests,
      'recent_events': recentEvents,
      'recent_transactions': recentTxs,
    };
  }

  List<Map<String, Object?>> listMemberDues(int memberId) {
    final rows = appDb.db.select(
      '''
      SELECT fci.*, fc.title AS collection_title, fc.due_date, fc.note AS collection_note,
             fc.status AS collection_status, cb.full_name AS confirmed_by_name
      FROM fund_collection_items fci
      JOIN fund_collections fc ON fc.id = fci.collection_id
      LEFT JOIN members cb ON cb.id = fci.confirmed_by_member_id
      WHERE fci.member_id = ?
      ORDER BY CASE WHEN fci.status = 'unpaid' THEN 0 ELSE 1 END, fc.id DESC
      ''',
      [memberId],
    );
    return rows.map((r) => Map<String, Object?>.from(r)).toList();
  }

  List<Map<String, Object?>> listFundCollections() {
    final cols = appDb.db.select('''
      SELECT fc.*, m.full_name AS created_by_name
      FROM fund_collections fc
      LEFT JOIN members m ON m.id = fc.created_by_member_id
      ORDER BY CASE WHEN fc.status = 'open' THEN 0 ELSE 1 END, fc.id DESC
    ''');
    if (cols.isEmpty) return [];

    final colIds = cols.map((c) => c['id'] as int).toList();
    final placeholders = List.filled(colIds.length, '?').join(',');
    final itemRows = appDb.db.select(
      '''
      SELECT fci.*,
             m.full_name, m.nickname, m.avatar_id, m.gender, m.department,
             cb.full_name AS confirmed_by_name
      FROM fund_collection_items fci
      JOIN members m ON m.id = fci.member_id
      LEFT JOIN members cb ON cb.id = fci.confirmed_by_member_id
      WHERE fci.collection_id IN ($placeholders)
      ORDER BY CASE WHEN fci.status = 'unpaid' THEN 0 ELSE 1 END, m.full_name ASC
      ''',
      colIds,
    );

    final itemsByCol = <int, List<Map<String, Object?>>>{};
    for (final r in itemRows) {
      final cid = r['collection_id'] as int;
      final nick = (r['nickname'] as String? ?? '').trim();
      itemsByCol.putIfAbsent(cid, () => []).add({
        'id': r['id'],
        'collection_id': cid,
        'member_id': r['member_id'],
        'full_name': r['full_name'],
        'nickname': nick.isNotEmpty ? nick : r['full_name'],
        'avatar_id': r['avatar_id'],
        'gender': r['gender'] ?? 'male',
        'department': r['department'],
        'amount': r['amount'],
        'status': r['status'],
        'paid_at': r['paid_at'],
        'confirmed_by_member_id': r['confirmed_by_member_id'],
        'confirmed_by_name': r['confirmed_by_name'],
        'transaction_id': r['transaction_id'],
        'note': r['note'],
      });
    }

    return cols.map((c) {
      final cid = c['id'] as int;
      final items = itemsByCol[cid] ?? [];
      var paidCount = 0;
      var collectedAmount = 0;
      var expectedAmount = 0;
      for (final it in items) {
        final amt = it['amount'] as int;
        expectedAmount += amt;
        if (it['status'] == 'paid') {
          paidCount++;
          collectedAmount += amt;
        }
      }
      final distinctAmounts = items.map((it) => it['amount'] as int).toSet();
      return {
        'id': cid,
        'title': c['title'],
        'amount_per_member': c['amount_per_member'],
        'has_custom_amounts': distinctAmounts.length > 1,
        'due_date': c['due_date'],
        'note': c['note'],
        'status': c['status'],
        'created_by_name': c['created_by_name'] ?? 'Admin',
        'created_at': c['created_at'],
        'total_count': items.length,
        'paid_count': paidCount,
        'unpaid_count': items.length - paidCount,
        'expected_amount': expectedAmount,
        'collected_amount': collectedAmount,
        'items': items,
      };
    }).toList();
  }

  List<Map<String, Object?>> listEvents({
    String scope = 'upcoming',
    int? currentMemberId,
  }) {
    final today = AppDatabase.formatDate(DateTime.now());
    String where;
    String orderBy;
    final params = <Object?>[];

    if (scope == 'past') {
      where = "WHERE e.event_date < ? OR e.status = 'closed'";
      params.add(today);
      orderBy = 'ORDER BY e.event_date DESC, e.start_time DESC';
    } else if (scope == 'all') {
      where = '';
      orderBy = 'ORDER BY e.event_date DESC, e.start_time DESC';
    } else {
      where = "WHERE e.event_date >= ? AND e.status != 'closed'";
      params.add(today);
      orderBy = 'ORDER BY e.event_date ASC, e.start_time ASC';
    }

    final rows = appDb.db.select(
      '''
      SELECT e.*, v.name AS venue_name, v.address AS venue_address, v.map_url AS venue_map_url
      FROM events e
      JOIN venues v ON v.id = e.venue_id
      $where
      $orderBy
      LIMIT 60
      ''',
      params,
    );

    if (rows.isEmpty) return [];
    final eventIds = rows.map((r) => r['id'] as int).toList();
    final placeholders = List.filled(eventIds.length, '?').join(',');
    final regRows = appDb.db.select(
      '''
      SELECT er.id, er.event_id, er.member_id, er.guest_name, er.guest_gender, er.guest_avatar_id, er.is_guest,
             m.full_name, m.nickname, m.avatar_id, m.gender AS member_gender, m.role
      FROM event_registrations er
      LEFT JOIN members m ON m.id = er.member_id
      WHERE er.event_id IN ($placeholders) AND er.status = 'registered'
      ORDER BY er.created_at ASC
      ''',
      eventIds,
    );

    final regsByEvent = <int, List<Map<String, Object?>>>{};
    for (final r in regRows) {
      final eid = r['event_id'] as int;
      regsByEvent.putIfAbsent(eid, () => []).add(Map<String, Object?>.from(r));
    }

    return rows.map((e) {
      final eid = e['id'] as int;
      final regs = regsByEvent[eid] ?? [];
      final maxPlayers = e['max_players'] as int;
      final regCount = regs.length;
      final guestCount = regs.where((r) => (r['is_guest'] as int) == 1).length;
      var maleCount = 0;
      var femaleCount = 0;
      var otherCount = 0;
      for (final r in regs) {
        final isGuest = (r['is_guest'] as int) == 1;
        final g = (isGuest ? r['guest_gender'] : r['member_gender']) as String? ?? 'male';
        if (g == 'female') {
          femaleCount++;
        } else if (g == 'male') {
          maleCount++;
        } else {
          otherCount++;
        }
      }
      final remaining = (maxPlayers - regCount).clamp(0, maxPlayers);
      final myReg = currentMemberId == null
          ? null
          : regs.where((r) => r['member_id'] == currentMemberId).firstOrNull;

      return {
        'id': eid,
        'recurring_schedule_id': e['recurring_schedule_id'],
        'title': e['title'],
        'event_date': e['event_date'],
        'start_time': e['start_time'],
        'end_time': e['end_time'],
        'venue_id': e['venue_id'],
        'venue_name': e['venue_name'],
        'venue_address': e['venue_address'],
        'venue_map_url': e['venue_map_url'],
        'max_players': maxPlayers,
        'registered_count': regCount,
        'guest_count': guestCount,
        'male_count': maleCount,
        'female_count': femaleCount,
        'other_count': otherCount,
        'remaining_slots': remaining,
        'is_full': regCount >= maxPlayers,
        'status': e['status'],
        'admin_note': e['admin_note'],
        'is_custom_override': (e['is_custom_override'] as int) == 1,
        'is_registered': myReg != null,
        'my_registration_id': myReg?['id'],
        'preview_participants': regs.take(6).map((r) {
          final isGuest = (r['is_guest'] as int) == 1;
          return {
            'id': r['id'],
            'is_guest': isGuest,
            'name': isGuest ? r['guest_name'] : r['full_name'],
            'nickname': isGuest ? r['guest_name'] : ((r['nickname'] as String? ?? '').isNotEmpty ? r['nickname'] : r['full_name']),
            'gender': isGuest ? (r['guest_gender'] ?? 'male') : (r['member_gender'] ?? 'male'),
            'avatar_id': isGuest ? (r['guest_avatar_id'] ?? 'pickle-smile') : (r['avatar_id'] ?? 'duck-paddle'),
          };
        }).toList(),
      };
    }).toList();
  }

  Map<String, Object?>? getEventDetail(int eventId, {int? currentMemberId}) {
    final rows = appDb.db.select(
      '''
      SELECT e.*, v.name AS venue_name, v.address AS venue_address,
             v.directions AS venue_directions, v.map_url AS venue_map_url, v.note AS venue_note
      FROM events e
      JOIN venues v ON v.id = e.venue_id
      WHERE e.id = ?
      ''',
      [eventId],
    );
    if (rows.isEmpty) return null;
    final e = rows.first;

    final regRows = appDb.db.select(
      '''
      SELECT er.*, m.full_name, m.nickname, m.department, m.birth_year, m.avatar_id, m.gender AS member_gender, m.role
      FROM event_registrations er
      LEFT JOIN members m ON m.id = er.member_id
      WHERE er.event_id = ? AND er.status = 'registered'
      ORDER BY er.created_at ASC
      ''',
      [eventId],
    );

    final memberIds = regRows
        .where((r) => r['member_id'] != null)
        .map((r) => r['member_id'] as int)
        .toList();
    final labelMap = getLabelsByMemberIds(memberIds);

    final participants = <Map<String, Object?>>[];
    final guests = <Map<String, Object?>>[];
    int? myRegId;
    var maleCount = 0;
    var femaleCount = 0;
    var otherCount = 0;

    for (final r in regRows) {
      final isGuest = (r['is_guest'] as int) == 1;
      final mid = r['member_id'] as int?;
      final gender = (isGuest ? r['guest_gender'] : r['member_gender']) as String? ?? 'male';
      if (gender == 'female') {
        femaleCount++;
      } else if (gender == 'male') {
        maleCount++;
      } else {
        otherCount++;
      }
      if (currentMemberId != null && mid == currentMemberId) {
        myRegId = r['id'] as int;
      }
      final memberNick = (r['nickname'] as String? ?? '').trim();
      final item = <String, Object?>{
        'registration_id': r['id'],
        'member_id': mid,
        'is_guest': isGuest,
        'name': isGuest ? r['guest_name'] : r['full_name'],
        'full_name': isGuest ? r['guest_name'] : r['full_name'],
        'nickname': isGuest ? r['guest_name'] : (memberNick.isNotEmpty ? memberNick : r['full_name']),
        'department': isGuest ? 'Khách mời / Định danh mới' : (r['department'] ?? 'Bộ phận Giải pháp Bảo hiểm'),
        'birth_year': isGuest ? null : r['birth_year'],
        'gender': gender,
        'avatar_id': isGuest ? (r['guest_avatar_id'] ?? 'pickle-smile') : (r['avatar_id'] ?? 'duck-paddle'),
        'role': isGuest ? 'guest' : r['role'],
        'labels': mid != null ? (labelMap[mid] ?? []) : [],
        'note': r['note'],
        'created_at': r['created_at'],
      };
      if (isGuest) {
        guests.add(item);
      } else {
        participants.add(item);
      }
    }

    final maxPlayers = e['max_players'] as int;
    final totalReg = participants.length + guests.length;

    return {
      'id': e['id'],
      'recurring_schedule_id': e['recurring_schedule_id'],
      'title': e['title'],
      'event_date': e['event_date'],
      'start_time': e['start_time'],
      'end_time': e['end_time'],
      'venue': {
        'id': e['venue_id'],
        'name': e['venue_name'],
        'address': e['venue_address'],
        'directions': e['venue_directions'],
        'map_url': e['venue_map_url'],
        'note': e['venue_note'],
      },
      'max_players': maxPlayers,
      'registered_count': totalReg,
      'member_count': participants.length,
      'guest_count': guests.length,
      'male_count': maleCount,
      'female_count': femaleCount,
      'other_count': otherCount,
      'remaining_slots': (maxPlayers - totalReg).clamp(0, maxPlayers),
      'is_full': totalReg >= maxPlayers,
      'status': e['status'],
      'admin_note': e['admin_note'],
      'is_custom_override': (e['is_custom_override'] as int) == 1,
      'is_registered': myRegId != null,
      'my_registration_id': myRegId,
      'participants': participants,
      'guests': guests,
    };
  }

  Map<String, Object?> getFinanceSummary({
    String? fromDate,
    String? toDate,
    int? memberId,
  }) {
    final where = <String>[];
    final params = <Object?>[];
    if (fromDate != null && fromDate.isNotEmpty) {
      where.add('transaction_date >= ?');
      params.add(fromDate);
    }
    if (toDate != null && toDate.isNotEmpty) {
      where.add('transaction_date <= ?');
      params.add(toDate);
    }
    if (memberId != null) {
      where.add('member_id = ?');
      params.add(memberId);
    }
    final filterClause = where.isEmpty ? '' : 'WHERE ${where.join(' AND ')}';

    // Official all-time fund balance (always calculated strictly from confirmed fund_income & fund_expense)
    final officialRow = appDb.db.select('''
      SELECT
        COALESCE(SUM(CASE WHEN type = 'fund_income' AND status = 'confirmed' THEN amount ELSE 0 END), 0) AS total_income,
        COALESCE(SUM(CASE WHEN type = 'fund_expense' AND status = 'confirmed' THEN amount ELSE 0 END), 0) AS total_expense,
        COUNT(CASE WHEN status = 'pending' THEN 1 END) AS pending_count,
        COALESCE(SUM(CASE WHEN status = 'pending' AND type = 'fund_income' THEN amount ELSE 0 END), 0) AS pending_income,
        COALESCE(SUM(CASE WHEN type = 'personal_expense' AND status = 'self_reported' THEN amount ELSE 0 END), 0) AS self_reported_expense
      FROM transactions
    ''').first;

    final filteredRow = appDb.db.select(
      '''
      SELECT
        COALESCE(SUM(CASE WHEN type = 'fund_income' AND status = 'confirmed' THEN amount ELSE 0 END), 0) AS total_income,
        COALESCE(SUM(CASE WHEN type = 'fund_expense' AND status = 'confirmed' THEN amount ELSE 0 END), 0) AS total_expense,
        COALESCE(SUM(CASE WHEN type = 'personal_expense' AND status IN ('self_reported', 'pending') THEN amount ELSE 0 END), 0) AS personal_expense_unconfirmed
      FROM transactions
      $filterClause
      ''',
      params,
    ).first;

    // Per-member summary
    final memberWhere = <String>[];
    final memberParams = <Object?>[];
    if (fromDate != null && fromDate.isNotEmpty) {
      memberWhere.add('t.transaction_date >= ?');
      memberParams.add(fromDate);
    }
    if (toDate != null && toDate.isNotEmpty) {
      memberWhere.add('t.transaction_date <= ?');
      memberParams.add(toDate);
    }
    final joinDateFilter = memberWhere.isEmpty ? '' : 'AND ${memberWhere.join(' AND ')}';
    final perMemberRows = appDb.db.select(
      '''
      SELECT
        m.id AS member_id,
        m.full_name,
        m.avatar_id,
        COALESCE(SUM(CASE WHEN t.type = 'fund_income' AND t.status = 'confirmed' THEN t.amount ELSE 0 END), 0) AS confirmed_income,
        COALESCE(SUM(CASE WHEN t.type = 'fund_income' AND t.status = 'pending' THEN t.amount ELSE 0 END), 0) AS pending_income,
        COALESCE(SUM(CASE WHEN t.type = 'fund_expense' AND t.status = 'confirmed' THEN t.amount ELSE 0 END), 0) AS confirmed_expense,
        COALESCE(SUM(CASE WHEN t.type = 'personal_expense' AND t.status IN ('self_reported', 'pending') THEN t.amount ELSE 0 END), 0) AS personal_self_reported
      FROM members m
      LEFT JOIN transactions t ON t.member_id = m.id $joinDateFilter
      WHERE m.is_active = 1
      GROUP BY m.id
      ORDER BY confirmed_income DESC, m.full_name ASC
      ''',
      memberParams,
    );

    final labelMap = getLabelsByMemberIds(perMemberRows.map((r) => r['member_id'] as int));
    final settings = appDb.getAllSettings();
    final officialIncome = officialRow['total_income'] as int;
    final officialExpense = officialRow['total_expense'] as int;

    return {
      'official_balance': officialIncome - officialExpense,
      'official_total_income': officialIncome,
      'official_total_expense': officialExpense,
      'pending_count': officialRow['pending_count'],
      'pending_income': officialRow['pending_income'],
      'self_reported_expense': officialRow['self_reported_expense'],
      'filtered': {
        'total_income': filteredRow['total_income'],
        'total_expense': filteredRow['total_expense'],
        'net': (filteredRow['total_income'] as int) - (filteredRow['total_expense'] as int),
        'personal_expense_unconfirmed': filteredRow['personal_expense_unconfirmed'],
      },
      'bank': {
        'bank_name': settings['bank_name'] ?? '',
        'account_number': settings['bank_account_number'] ?? '',
        'account_holder': settings['bank_account_holder'] ?? '',
        'transfer_note_template': settings['transfer_note_template'] ?? '',
        'qr_url': (settings['qr_file_id'] ?? '').isNotEmpty ? '/api/media/qr?v=${settings['qr_file_id']}' : null,
      },
      'member_totals': perMemberRows.map((r) {
        final mid = r['member_id'] as int;
        return {
          'member_id': mid,
          'full_name': r['full_name'],
          'avatar_id': r['avatar_id'],
          'labels': labelMap[mid] ?? [],
          'confirmed_income': r['confirmed_income'],
          'pending_income': r['pending_income'],
          'confirmed_expense': r['confirmed_expense'],
          'personal_self_reported': r['personal_self_reported'],
        };
      }).toList(),
    };
  }

  List<Map<String, Object?>> listTransactions({
    String? fromDate,
    String? toDate,
    String? type,
    String? status,
    int? memberId,
    int? viewerMemberId,
    bool viewerIsAdmin = false,
  }) {
    final where = <String>[];
    final params = <Object?>[];

    if (fromDate != null && fromDate.isNotEmpty) {
      where.add('t.transaction_date >= ?');
      params.add(fromDate);
    }
    if (toDate != null && toDate.isNotEmpty) {
      where.add('t.transaction_date <= ?');
      params.add(toDate);
    }
    if (type != null && type.isNotEmpty && type != 'all') {
      where.add('t.type = ?');
      params.add(type);
    }
    if (status != null && status.isNotEmpty && status != 'all') {
      where.add('t.status = ?');
      params.add(status);
    }
    if (memberId != null) {
      where.add('t.member_id = ?');
      params.add(memberId);
    }

    final whereClause = where.isEmpty ? '' : 'WHERE ${where.join(' AND ')}';
    final rows = appDb.db.select(
      '''
      SELECT t.*,
             m.full_name AS member_name, m.avatar_id AS member_avatar,
             cb.full_name AS created_by_name,
             rb.full_name AS reviewed_by_name
      FROM transactions t
      LEFT JOIN members m ON m.id = t.member_id
      LEFT JOIN members cb ON cb.id = t.created_by_member_id
      LEFT JOIN members rb ON rb.id = t.reviewed_by_member_id
      $whereClause
      ORDER BY t.transaction_date DESC, t.id DESC
      LIMIT 200
      ''',
      params,
    );

    if (rows.isEmpty) return [];
    final txIds = rows.map((r) => r['id'] as int).toList();
    final placeholders = List.filled(txIds.length, '?').join(',');
    final histRows = appDb.db.select(
      '''
      SELECT * FROM transaction_history
      WHERE transaction_id IN ($placeholders)
      ORDER BY created_at ASC, id ASC
      ''',
      txIds,
    );
    final histByTx = <int, List<Map<String, Object?>>>{};
    for (final h in histRows) {
      final tid = h['transaction_id'] as int;
      histByTx.putIfAbsent(tid, () => []).add(Map<String, Object?>.from(h));
    }

    return rows.map((r) {
      final receiptId = r['receipt_file_id'] as String?;
      final mid = r['member_id'] as int?;
      final createdBy = r['created_by_member_id'] as int?;
      final canViewReceipt = receiptId != null &&
          (viewerIsAdmin || (viewerMemberId != null && (viewerMemberId == mid || viewerMemberId == createdBy)));

      return {
        'id': r['id'],
        'type': r['type'],
        'amount': r['amount'],
        'description': r['description'],
        'transaction_date': r['transaction_date'],
        'member_id': mid,
        'member_name': r['member_name'] ?? 'Quỹ chung',
        'member_avatar': r['member_avatar'] ?? 'pickle-smile',
        'created_by_member_id': createdBy,
        'created_by_name': r['created_by_name'] ?? 'Hệ thống',
        'status': r['status'],
        'note': r['note'],
        'has_receipt': receiptId != null,
        'receipt_url': canViewReceipt ? '/api/media/$receiptId' : null,
        'reviewed_by_member_id': r['reviewed_by_member_id'],
        'reviewed_by_name': r['reviewed_by_name'],
        'reviewed_at': r['reviewed_at'],
        'review_note': r['review_note'],
        'created_at': r['created_at'],
        'history': histByTx[r['id'] as int] ?? [],
      };
    }).toList();
  }
}
