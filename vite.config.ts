// @ts-expect-error Vite runs this config in Node; standalone app type-check omits Node typings.
import { resolve } from 'node:path';
import { defineConfig } from 'vite';
import preact from '@preact/preset-vite';
import { readAppBuildConfig } from './scripts/read-app-build-config';

// https://vitejs.dev/config/
export default defineConfig({
	base: './',
	define: {
		__APP_BUILD_CONFIG__: JSON.stringify(readAppBuildConfig())
	},
	plugins: [preact()],
	build: {
		rollupOptions: {
			input: {
				// @ts-expect-error Node globals are provided by Vite's config runtime.
				main: resolve(process.cwd(), 'index.html'),
				// @ts-expect-error Node globals are provided by Vite's config runtime.
				legal: resolve(process.cwd(), 'legal.html'),
			},
		},
	},
});
