import React from 'react';
import { useOnlineStatus } from '../../hooks/useOnlineStatus';
import { WifiOff, ShieldCheck } from 'lucide-react';

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div className="fixed bottom-3 left-3 z-50 flex items-center gap-2 bg-yellow-300 text-black px-3 py-1.5 font-mono text-xs font-bold border-2 border-black shadow-[0_0_15px_rgba(255,255,0,0.6)] animate-pulse">
      <WifiOff className="w-4 h-4 shrink-0 text-black" />
      <span> MODO 100% OFFLINE (SIN CONEXIÓN) — Módulo local activo y funcional sin red.</span>
      <ShieldCheck className="w-4 h-4 shrink-0 text-black ml-1" />
    </div>
  );
};
