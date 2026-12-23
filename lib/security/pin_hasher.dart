import 'dart:convert';
import 'dart:math';
import 'dart:typed_data';
import 'package:crypto/crypto.dart';

/// Secure PBKDF2-HMAC-SHA256 PIN hasher and token generator.
/// Never stores PINs in plain text.
class PinHasher {
  static const int defaultIterations = 60000;
  static const int keyLengthBytes = 32;
  static const int saltLengthBytes = 16;

  static final Random _secureRandom = Random.secure();

  static bool isValidPinFormat(String pin) {
    return RegExp(r'^\d{4,6}$').hasMatch(pin);
  }

  static Uint8List randomBytes(int length) {
    final bytes = Uint8List(length);
    for (var i = 0; i < length; i++) {
      bytes[i] = _secureRandom.nextInt(256);
    }
    return bytes;
  }

  static String generateToken([int byteLength = 32]) {
    return base64UrlEncode(randomBytes(byteLength)).replaceAll('=', '');
  }

  static String sha256Hex(String input) {
    return sha256.convert(utf8.encode(input)).toString();
  }

  static String hashPin(String pin, {int iterations = defaultIterations}) {
    final salt = randomBytes(saltLengthBytes);
    final derived = _pbkdf2HmacSha256(
      utf8.encode(pin),
      salt,
      iterations,
      keyLengthBytes,
    );
    return 'pbkdf2_sha256\$$iterations\$${base64Encode(salt)}\$${base64Encode(derived)}';
  }

  static bool verifyPin(String pin, String storedHash) {
    final parts = storedHash.split('\$');
    if (parts.length != 4 || parts[0] != 'pbkdf2_sha256') {
      return false;
    }
    final iterations = int.tryParse(parts[1]);
    if (iterations == null || iterations < 1000) {
      return false;
    }
    late final Uint8List salt;
    late final Uint8List expected;
    try {
      salt = Uint8List.fromList(base64Decode(parts[2]));
      expected = Uint8List.fromList(base64Decode(parts[3]));
    } catch (_) {
      return false;
    }
    final actual = _pbkdf2HmacSha256(
      utf8.encode(pin),
      salt,
      iterations,
      expected.length,
    );
    return _constantTimeEquals(actual, expected);
  }

  static Uint8List _pbkdf2HmacSha256(
    List<int> password,
    List<int> salt,
    int iterations,
    int dkLen,
  ) {
    final hmac = Hmac(sha256, password);
    const hashLen = 32;
    final numBlocks = (dkLen + hashLen - 1) ~/ hashLen;
    final output = Uint8List(numBlocks * hashLen);
    var offset = 0;

    for (var blockIndex = 1; blockIndex <= numBlocks; blockIndex++) {
      final saltWithIndex = Uint8List(salt.length + 4);
      saltWithIndex.setAll(0, salt);
      saltWithIndex[salt.length] = (blockIndex >> 24) & 0xff;
      saltWithIndex[salt.length + 1] = (blockIndex >> 16) & 0xff;
      saltWithIndex[salt.length + 2] = (blockIndex >> 8) & 0xff;
      saltWithIndex[salt.length + 3] = blockIndex & 0xff;

      var u = Uint8List.fromList(hmac.convert(saltWithIndex).bytes);
      final t = Uint8List.fromList(u);

      for (var i = 1; i < iterations; i++) {
        u = Uint8List.fromList(hmac.convert(u).bytes);
        for (var j = 0; j < hashLen; j++) {
          t[j] ^= u[j];
        }
      }

      output.setAll(offset, t);
      offset += hashLen;
    }

    return Uint8List.sublistView(output, 0, dkLen);
  }

  static bool _constantTimeEquals(List<int> a, List<int> b) {
    if (a.length != b.length) return false;
    var diff = 0;
    for (var i = 0; i < a.length; i++) {
      diff |= a[i] ^ b[i];
    }
    return diff == 0;
  }
}
