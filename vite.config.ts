import { defineConfig } from "vite";

export default defineConfig({
  // GitHub Pages では /リポジトリ名/ の下に置かれるので、相対パスで読み込む
  base: "./",
  build: { chunkSizeWarningLimit: 1500 },
});
