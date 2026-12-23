import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';
import 'package:path/path.dart' as p;
import '../db/database.dart';
import '../security/pin_hasher.dart';

class MediaUploadException implements Exception {
  final String message;
  MediaUploadException(this.message);
  @override
  String toString() => message;
}

class MediaRecord {
  final String id;
  final String storageName;
  final String originalName;
  final String mimeType;
  final int sizeBytes;
  final String purpose;
  final int? uploadedByMemberId;
  final String createdAt;

  MediaRecord({
    required this.id,
    required this.storageName,
    required this.originalName,
    required this.mimeType,
    required this.sizeBytes,
    required this.purpose,
    required this.uploadedByMemberId,
    required this.createdAt,
  });

  factory MediaRecord.fromRow(Map<String, Object?> row) {
    return MediaRecord(
      id: row['id'] as String,
      storageName: row['storage_name'] as String,
      originalName: row['original_name'] as String,
      mimeType: row['mime_type'] as String,
      sizeBytes: row['size_bytes'] as int,
      purpose: row['purpose'] as String,
      uploadedByMemberId: row['uploaded_by_member_id'] as int?,
      createdAt: row['created_at'] as String,
    );
  }
}

/// Manages private media files (QR images and payment receipts) outside web root.
class MediaService {
  static const int maxUploadBytes = 5 * 1024 * 1024; // 5 MB

  final AppDatabase appDb;
  final String uploadsDir;

  MediaService(this.appDb, this.uploadsDir) {
    final dir = Directory(uploadsDir);
    if (!dir.existsSync()) {
      dir.createSync(recursive: true);
    }
  }

  /// Stores a user-uploaded image (data URL or raw base64) after strict magic-byte validation.
  MediaRecord saveBase64Image({
    required String base64Data,
    required String originalName,
    required String purpose,
    int? uploadedByMemberId,
  }) {
    if (purpose != 'qr' && purpose != 'receipt') {
      throw MediaUploadException('Loại tệp không hợp lệ.');
    }

    var rawBase64 = base64Data.trim();
    if (rawBase64.startsWith('data:')) {
      final commaIdx = rawBase64.indexOf(',');
      if (commaIdx == -1) {
        throw MediaUploadException('Định dạng ảnh base64 không hợp lệ.');
      }
      rawBase64 = rawBase64.substring(commaIdx + 1);
    }

    late final Uint8List bytes;
    try {
      bytes = Uint8List.fromList(base64Decode(rawBase64));
    } catch (_) {
      throw MediaUploadException('Không thể giải mã dữ liệu ảnh tải lên.');
    }

    if (bytes.isEmpty) {
      throw MediaUploadException('Tệp ảnh trống.');
    }
    if (bytes.length > maxUploadBytes) {
      throw MediaUploadException('Ảnh vượt quá giới hạn tối đa 5MB.');
    }

    final detected = _detectAllowedImageType(bytes);
    if (detected == null) {
      throw MediaUploadException('Chỉ chấp nhận ảnh định dạng PNG, JPG hoặc WEBP.');
    }

    return _writeMediaBytes(
      bytes: bytes,
      mimeType: detected.$1,
      extension: detected.$2,
      originalName: _sanitizeFilename(originalName),
      purpose: purpose,
      uploadedByMemberId: uploadedByMemberId,
    );
  }

  /// Saves system-generated SVG (only used internally for default sample QR).
  MediaRecord saveSystemSvg({
    required String svgContent,
    required String originalName,
    required String purpose,
  }) {
    final bytes = Uint8List.fromList(utf8.encode(svgContent));
    return _writeMediaBytes(
      bytes: bytes,
      mimeType: 'image/svg+xml',
      extension: 'svg',
      originalName: _sanitizeFilename(originalName),
      purpose: purpose,
      uploadedByMemberId: null,
    );
  }

  MediaRecord _writeMediaBytes({
    required Uint8List bytes,
    required String mimeType,
    required String extension,
    required String originalName,
    required String purpose,
    required int? uploadedByMemberId,
  }) {
    final id = PinHasher.generateToken(16);
    final storageName = '${purpose}_$id.$extension';
    final filePath = p.join(uploadsDir, storageName);
    File(filePath).writeAsBytesSync(bytes, flush: true);

    final now = AppDatabase.nowIso();
    appDb.db.execute(
      '''
      INSERT INTO media_files
      (id, storage_name, original_name, mime_type, size_bytes, purpose, uploaded_by_member_id, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      ''',
      [id, storageName, originalName, mimeType, bytes.length, purpose, uploadedByMemberId, now],
    );

    return MediaRecord(
      id: id,
      storageName: storageName,
      originalName: originalName,
      mimeType: mimeType,
      sizeBytes: bytes.length,
      purpose: purpose,
      uploadedByMemberId: uploadedByMemberId,
      createdAt: now,
    );
  }

