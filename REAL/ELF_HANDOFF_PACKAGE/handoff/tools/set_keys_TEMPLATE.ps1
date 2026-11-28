# ELF keys for THIS PowerShell window only.
# 1) Save a copy of this file as  set_keys.ps1  inside your tools folder and replace the PASTE_... texts on YOUR PC.
# 2) Never send this file to anyone, never upload it, never paste its values in a chat.
# 3) Each time you open a new PowerShell window, load it with:   . .\set_keys.ps1
$env:ELF_MAIN_KEY            = "PASTE_MAIN_SCHOOL_SYSTEM_SERVICE_KEY_HERE"
$env:ELF_SYNC_KEY            = "PASTE_SYNC_API_KEY_HERE"
$env:ELF_TOKEN_MASTER_SECRET = "PASTE_TOKEN_MASTER_SECRET_HERE"
$env:ELF_PORTAL_SERVICE_KEY  = "PASTE_PORTAL_PROJECT_SERVICE_KEY_HERE"   # only needed for elf_backup.py
$env:ELF_QR_BASE             = "https://test.invalid"   # temporary; the real address is set only at the final printing step
Write-Host "ELF keys loaded for this window only."
