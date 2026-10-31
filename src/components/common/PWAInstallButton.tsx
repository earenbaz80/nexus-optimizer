import React, { useState } from 'react';
import { usePWAInstall } from '../../hooks/usePWAInstall';
import { Download, Smartphone, X, Check, ArrowRight, ShieldCheck, Zap, Sparkles } from 'lucide-react';

interface PWAInstallButtonProps {
  variant?: 'header' | 'sidebar' | 'card';
  className?: string;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({ variant = 'header', className = '' }) => {
  const { isInstallable, isInstalled, isIOS, isAndroid, install } = usePWAInstall();
  const [showAndroidGuide, setShowAndroidGuide] = useState(false);
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  const handleInstallClick = async () => {
    if (isInstallable) {
      const outcome = await install();
      if (!outcome && isAndroid) {
        setShowAndroidGuide(true);
      }
    } else if (isIOS) {
      setShowIOSGuide(true);
    } else {
      // For Android or any other browser where prompt hasn't fired yet or browser uses menu
      setShowAndroidGuide(true);
    }
  };

  // If already installed and running standalone
  if (isInstalled) {
    if (variant === 'sidebar') {
      return (
        <div className={`w-full flex items-center justify-between px-2 py-1.5 min-h-[36px] text-xs bg-emerald-950/80 text-emerald-300 border border-emerald-500/60 ${className}`}>
          <div className="flex items-center gap-1.5 truncate">
            <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            <span className="font-bold truncate">APP INSTALADA (PWA)</span>
          </div>
          <span className="text-[10px] bg-emerald-500 text-black px-1 font-bold">100% OFFLINE</span>
        </div>
      );
    }

    if (variant === 'card') {
      return (
        <div className={`p-3 bg-emerald-950/40 border-2 border-emerald-500 text-emerald-300 text-xs flex items-center justify-between gap-2 ${className}`}>
          <div className="flex items-center gap-2">
            <Check className="w-5 h-5 text-emerald-400 shrink-0" />
            <div>
              <div className="font-bold text-white">Nexus Optimizer está instalado</div>
              <div className="text-[11px] text-emerald-400/80">Ejecutando como aplicación nativa con almacenamiento offline</div>
            </div>
          </div>
          <span className="text-[10px] bg-emerald-400 text-black px-1.5 py-0.5 font-bold uppercase shrink-0">Activo</span>
        </div>
      );
    }

    return (
      <div className={`h-8 px-2 bg-black/70 text-emerald-300 font-bold text-xs flex items-center justify-center gap-1 border border-emerald-500 shrink-0 shadow-[0_0_6px_rgba(16,185,129,0.3)] ${className}`}>
        <Check className="w-3.5 h-3.5 text-emerald-400" />
        <span className="hidden xl:inline">INSTALADO</span>
      </div>
    );
  }

  // Modals for installation instructions
  const renderModals = () => (
    <>
      {/* Android & Mobile Chrome / Browser Installation Guide Modal */}
      {showAndroidGuide && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/85 backdrop-blur-sm font-mono text-xs select-none">
          <div className="w-full max-w-md bg-[#000055] border-2 border-yellow-300 p-4 sm:p-5 text-cyan-300 space-y-4 shadow-[0_0_30px_rgba(255,255,0,0.4)] animate-in fade-in zoom-in-95 duration-150">
            {/* Modal Header */}
            <div className="flex items-center justify-between text-yellow-300 font-bold border-b border-cyan-500/40 pb-2">
              <span className="flex items-center gap-2 text-sm">
                <Smartphone className="w-4 h-4 text-yellow-300" />
                INSTALACIÓN EN ANDROID (PWA)
              </span>
              <button 
                onClick={() => setShowAndroidGuide(false)} 
                className="hover:text-white p-1 hover:bg-black/40 border border-transparent hover:border-yellow-300 transition-colors"
                aria-label="Cerrar"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Direct Trigger Button if browser prompt is ready */}
            {isInstallable && (
              <div className="p-2.5 bg-yellow-300 text-black border border-white font-bold flex flex-col gap-1 shadow-[0_0_12px_rgba(255,255,0,0.6)]">
                <div className="text-[11px] uppercase tracking-wide flex items-center gap-1">
                  <Sparkles className="w-3.5 h-3.5" /> Navegador listo para instalación directa:
                </div>
                <button
                  onClick={async () => {
                    await install();
                    setShowAndroidGuide(false);
                  }}
                  className="w-full py-2 bg-black text-yellow-300 hover:bg-cyan-950 font-extrabold text-xs flex items-center justify-center gap-2 border border-yellow-300 cursor-pointer active:scale-95 transition-transform"
                >
                  <Download className="w-4 h-4" />
                  <span>PULSAR AQUÍ PARA INSTALAR AHORA (1 CLIC)</span>
                </button>
              </div>
            )}

            {/* Step-by-Step Instructions */}
            <div className="space-y-2.5 text-slate-100">
              <div className="text-yellow-300 font-bold uppercase text-[11px] flex items-center gap-1">
                <span>Instrucciones para cualquier navegador Android:</span>
              </div>

              <div className="bg-[#000080] p-2.5 border border-cyan-400/60 space-y-2">
                <div className="flex items-start gap-2">
                  <span className="bg-yellow-300 text-black font-extrabold px-1.5 py-0.2 shrink-0">1</span>
                  <div>
                    <span className="font-bold text-yellow-200">Abre el menú de tu navegador</span>
                    <p className="text-[11px] text-cyan-200 mt-0.5">
                      Toca los <strong>tres puntos verticales (⋮)</strong> en la esquina superior derecha o inferior de la pantalla (Chrome, Samsung Internet, Firefox, Edge, Brave u Opera).
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-2">
                  <span className="bg-yellow-300 text-black font-extrabold px-1.5 py-0.2 shrink-0">2</span>
                  <div>
                    <span className="font-bold text-yellow-200">Selecciona "Instalar aplicación"</span>
                    <p className="text-[11px] text-cyan-200 mt-0.5">
                      Busca y pulsa la opción <strong className="text-white">"Instalar aplicación"</strong> o <strong className="text-white">"Añadir a la pantalla principal"</strong> (<em>Add to Home screen</em>).
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-2">
                  <span className="bg-yellow-300 text-black font-extrabold px-1.5 py-0.2 shrink-0">3</span>
                  <div>
                    <span className="font-bold text-yellow-200">Confirma la instalación</span>
                    <p className="text-[11px] text-cyan-200 mt-0.5">
                      Pulsa <strong className="text-white">"Instalar"</strong>. Nexus Optimizer se agregará a tu lista de apps de Android con su icono propio y funcionará a pantalla completa sin barras de navegador.
                    </p>
                  </div>
                </div>
              </div>
            </div>

            {/* Feature badges */}
            <div className="grid grid-cols-2 gap-2 text-[10px] text-cyan-300">
              <div className="p-1.5 bg-black/40 border border-cyan-500/30 flex items-center gap-1.5">
                <Zap className="w-3.5 h-3.5 text-yellow-300 shrink-0" />
                <span>Rendimiento nativo</span>
              </div>
              <div className="p-1.5 bg-black/40 border border-cyan-500/30 flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
                <span>100% Seguro y Offline</span>
              </div>
            </div>

            {/* Actions */}
            <div className="flex gap-2 pt-1 border-t border-cyan-500/30">
              {isInstallable && (
                <button
                  onClick={async () => {
                    await install();
                    setShowAndroidGuide(false);
                  }}
                  className="flex-1 py-1.5 bg-yellow-300 text-black font-bold border border-white hover:bg-yellow-200 text-xs active:scale-95 transition-transform flex items-center justify-center gap-1 font-orbitron"
                >
                  <Zap className="w-3.5 h-3.5 fill-current" />
                  <span>INSTALAR AHORA</span>
                </button>
              )}
              <button
                onClick={() => setShowAndroidGuide(false)}
                className={`py-1.5 px-3 bg-black text-cyan-300 font-bold border border-cyan-400 hover:text-white text-xs ${!isInstallable ? 'w-full' : ''}`}
              >
                [ CERRAR ]
              </button>
            </div>
          </div>
        </div>
      )}

