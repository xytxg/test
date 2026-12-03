import 'package:flutter_test/flutter_test.dart';
import 'package:mono_dash/core/network/api_compatibility.dart';
import 'package:mono_dash/core/network/network_exceptions.dart';

void main() {
  test('successful endpoint is preferred and disposal clears preference', () async {
    final scope = Object();
    var legacyCalls = 0;
    var supportedCalls = 0;
    Future<int> run() => ApiCompatibility.tryVariants<int>([
      ApiEndpointVariant(name: 'legacy', call: () async {
        legacyCalls++;
        throw const HttpException('missing', statusCode: 404);
      }),
      ApiEndpointVariant(name: 'supported', call: () async {
        supportedCalls++;
        return 42;
      }),
    ], cacheScope: scope, cacheKey: 'test');
    expect(await run(), 42);
    expect(await run(), 42);
    expect(legacyCalls, 1);
    expect(supportedCalls, 2);
    ApiCompatibility.clearScope(scope);
    expect(await run(), 42);
    expect(legacyCalls, 2);
    ApiCompatibility.clearScope(scope);
  });
  test('authorization failure does not try alternate endpoints', () async {
    var fallback = false;
    await expectLater(ApiCompatibility.tryVariants<int>([
      ApiEndpointVariant(name: 'first', call: () async {
        throw const AuthException('denied', statusCode: 401);
      }),
      ApiEndpointVariant(name: 'second', call: () async {
        fallback = true;
        return 1;
      }),
    ]), throwsA(isA<AuthException>()));
    expect(fallback, isFalse);
  });
}
