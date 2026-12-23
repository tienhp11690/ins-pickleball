import 'dart:io';
import 'package:path/path.dart' as p;
import 'package:tcb_pickleball/config.dart';
import 'package:tcb_pickleball/db/database.dart';

/// Cleans all seeded/mock data from SQLite so the club can start with real data,
/// while preserving real authenticated Supabase accounts (and configured ADMIN_EMAILS)
/// plus the 3 default member labels and basic club branding.
///
/// Automatically creates a backup in `data/backups/pre-clean-<timestamp>.db` first.
void main() {
  final config = AppConfig.fromEnv();
  final dbFile = File(config.dbPath);
  if (!dbFile.existsSync()) {
    print('Không tìm thấy file database tại ${config.dbPath}. Không có gì để dọn.');
    return;
  }

  final appDb = AppDatabase.open(config.dbPath);
  try {
    // 1. Safety backup before cleaning
    final backupDir = Directory(config.backupsDir);
    if (!backupDir.existsSync()) {
      backupDir.createSync(recursive: true);
    }
    final ts = DateTime.now().toUtc().toIso8601String().replaceAll(':', '-').replaceAll('.', '-');
    final backupPath = p.join(config.backupsDir, 'pre-clean-$ts.db');
    appDb.backupTo(backupPath);
    print('[BACKUP] Đã sao lưu DB trước khi dọn tại: $backupPath');

    // 2. Identify real accounts to preserve (Supabase-authenticated or in ADMIN_EMAILS)
    final allMembers = appDb.db.select(
      'SELECT id, full_name, email, role, external_auth_provider, external_auth_subject FROM members ORDER BY id ASC',
    );
    final keepIds = <int>[];
    for (final m in allMembers) {
      final id = m['id'] as int;
      final email = (m['email'] as String? ?? '').trim().toLowerCase();
      final extProvider = (m['external_auth_provider'] as String? ?? '').trim();
      final isReal = extProvider.isNotEmpty || (email.isNotEmpty && config.adminEmails.contains(email));
      if (isReal) {
        keepIds.add(id);
      }
    }

    print('[KEEP] Giữ lại ${keepIds.length} tài khoản thật: $keepIds');

    appDb.inTransaction(() {
      // Clear operational & financial mock tables
      appDb.db.execute('DELETE FROM fund_collection_items');
      appDb.db.execute('DELETE FROM fund_collections');
      appDb.db.execute('DELETE FROM transaction_history');
      appDb.db.execute('DELETE FROM transactions');
      appDb.db.execute('DELETE FROM guest_registration_logs');
      appDb.db.execute('DELETE FROM event_registrations');
      appDb.db.execute('DELETE FROM invite_links');
      appDb.db.execute('DELETE FROM events');
      appDb.db.execute('DELETE FROM recurring_schedules');
      appDb.db.execute('DELETE FROM venues');
      appDb.db.execute('DELETE FROM profile_edit_requests');
      appDb.db.execute('DELETE FROM pin_attempts');
      appDb.db.execute('DELETE FROM media_files');
      appDb.db.execute('DELETE FROM club_assets');
      appDb.db.execute('DELETE FROM audit_logs');

      // Delete mock members & their sessions/labels while preserving real accounts
      if (keepIds.isNotEmpty) {
        final ph = List.filled(keepIds.length, '?').join(',');
        appDb.db.execute('DELETE FROM member_label_assignments WHERE member_id NOT IN ($ph)', keepIds);
        appDb.db.execute('DELETE FROM sessions WHERE member_id NOT IN ($ph)', keepIds);
        appDb.db.execute('DELETE FROM members WHERE id NOT IN ($ph)', keepIds);
      } else {
        appDb.db.execute('DELETE FROM member_label_assignments');
        appDb.db.execute('DELETE FROM sessions');
        appDb.db.execute('DELETE FROM members');
      }

      // Reset mock bank & QR settings so Admin can configure real info
      appDb.setSetting('bank_name', 'Techcombank');
      appDb.setSetting('bank_account_number', '');
      appDb.setSetting('bank_account_holder', '');
      appDb.setSetting('transfer_note_template', 'TCB PB [Ten] Dong quy');
      appDb.setSetting('qr_file_id', '');
      appDb.setSetting('club_cover_file_id', '');
      appDb.setSetting('welcome_message', 'Chào mừng các thành viên! Chọn buổi chơi trong tuần để giữ sân nhé.');

      // Reset AUTOINCREMENT counters on emptied tables for clean IDs starting from 1
      for (final tbl in [
        'fund_collections',
        'fund_collection_items',
        'transactions',
        'transaction_history',
        'events',
        'event_registrations',
        'recurring_schedules',
        'venues',
        'invite_links',
        'guest_registration_logs',
        'profile_edit_requests',
        'audit_logs',
      ]) {
        appDb.db.execute('DELETE FROM sqlite_sequence WHERE name = ?', [tbl]);
      }

      appDb.logAudit(
        actorMemberId: keepIds.isNotEmpty ? keepIds.first : null,
        actorName: 'Hệ thống',
        action: 'system.clean_mock_data',
        targetType: 'system',
        details: {'kept_member_ids': keepIds},
      );
    });

    // 3. Remove mock uploaded files on disk
    final uploadsDir = Directory(config.uploadsDir);
    if (uploadsDir.existsSync()) {
      for (final entity in uploadsDir.listSync()) {
        if (entity is File) {
          entity.deleteSync();
        }
      }
    }

    final remainingMembers = appDb.db.select('SELECT id, full_name, email, role FROM members');
    final remainingLabels = appDb.db.select('SELECT id, name FROM member_labels');
    print('[DONE] Đã dọn sạch toàn bộ dữ liệu mẫu!');
    print('  - Thành viên còn lại (${remainingMembers.length}): ${remainingMembers.map((r) => '${r['full_name']} <${r['email']}> [${r['role']}]').join(', ')}');
    print('  - Nhãn còn lại (${remainingLabels.length}): ${remainingLabels.map((r) => r['name']).join(', ')}');
    print('  - Sự kiện / Địa điểm / Lịch cố định / Giao dịch / Khoản thu: 0');
  } finally {
    appDb.close();
  }
}
