// ============================================================================
// Platform Detection (Android vs iOS vs Desktop) for Native-Grade Adaptive UX
// Pure, deterministic, SSR- and test-safe (accepts injectable navigator snapshot)
// ============================================================================

export type PlataformaSO = 'android' | 'ios' | 'desktop';

export interface InfoPlataforma {
  so: PlataformaSO;
  ehMobile: boolean;
  ehAndroid: boolean;
  ehIOS: boolean;
  ehDesktop: boolean;
  ehIPad: boolean;
  /** True only when running in Apple Safari on iOS/iPadOS (required for iOS PWA install). */
  ehSafariIOS: boolean;
  rotuloSO: string;
  rotuloEstiloUX: string;
}

export interface NavigatorSnapshot {
  userAgent?: string;
  platform?: string;
  maxTouchPoints?: number;
  userAgentData?: {
    platform?: string;
    mobile?: boolean;
  };
}

/**
 * Detects Android, iOS (including iPadOS 13+ reporting MacIntel with touch points),
 * or Desktop cleanly without relying on fragile screen-width heuristics alone.
 */
export function detectarPlataforma(nav?: NavigatorSnapshot): InfoPlataforma {
  const source: NavigatorSnapshot =
    nav ??
    (typeof navigator !== 'undefined'
      ? (navigator as Navigator & {
          userAgentData?: { platform?: string; mobile?: boolean };
        })
      : {});

  const ua = source.userAgent ?? '';
  const platform = source.platform ?? '';
  const maxTouchPoints = source.maxTouchPoints ?? 0;
  const uadPlatform = (source.userAgentData?.platform ?? '').toLowerCase();

  const ehIPadOSDesktopUA =
    /Macintosh/i.test(ua) && (platform === 'MacIntel' || platform === '') && maxTouchPoints > 1;
  const ehIPadUA = /iPad/i.test(ua) || ehIPadOSDesktopUA;
  const ehIPhoneOuIPod = /iPhone|iPod/i.test(ua);

  const ehIOS = uadPlatform === 'ios' || ehIPhoneOuIPod || ehIPadUA;
  const ehAndroid = !ehIOS && (uadPlatform === 'android' || /Android/i.test(ua));

  const so: PlataformaSO = ehIOS ? 'ios' : ehAndroid ? 'android' : 'desktop';

  // On iOS, Chrome (CriOS), Firefox (FxiOS), Edge (EdgiOS), Opera (OPiOS), or in-app WebViews
  // cannot add PWAs to Home Screen directly — only Safari can.
  const ehOutroNavegadorIOS = /CriOS|FxiOS|EdgiOS|OPiOS|DuckDuckGo|Instagram|FBAN|FBAV|WhatsApp/i.test(
    ua,
  );
  const ehSafariIOS = ehIOS && /Safari/i.test(ua) && !ehOutroNavegadorIOS;

  return {
    so,
    ehMobile: ehAndroid || ehIOS,
    ehAndroid,
    ehIOS,
    ehDesktop: so === 'desktop',
    ehIPad: ehIOS && ehIPadUA,
    ehSafariIOS,
    rotuloSO: ehIOS ? (ehIPadUA ? 'iPadOS' : 'iOS (iPhone)') : ehAndroid ? 'Android' : 'Computador',
    rotuloEstiloUX: ehIOS
      ? 'iOS (Apple HIG)'
      : ehAndroid
        ? 'Android (Material 3)'
        : 'Desktop',
  };
}

/**
 * Subtle tactile feedback on Android for key confirmations (e.g., saving a transaction).
 * Silently no-ops on iOS (no Web Vibration API), Desktop, or reduced-motion preference.
 */
export function vibrarLeveAndroid(plataforma: InfoPlataforma, duracaoMs = 10): void {
  if (!plataforma.ehAndroid) return;
  if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
    return;
  }
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(duracaoMs);
    }
  } catch {
    // Ignore restricted contexts
  }
}
