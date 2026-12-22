  // North-facing folds in view space. The two streams drift at different rates.
  // Linear values kept low, before the existing tone mapping and bloom passes.
  if (uVeil > 0.001) {
    float phase = uTime * 0.105 + 0.06 * sin(uYaw * 0.35);
    float lon = p.x * 3.35 + phase;
    float arc = 0.68 + 0.11 * sin(lon + 0.83) + 0.04 * sin(lon * 2.12 - phase);
    float height = vUv.y - arc;
    float curtain = exp(-abs(height) * (height > 0.0 ? 9.0 : 34.0));
    float ridge = exp(-abs(height - 0.012) * 82.0);
    float ray = 0.5 + 0.5 * cos(40.0 * lon + 2.7 * sin(lon * 6.0) + height * 4.5);
    float thread = 0.5 + 0.5 * sin(lon * 93.0 + 1.7 * cos(lon * 8.0) + height * 9.0);
    float veil = (0.62 + 0.25 * ray + 0.13 * thread) * curtain + ridge * 0.14;
    vec3 teal = mix(vec3(0.065, 0.9, 0.68), AURORA, 0.34);
    vec3 lilac = mix(vec3(0.45, 0.18, 0.85), NEBULA, 0.45);
    vec3 tint = mix(teal, lilac, smoothstep(-0.55, 0.65, p.x + 0.32 * sin(lon)));
    float edge = 0.32 + 0.68 * smoothstep(0.035, 0.30, abs(p.x));
    c += tint * veil * edge * uVeil * (0.034 + 0.008 * uPulse + 0.014 * uMorph);
  }
