import 'dart:convert';
import 'dart:io';
import 'package:path/path.dart' as p;
import 'package:sqlite3/sqlite3.dart';
import 'migrations.dart';

class AppDatabase {
  final Database db;
  final String dbPath;

  AppDatabase._(this.db, this.dbPath);

  static AppDatabase open(String dbPath) {
    if (dbPath != ':memory:') {
      final dir = Directory(p.dirname(dbPath));
      if (!dir.existsSync()) {
        dir.createSync(recursive: true);
      }
    }
    final db = dbPath == ':memory:' ? sqlite3.openInMemory() : sqlite3.open(dbPath);
    db.execute('PRAGMA foreign_keys = ON;');
    db.execute('PRAGMA busy_timeout = 5000;');
    if (dbPath != ':memory:') {
      db.execute('PRAGMA journal_mode = WAL;');
      db.execute('PRAGMA synchronous = NORMAL;');
    }
    final appDb = AppDatabase._(db, dbPath);
    appDb.runMigrations();
    return appDb;
  }

  void runMigrations() {
    db.execute('''
      CREATE TABLE IF NOT EXISTS schema_migrations (
        version INTEGER PRIMARY KEY,
        name TEXT NOT NULL,
        applied_at TEXT NOT NULL
      );
    ''');

    final appliedRows = db.select('SELECT version FROM schema_migrations');
    final appliedVersions = appliedRows.map((r) => r['version'] as int).toSet();

    for (final migration in kMigrations) {
      if (appliedVersions.contains(migration.version)) continue;
      inTransaction(() {
        for (final sql in migration.statements) {
          db.execute(sql);
        }
        db.execute(
          'INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)',
          [migration.version, migration.name, nowIso()],
        );
      });
    }
  }

  T inTransaction<T>(T Function() action) {
    db.execute('BEGIN IMMEDIATE;');
    try {
      final result = action();
      db.execute('COMMIT;');
      return result;
    } catch (e) {
      try {
        db.execute('ROLLBACK;');
      } catch (_) {}
      rethrow;
    }
  }

  String? getSetting(String key) {
    final rows = db.select('SELECT value FROM app_settings WHERE key = ?', [key]);
    if (rows.isEmpty) return null;
    return rows.first['value'] as String;
  }

  Map<String, String> getAllSettings() {
    final rows = db.select('SELECT key, value FROM app_settings');
    return {for (final r in rows) r['key'] as String: r['value'] as String};
  }

  void setSetting(String key, String value) {
    db.execute(
      '''
      INSERT INTO app_settings (key, value, updated_at)
      VALUES (?, ?, ?)
      ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at
      ''',
      [key, value, nowIso()],
    );
  }

  void logAudit({
    int? actorMemberId,
    String actorName = '',
    required String action,
    String targetType = '',
    String targetId = '',
    Map<String, Object?> details = const {},
    String ipAddress = '',
  }) {
    db.execute(
      '''
      INSERT INTO audit_logs
      (actor_member_id, actor_name, action, target_type, target_id, details_json, ip_address, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      ''',
      [
        actorMemberId,
        actorName,
        action,
        targetType,
        targetId,
        jsonEncode(details),
        ipAddress,
        nowIso(),
      ],
    );
  }

  /// Creates an atomic consistent SQLite backup using VACUUM INTO.
  void backupTo(String targetFilePath) {
    final targetDir = Directory(p.dirname(targetFilePath));
    if (!targetDir.existsSync()) {
      targetDir.createSync(recursive: true);
    }
    final existing = File(targetFilePath);
    if (existing.existsSync()) {
      existing.deleteSync();
    }
    final escaped = targetFilePath.replaceAll("'", "''");
    db.execute("VACUUM INTO '$escaped';");
  }

  void close() {
    db.close();
  }

  static String nowIso() => DateTime.now().toUtc().toIso8601String();

  static String formatDate(DateTime dt) {
    final y = dt.year.toString().padLeft(4, '0');
    final m = dt.month.toString().padLeft(2, '0');
    final d = dt.day.toString().padLeft(2, '0');
    return '$y-$m-$d';
  }
}
