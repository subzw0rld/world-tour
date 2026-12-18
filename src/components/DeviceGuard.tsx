import { useEffect, useState, type ReactNode } from 'react';
import { Monitor, RotateCw } from 'lucide-react';

function isUnsupportedDevice(): boolean {
  if (typeof window === 'undefined') return false;

  const width = window.innerWidth;
  const height = window.innerHeight;
  const isPortrait = height > width;
  const ua = navigator.userAgent;

  const isPhoneUA = /iPhone|iPod|Android.*Mobile|Windows Phone|BlackBerry/i.test(ua);
  const isIPad =
    /iPad/i.test(ua) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const isCoarsePointer =
    window.matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0;

  // Block all mobile phones (portrait and landscape) and narrow mobile viewports
  if (isPhoneUA || width < 768 || (isCoarsePointer && Math.min(width, height) < 600)) {
    return true;
  }

  // Block iPad / tablets in portrait mode
  if ((isIPad || isCoarsePointer) && isPortrait) {
    return true;
  }

  return false;
}

export function DeviceGuard({ children }: { children: ReactNode }) {
  const [blocked, setBlocked] = useState<boolean>(() => isUnsupportedDevice());

  useEffect(() => {
    const check = () => setBlocked(isUnsupportedDevice());
    window.addEventListener('resize', check);
    window.addEventListener('orientationchange', check);
    return () => {
      window.removeEventListener('resize', check);
      window.removeEventListener('orientationchange', check);
    };
  }, []);

  if (!blocked) {
    return <>{children}</>;
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#060d18] px-6 text-sky-50">
      <div className="w-full max-w-md rounded-2xl border border-sky-400/30 bg-[rgba(5,11,22,0.9)] p-8 text-center shadow-[0_12px_40px_rgba(0,0,0,0.5)] backdrop-blur-xl">
        <div className="mx-auto mb-5 flex h-12 w-12 items-center justify-center rounded-xl border border-sky-400/30 bg-sky-400/10 text-sky-300">
          <Monitor className="size-6" />
        </div>
        <h1 className="text-xl font-semibold tracking-tight text-white">
          Unsupported Device or Orientation
        </h1>
        <p className="mt-3 text-sm leading-relaxed text-sky-200/80">
          World Tour 3D requires a larger landscape display. Please view this
          application on a <span className="font-medium text-white">desktop</span> or
          on an <span className="font-medium text-white">iPad in landscape mode</span>.
        </p>
        <div className="mt-5 inline-flex items-center gap-2 rounded-full border border-sky-400/25 bg-sky-400/10 px-3.5 py-1.5 text-xs font-medium text-sky-300">
          <RotateCw className="size-3.5" />
          Rotate to landscape on iPad
        </div>
      </div>
    </div>
  );
}
