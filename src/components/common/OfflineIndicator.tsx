import React from 'react';
import { useOnlineStatus } from '../../hooks/useOnlineStatus';
import { useSystem } from '../../context/SystemContext';
import { WifiOff, ShieldCheck } from 'lucide-react';

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();
  const { t } = useSystem();

  if (isOnline) return null;

  return (
    // Aviso informativo: se ancla abajo a la derecha (lejos del botón de instalar
    // PWA del sidebar) y no captura clicks, así no tapa ni bloquea nada.
    <div className="fixed bottom-3 right-3 z-50 pointer-events-none flex items-center gap-2 bg-yellow-300 text-black px-3 py-1.5 font-mono text-xs font-bold border-2 border-black shadow-[0_0_15px_rgba(255,255,0,0.6)] animate-pulse max-w-[calc(100vw-1.5rem)]">
      <WifiOff className="w-4 h-4 shrink-0 text-black" />
      <span>{t('offlineBadge')}</span>
      <ShieldCheck className="w-4 h-4 shrink-0 text-black ml-1" />
    </div>
  );
};
