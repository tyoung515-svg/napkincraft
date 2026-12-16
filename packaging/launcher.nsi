Unicode true
Name "Napkincraft"
OutFile "${STAGE}/Napkincraft.exe"
Icon "${ICON}"
RequestExecutionLevel user
SilentInstall silent
Section
  SetOutPath "$EXEDIR"
  nsExec::Exec '"$EXEDIR\runtime\node.exe" "$EXEDIR\app\bin\napkincraft.js" --desktop'
  Pop $0
  StrCmp $0 "0" done
    MessageBox MB_ICONSTOP "Could not start Napkincraft. See $LOCALAPPDATA\Napkincraft\startup-error.txt."
  done:
SectionEnd