  /// Saves a club cover image into private uploads and records it in club_assets.
  MediaRecord saveClubCoverBase64({
    required String base64Data,
    required String originalName,
    int? uploadedByMemberId,
  }) {
    var rawBase64 = base64Data.trim();
    if (rawBase64.startsWith('data:')) {
      final commaIdx = rawBase64.indexOf(',');
      if (commaIdx == -1) {
        throw MediaUploadException('Định dạng ảnh base64 không hợp lệ.');
      }
      rawBase64 = rawBase64.substring(commaIdx + 1);
    }

    late final Uint8List bytes;
    try {
      bytes = Uint8List.fromList(base64Decode(rawBase64));
    } catch (_) {
      throw MediaUploadException('Không thể giải mã dữ liệu ảnh bìa.');
    }

    if (bytes.isEmpty) throw MediaUploadException('Tệp ảnh trống.');
    if (bytes.length > maxUploadBytes) {
      throw MediaUploadException('Ảnh bìa vượt quá giới hạn tối đa 5MB.');
    }
    final detected = _detectAllowedImageType(bytes);
    if (detected == null) {
      throw MediaUploadException('Chỉ chấp nhận ảnh bìa định dạng PNG, JPG hoặc WEBP.');
    }

    final id = PinHasher.generateToken(16);
    final storageName = 'cover_$id.${detected.$2}';
    final filePath = p.join(uploadsDir, storageName);
    File(filePath).writeAsBytesSync(bytes, flush: true);

    final now = AppDatabase.nowIso();
    final safeOrig = _sanitizeFilename(originalName);
    appDb.db.execute(
      '''
      INSERT INTO club_assets
      (id, storage_name, original_name, mime_type, size_bytes, uploaded_by_member_id, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
      ''',
      [id, storageName, safeOrig, detected.$1, bytes.length, uploadedByMemberId, now],
    );

    return MediaRecord(
      id: id,
      storageName: storageName,
      originalName: safeOrig,
      mimeType: detected.$1,
      sizeBytes: bytes.length,
      purpose: 'cover',
      uploadedByMemberId: uploadedByMemberId,
      createdAt: now,
    );
  }

  MediaRecord? findClubAssetById(String id) {
    final rows = appDb.db.select('SELECT * FROM club_assets WHERE id = ?', [id]);
    if (rows.isEmpty) return null;
    final row = rows.first;
    return MediaRecord(
      id: row['id'] as String,
      storageName: row['storage_name'] as String,
      originalName: row['original_name'] as String,
      mimeType: row['mime_type'] as String,
      sizeBytes: row['size_bytes'] as int,
      purpose: 'cover',
      uploadedByMemberId: row['uploaded_by_member_id'] as int?,
      createdAt: row['created_at'] as String,
    );
  }

  MediaRecord? findById(String id) {
    final rows = appDb.db.select('SELECT * FROM media_files WHERE id = ?', [id]);
    if (rows.isEmpty) return null;
    return MediaRecord.fromRow(rows.first);
  }

  File? getFile(MediaRecord record) {
    final safeName = p.basename(record.storageName);
    final file = File(p.join(uploadsDir, safeName));
    if (!file.existsSync()) return null;
    return file;
  }

  /// Inspects magic bytes so disguised files/scripts cannot be uploaded.
  (String, String)? _detectAllowedImageType(Uint8List bytes) {
    if (bytes.length >= 8 &&
        bytes[0] == 0x89 &&
        bytes[1] == 0x50 &&
        bytes[2] == 0x4E &&
        bytes[3] == 0x47 &&
        bytes[4] == 0x0D &&
        bytes[5] == 0x0A &&
        bytes[6] == 0x1A &&
        bytes[7] == 0x0A) {
      return ('image/png', 'png');
    }
    if (bytes.length >= 3 &&
        bytes[0] == 0xFF &&
        bytes[1] == 0xD8 &&
        bytes[2] == 0xFF) {
      return ('image/jpeg', 'jpg');
    }
    if (bytes.length >= 12 &&
        bytes[0] == 0x52 &&
        bytes[1] == 0x49 &&
        bytes[2] == 0x46 &&
        bytes[3] == 0x46 &&
        bytes[8] == 0x57 &&
        bytes[9] == 0x45 &&
        bytes[10] == 0x42 &&
        bytes[11] == 0x50) {
      return ('image/webp', 'webp');
    }
    return null;
  }

  String _sanitizeFilename(String name) {
    final base = p.basename(name).replaceAll(RegExp(r'[^a-zA-Z0-9._-]'), '_');
    return base.isEmpty ? 'image.png' : base;
  }
}
