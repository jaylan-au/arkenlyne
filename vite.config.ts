import { resolve } from 'node:path';
import { defineConfig } from 'vite';
import preact from '@preact/preset-vite';

// https://vitejs.dev/config/
export default defineConfig({
	base: './',
	plugins: [preact()],
	build: {
		rollupOptions: {
			input: {
				main: resolve(process.cwd(), 'index.html'),
				legal: resolve(process.cwd(), 'legal.html'),
			},
		},
	},
});
