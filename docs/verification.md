# Verification

The automated checks run the Go host tests, `go vet`, and the extension's Node tests. Windows and Linux amd64 packages are built from the same source.

The Windows integration probe checks a real file clipboard entry and restores the previous clipboard state. The native helper's clipboard path passed this check on the development computer. The probe is in `host/verify-windows.ps1` in the source repository.

The extension tests use Chrome API mocks. They do not establish that the extension has been loaded into a real Chrome profile. Chrome installation, a real website download, file pasting and sharing in desktop apps, and Linux desktop clipboard integration remain unverified.

The installer scripts pass PowerShell syntax parsing. Per-user installation and uninstall have not been run against the development computer's browser registration. No claim of transmitted-image size reduction is made.
