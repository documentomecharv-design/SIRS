' ============================================================================
' SIRS MECHARV S.A. - Iniciador Automático Silencioso (.VBS)
' Colocar toda la carpeta del proyecto en: C:\SIRS_MECHARV\
' Este script inicia el servidor local en segundo plano y abre la plataforma.
' ============================================================================
Option Explicit

Dim WshShell, FSO, AppDir, Cmd, Http, Ready, Attempts
Set WshShell = CreateObject("WScript.Shell")
Set FSO = CreateObject("Scripting.FileSystemObject")

' Detecta la carpeta actual donde está el .vbs (o usa C:\SIRS_MECHARV si se ejecuta desde Startup)
AppDir = FSO.GetParentFolderName(WScript.ScriptFullName)
If Not FSO.FileExists(AppDir & "\server.ts") Then
    If FSO.FolderExists("C:\SIRS_MECHARV") Then
        AppDir = "C:\SIRS_MECHARV"
    End If
End If

' Asegura carpetas locales adjuntas para base de datos y documentos
If Not FSO.FolderExists(AppDir & "\database") Then FSO.CreateFolder(AppDir & "\database")
If Not FSO.FolderExists(AppDir & "\database\backups") Then FSO.CreateFolder(AppDir & "\database\backups")
If Not FSO.FolderExists(AppDir & "\uploads") Then FSO.CreateFolder(AppDir & "\uploads")

' Verifica si el puerto 3000 ya está respondiendo para no duplicar instancias
On Error Resume Next
Set Http = CreateObject("MSXML2.XMLHTTP")
Http.Open "GET", "http://localhost:3000/api/auth/status", False
Http.Send
If Err.Number = 0 And Http.Status = 200 Then
    WshShell.Run "http://localhost:3000", 1, False
    WScript.Quit 0
End If
On Error GoTo 0

' Inicia el servidor Node/Express en modo oculto (ventana = 0)
WshShell.CurrentDirectory = AppDir
If FSO.FolderExists(AppDir & "\dist") Then
    Cmd = "cmd /c npm run start -- --prod"
Else
    Cmd = "cmd /c npm run dev"
End If
WshShell.Run Cmd, 0, False

' Espera hasta 20 segundos a que el servidor esté listo y abre el navegador
Ready = False
Attempts = 0
Do While Not Ready And Attempts < 40
    WScript.Sleep 500
    Attempts = Attempts + 1
    On Error Resume Next
    Set Http = CreateObject("MSXML2.XMLHTTP")
    Http.Open "GET", "http://localhost:3000/api/auth/status", False
    Http.Send
    If Err.Number = 0 And Http.Status = 200 Then
        Ready = True
    End If
    On Error GoTo 0
Loop

WshShell.Run "http://localhost:3000", 1, False
