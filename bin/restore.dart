import 'dart:io';
import 'package:path/path.dart' as p;
import 'package:tcb_pickleball/config.dart';

void main(List<String> args) {
  if (args.isEmpty) {
    print('Cách dùng: dart run bin/restore.dart <đường-dẫn-thư-mục-backup-hoặc-file-db>');
    exit(1);
  }

  final config = AppConfig.fromEnv();
  final inputPath = args.first;
  File sourceDb;
  Directory? sourceUploads;

  if (FileSystemEntity.isDirectorySync(inputPath)) {
    sourceDb = File(p.join(inputPath, 'pickleball.db'));
    final uDir = Directory(p.join(inputPath, 'uploads'));
    if (uDir.existsSync()) sourceUploads = uDir;
  } else {
    sourceDb = File(inputPath);
  }

  if (!sourceDb.existsSync()) {
    stderr.writeln('Không tìm thấy tệp sao lưu SQLite tại: ${sourceDb.path}');
    exit(1);
  }

  // Safety backup before overwriting current DB
  final currentDb = File(config.dbPath);
  if (currentDb.existsSync()) {
    final stamp = DateTime.now().toUtc().toIso8601String().replaceAll(RegExp(r'[:.]'), '-');
    final preRestorePath = p.join(config.backupsDir, 'pre-restore-$stamp.db');
    Directory(p.dirname(preRestorePath)).createSync(recursive: true);
    currentDb.copySync(preRestorePath);
    print('ℹ️ Đã lưu bản dự phòng dữ liệu cũ tại: $preRestorePath');
  }

  // Remove stale WAL/SHM files before replacing DB
  for (final suffix in ['-wal', '-shm']) {
    final f = File('${config.dbPath}$suffix');
    if (f.existsSync()) f.deleteSync();
  }

  Directory(p.dirname(config.dbPath)).createSync(recursive: true);
  sourceDb.copySync(config.dbPath);

  var restoredUploads = 0;
  if (sourceUploads != null) {
    final dstUploads = Directory(config.uploadsDir);
    dstUploads.createSync(recursive: true);
    for (final entity in sourceUploads.listSync()) {
      if (entity is File) {
        entity.copySync(p.join(dstUploads.path, p.basename(entity.path)));
        restoredUploads++;
      }
    }
  }

  print('✅ Khôi phục dữ liệu hoàn tất!');
  print('   SQLite DB: ${config.dbPath}');
  if (sourceUploads != null) {
    print('   Ảnh QR/Minh chứng đã khôi phục: $restoredUploads tệp');
  }
  print('   Hãy khởi động lại máy chủ để áp dụng dữ liệu vừa khôi phục.');
}
