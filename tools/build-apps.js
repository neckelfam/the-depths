#!/usr/bin/env node
// Builds the apps into ../builds/ (outside the repo).
//   node tools/build-apps.js windows     installer + portable .exe  (apps/windows, Electron; needs Wine on Linux)
//   node tools/build-apps.js android     debug APK                  (apps/android, Capacitor; needs the JDK 17 + Android SDK below)
//   node tools/build-apps.js all
// Every app wraps the same bundle (tools/bundle.js): only the game files, CC0 sounds/, never audio/.
const path = require("path"), fs = require("fs"), { spawnSync } = require("child_process"), { build, DEFAULT_OUT } = require("./bundle.js");
const ROOT = path.join(__dirname, ".."), BUILDS = path.dirname(DEFAULT_OUT);
const TOOLCHAIN = process.env.DEPTHS_TOOLCHAIN || require("path").join(__dirname, "..", "..", "toolchain");

function run(cmd, args, cwd, env = {}) {
  console.log("\n> " + cmd + " " + args.join(" ") + "   (in " + path.relative(ROOT, cwd) + ")");
  const r = spawnSync(cmd, args, { cwd, stdio: "inherit", env: { ...process.env, ...env } });
  if (r.status !== 0) { console.error("\nFailed: " + cmd + " " + args.join(" ")); process.exit(r.status || 1); }
}
function need(dir, hint) { if (!fs.existsSync(dir)) { console.error("Missing " + dir + "\n" + hint); process.exit(1); } }

const what = process.argv[2];
if (!["windows", "android", "all"].includes(what)) { console.error("Usage: node tools/build-apps.js windows|android|all"); process.exit(2); }

const b = build();
console.log("Bundle: " + b.files + " files, " + (b.bytes / 1048576).toFixed(1) + " MB -> " + b.out);

if (what === "windows" || what === "all") {
  const dir = path.join(ROOT, "apps", "windows");
  need(path.join(dir, "node_modules"), "Run: cd apps/windows && npm install");
  run("npx", ["electron-builder", "--config", "electron-builder.config.js", "--win"], dir, { DEPTHS_BUNDLE: b.out, DEPTHS_OUT: path.join(BUILDS, "windows") });
}
if (what === "android" || what === "all") {
  const dir = path.join(ROOT, "apps", "android");
  need(path.join(dir, "node_modules"), "Run: cd apps/android && npm install");
  need(path.join(TOOLCHAIN, "jdk-17"), "The JDK 17 and Android SDK go in " + TOOLCHAIN + " (see README.md, 'Building the apps')");
  const env = { JAVA_HOME: path.join(TOOLCHAIN, "jdk-17"), ANDROID_HOME: path.join(TOOLCHAIN, "android-sdk"), ANDROID_SDK_ROOT: path.join(TOOLCHAIN, "android-sdk") };
  fs.rmSync(path.join(dir, "www"), { recursive: true, force: true });
  fs.cpSync(b.out, path.join(dir, "www"), { recursive: true });
  run("npx", ["cap", "sync", "android"], dir, env);
  run("./gradlew", ["assembleDebug", "--console=plain"], path.join(dir, "android"), env);
  const apk = path.join(dir, "android", "app", "build", "outputs", "apk", "debug", "app-debug.apk");
  fs.mkdirSync(path.join(BUILDS, "android"), { recursive: true });
  fs.copyFileSync(apk, path.join(BUILDS, "android", "TheDepths-debug.apk"));
  console.log("\nAPK: " + path.join(BUILDS, "android", "TheDepths-debug.apk"));
}
