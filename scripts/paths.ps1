function Get-PostgresRoot([string]$Path) {
    if (-not ('Loco.NativePaths' -as [type])) {
        Add-Type -MemberDefinition '[System.Runtime.InteropServices.DllImport("kernel32.dll", CharSet = System.Runtime.InteropServices.CharSet.Unicode, SetLastError = true)] public static extern uint GetShortPathName(string longPath, System.Text.StringBuilder shortPath, uint size);' -Name NativePaths -Namespace Loco
    }
    $buffer = New-Object System.Text.StringBuilder 4096
    $length = [Loco.NativePaths]::GetShortPathName($Path, $buffer, 4096)
    if ($length -eq 0) { throw 'Could not resolve a compatible PostgreSQL path.' }
    $result = $buffer.ToString()
    if ($result -match '[^\x00-\x7F]') { throw 'PostgreSQL on Windows requires a short ASCII path. Enable short paths or move this folder to an ASCII path.' }
    return $result
}
