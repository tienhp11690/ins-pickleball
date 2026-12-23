import 'dart:io';
import 'package:path/path.dart' as p;
import 'package:tcb_pickleball/config.dart';
import 'package:tcb_pickleball/db/database.dart';

void main(List<String> args) {
  final config = AppConfig.fromEnv();
  final dbFile = File(config.dbPath);
  if (!dbFile.existsSync()) {
    stderr.writeln('Không tìm thấy tệp cơ sở dữ liệu tại: ${config.dbPath}');
    exit(1);
  }

  final stamp = DateTime.now().toUtc().toIso8601String().replaceAll(RegExp(r'[:.]'), '-');
  final backupFolder = args.isNotEmpty ? args.first : p.join(config.backupsDir, 'backup-$stamp');
  Directory(backupFolder).createSync(recursive: true);

  final targetDbPath = p.join(backupFolder, 'pickleball.db');
  final appDb = AppDatabase.open(config.dbPath);
  try {
    appDb.backupTo(targetDbPath);
  } finally {
    appDb.close();
  }

  // Copy private uploads folder (QR & payment receipts)
  final uploadsSrc = Directory(config.uploadsDir);
  var copiedFiles = 0;
  if (uploadsSrc.existsSync()) {
    final uploadsDst = Directory(p.join(backupFolder, 'uploads'));
    uploadsDst.createSync(recursive: true);
    for (final entity in uploadsSrc.listSync()) {
      if (entity is File) {
        entity.copySync(p.join(uploadsDst.path, p.basename(entity.path)));
        copiedFiles++;
      }
    }
  }

  print('✅ Sao lưu thành công!');
  print('   Thư mục sao lưu: $backupFolder');
  print('   Cơ sở dữ liệu:   $targetDbPath');
  print('   Ảnh QR/Minh chứng đã sao chép: $copiedFiles tệp');
}
