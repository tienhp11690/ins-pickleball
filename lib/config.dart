import 'dart:io';
import 'package:path/path.dart' as p;

class AppConfig {
  final String host;
  final int port;
  final String dataDir;
  final String dbPath;
  final String uploadsDir;
  final String backupsDir;
  final String publicDir;
  final String? adminInitPin;
  final int sessionTtlHours;
  final int pinMaxAttempts;
  final int pinLockoutMinutes;
  final bool autoSeed;
  final String? supabaseUrl;
  final String? supabasePublishableKey;
  final List<String> adminEmails;
  final bool supabaseAutoProvisionMembers;

  const AppConfig({
    required this.host,
    required this.port,
    required this.dataDir,
    required this.dbPath,
    required this.uploadsDir,
    required this.backupsDir,
    required this.publicDir,
    required this.adminInitPin,
    required this.sessionTtlHours,
    required this.pinMaxAttempts,
    required this.pinLockoutMinutes,
    required this.autoSeed,
    this.supabaseUrl,
    this.supabasePublishableKey,
    this.adminEmails = const [],
    this.supabaseAutoProvisionMembers = true,
  });

  bool get isSupabaseConfigured =>
      (supabaseUrl != null && supabaseUrl!.trim().isNotEmpty) &&
      (supabasePublishableKey != null && supabasePublishableKey!.trim().isNotEmpty);

  factory AppConfig.fromEnv({String? baseDir}) {
    final root = baseDir ?? Directory.current.path;
    final dotenv = _loadDotEnvFile(p.join(root, '.env'));

    String? readEnv(String key) {
      final sys = Platform.environment[key];
      if (sys != null && sys.trim().isNotEmpty) return sys.trim();
      final fileVal = dotenv[key];
      if (fileVal != null && fileVal.trim().isNotEmpty) return fileVal.trim();
      return null;
    }

    final dataDir = readEnv('DATA_DIR') ?? p.join(root, 'data');
    final dbPath = readEnv('DB_PATH') ?? p.join(dataDir, 'pickleball.db');
    final uploadsDir = readEnv('UPLOADS_DIR') ?? p.join(dataDir, 'uploads');
    final backupsDir = readEnv('BACKUPS_DIR') ?? p.join(dataDir, 'backups');
    final publicDir = readEnv('PUBLIC_DIR') ?? p.join(root, 'public');

    final rawSupabaseUrl = readEnv('SUPABASE_URL');
    final normalizedSupabaseUrl =
        rawSupabaseUrl?.replaceAll(RegExp(r'/+$'), '');
    final supabasePublishableKey =
        readEnv('SUPABASE_PUBLISHABLE_KEY') ?? readEnv('SUPABASE_ANON_KEY');

    final adminEmailsRaw = readEnv('ADMIN_EMAILS') ?? '';
    final adminEmails = adminEmailsRaw
        .split(',')
        .map((e) => e.trim().toLowerCase())
        .where((e) => e.isNotEmpty)
        .toList();

    return AppConfig(
      host: readEnv('HOST') ?? '0.0.0.0',
      port: int.tryParse(readEnv('PORT') ?? '') ?? 8080,
      dataDir: dataDir,
      dbPath: dbPath,
      uploadsDir: uploadsDir,
      backupsDir: backupsDir,
      publicDir: publicDir,
      adminInitPin: readEnv('ADMIN_INIT_PIN'),
      sessionTtlHours: int.tryParse(readEnv('SESSION_TTL_HOURS') ?? '') ?? 168,
      pinMaxAttempts: int.tryParse(readEnv('PIN_MAX_ATTEMPTS') ?? '') ?? 5,
      pinLockoutMinutes: int.tryParse(readEnv('PIN_LOCKOUT_MINUTES') ?? '') ?? 5,
      autoSeed: (readEnv('AUTO_SEED') ?? 'true').toLowerCase() != 'false',
      supabaseUrl: normalizedSupabaseUrl,
      supabasePublishableKey: supabasePublishableKey,
      adminEmails: adminEmails,
      supabaseAutoProvisionMembers:
          (readEnv('SUPABASE_AUTO_PROVISION_MEMBERS') ?? 'true').toLowerCase() != 'false',
    );
  }

  static Map<String, String> _loadDotEnvFile(String path) {
    final file = File(path);
    if (!file.existsSync()) return const {};
    final map = <String, String>{};
    for (final rawLine in file.readAsLinesSync()) {
      final line = rawLine.trim();
      if (line.isEmpty || line.startsWith('#')) continue;
      final idx = line.indexOf('=');
      if (idx <= 0) continue;
      final key = line.substring(0, idx).trim();
      var value = line.substring(idx + 1).trim();
      if ((value.startsWith('"') && value.endsWith('"')) ||
          (value.startsWith("'") && value.endsWith("'"))) {
        if (value.length >= 2) {
          value = value.substring(1, value.length - 1);
        }
      }
      map[key] = value;
    }
    return map;
  }
}
