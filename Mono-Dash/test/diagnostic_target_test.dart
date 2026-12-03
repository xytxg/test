import 'package:flutter_test/flutter_test.dart';
import 'package:mono_dash/presentation/features/operations/utils/diagnostic_target.dart';

void main() {
  test('defaults to HTTPS and accepts explicit ports and IPv6', () {
    expect(parseDiagnosticTarget('example.com')?.scheme, 'https');
    expect(parseDiagnosticTarget('http://example.com:8080')?.port, 8080);
    expect(parseDiagnosticTarget('https://[::1]:443')?.port, 443);
  });
  test('rejects malformed targets and credential-bearing URLs', () {
    for (final value in ['', 'ftp://example.com', 'https://a:b@example.com', 'https://example.com/?token=x', 'https://example.com/#secret', 'https://example.com:0', 'https://example.com:65536', 'bad host']) {
      expect(parseDiagnosticTarget(value), isNull, reason: value);
    }
  });
}
