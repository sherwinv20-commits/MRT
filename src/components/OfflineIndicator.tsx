import React from 'react';
import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div className="pointer-events-none fixed left-safe bottom-safe z-[60] flex items-center gap-2 border border-[#ffb703]/70 bg-[#11161f]/95 px-3 py-1.5 font-display text-[11px] font-bold uppercase tracking-wider text-[#ffb703] shadow-xl">
      <WifiOff className="h-3.5 w-3.5 shrink-0" />
      <span>Offline Mode · Saved on device</span>
    </div>
  );
};
