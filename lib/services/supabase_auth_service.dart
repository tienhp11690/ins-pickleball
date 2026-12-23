import 'dart:convert';
import 'dart:io';
import 'package:http/http.dart' as http;

/// Authenticated user identity returned by Supabase Auth (`GET /auth/v1/user`).
///
/// Security note:
/// - `displayName` comes from optional profile hints and must ONLY be used for display,
///   NEVER for authorization decisions.
/// - Role / admin checks must come from trusted server-side state (`members.role` or
///   `ADMIN_EMAILS`), never from `user_metadata`.
class SupabaseAuthUser {
  final String id;
  final String email;
  final DateTime? emailConfirmedAt;
  final String? displayName;
  final Map<String, dynamic> appMetadata;

  const SupabaseAuthUser({
    required this.id,
    required this.email,
    this.emailConfirmedAt,
    this.displayName,
    this.appMetadata = const {},
  });
}

/// Verifies a Supabase Auth access token (JWT) and returns the active user identity.
abstract class SupabaseTokenVerifier {
  Future<SupabaseAuthUser?> verifyAccessToken(String accessToken);
  void dispose() {}
}

/// Calls Supabase Auth's `/auth/v1/user` endpoint using the project's publishable key
/// in the `apikey` header and the user's access token in `Authorization: Bearer`.
///
/// This approach automatically supports both asymmetric JWT signing keys (ES256/RS256)
/// and legacy HS256 keys, while checking live session/user revocation on Supabase.
class HttpSupabaseTokenVerifier implements SupabaseTokenVerifier {
  final String supabaseUrl;
  final String publishableKey;
  final http.Client _client;
  final bool _ownsClient;

  HttpSupabaseTokenVerifier({
    required String supabaseUrl,
    required this.publishableKey,
    http.Client? client,
  })  : supabaseUrl = supabaseUrl.replaceAll(RegExp(r'/+$'), ''),
        _client = client ?? http.Client(),
        _ownsClient = client == null;

  @override
  Future<SupabaseAuthUser?> verifyAccessToken(String accessToken) async {
    final trimmed = accessToken.trim();
    if (trimmed.isEmpty) return null;

    final uri = Uri.parse('$supabaseUrl/auth/v1/user');
    try {
      final res = await _client.get(
        uri,
        headers: {
          'apikey': publishableKey,
          'authorization': 'Bearer $trimmed',
          'accept': 'application/json',
        },
      ).timeout(const Duration(seconds: 10));

      if (res.statusCode != 200) {
        return null;
      }

      final decoded = jsonDecode(res.body);
      if (decoded is! Map<String, dynamic>) return null;

      final id = (decoded['id'] ?? '').toString().trim();
      final email = (decoded['email'] ?? '').toString().trim().toLowerCase();
      if (id.isEmpty || email.isEmpty) return null;

      final confirmedRaw = decoded['email_confirmed_at']?.toString();
      final confirmedAt = confirmedRaw != null ? DateTime.tryParse(confirmedRaw) : null;

      final userMeta = decoded['user_metadata'];
      String? displayName;
      if (userMeta is Map) {
        final rawName = (userMeta['full_name'] ?? userMeta['name'] ?? '').toString().trim();
        if (rawName.isNotEmpty) {
          displayName = rawName.length > 100 ? rawName.substring(0, 100) : rawName;
        }
      }

      final appMetaRaw = decoded['app_metadata'];
      final appMetadata = appMetaRaw is Map
          ? Map<String, dynamic>.from(appMetaRaw)
          : const <String, dynamic>{};

      return SupabaseAuthUser(
        id: id,
        email: email,
        emailConfirmedAt: confirmedAt,
        displayName: displayName,
        appMetadata: appMetadata,
      );
    } on SocketException {
      rethrow;
    } on HttpException {
      rethrow;
    } catch (_) {
      return null;
    }
  }

  @override
  void dispose() {
    if (_ownsClient) {
      _client.close();
    }
  }
}
