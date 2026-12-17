import React from 'react';
import {WifiOff} from 'lucide-react';
import {useOnlineStatus} from '../hooks/useOnlineStatus';

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      className="fixed bottom-16 left-3 z-40 flex items-center gap-2 rounded-lg border border-[#5EA2F8]/35 bg-[#0E1628]/95 px-3 py-1.5 text-xs font-medium text-[#EEF2FA] shadow-xl backdrop-blur-md md:bottom-4"
    >
      <WifiOff className="h-3.5 w-3.5 text-[#5EA2F8]" />
      <span>Hors-ligne · Archive locale</span>
    </div>
  );
};