      {/* iOS Installation Guide Modal */}
      {showIOSGuide && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm font-mono text-xs select-none">
          <div className="w-full max-w-sm bg-[#000055] border-2 border-yellow-300 p-4 text-cyan-300 space-y-3 shadow-[0_0_20px_rgba(255,255,0,0.4)]">
            <div className="flex items-center justify-between text-yellow-300 font-bold border-b border-cyan-500/30 pb-1">
              <span className="flex items-center gap-1.5"><Smartphone className="w-4 h-4" /> INSTALAR EN IPHONE / IPAD</span>
              <button onClick={() => setShowIOSGuide(false)} className="hover:text-white"><X className="w-4 h-4" /></button>
            </div>
            <p className="text-white leading-relaxed">
              1. Toca el botón <strong>Compartir (Share)</strong> en Safari.<br />
              2. Desplázate hacia abajo y selecciona <strong>Añadir a la pantalla de inicio</strong>.
            </p>
            <button
              onClick={() => setShowIOSGuide(false)}
              className="w-full py-1.5 bg-yellow-300 text-black font-bold border border-white hover:bg-yellow-200"
            >
              [ ENTENDIDO ]
            </button>
          </div>
        </div>
      )}
    </>
  );

  // Variant: Sidebar
  if (variant === 'sidebar') {
    return (
      <>
        <button
          onClick={handleInstallClick}
          className={`w-full flex items-center justify-between px-2 py-2 min-h-[38px] text-xs bg-gradient-to-r from-yellow-300 to-amber-400 text-black font-extrabold border-2 border-white shadow-[0_0_12px_rgba(255,255,0,0.4)] hover:brightness-105 active:scale-[0.98] transition-all cursor-pointer ${className}`}
          title="Instalar Nexus Optimizer en Android o PC para usar sin conexión"
        >
          <div className="flex items-center gap-1.5">
            <Download className="w-4 h-4 text-black animate-bounce" />
            <span className="uppercase tracking-tight">
              {isAndroid ? 'INSTALAR EN ANDROID' : 'INSTALAR APP (PWA)'}
            </span>
          </div>
          <ArrowRight className="w-3.5 h-3.5" />
        </button>
        {renderModals()}
      </>
    );
  }

  // Variant: Card (for Toolkit or Settings)
  if (variant === 'card') {
    return (
      <>
        <div className={`p-3 bg-[#000080] border-2 border-yellow-300 text-white text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-[0_0_15px_rgba(255,255,0,0.25)] ${className}`}>
          <div className="flex items-start gap-2.5">
            <Smartphone className="w-5 h-5 text-yellow-300 shrink-0 mt-0.5" />
            <div>
              <div className="font-bold text-yellow-300 text-sm flex items-center gap-1.5">
                <span>Instalar Aplicación en Android / PC</span>
                <span className="bg-yellow-300 text-black text-[10px] px-1 font-bold">PWA</span>
              </div>
              <div className="text-[11px] text-cyan-200 mt-0.5">
                Instala Nexus Optimizer directamente desde tu navegador para tener acceso directo en tu pantalla de inicio, modo pantalla completa y funcionamiento 100% offline.
              </div>
            </div>
          </div>
          <button
            onClick={handleInstallClick}
            className="px-3 py-1.5 bg-yellow-300 text-black hover:bg-yellow-200 font-extrabold text-xs flex items-center justify-center gap-1.5 border border-white cursor-pointer active:scale-95 transition-transform shrink-0 shadow-[0_0_10px_rgba(255,255,0,0.5)]"
          >
            <Download className="w-4 h-4" />
            <span>INSTALAR AHORA</span>
          </button>
        </div>
        {renderModals()}
      </>
    );
  }

  // Default Header Variant (Icon Only with Lift Up Effect)
  return (
    <>
      <button
        onClick={handleInstallClick}
        className={`w-8 h-8 bg-yellow-300 text-black hover:bg-yellow-200 font-extrabold text-xs flex items-center justify-center border border-white cursor-pointer header-btn-lift shrink-0 ${className}`}
        title={isAndroid ? "Instalar AeroCore en Android como App PWA Offline" : "Instalar AeroCore como Aplicación PWA Offline"}
        aria-label="Instalar App PWA"
      >
        <Download className="w-4 h-4 text-black" />
      </button>
      {renderModals()}
    </>
  );
};
