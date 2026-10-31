import React from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { useSystem } from '../../context/SystemContext';
import { Sparkles, Terminal } from 'lucide-react';

export const NotificationToast: React.FC = () => {
  const { toastMessage } = useSystem();

  // Strip emoji characters if any remained in legacy toast strings
  const cleanMessage = toastMessage ? toastMessage.replace(/[\u{1F300}-\u{1F9FF}]|[\u{2600}-\u{26FF}]|⚡|✨|🚀|✓/gu, '').trim() : '';

  return (
    <AnimatePresence>
      {toastMessage && (
        <motion.div
          initial={{ opacity: 0, y: 30, scale: 0.95 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 20, scale: 0.95 }}
          transition={{ duration: 0.2, ease: 'easeOut' }}
          className="fixed bottom-10 right-6 z-50 max-w-md pointer-events-auto font-mono select-none"
        >
          <div className="flex items-center gap-3 px-3 py-2.5 bg-[#000080] border-2 border-yellow-300 text-white text-xs font-bold shadow-[0_0_20px_rgba(0,0,0,0.8)]">
            <div className="w-6 h-6 bg-black border border-cyan-300 flex items-center justify-center shrink-0 text-yellow-300">
              <Sparkles className="w-3.5 h-3.5" />
            </div>
            <p className="text-slate-100 flex-1 leading-snug">{cleanMessage || toastMessage}</p>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
