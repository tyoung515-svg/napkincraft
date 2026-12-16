Unicode true
Name "Napkincraft ${VERSION} (${ARCH})"
OutFile "${DEST}"
InstallDir "$LOCALAPPDATA\Programs\Napkincraft"
RequestExecutionLevel user
Icon "${ICON}"
UninstallIcon "${ICON}"
SetCompressor /SOLID zlib
!define UNINST "Software\Microsoft\Windows\CurrentVersion\Uninstall\Napkincraft"
Page instfiles
UninstPage uninstConfirm
UninstPage instfiles
Section
  SetShellVarContext current
  SetOutPath "$INSTDIR"
  File /r "${STAGE}/*"
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  CreateShortCut "$SMPROGRAMS\Napkincraft.lnk" "$INSTDIR\Napkincraft.exe"
  WriteRegStr HKCU "${UNINST}" "DisplayName" "Napkincraft"
  WriteRegStr HKCU "${UNINST}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${UNINST}" "DisplayIcon" "$INSTDIR\Napkincraft.exe"
  WriteRegStr HKCU "${UNINST}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
SectionEnd
Section "Uninstall"
  SetShellVarContext current
  Delete "$SMPROGRAMS\Napkincraft.lnk"
  DeleteRegKey HKCU "${UNINST}"
  Delete "$INSTDIR\Napkincraft.exe"
  Delete "$INSTDIR\Uninstall.exe"
  RMDir /r "$INSTDIR\app"
  RMDir /r "$INSTDIR\runtime"
  RMDir /r "$INSTDIR\cad"
  RMDir "$INSTDIR"
SectionEnd
