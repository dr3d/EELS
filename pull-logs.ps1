$source = "C:\Users\dr3d\.gemini\antigravity\brain\a7580caa-8a85-4e68-a56f-96318d161cc2\.system_generated\logs\overview.txt"
$dest = "D:\_PROJECTS\liminal\CONVERSATION_HISTORY.md"

if (Test-Path $source) {
    Copy-Item -Path $source -Destination $dest -Force
    Write-Host "Successfully pulled conversation history!" -ForegroundColor Green
} else {
    Write-Host "Log file not found! The agent session must be completely closed out before the system generates the log archive." -ForegroundColor Red
}

Write-Host "Press any key to exit..."
[Console]::ReadKey() | Out-Null
