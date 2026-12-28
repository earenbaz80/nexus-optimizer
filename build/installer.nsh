; Limpieza extra al desinstalar. electron-builder ya borra el perfil de
; Electron con deleteAppDataOnUninstall; aca se elimina la copia del instalador
; que guarda el actualizador en %LOCALAPPDATA%\nexus-optimizer-updater.
; Durante una actualizacion no se toca: el instalador nuevo puede estar
; ejecutandose desde esa carpeta.
!macro customUnInstall
  ${IfNot} ${isUpdated}
    ${if} $installMode == "all"
      SetShellVarContext current
    ${endif}
    RMDir /r "$LOCALAPPDATA\nexus-optimizer-updater"
    ${if} $installMode == "all"
      SetShellVarContext all
    ${endif}
  ${EndIf}
!macroend
