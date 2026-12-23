import 'dart:io';
import 'package:tcb_pickleball/config.dart';
import 'package:tcb_pickleball/server.dart';

Future<void> main() async {
  final config = AppConfig.fromEnv();
  final app = PickleballApp.create(config);
  final server = await app.start();

  final displayHost = config.host == '0.0.0.0' ? 'localhost' : config.host;
  print('===================================================================');
  print('  TCB Insurance Solutions • Pickleball Club Webapp');
  print('  URL:      http://$displayHost:${server.port}');
  print('  SQLite:   ${config.dbPath}');
  print('  Uploads:  ${config.uploadsDir}');
  print('  Auth:     ${config.isSupabaseConfigured ? 'Supabase Magic Link (${config.supabaseUrl})' : '⚠️ CHƯA CẤU HÌNH SUPABASE_URL / SUPABASE_PUBLISHABLE_KEY'}');
  if (app.seedResult.seeded) {
    print('-------------------------------------------------------------------');
    print('  [SEED] Đã khởi tạo dữ liệu mẫu cho Bộ phận Giải pháp Bảo hiểm.');
    print('  [ADMIN] Tài khoản Admin mẫu: Nguyễn Minh Quân');
    if (app.seedResult.usedDefaultDevPin) {
      print('  [ADMIN] PIN khởi tạo local mặc định: ${app.seedResult.initialAdminPinUsed}');
      print('  [LƯU Ý] Vui lòng đổi PIN ngay trong Hồ sơ cá nhân hoặc đặt biến');
      print('          môi trường ADMIN_INIT_PIN trước khi triển khai thực tế.');
    } else {
      print('  [ADMIN] Đã khởi tạo PIN từ biến môi trường ADMIN_INIT_PIN.');
    }
  }
  print('===================================================================');

  ProcessSignal.sigint.watch().listen((_) async {
    print('\nĐang dừng máy chủ...');
    await server.close();
    app.dispose();
    exit(0);
  });
}
