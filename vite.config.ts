import { defineConfig } from 'vite';

// File-change events don't cross from Windows drives into WSL, so the watcher has to poll there.
const onWindowsDriveInWsl = !!process.env.WSL_DISTRO_NAME && process.cwd().startsWith('/mnt/');

export default defineConfig({
  base: './',
  server: {
    watch: onWindowsDriveInWsl ? { usePolling: true, interval: 300 } : undefined,
  },
  build: {
    chunkSizeWarningLimit: 600,
    rollupOptions: {
      output: { manualChunks: { three: ['three'] } },
    },
  },
});
