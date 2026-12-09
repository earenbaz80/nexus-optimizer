import React from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { useSystem } from '../../context/SystemContext';
import { Sparkles } from 'lucide-react';

/**
 * Aviso de estado.
 *
 * La región tiene una altura fija y el aviso se dibuja en posición absoluta
 * dentro de ella: aparecer y desaparecer no cambia el layout, así que el área
 * de trabajo no se achica ni el scroll se mueve. La franja vive debajo del
 * workspace, por lo que tampoco se superpone a botones, y no captura clicks.
 * La región viva queda siempre montada para que el lector de pantalla anuncie
 * el texto cuando cambia.
 */
export const NotificationToast: React.FC = () => {
  const { toastMessage } = useSystem();

  // Strip emoji characters if any remained in legacy toast strings
  const cleanMessage = toastMessage ? toastMessage.replace(/[\u{1F300}-\u{1F9FF}]|[\u{2600}-\u{26FF}]|⚡|✨|🚀|✓/gu, '').trim() : '';

  return (
    <div
      role="status"
      aria-live="polite"
      aria-atomic="true"
      data-testid="notification-toast-region"
      className="relative shrink-0 w-full h-[46px] pointer-events-none font-mono select-none"
    >
      <AnimatePresence>
        {toastMessage && (
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 8 }}
            transition={{ duration: 0.18, ease: 'easeOut' }}
            className="absolute inset-x-0 bottom-0 flex items-end justify-end px-1.5"
          >
            <div className="flex items-center gap-2 max-w-md px-2.5 py-1.5 bg-[var(--panel-bar)] border-2 border-yellow-300 text-white text-xs font-bold shadow-[2px_2px_0px_rgba(0,0,0,0.8)]">
              <div
                aria-hidden="true"
                className="w-5 h-5 bg-[var(--chrome)] border border-cyan-300 flex items-center justify-center shrink-0 text-yellow-300"
              >
                <Sparkles className="w-3 h-3" />
              </div>
              <p className="text-slate-100 flex-1 leading-snug">{cleanMessage || toastMessage}</p>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
