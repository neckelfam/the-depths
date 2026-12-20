// Builds the Windows installer and the portable .exe. Run through tools/build-apps.js (it makes the bundle first).
// Signing: none. Never put certificates or passwords in this folder: *.pfx, *.p12, *.pem, *.cer, .env are in .gitignore.
const path = require("path");
const bundle = process.env.DEPTHS_BUNDLE || path.join(__dirname, "..", "..", "..", "builds", "bundle");
const out = process.env.DEPTHS_OUT || path.join(__dirname, "..", "..", "..", "builds", "windows");

module.exports = {
  appId: "com.neckelfam.thedepths",
  productName: "The Depths",
  copyright: "NeckelFam Games",
  directories: { output: out, buildResources: path.join(__dirname, "build") },
  files: ["main.js", "preload.js", "static.js", "lan.js", "relayhost.js", "savefile.js", "recover.js", "build/icon.png", "package.json"],
  extraResources: [{ from: bundle, to: "game" }, { from: path.join(__dirname, "..", "..", "server", "relay.js"), to: "relay/relay.js" }],
  asar: true,
  npmRebuild: false,
  forceCodeSigning: false,
  win: {
    icon: path.join(__dirname, "build", "icon.png"),
    target: [{ target: "nsis", arch: ["x64"] }, { target: "portable", arch: ["x64"] }],
    // Editing the .exe's own icon and version info needs Wine on Linux. DEPTHS_NO_WINE=1 skips it (the exe keeps Electron's icon).
    signAndEditExecutable: !process.env.DEPTHS_NO_WINE
  },
  nsis: { oneClick: false, perMachine: false, allowToChangeInstallationDirectory: true, createDesktopShortcut: true, createStartMenuShortcut: true, shortcutName: "The Depths", artifactName: "TheDepths-Setup.${ext}" },
  portable: { artifactName: "TheDepths-Portable.${ext}" }
};
