import 'dart:convert';
import 'dart:io';
import 'package:shelf/shelf.dart';

class ApiError implements Exception {
  final int statusCode;
  final String message;
  final Map<String, Object?>? extra;

  ApiError(this.statusCode, this.message, [this.extra]);
}

Response jsonOk(Object? data, {int statusCode = 200, Map<String, String>? headers}) {
  return Response(
    statusCode,
    body: jsonEncode(data),
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      ...?headers,
    },
  );
}

Response jsonError(int statusCode, String message, {Map<String, Object?>? extra}) {
  return jsonOk(
    {
      'error': message,
      if (extra != null) ...extra,
    },
    statusCode: statusCode,
  );
}

Future<Map<String, dynamic>> readJsonBody(Request req) async {
  final raw = await req.readAsString();
  if (raw.trim().isEmpty) return <String, dynamic>{};
  try {
    final decoded = jsonDecode(raw);
    if (decoded is Map<String, dynamic>) return decoded;
    throw ApiError(400, 'Dữ liệu gửi lên phải là đối tượng JSON hợp lệ.');
  } on ApiError {
    rethrow;
  } catch (_) {
    throw ApiError(400, 'Định dạng JSON không hợp lệ.');
  }
}

String extractClientIp(Request req) {
  final forwarded = req.headers['x-forwarded-for'];
  if (forwarded != null && forwarded.isNotEmpty) {
    return forwarded.split(',').first.trim();
  }
  final info = req.context['shelf.io.connection_info'];
  if (info is HttpConnectionInfo) {
    return info.remoteAddress.address;
  }
  return '127.0.0.1';
}

String? extractSessionToken(Request req) {
  final authHeader = req.headers['authorization'];
  if (authHeader != null && authHeader.toLowerCase().startsWith('bearer ')) {
    final token = authHeader.substring(7).trim();
    if (token.isNotEmpty) return token;
  }
  final cookieHeader = req.headers['cookie'];
  if (cookieHeader != null && cookieHeader.isNotEmpty) {
    for (final part in cookieHeader.split(';')) {
      final idx = part.indexOf('=');
      if (idx == -1) continue;
      final name = part.substring(0, idx).trim();
      if (name == 'pb_session') {
        return Uri.decodeComponent(part.substring(idx + 1).trim());
      }
    }
  }
  return null;
}

String buildSessionCookie(String token, int maxAgeSeconds) {
  final encoded = Uri.encodeComponent(token);
  return 'pb_session=$encoded; Path=/; HttpOnly; SameSite=Lax; Max-Age=$maxAgeSeconds';
}

String buildClearSessionCookie() {
  return 'pb_session=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0';
}

String reqString(Map<String, dynamic> body, String key, String label, {int maxLen = 300}) {
  final val = body[key]?.toString().trim() ?? '';
  if (val.isEmpty) {
    throw ApiError(400, 'Vui lòng nhập $label.');
  }
  if (val.length > maxLen) {
    throw ApiError(400, '$label không được vượt quá $maxLen ký tự.');
  }
  return val;
}

String optString(Map<String, dynamic> body, String key, {int maxLen = 1000, String fallback = ''}) {
  final val = body[key]?.toString().trim() ?? fallback;
  if (val.length > maxLen) {
    throw ApiError(400, 'Trường $key vượt quá $maxLen ký tự.');
  }
  return val;
}

int reqInt(Map<String, dynamic> body, String key, String label, {int? min, int? max}) {
  final raw = body[key];
  final parsed = raw is int ? raw : int.tryParse(raw?.toString() ?? '');
  if (parsed == null) {
    throw ApiError(400, '$label phải là số nguyên hợp lệ.');
  }
  if (min != null && parsed < min) {
    throw ApiError(400, '$label phải lớn hơn hoặc bằng $min.');
  }
  if (max != null && parsed > max) {
    throw ApiError(400, '$label không được lớn hơn $max.');
  }
  return parsed;
}

bool isValidIsoDate(String date) => RegExp(r'^\d{4}-\d{2}-\d{2}$').hasMatch(date);

bool isValidTime(String time) => RegExp(r'^([01]\d|2[0-3]):[0-5]\d$').hasMatch(time);

bool isSafeHttpUrl(String url) {
  if (url.isEmpty) return true;
  final uri = Uri.tryParse(url);
  return uri != null && (uri.scheme == 'http' || uri.scheme == 'https');
}
