import { ShieldAlert } from 'lucide-react';
import { useSystem } from '../../context/SystemContext';

/**
 * Persistent, non-blocking notice: the app runs as the signed-in user, so the
 * actions that touch the system ask for elevation one by one. Telling that up
 * front is better than letting the first action fail with "Access is denied".
 */
const PrivilegeNotice = () => {
  const { isAdmin } = useSystem();
  if (isAdmin !== false) return null;

  return (
    <div
      role="status"
      className="flex items-start gap-2 px-3 py-1.5 bg-[var(--warn-surface)] border-b border-yellow-500 text-[11px] leading-snug text-yellow-200"
    >
      <ShieldAlert className="w-4 h-4 text-yellow-400 shrink-0 mt-0.5" />
      <p>
        <strong className="text-yellow-300">Sin privilegios de administrador:</strong>{' '}
        las acciones que tocan el sistema (registro, servicios, DNS, AppX, características de Windows)
        van a pedir confirmación de Windows al ejecutarse. Si cancelás ese aviso, la acción no se aplica
        y la app te lo va a decir.
      </p>
    </div>
  );
};

export default PrivilegeNotice;
