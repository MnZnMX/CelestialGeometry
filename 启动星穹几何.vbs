Option Explicit

' Celestial Geometry launcher
' Opens index.html in a compact, chrome-less Edge/Chrome app window.
' The browser profile is kept separate so the requested window size is respected.

Dim fso, shell
Dim baseDir, htmlPath, fileUrl, browser, profileName, profileDir
Dim dpi, screenW, screenH, windowW, windowH, posX, posY
Dim wmi, monitors, monitor, args, command

Set fso = CreateObject("Scripting.FileSystemObject")
Set shell = CreateObject("WScript.Shell")

baseDir = fso.GetParentFolderName(WScript.ScriptFullName)
htmlPath = fso.BuildPath(baseDir, "index.html")

If Not fso.FileExists(htmlPath) Then
  MsgBox "index.html was not found next to this launcher.", vbExclamation, "Celestial Geometry"
  WScript.Quit 1
End If

browser = FindBrowser()

If browser = "" Then
  ' Last resort: open the page in the default browser.
  On Error Resume Next
  shell.Run """" & htmlPath & """", 1, False
  If Err.Number <> 0 Then
    MsgBox "Microsoft Edge or Google Chrome was not found, and index.html could not be opened.", vbExclamation, "Celestial Geometry"
  End If
  WScript.Quit 0
End If

If InStr(1, LCase(browser), "chrome.exe", vbTextCompare) > 0 Then
  profileName = "ChromeProfile"
Else
  profileName = "EdgeProfile"
End If

profileDir = shell.ExpandEnvironmentStrings("%LOCALAPPDATA%") & "\CelestialGeometry\" & profileName

' Work in device-independent pixels so the compact window also behaves well
' on high-DPI displays.
dpi = 96
On Error Resume Next
dpi = shell.RegRead("HKCU\Control Panel\Desktop\WindowMetrics\AppliedDPI")
If Err.Number <> 0 Then dpi = 96
Err.Clear
On Error GoTo 0
If Not IsNumeric(dpi) Then dpi = 96
If CDbl(dpi) < 96 Then dpi = 96

screenW = 0
screenH = 0
On Error Resume Next
Set wmi = GetObject("winmgmts:\\.\root\cimv2")
If Err.Number = 0 And Not wmi Is Nothing Then
  Set monitors = wmi.ExecQuery("SELECT CurrentHorizontalResolution, CurrentVerticalResolution FROM Win32_VideoController")
  For Each monitor In monitors
    If IsNumeric(monitor.CurrentHorizontalResolution) And IsNumeric(monitor.CurrentVerticalResolution) Then
      If CLng(monitor.CurrentHorizontalResolution) > screenW Then
        screenW = CLng(monitor.CurrentHorizontalResolution)
        screenH = CLng(monitor.CurrentVerticalResolution)
      End If
    End If
  Next
End If
Err.Clear
On Error GoTo 0

If screenW > 0 And screenH > 0 Then
  screenW = screenW / (CDbl(dpi) / 96.0)
  screenH = screenH / (CDbl(dpi) / 96.0)
Else
  ' Safe fallback that fits most laptops at any scaling level.
  screenW = 1366
  screenH = 768
End If

windowW = 1040
windowH = 680
If windowW > screenW - 140 Then windowW = screenW - 100
If windowH > screenH - 110 Then windowH = screenH - 90
If windowW < 760 Then windowW = screenW - 40
If windowH < 480 Then windowH = screenH - 50
windowW = CLng(Int(windowW + 0.5))
windowH = CLng(Int(windowH + 0.5))
If windowW < 640 Then windowW = 640
If windowH < 420 Then windowH = 420

posX = Int((screenW - windowW) / 2)
posY = Int((screenH - windowH) / 2) - 8
If posX < 20 Then posX = 20
If posY < 20 Then posY = 20

