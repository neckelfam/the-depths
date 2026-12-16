// The Android app (Capacitor) gives the game a QR scanner for "Join game > Scan QR code".
// In a browser, or the Windows app (its preload defines DepthsApp itself), this file does nothing.
(function () {
  const C = typeof window !== "undefined" && window.Capacitor;
  if (!C || window.DepthsApp || !(C.isNativePlatform && C.isNativePlatform())) return;
  const plugin = () => C.Plugins && C.Plugins.BarcodeScanner;
  window.DepthsApp = {
    app: "android",
    // Resolves to the text of the QR code; rejects when the player cancels or the scanner is missing.
    async scanQr() {
      const scanner = plugin();
      if (!scanner) throw new Error("The QR scanner is not available on this device");
      try {                                              // the scanner is a Google Play services module; fetch it the first time
        const m = await scanner.isGoogleBarcodeScannerModuleAvailable();
        if (!m.available) await scanner.installGoogleBarcodeScannerModule();
      } catch (e) { /* scan() below reports the problem */ }
      const r = await scanner.scan({ formats: ["QR_CODE"] });
      const code = r && r.barcodes && r.barcodes[0];
      if (!code || !code.rawValue) throw new Error("No code found");
      return code.rawValue;
    }
  };
})();
