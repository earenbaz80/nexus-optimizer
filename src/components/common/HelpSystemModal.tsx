import React, { useState } from 'react';
import { 
  HelpCircle, 
  X, 
  Search, 
  Terminal, 
  Cpu, 
  Database, 
  Rocket, 
  Trash2, 
  Wrench, 
  Settings, 
  Zap, 
  Activity, 
  ShieldCheck,
  BookOpen
} from 'lucide-react';

interface HelpSystemModalProps {
  isOpen: boolean;
  onClose: () => void;
}

interface HelpTopic {
  id: string;
  category: string;
  title: string;
  icon: React.ReactNode;
  content: string[];
  tips?: string[];
}

export const HelpSystemModal: React.FC<HelpSystemModalProps> = ({ isOpen, onClose }) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedTopicId, setSelectedTopicId] = useState<string>('shortcuts');

  if (!isOpen) return null;

  const topics: HelpTopic[] = [
    {
      id: 'shortcuts',
      category: 'Atajos del Teclado',
      title: 'Matriz de Comandos F1 a F10',
      icon: <Terminal className="w-4 h-4 text-yellow-300" />,
      content: [
        'F1: Diagnóstico General y Abrir esta Guía de Ayuda Detallada.',
        'F2: Administrador de Controladores WHQL y Runtimes de Software.',
        'F3: Limpiador y Desfragmentador de Colmenas del Registro (HKLM/HKCU).',
        'F4: Telemetría de Carga en Tiempo Real y Monitor de Onda 60s (Recharts).',
        'F5: Acelerador de Inicio del Sistema Operativo y Escalado de Servicios.',
        'F6: Desinstalador Profundo y Purgador de Residuos AppData/Registro.',
        'F7: Herramientas de Infraestructura (Flush DNS, TCP/IP, Puntos de Restauración).',
        'F8: Configuración del Sistema, Filtros CRT e Idioma de Interfaz.',
        'F9: Iniciar Escaneo Profundo Automatizado en 1-Clic.',
        'F10: Alternar Perfil de Potencia (Modo Normal ↔ Turbo Gaming Pro).'
      ],
      tips: ['Puedes presionar la tecla F1 o la tecla de función correspondiente en cualquier momento para navegar instantáneamente.']
    },
    {
      id: 'smartcare',
      category: 'Diagnóstico',
      title: 'Módulo Smart Care en 1-Clic',
      icon: <Activity className="w-4 h-4 text-cyan-300" />,
      content: [
        'El módulo Smart Care ejecuta una inspección multicapa sobre el almacenamiento y la configuración del sistema.',
        'Limpieza de archivos basura: Elimina archivos temporales de Windows (%TEMP%), caché de navegadores, volcados de memoria tras fallos (Crash Dumps) y registros obsoletos.',
        'Optimización de privacidad: Borra listas de archivos recientes, cachés de vistas en miniatura y rastros de navegación.',
        'Cálculo de Salud del Sistema: Puntuación dinámica de 0 a 100% que mide la fragmentación, el espacio libre recuperable y las inconsistencias activas.'
      ],
      tips: ['Se recomienda ejecutar un escaneo profundo al menos una vez por semana.']
    },
    {
      id: 'drivers',
      category: 'Controladores',
      title: 'Actualizador de Drivers WHQL',
      icon: <Cpu className="w-4 h-4 text-yellow-300" />,
      content: [
        'Identifica dispositivos de hardware (GPU NVIDIA/AMD, Wi-Fi 6E, Audio Realtek, NVMe) con controladores desactualizados.',
        'Certificación WHQL: Todos los paquetes provienen de canales verificados de laboratorio de calidad de hardware de Microsoft.',
        'Copia de Respaldo Previa: Antes de modificar un controlador, se genera una instantánea de la configuración para prevenir incompatibilidades.'
      ]
    },
    {
      id: 'registry',
      category: 'Registro',
      title: 'Limpiador y Compactador de Registro',
      icon: <Database className="w-4 h-4 text-cyan-300" />,
      content: [
        'Inconsistencias de Registro: Detecta DLLs compartidas inexistentes, objetos ActiveX/COM desvinculados, rutas de aplicación obsoletas y extensiones huérfanas.',
        'Desfragmentación de Colmenas: Reduce el tamaño en disco de las colmenas HKLM (Software, System) y HKCU consolidando entradas contiguas.',
        'Punto de Restauración Automático: Se crea un snapshot completo del Registro antes de aplicar cualquier acción de limpieza.'
      ]
    },
    {
      id: 'telemetry',
      category: 'Telemetría',
      title: 'Monitor de Telemetría y Purga RAM',
      icon: <Zap className="w-4 h-4 text-emerald-300" />,
      content: [
        'Gráfico Recharts de 60 Segundos: Muestra la fluctuación de carga en tiempo real del Procesador (CPU) y Memoria RAM.',
        'Purga de Lista en Espera RAM: Libera la memoria reservada no activa de Windows (Standby List) sin cerrar tus programas en ejecución.',
        'Gestor de Procesos y Finalizador: Muestra el uso individual de CPU y RAM por proceso con botón de terminación rápida (KILL).'
      ]
    },
    {
      id: 'startup',
      category: 'Arranque',
      title: 'Acelerador de Inicio de Sistema',
      icon: <Rocket className="w-4 h-4 text-rose-300" />,
      content: [
        'Análisis de Tiempo de Arranque: Mide los segundos requeridos para la carga completa del entorno de trabajo.',
        'Retraso Programado: Permite posponer el inicio de servicios no esenciales (30s, 60s, 90s) para que el escritorio responda de inmediato al encender.',
        'Auto-Optimización: Deshabilita bloatware conocido y aplicaciones de alto impacto de inicio automático.'
      ]
    },
    {
      id: 'uninstaller',
      category: 'Desinstalador',
      title: 'Desinstalación Profunda y Residuos',
      icon: <Trash2 className="w-4 h-4 text-yellow-300" />,
      content: [
        'Desinstalador en Lote: Permite seleccionar múltiples aplicaciones para eliminación continua.',
        'Limpieza de Rastros: Tras ejecutar el desinstalador estándar, escanea y elimina carpetas residuales en AppData, LocalAppData, ProgramData y claves huérfanas en el Registro.'
      ]
    },
    {
      id: 'toolkit',
      category: 'Herramientas',
      title: 'Caja de Herramientas e Infraestructura',
      icon: <Wrench className="w-4 h-4 text-cyan-300" />,
      content: [
        'Flush DNS: Vacía la caché de resolución de nombres de dominio de Windows para corregir fallos de conexión y mejorar privacidad.',
        'Optimización TCP/IP: Ajusta los parámetros de ventana de congestión y retardo Nagle para minimizar la latencia en juegos y streaming.',
        'Puntos de Restauración: Crea, enumera o revierte snapshots del sistema ante cualquier contingencia.'
      ]
    }
  ];

  const filteredTopics = topics.filter((t) =>
    t.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
    t.category.toLowerCase().includes(searchQuery.toLowerCase()) ||
    t.content.some((c) => c.toLowerCase().includes(searchQuery.toLowerCase()))
  );

  const activeTopic = topics.find((t) => t.id === selectedTopicId) || topics[0];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-3 sm:p-5 font-mono select-none">
      <div className="w-full max-w-4xl bg-[#000080] border-2 border-cyan-400 text-white shadow-[0_0_30px_rgba(0,255,255,0.4)] flex flex-col max-h-[90vh]">
        
        {/* Header Ribbon */}
        <div className="bg-[#00aaaa] text-black px-3 py-1.5 font-bold text-xs flex items-center justify-between border-b-2 border-cyan-300">
          <div className="flex items-center gap-2">
            <BookOpen className="w-4 h-4 text-black" />
            <span className="uppercase">GUÍA GENERAL DE AYUDA Y MANUAL DE OPERACIONES</span>
          </div>
          <button
            onClick={onClose}
            className="bg-black text-cyan-300 hover:text-yellow-300 p-0.5 border border-cyan-300 cursor-pointer"
            title="Cerrar Guía"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Search Bar */}
        <div className="p-2.5 bg-[#000055] border-b border-cyan-500/40 flex items-center justify-between gap-3">
          <div className="relative flex-1">
            <Search className="w-3.5 h-3.5 text-cyan-300 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              placeholder="Buscar en el manual de ayuda..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full bg-[#000080] border border-cyan-400 pl-8 pr-2 py-1 text-xs text-white placeholder-slate-400 focus:outline-none focus:border-yellow-300"
            />
          </div>
          <span className="text-[11px] text-yellow-300 font-bold shrink-0">
            [ Ayuda F1 ]
          </span>
        </div>

        {/* Content Body */}
        <div className="flex-1 grid grid-cols-1 md:grid-cols-12 overflow-hidden min-h-[360px]">
          {/* Left Navigation Topics */}
          <div className="md:col-span-4 bg-[#000066] border-r border-cyan-500/40 p-2 overflow-y-auto max-h-[160px] md:max-h-none space-y-1">
            <span className="text-[10px] text-cyan-300 font-bold px-1 block uppercase">TEMAS DE DOCUMENTACIÓN</span>
            {filteredTopics.map((top) => {
              const isSelected = top.id === activeTopic.id;
              return (
                <button
                  key={top.id}
                  onClick={() => setSelectedTopicId(top.id)}
                  className={`w-full text-left px-3 py-2 min-h-[44px] text-xs font-bold transition-all cursor-pointer flex items-center gap-2 border active:scale-[0.98] ${
                    isSelected
                      ? 'bg-cyan-400 text-black border-white shadow-[0_0_10px_rgba(0,255,255,0.4)]'
                      : 'bg-[#000080] text-slate-100 hover:bg-cyan-950 border-cyan-600/30'
                  }`}
                >
                  {top.icon}
                  <span className="truncate">{top.title}</span>
                </button>
              );
            })}
          </div>

          {/* Right Topic Details */}
          <div className="md:col-span-8 p-3 sm:p-4 overflow-y-auto space-y-3 bg-[#000080]">
            <div className="flex items-center gap-2 border-b border-cyan-500/40 pb-2">
              {activeTopic.icon}
              <h3 className="text-sm font-bold text-yellow-300 uppercase">
                {activeTopic.title}
              </h3>
            </div>

            <div className="space-y-2 text-xs text-slate-100 leading-relaxed">
              {activeTopic.content.map((paragraph, idx) => (
                <div key={idx} className="bg-[#000055] p-2 sm:p-2.5 border border-cyan-500/30 flex items-start gap-2">
                  <span className="text-cyan-300 font-bold shrink-0">&gt;</span>
                  <span>{paragraph}</span>
                </div>
              ))}
            </div>

            {activeTopic.tips && activeTopic.tips.length > 0 && (
              <div className="mt-3 p-2.5 bg-[#332200] border border-yellow-400 text-yellow-200 text-xs space-y-1">
                <span className="font-bold text-yellow-300 block">RECOMENDACIÓN TÉCNICA:</span>
                {activeTopic.tips.map((tip, i) => (
                  <p key={i} className="text-[11px] text-slate-200">
                    · {tip}
                  </p>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="bg-[#000040] p-2.5 border-t border-cyan-400 flex justify-between items-center text-xs flex-wrap gap-2">
          <span className="text-slate-300 text-[10px]">
            Nexus Optimizer OS System Suite - Manual de Operación
          </span>
          <button
            onClick={onClose}
            className="px-4 py-2 min-h-[40px] bg-yellow-300 text-black font-extrabold hover:bg-yellow-200 active:scale-95 cursor-pointer text-xs"
          >
            [ CERRAR GUÍA ]
          </button>
        </div>
      </div>
    </div>
  );
};
