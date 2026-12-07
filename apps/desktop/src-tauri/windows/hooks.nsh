; Installer hooks for the Windows installer (Tauri NSIS, see tauri.conf.json).
;
; File associations, offered and never forced: after installing,
; the installer asks whether to add Rasf to the "Open with" menu of JSON, XML,
; YAML, Markdown and text files. Yes adds Rasf as one choice among others; it
; never becomes the default program for a file type, and nothing is asked or
; added in a silent install. Uninstalling removes what was added.
;
; Everything goes under HKEY_CURRENT_USER: the installer installs for the
; current user only.
;
; The installer speaks Arabic or English, by the language of the system; so
; does this question ($LANGUAGE is 1025 for Arabic). The file is saved as
; UTF-8 with a byte-order mark so that NSIS reads the Arabic text.

!macro RASF_OPEN_WITH EXT
  WriteRegStr HKCU "Software\Classes\${EXT}\OpenWithProgids" "Rasf.Document" ""
  WriteRegStr HKCU "Software\Classes\Applications\${MAINBINARYNAME}.exe\SupportedTypes" "${EXT}" ""
!macroend

!macro RASF_FORGET_OPEN_WITH EXT
  DeleteRegValue HKCU "Software\Classes\${EXT}\OpenWithProgids" "Rasf.Document"
!macroend

!macro NSIS_HOOK_POSTINSTALL
  IfSilent rasf_associations_done
  StrCmp $LANGUAGE 1025 0 rasf_ask_english
    MessageBox MB_YESNO|MB_ICONQUESTION|MB_RTLREADING|MB_RIGHT "أتريد إضافة رصف إلى قائمة $\"فتح باستخدام$\" لملفات JSON وXML وYAML وMarkdown والنصوص؟$\r$\n$\r$\nتبقى برامجك الافتراضية كما هي." IDNO rasf_associations_done IDYES rasf_add_associations
  rasf_ask_english:
  MessageBox MB_YESNO|MB_ICONQUESTION "Add Rasf to the $\"Open with$\" menu for JSON, XML, YAML, Markdown and text files?$\r$\n$\r$\nYour default programs stay as they are." IDNO rasf_associations_done
  rasf_add_associations:
    WriteRegStr HKCU "Software\Classes\Rasf.Document" "" "Rasf"
    WriteRegStr HKCU "Software\Classes\Rasf.Document\DefaultIcon" "" "$INSTDIR\${MAINBINARYNAME}.exe,0"
    WriteRegStr HKCU "Software\Classes\Rasf.Document\shell\open\command" "" '"$INSTDIR\${MAINBINARYNAME}.exe" "%1"'
    WriteRegStr HKCU "Software\Classes\Applications\${MAINBINARYNAME}.exe" "FriendlyAppName" "Rasf"
    WriteRegStr HKCU "Software\Classes\Applications\${MAINBINARYNAME}.exe\shell\open\command" "" '"$INSTDIR\${MAINBINARYNAME}.exe" "%1"'
    !insertmacro RASF_OPEN_WITH ".json"
    !insertmacro RASF_OPEN_WITH ".xml"
    !insertmacro RASF_OPEN_WITH ".yaml"
    !insertmacro RASF_OPEN_WITH ".yml"
    !insertmacro RASF_OPEN_WITH ".md"
    !insertmacro RASF_OPEN_WITH ".markdown"
    !insertmacro RASF_OPEN_WITH ".txt"
    ; Tell Windows Explorer the menus changed.
    System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)'
  rasf_associations_done:
!macroend

!macro NSIS_HOOK_POSTUNINSTALL
  !insertmacro RASF_FORGET_OPEN_WITH ".json"
  !insertmacro RASF_FORGET_OPEN_WITH ".xml"
  !insertmacro RASF_FORGET_OPEN_WITH ".yaml"
  !insertmacro RASF_FORGET_OPEN_WITH ".yml"
  !insertmacro RASF_FORGET_OPEN_WITH ".md"
  !insertmacro RASF_FORGET_OPEN_WITH ".markdown"
  !insertmacro RASF_FORGET_OPEN_WITH ".txt"
  DeleteRegKey HKCU "Software\Classes\Rasf.Document"
  DeleteRegKey HKCU "Software\Classes\Applications\${MAINBINARYNAME}.exe"
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)'
!macroend
