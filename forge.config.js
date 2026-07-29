const { VitePlugin } = require('@electron-forge/plugin-vite');
const { MakerSquirrel } = require('@electron-forge/maker-squirrel');
const { MakerZIP } = require('@electron-forge/maker-zip');

/** @type {import('@electron-forge/shared-types').ForgeConfig} */
module.exports = {
  packagerConfig: {
    name: 'Super MD',
    executableName: 'super-md',
    // Minimal "MD" app icon — regenerate via scripts/gen-icon.ps1 + scripts/build-ico.js.
    icon: './resources/icons/icon',
    // Replace the previous build output instead of failing with
    // "dest already exists" when out/ still holds an old package.
    overwrite: true,
    // All main-process deps are bundled by Vite into .vite/build,
    // so the packaged app needs no node_modules and asar can stay on.
    asar: true,
  },
  makers: [
    new MakerSquirrel({
      name: 'SuperMD',
      setupExe: 'SuperMD-Setup.exe',
    }),
    new MakerZIP({}, ['win32']),
  ],
  plugins: [
    new VitePlugin({
      build: [
        {
          entry: 'src/main/index.ts',
          config: 'vite.main.config.mjs',
          target: 'main',
        },
      ],
      renderer: [
        {
          name: 'main_window',
          config: 'vite.renderer.config.mjs',
        },
      ],
    }),
  ],
};