fileUrl = "file:///" & Replace(htmlPath, "\", "/")
fileUrl = EncodeFileUrl(fileUrl)

args = "--app=""" & fileUrl & """" & _
       " --window-size=" & windowW & "," & windowH & _
       " --window-position=" & posX & "," & posY & _
       " --user-data-dir=""" & profileDir & """" & _
       " --no-first-run --no-default-browser-check --disable-sync" & _
       " --disable-features=msEdgeFirstRunExperience,msEdgeSignin"

If WScript.Arguments.Named.Exists("fullscreen") Then args = args & " --start-fullscreen"
command = """" & browser & """ " & args

On Error Resume Next
shell.Run command, 1, False
If Err.Number <> 0 Then
  ' Fall back to the default browser if the app window cannot be started.
  Err.Clear
  shell.Run """" & htmlPath & """", 1, False
  If Err.Number <> 0 Then
    MsgBox "The browser could not be started. Please open index.html directly.", vbExclamation, "Celestial Geometry"
  End If
End If

Function EncodeFileUrl(rawUrl)
  ' Chromium's app mode is more reliable with a pure-ASCII local URL.
  ' Convert the file URI to UTF-8 percent-escapes without external components.
  Dim index, code, nextCode, plannedCode, encoded, isSafe
  Dim b1, b2, b3, b4

  encoded = ""
  index = 1

  Do While index <= Len(rawUrl)
    code = AscW(Mid(rawUrl, index, 1))
    If code < 0 Then code = code + 65536

    ' Handle a surrogate pair if the path contains characters outside the BMP.
    If code >= 55296 And code <= 56319 And index < Len(rawUrl) Then
      nextCode = AscW(Mid(rawUrl, index + 1, 1))
      If nextCode < 0 Then nextCode = nextCode + 65536
      If nextCode >= 56320 And nextCode <= 57343 Then
        plannedCode = 65536 + ((code - 55296) * 1024) + (nextCode - 56320)
        code = plannedCode
        index = index + 1
      End If
    End If

    isSafe = False
    If (code >= 65 And code <= 90) Or _
       (code >= 97 And code <= 122) Or _
       (code >= 48 And code <= 57) Or _
       code = 45 Or code = 46 Or code = 95 Or _
       code = 126 Or code = 47 Or code = 58 Then
      isSafe = True
    End If

    If isSafe Then
      encoded = encoded & Chr(code)
    ElseIf code <= 127 Then
      encoded = encoded & "%" & Right("0" & Hex(code), 2)
    ElseIf code <= 2047 Then
      b1 = 192 Or Int(code / 64)
      b2 = 128 Or (code Mod 64)
      encoded = encoded & "%" & Right("0" & Hex(b1), 2) & "%" & Right("0" & Hex(b2), 2)
    ElseIf code <= 65535 Then
      b1 = 224 Or Int(code / 4096)
      b2 = 128 Or (Int(code / 64) Mod 64)
      b3 = 128 Or (code Mod 64)
      encoded = encoded & "%" & Right("0" & Hex(b1), 2) & "%" & Right("0" & Hex(b2), 2) & "%" & Right("0" & Hex(b3), 2)
    Else
      b1 = 240 Or Int(code / 262144)
      b2 = 128 Or (Int(code / 4096) Mod 64)
      b3 = 128 Or (Int(code / 64) Mod 64)
      b4 = 128 Or (code Mod 64)
      encoded = encoded & "%" & Right("0" & Hex(b1), 2) & "%" & Right("0" & Hex(b2), 2) & "%" & Right("0" & Hex(b3), 2) & "%" & Right("0" & Hex(b4), 2)
    End If

    index = index + 1
  Loop

  EncodeFileUrl = encoded
End Function

Function FindBrowser()
  Dim candidates, index
  candidates = Array( _
    shell.ExpandEnvironmentStrings("%ProgramFiles(x86)%") & "\Microsoft\Edge\Application\msedge.exe", _
    shell.ExpandEnvironmentStrings("%ProgramFiles%") & "\Microsoft\Edge\Application\msedge.exe", _
    shell.ExpandEnvironmentStrings("%LocalAppData%") & "\Microsoft\Edge\Application\msedge.exe", _
    shell.ExpandEnvironmentStrings("%ProgramFiles%") & "\Google\Chrome\Application\chrome.exe", _
    shell.ExpandEnvironmentStrings("%ProgramFiles(x86)%") & "\Google\Chrome\Application\chrome.exe", _
    shell.ExpandEnvironmentStrings("%LocalAppData%") & "\Google\Chrome\Application\chrome.exe" _
  )

  FindBrowser = ""
  For index = 0 To UBound(candidates)
    If fso.FileExists(candidates(index)) Then
      FindBrowser = candidates(index)
      Exit Function
    End If
  Next
End Function
