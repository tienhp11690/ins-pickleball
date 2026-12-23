import 'dart:io';
import 'package:path/path.dart' as p;
import 'package:shelf/shelf.dart';
import 'package:shelf/shelf_io.dart' as shelf_io;
import 'package:shelf_static/shelf_static.dart';
import 'api/router.dart';
import 'config.dart';
import 'db/database.dart';
import 'db/seed.dart';
import 'services/auth_service.dart';
import 'services/media_service.dart';
import 'services/schedule_service.dart';
import 'services/supabase_auth_service.dart';

class PickleballApp {
  final AppConfig config;
  final AppDatabase appDb;
  final MediaService mediaService;
  final ScheduleService scheduleService;
  final SupabaseTokenVerifier? supabaseVerifier;
  final AuthService authService;
  final ApiRouter apiRouter;
  final SeedResult seedResult;

  PickleballApp._({
    required this.config,
    required this.appDb,
    required this.mediaService,
    required this.scheduleService,
    required this.supabaseVerifier,
    required this.authService,
    required this.apiRouter,
    required this.seedResult,
  });

  factory PickleballApp.create(
    AppConfig config, {
    SupabaseTokenVerifier? supabaseVerifier,
  }) {
    final appDb = AppDatabase.open(config.dbPath);
    final mediaService = MediaService(appDb, config.uploadsDir);
    final scheduleService = ScheduleService(appDb);
    final verifier = supabaseVerifier ??
        (config.isSupabaseConfigured
            ? HttpSupabaseTokenVerifier(
                supabaseUrl: config.supabaseUrl!,
                publishableKey: config.supabasePublishableKey!,
              )
            : null);
    final authService = AuthService(
      appDb,
      config,
      supabaseVerifier: verifier,
    );

    final seeder = DatabaseSeeder(
      appDb: appDb,
      mediaService: mediaService,
      scheduleService: scheduleService,
      config: config,
    );
    final seedResult = config.autoSeed ? seeder.seedIfEmpty() : SeedResult(seeded: false);

    final apiRouter = ApiRouter(
      appDb: appDb,
      config: config,
      authService: authService,
      scheduleService: scheduleService,
      mediaService: mediaService,
    );

    return PickleballApp._(
      config: config,
      appDb: appDb,
      mediaService: mediaService,
      scheduleService: scheduleService,
      supabaseVerifier: verifier,
      authService: authService,
      apiRouter: apiRouter,
      seedResult: seedResult,
    );
  }

  Handler buildHandler() {
    final apiHandler = apiRouter.handler;
    final publicDir = Directory(config.publicDir);
    final Handler staticHandler = publicDir.existsSync()
        ? createStaticHandler(
            config.publicDir,
            defaultDocument: 'index.html',
            listDirectories: false,
          )
        : (Request req) => Response.notFound('Frontend assets not found.');

    Future<Response> rootHandler(Request req) async {
      final path = req.url.path;
      if (path == 'api' || path.startsWith('api/')) {
        final subReq = req.change(path: 'api');
        return apiHandler(subReq);
      }

      // Serve static files or SPA fallback to index.html
      final resp = await staticHandler(req);
      if (resp.statusCode == 404 && !path.contains('.')) {
        final indexFile = File(p.join(config.publicDir, 'index.html'));
        if (indexFile.existsSync()) {
          return Response.ok(
            indexFile.readAsBytesSync(),
            headers: {'content-type': 'text/html; charset=utf-8'},
          );
        }
      }
      return resp;
    }

    return const Pipeline()
        .addMiddleware(_securityHeadersMiddleware())
        .addHandler(rootHandler);
  }

  Middleware _securityHeadersMiddleware() {
    return (Handler innerHandler) {
      return (Request req) async {
        final resp = await innerHandler(req);
        return resp.change(
          headers: {
            'x-content-type-options': 'nosniff',
            'x-frame-options': 'SAMEORIGIN',
            'referrer-policy': 'strict-origin-when-cross-origin',
            ...resp.headers,
          },
        );
      };
    };
  }

  Future<HttpServer> start() async {
    final server = await shelf_io.serve(buildHandler(), config.host, config.port);
    server.autoCompress = true;
    return server;
  }

  void dispose() {
    supabaseVerifier?.dispose();
    appDb.close();
  }
}
