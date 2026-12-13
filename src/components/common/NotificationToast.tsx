import React from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { useSystem } from '../../context/SystemContext';
import { Sparkles } from 'lucide-react';

/**
 * Aviso de estado.
 *
 * Flota sobre la esquina inferior derecha y no ocupa lugar en el layout: antes
 * reservaba una franja de 46 px a todo el ancho, y esa franja quedaba como un
 * pie azul permanente en la ventana. La región viva queda siempre montada para
 * que el lector de pantalla anuncie el texto cuando cambia, y no captura clicks.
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
      className="fixed bottom-0 right-0 z-50 pointer-events-none font-mono select-none"
    >
      <AnimatePresence>
        {toastMessage && (
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 8 }}
            transition={{ duration: 0.18, ease: 'easeOut' }}
            className="flex items-end justify-end p-1.5"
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
