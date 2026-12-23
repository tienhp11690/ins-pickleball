import 'dart:io';
import 'package:tcb_pickleball/config.dart';
import 'package:tcb_pickleball/db/database.dart';
import 'package:tcb_pickleball/security/pin_hasher.dart';

void main(List<String> args) {
  if (args.isEmpty) {
    print('Cách dùng: dart run bin/reset_admin_pin.dart <PIN_MỚI_4_ĐẾN_6_SỐ>');
    exit(1);
  }
  final newPin = args.first.trim();
  if (!PinHasher.isValidPinFormat(newPin)) {
    stderr.writeln('Lỗi: Mã PIN phải gồm 4 đến 6 chữ số (0-9).');
    exit(1);
  }

  final config = AppConfig.fromEnv();
  final appDb = AppDatabase.open(config.dbPath);
  try {
    final admins = appDb.db.select("SELECT id, full_name FROM members WHERE role = 'admin' ORDER BY id ASC LIMIT 1");
    if (admins.isEmpty) {
      stderr.writeln('Không tìm thấy hồ sơ Admin trong cơ sở dữ liệu.');
      exit(1);
    }
    final adminId = admins.first['id'] as int;
    final adminName = admins.first['full_name'] as String;
    final hash = PinHasher.hashPin(newPin);
    appDb.db.execute(
      'UPDATE members SET pin_hash = ?, pin_enabled = 1, updated_at = ? WHERE id = ?',
      [hash, AppDatabase.nowIso(), adminId],
    );
    appDb.db.execute('DELETE FROM pin_attempts WHERE member_id = ?', [adminId]);
    appDb.db.execute(
      'UPDATE sessions SET revoked_at = ? WHERE member_id = ? AND revoked_at IS NULL',
      [AppDatabase.nowIso(), adminId],
    );
    appDb.logAudit(
      actorMemberId: adminId,
      actorName: 'CLI Admin Tool',
      action: 'cli.admin_pin_reset',
      targetType: 'member',
      targetId: adminId.toString(),
    );
    print('✅ Đã đặt lại mã PIN (đã băm PBKDF2-SHA256) cho Admin: $adminName');
  } finally {
    appDb.close();
  }
}
